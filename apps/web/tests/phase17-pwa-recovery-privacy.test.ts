import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, beforeEach } from 'vitest';
import manifest from '../src/app/manifest';
import {
  evaluateServiceWorkerRequestPolicy,
  NEVER_CACHE_PATH_PREFIXES,
  SENSITIVE_AUTH_HEADER_NAMES,
} from '../src/lib/pwa/sw-policy';
import {
  parseRecoveryPayload,
  sanitizeJobForRecovery,
  sanitizeRecoverySnapshot,
} from '../src/lib/recovery/session-recovery';
import { DEFAULT_RECOVERY_PREFERENCES } from '../src/lib/recovery/types';
import { commandRegistry } from '../src/lib/commands/registry';
import { resolveAvailability } from '../src/lib/commands/search';
import { sharedAssetStore } from '../src/lib/processing/asset-store';
import { processingEngine } from '../src/lib/processing/engine';
import { clearStorageBucket } from '../src/lib/privacy/storage-audit';

describe('Phase 17 — PWA Manifest, Service Worker Policy, Session Recovery & Privacy Audit', () => {
  beforeEach(() => {
    sharedAssetStore.clearAllForTest();
    processingEngine.jobStore.clearAllForTest();
  });

  it('produces a valid standalone manifest with real PNG and SVG icon files on disk', () => {
    const m = manifest();
    expect(m.display).toBe('standalone');
    expect(m.start_url).toBe('/');
    expect(Array.isArray(m.icons)).toBe(true);
    const srcs = (m.icons ?? []).map(i => i.src);
    expect(srcs).toContain('/icons/n1-192.png');
    expect(srcs).toContain('/icons/n1-512.png');
    expect(srcs).toContain('/icons/n1-maskable-192.png');
    expect(srcs).toContain('/icons/n1-maskable-512.png');

    for (const file of [
      'icons/n1-192.png',
      'icons/n1-512.png',
      'icons/n1-maskable-192.png',
      'icons/n1-maskable-512.png',
    ]) {
      const bytes = readFileSync(resolve(process.cwd(), 'public', file));
      // PNG signature: 89 50 4E 47
      expect(bytes[0]).toBe(0x89);
      expect(bytes[1]).toBe(0x50);
      expect(bytes[2]).toBe(0x4e);
      expect(bytes[3]).toBe(0x47);
    }
  });

  it('keeps SW cache deny-lists strictly aligned between sw.js and sw-policy.ts', () => {
    const swSource = readFileSync(resolve(process.cwd(), 'public', 'sw.js'), 'utf8');
    for (const prefix of NEVER_CACHE_PATH_PREFIXES) {
      expect(swSource).toContain(prefix);
    }
    for (const h of SENSITIVE_AUTH_HEADER_NAMES.slice(0, 7)) {
      expect(swSource).toContain(h);
    }

    const origin = 'https://n1.local';
    expect(evaluateServiceWorkerRequestPolicy({ url: `${origin}/api/drop/create`, origin }).cacheable).toBe(false);
    expect(evaluateServiceWorkerRequestPolicy({ url: `${origin}/ws/board`, origin }).cacheable).toBe(false);
    expect(evaluateServiceWorkerRequestPolicy({ url: `${origin}/d/XYZ123`, origin }).cacheable).toBe(false);
    expect(evaluateServiceWorkerRequestPolicy({ url: `${origin}/pair`, origin }).cacheable).toBe(false);
    expect(evaluateServiceWorkerRequestPolicy({ url: `${origin}/admin`, origin }).cacheable).toBe(false);
    expect(
      evaluateServiceWorkerRequestPolicy({
        url: `${origin}/tools/json-formatter`,
        origin,
        headerNames: ['Authorization'],
      }).cacheable
    ).toBe(false);
    expect(
      evaluateServiceWorkerRequestPolicy({
        url: `${origin}/tools/json-formatter?token=secret123`,
        origin,
      }).cacheable
    ).toBe(false);
    expect(
      evaluateServiceWorkerRequestPolicy({
        url: `${origin}/tools/json-formatter`,
        origin,
        method: 'POST',
      }).cacheable
    ).toBe(false);

    const workerRes = evaluateServiceWorkerRequestPolicy({
      url: `${origin}/workers/pdf.worker.min.mjs`,
      origin,
    });
    expect(workerRes.cacheable).toBe(true);

    const toolRes = evaluateServiceWorkerRequestPolicy({
      url: `${origin}/tools/json-formatter`,
      origin,
    });
    expect(toolRes.cacheable).toBe(true);
  });

  it('strips secrets, tokens, clipboard fields, and respects opt-in draft/asset flags in session recovery', () => {
    const dirtySnapshot = {
      version: 1 as const,
      savedAt: 1000,
      expiresAt: 1000 + 3600_000,
      includesPrivateDrafts: true,
      includesRetainedAssets: false,
      lastRoute: '/workspace',
      workspace: {
        layout: 'single' as const,
        splitRatio: 0.5,
        leftTabId: 't1',
        rightTabId: null,
        activePane: 'left' as const,
        maximizedPane: null,
        tabs: [
          {
            tab: {
              tabId: 't1',
              instanceId: 'inst_1',
              slug: 'json-formatter',
              title: 'JSON Formatter',
              icon: 'code',
              resourceClass: 'lightweight' as const,
              pinned: false,
              dirty: true,
              pane: 'left' as const,
              createdAt: 1000,
              lastActivatedAt: 1000,
            },
            toolConfigState: {
              mode: 'prettify',
              password: 'super-secret-password',
              passphrase: 'drop-passphrase',
              authHeader: 'Bearer eyJhbGciOiJIUzI1NiJ9.abc.def',
              sensitiveClipboard: 'copy-secret',
              note: 'Bearer abcdef123456',
              safeText: '{"ok":true}',
              longDraft: 'x'.repeat(500),
            },
          },
        ],
      },
      studios: {
        flowDraft: {
          title: 'My Flow',
          updatedAt: 1000,
          nodeCount: 2,
          edgeCount: 1,
          serializedGraph: '{"nodes":[]}',
        },
      },
      retainedAssets: [{ assetId: 'a1', name: 'photo.jpg', mimeType: 'image/jpeg', sizeBytes: 2048 }],
      jobs: [],
    };

    // Default prefs: persistPrivateDrafts=false, retainLocalAssets=false
    const defaultSanitized = sanitizeRecoverySnapshot(dirtySnapshot, DEFAULT_RECOVERY_PREFERENCES);
    const defaultConfig = defaultSanitized.workspace.tabs[0]!.toolConfigState;
    expect(defaultConfig.mode).toBe('prettify');
    expect(defaultConfig.password).toBeUndefined();
    expect(defaultConfig.passphrase).toBeUndefined();
    expect(defaultConfig.authHeader).toBeUndefined();
    expect(defaultConfig.sensitiveClipboard).toBeUndefined();
    expect(defaultConfig.note).toBeUndefined();
    expect(defaultConfig.longDraft).toBeUndefined();
    expect(defaultSanitized.studios.flowDraft?.serializedGraph).toBeUndefined();
    expect(defaultSanitized.retainedAssets).toHaveLength(0);

    // Opt-in enabled: safe drafts retained, secrets still stripped
    const optInSanitized = sanitizeRecoverySnapshot(dirtySnapshot, {
      ...DEFAULT_RECOVERY_PREFERENCES,
      persistPrivateDrafts: true,
      retainLocalAssets: true,
    });
    const optInConfig = optInSanitized.workspace.tabs[0]!.toolConfigState;
    expect(optInConfig.password).toBeUndefined();
    expect(optInConfig.passphrase).toBeUndefined();
    expect(optInConfig.authHeader).toBeUndefined();
    expect(optInConfig.longDraft).toBe('x'.repeat(500));
    expect(optInSanitized.studios.flowDraft?.serializedGraph).toBe('{"nodes":[]}');
    expect(optInSanitized.retainedAssets).toHaveLength(1);
  });

  it('handles corrupt JSON, expired snapshots, missing files, and interrupted remote vs local jobs accurately', () => {
    expect(parseRecoveryPayload('{not-valid-json').status).toBe('corrupt');
    expect(parseRecoveryPayload({ version: 999 }).status).toBe('corrupt');

    const expired = parseRecoveryPayload(
      {
        version: 1,
        savedAt: 1000,
        expiresAt: 2000,
        workspace: { tabs: [], layout: 'single', splitRatio: 0.5, leftTabId: null, rightTabId: null, activePane: 'left', maximizedPane: null },
        studios: {},
        retainedAssets: [],
        jobs: [],
      },
      5000
    );
    expect(expired.status).toBe('expired');

    const missingCheck = parseRecoveryPayload(
      {
        version: 1,
        savedAt: 1000,
        expiresAt: 90_000,
        workspace: { tabs: [], layout: 'single', splitRatio: 0.5, leftTabId: null, rightTabId: null, activePane: 'left', maximizedPane: null },
        studios: {},
        retainedAssets: [{ assetId: 'missing-id', name: 'scan.pdf', mimeType: 'application/pdf', sizeBytes: 100 }],
        jobs: [],
      },
      2000,
      new Set(['other-id'])
    );
    expect(missingCheck.status).toBe('ok');
    if (missingCheck.status === 'ok') {
      expect(missingCheck.missingAssets).toHaveLength(1);
      expect(missingCheck.missingAssets[0]!.name).toBe('scan.pdf');
    }

    const remoteJob = sanitizeJobForRecovery({
      id: 'j_net',
      operationId: 'drop.upload',
      operationVersion: '1.0',
      ownerId: 'drop:1',
      config: {},
      inputAssetIds: [],
      outputAssetIds: [],
      state: 'running',
      priority: 'normal',
      attemptId: 'a1',
      retryCount: 0,
      createdAt: 100,
      progress: 40,
      supportsPause: false,
      supportsRetry: true,
      supportsDetach: false,
      resourceEstimate: { estimatedMemoryBytes: 1024 * 1024, requiresWorker: false, resourceClass: 'lightweight' },
    });
    expect(remoteJob.state).toBe('interrupted');
    expect(remoteJob.wasNetworkAction).toBe(true);
    expect(remoteJob.resumable).toBe(false);

    const localJob = sanitizeJobForRecovery({
      id: 'j_loc',
      operationId: 'image.convert',
      operationVersion: '1.0',
      ownerId: 'tab:1',
      config: {},
      inputAssetIds: [],
      outputAssetIds: [],
      state: 'running',
      priority: 'normal',
      attemptId: 'a2',
      retryCount: 0,
      createdAt: 100,
      progress: 55,
      supportsPause: false,
      supportsRetry: true,
      supportsDetach: false,
      resourceEstimate: { estimatedMemoryBytes: 50 * 1024 * 1024, requiresWorker: true, resourceClass: 'memory-intensive' },
    });
    expect(localJob.state).toBe('interrupted');
    expect(localJob.wasNetworkAction).toBe(false);
    expect(localJob.resumable).toBe(true);
  });

  it('protects temporary assets owned by active jobs during Privacy Center cleanup', async () => {
    const activeBlob = new Blob(['active-job-data'], { type: 'text/plain' });
    const orphanBlob = new Blob(['orphan-data'], { type: 'text/plain' });

    const activeAsset = await sharedAssetStore.acquireFromBlob({
      blob: activeBlob,
      filename: 'active.txt',
      mimeType: 'text/plain',
      ownerId: 'tab:active',
      sessionId: 'sess_active',
      retention: 'temporary',
    });
    const orphanAsset = await sharedAssetStore.acquireFromBlob({
      blob: orphanBlob,
      filename: 'orphan.txt',
      mimeType: 'text/plain',
      ownerId: 'tab:orphan',
      sessionId: 'sess_orphan',
      retention: 'temporary',
    });

    const job = processingEngine.jobStore.createJob({
      operationId: 'image.convert',
      operationVersion: '1.0',
      ownerId: 'tab:active',
      config: {},
      inputAssetIds: [activeAsset.id],
      resourceEstimate: { estimatedMemoryBytes: 16 * 1024 * 1024, requiresWorker: false, resourceClass: 'lightweight' },
    });
    processingEngine.jobStore.transition(job.id, 'running');

    const res = await clearStorageBucket('temp-assets');
    expect(res.cleared).toBe(1);
    expect(res.protectedSkipped).toBe(1);
    const remainingIds = sharedAssetStore.listActiveIds();
    expect(remainingIds).toContain(activeAsset.id);
    expect(remainingIds).not.toContain(orphanAsset.id);
  });

  it('disables network-dependent commands while offline cleanly', () => {
    const dropCmd = commandRegistry.getById('pillar.drop')!;
    const toolCmd = commandRegistry.getById('tool.json-formatter')!;
    const offlineCtx = {
      pathname: '/privacy',
      shellMode: 'workspace' as const,
      resolvedTheme: 'dark' as const,
      graphicsMode: 'balanced' as const,
      effectiveGraphicsTier: 'balanced' as const,
      hasAdminSession: false,
      openWorkspaceTabs: 0,
      favoriteSlugs: [],
      recentSlugs: [],
      recentCommandIds: [],
      lowMemoryMode: false,
      isOnline: false,
    };

    expect(resolveAvailability(dropCmd, offlineCtx).status).toBe('disabled');
    expect(resolveAvailability(toolCmd, offlineCtx).status).toBe('available');
  });
});
