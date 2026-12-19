import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { PrintMaterial } from '../types/corporeo';
import type {
  AcrylicStyle,
  BodyFinish,
  LedTempPreset,
  StudioBgTone,
  StudioScenario,
} from '../types/studio';

export interface BodyMaterialPbrParams {
  color: string;
  roughness: number;
  metalness: number;
  clearcoat: number;
  clearcoatRoughness: number;
  envMapIntensity: number;
  bumpScale: number;
}

export interface AcrylicMaterialPbrParams {
  color: string;
  roughness: number;
  metalness: number;
  transmission: number;
  transparent: boolean;
  opacity: number;
  ior: number;
  thickness: number;
  emissiveColor: string;
  emissiveIntensity: number;
  envMapIntensity: number;
}

/**
 * Detects software WebGL rasterizers via WEBGL_debug_renderer_info so render cost
 * (shadow maps, pixel ratio, transmission) adapts cleanly without touching geometry.
 */
export function detectSoftwareWebGL(gl?: WebGLRenderingContext | WebGL2RenderingContext | null): boolean {
  if (!gl) return false;
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (!ext) return false;
    const rendererStr = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) ?? '').toLowerCase();
    return (
      rendererStr.includes('swiftshader') ||
      rendererStr.includes('llvmpipe') ||
      rendererStr.includes('software') ||
      rendererStr.includes('mesa offscreen')
    );
  } catch {
    return false;
  }
}

export function ledTempToHex(preset: LedTempPreset, customHex = '#38bdf8'): string {
  switch (preset) {
    case 'cool':
      return '#e8f3ff'; // ~6500K crisp daylight white
    case 'neutral':
      return '#fff5e4'; // ~4500K neutral commercial white
    case 'warm':
      return '#ffcf91'; // ~3000K warm architectural white
    case 'rgb':
      return /^#[0-9a-fA-F]{6}$/.test(customHex) ? customHex : '#38bdf8';
  }
}

/**
 * Maps real FDM polymer + requested surface finish to physically calibrated PBR parameters.
 * PETG naturally exhibits slightly higher gloss & clearcoat than PLA matte.
 */
export function getBodyMaterialParams(
  material: PrintMaterial,
  finish: BodyFinish,
  color: string
): BodyMaterialPbrParams {
  const matGlossBias =
    material === 'PETG' ? -0.06 : material === 'ASA' ? 0.04 : material === 'PLA_PLUS' ? -0.02 : 0;

  const base = {
    mate: { roughness: 0.78, clearcoat: 0.0, clearcoatRoughness: 0.65, env: 0.55, bump: 0.065 },
    satinado: { roughness: 0.44, clearcoat: 0.25, clearcoatRoughness: 0.34, env: 0.85, bump: 0.045 },
    brillante: { roughness: 0.2, clearcoat: 0.75, clearcoatRoughness: 0.14, env: 1.15, bump: 0.028 },
  }[finish];

  return {
    color,
    roughness: Math.min(0.95, Math.max(0.1, base.roughness + matGlossBias)),
    metalness: 0.0,
    clearcoat: Math.min(1, Math.max(0, base.clearcoat + (material === 'PETG' ? 0.12 : 0))),
    clearcoatRoughness: base.clearcoatRoughness,
    envMapIntensity: base.env,
    bumpScale: base.bump,
  };
}

/**
 * Maps acrylic style & real LED state to physically plausible PBR properties.
 * Crucial: when LEDs are disabled or absent (`hasRealLeds && ledsEnabled` is false),
 * emissiveIntensity is strictly 0 (never fake illumination!).
 */
export function getAcrylicMaterialParams(
  style: AcrylicStyle,
  acrylicColor: string,
  ledActive: boolean,
  ledColorHex: string,
  ledIntensity: number,
  diffusion: number
): AcrylicMaterialPbrParams {
  const diff = Math.min(1, Math.max(0, diffusion));
  const power = ledActive ? Math.min(2.0, Math.max(0.1, ledIntensity)) : 0;

  switch (style) {
    case 'opal':
      return {
        color: acrylicColor || '#f8fafc',
        roughness: 0.28 + diff * 0.18,
        metalness: 0,
        transmission: 0.08 * (1 - diff * 0.5),
        transparent: false,
        opacity: 1,
        ior: 1.49, // PMMA acrylic
        thickness: 3,
        emissiveColor: ledColorHex,
        emissiveIntensity: ledActive ? (0.85 + diff * 0.45) * power : 0,
        envMapIntensity: 0.9,
      };
    case 'transparent':
      return {
        color: '#f8fafc',
        roughness: 0.06,
        metalness: 0,
        transmission: 0.88,
        transparent: true,
        opacity: 0.36,
        ior: 1.49,
        thickness: 4,
        emissiveColor: ledColorHex,
        emissiveIntensity: ledActive ? 0.22 * power : 0,
        envMapIntensity: 1.35,
      };
    case 'translucent':
      return {
        color: acrylicColor || '#f1f5f9',
        roughness: 0.22 + diff * 0.25,
        metalness: 0,
        transmission: 0.48,
        transparent: true,
        opacity: 0.72,
        ior: 1.49,
        thickness: 3.5,
        emissiveColor: ledColorHex,
        emissiveIntensity: ledActive ? (0.55 + diff * 0.3) * power : 0,
        envMapIntensity: 1.05,
      };
    case 'color': {
      // Tint emissive slightly toward the acrylic color so lit colored acrylic looks authentic
      const cA = new THREE.Color(acrylicColor || '#ef4444');
      const cL = new THREE.Color(ledColorHex);
      const blended = cA.clone().lerp(cL, 0.35);
      return {
        color: acrylicColor || '#ef4444',
        roughness: 0.18,
        metalness: 0,
        transmission: 0.12 * (1 - diff * 0.6),
        transparent: false,
        opacity: 1,
        ior: 1.49,
        thickness: 3,
        emissiveColor: `#${blended.getHexString()}`,
        emissiveIntensity: ledActive ? (0.72 + diff * 0.35) * power : 0,
        envMapIntensity: 1.05,
      };
    }
  }
}

export function getScenarioColors(scenario: StudioScenario, bgTone: StudioBgTone): {
  background: string;
  floor: string;
  ambientIntensity: number;
  keyIntensity: number;
  rimIntensity: number;
  envIntensity: number;
  fogNearFactor: number;
  fogFarFactor: number;
} {
  if (scenario === 'commercial') {
    return {
      background: '#111318',
      floor: '#171a21',
      ambientIntensity: 0.22,
      keyIntensity: 1.85,
      rimIntensity: 1.15,
      envIntensity: 0.75,
      fogNearFactor: 3.2,
      fogFarFactor: 8.5,
    };
  }
  if (scenario === 'technical') {
    return {
      background: '#1b2028',
      floor: '#212731',
      ambientIntensity: 0.45,
      keyIntensity: 1.7,
      rimIntensity: 0.9,
      envIntensity: 0.9,
      fogNearFactor: 4.5,
      fogFarFactor: 11,
    };
  }
  if (scenario === 'wall') {
    return {
      background: '#22262e',
      floor: '#1a1e25',
      ambientIntensity: 0.35,
      keyIntensity: 1.75,
      rimIntensity: 0.65,
      envIntensity: 0.72,
      fogNearFactor: 4.0,
      fogFarFactor: 10.5,
    };
  }

  // studio-neutral
  if (bgTone === 'white') {
    return {
      background: '#f1f3f6',
      floor: '#e6e9ee',
      ambientIntensity: 0.6,
      keyIntensity: 1.5,
      rimIntensity: 0.65,
      envIntensity: 0.95,
      fogNearFactor: 3.8,
      fogFarFactor: 9.5,
    };
  }
  if (bgTone === 'black') {
    return {
      background: '#0d0f12',
      floor: '#13161b',
      ambientIntensity: 0.2,
      keyIntensity: 1.8,
      rimIntensity: 1.1,
      envIntensity: 0.7,
      fogNearFactor: 3.2,
      fogFarFactor: 8.0,
    };
  }
  return {
    background: '#2a2f38',
    floor: '#323843',
    ambientIntensity: 0.42,
    keyIntensity: 1.65,
    rimIntensity: 0.85,
    envIntensity: 0.85,
    fogNearFactor: 3.8,
    fogFarFactor: 9.8,
  };
}

/**
 * Generates a subtle procedural FDM horizontal layer-line bump map.
 * `layerHeightMm` subtly shifts line spacing frequency.
 */
export function createFdmLayerBumpTexture(layerHeightMm = 0.2): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 256, 256);

  const stripeStep = Math.max(2, Math.min(8, Math.round((layerHeightMm / 0.2) * 4)));
  for (let y = 0; y < 256; y += stripeStep) {
    const grad = ctx.createLinearGradient(0, y, 0, y + stripeStep);
    grad.addColorStop(0.0, '#626262');
    grad.addColorStop(0.45, '#9a9a9a');
    grad.addColorStop(0.85, '#8c8c8c');
    grad.addColorStop(1.0, '#5e5e5e');
    ctx.fillStyle = grad;
    ctx.fillRect(0, y, 256, stripeStep);
  }

  // Deterministic subtle micro-grain
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  ctx.fillStyle = 'rgba(255,255,255,0.035)';
  for (let i = 0; i < 600; i++) {
    ctx.fillRect(rand() * 256, rand() * 256, 2, 1);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a subtle matte plaster/microcement texture for the wall scenario.
 */
export function createPlasterWallTexture(baseHex = '#d9d6cf'): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 512, 512);

  let seed = 4201;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // Subtle architectural plaster blotches
  for (let i = 0; i < 220; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const r = 18 + rand() * 48;
    const bright = rand() > 0.5;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, bright ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.03)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Fine mineral grain
  for (let i = 0; i < 2800; i++) {
    const v = rand() > 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.045)';
    ctx.fillStyle = v;
    ctx.fillRect(rand() * 512, rand() * 512, 1.5, 1.5);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Soft radial glow decal texture for realistic LED wall bounce behind lit signage.
 */
export function createSoftGlowTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const grad = ctx.createRadialGradient(128, 128, 8, 128, 128, 124);
  grad.addColorStop(0.0, 'rgba(255,255,255,0.65)');
  grad.addColorStop(0.35, 'rgba(255,255,255,0.28)');
  grad.addColorStop(0.7, 'rgba(255,255,255,0.07)');
  grad.addColorStop(1.0, 'rgba(255,255,255,0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates an offline procedural RoomEnvironment PMREM reflection map (zero external HDRI URLs).
 */
export function createStudioEnvironmentTexture(
  renderer: THREE.WebGLRenderer
): { texture: THREE.Texture; dispose: () => void } {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new RoomEnvironment();
  const rt = pmrem.fromScene(envScene, 0.04);
  envScene.dispose();
  pmrem.dispose();
  return {
    texture: rt.texture,
    dispose: () => rt.dispose(),
  };
}
