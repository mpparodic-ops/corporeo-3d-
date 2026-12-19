import type { CrossSection } from 'manifold-3d';
import type { DistributionDiagnostic, Vec2 } from '../types/corporeo';
import type { ContourSliceCandidate } from './snapFitEngine';

export interface BalancedDistributionOptions {
  requestedCount: number;
  minSpacingMm: number;
  minCornerDistMm: number;
  minCurvatureRadiusMm: number;
  inwardProbeDepthsMm: number[];
  zoneLabel: string;
}

export interface BalancedDistributionResult {
  selected: ContourSliceCandidate[];
  diagnostics: DistributionDiagnostic[];
}

/**
 * Balanced Adaptive Spatial Distribution Engine.
 * Replaces simple sequential arc walking with farthest-point + opposing-balance scoring
 * relative to the letter's centroid so asymmetric letters (R, L, S, I, A, B, O) receive
 * evenly balanced locking forces across opposite sides while respecting counterforms.
 */
export function selectBalancedCandidates(
  cs: CrossSection,
  candidates: ContourSliceCandidate[],
  opts: BalancedDistributionOptions
): BalancedDistributionResult {
  const diagnostics: DistributionDiagnostic[] = [];
  const validCandidates: ContourSliceCandidate[] = [];

  for (const c of candidates) {
    if (c.distToNearestCornerMm < opts.minCornerDistMm) {
      if (diagnostics.length < 18) {
        diagnostics.push({
          zone: opts.zoneLabel,
          contourIndex: c.contourIndex,
          isCounterform: c.isCounterform,
          reason: 'esquina',
          position: c.center,
          detail: `Proximidad a esquina (${c.distToNearestCornerMm.toFixed(1)} mm < ${opts.minCornerDistMm.toFixed(1)} mm).`,
        });
      }
      continue;
    }

    if (c.minCurvatureRadiusMm < opts.minCurvatureRadiusMm) {
      if (diagnostics.length < 18) {
        diagnostics.push({
          zone: opts.zoneLabel,
          contourIndex: c.contourIndex,
          isCounterform: c.isCounterform,
          reason: 'curvatura',
          position: c.center,
          detail: `Radio de curvatura muy cerrado (${c.minCurvatureRadiusMm.toFixed(1)} mm < ${opts.minCurvatureRadiusMm.toFixed(1)} mm).`,
        });
      }
      continue;
    }

    if (opts.inwardProbeDepthsMm.length > 0) {
      const probePts: Vec2[] = [];
      for (const st of c.stations) {
        for (const depth of opts.inwardProbeDepthsMm) {
          probePts.push([
            st.point[0] - st.normal[0] * depth,
            st.point[1] - st.normal[1] * depth,
          ]);
        }
      }
      const winding = cs.windingNumber(probePts);
      if (!winding.every((w) => w === 1)) {
        if (diagnostics.length < 18) {
          diagnostics.push({
            zone: opts.zoneLabel,
            contourIndex: c.contourIndex,
            isCounterform: c.isCounterform,
            reason: 'sin-espacio-flexion',
            position: c.center,
            detail: `Espacio interior insuficiente para flexión/alojamiento en ${opts.zoneLabel}.`,
          });
        }
        continue;
      }
    }

    validCandidates.push(c);
  }

  if (validCandidates.length === 0) {
    return { selected: [], diagnostics };
  }

  // Group by contour (outer contours first, then largest counterforms)
  const byContour = new Map<number, ContourSliceCandidate[]>();
  for (const c of validCandidates) {
    const list = byContour.get(c.contourIndex) ?? [];
    list.push(c);
    byContour.set(c.contourIndex, list);
  }

  const bounds = cs.bounds();
  const cx = (bounds.min[0] + bounds.max[0]) * 0.5;
  const cy = (bounds.min[1] + bounds.max[1]) * 0.5;

  const selected: ContourSliceCandidate[] = [];

  // Score candidate quality: prefers straighter segments and generous corner clearance
  const qualityScore = (c: ContourSliceCandidate) => {
    const straightness = Math.max(0.2, 1 - Math.min(0.8, c.maxDeviationFromChordMm / 1.5));
    const cornerBonus = Math.min(1.0, c.distToNearestCornerMm / 12.0);
    return straightness * 0.65 + cornerBonus * 0.35;
  };

  // Seed 1: highest quality candidate on the largest outer contour
  const contourEntries = [...byContour.entries()].sort((a, b) => {
    const aOuter = a[1][0].isCounterform ? 1 : 0;
    const bOuter = b[1][0].isCounterform ? 1 : 0;
    if (aOuter !== bOuter) return aOuter - bOuter;
    return b[1][0].contourLength - a[1][0].contourLength;
  });

  // Ensure major spacious contours can receive balanced representation
  const pickNextBalanced = (pool: ContourSliceCandidate[]): ContourSliceCandidate | null => {
    let best: ContourSliceCandidate | null = null;
    let bestScore = -Infinity;

    for (const cand of pool) {
      let minDistToSelected = Infinity;
      for (const prev of selected) {
        const d = Math.hypot(prev.center[0] - cand.center[0], prev.center[1] - cand.center[1]);
        if (d < minDistToSelected) minDistToSelected = d;
      }
      if (minDistToSelected < opts.minSpacingMm) continue;

      // Balance term: rewards candidates that pull the average selected center back toward (cx, cy)
      let balanceBonus = 0;
      if (selected.length > 0) {
        let sumX = cand.center[0];
        let sumY = cand.center[1];
        for (const p of selected) {
          sumX += p.center[0];
          sumY += p.center[1];
        }
        const avgX = sumX / (selected.length + 1);
        const avgY = sumY / (selected.length + 1);
        const shiftDist = Math.hypot(avgX - cx, avgY - cy);
        balanceBonus = Math.max(0, 1 - shiftDist / Math.max(20, Math.hypot(bounds.max[0] - bounds.min[0], bounds.max[1] - bounds.min[1]) * 0.5));
      }

      const spreadNorm =
        selected.length === 0 ? 1.0 : Math.min(2.2, minDistToSelected / Math.max(10, opts.minSpacingMm));

      const score = spreadNorm * 1.4 + balanceBonus * 0.8 + qualityScore(cand) * 0.7;
      if (score > bestScore) {
        bestScore = score;
        best = cand;
      }
    }
    return best;
  };

  // Pass 1: allocate 1 balanced anchor to each outer contour (and spacious counterforms)
  for (const [, list] of contourEntries) {
    if (selected.length >= opts.requestedCount) break;
    const isSmallHole = list[0].isCounterform && list[0].contourLength < opts.minSpacingMm * 1.4;
    if (isSmallHole && contourEntries[0][0] !== list[0].contourIndex) continue;
    const pick = pickNextBalanced(list);
    if (pick) selected.push(pick);
  }

  // Pass 2: fill remaining requestedCount globally using farthest-point + centroid balance
  while (selected.length < opts.requestedCount) {
    const outerPool = validCandidates.filter((c) => !c.isCounterform);
    let next = pickNextBalanced(outerPool.length > 0 ? outerPool : validCandidates);
    if (!next && outerPool.length > 0) {
      next = pickNextBalanced(validCandidates);
    }
    if (!next) {
      diagnostics.push({
        zone: opts.zoneLabel,
        contourIndex: -1,
        isCounterform: false,
        reason: 'espaciado',
        position: [cx, cy],
        detail: `No caben más puntos respetando espaciado mínimo (${opts.minSpacingMm.toFixed(1)} mm). Colocados: ${selected.length}/${opts.requestedCount}.`,
      });
      break;
    }
    selected.push(next);
  }

  return { selected, diagnostics };
}
