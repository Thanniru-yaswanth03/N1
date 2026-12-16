import { describe, expect, it } from 'vitest';
import { TOOL_REGISTRY } from '../src/lib/tools/registry';
import { processingEngine } from '../src/lib/processing/engine';
import { sharedAssetStore } from '../src/lib/processing/asset-store';
import {
  FLOW_SCHEMA_VERSION,
  type FlowArtifact,
  type FlowGraphDefinition,
} from '../src/lib/flow/types';
import {
  parseAndValidateImportedFlow,
  serializeFlowGraphJson,
  validateFlowGraph,
} from '../src/lib/flow/validator';
import { ensureFlowOperationsRegistered, runFlowWorkflowDag } from '../src/lib/flow/executor';
import { STARTER_WORKFLOWS } from '../src/lib/flow/starter-graphs';

describe('Phase 14 — N1 Flow DAG Validation, Execution, Branching & Security', () => {
  it('validates starter graphs cleanly and rejects cycles, unknown ops & incompatible ports', () => {
    for (const starter of STARTER_WORKFLOWS) {
      const check = validateFlowGraph(starter.graph);
      expect(check.valid).toBe(true);
      expect(check.errors).toEqual([]);
    }

    const cyclic: FlowGraphDefinition = {
      schemaVersion: FLOW_SCHEMA_VERSION,
      id: 'cyc',
      name: 'Cycle',
      failurePolicy: 'stop-on-error',
      maxConcurrency: 2,
      nodes: [
        { id: 'a', typeId: 'flow.control.merge', label: 'A', position: { x: 0, y: 0 }, config: {} },
        { id: 'b', typeId: 'flow.control.merge', label: 'B', position: { x: 0, y: 0 }, config: {} },
      ],
      edges: [
        { id: 'e1', source: 'a', sourceHandle: 'collected', target: 'b', targetHandle: 'a' },
        { id: 'e2', source: 'b', sourceHandle: 'collected', target: 'a', targetHandle: 'b' },
      ],
    };
    const cycRes = validateFlowGraph(cyclic);
    expect(cycRes.valid).toBe(false);
    expect(cycRes.errors.some(e => /cycle/i.test(e))).toBe(true);

    const unknownImported = parseAndValidateImportedFlow(
      JSON.stringify({
        schemaVersion: FLOW_SCHEMA_VERSION,
        id: 'evil',
        name: 'Evil',
        failurePolicy: 'stop-on-error',
        maxConcurrency: 2,
        nodes: [
          { id: 'x', typeId: 'flow.exec.shell', label: 'Shell', position: { x: 0, y: 0 }, config: {} },
        ],
        edges: [],
      })
    );
    expect(unknownImported.ok).toBe(false);
    expect(unknownImported.errors.some(e => /unknown or disallowed/i.test(e))).toBe(true);

    const incompatiblePorts: FlowGraphDefinition = {
      schemaVersion: FLOW_SCHEMA_VERSION,
      id: 'bad-ports',
      name: 'Bad Ports',
      failurePolicy: 'stop-on-error',
      maxConcurrency: 2,
      nodes: [
        { id: 'a', typeId: 'flow.media.extract-audio', label: 'Audio', position: { x: 0, y: 0 }, config: {} },
        { id: 'b', typeId: 'flow.pdf.merge', label: 'PDF', position: { x: 0, y: 0 }, config: {} },
      ],
      edges: [
        { id: 'e1', source: 'a', sourceHandle: 'audio', target: 'b', targetHandle: 'pdfs' },
      ],
    };
    expect(validateFlowGraph(incompatiblePorts).valid).toBe(false);
  });

  it('executes JSON -> CSV pipeline locally with CWE-1236 formula neutralization', async () => {
    const createdIds: string[] = [];
    const graph: FlowGraphDefinition = {
      schemaVersion: FLOW_SCHEMA_VERSION,
      id: 'json-csv-test',
      name: 'JSON CSV Test',
      failurePolicy: 'stop-on-error',
      maxConcurrency: 2,
      nodes: [
        {
          id: 'in1',
          typeId: 'flow.input.text',
          label: 'JSON',
          position: { x: 0, y: 0 },
          config: {
            filename: 'rows.json',
            textValue: '[{"title":"=SUM(1,2)","count":4}]',
          },
        },
        {
          id: 'fmt',
          typeId: 'flow.dev.json-format',
          label: 'Format',
          position: { x: 100, y: 0 },
          config: { indent: 2 },
        },
        {
          id: 'csv',
          typeId: 'flow.dev.json-to-csv',
          label: 'CSV',
          position: { x: 200, y: 0 },
          config: { delimiter: ',' },
        },
        {
          id: 'out',
          typeId: 'flow.output.collect',
          label: 'Out',
          position: { x: 300, y: 0 },
          config: {},
        },
      ],
      edges: [
        { id: 'e1', source: 'in1', sourceHandle: 'text', target: 'fmt', targetHandle: 'text' },
        { id: 'e2', source: 'fmt', sourceHandle: 'json', target: 'csv', targetHandle: 'json' },
        { id: 'e3', source: 'csv', sourceHandle: 'csv', target: 'out', targetHandle: 'items' },
      ],
    };

    const ac = new AbortController();
    const report = await runFlowWorkflowDag({
      runId: 'run-json-csv',
      graph,
      stagedInputFiles: [],
      ownerId: 'flow-test',
      createdAssetIds: createdIds,
      signal: ac.signal,
    });

    expect(report.status).toBe('completed');
    expect(report.finalOutputs).toHaveLength(1);
    const outArt = report.finalOutputs[0]!;
    expect(outArt.name).toBe('rows.csv');
    expect(outArt.textValue).toContain("'=SUM(1,2)");

    for (const id of createdIds) {
      await sharedAssetStore.release(id);
    }
  });

  it('handles deterministic branching and skip-failed-branches failure policy + cancellation', async () => {
    const createdIds: string[] = [];
    const staged: FlowArtifact[] = [
      {
        id: 'art_txt_1',
        name: 'note.txt',
        mimeType: 'text/plain',
        size: 10,
        textValue: 'hello',
        previewKind: 'text',
      },
    ];

    const branchAndPartialGraph: FlowGraphDefinition = {
      schemaVersion: FLOW_SCHEMA_VERSION,
      id: 'branch-partial',
      name: 'Branch Partial',
      failurePolicy: 'skip-failed-branches',
      maxConcurrency: 2,
      nodes: [
        { id: 'in_f', typeId: 'flow.input.files', label: 'Files', position: { x: 0, y: 0 }, config: {} },
        {
          id: 'br',
          typeId: 'flow.control.branch',
          label: 'Filter TXT',
          position: { x: 100, y: 0 },
          config: { rule: 'extension-in', value: 'txt' },
        },
        { id: 'hash', typeId: 'flow.file.checksum', label: 'Hash', position: { x: 200, y: 0 }, config: {} },
        { id: 'zip_empty', typeId: 'flow.file.zip', label: 'Skip ZIP', position: { x: 200, y: 120 }, config: {} },
        { id: 'bad_json_in', typeId: 'flow.input.text', label: 'Bad JSON', position: { x: 0, y: 240 }, config: { filename: 'bad.json', textValue: '{broken' } },
        { id: 'bad_fmt', typeId: 'flow.dev.json-format', label: 'Fail Format', position: { x: 120, y: 240 }, config: {} },
        { id: 'out', typeId: 'flow.output.collect', label: 'Out', position: { x: 320, y: 0 }, config: {} },
      ],
      edges: [
        { id: 'e1', source: 'in_f', sourceHandle: 'files', target: 'br', targetHandle: 'in' },
        { id: 'e2', source: 'br', sourceHandle: 'trueBranch', target: 'hash', targetHandle: 'files' },
        { id: 'e3', source: 'br', sourceHandle: 'falseBranch', target: 'zip_empty', targetHandle: 'files' },
        { id: 'e4', source: 'hash', sourceHandle: 'manifest', target: 'out', targetHandle: 'items' },
        { id: 'e5', source: 'bad_json_in', sourceHandle: 'text', target: 'bad_fmt', targetHandle: 'text' },
      ],
    };

    const report = await runFlowWorkflowDag({
      runId: 'run-partial',
      graph: branchAndPartialGraph,
      stagedInputFiles: staged,
      ownerId: 'flow-test-2',
      createdAssetIds: createdIds,
      signal: new AbortController().signal,
    });

    expect(report.status).toBe('partial');
    expect(report.nodeStates.hash?.status).toBe('completed');
    expect(report.nodeStates.zip_empty?.status).toBe('skipped');
    expect(report.nodeStates.bad_fmt?.status).toBe('failed');
    expect(report.finalOutputs[0]?.name).toBe('SHA256SUMS.txt');

    // Serialized round-trip remains strictly schema-valid
    const roundTrip = parseAndValidateImportedFlow(serializeFlowGraphJson(branchAndPartialGraph));
    expect(roundTrip.ok).toBe(true);

    // Pre-cancelled AbortSignal stops cleanly
    const abortedAc = new AbortController();
    abortedAc.abort();
    await expect(
      runFlowWorkflowDag({
        runId: 'run-cancelled',
        graph: STARTER_WORKFLOWS[1]!.graph,
        stagedInputFiles: [],
        ownerId: 'flow-test-cancel',
        createdAssetIds: createdIds,
        signal: abortedAc.signal,
      })
    ).rejects.toThrow();

    for (const id of createdIds) {
      await sharedAssetStore.release(id);
    }
  });

  it('registers studio.flow.execute while keeping core TOOL_REGISTRY at 32 utilities', () => {
    expect(TOOL_REGISTRY).toHaveLength(32);
    ensureFlowOperationsRegistered();
    expect(processingEngine.hasAdapter('studio.flow.execute')).toBe(true);
  });
});
