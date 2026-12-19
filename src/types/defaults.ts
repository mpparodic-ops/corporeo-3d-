import type {
  ComponentVisibility,
  CorporeoParams,
  DxfUnitCode,
  PrintMaterial,
  ScrewStandard,
} from './corporeo';
import {
  DEFAULT_COMBINED_PROFILES,
  MATERIAL_ENGINEERING_PROFILES,
  PRINTER_HARDWARE_SPECS,
  PRINTER_PROFILES,
  type MaterialEngineeringProfile,
} from '../cad/materialProfiles';

export {
  PRINTER_PROFILES,
  PRINTER_HARDWARE_SPECS,
  DEFAULT_COMBINED_PROFILES,
  MATERIAL_ENGINEERING_PROFILES,
};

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
  allowableStrainPercent: number;
  fractureStrainPercent: number;
  fatigueRisk: 'alto' | 'bajo' | 'medio';
  summary: string;
}

export const MATERIAL_SNAP_PROFILES: Record<PrintMaterial, MaterialSnapProfile> = (
  Object.keys(MATERIAL_ENGINEERING_PROFILES) as PrintMaterial[]
).reduce(
  (acc, mat) => {
    const p: MaterialEngineeringProfile = MATERIAL_ENGINEERING_PROFILES[mat];
    acc[mat] = {
      label: p.label,
      allowableStrainPercent: p.allowableStrainPercent,
      fractureStrainPercent: p.fractureStrainPercent,
      fatigueRisk: p.fatigueRisk,
      summary: p.summary,
    };
    return acc;
  },
  {} as Record<PrintMaterial, MaterialSnapProfile>
);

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
  acrylicRetentionMode: 'none-step-only',

  acrylicRetainerCount: 6,
  acrylicRetainerWidthMm: 7.0,
  acrylicRetainerLengthMm: 7.5,
  acrylicRetainerHeightMm: 0.65,
  acrylicRetainerThicknessMm: 0.75,
  acrylicReleaseDepthMm: 0.8,
  acrylicRetainerSpacingMm: 34,

  // Stepped perimeter guide (machihembrado)
  guideEnabled: true,
  guideDepthMm: 2.4,
  guideChamferMm: 0.6,
  guideLateralClearanceMm: 0.25,
  guideAxialClearanceMm: 0.15,
  guideReliefGrooveMm: 0.35,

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
  screwCountersinkMm: 1.0,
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
  snapRootTaperRatio: 1.35,
  snapRootFilletMm: 1.2,

  releaseSlotWidthMm: 6.0,
  releaseSlotDepthMm: 1.4,
  allowExternalReleaseWindows: false,

  environmentMode: 'interior',
  gasketType: 'none',
  sealLapHeightMm: 1.2,
  sealGasketGrooveMm: 1.2,
  drainageSlotCount: 2,
  ventilationSlotCount: 2,

  printerProfile: 'bambu-p1s',
  printerToleranceMm: 0.12,
  shrinkageCompMm: 0.0,
  slidingClearanceMm: 0.28,
  safetyFactorTarget: 1.35,
  serviceTempC: 32,
  expectedCycles: 15,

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

  printerModel: 'bambu-p1s',
  activeProfileId: 'p1s-petg',
  filamentBrand: 'Genérico PETG (editar marca)',
  slicerProfileName: '0.20mm Standard @BBL P1S — PETG Encastres',
  bedWidthMm: 256,
  bedDepthMm: 256,
  maxPrintHeightMm: 256,
  printMaterial: 'PETG',
  nozzleDiameterMm: 0.4,
  extrusionWidthMm: 0.42,
  layerHeightMm: 0.2,
  perimetersCount: 4,
  infillPercent: 25,
  nozzleTempC: 245,
  bedTempC: 75,
  printSpeedMmS: 140,
  accelerationMmS2: 8000,
  coolingFanPercent: 35,
  retractionMm: 0.8,
  dimCompXMm: 0.0,
  dimCompYMm: 0.0,
  dimCompZMm: 0.0,
  bedPartGapMm: 8.0,
};

export const DEFAULT_VISIBILITY: ComponentVisibility = {
  cuerpo: true,
  base: true,
  acrilico: true,
  retenedor: true,
  tornillos: true,
  leds: true,
  pestanas: true,
  alojamientos: true,
  retenedores: true,
  guiado: false,
  liberacion: false,
  sellado: false,
};
