import type { CrossSection, Manifold, ManifoldToplevel } from 'manifold-3d';
import type { PrintMaterial, Vec2 } from '../types/corporeo';
import { MATERIAL_SNAP_PROFILES } from '../types/defaults';

export interface CurveStation {
  point: Vec2;
  normal: Vec2; // pointing outward from interior toward outer letter contour
  tangent: Vec2;
}

export interface ContourSliceCandidate {
  contourIndex: number;
  isCounterform: boolean;
  centerArc: number;
  contourLength: number;
  center: Vec2;
  normal: Vec2; // pointing outward toward letter wall
  tangent: Vec2;
  distToNearestCornerMm: number;
  minCurvatureRadiusMm: number;
  maxDeviationFromChordMm: number;
  stations: CurveStation[];
}

/**
 * Computes maximum bending strain (%) at the root of a uniform cantilever snap-fit beam:
 *   eps_max = 1.5 * deflection * thickness / length^2
 */
export function computeCantileverStrainPercent(
  deflectionMm: number,
  thicknessMm: number,
  lengthMm: number
): number {
  const safeLen = Math.max(0.5, lengthMm);
  return ((1.5 * Math.max(0, deflectionMm) * Math.max(0.1, thicknessMm)) / (safeLen * safeLen)) * 100;
}

export function getMaterialAllowableStrain(material: PrintMaterial): {
  allowable: number;
  fracture: number;
  fatigueRisk: 'alto' | 'medio' | 'bajo';
} {
  const p = MATERIAL_SNAP_PROFILES[material];
  return {
    allowable: p.allowableStrainPercent,
    fracture: p.fractureStrainPercent,
    fatigueRisk: p.fatigueRisk,
  };
}

function signedAreaPoly(poly: Vec2[]): number {
  let a = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i];
    const q = poly[(i + 1) % poly.length];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a * 0.5;
}

function wrapDist(a: number, b: number, len: number): number {
  const d = Math.abs(a - b) % len;
  return Math.min(d, len - d);
}

/**
 * Extracts dense, corner-aware candidate slices along a CrossSection boundary.
 * In Manifold CrossSection:
 *  - Outer boundaries are CCW (area > 0), so outward normal (pointing out of filled region) is (+ty, -tx).
 *  - Holes/counterforms are CW (area < 0), and (+ty, -tx) ALSO points out of the filled region (into the body wall around the hole)!
 * Wait: verify! For a CW hole in a CCW outer contour, the filled region is OUTSIDE the hole;
 * walking CW along the hole boundary, the interior of the filled region is on the LEFT (-ty, tx),
 * and the hole void is on the RIGHT (+ty, -tx).
 * Let's be explicit and verify using signed area & winding!
 */
export function extractContourCandidates(
  cs: CrossSection,
  sliceWidthMm: number,
  sampleStepMm = 3.0
): ContourSliceCandidate[] {
  const polys = cs.toPolygons();
  const candidates: ContourSliceCandidate[] = [];

  for (let cIdx = 0; cIdx < polys.length; cIdx++) {
    const poly = polys[cIdx];
    const n = poly.length;
    if (n < 3) continue;

    const sArea = signedAreaPoly(poly);
    // In CrossSection: CCW (sArea > 0) = filled region outer boundary; CW (sArea < 0) = hole inside filled region.
    //Wait: if cs is `flangeOuterCS` (which represents the interior cavity boundary!),
    //   - Outer boundary is CCW (sArea > 0): interior of cavity is on LEFT (-ty, tx); wall is on RIGHT (+ty, -tx).
    //   - Counterform island inside cavity is CW (sArea < 0): cavity is on LEFT (-ty, tx); counterform wall is on RIGHT (+ty, -tx).
    // In BOTH cases, (+ty, -tx) points OUT of the CrossSection toward the surrounding wall!
    const isCounterform = sArea < 0;

    // Precompute segment lengths & cumulative arc lengths
    const segLens: number[] = new Array(n);
    const cumArc: number[] = new Array(n + 1);
    cumArc[0] = 0;
    for (let i = 0; i < n; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % n];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      segLens[i] = len;
      cumArc[i + 1] = cumArc[i] + len;
    }
    const totalLen = cumArc[n];
    if (totalLen < Math.max(sliceWidthMm + 2, 6)) continue;

    // Identify sharp corners (turn angle > 26 deg)
    const cornerArcs: number[] = [];
    for (let i = 0; i < n; i++) {
      const prev = poly[(i - 1 + n) % n];
      const curr = poly[i];
      const next = poly[(i + 1) % n];
      const v1x = curr[0] - prev[0];
      const v1y = curr[1] - prev[1];
      const v2x = next[0] - curr[0];
      const v2y = next[1] - curr[1];
      const l1 = Math.hypot(v1x, v1y);
      const l2 = Math.hypot(v2x, v2y);
      if (l1 < 1e-6 || l2 < 1e-6) continue;
      const dot = Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / (l1 * l2)));
      const angleDeg = (Math.acos(dot) * 180) / Math.PI;
      if (angleDeg > 26) {
        cornerArcs.push(cumArc[i]);
      }
    }

    const pointAndNormalAtArc = (arcRaw: number): CurveStation => {
      const arc = ((arcRaw % totalLen) + totalLen) % totalLen;
      let lo = 0;
      let hi = n - 1;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (cumArc[mid] <= arc) lo = mid;
        else hi = mid - 1;
      }
      const segIdx = lo;
      const a = poly[segIdx];
      const b = poly[(segIdx + 1) % n];
      const len = Math.max(1e-9, segLens[segIdx]);
      const t = Math.min(1, Math.max(0, (arc - cumArc[segIdx]) / len));
      const tx = (b[0] - a[0]) / len;
      const ty = (b[1] - a[1]) / len;
      return {
        point: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t],
        tangent: [tx, ty],
        normal: [ty, -tx], // right-hand normal = outward from CrossSection into surrounding wall
      };
    };

    const step = Math.max(2.0, sampleStepMm);
    const numSamples = Math.max(4, Math.floor(totalLen / step));
    const halfW = sliceWidthMm * 0.5;
    const stationCount = 7;

    for (let k = 0; k < numSamples; k++) {
      const centerArc = ((k + 0.5) / numSamples) * totalLen;

      // Distance from edges of slice [centerArc - halfW, centerArc + halfW] to nearest sharp corner
      let minCornerDist = Infinity;
      for (const ca of cornerArcs) {
        const dCenter = wrapDist(centerArc, ca, totalLen);
        const dEdge = dCenter - halfW;
        if (dEdge < minCornerDist) minCornerDist = dEdge;
      }
      if (cornerArcs.length === 0) {
        minCornerDist = totalLen * 0.5;
      }

      // Sample stations across [-halfW, +halfW]
      const stations: CurveStation[] = [];
      for (let j = 0; j < stationCount; j++) {
        const u = j / (stationCount - 1) - 0.5;
        stations.push(pointAndNormalAtArc(centerArc + u * sliceWidthMm));
      }

      // Smooth interior normals slightly across adjacent stations to avoid micro-facet kinks
      const smoothed: CurveStation[] = stations.map((st, idx) => {
        if (idx === 0 || idx === stations.length - 1) return st;
        const prev = stations[idx - 1];
        const next = stations[idx + 1];
        const nx = prev.normal[0] * 0.2 + st.normal[0] * 0.6 + next.normal[0] * 0.2;
        const ny = prev.normal[1] * 0.2 + st.normal[1] * 0.6 + next.normal[1] * 0.2;
        const nl = Math.hypot(nx, ny) || 1;
        return {
          point: st.point,
          tangent: st.tangent,
          normal: [nx / nl, ny / nl],
        };
      });

      const mid = smoothed[Math.floor(stationCount / 2)];
      const first = smoothed[0];
      const last = smoothed[smoothed.length - 1];

      // Measure total angular change & curvature radius
      let totalTurnRad = 0;
      for (let j = 0; j < smoothed.length - 1; j++) {
        const n1 = smoothed[j].normal;
        const n2 = smoothed[j + 1].normal;
        const dot = Math.max(-1, Math.min(1, n1[0] * n2[0] + n1[1] * n2[1]));
        totalTurnRad += Math.acos(dot);
      }
      const minCurvatureRadiusMm =
        totalTurnRad > 0.02 ? sliceWidthMm / totalTurnRad : 10000;

      // Chord deviation of midpoint
      const chordDx = last.point[0] - first.point[0];
      const chordDy = last.point[1] - first.point[1];
      const chordLen = Math.hypot(chordDx, chordDy) || 1;
      const dev =
        Math.abs(
          (mid.point[0] - first.point[0]) * chordDy - (mid.point[1] - first.point[1]) * chordDx
        ) / chordLen;

      candidates.push({
        contourIndex: cIdx,
        isCounterform,
        centerArc,
        contourLength: totalLen,
        center: mid.point,
        normal: mid.normal,
        tangent: mid.tangent,
        distToNearestCornerMm: minCornerDist,
        minCurvatureRadiusMm,
        maxDeviationFromChordMm: dev,
        stations: smoothed,
      });
    }
  }

  return candidates;
}

/**
 * Simple ear-clipping 2D polygon triangulator for small (r, z) end-cap profiles (5-12 vertices).
 * Returns triangle index triples referencing vertices [0 .. pts.length - 1].
 */
function triangulateSimple2D(pts: Array<[number, number]>): Array<[number, number, number]> {
  const n = pts.length;
  if (n < 3) return [];
  if (n === 3) return [[0, 1, 2]];

  // Ensure CCW order on index list
  let area = 0;
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    area += a[0] * b[1] - b[0] * a[1];
  }
  const idx = Array.from({ length: n }, (_, i) => i);
  if (area < 0) idx.reverse();

  const tris: Array<[number, number, number]> = [];
  const cross = (a: [number, number], b: [number, number], c: [number, number]) =>
    (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

  const pointInTri = (
    p: [number, number],
    a: [number, number],
    b: [number, number],
    c: [number, number]
  ) => {
    const c1 = cross(a, b, p);
    const c2 = cross(b, c, p);
    const c3 = cross(c, a, p);
    return c1 >= -1e-7 && c2 >= -1e-7 && c3 >= -1e-7;
  };

  let guard = 0;
  while (idx.length > 3 && guard < 200) {
    guard++;
    let earFound = false;
    for (let i = 0; i < idx.length; i++) {
      const i0 = idx[(i - 1 + idx.length) % idx.length];
      const i1 = idx[i];
      const i2 = idx[(i + 1) % idx.length];
      const a = pts[i0];
      const b = pts[i1];
      const c = pts[i2];
      if (cross(a, b, c) <= 1e-8) continue;

      let contains = false;
      for (let j = 0; j < idx.length; j++) {
        const ij = idx[j];
        if (ij === i0 || ij === i1 || ij === i2) continue;
        if (pointInTri(pts[ij], a, b, c)) {
          contains = true;
          break;
        }
      }
      if (!contains) {
        tris.push([i0, i1, i2]);
        idx.splice(i, 1);
        earFound = true;
        break;
      }
    }
    if (!earFound) break;
  }
  if (idx.length === 3) {
    tris.push([idx[0], idx[1], idx[2]]);
  }
  return tris;
}

/**
 * Sweeps a closed 2D cross-section profile `profileRZ` (in [radialOffsetFromBoundary, zHeight])
 * along a sequence of XY curve stations to build a watertight Manifold solid.
 * Automatically verifies orientation (positive signed volume) and manifoldness.
 */
export function sweepProfileAlongCurve(
  wasm: ManifoldToplevel,
  stations: CurveStation[],
  profileRZInput: Array<[number, number]>
): Manifold | null {
  const m = stations.length;
  const pCount = profileRZInput.length;
  if (m < 2 || pCount < 3) return null;

  // Normalize profileRZ to CCW so cap boundary edges always run j -> (j+1)%pCount
  let area = 0;
  for (let i = 0; i < pCount; i++) {
    const a = profileRZInput[i];
    const b = profileRZInput[(i + 1) % pCount];
    area += a[0] * b[1] - b[0] * a[1];
  }
  const profileRZ = area < 0 ? [...profileRZInput].reverse() : profileRZInput;

  const totalVerts = m * pCount;
  const vertProperties = new Float32Array(totalVerts * 3);

  for (let s = 0; s < m; s++) {
    const st = stations[s];
    for (let j = 0; j < pCount; j++) {
      const [r, z] = profileRZ[j];
      const idx = (s * pCount + j) * 3;
      vertProperties[idx] = st.point[0] + st.normal[0] * r;
      vertProperties[idx + 1] = st.point[1] + st.normal[1] * r;
      vertProperties[idx + 2] = z;
    }
  }

  const triList: number[] = [];

  // Side quads: at s=0 boundary edge is v01 -> v00; at s=m-1 boundary edge is v10 -> v11
  for (let s = 0; s < m - 1; s++) {
    for (let j = 0; j < pCount; j++) {
      const jNext = (j + 1) % pCount;
      const v00 = s * pCount + j;
      const v01 = s * pCount + jNext;
      const v10 = (s + 1) * pCount + j;
      const v11 = (s + 1) * pCount + jNext;
      triList.push(v00, v10, v11);
      triList.push(v00, v11, v01);
    }
  }

  // End caps
  const capTris = triangulateSimple2D(profileRZ);
  if (capTris.length === 0) return null;

  // Start cap (s = 0): boundary edge a -> b opposes side quad v01 -> v00
  for (const [a, b, c] of capTris) {
    triList.push(a, b, c);
  }
  // End cap (s = m - 1): boundary edge b -> a opposes side quad v10 -> v11
  const lastBase = (m - 1) * pCount;
  for (const [a, b, c] of capTris) {
    triList.push(lastBase + a, lastBase + c, lastBase + b);
  }

  // Check signed volume to guarantee outward-facing CCW triangles regardless of curve orientation
  let signedVol6 = 0;
  for (let t = 0; t < triList.length; t += 3) {
    const i0 = triList[t] * 3;
    const i1 = triList[t + 1] * 3;
    const i2 = triList[t + 2] * 3;
    const ax = vertProperties[i0],
      ay = vertProperties[i0 + 1],
      az = vertProperties[i0 + 2];
    const bx = vertProperties[i1],
      by = vertProperties[i1 + 1],
      bz = vertProperties[i1 + 2];
    const cx = vertProperties[i2],
      cy = vertProperties[i2 + 1],
      cz = vertProperties[i2 + 2];
    signedVol6 +=
      ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx);
  }

  if (Math.abs(signedVol6) < 1e-6) return null;
  if (signedVol6 < 0) {
    for (let t = 0; t < triList.length; t += 3) {
      const tmp = triList[t + 1];
      triList[t + 1] = triList[t + 2];
      triList[t + 2] = tmp;
    }
  }

  try {
    const mesh = new wasm.Mesh({
      numProp: 3,
      vertProperties,
      triVerts: new Uint32Array(triList),
    });
    const solid = new wasm.Manifold(mesh);
    if (solid.status() !== 'NoError' || solid.isEmpty() || solid.volume() <= 0) {
      solid.delete();
      return null;
    }
    return solid;
  } catch {
    return null;
  }
}
