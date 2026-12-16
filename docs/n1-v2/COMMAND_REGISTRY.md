# N1 2.0 Global Command Registry (`apps/web/src/lib/commands/`)

> Documents the typed command registry, local fuzzy/alias ranking pipeline, authorization gating, destructive confirmation contracts, and Command Center UI introduced in Phase 06. Latest verified test counts and timings live in [PHASE_06_REPORT.md](./PHASE_06_REPORT.md).

---

## 1. Typed Command Contract (`types.ts` & `registry.ts`)

- **`N1CommandRegistry` (`commandRegistry`):**
  - Automatically derives all **32 tools** (`tool.<slug>`) directly from Phase 05's `TOOL_REGISTRY` (`apps/web/src/lib/tools/registry.ts`) with zero duplicate tool lists, plus **N1 Lens** (`lens.open`), **N1 Clipboard** (`clipboard.open`, `clipboard.paste-system`, `clipboard.clear`), and **N1 Activity** (`activity.open`, `activity.cancel-all`, `activity.clear-completed`, `activity.clean-assets`) commands added in Phase 07.
  - Exposes built-in **Pillar**, **Workspace**, **Dashboard**, **Appearance**, **Graphics Quality**, **Processing/Privacy Settings**, **Navigation**, and **Admin** commands.
  - Exposes `commandRegistry.register(command)` (returning an unregister disposer) so Phase 07+ features (Inspector, Smart Clipboard, Task Manager, N1 Flow) can plug commands directly into the Global Command Center.
- **Security & Confirmation Rules:**
  - Zero `eval()` or arbitrary script execution from queries or imported configs.
  - `requiresAdminAuth` checks active `CommandContext.hasAdminSession` (`getStoredAdminToken()`), marking unauthenticated Admin Console commands `disabled` with an explicit reason (`Sign in via /admin/login`) while keeping `/admin` backend authorization intact.
  - Destructive commands (`workspace.clear-tabs`, `dashboard.reset-layout`, `settings.clear-recents`) require an explicit two-step inline confirmation dialog inside the palette.

---

## 2. Local Fuzzy Search & Natural Discovery (`search.ts`)

- Pure client-side scoring ranks exact title, prefix match, multi-token match, curated natural aliases (`"convert HEIC"` -> Image Converter, `"images to document"` -> JPG to PDF, `"test pattern"` -> Regex Tester, `"count characters"` -> Word Counter, `"send file"` -> Create Drop, `"dark"` -> Precision Obsidian Dark, `"low graphics"` -> Graphics Low), keyword tags, and subsequence fuzzy matches, boosted by synced Favorites and recent command history (`drop-code:*` queries are never written to command history).

---

## 3. Command Center UI & Shortcuts (`CommandPalette.tsx`, `CommandCenterDialog.tsx`)

- **Lazy Loading Split:** `CommandPalette.tsx` keeps root shared JS untouched (`103 kB`) by loading `CommandCenterDialog.tsx` via `next/dynamic(..., { ssr: false })` only when triggered (`Ctrl+K` / `Cmd+K` or header/sidebar/portal search buttons).
- **Accessible Controls:** Focus trap (`Tab` / `Shift+Tab`), focus restoration on close, `Escape` dismissal, category filter strip (`All`, `Tools`, `Workspace`, `Dashboard`, `Pillars`, `Theme & 3D`, `Settings`), mobile bottom-sheet layout (`max-h-[88dvh]`), and direct workspace execution buttons (`+ Tab`, `Split`, `Open`) on compatible utilities.
