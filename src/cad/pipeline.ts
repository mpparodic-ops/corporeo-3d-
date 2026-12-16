import type { CorporeoParams, DetectedLetter, GeneratedLetterResult } from '../types/corporeo';
import { planAcrylicRetentionScrewed, planAcrylicRetentionSnapFit } from './acrylicRetention';
import { findCableExitPoint, generateBase } from './baseGenerator';
import { generateBody } from './bodyGenerator';
import { validateLetterGeometry } from './geometryValidator';
import {
  planJointSystemScrewed,
  planJointSystemSnapFit,
  runVirtualAssemblyTest,
} from './jointSystem';
import { distributeLeds } from './ledDistributor';
import { extractMeshData, getManifold } from './manifoldInstance';
import { buildLetterCrossSection, safeOffset } from './offsetEngine';

/**
 * Executes the complete parametric CAD generation pipeline for one detected letter:
 * 2D CrossSection -> Acrylic Retention Module -> Joint System Module -> Cable Exit -> LEDs -> Body -> Base -> Validation.
 */
export async function generateLetterAssembly(
  letter: DetectedLetter,
  params: CorporeoParams,
  hasOpenContoursInDxf = false
): Promise<GeneratedLetterResult> {
  const t0 = performance.now();
  const wasm = await getManifold();
  const isSnapFit = params.assemblySystem === 'snap-fit';

  const letterCS = buildLetterCrossSection(wasm, letter.allPolygons);

  if (letterCS.isEmpty()) {
    letterCS.delete();
    return {
      letterId: letter.id,
      letterName: letter.name,
      assemblySystem: params.assemblySystem,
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
      screws: [],
      screwHardwareMesh: null,
      snapTabs: [],
      acrylicRetainers: [],
      snapTabsHighlightMesh: null,
      snapHousingsHighlightMesh: null,
      acrylicRetainersHighlightMesh: null,
      virtualAssembly: null,
      leds: [],
      ledTotalPowerW: 0,
      ledTotalCurrentA: 0,
      cableExitPoint: null,
      validationIssues: [
        {
          id: 'letter-empty-cs',
          component: 'dxf',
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

  // 1. Modular Acrylic Retention System
  const acrylicRes = isSnapFit
    ? planAcrylicRetentionSnapFit(wasm, letterCS, params)
    : planAcrylicRetentionScrewed(letterCS, params);

  // 2. Modular Base <-> Body Joint System
  const jointPlan = isSnapFit
    ? planJointSystemSnapFit(wasm, letterCS, acrylicRes, params)
    : planJointSystemScrewed(wasm, letterCS, params);

  // 3. Cable exit inside safe zone
  const activeClearance = isSnapFit ? params.snapClearanceMm : params.interlockClearanceMm;
  const activeFlangeW = isSnapFit ? params.snapTabThicknessMm : params.interlockWidthMm;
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

  // 4. LEDs, Body & Base
  const ledRes = distributeLeds(wasm, letterCS, jointPlan, cableExit.point, params);
  const bodyRes = generateBody(wasm, letterCS, acrylicRes, jointPlan, params);
  const baseRes = generateBase(
    wasm,
    letterCS,
    bodyRes.outerRimThicknessMm,
    jointPlan,
    ledRes.placements,
    cableExit,
    params
  );

  // 5. Extract meshes for viewport & export
  const bodyMesh = bodyRes.bodySolid ? extractMeshData(bodyRes.bodySolid) : null;
  const bodyExportMesh = bodyRes.bodyExportSolid ? extractMeshData(bodyRes.bodyExportSolid) : null;
  const baseMesh = baseRes.baseSolid ? extractMeshData(baseRes.baseSolid) : null;
  const baseExportMesh = baseRes.baseExportSolid ? extractMeshData(baseRes.baseExportSolid) : null;
  const acrylicMesh = acrylicRes.visualSolid ? extractMeshData(acrylicRes.visualSolid) : null;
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

  // 6. Clean up WASM memory immediately
  letterCS.delete();
  acrylicRes.acrylicCS.delete();
  acrylicRes.windowCS.delete();
  acrylicRes.supportStepCS.delete();
  acrylicRes.visualSolid?.delete();
  acrylicRes.retainersHighlightSolid?.delete();
  for (const s of acrylicRes.retainerBodyAddSolids) s.delete();
  for (const s of acrylicRes.retainerBodyCutSolids) s.delete();

  jointPlan.exclusionCS.delete();
  jointPlan.fasteners.hardwareSolid?.delete();
  jointPlan.tabsHighlightSolid?.delete();
  jointPlan.housingsHighlightSolid?.delete();
  for (const s of jointPlan.baseTabAddSolids) s.delete();
  for (const s of jointPlan.baseFlangeReliefSolids) s.delete();
  for (const s of jointPlan.bodyPocketCutSolids) s.delete();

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
        (isSnapFit ? params.acrylicThicknessMm : params.acrylicRebateDepthMm))
  );

  // 7. Virtual assembly test (in Snap-Fit mode)
  const virtualAssembly = isSnapFit
    ? runVirtualAssemblyTest(params, jointPlan, acrylicRes, ledRes.placements)
    : null;

  // 8. Validate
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
    screws: jointPlan.fasteners.placements,
    screwHardwareMesh,
    snapTabs: jointPlan.snapTabs,
    acrylicRetainers: acrylicRes.retainers,
    snapTabsHighlightMesh,
    snapHousingsHighlightMesh,
    acrylicRetainersHighlightMesh,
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
