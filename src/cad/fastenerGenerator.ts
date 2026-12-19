import type { CrossSection, Manifold, ManifoldToplevel } from 'manifold-3d';
import type { CorporeoParams, ScrewPlacement, Vec2, Vec3 } from '../types/corporeo';
import { createCylinderBetween } from './manifoldInstance';
import { safeOffset, sampleCrossSectionBoundary } from './offsetEngine';

export interface FastenerPlan {
  placements: ScrewPlacement[];
  bossRadiusMm: number;
  screwZMm: number;
  exclusionCS: CrossSection;
  hardwareSolid: Manifold | null;
  skippedCount: number;
}

/**
 * Plans physically valid screw fastener positions along the interior cavity perimeter,
 * guaranteeing sufficient surrounding material and non-overlap with opposite walls.
 * Used by both Opción A (mixed-screws) and Opción C (hybrid safety locks).
 */
export function planFasteners(
  wasm: ManifoldToplevel,
  letterCS: CrossSection,
  params: CorporeoParams
): FastenerPlan {
  const cavityCS = safeOffset(letterCS, -params.wallThicknessMm, params.curveResolution, 0.02);
  const flangeOuterCS = safeOffset(
    letterCS,
    -(params.wallThicknessMm + params.interlockClearanceMm),
    params.curveResolution,
    0.02
  );

  const boreRadius = (params.useHeatSetInserts ? params.insertDiameterMm : params.screwDiameterMm * 0.85) * 0.5;
  const minWallAroundBore = Math.max(1.2, params.wallSafetyMarginMm);

  const bossRadiusMm =
    params.fasteningMode === 'radial-perimeter'
      ? Math.max(
          boreRadius + minWallAroundBore,
          params.screwDiameterMm * 0.5 + minWallAroundBore,
          (params.insertDepthMm + 1.2) * 0.5
        )
      : Math.max(boreRadius + minWallAroundBore, params.screwDiameterMm * 0.5 + minWallAroundBore);

  const bodyBackZ = params.baseThicknessMm;
  const maxScrewZ = Math.max(
    bodyBackZ + 1.5,
    params.totalDepthMm - params.acrylicLipHeightMm - params.acrylicRebateDepthMm - 1.0
  );
  const screwZMm = Math.min(maxScrewZ, bodyBackZ + params.interlockHeightMm * 0.5);

  const placements: ScrewPlacement[] = [];
  let skippedCount = 0;

  if (flangeOuterCS.isEmpty() || cavityCS.isEmpty()) {
    cavityCS.delete();
    flangeOuterCS.delete();
    return {
      placements: [],
      bossRadiusMm,
      screwZMm,
      exclusionCS: new wasm.CrossSection([]),
      hardwareSolid: null,
      skippedCount: 0,
    };
  }

  const samples = sampleCrossSectionBoundary(flangeOuterCS, params.screwSpacingMm);
  const minPitch = Math.max(bossRadiusMm * 2.8, Math.min(params.screwSpacingMm * 0.55, 18));

  const exclusionCircles: CrossSection[] = [];
  const hardwareParts: Manifold[] = [];

  for (const s of samples) {
    // Boss disk tangent to flangeOuterCS moving inward along s.inwardNormal
    const bx = s.point[0] + s.inwardNormal[0] * bossRadiusMm;
    const by = s.point[1] + s.inwardNormal[1] * bossRadiusMm;

    // Check distance to existing placed fasteners
    let tooClose = false;
    for (const existing of placements) {
      const dist = Math.hypot(bx - existing.position[0], by - existing.position[1]);
      if (dist < minPitch) {
        tooClose = true;
        break;
      }
    }
    if (tooClose) {
      skippedCount++;
      continue;
    }

    // Verify boss disk stays completely inside flangeOuterCS (won't hit opposite wall or counterform)
    const testDisk = wasm.CrossSection.circle(bossRadiusMm - 0.05, 16).translate([bx, by]);
    const overflow = testDisk.subtract(flangeOuterCS);
    const overflowArea = overflow.isEmpty() ? 0 : overflow.area();
    overflow.delete();
    testDisk.delete();

    if (overflowArea > 0.2) {
      skippedCount++;
      continue;
    }

    const outwardNormal: Vec2 = [-s.inwardNormal[0], -s.inwardNormal[1]];
    const angleDeg = (Math.atan2(outwardNormal[1], outwardNormal[0]) * 180) / Math.PI;
    const id = `screw_${placements.length + 1}`;

    placements.push({
      id,
      position: [bx, by, screwZMm],
      normal: outwardNormal,
      angleDeg,
      bossRadiusMm,
      valid: true,
    });

    const exclRadius = bossRadiusMm + Math.max(1.0, params.ledMinSpacingMm * 0.5);
    exclusionCircles.push(wasm.CrossSection.circle(exclRadius, 16).translate([bx, by]));

    // Build visual 3D hardware screw mesh
    if (params.fasteningMode === 'radial-perimeter') {
      const outerWallDist = bossRadiusMm + params.interlockClearanceMm + params.wallThicknessMm;
      const headStart: Vec3 = [
        bx + outwardNormal[0] * outerWallDist,
        by + outwardNormal[1] * outerWallDist,
        screwZMm,
      ];
      const headEnd: Vec3 = [
        bx + outwardNormal[0] * (outerWallDist + 1.8),
        by + outwardNormal[1] * (outerWallDist + 1.8),
        screwZMm,
      ];
      const shaftEnd: Vec3 = [
        bx + outwardNormal[0] * (bossRadiusMm - params.insertDepthMm + 0.5),
        by + outwardNormal[1] * (bossRadiusMm - params.insertDepthMm + 0.5),
        screwZMm,
      ];
      hardwareParts.push(
        createCylinderBetween(wasm, shaftEnd, headStart, params.screwDiameterMm * 0.5, 14),
        createCylinderBetween(wasm, headStart, headEnd, params.screwDiameterMm * 0.9, 14)
      );
    } else {
      const topZ = -1.5;
      const botZ = Math.min(params.totalDepthMm - 1, bodyBackZ + params.insertDepthMm);
      hardwareParts.push(
        createCylinderBetween(wasm, [bx, by, 0], [bx, by, botZ], params.screwDiameterMm * 0.5, 14),
        createCylinderBetween(wasm, [bx, by, topZ], [bx, by, 0], params.screwDiameterMm * 0.9, 14)
      );
    }
  }

  const exclusionCS =
    exclusionCircles.length > 0 ? wasm.CrossSection.union(exclusionCircles) : new wasm.CrossSection([]);
  for (const c of exclusionCircles) c.delete();

  let hardwareSolid: Manifold | null = null;
  if (hardwareParts.length > 0) {
    hardwareSolid = wasm.Manifold.union(hardwareParts);
    for (const p of hardwareParts) p.delete();
  }

  cavityCS.delete();
  flangeOuterCS.delete();

  return {
    placements,
    bossRadiusMm,
    screwZMm,
    exclusionCS,
    hardwareSolid,
    skippedCount,
  };
}
