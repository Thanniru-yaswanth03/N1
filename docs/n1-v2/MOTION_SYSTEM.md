# N1 2.0 Motion & Interaction Architecture (`n1-v2`)

> Implemented across Phase 02–03 (`apps/web/src/lib/motion.ts`, `apps/web/src/components/motion/`, `apps/web/src/app/globals.css`).

---

## 1. Single Token Source (`motion.ts` & CSS Variables)
- **Durations:** `instant: 90ms`, `fast: 150ms`, `base: 220ms`, `panel: 280ms`, `expressive: 420ms`.
- **Easings:** `standard: cubic-bezier(0.22, 1, 0.36, 1)`, `exit: cubic-bezier(0.4, 0, 1, 1)`, `sharp: cubic-bezier(0.16, 1, 0.3, 1)`.
- **Spring Presets:** `tactile (420/32/0.9)`, `panel (320/30/1)`, `expressive (240/24/1.1)`.

---

## 2. Non-Blocking Motion Components
- **`MotionProvider.tsx`:** Loads `domAnimation` asynchronously inside `<LazyMotion>` wrapped in `<MotionConfig reducedMotion="user">`.
- **`PageTransition.tsx`:** Integrated into `SiteShell.tsx` (`MainShell`) for standard routes (skipped inside fullscreen `/board/[code]` rooms). Skips first SSR mount (`initial={false}`) so initial LCP stays `192ms`, then triggers fast GPU-composited `.n1-route-enter` (`150ms`) on client navigation without delaying Back/Forward history or click targets.
- **`MotionPrimitives.tsx`:** Uses `motion/react-m` proxies (`MotionReveal`, `InteractiveSurface`, `AnimatedPillIndicator` with `layoutId`), degrading automatically to static containers under `effectiveLevel === 'reduced-motion'`.
- **Pillar Effects:**
  - **Drop (`DropTransferVisual.tsx`):** Animated data pathway reflecting actual transfer percentage (`0–100%`) and payload count; pulse stops automatically under `reduced-motion`.
  - **Duel (`DuelArena.tsx`):** Authoritative server score badge reveal on `lastAnswerResult` without delaying input or altering timers.
  - **Board / Tools:** Zero continuous background WebGL inside active editing tools; `ToolLayout` relies purely on light CSS keyframes (`animate-in`) to keep tool bundles fast (`400 kB`).
