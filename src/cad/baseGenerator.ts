import type { CrossSection, Manifold, ManifoldToplevel } from 'manifold-3d';
import type { CorporeoParams, LedPlacement, Vec2 } from '../types/corporeo';
import type { JointSystemPlan } from './jointSystem';
import { createCylinderBetween } from './manifoldInstance';
import { safeOffset } from './offsetEngine';
import type { SealAndDrainageResult } from './sealAndDrainage';

export interface BaseGenerationResult {
  baseSolid: Manifold | null;
  baseExportSolid: Manifold | null;
  cableExitPoint: Vec2 | null;
  cableExitValid: boolean;
  usefulLedBaseCS: CrossSection;
}

/**
 * Selects a valid cable exit hole position on the back base matching the requested zone.
 */
export function findCableExitPoint(
  wasm: ManifoldToplevel,
  safeZoneCS: CrossSection,
  params: CorporeoParams
): { point: Vec2 | null; valid: boolean } {
  if (params.cableExitZone === 'none' || params.cableHoleDiameterMm <= 0.1) {
    return { point: null, valid: true };
  }
  if (safeZoneCS.isEmpty()) {
    return { point: null, valid: false };
  }

  const bounds = safeZoneCS.bounds();
  const minX = bounds.min[0];
  const minY = bounds.min[1];
  const maxX = bounds.max[0];
  const maxY = bounds.max[1];
  const cx = (minX + maxX) * 0.5;
  const cy = (minY + maxY) * 0.5;

  const r = params.cableHoleDiameterMm * 0.5 + 1.2;
  const eroded = safeOffset(safeZoneCS, -r, 16, 0.02);
  if (eroded.isEmpty()) {
    eroded.delete();
    return { point: null, valid: false };
  }

  const polys = eroded.toPolygons();
  const candidates: Vec2[] = [];
  const stepX = Math.max(2, (maxX - minX) / 14);
  const stepY = Math.max(2, (maxY - minY) / 14);

  const probePts: Vec2[] = [];
  for (let x = minX; x <= maxX; x += stepX) {
    for (let y = minY; y <= maxY; y += stepY) {
      probePts.push([x, y]);
    }
  }
  for (const poly of polys) {
    for (let i = 0; i < poly.length; i += Math.max(1, Math.floor(poly.length / 8))) {
      probePts.push(poly[i]);
    }
  }

  const winding = eroded.windingNumber(probePts);
  for (let i = 0; i < probePts.length; i++) {
    if (winding[i] === 1) {
      candidates.push(probePts[i]);
    }
  }

  eroded.delete();

  if (candidates.length === 0) {
    return { point: null, valid: false };
  }

  let best = candidates[0];
  let bestScore = Infinity;

  for (const [x, y] of candidates) {
    let score = 0;
    switch (params.cableExitZone) {
      case 'bottom':
        score = y + Math.abs(x - cx) * 0.15;
        break;
      case 'top':
        score = -y + Math.abs(x - cx) * 0.15;
        break;
      case 'left':
        score = x + Math.abs(y - cy) * 0.15;
        break;
      case 'right':
        score = -x + Math.abs(y - cy) * 0.15;
        break;
      case 'center':
      default:
        score = Math.hypot(x - cx, y - cy);
        break;
    }
    if (score < bestScore) {
      bestScore = score;
      best = [x, y];
    }
  }

  const testHole = wasm.CrossSection.circle(params.cableHoleDiameterMm * 0.5 + 0.5, 16).translate(best);
  const diff = testHole.subtract(safeZoneCS);
  const overflow = diff.isEmpty() ? 0 : diff.area();
  diff.delete();
  testHole.delete();

  return { point: best, valid: overflow < 0.05 };
}

/**
 * Generates the removable back base:
 * - Plate recessed into the body's stepped perimeter reception rim (controlled lateral guide clearance)
 * - OPCIÓN A (mixed-screws): continuous perimeter flange + screw bosses/bores
 * - OPCIÓN B (snap-fit): guided alignment flange relieved around tabs + tapered cantilever snap-fit tabs + rear pry notches
 * - OPCIÓN C (hybrid): guided alignment flange + tapered snap-fit tabs + radial safety screw bosses + rear pry notches
 * - Optional gasket channel (SealAndDrainageSystem)
 * - Cable exit opening & optional LED mounting holes
 */
export function generateBase(
  wasm: ManifoldToplevel,
  letterCS: CrossSection,
  outerRimThicknessMm: number,
  jointPlan: JointSystemPlan,
  sealRes: SealAndDrainageResult,
  leds: LedPlacement[],
  cableExit: { point: Vec2 | null; valid: boolean },
  params: CorporeoParams
): BaseGenerationResult {
  const isSnapFamily = jointPlan.mode === 'snap-fit' || jointPlan.mode === 'hybrid';
  const activeClearance = isSnapFamily ? params.snapClearanceMm : params.interlockClearanceMm;
  const plateClearance = params.guideEnabled
    ? Math.max(activeClearance, params.guideLateralClearanceMm)
    : activeClearance;
  const activeFlangeWidth = isSnapFamily ? params.snapTabThicknessMm : params.interlockWidthMm;

  const flangeStartZ = params.baseThicknessMm;
  const maxFlangeTopZ = Math.max(
    flangeStartZ + 0.5,
    params.totalDepthMm - params.acrylicLipHeightMm - params.acrylicRebateDepthMm - 0.5
  );
  const actualInterlockHeight = isSnapFamily
    ? Math.max(
        0.8,
        Math.min(
          params.guideEnabled ? params.guideDepthMm : 2.2,
          params.snapTabLengthMm * 0.42,
          maxFlangeTopZ - flangeStartZ
        )
      )
    : Math.max(0.5, Math.min(params.interlockHeightMm, maxFlangeTopZ - flangeStartZ));

  const plateCS = safeOffset(
    letterCS,
    -(outerRimThicknessMm + plateClearance),
    params.curveResolution,
    0.015
  );

  const flangeOuterCS = safeOffset(
    letterCS,
    -(params.wallThicknessMm + activeClearance),
    params.curveResolution,
    0.015
  );
  const flangeInnerCS = safeOffset(
    letterCS,
    -(params.wallThicknessMm + activeClearance + activeFlangeWidth),
    params.curveResolution,
    0.015
  );

  const usefulLedBaseCS = flangeInnerCS.isEmpty() ? flangeOuterCS : flangeInnerCS;

  if (plateCS.isEmpty()) {
    flangeOuterCS.delete();
    if (usefulLedBaseCS !== flangeOuterCS) usefulLedBaseCS.delete();
    return {
      baseSolid: null,
      baseExportSolid: null,
      cableExitPoint: null,
      cableExitValid: false,
      usefulLedBaseCS: new wasm.CrossSection([]),
    };
  }

  // 1. Base plate: z in [0, baseThickness]
  let baseSolid = plateCS.extrude(params.baseThicknessMm);

  // 2. Stepped perimeter alignment flange
  if (!flangeOuterCS.isEmpty() && actualInterlockHeight > 0.4) {
    const flangeCross = flangeInnerCS.isEmpty() ? flangeOuterCS : flangeOuterCS.subtract(flangeInnerCS);
    if (!flangeCross.isEmpty()) {
      const flangeExtruded = flangeCross.extrude(actualInterlockHeight + 0.05);
      let flangeSolid = flangeExtruded.translate([0, 0, flangeStartZ - 0.05]);
      flangeExtruded.delete();

      // Relieve the alignment flange around each cantilever tab so tabs flex freely from Z=baseThickness
      if (isSnapFamily && jointPlan.baseFlangeReliefSolids.length > 0) {
        const unionRelief = wasm.Manifold.union(jointPlan.baseFlangeReliefSolids);
        const notched = flangeSolid.subtract(unionRelief);
        unionRelief.delete();
        flangeSolid.delete();
        flangeSolid = notched;
      }

      const combined = baseSolid.add(flangeSolid);
      flangeSolid.delete();
      baseSolid.delete();
      baseSolid = combined;
    }
    if (flangeCross !== flangeOuterCS) flangeCross.delete();
  }

  // 3. Snap-Fit tapered cantilever tabs (snap-fit & hybrid)
  if (isSnapFamily && jointPlan.baseTabAddSolids.length > 0) {
    const unionTabs = wasm.Manifold.union(jointPlan.baseTabAddSolids);
    const withTabs = baseSolid.add(unionTabs);
    unionTabs.delete();
    baseSolid.delete();
    baseSolid = withTabs;
  }

  // 4. Screw bosses / bores (mixed-screws & hybrid safety locks)
  const hasScrews =
    (jointPlan.mode === 'mixed-screws' || jointPlan.mode === 'hybrid') &&
    jointPlan.fasteners.placements.length > 0;

  if (hasScrews) {
    const fasteners = jointPlan.fasteners;
    const isRadial = jointPlan.mode === 'hybrid' || params.fasteningMode === 'radial-perimeter';
    if (isRadial) {
      const bossHeight =
        jointPlan.mode === 'hybrid'
          ? Math.max(actualInterlockHeight + 0.05, params.insertDepthMm * 0.5 + 1.5)
          : actualInterlockHeight + 0.05;
      const bosses: Manifold[] = [];
      const bores: Manifold[] = [];
      const boreRadius =
        (params.useHeatSetInserts ? params.insertDiameterMm : params.screwDiameterMm * 0.85) * 0.5;

      for (const sc of fasteners.placements) {
        const boss = wasm.Manifold.cylinder(
          bossHeight,
          sc.bossRadiusMm,
          sc.bossRadiusMm,
          20,
          false
        ).translate([sc.position[0], sc.position[1], flangeStartZ - 0.05]);
        bosses.push(boss);

        const pStart: [number, number, number] = [
          sc.position[0] + sc.normal[0] * (sc.bossRadiusMm + 0.5),
          sc.position[1] + sc.normal[1] * (sc.bossRadiusMm + 0.5),
          sc.position[2],
        ];
        const pEnd: [number, number, number] = [
          sc.position[0] + sc.normal[0] * (sc.bossRadiusMm - params.insertDepthMm),
          sc.position[1] + sc.normal[1] * (sc.bossRadiusMm - params.insertDepthMm),
          sc.position[2],
        ];
        bores.push(createCylinderBetween(wasm, pStart, pEnd, boreRadius, 18));
      }

      const unionBosses = wasm.Manifold.union(bosses);
      const unionBores = wasm.Manifold.union(bores);
      for (const b of bosses) b.delete();
      for (const b of bores) b.delete();

      const withBosses = baseSolid.add(unionBosses);
      const withBores = withBosses.subtract(unionBores);
      unionBosses.delete();
      unionBores.delete();
      withBosses.delete();
      baseSolid.delete();
      baseSolid = withBores;
    } else {
      const holes: Manifold[] = [];
      const clearRadius = (params.screwDiameterMm + 0.35) * 0.5;
      for (const sc of fasteners.placements) {
        holes.push(
          wasm.Manifold.cylinder(
            params.baseThicknessMm + 2,
            clearRadius,
            clearRadius,
            18,
            false
          ).translate([sc.position[0], sc.position[1], -1])
        );
      }
      const unionHoles = wasm.Manifold.union(holes);
      for (const h of holes) h.delete();
      const drilled = baseSolid.subtract(unionHoles);
      unionHoles.delete();
      baseSolid.delete();
      baseSolid = drilled;
    }
  }

  // 5. Rear pry/release notches & optional gasket groove
  const allCuts: Manifold[] = [
    ...jointPlan.baseReleaseNotchCutSolids,
    ...sealRes.baseSealCutSolids,
  ];
  if (allCuts.length > 0) {
    const unionCuts = wasm.Manifold.union(allCuts);
    const notched = baseSolid.subtract(unionCuts);
    unionCuts.delete();
    baseSolid.delete();
    baseSolid = notched;
  }

  // 6. Cable exit opening through the back plate
  const { point: cableExitPoint, valid: cableExitValid } = cableExit;

  if (cableExitPoint && cableExitValid && params.cableHoleDiameterMm > 0.5) {
    const hole = wasm.Manifold.cylinder(
      params.baseThicknessMm + 2,
      params.cableHoleDiameterMm * 0.5,
      params.cableHoleDiameterMm * 0.5,
      24,
      false
    ).translate([cableExitPoint[0], cableExitPoint[1], -1]);
    const cut = baseSolid.subtract(hole);
    hole.delete();
    baseSolid.delete();
    baseSolid = cut;
  }

  // 7. Optional LED mounting drill holes
  if (params.ledMountHoleDiameterMm > 0.4 && leds.length > 0) {
    const ledHoles: Manifold[] = [];
    const r = params.ledMountHoleDiameterMm * 0.5;
    for (const led of leds) {
      ledHoles.push(
        wasm.Manifold.cylinder(params.baseThicknessMm + 2, r, r, 14, false).translate([
          led.center[0],
          led.center[1],
          -1,
        ])
      );
    }
    const unionLedHoles = wasm.Manifold.union(ledHoles);
    for (const h of ledHoles) h.delete();
    const drilled = baseSolid.subtract(unionLedHoles);
    unionLedHoles.delete();
    baseSolid.delete();
    baseSolid = drilled;
  }

  // 8. Export orientation: base sits flat at Z=0 with tabs/flanges pointing +Z up
  let baseExportSolid: Manifold | null = null;
  if (!baseSolid.isEmpty()) {
    const box = baseSolid.boundingBox();
    baseExportSolid = baseSolid.translate([0, 0, -box.min[2]]);
  }

  plateCS.delete();
  if (flangeOuterCS !== usefulLedBaseCS) {
    flangeOuterCS.delete();
  }

  return {
    baseSolid,
    baseExportSolid,
    cableExitPoint,
    cableExitValid,
    usefulLedBaseCS,
  };
}
