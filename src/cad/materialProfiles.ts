import type { PrintMaterial, PrinterProfileId } from '../types/corporeo';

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

export const PRINTER_PROFILES: Record<PrinterProfileId, PrinterToleranceProfile> = {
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
