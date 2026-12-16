import { beforeEach, describe, expect, it } from 'vitest';
import { commandRegistry } from '../src/lib/commands/registry';
import {
  exportOperationPresetJson,
  exportSavedWorkflowJson,
  importOperationPresetFromJson,
  importSavedWorkflowFromJson,
  sanitizeConfigForPersistence,
  sanitizeGraphForPersistence,
} from '../src/lib/flow/library-sanitizer';
import {
  WORKFLOW_LIBRARY_STORAGE_KEY,
  workflowLibraryStore,
} from '../src/lib/flow/library-store';
import { BUILTIN_OPERATION_PRESETS } from '../src/lib/flow/presets-catalog';
import { FLOW_STORAGE_LIMITS } from '../src/lib/flow/presets-types';
import { BUILTIN_WORKFLOW_TEMPLATES } from '../src/lib/flow/starter-graphs';
import { ensureFlowOperationsRegistered, runFlowWorkflowDag } from '../src/lib/flow/executor';
import { artifactToBlob } from '../src/lib/flow/node-executors';
import { sharedAssetStore } from '../src/lib/processing/asset-store';
import { validateFlowGraph } from '../src/lib/flow/validator';

describe('Phase 15 — Reusable Workflows, Presets, Templates & Import Security', () => {
  beforeEach(() => {
    workflowLibraryStore.resetAllForTests();
  });

  it('validates all 7 built-in templates strictly against the live Flow node registry', () => {
    expect(BUILTIN_WORKFLOW_TEMPLATES.length).toBeGreaterThanOrEqual(6);
    const names = BUILTIN_WORKFLOW_TEMPLATES.map(t => t.name);
    expect(names).toContain('Apple Photo Optimizer');
    expect(names).toContain('Website Image Optimizer');
    expect(names).toContain('Images to PDF');
    expect(names).toContain('Scanned Notes to Text');
    expect(names).toContain('JSON to CSV');
    expect(names).toContain('File Rename, Checksum and ZIP');

    for (const tpl of BUILTIN_WORKFLOW_TEMPLATES) {
      const check = validateFlowGraph(tpl.graph);
      expect(check.valid, `${tpl.name}: ${check.errors.join('; ')}`).toBe(true);
      expect(check.errors).toEqual([]);
    }
  });

  it('saves, renames, duplicates, searches, sorts, executes & deletes workflows while syncing Command Center', () => {
    const template = BUILTIN_WORKFLOW_TEMPLATES.find(t => t.id === 'tpl-json-to-csv')!;
    const saved = workflowLibraryStore.saveWorkflow({
      name: 'Daily CSV Pipeline',
      description: 'Converts JSON payloads cleanly',
      tags: ['csv', 'json'],
      collection: 'Data',
      favorite: true,
      graph: template.graph,
    });
    expect(saved.ok).toBe(true);
    expect(saved.record?.id).toBeTruthy();

    const id = saved.record!.id;
    expect(commandRegistry.getById(`workflow.saved.${id}`)?.title).toContain('Daily CSV Pipeline');

    expect(workflowLibraryStore.renameWorkflow(id, 'Daily CSV Pipeline v2')).toBe(true);
    expect(workflowLibraryStore.getWorkflowById(id)?.name).toBe('Daily CSV Pipeline v2');

    const dup = workflowLibraryStore.duplicateWorkflow(id);
    expect(dup).not.toBeNull();
    expect(dup!.name).toBe('Daily CSV Pipeline v2 (Copy)');
    expect(dup!.id).not.toBe(id);

    workflowLibraryStore.recordWorkflowExecution(id);
    expect(workflowLibraryStore.getWorkflowById(id)?.executionCount).toBe(1);

    const searchMatches = workflowLibraryStore.queryWorkflows({
      search: 'csv',
      collection: 'Data',
      sortBy: 'recent',
    });
    expect(searchMatches[0]?.id).toBe(id);

    workflowLibraryStore.deleteWorkflow(dup!.id);
    workflowLibraryStore.deleteWorkflow(id);
    expect(workflowLibraryStore.getWorkflowById(id)).toBeUndefined();
  });

  it('executes a real saved template end-to-end without storing outputs in persisted definitions', async () => {
    ensureFlowOperationsRegistered();
    const tpl = BUILTIN_WORKFLOW_TEMPLATES.find(t => t.id === 'tpl-json-to-csv')!;
    const saved = workflowLibraryStore.saveWorkflow({
      name: 'JSON Export Test',
      collection: 'Data',
      graph: {
        ...tpl.graph,
        nodes: tpl.graph.nodes.map(n =>
          n.typeId === 'flow.input.text'
            ? { ...n, config: { textValue: '[{"name":"Ada","score":99}]', filename: 'scores.json' } }
            : n
        ),
      },
    });
    expect(saved.ok).toBe(true);

    const createdIds: string[] = [];
    const ac = new AbortController();
    const report = await runFlowWorkflowDag({
      runId: 'p15_run_json',
      graph: saved.record!.graph,
      stagedInputFiles: [],
      ownerId: 'p15-unit-test',
      createdAssetIds: createdIds,
      signal: ac.signal,
    });

    expect(report.status).toBe('completed');
    expect(report.finalOutputs.length).toBeGreaterThanOrEqual(1);
    const outArt = report.finalOutputs[0]!;
    const csvText = outArt.textValue ?? (await (await artifactToBlob(outArt)).text());
    expect(csvText).toContain('name');
    expect(csvText).toContain('Ada');

    for (const id of createdIds) {
      await sharedAssetStore.release(id);
    }

    // Stored workflow record must contain no assetId/blob output leakage
    const persisted = JSON.stringify(workflowLibraryStore.getWorkflowById(saved.record!.id));
    expect(persisted).not.toContain('Ada,99');
    expect(persisted).not.toContain('finalOutputs');
    expect(persisted).not.toContain(outArt.id);
  });

  it('validates preset compatibility strictly before applying to a Flow node', () => {
    const imgPreset = BUILTIN_OPERATION_PRESETS.find(p => p.category === 'image')!;
    expect(imgPreset).toBeDefined();

    const okRes = workflowLibraryStore.applyPresetToNode(imgPreset.id, {
      id: 'n_img',
      typeId: imgPreset.targetNodeTypeId,
      label: 'Image Step',
      position: { x: 0, y: 0 },
      config: { format: 'png', quality: 90 },
    });
    expect(okRes.ok).toBe(true);
    expect(okRes.config).toMatchObject(imgPreset.config);

    const badRes = workflowLibraryStore.applyPresetToNode(imgPreset.id, {
      id: 'n_ocr',
      typeId: 'flow.ocr.recognize',
      label: 'OCR Step',
      position: { x: 0, y: 0 },
      config: { languages: 'eng' },
    });
    expect(badRes.ok).toBe(false);
    expect(badRes.error).toMatch(/Incompatible preset/i);

    const custom = workflowLibraryStore.savePreset({
      category: 'file',
      targetNodeTypeId: 'flow.file.rename',
      name: 'Invoice Prefix Preset',
      description: 'Adds inv- prefix safely',
      config: { prefix: 'inv-', padding: 4, secretToken: 'SHOULD_STRIP' },
    });
    expect(custom.ok).toBe(true);
    expect(custom.preset?.config).not.toHaveProperty('secretToken');
    expect(workflowLibraryStore.renamePreset(custom.preset!.id, 'Invoice Prefix v2')).toBe(true);
    const dupPreset = workflowLibraryStore.duplicatePreset(custom.preset!.id);
    expect(dupPreset?.name).toBe('Invoice Prefix v2 (Copy)');
  });

  it('strips sensitive credentials, tokens, headers & assetRefs from configs, exports, and persistence', () => {
    const sanitizedCfg = sanitizeConfigForPersistence({
      quality: 82,
      password: 'my-secret-password',
      passphrase: 'secret',
      apiKey: 'sk-live-secret',
      authToken: 'Bearer eyJhbGciOiJIUzI1NiJ9',
      headers: { Authorization: 'Bearer abc' },
      assetRef: 'asset_tmp_123',
      nested: {
        okField: 'hello',
        nestedToken: 'nested-secret',
        bearerStr: 'Bearer something-secret-token',
      },
    });
    expect(sanitizedCfg).toEqual({
      quality: 82,
      nested: { okField: 'hello', bearerStr: '[REDACTED_CREDENTIAL_REMOVED]' },
    });

    const tpl = BUILTIN_WORKFLOW_TEMPLATES[0]!;
    const cleanGraph = sanitizeGraphForPersistence({
      ...tpl.graph,
      nodes: tpl.graph.nodes.map((n, i) =>
        i === 0 ? { ...n, config: { ...n.config, password: 'secret', token: 'abc', assetRef: 'tmp' } } : n
      ),
    });
    expect(JSON.stringify(cleanGraph)).not.toContain('secret');
    expect(JSON.stringify(cleanGraph)).not.toContain('assetRef');

    expect(WORKFLOW_LIBRARY_STORAGE_KEY).toBe('n1_flow_workflows_v1');
  });

  it('supports JSON import/export round-trip + legacy v0 migration & rejects invalid/oversized/cyclic imports', () => {
    const tpl = BUILTIN_WORKFLOW_TEMPLATES.find(t => t.id === 'tpl-images-to-pdf')!;
    const saved = workflowLibraryStore.saveWorkflow({
      name: 'Archive Images PDF',
      collection: 'Docs',
      tags: ['pdf'],
      graph: tpl.graph,
    });
    const exported = exportSavedWorkflowJson(saved.record!);
    const roundTrip = importSavedWorkflowFromJson(exported);
    expect(roundTrip.ok).toBe(true);
    expect(roundTrip.record?.name).toBe('Archive Images PDF');
    expect(roundTrip.record?.collection).toBe('Docs');

    // Legacy v0 schema migration
    const legacyV0 = JSON.stringify({
      schemaVersion: 'v0',
      id: 'legacy-1',
      name: 'Legacy Pipeline',
      nodes: tpl.graph.nodes,
      edges: tpl.graph.edges,
    });
    const migrated = importSavedWorkflowFromJson(legacyV0);
    expect(migrated.ok).toBe(true);
    expect(migrated.record?.schemaVersion).toBe('n1.workflow-library.v1');

    // Preset export/import round-trip + rejection checks
    const mediaPreset = BUILTIN_OPERATION_PRESETS.find(p => p.category === 'media')!;
    const presetJson = exportOperationPresetJson(mediaPreset);
    expect(importOperationPresetFromJson(presetJson).ok).toBe(true);

    // Malformed JSON
    expect(importSavedWorkflowFromJson('{bad').ok).toBe(false);
    // Oversized JSON (> 512 KB)
    expect(
      importSavedWorkflowFromJson('{"x":"' + 'a'.repeat(FLOW_STORAGE_LIMITS.maxImportBytes + 64) + '"}').ok
    ).toBe(false);
    // Unknown operation node
    expect(
      importSavedWorkflowFromJson(
        JSON.stringify({
          schemaVersion: 'n1.workflow-library.v1',
          name: 'Bad Op',
          graph: {
            ...tpl.graph,
            nodes: [
              ...tpl.graph.nodes,
              {
                id: 'evil',
                typeId: 'flow.exec.shell',
                label: 'Shell',
                position: { x: 0, y: 0 },
                config: {},
              },
            ],
          },
        })
      ).ok
    ).toBe(false);
    // Cycle rejection
    expect(
      importSavedWorkflowFromJson(
        JSON.stringify({
          schemaVersion: 'n1.workflow-library.v1',
          name: 'Cycle',
          graph: {
            ...tpl.graph,
            edges: [
              ...tpl.graph.edges,
              {
                id: 'e_back',
                source: tpl.graph.nodes[tpl.graph.nodes.length - 1]!.id,
                sourceHandle: 'files',
                target: tpl.graph.nodes[0]!.id,
                targetHandle: 'files',
              },
            ],
          },
        })
      ).ok
    ).toBe(false);
    // Tampered preset category
    expect(
      importOperationPresetFromJson(
        JSON.stringify({
          category: 'shell',
          targetNodeTypeId: 'flow.image.transform',
          name: 'Bad',
          config: {},
        })
      ).ok
    ).toBe(false);
  });
});
