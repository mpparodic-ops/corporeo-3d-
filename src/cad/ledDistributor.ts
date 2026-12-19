import type { CrossSection, Manifold, ManifoldToplevel } from 'manifold-3d';
import type { CorporeoParams, LedPlacement, Vec2 } from '../types/corporeo';
import type { JointSystemPlan } from './jointSystem';
import { safeOffset } from './offsetEngine';

export interface LedDistributionResult {
  placements: LedPlacement[];
  totalPowerW: number;
  totalCurrentA: number;
  usableAreaMm2: number;
  visualSolid: Manifold | null;
}

interface Obb2D {
  cx: number;
  cy: number;
  angleDeg: number;
  len: number;
  wid: number;
}

function getObbAxesAndCorners(b: Obb2D, pad: number): { corners: Vec2[]; axes: Vec2[] } {
  const rad = (b.angleDeg * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const hx = b.len * 0.5 + pad * 0.5;
  const hy = b.wid * 0.5 + pad * 0.5;

  const ux: Vec2 = [c, s];
  const uy: Vec2 = [-s, c];

  const corners: Vec2[] = [
    [b.cx + ux[0] * hx + uy[0] * hy, b.cy + ux[1] * hx + uy[1] * hy],
    [b.cx - ux[0] * hx + uy[0] * hy, b.cy - ux[1] * hx + uy[1] * hy],
    [b.cx - ux[0] * hx - uy[0] * hy, b.cy - ux[1] * hx - uy[1] * hy],
    [b.cx + ux[0] * hx - uy[0] * hy, b.cy + ux[1] * hx - uy[1] * hy],
  ];
  return { corners, axes: [ux, uy] };
}

/**
 * Exact Separating Axis Theorem (SAT) overlap check for arbitrarily rotated LED rectangles.
 */
function obbsOverlap(a: Obb2D, b: Obb2D, minSpacing: number): boolean {
  const maxR =
    Math.hypot(a.len, a.wid) * 0.5 + Math.hypot(b.len, b.wid) * 0.5 + minSpacing;
  if (Math.hypot(a.cx - b.cx, a.cy - b.cy) > maxR) return false;

  const obbA = getObbAxesAndCorners(a, minSpacing);
  const obbB = getObbAxesAndCorners(b, minSpacing);

  for (const axis of [...obbA.axes, ...obbB.axes]) {
    let minA = Infinity,
      maxA = -Infinity;
    for (const p of obbA.corners) {
      const proj = p[0] * axis[0] + p[1] * axis[1];
      if (proj < minA) minA = proj;
      if (proj > maxA) maxA = proj;
    }
    let minB = Infinity,
      maxB = -Infinity;
    for (const p of obbB.corners) {
      const proj = p[0] * axis[0] + p[1] * axis[1];
      if (proj < minB) minB = proj;
      if (proj > maxB) maxB = proj;
    }
    if (maxA < minB || maxB < minA) return false;
  }
  return true;
}

/**
 * Automatically distributes LED modules on a valid interior grid inside the back base,
 * strictly excluding walls, interlock flanges, screw bosses / snap-fit tabs, and cable exit holes.
 */
export function distributeLeds(
  wasm: ManifoldToplevel,
  letterCS: CrossSection,
  jointPlan: JointSystemPlan,
  cableExitPoint: Vec2 | null,
  params: CorporeoParams
): LedDistributionResult {
  const totalMargin =
    jointPlan.mode === 'snap-fit' || jointPlan.mode === 'hybrid'
      ? params.wallThicknessMm + params.snapClearanceMm + params.snapTabThicknessMm * Math.max(1.0, params.snapRootTaperRatio) + params.ledWallMarginMm
      : params.wallThicknessMm + params.interlockClearanceMm + params.interlockWidthMm + params.ledWallMarginMm;

  const baseInteriorCS = safeOffset(letterCS, -totalMargin, params.curveResolution, 0.02);

  if (baseInteriorCS.isEmpty()) {
    baseInteriorCS.delete();
    return {
      placements: [],
      totalPowerW: 0,
      totalCurrentA: 0,
      usableAreaMm2: 0,
      visualSolid: null,
    };
  }

  let usableCS = baseInteriorCS.subtract(jointPlan.exclusionCS);
  baseInteriorCS.delete();

  if (cableExitPoint && params.cableHoleDiameterMm > 0.5) {
    const cableExcl = wasm.CrossSection.circle(
      params.cableHoleDiameterMm * 0.5 + Math.max(1.5, params.ledMinSpacingMm * 0.5),
      16
    ).translate(cableExitPoint);
    const next = usableCS.subtract(cableExcl);
    cableExcl.delete();
    usableCS.delete();
    usableCS = next;
  }

  const usableAreaMm2 = usableCS.isEmpty() ? 0 : usableCS.area();
  if (usableCS.isEmpty() || usableAreaMm2 < params.ledLengthMm * params.ledWidthMm * 0.5) {
    usableCS.delete();
    return {
      placements: [],
      totalPowerW: 0,
      totalCurrentA: 0,
      usableAreaMm2,
      visualSolid: null,
    };
  }

  const bodyBackZ = params.baseThicknessMm;
  const bounds = usableCS.bounds();
  const minX = bounds.min[0];
  const minY = bounds.min[1];
  const maxX = bounds.max[0];
  const maxY = bounds.max[1];

  const pitch = Math.max(params.ledPitchMm, Math.min(params.ledLengthMm, params.ledWidthMm) + params.ledMinSpacingMm);
  const step = Math.max(2.5, Math.min(3.2, pitch * 0.2));

  const orientations: number[] =
    params.ledOrientation === 'horizontal'
      ? [0]
      : params.ledOrientation === 'vertical'
        ? [90]
        : [0, 90, 15, -15, 30, -30, 45, -45, 60, -60, 75, -75];

  const fitsAt = (cx: number, cy: number, angleDeg: number): boolean => {
    const base = wasm.CrossSection.square([params.ledLengthMm, params.ledWidthMm], true);
    const rot = angleDeg === 0 ? base : base.rotate(angleDeg);
    if (rot !== base) base.delete();
    const moved = rot.translate([cx, cy]);
    rot.delete();
    const overflow = moved.subtract(usableCS);
    const overflowArea = overflow.isEmpty() ? 0 : overflow.area();
    overflow.delete();
    moved.delete();
    return overflowArea < 0.05;
  };

  const candidates: Vec2[] = [];
  for (let y = minY + 1; y <= maxY - 1; y += step) {
    for (let x = minX + 1; x <= maxX - 1; x += step) {
      candidates.push([x, y]);
    }
  }

  const winding = usableCS.windingNumber(candidates);
  const insideCandidates: Vec2[] = [];
  for (let i = 0; i < candidates.length; i++) {
    if (winding[i] === 1) {
      insideCandidates.push(candidates[i]);
    }
  }

  const islands = usableCS.decompose();
  for (const isl of islands) {
    const b = isl.bounds();
    insideCandidates.unshift([(b.min[0] + b.max[0]) * 0.5, (b.min[1] + b.max[1]) * 0.5]);
    isl.delete();
  }

  const placed: Obb2D[] = [];

  for (const [cx, cy] of insideCandidates) {
    for (const angleDeg of orientations) {
      const cand: Obb2D = { cx, cy, angleDeg, len: params.ledLengthMm, wid: params.ledWidthMm };

      let overlaps = false;
      for (const prev of placed) {
        const centerDist = Math.hypot(cand.cx - prev.cx, cand.cy - prev.cy);
        if (centerDist < params.ledPitchMm || obbsOverlap(cand, prev, params.ledMinSpacingMm)) {
          overlaps = true;
          break;
        }
      }
      if (overlaps) continue;

      if (!fitsAt(cx, cy, angleDeg)) continue;

      placed.push(cand);
      break;
    }
  }

  usableCS.delete();

  const placements: LedPlacement[] = placed.map((p, idx) => ({
    id: `led_${idx + 1}`,
    center: [p.cx, p.cy],
    zBase: bodyBackZ,
    angleDeg: p.angleDeg,
    lengthMm: p.len,
    widthMm: p.wid,
    heightMm: params.ledHeightMm,
  }));

  let visualSolid: Manifold | null = null;
  if (placements.length > 0) {
    const solids: Manifold[] = [];
    const pcbH = Math.max(1.2, params.ledHeightMm * 0.45);
    const lensH = Math.max(0.8, params.ledHeightMm - pcbH);
    const lensRadius = Math.min(params.ledLengthMm, params.ledWidthMm) * 0.32;

    for (const led of placements) {
      const pcb = wasm.Manifold.cube([led.lengthMm, led.widthMm, pcbH], true)
        .rotate([0, 0, led.angleDeg])
        .translate([led.center[0], led.center[1], bodyBackZ + pcbH * 0.5]);
      const lens = wasm.Manifold.cylinder(lensH, lensRadius, lensRadius * 0.78, 16, true).translate([
        led.center[0],
        led.center[1],
        bodyBackZ + pcbH + lensH * 0.5,
      ]);
      const mod = pcb.add(lens);
      pcb.delete();
      lens.delete();
      solids.push(mod);
    }

    visualSolid = wasm.Manifold.union(solids);
    for (const s of solids) s.delete();
  }

  const totalPowerW = placements.length * params.ledPowerW;
  const totalCurrentA = params.ledVoltageV > 0 ? totalPowerW / params.ledVoltageV : 0;

  return {
    placements,
    totalPowerW,
    totalCurrentA,
    usableAreaMm2,
    visualSolid,
  };
}
