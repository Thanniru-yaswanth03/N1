# N1 2.0 Adaptive Graphics Engine Architecture (`n1-v2`)

> Implemented in **Phase 03** (`apps/web/src/lib/graphics/`, `apps/web/src/components/spatial/`, `apps/web/src/hooks/`).

---

## 1. Selected Rendering Stack & Licensing

| Package | Version | License | Loading Strategy |
|---|---|---|---|
| `three` | `0.187.0` | MIT | Dynamically imported strictly inside `SpatialCoreCanvas.tsx` (`next/dynamic`, `ssr: false`) |
| `@react-three/fiber` | `9.8.2` | MIT | Lazy-loaded with `SpatialCoreCanvas.tsx` (React 19.3 peer-compatible) |
| `@types/three` | `0.187.0` | MIT | TypeScript dev-dependency only |
| `motion` | `15.0.2` | MIT | Global `LazyMotion` async `domAnimation` + light `motion/react-m` proxies |

- **Zero initial bloat:** `First Load JS shared by all` stays at `103 kB` and `/tools/[slug]` remains `400 kB` (`0` Three.js bytes transferred on tool routes).

---

## 2. Five-Tier Adaptive Quality Controller (`quality-controller.ts`)

1. **OS Precedence:** `prefers-reduced-motion: reduce` always enforces `effectiveLevel = 'reduced-motion'`, overriding manual presets.
2. **Conservative Capability Detection (`webgl-probe.ts`):** Probes WebGL1/2 once and disposes the probe context cleanly (`WEBGL_lose_context`). Avoids UA parsing or GPU fingerprinting; treats missing Safari hints (`deviceMemory`/`hardwareConcurrency`) conservatively (`balanced`/`high`).
3. **Preset Specifications (`GRAPHICS_PRESET_SPECS`):**
   - `Ultra`: `OctahedronGeometry` faceted crystal monolith + octahedral satellites, `maxDpr: 2`, `84` particles, custom GLSL harmonic grid shader ring, subtle shadows.
   - `High`: Cube satellites, `maxDpr: 1.6`, `44` particles, GLSL shader ring without shadows.
   - `Balanced`: Lightweight core, `maxDpr: 1.35`, `18` particles, shaders off.
   - `Low`: WebGL disabled — renders `SceneFallback` (`PortalSpatialAperture` SVG + bounded CSS 3D tilt).
   - `Reduced Motion`: WebGL disabled, continuous tilt/loops disabled, static architectural SVG.
4. **Hysteresis & Cooldown Adaptation:** Steps down 1 tier only after `2` consecutive slow windows (`avgFrameMs > 27.5ms` / `p95 > 44ms` / `longTasks >= 2`) separated by `4,500ms` cooldown, and recovers slowly after `3` fast windows (`avgFrameMs < 18.5ms`) and `14,000ms` recovery cooldown — eliminating quality oscillation.

---

## 3. Offscreen, Background-Tab & Worker Coordination

- **`useRenderActivity.ts`:** Combines `IntersectionObserver` with `document.visibilityState`. When offscreen or hidden, `<Canvas frameloop>` switches from `'always'` to `'demand'` cleanly.
- **`workload-coordinator.ts`:** Exposes `setHeavyWorkload(id, active)` / `acquireHeavyWorkload(id)` subscribed by `GraphicsProvider`. `ImageConverterTool.tsx` activates `'image-converter'` whenever `isRunning === true`, dropping `Ultra/High` down cleanly while Image Workers compress batches and resuming afterward.

---

## 4. GPU Resource Lifecycle & Portable GLSL (`resource-manager.ts`, `shaders.ts`)

- `SceneResourceRegistry` tracks per-scene geometries, lines, `ShaderMaterial`, and `PointsMaterial`, executing `.dispose()` on unmount/rebuild; `disposeObject3D` skips entries listed in an optional `sharedGuard` `WeakSet`.
- `createSpatialCoreFieldMaterial` uses purely analytical `abs(fract(...) - 0.5)` grid hairlines (zero `fwidth` / extension dependencies) and theme-calibrated Obsidian Dark vs Mineral Paper Light uniforms.
- `SceneErrorBoundary` + `webglcontextlost`/`webglcontextrestored` DOM listeners guarantee runtime fallback to SVG without blank screens or React errors.
