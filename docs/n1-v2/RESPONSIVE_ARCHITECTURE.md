# N1 2.0 Responsive Architecture (`320px–3840px`)

> Implemented in **Phase 04 (`n1-v2`)** across `globals.css`, `WorkspacePrimitives.tsx`, `PortalQuickStudioDock.tsx`, `ToolLayout.tsx`, `ToolCard.tsx`, `tools/page.tsx`, `ImageConverterTool.tsx`, `QueueList.tsx`, `DuelArena.tsx`, `drop/page.tsx`, `board/page.tsx`, and `admin/page.tsx`.

---

## 1. Layout & Viewport Strategy

- **Overflow Containment Without Sticky Breakage:** Root `html, body` switched from `overflow-x: hidden` to `overflow-x: clip` (`apps/web/src/app/globals.css`), preserving `position: sticky` inside workspace toolbars and Admin headers without hiding genuine layout bugs.
- **Shared Responsive Primitives (`apps/web/src/components/shell/WorkspacePrimitives.tsx`):**
  - `WorkspaceContainer`: Clamps ultrawide (`2560px–3840px`) panels at `1120px` (`standard`) or `1360px` (`wide`) to preserve comfortable reading measures.
  - `AdaptiveSplitPane`: Two-column `lg:grid-cols-2` layout on desktops paired with a non-destructive mobile focus toggle (`Split Stack`, Left, Right) using CSS visibility classes rather than unmounting form state.
  - `CollapsiblePanel`: Compact disclosure wrapper for secondary controls on narrow screens.

---

## 2. Mobile & Touch Guardrails

- **iOS Safari Input Auto-Zoom Prevention:** Upgraded primary text inputs/textareas on Portal (`#homepage-drop-code-input`), Tools Search, Developer/Text tools, Drop upload/passphrase, Board Hub title, Duel Hub/Room nickname to `text-base sm:text-sm` (`16px` mobile / `14px` desktop).
- **Sticky & Bottom Bar Clearance:**
  - `MainShell` & `SiteFooter` apply `pb-24 md:pb-14` / `pb-24 md:pb-8` whenever `MobileBottomNav` (`58px + env(safe-area-inset-bottom)`) is active.
  - `ImageConverterTool` applies `pb-24 lg:pb-6` when queue items exist so its fixed mobile batch-action bar never covers the final queue item.
  - `MobileBottomNav` applies `[@media(max-height:460px)]:hidden` and unmounts on input focus so mobile landscape (`667×375`, `844×390`) and soft keyboards keep full vertical workspace room.
- **Long Content Wrapping & Light/Dark Parity:**
  - `DuelArena` enforces `break-words` and `whitespace-pre-wrap` on long technical prompts, code snippets, and answer options.
  - `/admin` migrated completely off hardcoded `#07070a`/`#12121a`/`text-white` onto Mineral Paper Light & Precision Obsidian Dark semantic `n1-*` tokens with accessible `role="tablist"`/`role="tab"` controls and horizontal table scroll wrappers.
  - `ToolCard`, `DeveloperTools`, `TextTools`, `CalculatorTools`, `ImagePdfTools`, and `QueueList` migrated hardcoded dark-only `text-*-400` status accents to WCAG-compliant semantic `n1-*` tokens.
