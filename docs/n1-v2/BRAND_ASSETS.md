# N1 2.0 Brand, Typography & Screenshot Asset Registry

> **Branch:** `n1-v2` (Phase 02) — Original vector brand assets & self-hosted SIL OFL 1.1 typography. All brand SVGs and illustrations were authored directly for N1 (`MIT` project license, zero stock assets).

---

## 1. Vector Brand Marks & Illustrations

| Asset | File | Raw Size | Notes |
|---|---|---|---|
| Favicon | `apps/web/public/favicon.svg` | `668 B` | Crisp high-contrast dark obsidian rounded square + geometric monogram `N` + cyan pillar node |
| App Icon | `apps/web/public/icon.svg` | `691 B` | High-DPI vector icon for Apple touch / Web Manifest |
| Brand Mark & Wordmark | `apps/web/src/components/brand/BrandLogo.tsx` | React SVG | Exports `BrandMark` & `BrandLogo` across themes (`auto`, `dark`, `light`, `monochrome`, `high-contrast`), sizes (`sm`, `md`, `lg`, `xl`), and pillars (`default`, `drop`, `board`, `duel`, `tools`) |
| Graphic Primitives | `apps/web/src/components/brand/Graphics.tsx` | React SVG | Original vector `PortalHeroGraphic`, `PillarMotif` (`sm`/`md`/`lg`), `EmptyIllustration`, and `SubtleGridBackdrop` (theme-aware via `currentColor` & `--n1-*` CSS vars) |

---

## 2. Bundled Fonts & License Compliance (`apps/web/src/fonts/`)

| Font Family | CSS Variable | Asset Path | File Size | License File & Type |
|---|---|---|---|---|
| **Plus Jakarta Sans** | `--font-sans` | `apps/web/src/fonts/plus-jakarta-sans-latin-wght-normal.woff2` | `27,348 B` | `LICENSE-PlusJakartaSans.txt` (`4,534 B`, **SIL OFL 1.1**) |
| **Space Grotesk** | `--font-display` | `apps/web/src/fonts/space-grotesk-latin-wght-normal.woff2` | `22,288 B` | `LICENSE-SpaceGrotesk.txt` (`4,401 B`, **SIL OFL 1.1**) |
| **JetBrains Mono** | `--font-mono` | `apps/web/src/fonts/jetbrains-mono-latin-wght-normal.woff2` | `40,404 B` | `LICENSE-JetBrainsMono.txt` (`4,524 B`, **SIL OFL 1.1**) |

- Total variable font payload on disk: **`90,040 B` (`87.9 KB`)**. Loaded via `next/font/local` (`display: 'swap'`) in `apps/web/src/app/layout.tsx`.

---

## 3. Verified Phase 02 Screenshot Captures (`docs/screenshots/n1-v2-phase02/`)

All `16` optimized PNG screenshots below were captured against the built `@n1/api` + `@n1/web` production servers and visually verified:
- **Portal (`/`):** `desktop-1440-dark-home.png`, `desktop-1440-light-home.png`, `mobile-390-dark-home.png`, `mobile-390-light-home.png`
- **Design System (`/design-system`):** `desktop-1440-dark-design-system.png`, `desktop-1440-light-design-system.png`, `mobile-320-dark-design-system.png`
- **Ephemeral Drop (`/drop`):** `desktop-1440-light-drop.png`
- **Study Board (`/board` & live `/board/[code]`):** `desktop-1440-dark-board.png`, `desktop-1280-dark-board-room.png`, `desktop-1280-light-board-room.png`
- **Quably Duel (`/duel`):** `desktop-1440-light-duel.png`
- **Toolbox & Image Converter (`/tools`, `/tools/image-converter`):** `mobile-390-light-tools.png`, `desktop-1440-dark-image-converter.png`, `desktop-1440-light-image-converter.png`
- **Admin Login (`/admin/login`):** `desktop-1440-light-admin-login.png`
