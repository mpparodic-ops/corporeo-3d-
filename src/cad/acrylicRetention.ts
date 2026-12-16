import type { CrossSection, Manifold, ManifoldToplevel } from 'manifold-3d';
import type { AcrylicRetainerPlacement, CorporeoParams, Vec2 } from '../types/corporeo';
import { safeOffset } from './offsetEngine';
import {
  computeCantileverStrainPercent,
  extractContourCandidates,
  getMaterialAllowableStrain,
  sweepProfileAlongCurve,
} from './snapFitEngine';

export interface AcrylicRetentionResult {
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
  outerSkinThicknessMm: number;
  lowestRetainerZMm: number;
}

/**
 * Generates the front acrylic contour + support step (shared base geometry)
 * for both the screwed/fixed system and the 100% snap-fit system.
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
 * OPCIÓN A — Acrylic retention for the mixed-screws system (front lip + rear insertion seat).
 */
export function planAcrylicRetentionScrewed(
  letterCS: CrossSection,
  params: CorporeoParams
): AcrylicRetentionResult {
  const base = buildBaseAcrylicGeometry(letterCS, params);
  return {
    ...base,
    retainers: [],
    requestedRetainersCount: 0,
    retainerBodyCutSolids: [],
    retainerBodyAddSolids: [],
    retainersHighlightSolid: null,
    outerSkinThicknessMm: params.wallThicknessMm,
    lowestRetainerZMm: params.totalDepthMm - params.acrylicLipHeightMm - params.acrylicRebateDepthMm,
  };
}

/**
 * OPCIÓN B — Acrylic retention 100% snap-fit:
 * The acrylic enters rigid/flat from the rear (-Z -> +Z) and seats against the front lip.
 * Integral elastic cantilever clips printed into the body wall deflect radially outward
 * into relief pockets (`acrylicReleaseDepthMm`) as the acrylic passes, then snap behind it.
 * Release slots remain accessible from the rear after removing the base.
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

  const zRootTop = zAcrFront + 0.35;
  const zHookShoulder = zAcrBack - 0.15;
  const shoulderZ = Math.max(0.25, hookOverlap * 0.7);
  const peakFlatZ = 0.45;
  const entryZ = Math.max(0.5, hookOverlap / Math.tan((32 * Math.PI) / 180));
  const zPeakTop = zHookShoulder - shoulderZ;
  const zPeakBot = zPeakTop - peakFlatZ;
  const zEntryBot = zPeakBot - entryZ;
  const zTip = Math.min(zEntryBot - 1.1, zAcrBack - retainerLen);

  const mat = getMaterialAllowableStrain(params.printMaterial);
  const effectiveCantileverLen = Math.max(2.5, zAcrFront - zPeakBot);
  const deflectionNeeded = hookOverlap + 0.08;
  const strainPercent = computeCantileverStrainPercent(
    deflectionNeeded,
    retainerThick,
    effectiveCantileverLen
  );

  const retainers: AcrylicRetainerPlacement[] = [];
  const retainerBodyCutSolids: Manifold[] = [];
  const retainerBodyAddSolids: Manifold[] = [];
  const highlightParts: Manifold[] = [];

  if (
    cavityCS.isEmpty() ||
    base.acrylicCS.isEmpty() ||
    zTip <= params.baseThicknessMm + 1.0
  ) {
    cavityCS.delete();
    return {
      ...base,
      retainers: [],
      requestedRetainersCount: requestedCount,
      retainerBodyCutSolids: [],
      retainerBodyAddSolids: [],
      retainersHighlightSolid: null,
      outerSkinThicknessMm,
      lowestRetainerZMm: zTip,
    };
  }

  // Extract dense perimeter candidates along cavityCS
  const candidates = extractContourCandidates(cavityCS, retainerW, 2.5);
  // Prefer outer contours first, flattest / widest corner clearance first
  const validCandidates = candidates.filter((c) => {
    if (c.distToNearestCornerMm < 2.2) return false;
    if (c.minCurvatureRadiusMm < retainerW * 0.55) return false;

    // Verify inward clearance so the clip & acrylic step don't collide with opposite wall / counterform
    const probeDist = Math.abs(hookInwardR) + 1.2;
    const probePts: Vec2[] = c.stations.map((st) => [
      st.point[0] - st.normal[0] * probeDist,
      st.point[1] - st.normal[1] * probeDist,
    ]);
    const winding = cavityCS.windingNumber(probePts);
    return winding.every((w) => w === 1);
  });

  // Sort candidates to space evenly across contours, prioritizing non-counterform primary walls
  const spacing = Math.max(retainerW + 3.0, params.acrylicRetainerSpacingMm);

  // Build uniform coverage across all valid contours by grouping per contour
  const selectedCandidates: typeof validCandidates = [];
  const byContour = new Map<number, typeof validCandidates>();
  for (const c of validCandidates) {
    const arr = byContour.get(c.contourIndex) ?? [];
    arr.push(c);
    byContour.set(c.contourIndex, arr);
  }

  // Pass 1: greedy well-spaced selection prioritizing largest outer contours first
  const contourEntries = [...byContour.entries()].sort(
    (a, b) => (b[1][0]?.contourLength ?? 0) - (a[1][0]?.contourLength ?? 0)
  );

  for (const [, list] of contourEntries) {
    list.sort((a, b) => a.centerArc - b.centerArc);
    for (const cand of list) {
      if (selectedCandidates.length >= requestedCount) break;
      const tooClose = selectedCandidates.some(
        (prev) => Math.hypot(prev.center[0] - cand.center[0], prev.center[1] - cand.center[1]) < spacing
      );
      if (!tooClose) {
        selectedCandidates.push(cand);
      }
    }
    if (selectedCandidates.length >= requestedCount) break;
  }

  // Build swept 3D cut pockets and flexible cantilever clips
  const pocketWidth = retainerW + 1.2; // 0.6 mm tangential clearance on each side
  const pocketCandidates = extractContourCandidates(cavityCS, pocketWidth, 2.5);

  for (const cand of selectedCandidates) {
    // Match closest pocket station set
    let pocketSlice = cand.stations;
    let bestD = Infinity;
    for (const pc of pocketCandidates) {
      if (pc.contourIndex !== cand.contourIndex) continue;
      const d = Math.hypot(pc.center[0] - cand.center[0], pc.center[1] - cand.center[1]);
      if (d < bestD) {
        bestD = d;
        pocketSlice = pc.stations;
      }
    }

    const zPocketBot = Math.max(params.baseThicknessMm + 0.5, zTip - 1.2);
    const zPocketTop = zAcrFront - 0.25;

    const pocketProfile: Array<[number, number]> = [
      [-0.35, zPocketBot],
      [clampedPocketOuterR, zPocketBot],
      [clampedPocketOuterR, zPocketTop],
      [-0.35, zPocketTop],
    ];

    const clipProfile: Array<[number, number]> = [
      [retainerThick, zTip],
      [retainerThick, zRootTop],
      [0, zRootTop],
      [0, zHookShoulder],
      [hookInwardR, zPeakTop],
      [hookInwardR, zPeakBot],
      [0, zEntryBot],
      [0, zTip],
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
        lengthMm: retainerLen,
        thicknessMm: retainerThick,
        retentionHeightMm: hookOverlap,
        releaseDepthMm: effectiveReleaseDepth,
        zRootMm: zAcrFront,
        zHookMm: zPeakBot,
        zTipMm: zTip,
        strainPercent,
        maxAllowableStrainPercent: mat.allowable,
        adaptedToCurve: cand.maxDeviationFromChordMm > 0.12,
        valid:
          strainPercent <= mat.fracture &&
          effectiveReleaseDepth >= hookOverlap &&
          outerSkinThicknessMm >= 0.35,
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
    ...base,
    retainers,
    requestedRetainersCount: requestedCount,
    retainerBodyCutSolids,
    retainerBodyAddSolids,
    retainersHighlightSolid,
    outerSkinThicknessMm,
    lowestRetainerZMm: zTip,
  };
}
