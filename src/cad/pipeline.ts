import type { CorporeoParams, DetectedLetter, GeneratedLetterResult } from '../types/corporeo';
import { planAcrylicRetention } from './acrylicRetention';
import { findCableExitPoint, generateBase } from './baseGenerator';
import { generateBody } from './bodyGenerator';
import { validateLetterGeometry } from './geometryValidator';
import {
  buildMechanicalReport,
  measureResidualThicknesses,
  planJointSystemScrewed,
  planJointSystemSnapFit,
  runVirtualAssemblyTest,
} from './jointSystem';
import { distributeLeds } from './ledDistributor';
import { extractMeshData, getManifold } from './manifoldInstance';
import { buildLetterCrossSection, safeOffset } from './offsetEngine';
import { planPerimeterGuide } from './perimeterGuide';
import { planSealAndDrainage } from './sealAndDrainage';

/**
 * Executes the complete modular parametric CAD generation pipeline for one detected letter:
 * 2D CrossSection -> Acrylic Retention -> Joint System -> Perimeter Guide -> Seal & Drainage
 * -> Cable Exit -> LEDs -> Body -> Base -> Residual Thickness & Mechanical Report -> Validation.
 */
export async function generateLetterAssembly(
  letter: DetectedLetter,
  params: CorporeoParams,
  hasOpenContoursInDxf = false
): Promise<GeneratedLetterResult> {
  const t0 = performance.now();
  const wasm = await getManifold();
  const isSnapFamily = params.assemblySystem === 'snap-fit' || params.assemblySystem === 'hybrid';
  const isHybrid = params.assemblySystem === 'hybrid';

  const letterCS = buildLetterCrossSection(wasm, letter.allPolygons);

  if (letterCS.isEmpty()) {
    letterCS.delete();
    return {
      letterId: letter.id,
      letterName: letter.name,
      assemblySystem: params.assemblySystem,
      acrylicRetentionMode: params.acrylicRetentionMode,
      bbox2D: letter.bbox,
      cavityDepthMm: 0,
      bodyMesh: null,
      bodyExportMesh: null,
      baseMesh: null,
      baseExportMesh: null,
      acrylicMesh: null,
      acrylicPolygons: [],
      acrylicAreaMm2: 0,
      acrylicSupportAreaMm2: 0,
      retainerMesh: null,
      retainerExportMesh: null,
      retainerPartName: null,
      screws: [],
      screwHardwareMesh: null,
      snapTabs: [],
      acrylicRetainers: [],
      releasePoints: [],
      distributionDiagnostics: [],
      thicknessMeasurements: [],
      mechanicalReport: null,
      snapTabsHighlightMesh: null,
      snapHousingsHighlightMesh: null,
      acrylicRetainersHighlightMesh: null,
      guideHighlightMesh: null,
      releaseHighlightMesh: null,
      sealHighlightMesh: null,
      virtualAssembly: null,
      leds: [],
      ledTotalPowerW: 0,
      ledTotalCurrentA: 0,
      cableExitPoint: null,
      validationIssues: [
        {
          id: 'letter-empty-cs',
          component: 'dxf',
          category: 'geometric',
          severity: 'red',
          title: 'Geometría 2D vacía',
          detail: 'No se pudo construir una región 2D válida a partir de los contornos de esta letra.',
        },
      ],
      overallStatus: 'red',
      canExportStl: false,
      generationTimeMs: performance.now() - t0,
    };
  }

  // 1. Modular Acrylic Retention System (step-only / retaining-frame / segmented / integrated-clips)
  const acrylicRes = planAcrylicRetention(wasm, letterCS, params);

  // 2. Modular Base <-> Body Joint System (mixed-screws / snap-fit / hybrid)
  const jointPlan = isSnapFamily
    ? planJointSystemSnapFit(wasm, letterCS, acrylicRes, params, isHybrid)
    : planJointSystemScrewed(wasm, letterCS, params);

  // 3. Modular Perimeter Guide & Seal/Drainage Systems
  const activeClearance = isSnapFamily ? params.snapClearanceMm : params.interlockClearanceMm;
  const outerRimThicknessMm = Math.min(
    params.wallThicknessMm * 0.45,
    Math.max(0.8, params.wallThicknessMm - 0.8)
  );
  const guideRes = planPerimeterGuide(wasm, letterCS, outerRimThicknessMm, activeClearance, params);
  const sealRes = planSealAndDrainage(wasm, letterCS, outerRimThicknessMm, activeClearance, params);

  // 4. Cable exit inside safe zone
  const activeFlangeW = isSnapFamily ? params.snapTabThicknessMm : params.interlockWidthMm;
  const flangeInnerCS = safeOffset(
    letterCS,
    -(params.wallThicknessMm + activeClearance + activeFlangeW),
    params.curveResolution,
    0.015
  );
  const cableSafeCS = flangeInnerCS.subtract(jointPlan.exclusionCS);
  const cableExit = findCableExitPoint(wasm, cableSafeCS, params);
  cableSafeCS.delete();
  flangeInnerCS.delete();

  // 5. LEDs, Body & Base
  const ledRes = distributeLeds(wasm, letterCS, jointPlan, cableExit.point, params);
  const bodyRes = generateBody(wasm, letterCS, acrylicRes, jointPlan, guideRes, sealRes, params);
  const baseRes = generateBase(
    wasm,
    letterCS,
    bodyRes.outerRimThicknessMm,
    jointPlan,
    sealRes,
    ledRes.placements,
    cableExit,
    params
  );

  // 6. Optional independent X/Y/Z dimensional compensation (distinct from joint clearances!)
  const hasDimComp =
    Math.abs(params.dimCompXMm) > 1e-4 ||
    Math.abs(params.dimCompYMm) > 1e-4 ||
    Math.abs(params.dimCompZMm) > 1e-4;

  const refW = Math.max(10, letter.bbox.width);
  const refH = Math.max(10, letter.bbox.height);
  const refZ = Math.max(5, params.totalDepthMm);
  const sx = hasDimComp ? Math.min(1.05, Math.max(0.95, 1 + params.dimCompXMm / refW)) : 1;
  const sy = hasDimComp ? Math.min(1.05, Math.max(0.95, 1 + params.dimCompYMm / refH)) : 1;
  const sz = hasDimComp ? Math.min(1.05, Math.max(0.95, 1 + params.dimCompZMm / refZ)) : 1;

  const scaleExportSolid = (
    solid: NonNullable<typeof bodyRes.bodySolid> | null,
    seatOnZeroZ: boolean
  ) => {
    if (!solid) return null;
    if (!hasDimComp) return extractMeshData(solid);
    const scaled = solid.scale([sx, sy, sz]);
    const bb = scaled.boundingBox();
    const settled = seatOnZeroZ && Math.abs(bb.min[2]) > 1e-5
      ? scaled.translate([0, 0, -bb.min[2]])
      : scaled;
    const mesh = extractMeshData(settled);
    if (settled !== scaled) settled.delete();
    scaled.delete();
    return mesh;
  };

  // Extract meshes for viewport & export
  const bodyMesh = scaleExportSolid(bodyRes.bodySolid, false);
  const bodyExportMesh = scaleExportSolid(bodyRes.bodyExportSolid, true);
  const baseMesh = scaleExportSolid(baseRes.baseSolid, false);
  const baseExportMesh = scaleExportSolid(baseRes.baseExportSolid, true);
  const acrylicMesh = acrylicRes.visualSolid ? extractMeshData(acrylicRes.visualSolid) : null;
  const retainerMesh = scaleExportSolid(acrylicRes.standaloneRetainerSolid, false);
  const retainerExportMesh = scaleExportSolid(acrylicRes.standaloneRetainerExportSolid, true);
  const screwHardwareMesh = jointPlan.fasteners.hardwareSolid
    ? extractMeshData(jointPlan.fasteners.hardwareSolid)
    : null;
  const snapTabsHighlightMesh = jointPlan.tabsHighlightSolid
    ? extractMeshData(jointPlan.tabsHighlightSolid)
    : null;
  const snapHousingsHighlightMesh = jointPlan.housingsHighlightSolid
    ? extractMeshData(jointPlan.housingsHighlightSolid)
    : null;
  const acrylicRetainersHighlightMesh = acrylicRes.retainersHighlightSolid
    ? extractMeshData(acrylicRes.retainersHighlightSolid)
    : null;
  const guideHighlightMesh = guideRes.guideHighlightSolid
    ? extractMeshData(guideRes.guideHighlightSolid)
    : null;
  const releaseHighlightMesh = jointPlan.releaseHighlightSolid
    ? extractMeshData(jointPlan.releaseHighlightSolid)
    : null;
  const sealHighlightMesh = sealRes.sealHighlightSolid
    ? extractMeshData(sealRes.sealHighlightSolid)
    : null;

  // 7. Residual thicknesses & mechanical evaluation report
  const thicknessMeasurements = measureResidualThicknesses(
    params,
    bodyRes.outerRimThicknessMm,
    jointPlan,
    acrylicRes
  );
  const mechanicalReport = isSnapFamily
    ? buildMechanicalReport(params, jointPlan, acrylicRes)
    : null;

  // 8. Clean up WASM memory immediately
  letterCS.delete();
  acrylicRes.acrylicCS.delete();
  acrylicRes.windowCS.delete();
  acrylicRes.supportStepCS.delete();
  acrylicRes.visualSolid?.delete();
  acrylicRes.retainersHighlightSolid?.delete();
  acrylicRes.standaloneRetainerSolid?.delete();
  acrylicRes.standaloneRetainerExportSolid?.delete();
  for (const s of acrylicRes.retainerBodyAddSolids) s.delete();
  for (const s of acrylicRes.retainerBodyCutSolids) s.delete();

  jointPlan.exclusionCS.delete();
  jointPlan.fasteners.hardwareSolid?.delete();
  jointPlan.tabsHighlightSolid?.delete();
  jointPlan.housingsHighlightSolid?.delete();
  jointPlan.releaseHighlightSolid?.delete();
  for (const s of jointPlan.baseTabAddSolids) s.delete();
  for (const s of jointPlan.baseFlangeReliefSolids) s.delete();
  for (const s of jointPlan.baseReleaseNotchCutSolids) s.delete();
  for (const s of jointPlan.bodyPocketCutSolids) s.delete();
  for (const s of jointPlan.bodyReleaseWindowCutSolids) s.delete();

  guideRes.guideHighlightSolid?.delete();
  for (const s of guideRes.bodyChamferCutSolids) s.delete();
  for (const s of guideRes.baseChamferAddOrCutSolids) s.delete();

  sealRes.sealHighlightSolid?.delete();
  for (const s of sealRes.bodySealAddSolids) s.delete();
  for (const s of sealRes.baseSealCutSolids) s.delete();
  for (const s of sealRes.bodyDrainCutSolids) s.delete();

  ledRes.visualSolid?.delete();
  bodyRes.cavityCS.delete();
  bodyRes.bodySolid?.delete();
  bodyRes.bodyExportSolid?.delete();
  baseRes.usefulLedBaseCS.delete();
  baseRes.baseSolid?.delete();
  baseRes.baseExportSolid?.delete();

  const cavityDepthMm = Math.max(
    0,
    params.totalDepthMm -
      params.baseThicknessMm -
      (params.acrylicLipHeightMm +
        (isSnapFamily ? params.acrylicThicknessMm : params.acrylicRebateDepthMm))
  );

  // 9. 3-tier Virtual Assembly Test (in Snap-Fit & Hybrid modes)
  const virtualAssembly = isSnapFamily
    ? runVirtualAssemblyTest(params, jointPlan, acrylicRes, ledRes.placements, thicknessMeasurements)
    : null;

  // 10. Validate
  const validation = validateLetterGeometry({
    letter,
    params,
    bodyMesh,
    baseMesh,
    baseExportMesh,
    outerRimThicknessMm: bodyRes.outerRimThicknessMm,
    acrylicAreaMm2: acrylicRes.acrylicAreaMm2,
    windowAreaMm2: acrylicRes.windowAreaMm2,
    acrylicSupportAreaMm2: acrylicRes.supportAreaMm2,
    screws: jointPlan.fasteners.placements,
    skippedScrewsCount: jointPlan.skippedCount,
    snapTabs: jointPlan.snapTabs,
    requestedSnapTabsCount: jointPlan.requestedSnapTabsCount,
    acrylicRetainers: acrylicRes.retainers,
    requestedRetainersCount: acrylicRes.requestedRetainersCount,
    acrylicOuterSkinThicknessMm: acrylicRes.outerSkinThicknessMm,
    thicknessMeasurements,
    mechanicalReport,
    virtualAssembly,
    leds: ledRes.placements,
    ledUsableAreaMm2: ledRes.usableAreaMm2,
    cableExitValid: cableExit.valid,
    hasOpenContoursInDxf,
  });

  return {
    letterId: letter.id,
    letterName: letter.name,
    assemblySystem: params.assemblySystem,
    acrylicRetentionMode: acrylicRes.mode,
    bbox2D: letter.bbox,
    cavityDepthMm,
    bodyMesh,
    bodyExportMesh,
    baseMesh,
    baseExportMesh,
    acrylicMesh,
    acrylicPolygons: acrylicRes.acrylicPolygons,
    acrylicAreaMm2: acrylicRes.acrylicAreaMm2,
    acrylicSupportAreaMm2: acrylicRes.supportAreaMm2,
    retainerMesh,
    retainerExportMesh,
    retainerPartName: acrylicRes.retainerPartName,
    screws: jointPlan.fasteners.placements,
    screwHardwareMesh,
    snapTabs: jointPlan.snapTabs,
    acrylicRetainers: acrylicRes.retainers,
    releasePoints: jointPlan.releasePoints,
    distributionDiagnostics: jointPlan.distributionDiagnostics,
    thicknessMeasurements,
    mechanicalReport,
    snapTabsHighlightMesh,
    snapHousingsHighlightMesh,
    acrylicRetainersHighlightMesh,
    guideHighlightMesh,
    releaseHighlightMesh,
    sealHighlightMesh,
    virtualAssembly,
    leds: ledRes.placements,
    ledTotalPowerW: ledRes.totalPowerW,
    ledTotalCurrentA: ledRes.totalCurrentA,
    cableExitPoint: cableExit.point,
    validationIssues: validation.issues,
    overallStatus: validation.overallStatus,
    canExportStl: validation.canExportStl,
    generationTimeMs: performance.now() - t0,
  };
}
