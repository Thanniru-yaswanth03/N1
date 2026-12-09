# N1 2.0 Master Directive (Permanent Engineering Contract)

> Preserved verbatim from project direction so every future phase and agent session operates under identical standards.

## 1. Premium Product Standard
- N1 must look, feel, and behave like a professionally designed commercial software product — original and cohesive across **Drop**, **Board**, **Duel**, **Tools**, and all new studios.
- Required craft elements: interactive 3D elements, spatial depth, smooth spring animations, cinematic transitions, contextual micro-interactions, lightweight dynamic lighting, crafted typography, hierarchy, custom graphics/visualizations, responsive gestures, clean loading/empty states, professional editing workspaces, consistent dark & light themes, and meaningful animated feedback.
- Explicitly avoid: generic AI-generated card layouts, excessive gradients, predictable violet-heavy themes, unnecessary glassmorphism, oversized headings, and meaningless decorative motion.

## 2. Adaptive 3D and Motion Engine
- Evaluate Three.js, React Three Fiber, Drei, Motion, GSAP, CSS View Transitions, and other free/open-source libraries without adding redundant packages.
- Shared adaptive quality tiers: **Ultra**, **High**, **Balanced**, **Low**, and **Reduced Motion**.
- Conservative defaults + runtime hardware/capability detection + user-selectable quality override.
- Pause rendering when offscreen or tab is hidden; never compete with image/media/PDF/OCR Web Worker workloads; dispose geometries, textures, materials, and workers cleanly; provide graceful non-WebGL fallbacks.
- Target smooth 60 FPS where hardware permits; never fabricate frame rates or claim physical-device verification unless actually executed.

## 3. Responsive Design Standard
- Treat mobile (`320px–480px`), tablet (`768px–820px`), laptop/desktop (`1024px–1920px`), and ultrawide (`2560px–3840px`) as first-class layouts across portrait & landscape orientations.
- Adapt navigation, bottom sheets, toolbars, and studio panes structurally instead of shrinking desktop screens.
- Enforce touch usability, safe-area insets (`env(safe-area-inset-*)`), virtual keyboard handling, keyboard navigation, zoom resilience, and `prefers-reduced-motion`.

## 4. Functional Completeness & Truthfulness
- Every interactive control must execute real logic; never ship mock outputs, fake progress, or dummy buttons.
- Every route must handle loading, success, empty, error, corrupted input, offline/network errors, permissions, storage quotas, and resource bounds cleanly.
- Preserve all existing N1 capabilities across phases.

## 5. Phase Quality Gate & Documentation Rules
- Verify all unit, integration, E2E, TypeScript, lint (`pnpm lint` + `next lint`), and production build checks.
- Inspect console errors, network errors, accessibility, security, regressions, and responsive screenshots.
- Keep `README.md`, `CHANGELOG.md`, `AGENTS.md`, and `docs/n1-v2/*` accurate to actual code (never advertise planned features as implemented).
- Use development branch `n1-v2` and preview deployments; never push unfinished phases to production `main`.
- Conclude every phase strictly with `ALL DONE` (only when 100% verified and pushed) or `PHASE NOT COMPLETE`, and wait for explicit instruction before starting the next phase.

## 6. Cost & Privacy Standard
- Maintain ₹0 / $0 additional infrastructure cost using compatible OSS packages and free hosting tiers.
- Zero paid APIs, subscriptions, or unauthorized file uploads; disclose real browser/storage/hosting limits transparently.
