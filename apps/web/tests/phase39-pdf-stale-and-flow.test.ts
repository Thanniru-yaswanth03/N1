import { describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { N1PdfStudioController } from '../src/lib/pdf-studio/studio-store';
import { getFlowInputReadiness } from '../src/lib/flow/validator';
import { runFlowWorkflowDag } from '../src/lib/flow/executor';
import { BUILTIN_WORKFLOW_TEMPLATES } from '../src/lib/flow/starter-graphs';
import { FLOW_SCHEMA_VERSION, type FlowGraphDefinition } from '../src/lib/flow/types';

async function makeSinglePagePdfFile(name = 'sample.pdf'): Promise<File> {
  const doc = await PDFDocument.create();
  doc.addPage([595, 842]);
  const bytes = await doc.save();
  return new File([bytes.slice().buffer as ArrayBuffer], name, { type: 'application/pdf' });
}

describe('Priority 1 & 2 — PDF Studio stale exports & Flow zero-input validation', () => {
  it('marks PDF export stale after rotate/duplicate/undo/redo and ensures fresh export has updated pages & rotation', async () => {
    const controller = new N1PdfStudioController('test-pdf-stale');
    const file = await makeSinglePagePdfFile('one-page.pdf');
    const imported = await controller.importPdfFiles([file]);
    expect(imported.importedDocs).toBe(1);

    const firstExport = await controller.runExportEditedPdf();
    expect(firstExport).not.toBeNull();
    expect(firstExport!.pageCount).toBe(1);
    expect(controller.getSnapshot().isExportStale).toBe(false);

    // Rotate page 1 by 90 degrees -> previous export immediately becomes stale
    const page1Id = controller.getSnapshot().pages[0]!.id;
    controller.rotatePage(page1Id, 90);
    expect(controller.getSnapshot().isExportStale).toBe(true);
    expect(controller.getSnapshot().lastExportResult?.pageCount).toBe(1);

    // Duplicate page 1 -> now 2 pages, still stale
    controller.duplicatePage(page1Id);
    expect(controller.getSnapshot().pages.length).toBe(2);
    expect(controller.getSnapshot().isExportStale).toBe(true);

    // Undo and redo both keep export stale until re-exported
    controller.undo();
    expect(controller.getSnapshot().pages.length).toBe(1);
    expect(controller.getSnapshot().isExportStale).toBe(true);
    controller.redo();
    expect(controller.getSnapshot().pages.length).toBe(2);
    expect(controller.getSnapshot().isExportStale).toBe(true);

    // ensureFreshExport regenerates and updates bytes verified independently via pdf-lib
    const fresh = await controller.ensureFreshExport();
    expect(fresh).not.toBeNull();
    expect(fresh!.pageCount).toBe(2);
    expect(controller.getSnapshot().isExportStale).toBe(false);

    const parsed = await PDFDocument.load(await fresh!.blob.arrayBuffer());
    expect(parsed.getPageCount()).toBe(2);
    expect(parsed.getPage(0).getRotation().angle).toBe(90);
    expect(parsed.getPage(1).getRotation().angle).toBe(90);

    // Deleting a page marks export stale again
    const page2Id = controller.getSnapshot().pages[1]!.id;
    controller.deletePage(page2Id);
    expect(controller.getSnapshot().isExportStale).toBe(true);
    expect(controller.getSnapshot().pages.length).toBe(1);

    await controller.resetAll();
  });

  it('blocks photo workflow with zero input files instead of reporting success', async () => {
    const appleTpl = BUILTIN_WORKFLOW_TEMPLATES.find(t => t.id === 'tpl-apple-photo-optimizer')!;
    expect(appleTpl).toBeDefined();

    const readiness = getFlowInputReadiness(appleTpl.graph, 0);
    expect(readiness.requiresFiles).toBe(true);
    expect(readiness.isPhotoWorkflow).toBe(true);
    expect(readiness.ready).toBe(false);
    expect(readiness.message).toMatch(/Choose at least one photo/i);

    let lastStatus: string | undefined;
    await expect(
      runFlowWorkflowDag({
        runId: 'test-empty-run',
        graph: appleTpl.graph,
        stagedInputFiles: [],
        ownerId: 'test-flow',
        createdAssetIds: [],
        signal: new AbortController().signal,
        onStateChange: r => {
          lastStatus = r.status;
        },
      })
    ).rejects.toThrow(/Choose at least one photo/i);
    expect(lastStatus).toBe('failed');
  });

  it('keeps text-only workflows ready without staged files', () => {
    const textGraph: FlowGraphDefinition = {
      schemaVersion: FLOW_SCHEMA_VERSION,
      id: 'text-only',
      name: 'Text Only',
      failurePolicy: 'stop-on-error',
      maxConcurrency: 1,
      nodes: [
        {
          id: 'n1',
          typeId: 'flow.dev.json-format',
          label: 'Format JSON',
          position: { x: 0, y: 0 },
          config: {},
        },
      ],
      edges: [],
    };
    const readiness = getFlowInputReadiness(textGraph, 0);
    expect(readiness.requiresFiles).toBe(false);
    expect(readiness.ready).toBe(true);
  });
});
