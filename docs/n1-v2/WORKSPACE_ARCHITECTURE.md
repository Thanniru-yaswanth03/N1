# N1 2.0 Multi-Tool Workspace Architecture (`apps/web/src/lib/workspace/`)

> Documents workspace state management, tool-instance isolation, tab suspension/lifecycle, split-pane safeguards, and Phase 07 integration contracts introduced in Phase 06. Latest test and performance measurements live in [PHASE_06_REPORT.md](./PHASE_06_REPORT.md).

---

## 1. Workspace State & Instance Isolation (`workspace-store.ts`, `types.ts`)

- **Strict Session RAM Model (`N1WorkspaceStore`):**
  - Holds open `tabs`, `closedTabs` (slug/title/icon metadata only), `layout` (`single` | `split-horizontal` | `split-vertical`), `splitRatio` (`0.28..0.72`), `leftTabId`, `rightTabId`, `activePane`, `maximizedPane`, and `instanceStates` (`Map<instanceId, Record<string, unknown>>`).
  - **Privacy Boundary:** Arbitrary user text, filenames, credentials, and binary file contents inside tools are NEVER written to `localStorage` or encoded into URLs (`?tool=<slug>` accepts validated registered slugs only). Durable crash recovery remains scoped to Phase 17.
- **Independent Tool Instances:** Opening the same tool twice creates distinct `tabId` and `instanceId` values (`key={tab.instanceId}`), isolating React component trees, `useWorkspaceScopedState` slots, and `N1ProcessingEngine` job `ownerId`s cleanly.

---

## 2. Tab Lifecycle, Resource Limits & Processing Ownership (`WorkspaceShell.tsx`)

- **Resource Caps (`DEFAULT_WORKSPACE_PREFERENCES`):** Enforces `maxTabs = 12`, `maxHeavyTabs = 3` (`media-intensive` / `memory-intensive`), and `maxWarmLightweightMounts = 6`. Opening collections or duplicate heavy tools beyond limits returns explicit structured errors (`TAB_LIMIT_REACHED`, `HEAVY_BUDGET_REACHED`).
- **Mount & Suspension Policy:**
  - Visible active pane tab(s) always mount.
  - Any inactive tab with active or queued jobs in `processingEngine.getOwnerJobState(tab.instanceId)` stays mounted inside a `hidden` wrapper solely while processing continues so workers never abort mid-batch on tab switch.
  - Idle inactive heavy tabs unmount cleanly to release DOM/Canvas/codec handles while keeping `settings` and `File`/`opfsKey` references (`ic_items`, `ic_settings`) inside `instanceStates` via `useWorkspaceScopedState`.
  - Up to `6` recent idle lightweight tabs stay warm hidden for instant `~102 ms` switching without re-initializing DOM state.
- **Tab Close & Job Guard:** Closing a tab with running jobs returns `ACTIVE_JOB_RUNNING` and surfaces an explicit confirmation dialog (*Cancel Jobs & Close* vs *Keep Open*); forced close runs `processingEngine.cancelOwnerJobs(instanceId)` and `sharedAssetStore.clearSession(instanceId)`.

---

## 3. Desktop Split-Screen & Mobile Adaptive Workspace

- **Desktop Split View (`>= 1024px`):** Supports side-by-side horizontal split, top/bottom vertical split, pointer drag & keyboard arrow divider resizing (`aria-valuemin=28` to `aria-valuemax=72`), `Swap`, `Expand`, and `Close Pane`.
- **Container-Aware Narrow Pane Adaptation (`isNarrowPane`):** Passes `isNarrowPane` via `WorkspaceInstanceProvider` in `split-horizontal` mode so multi-column tools (`ImageConverterTool`, `JsonFormatterTool`, `Base64Tool`, `MarkdownFormatterTool`) switch to clean stacked layouts inside ~500px split panes instead of clipping controls.
- **Mobile Workspace (`< 1024px`):** Replaces desktop tabs and split panes with a single-pane header (`<Tool Title> | Tabs (N) ▾ | + | ✕`) paired with a touch-friendly `Mobile Workspace Switcher` bottom sheet (`>= 44px` touch targets).

---

## 4. Phase 07 Extension Contract

Phase 07's **Background Task Manager**, **Universal File Inspector**, and **Smart Clipboard** integrate directly with `workspaceStore` by subscribing to `processingEngine` job `ownerId`s matching `WorkspaceTab.instanceId` and calling `workspaceStore.openTool(slug, target)` cleanly.
