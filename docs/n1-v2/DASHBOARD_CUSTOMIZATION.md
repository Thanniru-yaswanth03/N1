# N1 2.0 Customizable Dashboard, Collections & Unified Activity

> Documents versioned local preference schemas, Personal Dashboard customization controls, Personal Tool Collections, and the unified activity truth introduced in Phase 06. Verification results live in [PHASE_06_REPORT.md](./PHASE_06_REPORT.md).

---

## 1. Unified Favorites & Recent Activity (`activity-store.ts`)

- **Single Canonical Source (`useActivityPreferences()`):** Keeps `AppSidebar`, `PortalQuickStudioDock`, `/tools` Catalog, `ToolLayout`, `CommandCenterDialog`, `WorkspaceToolLauncherModal`, and `/dashboard` synchronized in real time via custom `'n1:preferences-updated'` + `'storage'` events.
- **Privacy Safeguards:**
  - Every slug persisted to `n1_client_tools_favs_v1` (`+ legacy n1_favorite_tools`) and `n1_client_tools_recent_v1` (capped at `12`) is validated strictly against `getRegisteredTool(slug)`—arbitrary text, filenames, drop codes, JWTs, or secrets are silently rejected.
  - `n1_activity_prefs_v1` (`version: 1`) lets users disable local recent history (`recentHistoryEnabled: false`, clearing existing recent tools & recent commands immediately) or wipe history cleanly.

---

## 2. Personal Dashboard & Customization (`dashboard-store.ts`, `DashboardShell.tsx`)

- **Dedicated Route (`/dashboard`):** Preserves `/` Portal and `N1SpatialCore` intact while giving users a customizable workspace hub under `workspace` shell mode.
- **Versioned Schema (`n1_dashboard_config_v1`, `version: 1`):**
  - `density`: `'comfortable' | 'compact'`
  - `widgets`: `quick-launch`, `open-workspace`, `favorites`, `collections`, `recent-activity`, `session-processing`, `preferences` — strictly driven by real live session/browser data (zero fabricated counters or mock analytics).
- **Accessible Editing:** Edit Mode supports keyboard reorder (`↑` / `↓`), HTML5/pointer drag-and-drop, Pin/Unpin, Resize (`1-Col` / `Wide`), Hide/Show hidden drawer, and Reset Layout with confirmation. `parseDashboardPreferences` gracefully resets corrupt/unknown-version payloads and displays a recovery banner.

---

## 3. Personal Tool Collections (`collections-store.ts`)

- Persisted under versioned `n1_tool_collections_v1` (`version: 1`, `max 16 collections`, `max 16 tools/collection`, corrupt-JSON safe fallback).
- Supports creating, renaming (control-char sanitized, max 40 chars), deleting (deletes collection metadata only, never tools or files), pinning, customizing accent color (`accent`, `tools`, `board`, `drop`, `duel`) & icon badges, reordering/adding/removing registered tools, optional 1-click starter presets, and opening compatible tools into `/workspace` cleanly within `N1WorkspaceStore` tab and heavy-media budgets.
