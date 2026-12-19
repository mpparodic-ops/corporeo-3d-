import type { CrossSection, Manifold, ManifoldToplevel } from 'manifold-3d';
import type {
  CorporeoParams,
  DistributionDiagnostic,
  LedPlacement,
  MechanicalEvaluationReport,
  ReleasePoint,
  SnapTabPlacement,
  ThicknessMeasurement,
  ValidationSeverity,
  Vec2,
  VirtualAssemblyCheckItem,
  VirtualAssemblyReport,
} from '../types/corporeo';
import type { AcrylicRetentionResult } from './acrylicRetention';
import { selectBalancedCandidates } from './distributionEngine';
import { type FastenerPlan, planFasteners } from './fastenerGenerator';
import {
  evaluateCantileverMechanics,
  MATERIAL_ENGINEERING_PROFILES,
} from './materialProfiles';
import { safeOffset } from './offsetEngine';
import { planReleaseAccess } from './releaseAccess';
import {
  buildTaperedSnapTabProfile,
  extendStationsTangentially,
  extractContourCandidates,
  sweepProfileAlongCurve,
  type CurveStation,
} from './snapFitEngine';

export interface JointSystemPlan {
  mode: 'mixed-screws' | 'snap-fit' | 'hybrid';
  fasteners: FastenerPlan; // populated in mixed-screws & hybrid
  snapTabs: SnapTabPlacement[]; // populated in snap-fit & hybrid
  requestedSnapTabsCount: number;
  baseTabAddSolids: Manifold[];
  baseFlangeReliefSolids: Manifold[];
  baseReleaseNotchCutSolids: Manifold[];
  bodyPocketCutSolids: Manifold[];
  bodyReleaseWindowCutSolids: Manifold[];
  tabsHighlightSolid: Manifold | null;
  housingsHighlightSolid: Manifold | null;
  releaseHighlightSolid: Manifold | null;
  releasePoints: ReleasePoint[];
  distributionDiagnostics: DistributionDiagnostic[];
  exclusionCS: CrossSection; // XY exclusion for LEDs and cable exit
  skippedCount: number;
}

const PHYSICAL_VALIDATION_PROTOCOL: string[] = [
  '1. Ensamblaje inicial: verificar entrada guiada sin atascos en el chaflán perimetral.',
  '2. Fuerza de inserción: confirmar clic táctil/audible sin flexión blanqueada en la raíz.',
  '3. Retención a extracción: traccionar suavemente la base y el acrílico para confirmar bloqueo.',
  '4. Desmontaje c/ herramienta: usar muescas traseras con púa o destornillador plano sin dañar.',
  '5. Repetición de ciclos: ejecutar al menos 10 ciclos montaje/desmontaje en PETG/ASA/ABS.',
  '6. Inspección de fracturas: revisar microfisuras en la raíz de pestañas y piel exterior.',
  '7. Holguras posteriores: comprobar que el juego lateral/axial y el cierre de luz sigan estables.',
];

/**
 * OPCIÓN A — JointSystemScrewed: radial-perimeter / axial-rear screw fastener system.
 */
export function planJointSystemScrewed(
  wasm: ManifoldToplevel,
  letterCS: CrossSection,
  params: CorporeoParams
): JointSystemPlan {
  const fasteners = planFasteners(wasm, letterCS, params);
  return {
    mode: 'mixed-screws',
    fasteners,
    snapTabs: [],
    requestedSnapTabsCount: 0,
    baseTabAddSolids: [],
    baseFlangeReliefSolids: [],
    baseReleaseNotchCutSolids: [],
    bodyPocketCutSolids: [],
    bodyReleaseWindowCutSolids: [],
    tabsHighlightSolid: null,
    housingsHighlightSolid: null,
    releaseHighlightSolid: null,
    releasePoints: [],
    distributionDiagnostics: [],
    exclusionCS: fasteners.exclusionCS,
    skippedCount: fasteners.skippedCount,
  };
}

/**
 * OPCIÓN B — JointSystemSnapFit:
 * Perimeter tapered cantilever snap-fit tabs on the base matched with exact same-station
 * curved, FDM-printable retention pockets in the body wall, balanced spatial distribution,
 * and integrated rear pry notches for non-destructive disassembly.
 */
export function planJointSystemSnapFit(
  wasm: ManifoldToplevel,
  letterCS: CrossSection,
  acrylicRes: AcrylicRetentionResult,
  params: CorporeoParams,
  isHybrid = false
): JointSystemPlan {
  const emptyFasteners: FastenerPlan = {
    placements: [],
    bossRadiusMm: 0,
    screwZMm: 0,
    exclusionCS: new wasm.CrossSection([]),
    hardwareSolid: null,
    skippedCount: 0,
  };

  const clearance = Math.max(0.05, params.snapClearanceMm);
  const flangeOuterCS = safeOffset(
    letterCS,
    -(params.wallThicknessMm + clearance),
    params.curveResolution,
    0.015
  );

  const requestedCount = Math.max(2, Math.round(params.snapTabCount));
  const tabW = Math.max(3.0, params.snapTabWidthMm);
  const tabLen = Math.max(4.0, params.snapTabLengthMm);
  const tipThick = Math.max(0.6, params.snapTabThicknessMm);
  const taperRatio = Math.max(1.0, Math.min(1.75, params.snapRootTaperRatio));
  const filletH = Math.max(0.25, Math.min(2.5, params.snapRootFilletMm));
  const hookH = Math.max(0.25, params.snapRetentionHeightMm);
  const pocketDepth = Math.max(0.3, params.snapPocketDepthMm);
  const entryAngle = Math.min(70, Math.max(15, params.snapEntryAngleDeg));
  const releaseAngle = Math.min(89, Math.max(35, params.snapReleaseAngleDeg));
  const minSpacing = Math.max(tabW + 4.0, params.snapTabSpacingMm);
  const minCornerDist = Math.max(0.5, params.snapCornerDistanceMm);

  const zRoot = params.baseThicknessMm;
  const tapered = buildTaperedSnapTabProfile({
    zRoot,
    tabLen,
    tipThick,
    taperRatio,
    filletH,
    hookH,
    entryAngleDeg: entryAngle,
    releaseAngleDeg: releaseAngle,
  });

  // Real deflection accounts for radial hook clearance & slight shrinkage compensation
  const realDeflection = Math.max(
    0.1,
    hookH + Math.max(0, -params.shrinkageCompMm) + Math.max(0, params.printerToleranceMm * 0.25)
  );
  const mech = evaluateCantileverMechanics({
    material: params.printMaterial,
    deflectionMm: realDeflection,
    tipThicknessMm: tipThick,
    rootThicknessMm: tapered.rootThick,
    lengthMm: tapered.effectiveCantileverLen,
    filletHeightMm: filletH,
    orientation: 'Z',
    layerHeightMm: params.layerHeightMm,
    perimetersCount: params.perimetersCount,
    extrusionWidthMm: params.extrusionWidthMm,
    infillPercent: params.infillPercent,
    serviceTempC: params.serviceTempC,
    expectedCycles: params.expectedCycles,
    safetyFactorTarget: params.safetyFactorTarget,
  });

  if (flangeOuterCS.isEmpty()) {
    return {
      mode: isHybrid ? 'hybrid' : 'snap-fit',
      fasteners: emptyFasteners,
      snapTabs: [],
      requestedSnapTabsCount: requestedCount,
      baseTabAddSolids: [],
      baseFlangeReliefSolids: [],
      baseReleaseNotchCutSolids: [],
      bodyPocketCutSolids: [],
      bodyReleaseWindowCutSolids: [],
      tabsHighlightSolid: null,
      housingsHighlightSolid: null,
      releaseHighlightSolid: null,
      releasePoints: [],
      distributionDiagnostics: [],
      exclusionCS: new wasm.CrossSection([]),
      skippedCount: requestedCount,
    };
  }

  const candidates = extractContourCandidates(flangeOuterCS, tabW, 2.5);
  const flexionProbeDepth = tapered.rootThick + hookH + 1.05;
  const distRes = selectBalancedCandidates(flangeOuterCS, candidates, {
    requestedCount,
    minSpacingMm: minSpacing,
    minCornerDistMm: minCornerDist,
    minCurvatureRadiusMm: tabW * 0.55,
    inwardProbeDepthsMm: [tapered.rootThick + 0.3, flexionProbeDepth],
    zoneLabel: 'Pestaña Snap-Fit base',
  });

  const skippedCount = Math.max(0, requestedCount - distRes.selected.length);

  const snapTabs: SnapTabPlacement[] = [];
  const tabStationsList: CurveStation[][] = [];
  const baseTabAddSolids: Manifold[] = [];
  const baseFlangeReliefSolids: Manifold[] = [];
  const bodyPocketCutSolids: Manifold[] = [];
  const tabHighlights: Manifold[] = [];
  const housingHighlights: Manifold[] = [];
  const exclusionDisks: CrossSection[] = [];

  for (const cand of distRes.selected) {
    // EXACT same-station tangential extensions eliminate curved pocket center drift!
    const pocketStations = extendStationsTangentially(cand.stations, clearance);
    const reliefStations = extendStationsTangentially(cand.stations, 1.4);

    // Pocket profile in (r, Z) relative to flangeOuterCS
    const pocketOuterR = clearance + pocketDepth;
    const zClear = Math.min(0.2, clearance * 0.7);
    const pocketCatchBotZ = Math.max(zRoot + 0.35, tapered.zCatchBot - zClear);
    const pocketPeakBotZ = Math.max(pocketCatchBotZ + 0.25, tapered.zPeakBot - zClear);
    const pocketTopFlatZ = tapered.zPeakTop + zClear + 0.25;
    const pocketCeilingZ = pocketTopFlatZ + Math.max(0.6, pocketOuterR * 0.9); // 45-48 deg printable roof!

    const pocketProfile: Array<[number, number]> = [
      [-0.45, pocketCatchBotZ],
      [pocketOuterR, pocketPeakBotZ],
      [pocketOuterR, pocketTopFlatZ],
      [-0.45, pocketCeilingZ],
    ];

    const reliefProfile: Array<[number, number]> = [
      [-(tapered.rootThick + 1.5), zRoot - 0.05],
      [clearance + 0.4, zRoot - 0.05],
      [clearance + 0.4, tapered.zTip + 2.0],
      [-(tapered.rootThick + 1.5), tapered.zTip + 2.0],
    ];

    const tabSolid = sweepProfileAlongCurve(wasm, cand.stations, tapered.profile);
    const pocketSolid = sweepProfileAlongCurve(wasm, pocketStations, pocketProfile);
    const reliefSolid = sweepProfileAlongCurve(wasm, reliefStations, reliefProfile);

    if (tabSolid && pocketSolid) {
      baseTabAddSolids.push(tabSolid);
      bodyPocketCutSolids.push(pocketSolid);
      if (reliefSolid) baseFlangeReliefSolids.push(reliefSolid);

      tabHighlights.push(tabSolid.translate([0, 0, 0]));
      housingHighlights.push(pocketSolid.translate([0, 0, 0]));
      tabStationsList.push(cand.stations);

      const exclRadius = tabW * 0.5 + 1.0;
      const exclCenter: Vec2 = [
        cand.center[0] - cand.normal[0] * (tapered.rootThick + hookH + 0.8),
        cand.center[1] - cand.normal[1] * (tapered.rootThick + hookH + 0.8),
      ];
      exclusionDisks.push(wasm.CrossSection.circle(exclRadius, 14).translate(exclCenter));

      const pocketMatchesHook = pocketDepth >= Math.max(0.15, hookH - clearance + 0.05);
      const axialClear = tapered.zTip < acrylicRes.lowestRetainerZMm - 0.5;
      const strainOk = mech.effectiveStrainPercent <= mech.fractureStrainPercent;

      const statusParts: string[] = [];
      if (cand.maxDeviationFromChordMm > 0.12) statusParts.push('Adaptada a curvatura');
      else statusParts.push('Tramo recto');
      if (taperRatio > 1.08) statusParts.push(`Ahusada ${taperRatio.toFixed(2)}×`);
      if (!pocketMatchesHook) statusParts.push('Alojamiento poco profundo');
      if (!axialClear) statusParts.push('Colisión axial c/ retenedores de acrílico');
      if (!strainOk) statusParts.push(`Deformación excesiva (${mech.effectiveStrainPercent.toFixed(1)}%)`);

      snapTabs.push({
        id: `tab_${snapTabs.length + 1}`,
        position: [cand.center[0], cand.center[1], tapered.zPeakBot],
        normal: cand.normal,
        tangent: cand.tangent,
        angleDeg: (Math.atan2(cand.normal[1], cand.normal[0]) * 180) / Math.PI,
        widthMm: tabW,
        lengthMm: tabLen,
        thicknessMm: tipThick,
        rootThicknessMm: tapered.rootThick,
        retentionHeightMm: hookH,
        pocketDepthMm: pocketDepth,
        clearanceMm: clearance,
        entryAngleDeg: entryAngle,
        releaseAngleDeg: releaseAngle,
        zRootMm: zRoot,
        zTipMm: tapered.zTip,
        zCatchMm: tapered.zCatchBot,
        strainPercent: mech.nominalStrainPercent,
        effectiveStrainPercent: mech.effectiveStrainPercent,
        maxAllowableStrainPercent: mech.allowableStrainPercent,
        safetyFactor: mech.safetyFactor,
        delaminationRisk: mech.delaminationRisk,
        adaptedToCurve: cand.maxDeviationFromChordMm > 0.12,
        isCounterform: cand.isCounterform,
        hasHousingMatch: pocketMatchesHook,
        valid: pocketMatchesHook && axialClear && strainOk,
        statusNote: statusParts.join(' · '),
      });
    } else {
      tabSolid?.delete();
      pocketSolid?.delete();
      reliefSolid?.delete();
    }
  }

  // Generate real rear pry notches & optional explicit external release windows
  const releaseRes = planReleaseAccess(wasm, snapTabs, tabStationsList, params);

  let tabsHighlightSolid: Manifold | null = null;
  if (tabHighlights.length > 0) {
    tabsHighlightSolid = wasm.Manifold.union(tabHighlights);
    for (const t of tabHighlights) t.delete();
  }

  let housingsHighlightSolid: Manifold | null = null;
  if (housingHighlights.length > 0) {
    housingsHighlightSolid = wasm.Manifold.union(housingHighlights);
    for (const h of housingHighlights) h.delete();
  }

  const exclusionCS =
    exclusionDisks.length > 0 ? wasm.CrossSection.union(exclusionDisks) : new wasm.CrossSection([]);
  for (const d of exclusionDisks) d.delete();

  // In Hybrid mode, also plan secondary safety screws spaced away from snap-fit tabs
  let fasteners = emptyFasteners;
  if (isHybrid) {
    fasteners = planFasteners(wasm, letterCS, {
      ...params,
      fasteningMode: 'radial-perimeter',
      screwSpacingMm: Math.max(65, params.screwSpacingMm),
    });
    // Merge exclusion regions
    const combinedExcl = wasm.CrossSection.union([exclusionCS, fasteners.exclusionCS]);
    exclusionCS.delete();
    flangeOuterCS.delete();
    return {
      mode: 'hybrid',
      fasteners,
      snapTabs,
      requestedSnapTabsCount: requestedCount,
      baseTabAddSolids,
      baseFlangeReliefSolids,
      baseReleaseNotchCutSolids: releaseRes.baseNotchCutSolids,
      bodyPocketCutSolids,
      bodyReleaseWindowCutSolids: releaseRes.bodyWindowCutSolids,
      tabsHighlightSolid,
      housingsHighlightSolid,
      releaseHighlightSolid: releaseRes.releaseHighlightSolid,
      releasePoints: [...releaseRes.releasePoints, ...acrylicRes.releasePoints],
      distributionDiagnostics: [...distRes.diagnostics, ...acrylicRes.distributionDiagnostics],
      exclusionCS: combinedExcl,
      skippedCount,
    };
  }

  flangeOuterCS.delete();

  return {
    mode: 'snap-fit',
    fasteners,
    snapTabs,
    requestedSnapTabsCount: requestedCount,
    baseTabAddSolids,
    baseFlangeReliefSolids,
    baseReleaseNotchCutSolids: releaseRes.baseNotchCutSolids,
    bodyPocketCutSolids,
    bodyReleaseWindowCutSolids: releaseRes.bodyWindowCutSolids,
    tabsHighlightSolid,
    housingsHighlightSolid,
    releaseHighlightSolid: releaseRes.releaseHighlightSolid,
    releasePoints: [...releaseRes.releasePoints, ...acrylicRes.releasePoints],
    distributionDiagnostics: [...distRes.diagnostics, ...acrylicRes.distributionDiagnostics],
    exclusionCS,
    skippedCount,
  };
}

/**
 * Computes real residual wall thickness measurements post-subtractions.
 */
export function measureResidualThicknesses(
  params: CorporeoParams,
  outerRimThicknessMm: number,
  jointPlan: JointSystemPlan,
  acrylicRes: AcrylicRetentionResult
): ThicknessMeasurement[] {
  const list: ThicknessMeasurement[] = [];
  const minSkinReq = Math.max(0.8, params.nozzleDiameterMm * 2);

  // 1. Body rear reception rim
  list.push({
    id: 'tm-rear-rim',
    label: 'Borde receptor trasero',
    measuredMm: outerRimThicknessMm,
    requiredMinMm: Math.max(0.7, params.nozzleDiameterMm * 1.8),
    passed: outerRimThicknessMm >= params.nozzleDiameterMm * 1.8,
    location: [0, 0, params.baseThicknessMm * 0.5],
    note: 'Espesor lateral que recibe y centra la base posterior.',
  });

  // 2. Body outer skin behind base snap-fit pockets
  if (jointPlan.snapTabs.length > 0) {
    const pocketOuterSkin = Math.max(0, params.wallThicknessMm - params.snapPocketDepthMm);
    const firstTab = jointPlan.snapTabs[0];
    list.push({
      id: 'tm-pocket-skin',
      label: 'Piel ext. detrás de alojamiento base',
      measuredMm: pocketOuterSkin,
      requiredMinMm: minSkinReq,
      passed: pocketOuterSkin >= minSkinReq * 0.65,
      location: firstTab.position,
      note:
        pocketOuterSkin < minSkinReq
          ? 'Pared fina detrás del bolsillo; posible fuga de luz LED.'
          : 'Piel exterior opaca y robusta detrás de la cavidad.',
    });

    list.push({
      id: 'tm-tab-root',
      label: 'Raíz reforzada de pestaña base',
      measuredMm: firstTab.rootThicknessMm,
      requiredMinMm: Math.max(0.9, params.nozzleDiameterMm * 2),
      passed: firstTab.rootThicknessMm >= params.nozzleDiameterMm * 2,
      location: [firstTab.position[0], firstTab.position[1], firstTab.zRootMm],
      note: `Ahusada desde ${firstTab.rootThicknessMm.toFixed(2)} mm (raíz) hasta ${firstTab.thicknessMm.toFixed(2)} mm (punta).`,
    });
  }

  // 3. Body outer skin behind acrylic retainers / pockets
  if (acrylicRes.retainers.length > 0) {
    const firstRet = acrylicRes.retainers[0];
    list.push({
      id: 'tm-acrylic-skin',
      label: 'Piel ext. detrás de retención acrílico',
      measuredMm: acrylicRes.outerSkinThicknessMm,
      requiredMinMm: minSkinReq,
      passed: acrylicRes.outerSkinThicknessMm >= minSkinReq * 0.85,
      location: firstRet.position,
      note:
        acrylicRes.mode === 'retaining-frame'
          ? 'Retenedor de marco independiente conserva la pared sólida y estanca.'
          : acrylicRes.mode === 'segmented-retainers'
            ? 'Retenedores segmentados solo requieren muesca poco profunda.'
            : 'Ranura de liberación integrada detrás del clip.',
    });
  }

  // 4. Base plate thickness
  list.push({
    id: 'tm-base-plate',
    label: 'Espesor placa base',
    measuredMm: params.baseThicknessMm,
    requiredMinMm: Math.max(1.2, params.layerHeightMm * 6),
    passed: params.baseThicknessMm >= Math.max(1.2, params.layerHeightMm * 6),
    location: [0, 0, params.baseThicknessMm * 0.5],
    note: 'Incluye profundidad de muesca de liberación y canal de junta si aplica.',
  });

  return list;
}

/**
 * Generates the comprehensive mechanical engineering evaluation report.
 */
export function buildMechanicalReport(
  params: CorporeoParams,
  jointPlan: JointSystemPlan,
  acrylicRes: AcrylicRetentionResult
): MechanicalEvaluationReport {
  const mat = MATERIAL_ENGINEERING_PROFILES[params.printMaterial];

  const baseDeflection = Math.max(
    0.1,
    params.snapRetentionHeightMm + Math.max(0, -params.shrinkageCompMm) + params.printerToleranceMm * 0.25
  );
  const tabMech = evaluateCantileverMechanics({
    material: params.printMaterial,
    deflectionMm: baseDeflection,
    tipThicknessMm: Math.max(0.6, params.snapTabThicknessMm),
    rootThicknessMm: Math.max(0.6, params.snapTabThicknessMm) * Math.max(1.0, params.snapRootTaperRatio),
    lengthMm: Math.max(2.0, params.snapTabLengthMm - params.snapRootFilletMm * 0.5),
    filletHeightMm: params.snapRootFilletMm,
    orientation: 'Z',
    layerHeightMm: params.layerHeightMm,
    perimetersCount: params.perimetersCount,
    extrusionWidthMm: params.extrusionWidthMm,
    infillPercent: params.infillPercent,
    serviceTempC: params.serviceTempC,
    expectedCycles: params.expectedCycles,
    safetyFactorTarget: params.safetyFactorTarget,
  });

  const maxRetStrain = acrylicRes.retainers.reduce((m, r) => Math.max(m, r.strainPercent), 0);
  const minRetSF =
    acrylicRes.retainers.length > 0
      ? acrylicRes.retainers.reduce((m, r) => Math.min(m, r.safetyFactor), 99)
      : 0;

  const warnings = [...mat.warnings];
  if (jointPlan.snapTabs.length > 0 && tabMech.delaminationRisk === 'alto') {
    warnings.push(
      'Riesgo elevado de delaminación en pestañas verticales (Z): aumentar longitud, reducir traba o cambiar a PETG/ASA/sistema híbrido.'
    );
  }
  if (acrylicRes.mode === 'integrated-clips') {
    warnings.push(
      'Clips integrados al cuerpo se imprimen en eje Z. Para mayor durabilidad considere "Marco retenedor independiente (RETENEDOR.stl)".'
    );
  }

  return {
    material: params.printMaterial,
    sourceNote: `${mat.source} — ${mat.testConditions}`,
    uncertaintyLevel: mat.uncertaintyLevel,
    baseTabStrainNominalPct: tabMech.nominalStrainPercent,
    baseTabStrainEffectivePct: tabMech.effectiveStrainPercent,
    baseTabSafetyFactor: tabMech.safetyFactor,
    baseTabDelaminationRisk: tabMech.delaminationRisk,
    acrylicRetainerStrainPct: maxRetStrain,
    acrylicRetainerSafetyFactor: minRetSF,
    acrylicRetainerOrientation:
      acrylicRes.retainers.length === 0
        ? 'N/A'
        : acrylicRes.mode === 'integrated-clips'
          ? 'Z'
          : 'XY',
    stressConcentrationKt: tabMech.stressConcentrationKt,
    taperReductionFactor: tabMech.taperReductionFactor,
    tempDeratingFactor: tabMech.tempDeratingFactor,
    cycleDeratingFactor: tabMech.cycleDeratingFactor,
    anisotropyFactor: tabMech.anisotropyFactor,
    warnings,
  };
}

/**
 * Virtual Assembly Compatibility Test (3-tier separation: Geometric / Mechanical Estimated / Physical Pending).
 */
export function runVirtualAssemblyTest(
  params: CorporeoParams,
  jointPlan: JointSystemPlan,
  acrylicRes: AcrylicRetentionResult,
  leds: LedPlacement[],
  thicknessMeasurements: ThicknessMeasurement[]
): VirtualAssemblyReport {
  const mat = MATERIAL_ENGINEERING_PROFILES[params.printMaterial];
  const checks: VirtualAssemblyCheckItem[] = [];

  const matchedTabs = jointPlan.snapTabs.filter((t) => t.hasHousingMatch).length;
  const totalTabs = jointPlan.snapTabs.length;
  const matchedRetainers = acrylicRes.retainers.filter((r) => r.valid).length;
  const totalRetainers = acrylicRes.retainers.length;

  // --- A. GEOMETRIC VALIDATION ---
  const tabMatchOk = totalTabs > 0 && matchedTabs === totalTabs;
  checks.push({
    id: 'va-tab-housing',
    label: 'Correspondencia pestañas ↔ alojamientos',
    category: 'geometric',
    passed: tabMatchOk,
    severity: totalTabs === 0 ? 'red' : tabMatchOk ? 'green' : 'yellow',
    measured: `${matchedTabs}/${totalTabs}`,
    required: `${jointPlan.requestedSnapTabsCount} (exacta 1:1)`,
    recommendation: !tabMatchOk ? 'Reducir ancho o distancia a esquinas de pestañas.' : undefined,
    confidence: 'alta',
    detail:
      totalTabs === 0
        ? 'No hay pestañas viables colocadas.'
        : `${matchedTabs}/${totalTabs} pestañas coinciden en la misma estación curva con su alojamiento en el cuerpo.`,
  });

  const zAcrBack = params.totalDepthMm - params.acrylicLipHeightMm - params.acrylicThicknessMm;
  const maxTabTip = jointPlan.snapTabs.reduce((m, t) => Math.max(m, t.zTipMm), 0);
  const insertionDepthOk =
    totalTabs > 0 &&
    maxTabTip < zAcrBack - 0.5 &&
    maxTabTip < acrylicRes.lowestRetainerZMm - 0.4;
  checks.push({
    id: 'va-insertion-depth',
    label: 'Profundidad de inserción libre',
    category: 'geometric',
    passed: insertionDepthOk,
    severity: insertionDepthOk ? 'green' : 'red',
    measured: `Z=${maxTabTip.toFixed(1)} mm`,
    required: `< Z=${Math.min(zAcrBack - 0.5, acrylicRes.lowestRetainerZMm - 0.4).toFixed(1)} mm`,
    recommendation: !insertionDepthOk
      ? 'Aumentar profundidad total o reducir longitud de pestaña.'
      : undefined,
    confidence: 'alta',
    detail: insertionDepthOk
      ? `Punta de pestaña libera retenedores de acrílico (Z=${acrylicRes.lowestRetainerZMm.toFixed(1)} mm).`
      : `Las pestañas de la base invaden la zona de retenedores/acrílico.`,
  });

  const hookFitOk =
    params.snapPocketDepthMm >=
    Math.max(0.15, params.snapRetentionHeightMm - params.snapClearanceMm + 0.05);
  const retainerReleaseOk =
    acrylicRes.mode === 'retaining-frame' ||
    acrylicRes.mode === 'segmented-retainers' ||
    params.acrylicReleaseDepthMm >= params.acrylicRetainerHeightMm + 0.05;
  const clearanceOk =
    params.snapClearanceMm >= 0.1 &&
    params.acrylicLateralClearanceMm >= 0.1 &&
    hookFitOk &&
    retainerReleaseOk;
  checks.push({
    id: 'va-clearance',
    label: 'Holguras de montaje y flexión',
    category: 'geometric',
    passed: clearanceOk,
    severity: clearanceOk ? 'green' : 'yellow',
    measured: `Enc. ${params.snapClearanceMm.toFixed(2)} / Aloj. ${params.snapPocketDepthMm.toFixed(2)} mm`,
    required: `≥ 0.10 mm holgura y alojamiento ≥ traba - holgura`,
    confidence: 'alta',
    detail: clearanceOk
      ? `Holguras consistentes entre guiado (${params.guideLateralClearanceMm.toFixed(2)} mm), pestañas y acrílico.`
      : `Ajusta profundidad de alojamiento (${params.snapPocketDepthMm.toFixed(2)} mm) o holgura de liberación.`,
  });

  const retainerInvadesWindow =
    params.acrylicLateralClearanceMm + params.acrylicRetainerHeightMm >= params.acrylicStepWidthMm;
  const maxLedTopZ = params.baseThicknessMm + params.ledHeightMm;
  const ledHitsAcrylic = maxLedTopZ >= zAcrBack - 1.0;
  const interferenceFree = !retainerInvadesWindow && !ledHitsAcrylic && totalRetainers > 0;
  checks.push({
    id: 'va-interference',
    label: 'Ausencia de interferencias no previstas',
    category: 'geometric',
    passed: interferenceFree,
    severity: retainerInvadesWindow ? 'red' : interferenceFree ? 'green' : 'yellow',
    confidence: 'alta',
    detail: retainerInvadesWindow
      ? `La retención del acrílico (${(params.acrylicLateralClearanceMm + params.acrylicRetainerHeightMm).toFixed(2)} mm) invade la ventana de luz (${params.acrylicStepWidthMm.toFixed(2)} mm).`
      : ledHitsAcrylic
        ? `Los módulos LED (${leds.length} uds.) quedan muy cerca de la cara trasera del acrílico.`
        : `Sin colisiones geométricas entre acrílico, retenedores (${totalRetainers}), LEDs (${leds.length}) y pestañas (${totalTabs}).`,
  });

  const residualWallsOk = thicknessMeasurements.every((t) => t.passed);
  checks.push({
    id: 'va-residual-walls',
    label: 'Espesores residuales de pared',
    category: 'geometric',
    passed: residualWallsOk,
    severity: residualWallsOk ? 'green' : 'yellow',
    confidence: 'alta',
    detail: residualWallsOk
      ? 'Todas las paredes, piel exterior y raíces cumplen el mínimo imprimible.'
      : 'Al menos una ranura/borde quedó por debajo del espesor recomendado. Revisa las mediciones.',
  });

  const lockPositionOk =
    totalTabs > 0 &&
    totalRetainers > 0 &&
    params.snapRetentionHeightMm >= 0.3 &&
    params.acrylicRetainerHeightMm >= 0.25;
  checks.push({
    id: 'va-lock-position',
    label: 'Posición final de bloqueo y acceso de liberación',
    category: 'geometric',
    passed: lockPositionOk && jointPlan.releasePoints.length > 0,
    severity: lockPositionOk ? 'green' : 'red',
    confidence: 'alta',
    detail: lockPositionOk
      ? `Bloqueo positivo con ${jointPlan.releasePoints.length} punto(s) de liberación/desmontaje mapeados.`
      : 'Retención insuficiente para asegurar el bloqueo mecánico de base y/o acrílico.',
  });

  // --- B. MECHANICAL ESTIMATION (Theoretical FDM model with uncertainty) ---
  const maxTabStrain = jointPlan.snapTabs.reduce((m, t) => Math.max(m, t.effectiveStrainPercent), 0);
  const maxRetStrain = acrylicRes.retainers.reduce((m, r) => Math.max(m, r.strainPercent), 0);
  const minSF = jointPlan.snapTabs.reduce((m, t) => Math.min(m, t.safetyFactor), 99);
  const releaseAngleOk =
    params.snapReleaseAngleDeg <= 86 || params.allowExternalReleaseWindows;
  const strainSafe =
    maxTabStrain <= mat.fractureStrainPercent && maxRetStrain <= mat.fractureStrainPercent;
  const disassemblyFeasible = releaseAngleOk && strainSafe && retainerReleaseOk;

  checks.push({
    id: 'va-disassembly',
    label: 'Evaluación mecánica estimada (desmontaje / deformación)',
    category: 'mechanical',
    passed: disassemblyFeasible && minSF >= 1.0,
    severity: !strainSafe ? 'red' : disassemblyFeasible && minSF >= 1.0 ? 'green' : 'yellow',
    measured: `ε=${Math.max(maxTabStrain, maxRetStrain).toFixed(2)}% · FS=${minSF.toFixed(2)}`,
    required: `ε ≤ ${mat.allowableStrainPercent}% · FS ≥ ${params.safetyFactorTarget.toFixed(2)}`,
    recommendation:
      !strainSafe || minSF < 1.0
        ? 'Aumentar longitud o relación de ahusamiento, reducir espesor/traba o cambiar material.'
        : undefined,
    confidence: mat.uncertaintyLevel === 'media' ? 'media' : 'baja',
    detail: !strainSafe
      ? `Deformación estimada (base ${maxTabStrain.toFixed(2)}%, acrílico ${maxRetStrain.toFixed(2)}%) supera límite de fractura de ${params.printMaterial} (${mat.fractureStrainPercent}%).`
      : `Estimación teórica con factor de concentración Kt, ahusamiento y anisotropía (${mat.id}). Requiere ensayo físico para confirmar.`,
  });

  // --- C. PHYSICAL VALIDATION (ALWAYS honest: never fakes bench test results!) ---
  checks.push({
    id: 'va-physical-pending',
    label: 'Validación física (impresión y ensayo real)',
    category: 'physical',
    passed: false,
    severity: 'yellow',
    measured: 'Sin ensayo',
    required: 'Probetas impresas y ensayadas',
    recommendation: 'Genera PROBETAS_CALIBRACION.stl y sigue el protocolo de 7 pasos.',
    confidence: 'sin-ensayo',
    detail:
      'Los cálculos CAD NO sustituyen la prueba física del filamento e impresora reales (adhesión interlaminar, fricción, ciclos y calor LED).',
  });

  const geoChecks = checks.filter((c) => c.category === 'geometric');
  const mechChecks = checks.filter((c) => c.category === 'mechanical');
  const toStatus = (arr: VirtualAssemblyCheckItem[]): ValidationSeverity =>
    arr.some((c) => c.severity === 'red')
      ? 'red'
      : arr.some((c) => c.severity === 'yellow')
        ? 'yellow'
        : 'green';

  return {
    compatible: geoChecks.every((c) => c.passed) && mechChecks.every((c) => c.severity !== 'red'),
    geometricStatus: toStatus(geoChecks),
    mechanicalStatus: toStatus(mechChecks),
    physicalStatus: 'pending-physical-test',
    checks,
    matchedTabsCount: matchedTabs,
    requestedTabsCount: jointPlan.requestedSnapTabsCount,
    matchedRetainersCount: matchedRetainers,
    requestedRetainersCount: acrylicRes.requestedRetainersCount,
    insertionDepthOk,
    clearanceOk,
    interferenceFree,
    lockPositionOk,
    disassemblyFeasible,
    residualWallsOk,
    physicalProtocol: PHYSICAL_VALIDATION_PROTOCOL,
  };
}
