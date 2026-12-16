import { describe, it, expect, beforeEach } from 'vitest';
import { unzipSync } from 'fflate';
import {
  createInlineOperationAdapter,
  getRegisteredTool,
  resolveToolSlug,
  searchRegisteredTools,
  validateToolRegistryConsistency,
} from '../src/lib/tools/registry';
import { ProcessingJobStore } from '../src/lib/processing/job-store';
import { N1ProcessingEngine } from '../src/lib/processing/engine';
import { sharedAssetStore } from '../src/lib/processing/asset-store';
import {
  createScopedResourceBucket,
  resourceLifecycle,
} from '../src/lib/processing/lifecycle';
import {
  assessImageWorkload,
  computeRecommendedConcurrency,
  estimateDecodedRgbaBytes,
} from '../src/lib/processing/resource-budget';
import {
  detectSharedCapabilities,
  resetCapabilitiesCacheForTest,
} from '../src/lib/processing/capability-detector';
import { buildStreamingZipArchives } from '../src/lib/image-converter/download-manager';
import { sanitizeErrorMessage } from '../src/lib/processing/errors';
import { clearAllWorkloadsForTest, isHeavyWorkloadActive } from '../src/lib/graphics/workload-coordinator';
import type { QueueItem } from '../src/lib/image-converter/types';

describe('N1 2.0 Phase 05: Shared Processing Engine, Registry & Lifecycle Suite', () => {
  beforeEach(() => {
    clearAllWorkloadsForTest();
    sharedAssetStore.clearAllForTest();
    resourceLifecycle.releaseAllForTestOrShutdown();
    resetCapabilitiesCacheForTest();
  });

  it('1. Validates typed Tool & Operation Registry completeness across all 32 utilities', () => {
    const report = validateToolRegistryConsistency();
    expect(report.valid).toBe(true);
    expect(report.toolCount).toBe(32);
    expect(report.operationCount).toBe(34);
    expect(report.errors).toEqual([]);

    expect(resolveToolSlug('qr-generator')).toBe('qr-code-generator');
    const qr = getRegisteredTool('qr-generator');
    expect(qr?.slug).toBe('qr-code-generator');
    expect(qr?.privacy).toBe('100-percent-client-side');
    expect(searchRegisteredTools('cron').some(t => t.slug === 'cron-parser')).toBe(true);
  });

  it('2. Enforces deterministic job state transitions and rejects stale post-cancel completions', () => {
    const store = new ProcessingJobStore();
    const job = store.createJob({
      operationId: 'image.batch.convert',
      operationVersion: '2.0.0',
      ownerId: 'sess_1',
      config: {},
      inputAssetIds: ['a1'],
      resourceEstimate: {
        resourceClass: 'media-intensive',
        estimatedMemoryBytes: 10_000_000,
        requiresWorker: true,
      },
    });

    expect(job.state).toBe('queued');
    expect(store.transition(job.id, 'running', { expectedAttemptId: job.attemptId })).toBe(true);
    expect(store.transition(job.id, 'cancelling', { cancelReason: 'User abort' })).toBe(true);

    // Late completion with old attemptId MUST fail once cancelling
    expect(
      store.transition(job.id, 'completed', {
        expectedAttemptId: job.attemptId,
        output: { ok: true },
      })
    ).toBe(false);

    expect(store.transition(job.id, 'cancelled')).toBe(true);
    expect(store.getJob(job.id)?.state).toBe('cancelled');

    // Failed jobs reset attemptId on retry cleanly
    const retryable = store.createJob({
      operationId: 'dev.regex.match',
      operationVersion: '2.0.0',
      ownerId: 'sess_1',
      config: {},
      inputAssetIds: [],
      resourceEstimate: {
        resourceClass: 'cpu-intensive',
        estimatedMemoryBytes: 1_000_000,
        requiresWorker: true,
      },
    });
    const firstAttempt = retryable.attemptId;
    expect(store.transition(retryable.id, 'running')).toBe(true);
    expect(store.transition(retryable.id, 'failed', { error: new Error('C:\\Users\\secret\\file.txt bad') })).toBe(true);
    expect(store.getJob(retryable.id)?.error?.message).not.toContain('Users\\secret');
    expect(store.transition(retryable.id, 'queued')).toBe(true);
    const secondAttempt = store.getJob(retryable.id)?.attemptId;
    expect(secondAttempt).not.toBe(firstAttempt);
    expect(store.getJob(retryable.id)?.retryCount).toBe(1);
  });

  it('3. Schedules foreground before batch, respects low-memory limits & executes inline fast-path', async () => {
    const engine = new N1ProcessingEngine();
    const order: string[] = [];

    const inlineAdapter = createInlineOperationAdapter<{ mult: number }, number, number>({
      id: 'calc.multiply',
      toolSlug: 'percentage-calculator',
      version: '2.0.0',
      title: 'Multiply',
      resourceClass: 'lightweight',
      cancellable: false,
      supportsBatch: false,
      executeInline: (n, cfg) => n * cfg.mult,
    });
    engine.registerAdapter(inlineAdapter);
    expect(engine.executeInlineFast('calc.multiply', 7, { mult: 6 })).toBe(42);

    engine.registerAdapter<{ tag: string; delayMs: number }, null, string>({
      operation: {
        id: 'heavy.test',
        toolSlug: 'image-converter',
        version: '2.0.0',
        title: 'Heavy Op',
        resourceClass: 'memory-intensive',
        cancellable: true,
        supportsBatch: true,
      },
      async run(_in, cfg, ctx) {
        order.push(`start:${cfg.tag}`);
        expect(isHeavyWorkloadActive()).toBe(true);
        await new Promise(r => setTimeout(r, cfg.delayMs));
        if (ctx.signal.aborted) throw new Error('Cancelled');
        order.push(`end:${cfg.tag}`);
        return cfg.tag;
      },
    });

    engine.setPreferences({ lowMemoryMode: true, concurrencyLimit: 3 });

    const j1 = engine.submitJob({
      operationId: 'heavy.test',
      ownerId: 'ownerA',
      priority: 'batch',
      config: { tag: 'first', delayMs: 25 },
      input: null,
    });
    const j2 = engine.submitJob({
      operationId: 'heavy.test',
      ownerId: 'ownerA',
      priority: 'batch',
      config: { tag: 'lowPri', delayMs: 10 },
      input: null,
    });
    const j3 = engine.submitJob({
      operationId: 'heavy.test',
      ownerId: 'ownerA',
      priority: 'foreground',
      config: { tag: 'highPri', delayMs: 10 },
      input: null,
    });

    await Promise.all([j1.promise, j2.promise, j3.promise]);
    // Because j1 started immediately and memory-intensive limits concurrency to 1 in lowMemoryMode,
    // highPri (queued foreground) runs immediately after j1 finishes and before lowPri!
    expect(order).toEqual([
      'start:first',
      'end:first',
      'start:highPri',
      'end:highPri',
      'start:lowPri',
      'end:lowPri',
    ]);
  });

  it('4. Computes memory budgets cleanly and rejects unsafe pixel footprints', async () => {
    expect(estimateDecodedRgbaBytes(1000, 500)).toBe(2_000_000);
    expect(
      computeRecommendedConcurrency(
        { hardwareConcurrency: 16, deviceMemoryGb: 16 },
        { autoResourceManagement: true, lowMemoryMode: true, concurrencyLimit: 4 }
      )
    ).toBe(1);

    const safe = assessImageWorkload({
      width: 4000,
      height: 3000,
      fileSizeBytes: 2_000_000,
      lowMemoryMode: false,
    });
    expect(safe.allowed).toBe(true);
    expect(safe.estimatedDecodeBytes).toBe(48_000_000);

    const tooLargeEdge = assessImageWorkload({
      width: 24_000,
      height: 2000,
      fileSizeBytes: 5_000_000,
      lowMemoryMode: false,
    });
    expect(tooLargeEdge.allowed).toBe(false);
    expect(tooLargeEdge.hint).toBeTruthy();

    const tooManyPixels = assessImageWorkload({
      width: 12_000,
      height: 12_000,
      fileSizeBytes: 5_000_000,
      lowMemoryMode: false,
    });
    expect(tooManyPixels.allowed).toBe(false);

    const caps = await detectSharedCapabilities();
    expect(typeof caps.wasm).toBe('boolean');
    expect(typeof caps.storageEstimate.supported).toBe('boolean');
    expect(sanitizeErrorMessage('/Users/alice/secret/photo.heic failed')).toContain('[local-path]');
  });

  it('5. Tracks refcounted local assets and scoped object URL lifecycle cleanup', async () => {
    const blob = new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'application/octet-stream' });
    const asset = await sharedAssetStore.acquireFromBlob({
      blob,
      filename: 'sample.bin',
      ownerId: 'tool-1',
      sessionId: 'sess_test_1',
      preferredBackend: 'memory',
      retention: 'temporary',
    });

    expect(sharedAssetStore.getStats().count).toBe(1);
    expect(sharedAssetStore.retain(asset.id)).toBe(true);
    await sharedAssetStore.release(asset.id);
    // Refcount drops from 2 -> 1, asset still readable!
    expect(await sharedAssetStore.readBlob(asset.id)).not.toBeNull();
    await sharedAssetStore.release(asset.id);
    expect(sharedAssetStore.getStats().count).toBe(0);

    // Scoped URL lifecycle tracking
    const bucket = createScopedResourceBucket();
    const origCreate = URL.createObjectURL;
    const origRevoke = URL.revokeObjectURL;
    let revokedCount = 0;
    URL.createObjectURL = () => `blob:test/${Math.random()}`;
    URL.revokeObjectURL = () => {
      revokedCount += 1;
    };
    try {
      bucket.createUrl(blob);
      bucket.createUrl(blob);
      expect(resourceLifecycle.getStats().activeUrls).toBe(2);
      bucket.dispose();
      expect(resourceLifecycle.getStats().activeUrls).toBe(0);
      expect(revokedCount).toBe(2);
    } finally {
      URL.createObjectURL = origCreate;
      URL.revokeObjectURL = origRevoke;
    }
  });

  it('6. Builds valid streaming ZIP archives verified via fflate unzipSync and supports abort cancellation', async () => {
    const bytesA = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
    const bytesB = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 9, 8, 7]);
    const itemA = {
      id: 'item_a',
      name: 'photoA.png',
      status: 'completed',
      outputName: 'photoA.jpg',
      outputRelativePath: 'folder/photoA.jpg',
      outputFormat: 'jpg',
      outputBlob: new Blob([bytesA], { type: 'image/jpeg' }),
      size: 7,
      outputSize: 7,
    } as unknown as QueueItem;
    const itemB = {
      id: 'item_b',
      name: 'photoB.webp',
      status: 'completed',
      outputName: 'photoB.png',
      outputRelativePath: 'folder/photoB.png',
      outputFormat: 'png',
      outputBlob: new Blob([bytesB], { type: 'image/png' }),
      size: 7,
      outputSize: 7,
    } as unknown as QueueItem;

    const archives = await buildStreamingZipArchives({
      items: [itemA, itemB],
      sessionId: 'sess_zip',
      preserveFolderStructure: true,
    });
    expect(archives).toHaveLength(1);

    const extracted = unzipSync(new Uint8Array(await archives[0]!.blob.arrayBuffer()));
    expect(Array.from(extracted['folder/photoA.jpg']!)).toEqual(Array.from(bytesA));
    expect(Array.from(extracted['folder/photoB.png']!)).toEqual(Array.from(bytesB));

    const ac = new AbortController();
    ac.abort();
    await expect(
      buildStreamingZipArchives({
        items: [itemA],
        sessionId: 'sess_zip_abort',
        preserveFolderStructure: false,
        signal: ac.signal,
      })
    ).rejects.toThrow(/cancelled/i);
  });
});
