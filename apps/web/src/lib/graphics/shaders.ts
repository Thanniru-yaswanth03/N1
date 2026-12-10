import * as THREE from 'three';

export interface SpatialFieldUniforms {
  uTime: { value: number };
  uColor: { value: THREE.Color };
  uSecondaryColor: { value: THREE.Color };
  uIntensity: { value: number };
  uIsLight: { value: number };
  [uniform: string]: THREE.IUniform<unknown>;
}

const VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormal;
  void main() {
    vUv = uv;
    vNormal = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform vec3 uColor;
  uniform vec3 uSecondaryColor;
  uniform float uIntensity;
  uniform float uIsLight;
  varying vec2 vUv;
  varying vec3 vNormal;

  void main() {
    vec2 centered = vUv - 0.5;
    float dist = length(centered);

    // Subtle concentric harmonic waves
    float wave = sin(dist * 24.0 - uTime * 2.2) * 0.5 + 0.5;
    float ringMask = smoothstep(0.49, 0.28, dist) * smoothstep(0.08, 0.20, dist);

    // Analytical WebGL1/2-portable precision grid hairline pattern
    vec2 gridDist = abs(fract(vUv * 12.0 - 0.5) - 0.5);
    float line = 1.0 - smoothstep(0.02, 0.06, min(gridDist.x, gridDist.y));

    vec3 tint = mix(uSecondaryColor, uColor, wave);
    float baseAlpha = (line * 0.14 + wave * 0.26) * ringMask * uIntensity;
    float alpha = clamp(uIsLight > 0.5 ? baseAlpha * 0.85 : baseAlpha, 0.0, 0.55);

    gl_FragColor = vec4(tint, alpha);
  }
`;

/**
 * Lightweight bounded custom shader material creating the subtle harmonic field ring beneath N1 Spatial Core.
 */
export function createSpatialCoreFieldMaterial(params: {
  isLight: boolean;
  accentHex: string;
  secondaryHex: string;
}): THREE.ShaderMaterial {
  const uniforms: SpatialFieldUniforms = {
    uTime: { value: 0 },
    uColor: { value: new THREE.Color(params.accentHex) },
    uSecondaryColor: { value: new THREE.Color(params.secondaryHex) },
    uIntensity: { value: 1.0 },
    uIsLight: { value: params.isLight ? 1.0 : 0.0 },
  };

  return new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERTEX_SHADER,
    fragmentShader: FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

export function updateSpatialCoreFieldMaterial(
  material: THREE.ShaderMaterial,
  params: { elapsed: number; isLight: boolean; accentHex: string; secondaryHex: string; intensity: number }
): void {
  const u = material.uniforms as SpatialFieldUniforms;
  u.uTime.value = params.elapsed;
  u.uColor.value.set(params.accentHex);
  u.uSecondaryColor.value.set(params.secondaryHex);
  u.uIsLight.value = params.isLight ? 1.0 : 0.0;
  u.uIntensity.value = params.intensity;
}
