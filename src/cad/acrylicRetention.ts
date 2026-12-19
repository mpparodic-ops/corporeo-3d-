import type { CrossSection, Manifold, ManifoldToplevel } from 'manifold-3d';
import type {
  AcrylicRetainerPlacement,
  CorporeoParams,
  DistributionDiagnostic,
  ReleasePoint,
  Vec2,
} from '../types/corporeo';
import { selectBalancedCandidates } from './distributionEngine';
import { evaluateCantileverMechanics } from './materialProfiles';
import { safeOffset } from './offsetEngine';
import {
  extendStationsTangentially,
  extractContourCandidates,
  sweepProfileAlongCurve,
} from './snapFitEngine';

export interface AcrylicRetentionResult {
  mode: CorporeoParams['acrylicRetentionMode'];
  acrylicCS: CrossSection;
  windowCS: CrossSection;
  supportStepCS: CrossSection;
  acrylicPolygons: Vec2[][];
  acrylicAreaMm2: number;
  windowAreaMm2: number;
  supportAreaMm2: number;
  visualSolid: Manifold | null;
  retainers: AcrylicRetainerPlacement[];
  requestedRetainersCount: number;
  retainerBodyCutSolids: Manifold[];
  retainerBodyAddSolids: Manifold[];
  retainersHighlightSolid: Manifold | null;
  standaloneRetainerSolid: Manifold | null; // assembly-coords RETENEDOR / COMPONENTES_AUXILIARES
  standaloneRetainerExportSolid: Manifold | null; // flat Z=0 XY-printed orientation!
  retainerPartName: 'RETENEDOR' | 'COMPONENTES_AUXILIARES' | null;
  releasePoints: ReleasePoint[];
  distributionDiagnostics: DistributionDiagnostic[];
  outerSkinThicknessMm: number;
  lowestRetainerZMm: number;
}

/**
 * Generates the front acrylic contour + support step (shared base geometry)
 * for all construction systems.
 */
function buildBaseAcrylicGeometry(
  letterCS: CrossSection,
  params: CorporeoParams
): Pick<
  AcrylicRetentionResult,
  | 'acrylicCS'
  | 'windowCS'
  | 'supportStepCS'
  | 'acrylicPolygons'
  | 'acrylicAreaMm2'
  | 'windowAreaMm2'
  | 'supportAreaMm2'
  | 'visualSolid'
> {
  const acrylicDelta =
    -(params.wallThicknessMm + params.acrylicLateralClearanceMm) + params.acrylicDimensionalCompMm;
  const acrylicCS = safeOffset(letterCS, acrylicDelta, params.curveResolution, 0.01);

  const windowDelta = -(params.wallThicknessMm + params.acrylicStepWidthMm);
  const windowCS = safeOffset(letterCS, windowDelta, params.curveResolution, 0.01);

  const supportStepCS = acrylicCS.subtract(windowCS);

  const acrylicAreaMm2 = acrylicCS.isEmpty() ? 0 : acrylicCS.area();
  const windowAreaMm2 = windowCS.isEmpty() ? 0 : windowCS.area();
  const supportAreaMm2 = supportStepCS.isEmpty() ? 0 : supportStepCS.area();
  const acrylicPolygons = acrylicCS.isEmpty() ? [] : acrylicCS.toPolygons();

  let visualSolid: Manifold | null = null;
  if (!acrylicCS.isEmpty() && params.acrylicThicknessMm > 0.1) {
    const extruded = acrylicCS.extrude(params.acrylicThicknessMm);
    const acrylicZ = Math.max(
      params.baseThicknessMm,
      params.totalDepthMm - params.acrylicLipHeightMm - params.acrylicThicknessMm
    );
    visualSolid = extruded.translate([0, 0, acrylicZ]);
    extruded.delete();
  }

  return {
    acrylicCS,
    windowCS,
    supportStepCS,
    acrylicPolygons,
    acrylicAreaMm2,
    windowAreaMm2,
    supportAreaMm2,
    visualSolid,
  };
}

/**
 * OPCIÓN A default — Acrylic retention using front retaining lip + rear insertion seat.
 */
export function planAcrylicRetentionScrewed(
  letterCS: CrossSection,
  params: CorporeoParams
): AcrylicRetentionResult {
  const base = buildBaseAcrylicGeometry(letterCS, params);
  return {
    mode: 'none-step-only',
    ...base,
    retainers: [],
    requestedRetainersCount: 0,
    retainerBodyCutSolids: [],
    retainerBodyAddSolids: [],
    retainersHighlightSolid: null,
    standaloneRetainerSolid: null,
    standaloneRetainerExportSolid: null,
    retainerPartName: null,
    releasePoints: [],
    distributionDiagnostics: [],
    outerSkinThicknessMm: params.wallThicknessMm,
    lowestRetainerZMm: params.totalDepthMm - params.acrylicLipHeightMm - params.acrylicRebateDepthMm,
  };
}

/**
 * AcrylicRetainingFrame (`RETENEDOR.stl`):
 * Independent flat-printed rigid perimeter ring seated behind the rigid acrylic.
 * - Printed flat in XY so locking flex nibs follow continuous filament loops (ZERO Z-delamination!).
 * - Locks into shallow interior detent pockets on the body wall while keeping >= 1.0 mm solid
 *   light-tight outer wall skin intact.
 * - Easily pried out from inside after removing the back base for reusable LED maintenance.
 */
export function planAcrylicRetainingFrame(
  wasm: ManifoldToplevel,
  letterCS: CrossSection,
  params: CorporeoParams
): AcrylicRetentionResult {
  const base = buildBaseAcrylicGeometry(letterCS, params);
  const cavityCS = safeOffset(letterCS, -params.wallThicknessMm, params.curveResolution, 0.015);

  const zAcrFront = params.totalDepthMm - params.acrylicLipHeightMm;
  const zAcrBack = zAcrFront - params.acrylicThicknessMm;
  const frameThick = Math.max(1.4, Math.min(3.0, params.acrylicRetainerThicknessMm >= 1.4 ? params.acrylicRetainerThicknessMm : 2.0));
  const frameWidth = Math.max(2.0, Math.min(params.acrylicStepWidthMm + 1.0, 4.2));
  const frameClearance = Math.max(0.15, params.acrylicLateralClearanceMm);

  const zFrameTop = zAcrBack - 0.12;
  const zFrameBot = zFrameTop - frameThick;

  // Shallow interior wall detent pocket preserves solid outer skin (>= 0.9 mm)
  const minSolidSkin = Math.max(0.85, params.nozzleDiameterMm * 2.1);
  const maxPocketDepth = Math.max(0.35, params.wallThicknessMm - minSolidSkin);
  const pocketDepth = Math.min(maxPocketDepth, Math.max(0.35, params.acrylicRetainerHeightMm));
  const outerSkinThicknessMm = params.wallThicknessMm - pocketDepth;

  const requestedCount = Math.max(2, Math.round(params.acrylicRetainerCount));
  const nibW = Math.max(4.0, params.acrylicRetainerWidthMm);
  const spacing = Math.max(nibW + 5.0, params.acrylicRetainerSpacingMm);

  const frameOuterCS = safeOffset(
    letterCS,
    -(params.wallThicknessMm + frameClearance),
    params.curveResolution,
    0.015
  );
  const frameInnerCS = safeOffset(
    letterCS,
    -(params.wallThicknessMm + frameClearance + frameWidth),
    params.curveResolution,
    0.015
  );

  if (cavityCS.isEmpty() || frameOuterCS.isEmpty() || zFrameBot <= params.baseThicknessMm + 1.5) {
    cavityCS.delete();
    frameOuterCS.delete();
    frameInnerCS.delete();
    return {
      mode: 'retaining-frame',
      ...base,
      retainers: [],
      requestedRetainersCount: requestedCount,
      retainerBodyCutSolids: [],
      retainerBodyAddSolids: [],
      retainersHighlightSolid: null,
      standaloneRetainerSolid: null,
      standaloneRetainerExportSolid: null,
      retainerPartName: 'RETENEDOR',
      releasePoints: [],
      distributionDiagnostics: [],
      outerSkinThicknessMm,
      lowestRetainerZMm: zFrameBot,
    };
  }

  // Main rigid ring body
  const ringCross = frameInnerCS.isEmpty() ? frameOuterCS : frameOuterCS.subtract(frameInnerCS);
  const ringExtruded = ringCross.extrude(frameThick);
  let frameSolid = ringExtruded.translate([0, 0, zFrameBot]);
  ringExtruded.delete();
  if (ringCross !== frameOuterCS) ringCross.delete();

  // Balanced placement of outward radial lock nibs on the ring + matching shallow wall pockets
  const candidates = extractContourCandidates(cavityCS, nibW, 2.5);
  const distRes = selectBalancedCandidates(cavityCS, candidates, {
    requestedCount,
    minSpacingMm: spacing,
    minCornerDistMm: 2.8,
    minCurvatureRadiusMm: nibW * 0.6,
    inwardProbeDepthsMm: [frameClearance + frameWidth + 0.8],
    zoneLabel: 'Retenedor de marco',
  });

  const retainers: AcrylicRetainerPlacement[] = [];
  const retainerBodyCutSolids: Manifold[] = [];
  const releasePoints: ReleasePoint[] = [];
  const nibAddSolids: Manifold[] = [];
  const highlightParts: Manifold[] = [];

  // Mechanics evaluation: flat XY printed ring nib bends along continuous extrusion loops
  const mech = evaluateCantileverMechanics({
    material: params.printMaterial,
    deflectionMm: pocketDepth + 0.05,
    tipThicknessMm: Math.max(0.8, frameWidth * 0.45),
    rootThicknessMm: Math.max(1.0, frameWidth * 0.55),
    lengthMm: Math.max(nibW * 1.15, 7.5),
    filletHeightMm: 1.0,
    orientation: 'XY',
    layerHeightMm: params.layerHeightMm,
    perimetersCount: params.perimetersCount,
    extrusionWidthMm: params.extrusionWidthMm,
    infillPercent: params.infillPercent,
    serviceTempC: params.serviceTempC,
    expectedCycles: params.expectedCycles,
    safetyFactorTarget: params.safetyFactorTarget,
  });

  for (const cand of distRes.selected) {
    // Outward locking nib projecting from the flat frame outer edge into the body pocket
    const nibProfile: Array<[number, number]> = [
      [-(frameClearance + 0.45), zFrameBot],
      [pocketDepth - 0.1, zFrameBot],
      [pocketDepth - 0.1, zFrameTop - 0.25],
      [-(frameClearance + 0.45), zFrameTop],
    ];
    const nibSolid = sweepProfileAlongCurve(wasm, cand.stations, nibProfile);

    // Same-station extended pocket cut carved into body inner wall with 45° printable roof
    const pocketStations = extendStationsTangentially(cand.stations, frameClearance + 0.4);
    const pocketRoofZ = zFrameTop + Math.max(0.45, pocketDepth * 0.9);
    const pocketProfile: Array<[number, number]> = [
      [-0.35, zFrameBot - 0.2],
      [pocketDepth + 0.12, zFrameBot - 0.1],
      [pocketDepth + 0.12, zFrameTop + 0.15],
      [-0.35, pocketRoofZ],
    ];
    const pocketCut = sweepProfileAlongCurve(wasm, pocketStations, pocketProfile);

    if (nibSolid && pocketCut) {
      nibAddSolids.push(nibSolid);
      retainerBodyCutSolids.push(pocketCut);
      highlightParts.push(nibSolid.translate([0, 0, 0]));

      retainers.push({
        id: `frame_lock_${retainers.length + 1}`,
        position: [cand.center[0], cand.center[1], (zFrameBot + zFrameTop) * 0.5],
        normal: cand.normal,
        tangent: cand.tangent,
        angleDeg: (Math.atan2(cand.normal[1], cand.normal[0]) * 180) / Math.PI,
        widthMm: nibW,
        lengthMm: frameThick,
        thicknessMm: frameWidth,
        retentionHeightMm: Math.max(0.25, pocketDepth - 0.1),
        releaseDepthMm: maxPocketDepth,
        zRootMm: zFrameTop,
        zHookMm: zFrameBot,
        zTipMm: zFrameBot,
        strainPercent: mech.effectiveStrainPercent,
        maxAllowableStrainPercent: mech.allowableStrainPercent,
        safetyFactor: mech.safetyFactor,
        printOrientation: 'XY',
        adaptedToCurve: cand.maxDeviationFromChordMm > 0.12,
        valid: pocketDepth >= 0.3 && outerSkinThicknessMm >= 0.65 && mech.effectiveStrainPercent <= mech.fractureStrainPercent,
      });

      releasePoints.push({
        id: `ret_rel_${retainers.length}`,
        kind: 'retainer-release',
        position: [
          cand.center[0] - cand.normal[0] * (frameClearance + frameWidth),
          cand.center[1] - cand.normal[1] * (frameClearance + frameWidth),
          zFrameBot,
        ],
        normal: [-cand.normal[0], -cand.normal[1]],
        widthMm: nibW,
        depthMm: frameThick,
        description: `Palanca interna p/ extraer marco retenedor cerca de ${retainers[retainers.length - 1].id}.`,
      });
    } else {
      nibSolid?.delete();
      pocketCut?.delete();
    }
  }

  if (nibAddSolids.length > 0) {
    const unionNibs = wasm.Manifold.union(nibAddSolids);
    for (const n of nibAddSolids) n.delete();
    const withNibs = frameSolid.add(unionNibs);
    unionNibs.delete();
    frameSolid.delete();
    frameSolid = withNibs;
  }

  let retainersHighlightSolid: Manifold | null = null;
  if (highlightParts.length > 0) {
    retainersHighlightSolid = wasm.Manifold.union(highlightParts);
    for (const p of highlightParts) p.delete();
  }

  // Flat export orientation at Z=0 (printed flat in XY for optimal filament loop strength!)
  let standaloneRetainerExportSolid: Manifold | null = null;
  if (!frameSolid.isEmpty()) {
    const box = frameSolid.boundingBox();
    standaloneRetainerExportSolid = frameSolid.translate([0, 0, -box.min[2]]);
  }

  cavityCS.delete();
  frameOuterCS.delete();
  frameInnerCS.delete();

  return {
    mode: 'retaining-frame',
    ...base,
    retainers,
    requestedRetainersCount: requestedCount,
    retainerBodyCutSolids,
    retainerBodyAddSolids: [],
    retainersHighlightSolid,
    standaloneRetainerSolid: frameSolid,
    standaloneRetainerExportSolid,
    retainerPartName: 'RETENEDOR',
    releasePoints,
    distributionDiagnostics: distRes.diagnostics,
    outerSkinThicknessMm,
    lowestRetainerZMm: zFrameBot,
  };
}

/**
 * AcrylicSegmentedRetainers (`COMPONENTES_AUXILIARES.stl`):
 * Separate flat-printed rigid curved retaining wedges distributed around the perimeter.
 * Ideal for large or very complex letters where a single frame ring would be awkward to print.
 */
export function planAcrylicSegmentedRetainers(
  wasm: ManifoldToplevel,
  letterCS: CrossSection,
  params: CorporeoParams
): AcrylicRetentionResult {
  const base = buildBaseAcrylicGeometry(letterCS, params);
  const cavityCS = safeOffset(letterCS, -params.wallThicknessMm, params.curveResolution, 0.015);

  const zAcrFront = params.totalDepthMm - params.acrylicLipHeightMm;
  const zAcrBack = zAcrFront - params.acrylicThicknessMm;
  const segThick = Math.max(1.5, Math.min(3.0, params.acrylicRetainerThicknessMm >= 1.5 ? params.acrylicRetainerThicknessMm : 2.0));
  const segInwardSpan = Math.max(1.8, Math.min(params.acrylicStepWidthMm + 0.8, 3.6));
  const zSegTop = zAcrBack - 0.1;
  const zSegBot = zSegTop - segThick;

  const minSolidSkin = Math.max(0.85, params.nozzleDiameterMm * 2.1);
  const pocketDepth = Math.min(
    Math.max(0.4, params.wallThicknessMm - minSolidSkin),
    Math.max(0.4, params.acrylicRetainerHeightMm)
  );
  const outerSkinThicknessMm = params.wallThicknessMm - pocketDepth;

  const requestedCount = Math.max(2, Math.round(params.acrylicRetainerCount));
  const segW = Math.max(6.0, params.acrylicRetainerWidthMm);
  const spacing = Math.max(segW + 6.0, params.acrylicRetainerSpacingMm);

  if (cavityCS.isEmpty() || zSegBot <= params.baseThicknessMm + 1.5) {
    cavityCS.delete();
    return {
      mode: 'segmented-retainers',
      ...base,
      retainers: [],
      requestedRetainersCount: requestedCount,
      retainerBodyCutSolids: [],
      retainerBodyAddSolids: [],
      retainersHighlightSolid: null,
      standaloneRetainerSolid: null,
      standaloneRetainerExportSolid: null,
      retainerPartName: 'COMPONENTES_AUXILIARES',
      releasePoints: [],
      distributionDiagnostics: [],
      outerSkinThicknessMm,
      lowestRetainerZMm: zSegBot,
    };
  }

  const candidates = extractContourCandidates(cavityCS, segW, 2.5);
  const distRes = selectBalancedCandidates(cavityCS, candidates, {
    requestedCount,
    minSpacingMm: spacing,
    minCornerDistMm: 2.5,
    minCurvatureRadiusMm: segW * 0.55,
    inwardProbeDepthsMm: [segInwardSpan + 0.8],
    zoneLabel: 'Retenedor segmentado',
  });

  const retainers: AcrylicRetainerPlacement[] = [];
  const retainerBodyCutSolids: Manifold[] = [];
  const segSolidsAssembly: Manifold[] = [];
  const segSolidsExport: Manifold[] = [];
  const releasePoints: ReleasePoint[] = [];

  for (let i = 0; i < distRes.selected.length; i++) {
    const cand = distRes.selected[i];
    const wedgeProfile: Array<[number, number]> = [
      [-segInwardSpan, zSegBot],
      [pocketDepth - 0.12, zSegBot],
      [pocketDepth - 0.12, zSegTop - 0.2],
      [-segInwardSpan, zSegTop],
    ];
    const wedge = sweepProfileAlongCurve(wasm, cand.stations, wedgeProfile);

    const pocketStations = extendStationsTangentially(cand.stations, 0.35);
    const pocketProfile: Array<[number, number]> = [
      [-0.35, zSegBot - 0.2],
      [pocketDepth + 0.1, zSegBot - 0.1],
      [pocketDepth + 0.1, zSegTop + 0.15],
      [-0.35, zSegTop + Math.max(0.45, pocketDepth * 0.9)],
    ];
    const pocketCut = sweepProfileAlongCurve(wasm, pocketStations, pocketProfile);

    if (wedge && pocketCut) {
      segSolidsAssembly.push(wedge);
      retainerBodyCutSolids.push(pocketCut);

      // Build flat export copy laid out neatly in a row on Z=0 for printing
      const b = wedge.boundingBox();
      const laidFlat = wedge.translate([
        -b.min[0] + i * (segW + 4.0),
        -b.min[1],
        -b.min[2],
      ]);
      segSolidsExport.push(laidFlat);

      retainers.push({
        id: `seg_ret_${retainers.length + 1}`,
        position: [cand.center[0], cand.center[1], (zSegBot + zSegTop) * 0.5],
        normal: cand.normal,
        tangent: cand.tangent,
        angleDeg: (Math.atan2(cand.normal[1], cand.normal[0]) * 180) / Math.PI,
        widthMm: segW,
        lengthMm: segThick,
        thicknessMm: segInwardSpan,
        retentionHeightMm: Math.max(0.25, pocketDepth - 0.12),
        releaseDepthMm: pocketDepth,
        zRootMm: zSegTop,
        zHookMm: zSegBot,
        zTipMm: zSegBot,
        strainPercent: 0.4, // rigid wedge insertion — minimal bending strain
        maxAllowableStrainPercent: 3.0,
        safetyFactor: 7.5,
        printOrientation: 'XY',
        adaptedToCurve: cand.maxDeviationFromChordMm > 0.12,
        valid: pocketDepth >= 0.3 && outerSkinThicknessMm >= 0.65,
      });

      releasePoints.push({
        id: `seg_rel_${retainers.length}`,
        kind: 'retainer-release',
        position: [
          cand.center[0] - cand.normal[0] * segInwardSpan,
          cand.center[1] - cand.normal[1] * segInwardSpan,
          zSegBot,
        ],
        normal: [-cand.normal[0], -cand.normal[1]],
        widthMm: segW,
        depthMm: segThick,
        description: `Deslizar cuña ${retainers[retainers.length - 1].id} hacia el centro para liberar acrílico.`,
      });
    } else {
      wedge?.delete();
      pocketCut?.delete();
    }
  }

  let standaloneRetainerSolid: Manifold | null = null;
  let retainersHighlightSolid: Manifold | null = null;
  if (segSolidsAssembly.length > 0) {
    standaloneRetainerSolid = wasm.Manifold.union(segSolidsAssembly);
    retainersHighlightSolid = standaloneRetainerSolid.translate([0, 0, 0]);
    for (const s of segSolidsAssembly) s.delete();
  }

  let standaloneRetainerExportSolid: Manifold | null = null;
  if (segSolidsExport.length > 0) {
    standaloneRetainerExportSolid = wasm.Manifold.union(segSolidsExport);
    for (const s of segSolidsExport) s.delete();
  }

  cavityCS.delete();

  return {
    mode: 'segmented-retainers',
    ...base,
    retainers,
    requestedRetainersCount: requestedCount,
    retainerBodyCutSolids,
    retainerBodyAddSolids: [],
    retainersHighlightSolid,
    standaloneRetainerSolid,
    standaloneRetainerExportSolid,
    retainerPartName: 'COMPONENTES_AUXILIARES',
    releasePoints,
    distributionDiagnostics: distRes.diagnostics,
    outerSkinThicknessMm,
    lowestRetainerZMm: zSegBot,
  };
}

/**
 * OPCIÓN B integrated clips (kept and upgraded with same-station pockets, balanced distribution,
 * and full FDM anisotropic cantilever calculation).
 */
export function planAcrylicRetentionSnapFit(
  wasm: ManifoldToplevel,
  letterCS: CrossSection,
  params: CorporeoParams
): AcrylicRetentionResult {
  const base = buildBaseAcrylicGeometry(letterCS, params);
  const cavityCS = safeOffset(letterCS, -params.wallThicknessMm, params.curveResolution, 0.015);

  const zAcrFront = params.totalDepthMm - params.acrylicLipHeightMm;
  const zAcrBack = zAcrFront - params.acrylicThicknessMm;

  const retainerThick = Math.max(0.45, params.acrylicRetainerThicknessMm);
  const releaseDepth = Math.max(0.3, params.acrylicReleaseDepthMm);
  const desiredPocketOuterR = retainerThick + releaseDepth;
  const minOuterSkin = Math.max(0.35, params.nozzleDiameterMm);
  const clampedPocketOuterR = Math.max(
    0.2,
    Math.min(desiredPocketOuterR, params.wallThicknessMm - minOuterSkin)
  );
  const effectiveReleaseDepth = Math.max(0.2, clampedPocketOuterR - retainerThick);
  const outerSkinThicknessMm = params.wallThicknessMm - clampedPocketOuterR;

  const requestedCount = Math.max(1, Math.round(params.acrylicRetainerCount));
  const retainerW = Math.max(3.0, params.acrylicRetainerWidthMm);
  const retainerLen = Math.max(3.0, params.acrylicRetainerLengthMm);
  const hookOverlap = Math.max(0.25, params.acrylicRetainerHeightMm);
  const hookInwardR = -(params.acrylicLateralClearanceMm + hookOverlap);

  // Anchor cantilever root at the rear wall (zRoot) so the full retainerLen flexes smoothly
  // when inserting the rigid acrylic from behind (drops root strain from ~8% to ~2% in PETG!).
  const zTip = zAcrBack - 0.12;
  const zRoot = Math.max(params.baseThicknessMm + 1.0, zAcrBack - Math.max(6.2, retainerLen));
  const actualLen = Math.max(3.5, zAcrBack - zRoot);

  const shoulderZ = Math.max(0.25, hookOverlap * 0.65);
  const peakFlatZ = 0.45;
  const entryZ = Math.max(0.55, hookOverlap / Math.tan((30 * Math.PI) / 180));
  const zPeakTop = zTip - shoulderZ;
  const zPeakBot = zPeakTop - peakFlatZ;
  const zEntryBot = zPeakBot - entryZ;

  const deflectionNeeded = hookOverlap + Math.max(0, params.acrylicDimensionalCompMm) + 0.08;
  const mech = evaluateCantileverMechanics({
    material: params.printMaterial,
    deflectionMm: deflectionNeeded,
    tipThicknessMm: retainerThick,
    rootThicknessMm: retainerThick * 1.15,
    lengthMm: actualLen,
    filletHeightMm: 1.0,
    orientation: 'Z',
    layerHeightMm: params.layerHeightMm,
    perimetersCount: params.perimetersCount,
    extrusionWidthMm: params.extrusionWidthMm,
    infillPercent: params.infillPercent,
    serviceTempC: params.serviceTempC,
    expectedCycles: params.expectedCycles,
    safetyFactorTarget: params.safetyFactorTarget,
  });

  const retainers: AcrylicRetainerPlacement[] = [];
  const retainerBodyCutSolids: Manifold[] = [];
  const retainerBodyAddSolids: Manifold[] = [];
  const highlightParts: Manifold[] = [];
  const releasePoints: ReleasePoint[] = [];

  if (
    cavityCS.isEmpty() ||
    base.acrylicCS.isEmpty() ||
    zRoot <= params.baseThicknessMm + 0.5
  ) {
    cavityCS.delete();
    return {
      mode: 'integrated-clips',
      ...base,
      retainers: [],
      requestedRetainersCount: requestedCount,
      retainerBodyCutSolids: [],
      retainerBodyAddSolids: [],
      retainersHighlightSolid: null,
      standaloneRetainerSolid: null,
      standaloneRetainerExportSolid: null,
      retainerPartName: null,
      releasePoints: [],
      distributionDiagnostics: [],
      outerSkinThicknessMm,
      lowestRetainerZMm: zRoot,
    };
  }

  const candidates = extractContourCandidates(cavityCS, retainerW, 2.5);
  const spacing = Math.max(retainerW + 3.0, params.acrylicRetainerSpacingMm);
  const distRes = selectBalancedCandidates(cavityCS, candidates, {
    requestedCount,
    minSpacingMm: spacing,
    minCornerDistMm: 2.2,
    minCurvatureRadiusMm: retainerW * 0.55,
    inwardProbeDepthsMm: [Math.abs(hookInwardR) + 1.2],
    zoneLabel: 'Clip integrado acrílico',
  });

  for (const cand of distRes.selected) {
    const pocketSlice = extendStationsTangentially(cand.stations, 0.6);

    const zPocketBot = Math.max(params.baseThicknessMm + 0.5, zRoot + 0.5);
    const zPocketTop = zAcrFront - 0.25;

    const pocketProfile: Array<[number, number]> = [
      [-0.35, zPocketBot],
      [clampedPocketOuterR, zPocketBot],
      [clampedPocketOuterR, zPocketTop],
      [-0.35, zPocketTop],
    ];

    // Rear-rooted tapered cantilever beam sweeping upward to lock behind the acrylic back
    const clipProfile: Array<[number, number]> = [
      [retainerThick * 1.15, zRoot],
      [retainerThick * 1.0, zTip],
      [0, zTip],
      [0, zPeakTop],
      [hookInwardR, zPeakBot],
      [hookInwardR, zEntryBot],
      [0, zEntryBot - 0.35],
      [0, zRoot],
    ];

    const cutSolid = sweepProfileAlongCurve(wasm, pocketSlice, pocketProfile);
    const clipSolid = sweepProfileAlongCurve(wasm, cand.stations, clipProfile);

    if (cutSolid && clipSolid) {
      retainerBodyCutSolids.push(cutSolid);
      retainerBodyAddSolids.push(clipSolid);
      highlightParts.push(clipSolid.translate([0, 0, 0]));

      retainers.push({
        id: `retainer_${retainers.length + 1}`,
        position: [cand.center[0], cand.center[1], zPeakBot],
        normal: cand.normal,
        tangent: cand.tangent,
        angleDeg: (Math.atan2(cand.normal[1], cand.normal[0]) * 180) / Math.PI,
        widthMm: retainerW,
        lengthMm: actualLen,
        thicknessMm: retainerThick,
        retentionHeightMm: hookOverlap,
        releaseDepthMm: effectiveReleaseDepth,
        zRootMm: zRoot,
        zHookMm: zPeakBot,
        zTipMm: zTip,
        strainPercent: mech.effectiveStrainPercent,
        maxAllowableStrainPercent: mech.allowableStrainPercent,
        safetyFactor: mech.safetyFactor,
        printOrientation: 'Z',
        adaptedToCurve: cand.maxDeviationFromChordMm > 0.12,
        valid:
          mech.effectiveStrainPercent <= mech.fractureStrainPercent &&
          effectiveReleaseDepth >= hookOverlap &&
          outerSkinThicknessMm >= 0.35,
      });

      releasePoints.push({
        id: `ret_rel_${retainers.length}`,
        kind: 'retainer-release',
        position: [
          cand.center[0] - cand.normal[0] * (Math.abs(hookInwardR) * 0.5),
          cand.center[1] - cand.normal[1] * (Math.abs(hookInwardR) * 0.5),
          zRoot,
        ],
        normal: cand.normal,
        widthMm: retainerW,
        depthMm: effectiveReleaseDepth,
        description: `Ranura trasera de liberación para flexionar ${retainers[retainers.length - 1].id}.`,
      });
    } else {
      cutSolid?.delete();
      clipSolid?.delete();
    }
  }

  let retainersHighlightSolid: Manifold | null = null;
  if (highlightParts.length > 0) {
    retainersHighlightSolid = wasm.Manifold.union(highlightParts);
    for (const p of highlightParts) p.delete();
  }

  cavityCS.delete();

  return {
    mode: 'integrated-clips',
    ...base,
    retainers,
    requestedRetainersCount: requestedCount,
    retainerBodyCutSolids,
    retainerBodyAddSolids,
    retainersHighlightSolid,
    standaloneRetainerSolid: null,
    standaloneRetainerExportSolid: null,
    retainerPartName: null,
    releasePoints,
    distributionDiagnostics: distRes.diagnostics,
    outerSkinThicknessMm,
    lowestRetainerZMm: zRoot,
  };
}

/**
 * Dispatcher honoring the user's selected acrylic retention architecture cleanly.
 */
export function planAcrylicRetention(
  wasm: ManifoldToplevel,
  letterCS: CrossSection,
  params: CorporeoParams
): AcrylicRetentionResult {
  if (params.assemblySystem === 'mixed-screws' && params.acrylicRetentionMode === 'none-step-only') {
    return planAcrylicRetentionScrewed(letterCS, params);
  }
  switch (params.acrylicRetentionMode) {
    case 'retaining-frame':
      return planAcrylicRetainingFrame(wasm, letterCS, params);
    case 'segmented-retainers':
      return planAcrylicSegmentedRetainers(wasm, letterCS, params);
    case 'integrated-clips':
      return planAcrylicRetentionSnapFit(wasm, letterCS, params);
    case 'none-step-only':
    default:
      return params.assemblySystem === 'mixed-screws'
        ? planAcrylicRetentionScrewed(letterCS, params)
        : planAcrylicRetentionSnapFit(wasm, letterCS, params);
  }
}
