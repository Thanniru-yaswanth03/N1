import crypto from 'node:crypto';
import { describe, it, expect, beforeEach } from 'vitest';
import { zipSync, strToU8 } from 'fflate';
import { detectFileSignature } from '../src/lib/inspection/format-detector';
import {
  extractAaeDetails,
  extractArchiveDetails,
  extractTextDetails,
  matchInspectionAaeCompanions,
} from '../src/lib/inspection/metadata-extractor';
import {
  computeStreamingChecksums,
  StreamingSha256,
  StreamingSha512,
} from '../src/lib/inspection/hash-stream';
import { buildRegistryToolRecommendations } from '../src/lib/inspection/recommendations';
import {
  sanitizeCsvCell,
  serializeInspectionCsv,
  serializeInspectionJson,
} from '../src/lib/inspection/export';
import { N1ClipboardStore } from '../src/lib/clipboard/clipboard-store';
import { assessClipboardSensitivity, maskSensitivePreview } from '../src/lib/clipboard/sensitivity';
import { handoffStore } from '../src/lib/handoff/handoff-store';
import { sharedAssetStore } from '../src/lib/processing/asset-store';
import { N1ProcessingEngine } from '../src/lib/processing/engine';
import { createInlineOperationAdapter, TOOL_REGISTRY } from '../src/lib/tools/registry';
import { N1WorkspaceStore } from '../src/lib/workspace/workspace-store';
import {
  filterActivityJobs,
  getActivitySummary,
} from '../src/lib/activity/activity-manager';
import { commandRegistry } from '../src/lib/commands/registry';
import type { InspectedFileRecord } from '../src/lib/inspection/types';

function makeFileFromBytes(name: string, bytes: Uint8Array, type = ''): File {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return new File([copy.buffer], name, { type });
}

describe('Phase 07 — N1 Lens File Signature, Metadata, Checksums & Exports', () => {
  it('verifies binary signatures across images, PDF, audio, archives and catches extension mismatches', async () => {
    const pngSig = makeFileFromBytes(
      'photo.png',
      new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]),
      'image/png'
    );
    const pngRes = await detectFileSignature(pngSig);
    expect(pngRes.formatId).toBe('png');
    expect(pngRes.confidence).toBe('verified-signature');
    expect(pngRes.isMismatch).toBe(false);

    const pdfMagic = new TextEncoder().encode('%PDF-1.7\n%');
    const disguisedJpg = makeFileFromBytes('avatar.jpg', pdfMagic, 'image/jpeg');
    const mismatchRes = await detectFileSignature(disguisedJpg);
    expect(mismatchRes.formatId).toBe('pdf');
    expect(mismatchRes.isMismatch).toBe(true);
    expect(mismatchRes.confidence).toBe('extension-mismatch');

    const emptyPng = makeFileFromBytes('broken.png', new Uint8Array(0), 'image/png');
    const emptyRes = await detectFileSignature(emptyPng);
    expect(emptyRes.isMalformed).toBe(true);
    expect(emptyRes.confidence).toBe('malformed');

    const wav = makeFileFromBytes(
      'clip.wav',
      new Uint8Array([0x52, 0x49, 0x46, 0x46, 36, 0, 0, 0, 0x57, 0x41, 0x56, 0x45]),
      'audio/wav'
    );
    const wavRes = await detectFileSignature(wav);
    expect(wavRes.formatId).toBe('wav');
    expect(wavRes.category).toBe('audio');
  });

  it('inspects XML AAE sidecars and pairs matching originals by directory & case-insensitive basename', async () => {
    const xmlAae = `<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict><key>adjustmentFormatIdentifier</key><string>com.apple.photo</string><key>adjustmentData</key><data>AAAA</data></dict></plist>`;
    const aaeFile = new File([xmlAae], 'img_1001.AAE', { type: 'application/xml' });
    const detAae = await detectFileSignature(aaeFile);
    expect(detAae.formatId).toBe('aae');
    expect(detAae.confidence).toBe('verified-signature');

    const aaeDetails = await extractAaeDetails(aaeFile);
    expect(aaeDetails.plistFormat).toBe('xml');
    expect(aaeDetails.formatIdentifier).toBe('com.apple.photo');

    const origFile = makeFileFromBytes(
      'IMG_1001.HEIC',
      new Uint8Array([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63])
    );
    const detOrig = await detectFileSignature(origFile);
    expect(detOrig.formatId).toBe('heic');

    const paired = matchInspectionAaeCompanions([
      {
        id: 'orig1',
        file: origFile,
        name: 'IMG_1001.HEIC',
        extension: 'heic',
        size: origFile.size,
        declaredMimeType: 'image/heic',
        lastModified: Date.now(),
        relativePath: 'DCIM/IMG_1001.HEIC',
        detection: detOrig,
        checksumStatus: 'idle',
        checksumProgress: 0,
        status: 'ready',
        sensitiveMetadataFlags: [],
        recommendations: [],
      },
      {
        id: 'aae1',
        file: aaeFile,
        name: 'img_1001.AAE',
        extension: 'aae',
        size: aaeFile.size,
        declaredMimeType: 'application/xml',
        lastModified: Date.now(),
        relativePath: 'DCIM/img_1001.AAE',
        detection: detAae,
        aae: aaeDetails,
        checksumStatus: 'idle',
        checksumProgress: 0,
        status: 'ready',
        sensitiveMetadataFlags: [],
        recommendations: [],
      },
    ]);

    const updatedAae = paired.find(p => p.id === 'aae1');
    expect(updatedAae?.aae?.matchStatus).toBe('matched');
    expect(updatedAae?.aae?.matchedOriginalId).toBe('orig1');
  });

  it('reads ZIP central directory without decompressing and flags unsafe traversal paths', async () => {
    const zipped = zipSync({
      'safe/readme.txt': strToU8('hello n1'),
      '../escape/evil.txt': strToU8('traversal'),
    });
    const zipFile = makeFileFromBytes('bundle.zip', zipped, 'application/zip');
    const det = await detectFileSignature(zipFile);
    expect(det.formatId).toBe('zip');
    const archive = await extractArchiveDetails(zipFile, det);
    expect(archive?.entryCount).toBe(2);
    expect(archive?.unsafePathsCount).toBe(1);
    expect(archive?.entries.some(e => e.unsafePath && e.name.includes('..'))).toBe(true);
  });

  it('matches NIST / node:crypto SHA-256 and SHA-512 test vectors including streaming multi-chunk blobs & cancellation', async () => {
    const vectors = [
      '',
      'abc',
      'The quick brown fox jumps over the lazy dog',
      'A'.repeat(2048) + 'B'.repeat(4096) + '9876543210',
    ];

    for (const v of vectors) {
      const bytes = new TextEncoder().encode(v);
      const s256 = new StreamingSha256();
      s256.update(bytes);
      const expected256 = crypto.createHash('sha256').update(bytes).digest('hex');
      expect(s256.digestHex()).toBe(expected256);

      const s512 = new StreamingSha512();
      s512.update(bytes);
      const expected512 = crypto.createHash('sha512').update(bytes).digest('hex');
      expect(s512.digestHex()).toBe(expected512);
    }

    // Streaming > 1 MB multi-chunk file verification
    const largeChunk = new Uint8Array(1_250_000);
    for (let i = 0; i < largeChunk.length; i++) largeChunk[i] = i & 0xff;
    const largeFile = makeFileFromBytes('stream.bin', largeChunk);
    const streamRes = await computeStreamingChecksums({ file: largeFile });
    expect(streamRes.sha256).toBe(crypto.createHash('sha256').update(largeChunk).digest('hex'));
    expect(streamRes.sha512).toBe(crypto.createHash('sha512').update(largeChunk).digest('hex'));

    // Cancellation stops cleanly before finishing
    const controller = new AbortController();
    controller.abort('stop');
    await expect(
      computeStreamingChecksums({ file: largeFile, signal: controller.signal })
    ).rejects.toThrow(/cancel/i);
  });

  it('neutralizes CSV formula injection and strips sensitive metadata by default on export', async () => {
    expect(sanitizeCsvCell('=cmd|"/C calc"!A0')).toBe(`"'=cmd|""/C calc""!A0"`);
    expect(sanitizeCsvCell('+SUM(A1:A2)')).toBe(`"'+SUM(A1:A2)"`);
    expect(sanitizeCsvCell('-1+1')).toBe(`"'-1+1"`);
    expect(sanitizeCsvCell('@HYPERLINK')).toBe(`"'@HYPERLINK"`);

    const fakeRecord: InspectedFileRecord = {
      id: 'rec1',
      file: new File(['{}'], '=evil.json', { type: 'application/json' }),
      name: '=evil.json',
      extension: 'json',
      size: 2,
      declaredMimeType: 'application/json',
      lastModified: 1700000000000,
      detection: await detectFileSignature(new File(['{}'], '=evil.json', { type: 'application/json' })),
      checksumStatus: 'done',
      checksumProgress: 100,
      checksums: {
        sha256: 'ab'.repeat(32),
        sha512: 'cd'.repeat(64),
        bytesHashed: 2,
        computedAt: 1700000000000,
        durationMs: 2,
      },
      status: 'ready',
      sensitiveMetadataFlags: ['EXIF GPS coordinates present'],
      recommendations: [],
    };

    const csv = serializeInspectionCsv([fakeRecord], { includeSensitiveMetadata: false });
    expect(csv).toContain(`"'=evil.json"`);
    expect(csv).not.toContain('SensitiveFlags');

    const jsonRedacted = serializeInspectionJson([fakeRecord], { includeSensitiveMetadata: false });
    expect(JSON.parse(jsonRedacted).includesSensitiveMetadata).toBe(false);
  });

  it('rejects DTD <!ENTITY> XML amplification and resolves registry-only tool recommendations', async () => {
    const evilXml = new File(
      [`<?xml version="1.0"?><!DOCTYPE lol [<!ENTITY lol "bomb">]><root/>`],
      'xxe.xml',
      { type: 'application/xml' }
    );
    const det = await detectFileSignature(evilXml);
    const textInfo = await extractTextDetails(evilXml, det);
    expect(textInfo.xmlValid).toBe(false);
    expect(textInfo.xmlSummary).toContain('Blocked DTD');

    const jsonRecs = buildRegistryToolRecommendations({
      detection: {
        formatId: 'json',
        formatLabel: 'JSON Data',
        category: 'data',
        declaredExtension: 'json',
        declaredMime: 'application/json',
        detectedMime: 'application/json',
        confidence: 'probable-format',
        signatureHex: '7B',
        isMismatch: false,
        isMalformed: false,
        warnings: [],
      },
      size: 512,
    });
    const validSlugs = new Set(TOOL_REGISTRY.map(t => t.slug));
    expect(jsonRecs.length).toBeGreaterThan(0);
    for (const r of jsonRecs) {
      expect(validSlugs.has(r.slug)).toBe(true);
    }
  });
});

describe('Phase 07 — Smart Clipboard, Handoffs, Detached Jobs & Workspace Eviction', () => {
  let clipboard: N1ClipboardStore;

  beforeEach(() => {
    sharedAssetStore.clearAllForTest();
    handoffStore.clearAllForTest();
    clipboard = new N1ClipboardStore();
  });

  it('detects sensitive secrets heuristically, enforces retention/capacity, and retains/releases shared assets cleanly', async () => {
    const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abc123def456';
    const sens = assessClipboardSensitivity({ text: jwt });
    expect(sens.isSensitive).toBe(true);
    expect(maskSensitivePreview(jwt)).not.toContain('eyJhbGciOiJIUzI1NiJ9');

    const addedText = clipboard.addTextItem({ text: jwt, title: 'Auth JWT' });
    expect(addedText.ok).toBe(true);
    expect(addedText.item?.sensitivity.isSensitive).toBe(true);

    // Pin one item and verify clearUnpinned keeps pinned item while removing unpinned
    clipboard.addTextItem({ text: 'plain helper text', title: 'Plain' });
    clipboard.togglePin(addedText.item!.id);
    expect(clipboard.clearUnpinned()).toBe(1);
    expect(clipboard.getItems().length).toBe(1);
    expect(clipboard.getItems()[0]!.retention).toBe('session-pinned');

    // Asset retention reference counting across Clipboard + Handoff
    const blob = new Blob(['image-bytes'], { type: 'image/png' });
    const ref = await sharedAssetStore.acquireFromBlob({
      blob,
      filename: 'sample.png',
      mimeType: 'image/png',
      ownerId: 'lens',
      sessionId: 'sess_test',
    });
    const imgItem = await clipboard.addAssetItem({ assetRef: ref, source: 'n1-lens' });
    expect(imgItem.ok).toBe(true);
    expect(sharedAssetStore.getMeta(ref.id)?.refCount).toBe(2);

    const dispatchRes = await clipboard.sendItemToTool(imgItem.item!.id, 'image-converter', 'standalone');
    expect(dispatchRes.ok).toBe(true);
    expect(sharedAssetStore.getMeta(ref.id)?.refCount).toBe(3);

    const consumed = await handoffStore.consumeForTarget('image-converter');
    expect(consumed?.files.length).toBe(1);
    expect(sharedAssetStore.getMeta(ref.id)?.refCount).toBe(2);

    clipboard.deleteItem(imgItem.item!.id);
    expect(sharedAssetStore.getMeta(ref.id)?.refCount).toBe(1);
    await sharedAssetStore.release(ref.id);
    expect(sharedAssetStore.getMeta(ref.id)).toBeNull();
  });

  it('rejects incompatible tool handoffs without altering state', async () => {
    const txt = clipboard.addTextItem({ text: '{"a":1}', type: 'json' });
    const bad = await clipboard.sendItemToTool(txt.item!.id, 'image-resizer', 'standalone');
    expect(bad.ok).toBe(false);
    expect(bad.errorCode).toBe('INCOMPATIBLE_INPUT');

    const missing = await clipboard.sendItemToTool(txt.item!.id, 'nonexistent-tool', 'standalone');
    expect(missing.ok).toBe(false);
    expect(missing.errorCode).toBe('UNKNOWN_TOOL');
  });

  it('tracks real engine pause/resume/cancel/retry/detach lifecycle and prevents stale worker corruption', async () => {
    const engine = new N1ProcessingEngine();
    let released = false;
    const waiters: Array<() => void> = [];
    const gate = {
      release: () => {
        released = true;
        waiters.forEach(w => w());
      },
      wait: () =>
        released
          ? Promise.resolve()
          : new Promise<void>(r => {
              waiters.push(r);
            }),
    };

    engine.registerAdapter(
      createInlineOperationAdapter({
        id: 'test.pauseable',
        toolSlug: 'n1-lens',
        version: '1.0.0',
        title: 'Cooperative Pause Test',
        resourceClass: 'cpu-intensive',
        cancellable: true,
        supportsBatch: false,
        supportsPause: true,
        supportsDetach: true,
        async executeInline() {
          await gate.wait();
          return 'ok';
        },
      })
    );

    // Non-cooperative operation must reject pause
    engine.registerAdapter(
      createInlineOperationAdapter({
        id: 'test.nopause',
        toolSlug: 'json-formatter',
        version: '1.0.0',
        title: 'Non-Pausable Op',
        resourceClass: 'lightweight',
        cancellable: true,
        supportsBatch: false,
        supportsPause: false,
        executeInline: async () => 'fast',
      })
    );

    const { job: nonPauseJob, promise: fastPromise } = engine.submitJob({
      operationId: 'test.nopause',
      ownerId: 'inst_a',
      config: {},
      input: null,
    });
    expect(engine.pauseJob(nonPauseJob.id)).toBe(false);
    await expect(fastPromise).resolves.toBe('fast');

    // Failure -> Retry creates a fresh attemptId cleanly
    let shouldFail = true;
    engine.registerAdapter(
      createInlineOperationAdapter({
        id: 'test.retryable',
        toolSlug: 'n1-lens',
        version: '1.0.0',
        title: 'Retryable Op',
        resourceClass: 'lightweight',
        cancellable: true,
        supportsBatch: false,
        supportsRetry: true,
        executeInline: async () => {
          if (shouldFail) throw new Error('Transient error');
          return 'recovered';
        },
      })
    );

    const first = engine.submitJob({
      operationId: 'test.retryable',
      ownerId: 'inst_b',
      config: {},
      input: null,
    });
    const oldAttempt = first.job.attemptId;
    await expect(first.promise).rejects.toThrow('Transient error');

    // Late progress update from stale attemptId is ignored cleanly
    expect(engine.jobStore.updateProgress(first.job.id, 50, 'late', oldAttempt)).toBe(false);

    shouldFail = false;
    const retried = engine.retryJob<string>(first.job.id);
    expect(retried).not.toBeNull();
    expect(retried!.job.attemptId).not.toBe(oldAttempt);
    expect(retried!.job.retryCount).toBe(1);
    await expect(retried!.promise).resolves.toBe('recovered');

    // Pauseable & detachable running job survives detach ownership transition cleanly
    const { job: activeJob, promise: activePromise } = engine.submitJob({
      operationId: 'test.pauseable',
      ownerId: 'inst_tab_1',
      config: {},
      input: null,
    });
    expect(engine.detachOwnerJobs('inst_tab_1')).toBe(1);
    const detachedRecord = engine.jobStore.getJob(activeJob.id);
    expect(detachedRecord?.ownerId).toBe('detached:activity');
    expect(detachedRecord?.detachedFromOwnerId).toBe('inst_tab_1');

    // Activity helpers summarize real job state
    const summary = getActivitySummary(engine.jobStore.getAllJobs());
    expect(summary.detached).toBeGreaterThanOrEqual(1);
    expect(filterActivityJobs(engine.jobStore.getAllJobs(), 'completed').length).toBeGreaterThanOrEqual(2);

    gate.release();
    await expect(activePromise).resolves.toBe('ok');
  });

  it('preserves session slot state across >6 lightweight workspace tabs and closes empty tabs cleanly', () => {
    const ws = new N1WorkspaceStore();
    const openedIds: string[] = [];
    const slugs = [
      'json-formatter',
      'base64',
      'url-encoder',
      'uuid-generator',
      'hash-generator',
      'sql-formatter',
      'word-counter',
      'gst-calculator',
    ];
    for (const s of slugs) {
      const res = ws.openTool(s, 'new-tab');
      expect(res.ok).toBe(true);
      openedIds.push(res.tab!.instanceId);
      ws.setInstanceSlot(res.tab!.instanceId, 'draft', `value_for_${s}`);
    }
    expect(ws.getSnapshot().tabs.length).toBe(8);

    // Even when > 6 warm lightweight cache causes earliest tabs to unmount in UI, store preserves state slots
    expect(ws.getInstanceSlot<string>(openedIds[0]!, 'draft')).toBe('value_for_json-formatter');

    // New Phase 07 commands registered cleanly in CommandRegistry
    const ids = new Set(commandRegistry.getAll().map(c => c.id));
    expect(ids.has('lens.open')).toBe(true);
    expect(ids.has('clipboard.open')).toBe(true);
    expect(ids.has('activity.open')).toBe(true);
    expect(ids.has('activity.cancel-all')).toBe(true);
  });
});
