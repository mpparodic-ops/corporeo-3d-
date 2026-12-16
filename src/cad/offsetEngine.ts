import type { CrossSection, ManifoldToplevel } from 'manifold-3d';
import type { Vec2 } from '../types/corporeo';

/**
 * Builds a clean, non-self-intersecting CrossSection from closed 2D contours using even-odd fill.
 */
export function buildLetterCrossSection(wasm: ManifoldToplevel, polygons: Vec2[][]): CrossSection {
  const cs = wasm.CrossSection.evenOdd(polygons);
  const cleaned = cs.simplify(0.01);
  cs.delete();
  return cleaned;
}

/**
 * Offsets a CrossSection in 2D with rounded corners and cleans collinear micro-segments.
 */
export function safeOffset(
  cs: CrossSection,
  delta: number,
  curveResolution: number,
  simplifyTol = 0.015
): CrossSection {
  if (Math.abs(delta) < 1e-6) {
    return cs.simplify(simplifyTol);
  }
  const offsetCs = cs.offset(delta, 'Round', 2, Math.max(12, curveResolution));
  const simplified = offsetCs.simplify(simplifyTol);
  offsetCs.delete();
  return simplified;
}

/**
 * Computes total perimeter length across all contours of a CrossSection.
 */
export function computeCrossSectionPerimeter(cs: CrossSection): number {
  const polys = cs.toPolygons();
  let total = 0;
  for (const poly of polys) {
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % poly.length];
      total += Math.hypot(b[0] - a[0], b[1] - a[1]);
    }
  }
  return total;
}

export interface ContourSamplePoint {
  point: Vec2;
  tangent: Vec2;
  inwardNormal: Vec2; // points into the solid when contour is CCW, or into cavity when CW
  contourIndex: number;
  arcLength: number;
}

/**
 * Samples points at uniform arc-length intervals along a CrossSection's boundaries.
 * Because CrossSection contours follow CCW for outer boundaries and CW for holes,
 * the left-hand normal (-ty, tx) points INWARD into the filled CrossSection region!
 */
export function sampleCrossSectionBoundary(
  cs: CrossSection,
  spacingMm: number
): ContourSamplePoint[] {
  const polys = cs.toPolygons();
  const samples: ContourSamplePoint[] = [];
  const step = Math.max(5, spacingMm);

  for (let cIdx = 0; cIdx < polys.length; cIdx++) {
    const poly = polys[cIdx];
    if (poly.length < 3) continue;

    // Compute total contour length
    let contourLen = 0;
    const segLens: number[] = [];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % poly.length];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      segLens.push(l);
      contourLen += l;
    }

    if (contourLen < step * 0.6) continue;

    const count = Math.max(1, Math.floor(contourLen / step));
    const exactStep = contourLen / count;

    let targetDist = exactStep * 0.5;
    let accum = 0;
    let segIdx = 0;

    for (let k = 0; k < count; k++) {
      while (segIdx < poly.length - 1 && accum + segLens[segIdx] < targetDist) {
        accum += segLens[segIdx];
        segIdx++;
      }

      const a = poly[segIdx];
      const b = poly[(segIdx + 1) % poly.length];
      const segLen = Math.max(1e-9, segLens[segIdx]);
      const t = Math.min(1, Math.max(0, (targetDist - accum) / segLen));

      const px = a[0] + (b[0] - a[0]) * t;
      const py = a[1] + (b[1] - a[1]) * t;
      const tx = (b[0] - a[0]) / segLen;
      const ty = (b[1] - a[1]) / segLen;

      // Left normal (-ty, tx) points into the CrossSection interior
      samples.push({
        point: [px, py],
        tangent: [tx, ty],
        inwardNormal: [-ty, tx],
        contourIndex: cIdx,
        arcLength: targetDist,
      });

      targetDist += exactStep;
    }
  }

  return samples;
}
