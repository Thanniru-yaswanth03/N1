import { beforeEach, describe, expect, it } from 'vitest';
import { workspaceStore } from '../src/lib/workspace/workspace-store';
import { sharedAssetStore } from '../src/lib/processing/asset-store';
import {
  getRegisteredTool,
  TOOL_REGISTRY,
  validateToolRegistryConsistency,
} from '../src/lib/tools/registry';
import { TOOLS } from '../src/lib/tools-data';
import {
  getCommandShortcutLabels,
  isApplePlatform,
} from '../src/hooks/useCommandShortcutLabel';
import { offlinePwaManager } from '../src/lib/pwa/offline-manager';

describe('Phase 21 Regression Suite: Privacy, Catalog, Shortcuts & Workspace Ownership', () => {
  beforeEach(() => {
    workspaceStore.resetForTest();
    sharedAssetStore.clearAllForTest();
  });

  it('duplicates serializable Workspace inputs independently without cross-tab mutation', () => {
    const first = workspaceStore.openTool('json-formatter', 'new-tab');
    expect(first.ok).toBe(true);
    const sourceTab = first.tab!;
    workspaceStore.setInstanceSlot(sourceTab.instanceId, 'json_input', '{"phase":21}');
    workspaceStore.setInstanceSlot(sourceTab.instanceId, 'json_indent', 4);

    const dup = workspaceStore.duplicateTab(sourceTab.tabId);
    expect(dup.ok).toBe(true);
    const dupTab = dup.tab!;
    expect(dupTab.tabId).not.toBe(sourceTab.tabId);
    expect(dupTab.instanceId).not.toBe(sourceTab.instanceId);

    // Copied values match source
    expect(workspaceStore.getInstanceSlot(dupTab.instanceId, 'json_input')).toBe('{"phase":21}');
    expect(workspaceStore.getInstanceSlot(dupTab.instanceId, 'json_indent')).toBe(4);

    // Mutating duplicate does NOT alter source tab
    workspaceStore.setInstanceSlot(dupTab.instanceId, 'json_input', '{"phase":"edited"}');
    expect(workspaceStore.getInstanceSlot(sourceTab.instanceId, 'json_input')).toBe('{"phase":21}');
  });

  it('retains SharedAssetStore references with multi-owner ownership instead of cloning blobs', async () => {
    const opened = workspaceStore.openTool('image-metadata', 'new-tab');
    expect(opened.ok).toBe(true);
    const tabA = opened.tab!;

    const assetRef = await sharedAssetStore.acquireFromBlob({
      blob: new Blob(['pixel-bytes'], { type: 'image/png' }),
      filename: 'sample.png',
      mimeType: 'image/png',
      ownerId: tabA.instanceId,
      sessionId: tabA.instanceId,
      preferredBackend: 'memory',
    });

    workspaceStore.setInstanceSlot(tabA.instanceId, 'shared_ref', assetRef);
    const dup = workspaceStore.duplicateTab(tabA.tabId);
    expect(dup.ok).toBe(true);
    const tabB = dup.tab!;

    // Same asset ID reused, refCount incremented to 2, both instances listed as owners
    const clonedRef = workspaceStore.getInstanceSlot<typeof assetRef>(tabB.instanceId, 'shared_ref');
    expect(clonedRef?.id).toBe(assetRef.id);
    expect(sharedAssetStore.getMeta(assetRef.id)?.refCount).toBe(2);
    expect(sharedAssetStore.getOwners(assetRef.id)).toEqual(
      expect.arrayContaining([tabA.instanceId, tabB.instanceId])
    );

    // Closing source tab releases only tabA's claim; tabB retains access
    workspaceStore.closeTab(tabA.tabId, { forceCancelActiveJobs: true });
    await Promise.resolve();
    expect(sharedAssetStore.getMeta(assetRef.id)?.refCount).toBe(1);
    expect(sharedAssetStore.getMeta(assetRef.id)?.released).toBe(false);

    // Closing duplicate tab releases final claim and disposes asset cleanly
    workspaceStore.closeTab(tabB.tabId, { forceCancelActiveJobs: true });
    await Promise.resolve();
    expect(sharedAssetStore.getMeta(assetRef.id)).toBeNull();
  });

  it('marks heavy raw-file/blob tools as non-state-duplicable and opens fresh instances', () => {
    expect(getRegisteredTool('image-converter')?.supportsStateDuplication).toBe(false);
    expect(getRegisteredTool('jpg-to-pdf')?.supportsStateDuplication).toBe(false);
    expect(getRegisteredTool('json-formatter')?.supportsStateDuplication).toBe(true);

    const src = workspaceStore.openTool('image-converter', 'new-tab').tab!;
    workspaceStore.setInstanceSlot(src.instanceId, 'ic_items', [{ id: 'x', name: 'raw.heic' }]);

    const second = workspaceStore.duplicateTab(src.tabId);
    expect(second.ok).toBe(true);
    expect(workspaceStore.getInstanceSlot(second.tab!.instanceId, 'ic_items')).toBeUndefined();
  });

  it('derives platform-specific Command Center shortcuts accurately', () => {
    expect(isApplePlatform('Win32', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)')).toBe(false);
    expect(isApplePlatform('Linux x86_64', 'Mozilla/5.0 (X11; Linux x86_64)')).toBe(false);
    expect(isApplePlatform('MacIntel', 'Mozilla/5.0 (Macintosh; Intel Mac OS X)')).toBe(true);

    expect(getCommandShortcutLabels(false)).toEqual({ keycap: 'Ctrl+K', readable: 'Ctrl+K' });
    expect(getCommandShortcutLabels(true)).toEqual({ keycap: '⌘K', readable: 'Cmd+K (⌘K)' });
  });

  it('maintains 32 consistent registry tools and classifies Local OCR accurately', () => {
    const consistency = validateToolRegistryConsistency();
    expect(consistency.valid).toBe(true);
    expect(consistency.toolCount).toBe(32);
    expect(TOOLS.length).toBe(32);
    expect(TOOL_REGISTRY.length).toBe(32);

    const matrix = offlinePwaManager.getOfflineReadinessMatrix();
    const ocrRow = matrix.find(r => r.feature === 'Local OCR Studio');
    expect(ocrRow).toBeDefined();
    expect(ocrRow!.requiresNetwork).toBe(false);
    expect(ocrRow!.statusBadge).not.toBe('Network Only');
    expect(ocrRow!.reason).toMatch(/local|WASM/i);
  });
});
