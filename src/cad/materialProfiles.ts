import type {
  CombinedManufacturingProfile,
  CorporeoParams,
  OrientationRiskAssessment,
  PrintMaterial,
  PrinterHardwareSpec,
  PrinterModelId,
  PrinterProfileId,
} from '../types/corporeo';

export interface MaterialEngineeringProfile {
  id: PrintMaterial;
  label: string;
  modulusGpa: number;
  yieldStrengthMpa: number;
  tensileStrengthMpa: number;
  interlayerFactorZ: number; // fraction of XY strength retained along Z layer seams
  allowableStrainPercentXY: number; // conservative elastic strain in flat XY extrusion
  allowableStrainPercent: number; // conservative working strain for Z-loaded FDM cantilevers
  fractureStrainPercent: number; // conservative failure strain estimate
  maxServiceTempC: number;
  uvResistance: 'baja' | 'media' | 'alta';
  fatigueRisk: 'alto' | 'medio' | 'bajo';
  creepFactor: number; // >= 1.0 stiffness/retention loss factor over time
  reductionFactor: number; // combined knock-down factor applied to bulk polymer values
  source: string;
  testConditions: string;
  uncertaintyLevel: 'media' | 'alta';
  recommendedOrientation: string;
  summary: string;
  warnings: string[];
}

/**
 * Independent material profiles with explicit reference data, knock-down factors,
 * and uncertainty notices. Values are conservative engineering estimates for FDM
 * parts — NOT certified datasheet guarantees for any specific filament brand.
 */
export const MATERIAL_ENGINEERING_PROFILES: Record<PrintMaterial, MaterialEngineeringProfile> = {
  PLA: {
    id: 'PLA',
    label: 'PLA (Interior — rígido / frágil)',
    modulusGpa: 2.8,
    yieldStrengthMpa: 48,
    tensileStrengthMpa: 52,
    interlayerFactorZ: 0.42,
    allowableStrainPercentXY: 1.8,
    allowableStrainPercent: 1.35,
    fractureStrainPercent: 2.4,
    maxServiceTempC: 50,
    uvResistance: 'baja',
    fatigueRisk: 'alto',
    creepFactor: 1.45,
    reductionFactor: 0.45,
    source: 'Rangos típicos literatura FDM (PLA estándar sin recocer)',
    testConditions: '23 °C, 0.2 mm capa, 3 perímetros, velocidad baja; varía según marca y secado',
    uncertaintyLevel: 'alta',
    recommendedOrientation: 'Imprimir trabas flexibles en plano XY (retenedor independiente) o usar tornillos.',
    summary:
      'Alta rigidez y fluencia lenta (creep). Riesgo de fractura o pérdida de retención tras pocos ciclos de montaje.',
    warnings: [
      'PLA sufre relajación de tensiones y fluencia bajo carga permanente cerca de LEDs (> 40 °C).',
      'La adhesión entre capas en Z es frágil frente a flexiones repetidas.',
    ],
  },
  PLA_PLUS: {
    id: 'PLA_PLUS',
    label: 'PLA Plus (Editable según marca — interior / rigidez media)',
    modulusGpa: 2.5,
    yieldStrengthMpa: 45,
    tensileStrengthMpa: 50,
    interlayerFactorZ: 0.52,
    allowableStrainPercentXY: 2.4,
    allowableStrainPercent: 1.85,
    fractureStrainPercent: 3.3,
    maxServiceTempC: 55,
    uvResistance: 'baja',
    fatigueRisk: 'medio',
    creepFactor: 1.32,
    reductionFactor: 0.50,
    source: 'Rango conservador estimado para PLA+ comercial (varía significativamente según marca y aditivos)',
    testConditions: '23 °C, 0.2 mm capa, 3–4 perímetros; valores iniciales editables tras calibración',
    uncertaintyLevel: 'alta',
    recommendedOrientation: 'Preferir retenedores planos en XY o pestañas ahusadas con raíz reforzada; validar con probetas.',
    summary:
      'Mayor tenacidad al impacto que el PLA estándar, pero sus propiedades mecánicas y térmicas varían mucho entre marcas. Vigilar calor de LEDs.',
    warnings: [
      'Las formulaciones de PLA+ difieren ampliamente entre fabricantes (eSUN, Polymaker, Creality, Grilon3, etc.).',
      'No se recomienda para exterior al sol ni flexiones cíclicas intensas sin validar con probetas físicas.',
    ],
  },
  PETG: {
    id: 'PETG',
    label: 'PETG (Dúctil — interior / exterior suave)',
    modulusGpa: 2.0,
    yieldStrengthMpa: 40,
    tensileStrengthMpa: 45,
    interlayerFactorZ: 0.62,
    allowableStrainPercentXY: 3.8,
    allowableStrainPercent: 3.0,
    fractureStrainPercent: 5.5,
    maxServiceTempC: 70,
    uvResistance: 'media',
    fatigueRisk: 'bajo',
    creepFactor: 1.18,
    reductionFactor: 0.58,
    source: 'Rangos típicos literatura FDM (PETG virgen seco)',
    testConditions: '23 °C, boquilla 235–245 °C, ventilación moderada (30–50%) para adhesión interlaminar',
    uncertaintyLevel: 'media',
    recommendedOrientation: 'Excelente en plano XY; aceptable en Z con raíz ahusada y radio generoso.',
    summary:
      'Buena ductilidad y resistencia térmica para LEDs; soporta múltiples ciclos de montaje/desmontaje si se imprime sin enfriamiento excesivo.',
    warnings: [
      'Exceso de ventilación de capa reduce drásticamente la resistencia en Z.',
      'El PETG tiende a generar pequeños hilos (stringing) en ranuras estrechas.',
    ],
  },
  ABS: {
    id: 'ABS',
    label: 'ABS (Alta tenacidad térmica)',
    modulusGpa: 2.1,
    yieldStrengthMpa: 38,
    tensileStrengthMpa: 42,
    interlayerFactorZ: 0.55,
    allowableStrainPercentXY: 3.4,
    allowableStrainPercent: 2.5,
    fractureStrainPercent: 4.5,
    maxServiceTempC: 90,
    uvResistance: 'baja',
    fatigueRisk: 'bajo',
    creepFactor: 1.12,
    reductionFactor: 0.55,
    source: 'Rangos típicos literatura FDM (ABS en cámara cerrada)',
    testConditions: '23 °C, cámara 45–55 °C; sin cámara la resistencia interlaminar cae > 30%',
    uncertaintyLevel: 'alta',
    recommendedOrientation: 'Imprimir con cámara cerrada; compensar contracción (~0.4–0.8%).',
    summary:
      'Buena elasticidad y alta resistencia al calor; requiere cámara cerrada para evitar delaminación y warping.',
    warnings: [
      'Sin recinto cerrado la unión interlaminar es deficiente y las letras grandes se deforman.',
      'Se degrada frente a radiación UV directa en exterior sin pintura o aditivos.',
    ],
  },
  ASA: {
    id: 'ASA',
    label: 'ASA (Exterior UV — alta estabilidad)',
    modulusGpa: 2.05,
    yieldStrengthMpa: 37,
    tensileStrengthMpa: 41,
    interlayerFactorZ: 0.54,
    allowableStrainPercentXY: 3.2,
    allowableStrainPercent: 2.4,
    fractureStrainPercent: 4.3,
    maxServiceTempC: 92,
    uvResistance: 'alta',
    fatigueRisk: 'bajo',
    creepFactor: 1.12,
    reductionFactor: 0.54,
    source: 'Rangos típicos literatura FDM (ASA en cámara cerrada)',
    testConditions: '23 °C, cámara caliente; exposición UV simulada varía por pigmento',
    uncertaintyLevel: 'alta',
    recommendedOrientation: 'Preferir retenedor independiente en plano XY para uso exterior expuesto.',
    summary:
      'Resistencia mecánica similar al ABS con estabilidad frente a radiación UV para rotulación exterior.',
    warnings: [
      'Requiere cámara cerrada para lograr resistencia interlaminar estable.',
      'Aplicar compensación por contracción térmica (0.4–0.7%) y validar con probetas.',
    ],
  },
};

export interface PrinterToleranceProfile {
  id: PrinterProfileId;
  label: string;
  printerToleranceMm: number;
  guideLateralClearanceMm: number;
  snapClearanceMm: number;
  acrylicLateralClearanceMm: number;
  slidingClearanceMm: number;
  shrinkageCompMm: number;
  note: string;
}

export const PRINTER_HARDWARE_SPECS: Record<PrinterModelId, PrinterHardwareSpec> = {
  'bambu-p1s': {
    id: 'bambu-p1s',
    name: 'Bambu Lab P1S',
    shortName: 'P1S',
    technology: 'FDM',
    kinematics: 'CoreXY',
    extruder: 'Direct Drive (all-metal hotend)',
    enclosure: 'enclosed',
    enclosureLabel: 'Cámara cerrada (acero, plástico y vidrio + filtro carbón)',
    bedWidthMm: 256,
    bedDepthMm: 256,
    maxPrintHeightMm: 256,
    maxNozzleTempC: 300,
    maxBedTempC: 100,
    maxSpeedMmS: 500,
    defaultSpeedMmS: 200,
    maxAccelerationMmS2: 20000,
    defaultNozzleMm: 0.4,
    supportedNozzlesMm: [0.2, 0.4, 0.6, 0.8],
    sourceNote: 'Especificaciones oficiales publicadas por Bambu Lab (bambulab.com).',
    capabilities: [
      'Cámara cerrada apta para PETG, ABS y ASA (abrir puerta/tapa con PLA/PLA+ si la cámara supera 35 °C).',
      'Ventilador auxiliar lateral y filtro de carbón activado integrado.',
      'Boquilla 0.4 mm de acero inoxidable estándar; compatible con boquillas 0.2 / 0.4 / 0.6 / 0.8 mm.',
    ],
  },
  'elegoo-neptune-4-plus': {
    id: 'elegoo-neptune-4-plus',
    name: 'Elegoo Neptune 4 Plus',
    shortName: 'Neptune 4 Plus',
    technology: 'FDM',
    kinematics: 'Cartesiana (bed-slinger)',
    extruder: 'Direct Drive doble engranaje (ratio 5.2:1)',
    enclosure: 'open',
    enclosureLabel: 'Estructura abierta (sin cámara cerrada)',
    bedWidthMm: 320,
    bedDepthMm: 320,
    maxPrintHeightMm: 385,
    maxNozzleTempC: 300,
    maxBedTempC: 110,
    maxSpeedMmS: 500,
    defaultSpeedMmS: 250,
    maxAccelerationMmS2: 12000,
    defaultNozzleMm: 0.4,
    supportedNozzlesMm: [0.2, 0.4, 0.6, 0.8],
    sourceNote: 'Especificaciones oficiales publicadas por Elegoo (elegoo.com).',
    capabilities: [
      'Gran volumen de cama (320 × 320 × 385 mm) ideal para letras corpóreas de mayor tamaño en una sola pieza.',
      'Estructura abierta: excelente para PLA y PLA+; requiere evitar corrientes de aire al imprimir PETG.',
      'No se recomienda ABS/ASA en piezas grandes sin recinto externo por riesgo severo de warping y delaminación.',
    ],
  },
  custom: {
    id: 'custom',
    name: 'Impresora Personalizada',
    shortName: 'Custom',
    technology: 'FDM',
    kinematics: 'Configurable',
    extruder: 'Configurable',
    enclosure: 'configurable',
    enclosureLabel: 'Configurable manualmente',
    bedWidthMm: 256,
    bedDepthMm: 256,
    maxPrintHeightMm: 256,
    maxNozzleTempC: 300,
    maxBedTempC: 110,
    maxSpeedMmS: 300,
    defaultSpeedMmS: 150,
    maxAccelerationMmS2: 8000,
    defaultNozzleMm: 0.4,
    supportedNozzlesMm: [0.2, 0.4, 0.6, 0.8, 1.0],
    sourceNote: 'Parámetros definidos manualmente por el usuario.',
    capabilities: ['Ajuste manual de volumen de cama, temperaturas, velocidades y tolerancias.'],
  },
};

export const PRINTER_PROFILES: Record<PrinterProfileId, PrinterToleranceProfile> = {
  'bambu-p1s': {
    id: 'bambu-p1s',
    label: 'Bambu Lab P1S (CoreXY 256×256×256)',
    printerToleranceMm: 0.12,
    guideLateralClearanceMm: 0.22,
    snapClearanceMm: 0.22,
    acrylicLateralClearanceMm: 0.22,
    slidingClearanceMm: 0.26,
    shrinkageCompMm: 0.0,
    note: 'Estimación inicial conservadora para CoreXY P1S con boquilla 0.4 mm (pendiente de calibración física).',
  },
  'elegoo-neptune-4-plus': {
    id: 'elegoo-neptune-4-plus',
    label: 'Elegoo Neptune 4 Plus (320×320×385)',
    printerToleranceMm: 0.16,
    guideLateralClearanceMm: 0.26,
    snapClearanceMm: 0.26,
    acrylicLateralClearanceMm: 0.26,
    slidingClearanceMm: 0.30,
    shrinkageCompMm: 0.0,
    note: 'Estimación inicial conservadora para cama móvil Neptune 4 Plus con boquilla 0.4 mm (pendiente de calibración física).',
  },
  'standard-fdm': {
    id: 'standard-fdm',
    label: 'FDM Estándar (cartesiana / bedslinger)',
    printerToleranceMm: 0.15,
    guideLateralClearanceMm: 0.25,
    snapClearanceMm: 0.25,
    acrylicLateralClearanceMm: 0.25,
    slidingClearanceMm: 0.3,
    shrinkageCompMm: 0.0,
    note: 'Ajuste conservador para tolerancias típicas de boquilla 0.4 mm.',
  },
  'precision-corexy': {
    id: 'precision-corexy',
    label: 'CoreXY Calibrada (alta precisión)',
    printerToleranceMm: 0.08,
    guideLateralClearanceMm: 0.18,
    snapClearanceMm: 0.18,
    acrylicLateralClearanceMm: 0.2,
    slidingClearanceMm: 0.22,
    shrinkageCompMm: 0.0,
    note: 'Ajuste más firme para máquinas bien calibradas con Pressure Advance.',
  },
  'draft-fast': {
    id: 'draft-fast',
    label: 'Rápida / Boquilla 0.6 mm (mayor holgura)',
    printerToleranceMm: 0.25,
    guideLateralClearanceMm: 0.35,
    snapClearanceMm: 0.35,
    acrylicLateralClearanceMm: 0.35,
    slidingClearanceMm: 0.4,
    shrinkageCompMm: 0.0,
    note: 'Evita interferencias por costura gruesa o sobre-extrusión en producción rápida.',
  },
  custom: {
    id: 'custom',
    label: 'Personalizado (calibrado c/ probetas)',
    printerToleranceMm: 0.15,
    guideLateralClearanceMm: 0.25,
    snapClearanceMm: 0.25,
    acrylicLateralClearanceMm: 0.25,
    slidingClearanceMm: 0.3,
    shrinkageCompMm: 0.0,
    note: 'Valores ajustados manualmente por el usuario según ensayos físicos.',
  },
};

/**
 * 6 independent built-in Machine + Filament manufacturing presets.
 * ALL tolerances are explicitly labeled conservative initial estimates —
 * calibrate physically with PROBETAS_CALIBRACION.stl before batch production.
 */
export const DEFAULT_COMBINED_PROFILES: CombinedManufacturingProfile[] = [
  {
    id: 'p1s-petg',
    name: 'Bambu Lab P1S + PETG',
    isBuiltIn: true,
    printerModel: 'bambu-p1s',
    material: 'PETG',
    filamentBrand: 'Genérico PETG (editar marca)',
    slicerProfileName: '0.20mm Standard @BBL P1S — PETG Encastres',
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
    printerToleranceMm: 0.12,
    snapClearanceMm: 0.25,
    guideLateralClearanceMm: 0.25,
    guideAxialClearanceMm: 0.15,
    acrylicLateralClearanceMm: 0.25,
    slidingClearanceMm: 0.28,
    shrinkageCompMm: 0.0,
    dimCompXMm: 0.0,
    dimCompYMm: 0.0,
    dimCompZMm: 0.0,
    snapTabThicknessMm: 1.2,
    snapTabLengthMm: 10.5,
    snapRetentionHeightMm: 0.85,
    snapRootTaperRatio: 1.35,
    snapRootFilletMm: 1.2,
    wallThicknessMm: 2.2,
    notes: 'Combinación recomendada para Snap-Fit. Ventilación moderada (30–45%) para adhesión interlaminar Z. Estimación inicial pendiente de probetas.',
    calibratedPhysically: false,
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'p1s-pla-plus',
    name: 'Bambu Lab P1S + PLA Plus',
    isBuiltIn: true,
    printerModel: 'bambu-p1s',
    material: 'PLA_PLUS',
    filamentBrand: 'PLA+ (editable según marca)',
    slicerProfileName: '0.20mm Standard @BBL P1S — PLA+ Interior',
    nozzleDiameterMm: 0.4,
    extrusionWidthMm: 0.42,
    layerHeightMm: 0.2,
    perimetersCount: 4,
    infillPercent: 25,
    nozzleTempC: 215,
    bedTempC: 60,
    printSpeedMmS: 180,
    accelerationMmS2: 10000,
    coolingFanPercent: 75,
    retractionMm: 0.8,
    printerToleranceMm: 0.10,
    snapClearanceMm: 0.22,
    guideLateralClearanceMm: 0.22,
    guideAxialClearanceMm: 0.15,
    acrylicLateralClearanceMm: 0.22,
    slidingClearanceMm: 0.25,
    shrinkageCompMm: 0.0,
    dimCompXMm: 0.0,
    dimCompYMm: 0.0,
    dimCompZMm: 0.0,
    snapTabThicknessMm: 1.1,
    snapTabLengthMm: 11.5,
    snapRetentionHeightMm: 0.72,
    snapRootTaperRatio: 1.35,
    snapRootFilletMm: 1.4,
    wallThicknessMm: 2.2,
    notes: 'Mantener puerta/tapa superior entreabierta para evitar atascos por heat-creep. Pestañas más largas/finas para reducir deformación en PLA+. Pendiente de probetas.',
    calibratedPhysically: false,
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'p1s-pla',
    name: 'Bambu Lab P1S + PLA',
    isBuiltIn: true,
    printerModel: 'bambu-p1s',
    material: 'PLA',
    filamentBrand: 'Genérico PLA (editar marca)',
    slicerProfileName: '0.20mm Standard @BBL P1S — PLA Estándar',
    nozzleDiameterMm: 0.4,
    extrusionWidthMm: 0.42,
    layerHeightMm: 0.2,
    perimetersCount: 4,
    infillPercent: 25,
    nozzleTempC: 210,
    bedTempC: 55,
    printSpeedMmS: 200,
    accelerationMmS2: 10000,
    coolingFanPercent: 90,
    retractionMm: 0.8,
    printerToleranceMm: 0.10,
    snapClearanceMm: 0.24,
    guideLateralClearanceMm: 0.22,
    guideAxialClearanceMm: 0.15,
    acrylicLateralClearanceMm: 0.22,
    slidingClearanceMm: 0.26,
    shrinkageCompMm: 0.0,
    dimCompXMm: 0.0,
    dimCompYMm: 0.0,
    dimCompZMm: 0.0,
    snapTabThicknessMm: 1.0,
    snapTabLengthMm: 12.5,
    snapRetentionHeightMm: 0.65,
    snapRootTaperRatio: 1.4,
    snapRootFilletMm: 1.5,
    wallThicknessMm: 2.2,
    notes: 'ATENCIÓN: PLA es rígido y sufre fluencia con calor de LEDs. Geometría de pestaña suavizada; preferir sistema mixto con tornillos o retenedor XY. Pendiente de probetas.',
    calibratedPhysically: false,
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'n4p-petg',
    name: 'Elegoo Neptune 4 Plus + PETG',
    isBuiltIn: true,
    printerModel: 'elegoo-neptune-4-plus',
    material: 'PETG',
    filamentBrand: 'Genérico PETG (editar marca)',
    slicerProfileName: '0.20mm PETG — Neptune 4 Plus (conservador)',
    nozzleDiameterMm: 0.4,
    extrusionWidthMm: 0.44,
    layerHeightMm: 0.2,
    perimetersCount: 4,
    infillPercent: 25,
    nozzleTempC: 240,
    bedTempC: 75,
    printSpeedMmS: 100,
    accelerationMmS2: 4500,
    coolingFanPercent: 30,
    retractionMm: 0.8,
    printerToleranceMm: 0.16,
    snapClearanceMm: 0.28,
    guideLateralClearanceMm: 0.28,
    guideAxialClearanceMm: 0.18,
    acrylicLateralClearanceMm: 0.28,
    slidingClearanceMm: 0.32,
    shrinkageCompMm: 0.0,
    dimCompXMm: 0.0,
    dimCompYMm: 0.0,
    dimCompZMm: 0.0,
    snapTabThicknessMm: 1.25,
    snapTabLengthMm: 11.0,
    snapRetentionHeightMm: 0.85,
    snapRootTaperRatio: 1.35,
    snapRootFilletMm: 1.3,
    wallThicknessMm: 2.4,
    notes: 'Estructura abierta: evitar corrientes de aire y moderar velocidad en piezas altas por inercia de cama. Holguras conservadoras pendientes de probetas.',
    calibratedPhysically: false,
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'n4p-pla-plus',
    name: 'Elegoo Neptune 4 Plus + PLA Plus',
    isBuiltIn: true,
    printerModel: 'elegoo-neptune-4-plus',
    material: 'PLA_PLUS',
    filamentBrand: 'PLA+ (editable según marca)',
    slicerProfileName: '0.20mm PLA+ — Neptune 4 Plus',
    nozzleDiameterMm: 0.4,
    extrusionWidthMm: 0.44,
    layerHeightMm: 0.2,
    perimetersCount: 4,
    infillPercent: 25,
    nozzleTempC: 215,
    bedTempC: 60,
    printSpeedMmS: 140,
    accelerationMmS2: 6000,
    coolingFanPercent: 80,
    retractionMm: 0.8,
    printerToleranceMm: 0.15,
    snapClearanceMm: 0.26,
    guideLateralClearanceMm: 0.26,
    guideAxialClearanceMm: 0.18,
    acrylicLateralClearanceMm: 0.26,
    slidingClearanceMm: 0.30,
    shrinkageCompMm: 0.0,
    dimCompXMm: 0.0,
    dimCompYMm: 0.0,
    dimCompZMm: 0.0,
    snapTabThicknessMm: 1.1,
    snapTabLengthMm: 12.0,
    snapRetentionHeightMm: 0.72,
    snapRootTaperRatio: 1.35,
    snapRootFilletMm: 1.4,
    wallThicknessMm: 2.4,
    notes: 'Apto para letras grandes en cama de 320×320 mm. Revisar marca de PLA+ y validar tolerancias reales con PROBETAS_CALIBRACION.stl.',
    calibratedPhysically: false,
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'n4p-pla',
    name: 'Elegoo Neptune 4 Plus + PLA',
    isBuiltIn: true,
    printerModel: 'elegoo-neptune-4-plus',
    material: 'PLA',
    filamentBrand: 'Genérico PLA (editar marca)',
    slicerProfileName: '0.20mm PLA — Neptune 4 Plus',
    nozzleDiameterMm: 0.4,
    extrusionWidthMm: 0.44,
    layerHeightMm: 0.2,
    perimetersCount: 4,
    infillPercent: 25,
    nozzleTempC: 210,
    bedTempC: 60,
    printSpeedMmS: 150,
    accelerationMmS2: 6000,
    coolingFanPercent: 95,
    retractionMm: 0.8,
    printerToleranceMm: 0.15,
    snapClearanceMm: 0.28,
    guideLateralClearanceMm: 0.26,
    guideAxialClearanceMm: 0.18,
    acrylicLateralClearanceMm: 0.26,
    slidingClearanceMm: 0.32,
    shrinkageCompMm: 0.0,
    dimCompXMm: 0.0,
    dimCompYMm: 0.0,
    dimCompZMm: 0.0,
    snapTabThicknessMm: 1.0,
    snapTabLengthMm: 13.0,
    snapRetentionHeightMm: 0.65,
    snapRootTaperRatio: 1.4,
    snapRootFilletMm: 1.5,
    wallThicknessMm: 2.4,
    notes: 'ATENCIÓN: PLA estándar no recomendado para desmontajes repetidos o LEDs calientes (>40°C). Usar preferentemente Opción A (mixto) o cambiar a PETG.',
    calibratedPhysically: false,
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
];

export function combinedProfileToParamsPatch(
  profile: CombinedManufacturingProfile
): Partial<CorporeoParams> {
  const spec = PRINTER_HARDWARE_SPECS[profile.printerModel] ?? PRINTER_HARDWARE_SPECS.custom;
  const printerProfile: PrinterProfileId =
    profile.printerModel === 'bambu-p1s'
      ? 'bambu-p1s'
      : profile.printerModel === 'elegoo-neptune-4-plus'
        ? 'elegoo-neptune-4-plus'
        : 'custom';

  return {
    activeProfileId: profile.id,
    printerModel: profile.printerModel,
    printerProfile,
    printMaterial: profile.material,
    filamentBrand: profile.filamentBrand,
    slicerProfileName: profile.slicerProfileName,
    bedWidthMm: spec.bedWidthMm,
    bedDepthMm: spec.bedDepthMm,
    maxPrintHeightMm: spec.maxPrintHeightMm,
    nozzleDiameterMm: profile.nozzleDiameterMm,
    extrusionWidthMm: profile.extrusionWidthMm,
    layerHeightMm: profile.layerHeightMm,
    perimetersCount: profile.perimetersCount,
    infillPercent: profile.infillPercent,
    nozzleTempC: profile.nozzleTempC,
    bedTempC: profile.bedTempC,
    printSpeedMmS: profile.printSpeedMmS,
    accelerationMmS2: profile.accelerationMmS2,
    coolingFanPercent: profile.coolingFanPercent,
    retractionMm: profile.retractionMm,
    printerToleranceMm: profile.printerToleranceMm,
    snapClearanceMm: profile.snapClearanceMm,
    guideLateralClearanceMm: profile.guideLateralClearanceMm,
    guideAxialClearanceMm: profile.guideAxialClearanceMm,
    interlockClearanceMm: profile.guideLateralClearanceMm,
    acrylicLateralClearanceMm: profile.acrylicLateralClearanceMm,
    slidingClearanceMm: profile.slidingClearanceMm,
    shrinkageCompMm: profile.shrinkageCompMm,
    dimCompXMm: profile.dimCompXMm,
    dimCompYMm: profile.dimCompYMm,
    dimCompZMm: profile.dimCompZMm,
    snapTabThicknessMm: profile.snapTabThicknessMm,
    snapTabLengthMm: profile.snapTabLengthMm,
    snapRetentionHeightMm: profile.snapRetentionHeightMm,
    snapRootTaperRatio: profile.snapRootTaperRatio,
    snapRootFilletMm: profile.snapRootFilletMm,
    wallThicknessMm: profile.wallThicknessMm,
  };
}

export function assessOrientationRisk(params: CorporeoParams): OrientationRiskAssessment {
  const spec = PRINTER_HARDWARE_SPECS[params.printerModel] ?? PRINTER_HARDWARE_SPECS.custom;
  const isOpen = spec.enclosure === 'open';
  const isSnapFamily = params.assemblySystem === 'snap-fit' || params.assemblySystem === 'hybrid';
  const isHighTempMat = params.printMaterial === 'ABS' || params.printMaterial === 'ASA';
  const isBrittleMat = params.printMaterial === 'PLA' || params.printMaterial === 'PLA_PLUS';

  let interlaminarRisk: 'bajo' | 'medio' | 'alto' = 'bajo';
  if (isSnapFamily && params.printMaterial === 'PLA') {
    interlaminarRisk = 'alto';
  } else if (isSnapFamily && (params.printMaterial === 'PLA_PLUS' || params.coolingFanPercent >= 70)) {
    interlaminarRisk = 'medio';
  } else if (params.acrylicRetentionMode === 'integrated-clips') {
    interlaminarRisk = params.printMaterial === 'PETG' ? 'medio' : 'alto';
  }

  let warpingRisk: 'bajo' | 'medio' | 'alto' = 'bajo';
  if (isHighTempMat && isOpen) {
    warpingRisk = 'alto';
  } else if (params.printMaterial === 'PETG' && isOpen) {
    warpingRisk = 'medio';
  } else if (params.targetHeightMm >= 220 && isOpen) {
    warpingRisk = 'medio';
  }

  const notes: string[] = [];
  if (params.orientBaseFlatForExport) {
    notes.push('Cuerpo orientado boca abajo (frente en Z=0): evita soportes en el labio frontal del acrílico.');
  } else {
    notes.push('Cuerpo exportado en orientación de ensamblaje: puede requerir soportes internos en el rebaje del acrílico.');
  }
  if (isSnapFamily) {
    notes.push(
      'Las pestañas de la base se extruyen verticalmente (Z): la flexión actúa entre capas FDM. Reducir ventilación y usar 4+ perímetros mejora la unión Z.'
    );
  }
  if (params.acrylicRetentionMode === 'retaining-frame' || params.acrylicRetentionMode === 'segmented-retainers') {
    notes.push(
      'Retenedor de acrílico exportado plano en XY: orientación óptima con filamentos continuos en dirección de flexión.'
    );
  }
  if (isBrittleMat && isSnapFamily) {
    notes.push(
      `${params.printMaterial} tiene menor ductilidad en Z que PETG; considerar mayor longitud de pestaña o sistema mixto con tornillos.`
    );
  }
  if (isHighTempMat && isOpen) {
    notes.push(
      `${spec.name} es de estructura abierta: riesgo alto de warping y delaminación con ${params.printMaterial} sin cerramiento.`
    );
  }
  if (params.coolingFanPercent > 55 && params.printMaterial === 'PETG') {
    notes.push('Ventilación > 55% con PETG debilita la adhesión entre capas; recomendado 25–45%.');
  }

  return {
    recommendedBodyOrientation: 'Frente apoyado plano en cama (Z=0, sin soportes)',
    recommendedBaseOrientation: 'Cara exterior plana en cama (Z=0, pestañas hacia arriba)',
    recommendedRetainerOrientation: 'Plano en XY (Z=0, máxima resistencia a flexión)',
    supportsRequired: !params.orientBaseFlatForExport,
    interlaminarRisk,
    warpingRisk,
    notes,
  };
}

export interface CantileverMechanicsInput {
  material: PrintMaterial;
  deflectionMm: number; // real deflection needed to clear retention shoulder
  tipThicknessMm: number;
  rootThicknessMm: number;
  lengthMm: number;
  filletHeightMm: number;
  orientation: 'XY' | 'Z';
  layerHeightMm: number;
  perimetersCount: number;
  extrusionWidthMm: number;
  infillPercent: number;
  serviceTempC: number;
  expectedCycles: number;
  safetyFactorTarget: number;
}

export interface CantileverMechanicsOutput {
  nominalStrainPercent: number;
  effectiveStrainPercent: number;
  allowableStrainPercent: number;
  fractureStrainPercent: number;
  safetyFactor: number;
  taperReductionFactor: number;
  stressConcentrationKt: number;
  anisotropyFactor: number;
  tempDeratingFactor: number;
  cycleDeratingFactor: number;
  delaminationRisk: 'bajo' | 'medio' | 'alto';
  meetsTargetSF: boolean;
  notes: string[];
}

/**
 * Engineering estimate for a tapered FDM cantilever snap-fit beam.
 * Uses classic cantilever strain as baseline, then applies:
 *  - Tapered beam Q-factor (BASF Snap-Fit Design Manual linear-taper approximation)
 *  - Root fillet stress concentration factor Kt
 *  - FDM print orientation / interlaminar Z anisotropy knock-down
 *  - Service temperature derating near LED heat / exterior sun
 *  - Fatigue cycle derating
 *  - Effective wall/perimeter fill factor
 */
export function evaluateCantileverMechanics(
  input: CantileverMechanicsInput
): CantileverMechanicsOutput {
  const mat = MATERIAL_ENGINEERING_PROFILES[input.material];
  const safeLen = Math.max(1.0, input.lengthMm);
  const tTip = Math.max(0.25, input.tipThicknessMm);
  const tRoot = Math.max(tTip, input.rootThicknessMm);
  const taperRatio = Math.min(2.2, tRoot / tTip);

  // Baseline uniform beam max root strain (using root thickness)
  const nominalStrainPercent =
    ((1.5 * Math.max(0, input.deflectionMm) * tRoot) / (safeLen * safeLen)) * 100;

  // Tapered cantilever reduces peak root strain relative to a stiff constant-root beam
  // Q-factor approximates 1 / (1 + 0.36 * (tRoot/tTip - 1)) for tapered beams flexing more uniformly
  const taperReductionFactor = 1 / (1 + 0.38 * (taperRatio - 1));

  // Root fillet stress concentration Kt (Peterson approximation; larger fillet height reduces Kt)
  const rEff = Math.max(0.05, input.filletHeightMm * 0.45);
  const ktRatio = rEff / tRoot;
  const stressConcentrationKt = Math.min(1.85, Math.max(1.08, 1 + 0.28 / Math.sqrt(Math.max(0.08, ktRatio))));

  // Anisotropy factor: bending Z-printed beam puts tensile stress across layer seams
  const anisotropyFactor =
    input.orientation === 'Z' ? 1 / Math.max(0.45, Math.min(0.88, mat.interlayerFactorZ + 0.16)) : 1.0;

  // Thin layer height improves bond contact; fewer than 2 perimeters weakens beam slightly
  const layerFactor = input.layerHeightMm <= 0.16 ? 0.96 : input.layerHeightMm >= 0.28 ? 1.08 : 1.0;
  const effectiveFillRatio = Math.min(
    1.0,
    (input.perimetersCount * input.extrusionWidthMm * 2 + (input.infillPercent / 100) * 0.4) /
      Math.max(0.5, tRoot)
  );
  const perimeterFactor = effectiveFillRatio < 0.9 ? 1.08 : 1.0;

  // Temperature derating relative to 23 °C reference and material maxServiceTempC
  const tempMargin = Math.max(5, mat.maxServiceTempC - 23);
  const tempRatio = Math.max(0, (input.serviceTempC - 23) / tempMargin);
  const tempDeratingFactor = Math.min(1.0, Math.max(0.5, 1 - tempRatio * 0.42));

  // Fatigue cycle derating (1 cycle ~ 1.0; 25 cycles ~ 0.85; 100+ cycles ~ 0.72)
  const cycleDeratingFactor =
    input.expectedCycles <= 5
      ? 1.0
      : Math.max(0.65, 1 - 0.11 * Math.log10(Math.max(1, input.expectedCycles / 3)));

  // Effective root strain accounting for taper, fillet Kt, and manufacturing adjustments
  const effectiveStrainPercent =
    nominalStrainPercent *
    taperReductionFactor *
    stressConcentrationKt *
    layerFactor *
    perimeterFactor;

  const baseAllowable =
    input.orientation === 'XY' ? mat.allowableStrainPercentXY : mat.allowableStrainPercent;

  // Adjust allowable strain for temperature, expected cycles, and creep
  const allowableStrainPercent =
    baseAllowable * tempDeratingFactor * cycleDeratingFactor * (input.orientation === 'Z' ? 0.95 : 1.0);
  const fractureStrainPercent = mat.fractureStrainPercent * tempDeratingFactor;

  // Safety factor compares allowable strain against effective strain weighted by orientation risk
  const safetyFactor =
    effectiveStrainPercent > 1e-4
      ? allowableStrainPercent / (effectiveStrainPercent * (input.orientation === 'Z' ? 1.08 : 1.0))
      : 99;

  // Delamination risk assessment
  let delaminationRisk: 'bajo' | 'medio' | 'alto' = 'bajo';
  if (input.orientation === 'Z') {
    const zRatio = (effectiveStrainPercent * anisotropyFactor) / Math.max(0.5, mat.allowableStrainPercentXY);
    if (zRatio > 1.0 || input.material === 'PLA' || effectiveStrainPercent > allowableStrainPercent) {
      delaminationRisk = 'alto';
    } else if (zRatio > 0.65 || input.layerHeightMm >= 0.28) {
      delaminationRisk = 'medio';
    }
  } else if (effectiveStrainPercent > allowableStrainPercent * 0.95) {
    delaminationRisk = 'medio';
  }

  const notes: string[] = [];
  if (input.orientation === 'Z') {
    notes.push(
      `Flexión perpendicular a capas FDM (eje Z): mayor riesgo de delaminación (${delaminationRisk}).`
    );
  } else {
    notes.push('Flexión en plano XY: orientación favorable para resistencia de extrusión continua.');
  }
  if (taperRatio > 1.08) {
    notes.push(
      `Viga ahusada (raíz ${tRoot.toFixed(2)} mm → punta ${tTip.toFixed(2)} mm): reduce pico de tensión ~${Math.round((1 - taperReductionFactor) * 100)}%.`
    );
  }
  if (tempDeratingFactor < 0.85) {
    notes.push(
      `Temperatura de servicio (${input.serviceTempC}°C) reduce el límite elástico efectivo a ${Math.round(tempDeratingFactor * 100)}%.`
    );
  }

  return {
    nominalStrainPercent,
    effectiveStrainPercent,
    allowableStrainPercent,
    fractureStrainPercent,
    safetyFactor,
    taperReductionFactor,
    stressConcentrationKt,
    anisotropyFactor,
    tempDeratingFactor,
    cycleDeratingFactor,
    delaminationRisk,
    meetsTargetSF: safetyFactor >= input.safetyFactorTarget,
    notes,
  };
}
