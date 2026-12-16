import type {
  ComponentVisibility,
  CorporeoParams,
  DxfUnitCode,
  PrintMaterial,
  ScrewStandard,
} from './corporeo';

export const UNIT_TO_MM: Record<DxfUnitCode, number> = {
  unknown: 1,
  mm: 1,
  cm: 10,
  m: 1000,
  in: 25.4,
  ft: 304.8,
};

export const UNIT_LABELS: Record<DxfUnitCode, string> = {
  unknown: 'Sin especificar (asumir mm)',
  mm: 'Milímetros (mm)',
  cm: 'Centímetros (cm)',
  m: 'Metros (m)',
  in: 'Pulgadas (in)',
  ft: 'Pies (ft)',
};

export const SCREW_PRESETS: Record<
  Exclude<ScrewStandard, 'custom'>,
  { screwDiameterMm: number; insertDiameterMm: number; insertDepthMm: number; selfTapDiameterMm: number }
> = {
  'M2.5': { screwDiameterMm: 2.5, insertDiameterMm: 3.5, insertDepthMm: 5.0, selfTapDiameterMm: 2.1 },
  M3: { screwDiameterMm: 3.0, insertDiameterMm: 4.0, insertDepthMm: 6.0, selfTapDiameterMm: 2.6 },
  M4: { screwDiameterMm: 4.0, insertDiameterMm: 5.6, insertDepthMm: 8.0, selfTapDiameterMm: 3.4 },
};

export interface MaterialSnapProfile {
  label: string;
  allowableStrainPercent: number; // safe working strain for FDM Z-printed cantilevers
  fractureStrainPercent: number; // critical failure strain
  fatigueRisk: 'alto' | 'bajo' | 'medio';
  summary: string;
}

export const MATERIAL_SNAP_PROFILES: Record<PrintMaterial, MaterialSnapProfile> = {
  PLA: {
    label: 'PLA (Interior — rígido / frágil)',
    allowableStrainPercent: 1.35,
    fractureStrainPercent: 2.4,
    fatigueRisk: 'alto',
    summary:
      'Alta rigidez y fluencia lenta (creep). Riesgo de fractura o pérdida de retención tras pocos ciclos de montaje.',
  },
  PETG: {
    label: 'PETG (Recomendado p/ Snap-Fit)',
    allowableStrainPercent: 3.0,
    fractureStrainPercent: 5.5,
    fatigueRisk: 'bajo',
    summary:
      'Excelente ductilidad y resistencia térmica para LEDs; soporta múltiples ciclos de montaje/desmontaje.',
  },
  ABS: {
    label: 'ABS (Buena tenacidad)',
    allowableStrainPercent: 2.5,
    fractureStrainPercent: 4.5,
    fatigueRisk: 'bajo',
    summary:
      'Buena elasticidad y resistencia al calor; requiere cama caliente cerrada para evitar warping.',
  },
  ASA: {
    label: 'ASA (Exterior UV — Recomendado)',
    allowableStrainPercent: 2.4,
    fractureStrainPercent: 4.3,
    fatigueRisk: 'bajo',
    summary:
      'Resistencia mecánica similar al ABS con estabilidad frente a radiación UV para rotulación exterior.',
  },
};

export const LED_MODULE_PRESETS = [
  {
    id: 'mini-1led',
    label: 'Mini 1-LED 2835 (14×7×4.5 mm)',
    ledLengthMm: 14,
    ledWidthMm: 7,
    ledHeightMm: 4.5,
    ledPitchMm: 18,
    ledVoltageV: 12,
    ledPowerW: 0.36,
  },
  {
    id: 'compact-2led',
    label: 'Compacto 2-LED 2835 (26×10×5 mm)',
    ledLengthMm: 26,
    ledWidthMm: 10,
    ledHeightMm: 5,
    ledPitchMm: 30,
    ledVoltageV: 12,
    ledPowerW: 0.72,
  },
  {
    id: 'std-3led',
    label: 'Estándar 3-LED 5050 (60×14×6 mm)',
    ledLengthMm: 60,
    ledWidthMm: 14,
    ledHeightMm: 6,
    ledPitchMm: 65,
    ledVoltageV: 12,
    ledPowerW: 1.5,
  },
] as const;

export const DEFAULT_PARAMS: CorporeoParams = {
  assemblySystem: 'mixed-screws',

  unitOverride: 'mm',
  unitScaleToMm: 1,
  scaleMode: 'targetHeight',
  targetHeightMm: 100,
  snapToleranceMm: 0.05,
  autoCloseGapMm: 0,

  totalDepthMm: 35,
  wallThicknessMm: 2.0,
  manufacturingToleranceMm: 0.25,
  curveResolution: 32,
  minGeometryRadiusMm: 0.4,

  acrylicThicknessMm: 3.0,
  acrylicStepWidthMm: 1.6,
  acrylicRebateDepthMm: 3.5,
  acrylicLipHeightMm: 1.6,
  acrylicLateralClearanceMm: 0.25,
  acrylicDimensionalCompMm: 0.0,

  acrylicRetainerCount: 6,
  acrylicRetainerWidthMm: 7.0,
  acrylicRetainerLengthMm: 7.5,
  acrylicRetainerHeightMm: 0.65,
  acrylicRetainerThicknessMm: 0.75,
  acrylicReleaseDepthMm: 0.8,
  acrylicRetainerSpacingMm: 34,

  baseThicknessMm: 2.5,
  interlockWidthMm: 1.5,
  interlockHeightMm: 5.0,
  interlockClearanceMm: 0.25,
  fasteningMode: 'radial-perimeter',
  screwStandard: 'M3',
  screwDiameterMm: 3.0,
  insertDiameterMm: 4.0,
  insertDepthMm: 6.0,
  useHeatSetInserts: true,
  screwSpacingMm: 50,
  wallSafetyMarginMm: 1.8,
  orientBaseFlatForExport: true,

  snapTabCount: 6,
  snapTabLengthMm: 10.5,
  snapTabWidthMm: 8.0,
  snapTabThicknessMm: 1.2,
  snapRetentionHeightMm: 0.85,
  snapPocketDepthMm: 1.0,
  snapEntryAngleDeg: 30,
  snapReleaseAngleDeg: 65,
  snapClearanceMm: 0.25,
  snapTabSpacingMm: 35,
  snapCornerDistanceMm: 5.0,

  ledLengthMm: 14,
  ledWidthMm: 7,
  ledHeightMm: 4.5,
  ledMinSpacingMm: 3.0,
  ledWallMarginMm: 1.0,
  ledPitchMm: 18,
  ledOrientation: 'auto',
  ledMountHoleDiameterMm: 0,
  ledVoltageV: 12,
  ledPowerW: 0.36,
  cableExitZone: 'bottom',
  cableHoleDiameterMm: 6.0,

  bedWidthMm: 220,
  bedDepthMm: 220,
  maxPrintHeightMm: 250,
  printMaterial: 'PETG',
  nozzleDiameterMm: 0.4,
  layerHeightMm: 0.2,
  perimetersCount: 3,
};

export const DEFAULT_VISIBILITY: ComponentVisibility = {
  cuerpo: true,
  base: true,
  acrilico: true,
  tornillos: true,
  leds: true,
  pestanas: true,
  alojamientos: true,
  retenedores: true,
};
