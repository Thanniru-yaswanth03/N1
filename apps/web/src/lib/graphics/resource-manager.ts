import type * as THREE from 'three';

const TEXTURE_KEYS = [
  'map',
  'alphaMap',
  'aoMap',
  'bumpMap',
  'displacementMap',
  'emissiveMap',
  'envMap',
  'lightMap',
  'metalnessMap',
  'normalMap',
  'roughnessMap',
] as const;

export function disposeMaterial(
  material: THREE.Material | THREE.Material[] | null | undefined,
  sharedGuard?: WeakSet<object>
): void {
  if (!material) return;
  const list = Array.isArray(material) ? material : [material];
  for (const mat of list) {
    if (!mat || sharedGuard?.has(mat)) continue;
    const record = mat as unknown as Record<string, unknown>;
    for (const key of TEXTURE_KEYS) {
      const tex = record[key];
      if (tex && typeof tex === 'object' && 'dispose' in tex && typeof (tex as { dispose: unknown }).dispose === 'function') {
        if (!sharedGuard?.has(tex)) {
          (tex as THREE.Texture).dispose();
        }
      }
    }
    if ('uniforms' in record && record.uniforms && typeof record.uniforms === 'object') {
      const uniforms = record.uniforms as Record<string, { value?: unknown }>;
      for (const uniform of Object.values(uniforms)) {
        const val = uniform?.value;
        if (val && typeof val === 'object' && 'isTexture' in val && 'dispose' in val && !sharedGuard?.has(val)) {
          (val as THREE.Texture).dispose();
        }
      }
    }
    mat.dispose();
  }
}

/**
 * Recursively disposes geometries, materials, and textures owned by an Object3D subtree,
 * while respecting an optional shared resource WeakSet.
 */
export function disposeObject3D(root: THREE.Object3D | null | undefined, sharedGuard?: WeakSet<object>): void {
  if (!root) return;
  root.traverse(child => {
    const obj = child as unknown as {
      geometry?: THREE.BufferGeometry;
      material?: THREE.Material | THREE.Material[];
    };
    if (obj.geometry && !sharedGuard?.has(obj.geometry)) {
      obj.geometry.dispose();
    }
    if (obj.material) {
      disposeMaterial(obj.material, sharedGuard);
    }
  });
}

/**
 * Ownership registry tracking per-scene Three.js allocations for deterministic unmount cleanup.
 */
export class SceneResourceRegistry {
  private readonly disposables = new Set<{ dispose: () => void }>();

  track<T extends { dispose: () => void }>(resource: T): T {
    this.disposables.add(resource);
    return resource;
  }

  get size(): number {
    return this.disposables.size;
  }

  disposeAll(): void {
    for (const item of this.disposables) {
      try {
        item.dispose();
      } catch {
        // Continue cleanup of remaining GPU handles
      }
    }
    this.disposables.clear();
  }
}
