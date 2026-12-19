import type {
  CommercialAnimationSettings,
  TimeOfDayPreset,
} from '../types/commercial';

export interface CommercialAnimFrameState {
  progress: number;
  stageBadge: string;
  stageTitle: string;
  stageSubtitle: string;
  /** 0 = original photo only, 1 = full sign visible */
  signAlpha: number;
  /** Highlight alpha of the calibrated quad area border */
  areaOutlineAlpha: number;
  /** Pull-forward offset in mm along +Z (0 = mounted flush on facade) */
  lettersOffsetZMm: number;
  /** Stagger window factor (0..1) for per-letter reveal */
  lettersReveal01: number;
  /** 0 = LEDs completely off, 1 = full LED intensity */
  ledPower01: number;
  /** 0 = day, 0.5 = sunset, 1 = night */
  timeOfDay01: number;
  /** Camera 2.5D zoom factor (1 = calibrated photo framing, >1 = zoomed in) */
  camZoom: number;
  /** Camera 2.5D normalized pan offset [-0.08..0.08] */
  camPanX: number;
  camPanY: number;
  /** Subtle 2.5D yaw shift in degrees (kept conservative so photo edges stay filled) */
  camYawDeg: number;
  camPitchDeg: number;
  is25DHint: boolean;
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);
const easeInOutCubic = (t: number) =>
  t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

export function timeOfDayToScalar(t: TimeOfDayPreset): number {
  if (t === 'night') return 1;
  if (t === 'sunset') return 0.5;
  return 0;
}

/**
 * Pure frame evaluator for commercial photomontage animations:
 * - installation: original facade -> highlighted area -> 3D letters enter -> mount -> LED on -> final showcase
 * - cinematic: bounded 2.5D commercial camera moves keeping photo framing intact
 * - day-night: photographic day -> sunset -> night transition with automatic LED ramp-up
 * - led-turn-on: dramatic progressive LED power-on
 */
export function evaluateCommercialAnimationAt(
  rawProgress: number,
  settings: CommercialAnimationSettings,
  baseTimeOfDay: TimeOfDayPreset,
  hasLeds: boolean,
  planeDepthRefMm: number
): CommercialAnimFrameState {
  const p = clamp01(rawProgress);
  const baseTod = timeOfDayToScalar(baseTimeOfDay);
  const maxPullMm = Math.max(220, Math.min(900, planeDepthRefMm * 3.8));

  if (settings.kind === 'day-night') {
    const tod = easeInOutCubic(p);
    const ledOn = hasLeds ? clamp01((p - 0.3) / 0.4) : 0;
    const label =
      p < 0.33 ? 'Luz diurna' : p < 0.68 ? 'Atardecer comercial' : 'Escena nocturna LED';
    return {
      progress: p,
      stageBadge: 'DÍA / NOCHE',
      stageTitle: label,
      stageSubtitle: hasLeds
        ? 'Transición fotográfica con encendido progresivo de iluminación LED'
        : 'Transición ambiental sin módulos LED',
      signAlpha: 1,
      areaOutlineAlpha: 0,
      lettersOffsetZMm: 0,
      lettersReveal01: 1,
      ledPower01: easeOutCubic(ledOn),
      timeOfDay01: tod,
      camZoom: 1 + 0.06 * easeInOutCubic(p),
      camPanX: 0,
      camPanY: 0,
      camYawDeg: Math.sin(p * Math.PI) * 1.4,
      camPitchDeg: 0,
      is25DHint: true,
    };
  }

  if (settings.kind === 'led-turn-on') {
    const ledOn = hasLeds ? easeOutCubic(clamp01((p - 0.18) / 0.52)) : 0;
    return {
      progress: p,
      stageBadge: 'ILUMINACIÓN',
      stageTitle: p < 0.2 ? 'Cartel apagado' : p < 0.72 ? 'Encendido progresivo' : 'Iluminación plena',
      stageSubtitle: hasLeds ? 'Halo siguiendo la silueta exacta de cada letra 3D' : 'Cartel sin LEDs',
      signAlpha: 1,
      areaOutlineAlpha: 0,
      lettersOffsetZMm: 0,
      lettersReveal01: 1,
      ledPower01: ledOn,
      timeOfDay01: Math.max(baseTod, 0.75),
      camZoom: 1 + 0.09 * easeInOutCubic(p),
      camPanX: 0,
      camPanY: 0,
      camYawDeg: Math.sin(p * Math.PI) * 2.2,
      camPitchDeg: 0,
      is25DHint: true,
    };
  }

  if (settings.kind === 'cinematic') {
    const e = easeInOutCubic(p);
    let camZoom = 1.04;
    let camPanX = 0;
    let camPanY = 0;
    let camYawDeg = 0;
    let camPitchDeg = 0;
    let subtitle = 'Movimiento de cámara 2.5D conservando la perspectiva calibrada';

    switch (settings.cameraMove) {
      case 'push-in':
        camZoom = 1.0 + e * 0.22;
        subtitle = 'Acercamiento progresivo hacia el cartel instalado';
        break;
      case 'lateral-pan':
        camZoom = 1.12;
        camPanX = -0.045 + e * 0.09;
        camYawDeg = -2.2 + e * 4.4;
        subtitle = 'Desplazamiento lateral mostrando volumen y separadores';
        break;
      case 'perspective-shift':
        camZoom = 1.1;
        camYawDeg = Math.sin(p * Math.PI * 2) * 2.8;
        camPitchDeg = Math.cos(p * Math.PI * 2) * 1.4;
        subtitle = 'Cambio suave de perspectiva 2.5D';
        break;
      case 'detail-thickness':
        camZoom = 1.04 + e * 0.28;
        camYawDeg = -3.0 * e;
        camPitchDeg = 1.5 * e;
        subtitle = 'Vista de detalle del espesor y acabado lateral';
        break;
      case 'facade-wide':
        camZoom = 1.2 - e * 0.2;
        subtitle = 'Apertura hacia vista general de la fachada';
        break;
    }

    return {
      progress: p,
      stageBadge: 'PRESENTACIÓN 2.5D',
      stageTitle: 'Recorrido comercial',
      stageSubtitle: subtitle,
      signAlpha: 1,
      areaOutlineAlpha: 0,
      lettersOffsetZMm: 0,
      lettersReveal01: 1,
      ledPower01: hasLeds ? easeOutCubic(clamp01((p - 0.08) / 0.35)) : 0,
      timeOfDay01: baseTod,
      camZoom,
      camPanX,
      camPanY,
      camYawDeg,
      camPitchDeg,
      is25DHint: true,
    };
  }

  // Default: 'installation' (7-beat narrative sequence)
  if (p < 0.14) {
    return {
      progress: p,
      stageBadge: 'PASO 1/5',
      stageTitle: 'Fachada original',
      stageSubtitle: 'Fotografía real sin modificar antes de la instalación',
      signAlpha: 0,
      areaOutlineAlpha: 0,
      lettersOffsetZMm: maxPullMm,
      lettersReveal01: 0,
      ledPower01: 0,
      timeOfDay01: 0,
      camZoom: 1,
      camPanX: 0,
      camPanY: 0,
      camYawDeg: 0,
      camPitchDeg: 0,
      is25DHint: false,
    };
  }
  if (p < 0.28) {
    const u = (p - 0.14) / 0.14;
    return {
      progress: p,
      stageBadge: 'PASO 2/5',
      stageTitle: 'Área calibrada',
      stageSubtitle: 'Delimitación en perspectiva del plano de montaje',
      signAlpha: 0,
      areaOutlineAlpha: Math.sin(u * Math.PI),
      lettersOffsetZMm: maxPullMm,
      lettersReveal01: 0,
      ledPower01: 0,
      timeOfDay01: 0,
      camZoom: 1 + 0.02 * u,
      camPanX: 0,
      camPanY: 0,
      camYawDeg: 0,
      camPitchDeg: 0,
      is25DHint: false,
    };
  }
  if (p < 0.62) {
    const u = (p - 0.28) / 0.34;
    const e = easeOutCubic(u);
    return {
      progress: p,
      stageBadge: 'PASO 3/5',
      stageTitle: 'Aproximación 3D',
      stageSubtitle: 'Sólidos CAD reales aproximándose y alineándose con el plano',
      signAlpha: clamp01(u * 2.2),
      areaOutlineAlpha: (1 - u) * 0.45,
      lettersOffsetZMm: maxPullMm * (1 - e),
      lettersReveal01: u,
      ledPower01: 0,
      timeOfDay01: baseTod * 0.4,
      camZoom: 1.02 + 0.04 * e,
      camPanX: 0,
      camPanY: 0,
      camYawDeg: 0,
      camPitchDeg: 0,
      is25DHint: false,
    };
  }
  if (p < 0.82) {
    const u = (p - 0.62) / 0.2;
    return {
      progress: p,
      stageBadge: 'PASO 4/5',
      stageTitle: 'Instalación y encendido',
      stageSubtitle: hasLeds
        ? 'Fijación sobre fachada y activación progresiva de LEDs reales'
        : 'Fijación definitiva y asentamiento de sombras',
      signAlpha: 1,
      areaOutlineAlpha: 0,
      lettersOffsetZMm: 0,
      lettersReveal01: 1,
      ledPower01: hasLeds ? easeOutCubic(u) : 0,
      timeOfDay01: baseTod * 0.4 + baseTod * 0.6 * u,
      camZoom: 1.06,
      camPanX: 0,
      camPanY: 0,
      camYawDeg: 0,
      camPitchDeg: 0,
      is25DHint: false,
    };
  }
  const u = (p - 0.82) / 0.18;
  return {
    progress: p,
    stageBadge: 'PASO 5/5',
    stageTitle: 'Cartel terminado',
    stageSubtitle: 'Presentación comercial con perspectiva y materiales calibrados',
    signAlpha: 1,
    areaOutlineAlpha: 0,
    lettersOffsetZMm: 0,
    lettersReveal01: 1,
    ledPower01: hasLeds ? 1 : 0,
    timeOfDay01: baseTod,
    camZoom: 1.06 - 0.04 * easeInOutCubic(u),
    camPanX: 0,
    camPanY: 0,
    camYawDeg: Math.sin(u * Math.PI) * 1.2,
    camPitchDeg: 0,
    is25DHint: false,
  };
}
