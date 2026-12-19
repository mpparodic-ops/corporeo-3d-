import type { CrossSection, Manifold, ManifoldToplevel } from 'manifold-3d';
import type { CorporeoParams, Vec3 } from '../types/corporeo';
import type { AcrylicRetentionResult } from './acrylicRetention';
import type { JointSystemPlan } from './jointSystem';
import { createCylinderBetween } from './manifoldInstance';
import { safeOffset } from './offsetEngine';
import type { PerimeterGuideResult } from './perimeterGuide';
import type { SealAndDrainageResult } from './sealAndDrainage';

export interface BodyGenerationResult {
  bodySolid: Manifold | null;
  bodyExportSolid: Manifold | null;
  outerRimThicknessMm: number;
  cavityCS: CrossSection;
}

/**
 * Generates the hollow 3D perimeter body (+Z = front face, Z=0 = back):
 * - Front retaining lip for acrylic at z in [totalDepth - lipHeight, totalDepth]
 * - Main perimeter wall shell in [baseThickness, totalDepth - lipHeight]
 * - Back stepped reception rim for the removable base in [0, baseThickness]
 * - Stepped perimeter guide lead-in chamfers & relief grooves (PerimeterGuideSystem)
 * - Joint-specific geometry:
 *   - OPCIÓN A (mixed-screws): fastener clearance holes + optional countersink / internal bosses
 *   - OPCIÓN B (snap-fit): tapered tab retention pockets + optional explicit release windows + acrylic retainers
 *   - OPCIÓN C (hybrid): snap-fit pockets + secondary radial safety screw holes
 * - Optional seal / drainage / ventilation cuts (SealAndDrainageSystem)
 */
export function generateBody(
  wasm: ManifoldToplevel,
  letterCS: CrossSection,
  acrylicRes: AcrylicRetentionResult,
  jointPlan: JointSystemPlan,
  guideRes: PerimeterGuideResult,
  sealRes: SealAndDrainageResult,
  params: CorporeoParams
): BodyGenerationResult {
  const cavityCS = safeOffset(letterCS, -params.wallThicknessMm, params.curveResolution, 0.015);
  const lipStartZ = params.totalDepthMm - params.acrylicLipHeightMm;
  const shellHeight = lipStartZ - params.baseThicknessMm;

  if (cavityCS.isEmpty() || shellHeight <= 0.5) {
    return {
      bodySolid: null,
      bodyExportSolid: null,
      outerRimThicknessMm: 0,
      cavityCS,
    };
  }

  // 1. Front retaining lip: z in [totalDepth - lipHeight, totalDepth]
  const windowCS = acrylicRes.windowCS;
  const lipCross = windowCS.isEmpty() ? letterCS : letterCS.subtract(windowCS);
  const lipExtruded = lipCross.extrude(params.acrylicLipHeightMm);
  const lipSolid = lipExtruded.translate([0, 0, lipStartZ]);
  lipExtruded.delete();
  if (lipCross !== letterCS) lipCross.delete();

  // 2. Main perimeter wall shell: z in [baseThickness, totalDepth - lipHeight]
  const wallCross = letterCS.subtract(cavityCS);
  const shellExtruded = wallCross.extrude(shellHeight);
  const shellSolid = shellExtruded.translate([0, 0, params.baseThicknessMm]);
  shellExtruded.delete();
  wallCross.delete();

  // 3. Back reception rim: z in [0, baseThickness]
  const outerRimThicknessMm = Math.min(
    params.wallThicknessMm * 0.45,
    Math.max(0.8, params.wallThicknessMm - 0.8)
  );
  const rimInnerCS = safeOffset(letterCS, -outerRimThicknessMm, params.curveResolution, 0.015);
  const rimCross = rimInnerCS.isEmpty() ? letterCS : letterCS.subtract(rimInnerCS);
  const rimSolid = rimCross.extrude(params.baseThicknessMm);
  if (rimCross !== letterCS) rimCross.delete();
  rimInnerCS.delete();

  let bodySolid = wasm.Manifold.union([lipSolid, shellSolid, rimSolid]);
  lipSolid.delete();
  shellSolid.delete();
  rimSolid.delete();

  // 3b. Stepped perimeter guide lead-in chamfers & relief grooves
  if (guideRes.bodyChamferCutSolids.length > 0) {
    const unionGuide = wasm.Manifold.union(guideRes.bodyChamferCutSolids);
    const guided = bodySolid.subtract(unionGuide);
    unionGuide.delete();
    bodySolid.delete();
    bodySolid = guided;
  }

  // 4. Screw holes / bosses (Opción A mixed-screws & Opción C hybrid secondary locks)
  const hasScrews =
    (jointPlan.mode === 'mixed-screws' || jointPlan.mode === 'hybrid') &&
    jointPlan.fasteners.placements.length > 0;

  if (hasScrews) {
    const fasteners = jointPlan.fasteners;
    const isRadial = jointPlan.mode === 'hybrid' || params.fasteningMode === 'radial-perimeter';
    if (isRadial) {
      const holes: Manifold[] = [];
      const holeRadius = (params.screwDiameterMm + 0.35) * 0.5;
      const csDepth = Math.min(
        Math.max(0, params.screwCountersinkMm),
        Math.max(0, params.wallThicknessMm - 0.8)
      );
      const csRadius = params.screwDiameterMm * 0.88;

      for (const sc of fasteners.placements) {
        const outerDist =
          sc.bossRadiusMm +
          (jointPlan.mode === 'hybrid' ? params.snapClearanceMm : params.interlockClearanceMm) +
          params.wallThicknessMm;
        const pOuter: Vec3 = [
          sc.position[0] + sc.normal[0] * (outerDist + 2.0),
          sc.position[1] + sc.normal[1] * (outerDist + 2.0),
          sc.position[2],
        ];
        const pInner: Vec3 = [
          sc.position[0] + sc.normal[0] * (sc.bossRadiusMm - 1.0),
          sc.position[1] + sc.normal[1] * (sc.bossRadiusMm - 1.0),
          sc.position[2],
        ];
        holes.push(createCylinderBetween(wasm, pInner, pOuter, holeRadius, 18));

        // Optional flush countersink recess on exterior wall
        if (csDepth >= 0.35) {
          const csStart: Vec3 = [
            sc.position[0] + sc.normal[0] * (outerDist - csDepth),
            sc.position[1] + sc.normal[1] * (outerDist - csDepth),
            sc.position[2],
          ];
          const csEnd: Vec3 = [
            sc.position[0] + sc.normal[0] * (outerDist + 0.8),
            sc.position[1] + sc.normal[1] * (outerDist + 0.8),
            sc.position[2],
          ];
          holes.push(createCylinderBetween(wasm, csStart, csEnd, csRadius, 18));
        }
      }
      const allHoles = wasm.Manifold.union(holes);
      for (const h of holes) h.delete();

      const drilled = bodySolid.subtract(allHoles);
      allHoles.delete();
      bodySolid.delete();
      bodySolid = drilled;
    } else {
      const maxBossH = Math.max(4, lipStartZ - params.acrylicRebateDepthMm - params.baseThicknessMm - 1);
      const bossHeight = Math.min(params.insertDepthMm + 2.5, maxBossH);
      const boreDepth = Math.min(params.insertDepthMm, bossHeight - 1.2);
      const boreRadius =
        (params.useHeatSetInserts ? params.insertDiameterMm : params.screwDiameterMm * 0.85) * 0.5;

      if (bossHeight > 2 && boreDepth > 1) {
        const bossSolids: Manifold[] = [];
        const boreSolids: Manifold[] = [];

        for (const sc of fasteners.placements) {
          const boss = wasm.Manifold.cylinder(
            bossHeight,
            sc.bossRadiusMm,
            sc.bossRadiusMm,
            20,
            false
          ).translate([sc.position[0], sc.position[1], params.baseThicknessMm]);
          bossSolids.push(boss);

          const bore = wasm.Manifold.cylinder(
            boreDepth + 0.8,
            boreRadius,
            boreRadius,
            18,
            false
          ).translate([sc.position[0], sc.position[1], params.baseThicknessMm - 0.8]);
          boreSolids.push(bore);
        }

        const unionBosses = wasm.Manifold.union(bossSolids);
        const unionBores = wasm.Manifold.union(boreSolids);
        for (const b of bossSolids) b.delete();
        for (const b of boreSolids) b.delete();

        const withBosses = bodySolid.add(unionBosses);
        const withBores = withBosses.subtract(unionBores);
        unionBosses.delete();
        unionBores.delete();
        withBosses.delete();
        bodySolid.delete();
        bodySolid = withBores;
      }
    }
  }

  // 5. Snap-Fit pockets, explicit release windows, acrylic retainer cuts/clips, and drainage/ventilation cuts
  const allCuts: Manifold[] = [
    ...jointPlan.bodyPocketCutSolids,
    ...jointPlan.bodyReleaseWindowCutSolids,
    ...acrylicRes.retainerBodyCutSolids,
    ...sealRes.bodyDrainCutSolids,
  ];
  if (allCuts.length > 0) {
    const unionCuts = wasm.Manifold.union(allCuts);
    const pocketed = bodySolid.subtract(unionCuts);
    unionCuts.delete();
    bodySolid.delete();
    bodySolid = pocketed;
  }

  // 6. Fuse integrated elastic acrylic retainer cantilever clips (when mode === 'integrated-clips')
  const allAdds: Manifold[] = [
    ...acrylicRes.retainerBodyAddSolids,
    ...sealRes.bodySealAddSolids,
  ];
  if (allAdds.length > 0) {
    const unionAdds = wasm.Manifold.union(allAdds);
    const withAdds = bodySolid.add(unionAdds);
    unionAdds.delete();
    bodySolid.delete();
    bodySolid = withAdds;
  }

  // Orient front-face-down on Z=0 for zero-support FDM printing
  let bodyExportSolid: Manifold | null = null;
  if (!bodySolid.isEmpty()) {
    const rotated = bodySolid.rotate([180, 0, 0]);
    const box = rotated.boundingBox();
    bodyExportSolid = rotated.translate([0, -box.min[1], -box.min[2]]);
    rotated.delete();
  }

  return {
    bodySolid,
    bodyExportSolid,
    outerRimThicknessMm,
    cavityCS,
  };
}
