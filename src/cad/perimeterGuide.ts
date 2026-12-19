import type { CrossSection, Manifold, ManifoldToplevel } from 'manifold-3d';
import type { CorporeoParams } from '../types/corporeo';
import { safeOffset } from './offsetEngine';
import { sweepClosedLoopProfile } from './snapFitEngine';

export interface PerimeterGuideResult {
  bodyChamferCutSolids: Manifold[]; // chamfered lead-in & relief groove carved into body rear rim
  baseChamferAddOrCutSolids: Manifold[]; // chamfered lead-in subtracted from outer edge of base plate
  guideHighlightSolid: Manifold | null;
  outerRimThicknessMm: number;
  actualGuideDepthMm: number;
  reliefGrooveMm: number;
}

/**
 * PerimeterGuideSystem:
 * Builds a stepped tongue-and-groove (machihembrado) seating interface between the base plate
 * and the body's rear rim, including:
 * - 45° chamfered lead-in ramp on the body's inner reception shoulder (self-centering entry)
 * - Micro-clearance relief groove at the shoulder root (absorbs elephant foot & seam blobs)
 * - Controlled lateral & axial guide clearances
 */
export function planPerimeterGuide(
  wasm: ManifoldToplevel,
  letterCS: CrossSection,
  outerRimThicknessMm: number,
  activeClearanceMm: number,
  params: CorporeoParams
): PerimeterGuideResult {
  if (!params.guideEnabled || outerRimThicknessMm < 0.7) {
    return {
      bodyChamferCutSolids: [],
      baseChamferAddOrCutSolids: [],
      guideHighlightSolid: null,
      outerRimThicknessMm,
      actualGuideDepthMm: 0,
      reliefGrooveMm: 0,
    };
  }

  const bodyChamferCutSolids: Manifold[] = [];
  const baseChamferAddOrCutSolids: Manifold[] = [];
  const highlightParts: Manifold[] = [];

  const maxChamfer = Math.max(0.25, Math.min(outerRimThicknessMm * 0.48, params.baseThicknessMm * 0.42));
  const chamfer = Math.min(maxChamfer, Math.max(0.25, params.guideChamferMm));
  const relief = Math.min(0.45, Math.max(0, params.guideReliefGrooveMm));

  // Inner boundary of the body's back reception rim
  const rimInnerCS = safeOffset(letterCS, -outerRimThicknessMm, params.curveResolution, 0.02);
  const rimPolys = rimInnerCS.toPolygons();

  // Signed area check to know outer vs counterform holes
  const signedArea = (poly: Array<[number, number]>) => {
    let a = 0;
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i];
      const q = poly[(i + 1) % poly.length];
      a += p[0] * q[1] - q[0] * p[1];
    }
    return a * 0.5;
  };

  for (const poly of rimPolys) {
    if (poly.length < 3 || poly.length > 260) continue;
    const isHole = signedArea(poly) < 0;

    // 1. Rear lead-in chamfer cut on body rim at Z = 0 (guides base inward cleanly)
    const leadInProfile: Array<[number, number]> = [
      [-0.3, -0.05],
      [chamfer, -0.05],
      [-0.3, chamfer + 0.15],
    ];
    const leadInCut = sweepClosedLoopProfile(wasm, poly, leadInProfile, isHole);
    if (leadInCut) {
      bodyChamferCutSolids.push(leadInCut);
      highlightParts.push(leadInCut.translate([0, 0, 0]));
    }

    // 2. Micro-clearance relief groove at inner corner Z = baseThickness (evacuates seam blobs / elephant foot)
    if (relief >= 0.15) {
      const rDepth = Math.min(relief, outerRimThicknessMm * 0.3);
      const grooveProfile: Array<[number, number]> = [
        [-0.25, params.baseThicknessMm - rDepth],
        [rDepth, params.baseThicknessMm - rDepth],
        [rDepth, params.baseThicknessMm + rDepth * 0.8],
        [-0.25, params.baseThicknessMm + rDepth * 0.8],
      ];
      const grooveCut = sweepClosedLoopProfile(wasm, poly, grooveProfile, isHole);
      if (grooveCut) {
        bodyChamferCutSolids.push(grooveCut);
        highlightParts.push(grooveCut.translate([0, 0, 0]));
      }
    }
  }

  // Highlight band representing the centering wall surface
  const plateCS = safeOffset(
    letterCS,
    -(outerRimThicknessMm + activeClearanceMm),
    params.curveResolution,
    0.02
  );
  if (!rimInnerCS.isEmpty() && !plateCS.isEmpty()) {
    const bandCross = rimInnerCS.subtract(plateCS);
    if (!bandCross.isEmpty()) {
      const bandSolid = bandCross.extrude(Math.max(0.4, params.baseThicknessMm));
      highlightParts.push(bandSolid);
      bandCross.delete();
    }
  }

  rimInnerCS.delete();
  plateCS.delete();

  let guideHighlightSolid: Manifold | null = null;
  if (highlightParts.length > 0) {
    try {
      guideHighlightSolid = wasm.Manifold.union(highlightParts);
    } catch {
      guideHighlightSolid = null;
    }
    for (const h of highlightParts) h.delete();
  }

  return {
    bodyChamferCutSolids,
    baseChamferAddOrCutSolids,
    guideHighlightSolid,
    outerRimThicknessMm,
    actualGuideDepthMm: Math.max(0.8, params.guideDepthMm),
    reliefGrooveMm: relief,
  };
}
