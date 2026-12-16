# N1 2.0 Adaptive Application Shell Architecture (`Phase 04`)

> Implemented in `apps/web/src/components/shell/`, `apps/web/src/components/ui/SiteShell.tsx`, `Navbar.tsx`, and `apps/web/src/app/layout.tsx`.

---

## 1. Context-Aware Shell Modes (`shell-mode.ts`)

| Shell Mode | Route Pattern | Desktop Sidebar (`lg+`) | Top Navbar | Mobile Bottom Dock (`< md`) | Site Footer |
|---|---|---|---|---|---|
| `portal` | `/` | Hidden (editorial gateway) | Visible (`max-w-[1120px]`) | Visible (auto-hides on input focus & `max-height: 460px`) | Visible |
| `workspace` | `/drop*`, `/d/*`, `/board`, `/duel`, `/tools`, `/design-system`, `/help`, `/privacy`, `/terms` | **Visible** (`236px` expanded / `68px` compact) | Offset cleanly beside sidebar | Visible (omitted on drawer open & soft keyboard) | Offset beside sidebar |
| `tool-workspace` | `/tools/[slug]` | **Visible** (`236px` expanded / `68px` compact) | Offset cleanly beside sidebar | **Hidden** (preserves tool editor & mobile Image Converter sticky bar clearance) | Offset beside sidebar |
| `board-fullscreen` | `/board/[code]` | Hidden | Hidden | Hidden (`BoardHeader` + `BoardToolbar` own viewport) | Hidden |
| `duel-focused` | `/duel/[code]` | Hidden | Compact top header (`< md` / desktop) | Hidden (preserves rapid answer button grid) | Visible |
| `admin` | `/admin`, `/admin/login` | Hidden | Hidden (`Console` sticky header owns route) | Hidden | Visible |

---

## 2. Shell State Ownership (`ShellProvider.tsx`)

- **Single Source of Truth:** `ShellProvider` derives `mode`, `activePillar`, `showDesktopSidebar`, `showMobileBottomNav`, `showNavbar`, `showFooter`, and `desktopOffsetClass` (`lg:pl-[68px]` or `lg:pl-[236px]`) from `usePathname()`.
- **Collapsible Desktop Rail (`AppSidebar.tsx`):**
  - Persists user choice in `localStorage` (`n1-sidebar-collapsed`).
  - Defaults automatically to compact icon-rail mode (`68px`) when `n1-sidebar-collapsed` is unset on compact `1024px–1279px` laptops, and expands (`236px`) at `>= 1280px`.
  - Surfaces local Quick Tools (Favorites & Recents from `localStorage`), Search trigger (`Ctrl/Cmd+K`), Theme switcher, Graphics preset link (`/design-system`), and Admin link (`/admin/login`).
- **DOM & Landmark Hygiene:**
  - Single semantic `<main id="main-content">` rendered by `MainShell`.
  - `MobileBottomNav` unmounts outside `< 768px` viewports and whenever `Navbar`'s mobile menu drawer is open or a text `<input>`/`<textarea>`/`<select>` is focused (`focusin`/`focusout`), preventing virtual keyboard crowding and duplicate navigation landmarks.
  - `Navbar` unmounts duplicate `<nav>` links on `lg+` when `AppSidebar` is active, keeping utility triggers (`Search`, `Recent Drops`, `Graphics`, `Theme`, `Create Drop`) accessible in one consistent top bar.
