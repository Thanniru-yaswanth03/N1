# N1 2.0 Design System, Typography, Themes & Motion Foundations

> Implemented in **Phase 02 (`n1-v2`)** across `@n1/config` and `@n1/web` (`apps/web/src/app/globals.css`, `apps/web/tailwind.config.ts`, `apps/web/src/components/brand/*`, `apps/web/src/components/ui/*`, and `/design-system`).

---

## 1. Visual Direction ("Precision Privacy Instrument")

N1 2.0 replaces generic dark violet SaaS glassmorphism with calm, precision software surfaces calibrated per pillar:
- **Portal (`/`):** Architectural spatial grid diagram (`PortalHeroGraphic`) linking all four instruments cleanly.
- **Drop (`--n1-pillar-drop`):** Deep Indigo transfer clarity (`#818CF8` dark / `#4338CA` light).
- **Study Board (`--n1-pillar-board`):** Mineral Cyan drafting focus (`#22D3EE` dark / `#0E7490` light) + Light/Dark adaptive canvas dot grid & high-contrast strokes.
- **Quably Duel (`--n1-pillar-duel`):** Focused Crimson competitive energy (`#FB7185` dark / `#BE123C` light).
- **Tools (`--n1-pillar-tools`):** Precision Emerald local workspace utilities (`#34D399` dark / `#047857` light).

---

## 2. Separately Crafted Dual-Theme Architecture

Rather than inverting dark mode, Dark (`[data-theme="dark"]`) and Light (`[data-theme="light"]`) define independent surface ladders, hairline borders, and WCAG 2.2 AA ink tokens inside `packages/config/src/theme.ts` and `apps/web/src/app/globals.css`:

| Semantic Token | Dark (`Precision Obsidian`) | Light (`Warm Mineral Paper`) | Usage |
|---|---|---|---|
| `--n1-bg` | `#080a10` | `#f8f7f4` | Primary canvas / document ground |
| `--n1-bg-subtle` | `#0d1018` | `#efede8` | Secondary recessed ground |
| `--n1-surface` | `#0e111b` | `#ffffff` | Primary interactive card / panel surface |
| `--n1-surface-elevated` | `#141826` | `#ffffff` | Popovers, dialogs, hover elevation |
| `--n1-surface-recessed` | `#0a0c13` | `#f1f0eb` | Inputs, code blocks, footers |
| `--n1-text-primary` | `#f4f4f6` | `#12151f` | Headings & primary copy (`>= 14:1` contrast) |
| `--n1-text-secondary` | `#a1a7b8` | `#474f63` | Supporting body & labels (`>= 4.5:1` AA contrast) |
| `--n1-text-muted` | `#72798d` | `#5d6579` | Technical metadata, captions |
| `--n1-accent` / `-fg` | `#6d5ef6` / `#ffffff` | `#4f46e5` / `#ffffff` | Primary CTA fills & active focus |
| `--n1-accent-text` | `#a59bff` | `#4338ca` | High-contrast inline text accent links |

- **Anti-Flash Hydration:** Inline `<script>` in `apps/web/src/app/layout.tsx` resolves `localStorage.getItem('n1-theme')` or `prefers-color-scheme`, setting `data-theme` and `document.documentElement.style.colorScheme` before first paint with zero network requests.

---

## 3. Bundled Local Typography System (`next/font/local`)

Zero external font requests are emitted (`fonts.googleapis.com` / `fonts.gstatic.com` completely removed). Three variable WOFF2 files are compiled locally under `apps/web/src/fonts/` (total `90,040 B` / `87.9 KB` raw):

| Token | Typeface | Role | File & Disk Size | License |
|---|---|---|---|---|
| `--font-sans` | **Plus Jakarta Sans** | Primary UI & readable copy | `plus-jakarta-sans-latin-wght-normal.woff2` (`27,348 B`) | SIL OFL 1.1 (`LICENSE-PlusJakartaSans.txt`) |
| `--font-display` | **Space Grotesk** | Display titles & workspace headings | `space-grotesk-latin-wght-normal.woff2` (`22,288 B`) | SIL OFL 1.1 (`LICENSE-SpaceGrotesk.txt`) |
| `--font-mono` | **JetBrains Mono** | Drop codes, cron/regex, technical specs, stats | `jetbrains-mono-latin-wght-normal.woff2` (`40,404 B`) | SIL OFL 1.1 (`LICENSE-JetBrainsMono.txt`) |

Responsive fluid scale tokens (`--n1-text-display: clamp(2rem, 4.2vw, 3.35rem)`, `--n1-text-title: clamp(1.45rem, 2.5vw, 2.15rem)`, `--n1-text-body: 0.9375rem`) are configured in `packages/config/src/theme.ts` and `apps/web/tailwind.config.ts`.

---

## 4. Shared Component & Motion Foundations

- **27 Shared UI Exports (`apps/web/src/components/ui/index.ts`):** `Button`, `Badge`, `Card` (+ `CardHeader/Title/Content/Footer`), `Input`, `Textarea`, `Select`, `Switch`, `ChoiceControl` (`Checkbox`/`Radio`/`RadioGroup`), `Slider`, `Tabs`, `DropdownMenu`, `Tooltip`, `Modal`, `Sheet`, `ToastContainer`, `ProgressBar`, `Countdown`, `StatusIndicator`, `FileCard`, `CodeBlock`, `ResponsiveTable`, `WorkspacePanel`, `EmptyState`, `Skeleton`/`LoadingOverlay`/`Spinner`, `ErrorState`, `Navbar`, `Breadcrumbs`, `CommandPalette`, and `SiteShell` (`MainShell` + `SiteFooter`).
- **Motion Foundations (`apps/web/src/lib/motion.ts` & `globals.css`):** CSS transform/opacity durations (`instant 90ms`, `fast 150ms`, `normal 220ms`, `moderate 320ms`), spring easing (`--n1-ease-spring`), zero continuous idle rAF loops, and `@media (prefers-reduced-motion: reduce)` flattening transitions cleanly ahead of Phase 03 Three.js / adaptive quality controller work.

---

## 5. Adaptive 3D & Motion Engine (Implemented Phase 03)

> Full architectural details live in [GRAPHICS_ENGINE.md](GRAPHICS_ENGINE.md), [MOTION_SYSTEM.md](MOTION_SYSTEM.md), [APP_SHELL.md](APP_SHELL.md), and [RESPONSIVE_ARCHITECTURE.md](RESPONSIVE_ARCHITECTURE.md).

| Quality Tier | Trigger / Profile | Implemented Runtime Behavior (`n1-v2`) |
|---|---|---|
| `Ultra` | Capable wide desktop + WebGL2 + no reduced-motion | Sharp faceted crystal prism + octahedral satellite nodes, DPR cap `2x`, `84` particles, custom GLSL harmonic grid shader ring, full lighting & shadows |
| `High` | Standard desktops/laptops | Cubic satellites, DPR cap `1.6x`, `44` particles, shader ring enabled without expensive shadows |
| `Balanced` *(Mobile Default)* | Capable mobile / mid-tier laptops / omitted Safari hints | Minimal WebGL core, DPR cap `1.35x`, `18` particles, custom shaders disabled |
| `Low` | Constrained hardware, `saveData`, manual override, WebGL failure | WebGL completely disabled; renders `PortalSpatialAperture` SVG + lightweight CSS 3D pointer tilt (`SceneFallback`) |
| `Reduced Motion` | OS `(prefers-reduced-motion: reduce)` *(strict priority)* or manual override | Continuous animation loops and parallax tilt disabled cleanly; static SVG presentation |

---

## 6. Token Usage & Migration Rules for Future Phases
1. Never hardcode `#09090f`, `bg-black`, `text-white`, or `-300` dark-only Tailwind inks on themed containers — always use semantic `bg-n1-surface*`, `text-n1-text-*`, `border-n1-border`, or pillar tokens (`n1-drop`, `n1-board`, `n1-duel`, `n1-tools`). Solid filled primary buttons must pair `bg-n1-accent` with `text-n1-accent-fg` (never bare pillar fill with dark/white text).
2. Interactive controls must preserve at least `--n1-touch-min: 44px` (`min-h-[44px]` / `min-w-[44px]`) on touch targets, `:focus-visible` outlines, and keyboard Escape / focus-trap behavior.
3. Full-viewport workspace rooms (`/board/[code]`) use `MainShell` + `SiteFooter` exclusions so global chrome never overlaps floating canvas controls.
4. Compute-heavy background studios (`/tools/image-converter`, future Phase 05 engines) must register active work via `setHeavyWorkload(id, active)` so decorative 3D/GPU loops yield immediately.
