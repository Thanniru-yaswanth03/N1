# N1 2.0 Implementation Status & Defect Tracker

> **Current Phase:** Phase 04 — Adaptive Application Shell, Portal Sync & Complete Responsive Experience (`COMPLETE` on `n1-v2`).  
> **Production Baseline (`main` @ `d559746`):** Live N1 v1.1 untouched (`Drop`, `Board`, `Duel`, `Admin`, `32 Tools`). Next scheduled work: **Phase 05** (Ephemeral Drop Backend Integrity & Storage Hardening).

---

## 1. Module Implementation Census (Post-Phase 04)

| Pillar / Module | Current State (`n1-v2`) | Phase 01–04 Completed Work & Next Phases |
|---|---|---|
| **Adaptive Application Shell (`shell/`)** | **Complete (Phase 04)** | 6-mode `ShellProvider`, collapsible desktop `AppSidebar` (`n1-sidebar-collapsed` + `1024px` compact auto-rail), safe-area/keyboard/landscape-aware `MobileBottomNav`, `WorkspaceContainer`, `AdaptiveSplitPane`, `CollapsiblePanel`, `overflow-x: clip`, single `<main>` landmark across all routes. |
| **Adaptive 3D & Motion Engine** | **Complete (Phase 03)** | `three 0.187.0` + `@react-three/fiber 9.8.2` + `motion 15.0.2`, `GraphicsProvider` (`Auto`, `Ultra`, `High`, `Balanced`, `Low`, `Reduced Motion`), frame hysteresis/cooldown adaptation, offscreen `IntersectionObserver` + `document.hidden` suspension, `workload-coordinator` (`ImageConverterTool`), `SceneResourceRegistry` disposal, `webglcontextlost` recovery, `GraphicsSettingsControl`, `MotionProvider`, `PageTransition`. |
| **Design System, Brand & Fonts** | **Complete (Phases 02–04)** | Original `BrandLogo` / `BrandMark`, vector SVG icons, local SIL OFL 1.1 variable WOFF2 fonts (`87.9 KB`), separated Dark Obsidian & Light Mineral Paper tokens, `27` shared UI exports, interactive `/design-system` showcase, semantic token cleanup across all tool suites. |
| **Portal (`/`) & Spatial Core** | **Enhanced & Verified (Phases 03–04)** | Flagship lazy-loaded **N1 Spatial Core** synchronized bidirectionally with inline `PortalQuickStudioDock` + local Favorites/Recent quick utilities (`LCP 212 ms`, `CLS 0.0002`), iOS zoom-safe drop lookup (`text-base sm:text-sm`). |
| **Ephemeral Drop (`/drop`, `/d/[code]`)** | **Enhanced & Hardened (Phases 01–04)** | Clear Server-Mediated Ephemeral staging copy, `DropTransferVisual`, Dark/Light contrast, `RecentDropsDrawer`, early `200MB` cap, atomic burn cleanup, `text-base sm:text-sm` mobile input guards. |
| **Study Board (`/board`, `/board/[code]`)** | **Migrated & Hardened (Phases 01–04)** | Fullscreen `BoardHeader` + `BoardToolbar`, Light/Dark canvas grid adaptation, zero WebGL contention inside canvas rooms, `text-base sm:text-sm` lobby inputs. |
| **Quably Duel (`/duel`, `/duel/[code]`)** | **Enhanced & Hardened (Phases 01–04)** | Focused `duel-focused` shell hiding distracting chrome, wrapping `break-words` technical prompts/options, authoritative Motion score reveals, `SEC-01` token separation, single-settlement guard. |
| **Developer Toolbox (`32` tools + Image Converter)** | **Integrated & Hardened (Phases 01–04)** | Compact workbench header + live `Showing X of 32` + persisted `Grid / List` layout toggle, `All Tools` back nav + Favorite star toggle in `ToolLayout`, `pb-24 lg:pb-6` mobile sticky clearance in `ImageConverterTool`, Worker yielding (`401 kB`). |
| **Admin Console (`/admin`, `/admin/login`)** | **Migrated & Hardened (Phases 01–04)** | Full Obsidian Dark & Mineral Paper Light parity (`n1-*` semantic tokens), header `← Portal` + Theme switcher, accessible `role="tablist"`/`role="tab"`, zero unauthenticated `401` login probes, `requireAdminAuth` on `/metrics`. |
