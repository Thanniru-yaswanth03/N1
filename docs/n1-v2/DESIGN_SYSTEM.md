# N1 2.0 Design System & Adaptive 3D / Motion Architecture

## 1. Current Baseline Audit (`globals.css` & `tailwind.config.ts`)

### Existing Tokens
- **Themes:** Controlled via `[data-theme='dark']` (default SSR) and `[data-theme='light']`, managed by `ThemeProvider` (`n1-theme` in `localStorage`, defaulting to `'system'`) and an anti-flash inline `<script>` in `apps/web/src/app/layout.tsx`.
- **Palette:**
  - Dark surfaces: `--color-bg: #09090f`, `--color-surface: #111118`, `--color-surface-raised: #1a1a26`, `--color-surface-overlay: #20202e`, `--color-border: #2a2a3c`.
  - Light surfaces: `--color-bg: #f8f8fc`, `--color-surface: #ffffff`, `--color-surface-raised: #f0f0f8`, `--color-surface-overlay: #e8e8f4`.
  - Accents: `n1-purple: #7C3AED` (`light: #9D5FF5`), `n1-gold: #F5C518` (`light: #FFD740`), semantic `#22C55E` / `#EF4444` / `#F59E0B`.
- **Declared Typography:** `Inter`, `Satoshi`, `JetBrains Mono` in Tailwind/CSS.

### Verified Baseline Visual, Contrast, Motion & A11y Defects
Captured during Phase 00 code audit + 252-check Playwright sweep (`docs/screenshots/n1-v2-baseline/`):
1. **Zero bundled font files:** Neither `next/font` nor `@font-face` / WOFF2 files exist; Chromium reports `loadedFontsCount: 0` across all routes and falls back to OS system fonts.
2. **Broken Light-Mode Parity:**
   - Zero `dark:` utility usages across `apps/web/src`.
   - `duel/*` (`w1366_light__duel_code_.png`), `board/*`, and `BoardHeader`/`BoardToolbar`/`BoardChatDrawer`/`ParticipantsModal` hardcode `bg-black` / `bg-zinc-900` / `text-white` against a white `#FFFFFF` floating `Navbar`.
   - Tools & Calculators (`CalculatorTools.tsx`, `DeveloperTools.tsx`, `TextTools.tsx`, `ImagePdfTools.tsx`) mix light `#FFFFFF` surfaces with low-contrast `text-white` / `text-purple-300`, while `Toolbox` / `Temporary by design.` yellow-violet gradients appear washed out on `#F8F8FC` (`w390_light__tools.png`, `w1920__home.png`).
3. **Banner Overlap at `320px` (`w320__home.png`):** Inside `FirstUseGuide.tsx`, the `×` close button physically overlaps the top-right edge of the `FIRST VISIT` pill badge at `320×568`.
4. **Clipped Controls Masked by `overflow-x: hidden`:**
   - `/tools/json-formatter` at `320px`: `"Minify JSON"` button overflows viewport (`right: 327px > 320px`).
   - `/design-system` at `320px`: `"Audit Log"` tab overflows viewport (`right: 328px > 320px`).
   - `/board/[code]` at `< 640px` & `768px`: `BoardHeader` hides `Share` below `sm:` and pushes `Share` outside the `768px` viewport due to non-shrinking `shrink-0` clusters (`responsive-audit.spec.ts` failures).
5. **Non-Functional Utility Classes:** `animate-in`, `animate-fadeIn`, `backdrop-blur-xs`, `w-4.5`, `scale-115`, `hidden xs:` generate no CSS rules because `tailwindcss-animate` and matching utilities are absent.
6. **Touch Targets (`< 40px` on Mobile):** Present on all `14` audited routes (Navbar logo `68×32`, Command Palette icon `36×28`, theme button `34×34`, small tool action chips).
7. **Accessibility & Motion Deficits:**
   - Invalid nested `<main>` landmarks on `/tools/*` and `/board/[code]`.
   - Zero `prefers-reduced-motion` media queries or reduced-motion runtime checks.
   - Missing modal focus traps/restoration (`Modal`, `CommandPalette`, `RecentDropsDrawer`), `div`-as-button rows (`CommandPalette`, `DuelResults`), and missing `aria-label` on `drop/page.tsx` security inputs.
   - Generic visual boilerplate: uniform glow-card grids, repetitive violet pill badges (`Anonymous · Zero-Account Platform`), and idle `requestAnimationFrame` spinning in `BoardCanvas`.

---

## 2. N1 2.0 Target Design Identity ("Precision Privacy Instrument")

- **Aesthetic Direction:** Precision engineering utility merging Swiss typographic rigor (Linear / Vercel / Raycast) with tactile spatial instrument controls (Spline / Figma) rather than generic "cyber purple gradients".
- **Spatial Materiality:** Crisp hairline borders (`1px` subtle luminance transitions), disciplined surface elevation ladder (`bg -> surface -> panel -> modal`), restrained accent usage where violet/amber/emerald strictly communicate state, focus, and live cryptographic or collaborative signals rather than decorative wallpaper.
- **Per-Pillar Custom Workspaces:**
  - **Portal (`/`):** Interactive adaptive 3D hero focal point + asymmetric capability bento with instant Drop retrieval dock.
  - **Drop (`/drop`, `/d/[code]`):** Courier/vault aesthetic with clear file manifest, encryption/expiry telemetry, and zero-distraction recipient vault.
  - **Board (`/board/[code]`):** Edge-to-edge precision drafting studio with collapsible floating inspector, compact mobile bottom sheet, and crisp vector/touch zoom controls.
  - **Duel (`/duel/[code]`):** High-contrast esports-meets-terminal match stage with theme-consistent dark & light arenas.
  - **Tools (`/tools`, `/tools/[slug]`):** IDE-style workbench split pane with local Worker status indicators and zero horizontal clipping down to `320px`.

---

## 3. Adaptive 3D & Motion Engine Blueprint (Planned Phases 03–04)

| Quality Tier | Trigger / Hardware Profile | 3D & WebGL Behavior | Motion & Transitions | Budget Safeguards |
|---|---|---|---|---|
| **`Ultra`** | Desktop GPU (`deviceMemory >= 8`, `cores >= 8`, WebGL2, AC power/capable) | Full interactive 3D hero geometry + subtle shader lighting + micro-parallax | Spring physics + layout transitions + View Transitions API | Pauses cleanly via `IntersectionObserver` & `document.hidden`; suspends while Web Workers run |
| **`High`** | Standard laptops / tablets | Simplified low-poly 3D mesh, capped DPR (`<= 1.5`), no post-processing passes | Crisp 150–240ms GPU-composited transforms | Yields frame budget during active canvas drawing or file ZIP streaming |
| **`Balanced`** *(Conservative Default)* | Mid-tier devices / unknown GPU | Static crisp WebGL frame or lightweight 2D canvas/SVG spatial graphic on non-critical views | Fast ease-out micro-transitions (`<= 180ms`) | Zero continuous background rAF loops |
| **`Low`** | Low-memory mobile (`deviceMemory <= 4`, `cores <= 4`, Save-Data) | Pure CSS/SVG spatial vector graphics (WebGL disabled) | Essential state transitions only | Preserves battery and browser tab memory for Image Converter / Drop |
| **`Reduced Motion`** | `(prefers-reduced-motion: reduce)` or user override | Static high-craft vector artwork (zero camera/loop animation) | Opacity crossfade only (`<= 100ms`), no spatial transform shifts | Full WCAG 2.3.3 compliance |

- User-selectable quality switcher persisted locally alongside `n1-theme` so users on any hardware can step up to `Ultra` or lock `Reduced Motion`.
- Strict lifecycle contract: every Three.js/R3F or Canvas renderer must implement `.dispose()` (`geometry`, `material`, `texture`, `renderer.dispose()` / WebGL context cleanup) on unmount.
