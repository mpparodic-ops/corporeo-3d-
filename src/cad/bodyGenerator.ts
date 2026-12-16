import type { CrossSection, Manifold, ManifoldToplevel } from 'manifold-3d';
import type { CorporeoParams, Vec3 } from '../types/corporeo';
import type { AcrylicRetentionResult } from './acrylicRetention';
import type { JointSystemPlan } from './jointSystem';
import { createCylinderBetween } from './manifoldInstance';
import { safeOffset } from './offsetEngine';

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
 * - Joint-specific geometry:
 *   - OPCIÓN A (mixed-screws): fastener clearance holes or internal screw bosses
 *   - OPCIÓN B (snap-fit): base snap-fit retention pockets + rear-loaded elastic acrylic retainers & release slots
 */
export function generateBody(
  wasm: ManifoldToplevel,
  letterCS: CrossSection,
  acrylicRes: AcrylicRetentionResult,
  jointPlan: JointSystemPlan,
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

  // 4. Joint system & acrylic retention modifiers
  if (jointPlan.mode === 'mixed-screws') {
    const fasteners = jointPlan.fasteners;
    if (fasteners.placements.length > 0) {
      if (params.fasteningMode === 'radial-perimeter') {
        const holes: Manifold[] = [];
        const holeRadius = (params.screwDiameterMm + 0.35) * 0.5;
        for (const sc of fasteners.placements) {
          const pOuter: Vec3 = [
            sc.position[0] +
              sc.normal[0] * (sc.bossRadiusMm + params.interlockClearanceMm + params.wallThicknessMm + 2.0),
            sc.position[1] +
              sc.normal[1] * (sc.bossRadiusMm + params.interlockClearanceMm + params.wallThicknessMm + 2.0),
            sc.position[2],
          ];
          const pInner: Vec3 = [
            sc.position[0] + sc.normal[0] * (sc.bossRadiusMm - 1.0),
            sc.position[1] + sc.normal[1] * (sc.bossRadiusMm - 1.0),
            sc.position[2],
          ];
          holes.push(createCylinderBetween(wasm, pInner, pOuter, holeRadius, 18));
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
  } else {
    // OPCIÓN B — 100% Snap-Fit:
    // 4a. Carve base snap-fit retention pockets + acrylic retainer release slots
    const allCuts: Manifold[] = [
      ...jointPlan.bodyPocketCutSolids,
      ...acrylicRes.retainerBodyCutSolids,
    ];
    if (allCuts.length > 0) {
      const unionCuts = wasm.Manifold.union(allCuts);
      const pocketed = bodySolid.subtract(unionCuts);
      unionCuts.delete();
      bodySolid.delete();
      bodySolid = pocketed;
    }

    // 4b. Fuse elastic acrylic retainer cantilever clips rooted at the front lip
    if (acrylicRes.retainerBodyAddSolids.length > 0) {
      const unionClips = wasm.Manifold.union(acrylicRes.retainerBodyAddSolids);
      const withClips = bodySolid.add(unionClips);
      unionClips.delete();
      bodySolid.delete();
      bodySolid = withClips;
    }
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
