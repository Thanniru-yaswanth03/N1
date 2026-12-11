import { describe, it, expect, beforeEach } from 'vitest';
import { commandRegistry } from '../src/lib/commands/registry';
import { rankCommands } from '../src/lib/commands/search';
import type { CommandContext } from '../src/lib/commands/types';
import { N1WorkspaceStore } from '../src/lib/workspace/workspace-store';
import { TOOL_REGISTRY } from '../src/lib/tools/registry';
import {
  clearRecentTools,
  getActivitySnapshot,
  recordRecentCommand,
  recordRecentTool,
  setRecentHistoryEnabled,
  toggleFavoriteTool,
} from '../src/lib/preferences/activity-store';
import {
  createCollection,
  deleteCollection,
  getCollectionsState,
  parseCollectionsState,
  renameCollection,
  addToolToCollection,
  reorderCollectionTool,
} from '../src/lib/preferences/collections-store';
import {
  createDefaultDashboardPreferences,
  getDashboardPreferences,
  moveDashboardWidget,
  parseDashboardPreferences,
  resetDashboardPreferences,
  setDashboardDensity,
  toggleDashboardWidgetPin,
  toggleDashboardWidgetVisibility,
} from '../src/lib/preferences/dashboard-store';
import { processingEngine } from '../src/lib/processing/engine';
import { createInlineOperationAdapter } from '../src/lib/tools/registry';

function createStorageMock() {
  const store = new Map<string, string>();
  return {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, String(v));
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
    clear: () => {
      store.clear();
    },
  };
}

function makeBaseContext(overrides?: Partial<CommandContext>): CommandContext {
  return {
    pathname: '/tools',
    shellMode: 'workspace',
    resolvedTheme: 'dark',
    graphicsMode: 'auto',
    effectiveGraphicsTier: 'ultra',
    hasAdminSession: false,
    openWorkspaceTabs: 0,
    favoriteSlugs: [],
    recentSlugs: [],
    recentCommandIds: [],
    lowMemoryMode: false,
    ...overrides,
  };
}

describe('N1 2.0 Phase 06: Global Command Center, Multi-Tool Workspace & Customizable Dashboard', () => {
  beforeEach(() => {
    const mockStorage = createStorageMock();
    Object.defineProperty(globalThis, 'window', {
      value: {
        localStorage: mockStorage,
        dispatchEvent: () => true,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      },
      configurable: true,
    });
  });

  it('1. Derives all 32 tools from TOOL_REGISTRY and executes natural alias & auth-aware search ranking', () => {
    const all = commandRegistry.getAll();
    const toolCmds = all.filter(c => c.category === 'tool');
    expect(toolCmds).toHaveLength(TOOL_REGISTRY.length);
    expect(toolCmds).toHaveLength(32);

    const ctx = makeBaseContext({ favoriteSlugs: ['word-counter'] });

    expect(rankCommands(all, 'convert HEIC', ctx)[0]?.command.toolSlug).toBe('image-converter');
    expect(rankCommands(all, 'images to document', ctx)[0]?.command.toolSlug).toBe('jpg-to-pdf');
    expect(rankCommands(all, 'test pattern', ctx)[0]?.command.toolSlug).toBe('regex-tester');
    expect(rankCommands(all, 'count characters', ctx)[0]?.command.toolSlug).toBe('word-counter');
    expect(rankCommands(all, 'send file', ctx)[0]?.command.id).toBe('pillar.drop');
    expect(rankCommands(all, 'dark', ctx).some(r => r.command.id === 'appearance.dark')).toBe(true);
    expect(rankCommands(all, 'low graphics', ctx)[0]?.command.id).toBe('graphics.low');

    // Authorization check for Admin Console
    const unauthAdmin = rankCommands(all, 'Admin Moderation Console', ctx).find(
      r => r.command.id === 'admin.console'
    );
    expect(unauthAdmin?.availability).toBe('disabled');

    const authAdmin = rankCommands(
      all,
      'Admin Moderation Console',
      makeBaseContext({ hasAdminSession: true })
    ).find(r => r.command.id === 'admin.console');
    expect(authAdmin?.availability).toBe('available');

    // Destructive actions declare explicit confirmation
    expect(commandRegistry.getById('workspace.clear-tabs')?.requiresConfirmation).toBe(true);
    expect(commandRegistry.getById('dashboard.reset-layout')?.requiresConfirmation).toBe(true);
    expect(commandRegistry.getById('settings.clear-recents')?.requiresConfirmation).toBe(true);
  });

  it('2. Manages multi-tool workspace instances, split panes, resource limits, and active-job guards', async () => {
    const ws = new N1WorkspaceStore();

    // Open two independent instances of the same utility
    const first = ws.openTool('json-formatter', 'new-tab');
    const second = ws.openTool('json-formatter', 'new-tab');
    expect(first.ok && second.ok).toBe(true);
    expect(first.tab?.instanceId).not.toBe(second.tab?.instanceId);

    // Instance state slots are cleanly isolated
    ws.setInstanceSlot(first.tab!.instanceId, 'json_input', '{"a":1}');
    ws.setInstanceSlot(second.tab!.instanceId, 'json_input', '{"b":2}');
    expect(ws.getInstanceSlot<string>(first.tab!.instanceId, 'json_input')).toBe('{"a":1}');
    expect(ws.getInstanceSlot<string>(second.tab!.instanceId, 'json_input')).toBe('{"b":2}');

    // Split screen & clamped ratio boundaries
    ws.moveTabToPane(second.tab!.tabId, 'right');
    expect(ws.getSnapshot().layout).toBe('split-horizontal');
    ws.setSplitRatio(0.95);
    expect(ws.getSnapshot().splitRatio).toBe(0.72);
    ws.setSplitRatio(0.05);
    expect(ws.getSnapshot().splitRatio).toBe(0.28);

    ws.swapPanes();
    expect(ws.getSnapshot().leftTabId).toBe(second.tab!.tabId);
    expect(ws.getSnapshot().rightTabId).toBe(first.tab!.tabId);

    // Pinning keeps pinned tab at head and reopen restores closed tabs cleanly
    ws.togglePinTab(first.tab!.tabId);
    expect(ws.getSnapshot().tabs[0]?.tabId).toBe(first.tab!.tabId);
    ws.closeTab(second.tab!.tabId);
    expect(ws.getSnapshot().closedTabs).toHaveLength(1);
    const restored = ws.reopenLastClosedTab();
    expect(restored.ok).toBe(true);

    // Enforce heavy media resource limit (maxHeavyTabs = 3)
    const h1 = ws.openTool('image-converter', 'new-tab');
    const h2 = ws.openTool('jpg-to-pdf', 'new-tab');
    const h3 = ws.openTool('image-compressor', 'new-tab');
    const h4 = ws.openTool('image-resizer', 'new-tab');
    expect(h1.ok && h2.ok && h3.ok).toBe(true);
    expect(h4.ok).toBe(false);
    expect(h4.errorCode).toBe('HEAVY_BUDGET_REACHED');

    // Active running job triggers confirmation refusal on unforced tab close
    let releaseTask!: () => void;
    const holdPromise = new Promise<void>(resolve => {
      releaseTask = resolve;
    });
    processingEngine.registerAdapter(
      createInlineOperationAdapter({
        id: 'test.workspace.hold',
        version: '1.0.0',
        title: 'Hold Task',
        toolSlug: 'json-formatter',
        resourceClass: 'lightweight',
        cancellable: true,
        supportsBatch: false,
        executeInline: async () => {
          await holdPromise;
          return 'ok';
        },
      })
    );

    const { promise: runningJobPromise } = processingEngine.submitJob({
      operationId: 'test.workspace.hold',
      ownerId: h1.tab!.instanceId,
      config: {},
      input: null,
    });

    const blockedClose = ws.closeTab(h1.tab!.tabId, { forceCancelActiveJobs: false });
    expect(blockedClose.ok).toBe(false);
    expect(blockedClose.errorCode).toBe('ACTIVE_JOB_RUNNING');

    const forcedClose = ws.closeTab(h1.tab!.tabId, { forceCancelActiveJobs: true });
    expect(forcedClose.ok).toBe(true);
    releaseTask();
    await runningJobPromise.catch(() => undefined);
    expect(ws.getInstanceSlot(h1.tab!.instanceId, 'json_input')).toBeUndefined();
  });

  it('3. Recovers safely from corrupted dashboard/collection JSON and filters sensitive activity payloads', () => {
    const recoveredDash = parseDashboardPreferences('{not-valid-json');
    expect(recoveredDash.recoveredFromCorruption).toBe(true);
    expect(recoveredDash.widgets.length).toBe(createDefaultDashboardPreferences().widgets.length);

    const recoveredWrongVer = parseDashboardPreferences(JSON.stringify({ version: 99, widgets: [] }));
    expect(recoveredWrongVer.recoveredFromCorruption).toBe(true);

    const recoveredCols = parseCollectionsState('{"version":1,"collections":"bad"}');
    expect(recoveredCols.recoveredFromCorruption).toBe(true);
    expect(recoveredCols.collections).toEqual([]);

    // Dashboard mutations & reset
    setDashboardDensity('compact');
    toggleDashboardWidgetVisibility('session-processing');
    toggleDashboardWidgetPin('open-workspace');
    moveDashboardWidget('recent-activity', 'up');
    const updatedDash = getDashboardPreferences();
    expect(updatedDash.density).toBe('compact');
    expect(updatedDash.widgets.find(w => w.id === 'session-processing')?.visible).toBe(false);
    resetDashboardPreferences();
    expect(getDashboardPreferences().density).toBe('comfortable');

    // Collections CRUD
    const col = createCollection({ name: '  \x00API Suite  ', toolSlugs: ['json-formatter', 'invalid-slug'] });
    expect(col.name).toBe('API Suite');
    expect(col.toolSlugs).toEqual(['json-formatter']);
    addToolToCollection(col.id, 'regex-tester');
    reorderCollectionTool(col.id, 'regex-tester', 'up');
    renameCollection(col.id, 'Core Dev');
    const savedCol = getCollectionsState().collections[0];
    expect(savedCol?.name).toBe('Core Dev');
    expect(savedCol?.toolSlugs).toEqual(['regex-tester', 'json-formatter']);
    deleteCollection(col.id);
    expect(getCollectionsState().collections).toHaveLength(0);

    // Privacy boundary: activity tracking rejects arbitrary strings/filenames/tokens/drop codes
    toggleFavoriteTool('json-formatter');
    toggleFavoriteTool('malicious-secret-filename.pdf');
    recordRecentTool('eyJhbGciOiJIUzI1NiJ9.secret');
    recordRecentTool('regex-tester');
    recordRecentCommand('drop-code:7K2M9X');
    recordRecentCommand('tool.json-formatter');
    const snap = getActivitySnapshot();
    expect(snap.favorites).toEqual(['json-formatter']);
    expect(snap.recentTools).toEqual(['regex-tester']);
    expect(snap.recentCommands).toEqual(['tool.json-formatter']);

    setRecentHistoryEnabled(false);
    expect(getActivitySnapshot().recentTools).toEqual([]);
    expect(getActivitySnapshot().recentCommands).toEqual([]);
    clearRecentTools();
  });
});
