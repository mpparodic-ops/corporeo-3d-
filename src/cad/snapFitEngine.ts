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
 * Legacy uniform cantilever strain estimate (%) kept for compatibility.
 * For full FDM engineering evaluation with taper, fillet Kt, anisotropy, and derating,
 * use `evaluateCantileverMechanics` in `./materialProfiles.ts`.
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

/**
 * Extends a curved station strip tangentially on both ends by `extraEachSideMm`
 * so pockets and relief slots share the EXACT same curved reference frame as the tab.
 * This completely eliminates subtle tangential center drift on tight curves!
 */
export function extendStationsTangentially(
  stations: CurveStation[],
  extraEachSideMm: number
): CurveStation[] {
  if (stations.length < 2 || extraEachSideMm <= 1e-4) return stations;
  const first = stations[0];
  const last = stations[stations.length - 1];

  const extStart: CurveStation = {
    point: [
      first.point[0] - first.tangent[0] * extraEachSideMm,
      first.point[1] - first.tangent[1] * extraEachSideMm,
    ],
    normal: first.normal,
    tangent: first.tangent,
  };
  const extEnd: CurveStation = {
    point: [
      last.point[0] + last.tangent[0] * extraEachSideMm,
      last.point[1] + last.tangent[1] * extraEachSideMm,
    ],
    normal: last.normal,
    tangent: last.tangent,
  };
  return [extStart, ...stations, extEnd];
}

/**
 * Builds a tapered cantilever snap-fit beam profile in (r, Z) coordinates:
 * - Wider reinforced root (`rootThick`) with stepped fillet transition (`filletH`)
 * - Gradual linear taper down to flexible neck (`tipThick`) to distribute bending stress
 * - Defined retention shoulder at `releaseAngleDeg`
 * - Smooth lead-in entry ramp at `entryAngleDeg`
 */
export function buildTaperedSnapTabProfile(opts: {
  zRoot: number;
  tabLen: number;
  tipThick: number;
  taperRatio: number;
  filletH: number;
  hookH: number;
  entryAngleDeg: number;
  releaseAngleDeg: number;
}): {
  profile: Array<[number, number]>;
  rootThick: number;
  zCatchBot: number;
  zPeakBot: number;
  zPeakTop: number;
  zTip: number;
  effectiveCantileverLen: number;
} {
  const { zRoot, tabLen, tipThick, hookH, entryAngleDeg, releaseAngleDeg } = opts;
  const taper = Math.max(1.0, Math.min(1.85, opts.taperRatio));
  const rootThick = tipThick * taper;
  const filletH = Math.max(0.2, Math.min(tabLen * 0.25, opts.filletH));

  const zTip = zRoot + tabLen;
  const entryRunZ = Math.min(tabLen * 0.4, hookH / Math.tan((entryAngleDeg * Math.PI) / 180));
  const plateauZ = 0.55;
  const releaseRunZ = Math.min(tabLen * 0.35, hookH / Math.tan((releaseAngleDeg * Math.PI) / 180));

  const zPeakTop = zTip - entryRunZ;
  const zPeakBot = Math.max(zRoot + filletH + 0.8, zPeakTop - plateauZ);
  const zCatchBot = Math.max(zRoot + filletH + 0.3, zPeakBot - releaseRunZ);

  // Two-stepped root fillet transition into the base plate (eliminates sharp 90° stress riser)
  const filletMidZ = zRoot + filletH * 0.45;
  const filletTopZ = zRoot + filletH;
  const filletBaseExtra = Math.max(0.2, filletH * 0.32);

  // Slight penetration (-0.18 mm) into base plate for watertight Manifold union
  const profile: Array<[number, number]> = [
    [-(rootThick + filletBaseExtra), zRoot - 0.18],
    [0, zRoot - 0.18],
    [0, zCatchBot],
    [hookH, zPeakBot],
    [hookH, zPeakTop],
    [0, zTip],
    [-tipThick, zTip],
    [-tipThick, zPeakBot],
    [-rootThick, filletTopZ],
    [-(rootThick + filletBaseExtra * 0.38), filletMidZ],
  ];

  // Effective flexible length measured from middle of fillet transition to catch land
  const effectiveCantileverLen = Math.max(2.0, zPeakBot - (zRoot + filletH * 0.35));

  return {
    profile,
    rootThick,
    zCatchBot,
    zPeakBot,
    zPeakTop,
    zTip,
    effectiveCantileverLen,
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
    const isCounterform = sArea < 0;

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

      let minCornerDist = Infinity;
      for (const ca of cornerArcs) {
        const dCenter = wrapDist(centerArc, ca, totalLen);
        const dEdge = dCenter - halfW;
        if (dEdge < minCornerDist) minCornerDist = dEdge;
      }
      if (cornerArcs.length === 0) {
        minCornerDist = totalLen * 0.5;
      }

      const stations: CurveStation[] = [];
      for (let j = 0; j < stationCount; j++) {
        const u = j / (stationCount - 1) - 0.5;
        stations.push(pointAndNormalAtArc(centerArc + u * sliceWidthMm));
      }

      // Smooth interior normals across adjacent stations to avoid micro-facet kinks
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

      let totalTurnRad = 0;
      for (let j = 0; j < smoothed.length - 1; j++) {
        const n1 = smoothed[j].normal;
        const n2 = smoothed[j + 1].normal;
        const dot = Math.max(-1, Math.min(1, n1[0] * n2[0] + n1[1] * n2[1]));
        totalTurnRad += Math.acos(dot);
      }
      const minCurvatureRadiusMm =
        totalTurnRad > 0.02 ? sliceWidthMm / totalTurnRad : 10000;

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
 * Simple ear-clipping 2D polygon triangulator for small (r, z) end-cap profiles (3-16 vertices).
 */
function triangulateSimple2D(pts: Array<[number, number]>): Array<[number, number, number]> {
  const n = pts.length;
  if (n < 3) return [];
  if (n === 3) return [[0, 1, 2]];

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
  while (idx.length > 3 && guard < 240) {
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
 */
export function sweepProfileAlongCurve(
  wasm: ManifoldToplevel,
  stations: CurveStation[],
  profileRZInput: Array<[number, number]>
): Manifold | null {
  const m = stations.length;
  const pCount = profileRZInput.length;
  if (m < 2 || pCount < 3) return null;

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

  const capTris = triangulateSimple2D(profileRZ);
  if (capTris.length === 0) return null;

  for (const [a, b, c] of capTris) {
    triList.push(a, b, c);
  }
  const lastBase = (m - 1) * pCount;
  for (const [a, b, c] of capTris) {
    triList.push(lastBase + a, lastBase + c, lastBase + b);
  }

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

/**
 * Sweeps a closed 2D profile (r, Z) around an ENTIRE closed polygon loop (e.g., for stepped
 * perimeter guide chamfers, gasket channels, or light-blocking lap lips).
 */
export function sweepClosedLoopProfile(
  wasm: ManifoldToplevel,
  poly: Vec2[],
  profileRZInput: Array<[number, number]>,
  isCounterformHole = false
): Manifold | null {
  const n = poly.length;
  const pCount = profileRZInput.length;
  if (n < 3 || pCount < 3) return null;

  // Ensure CCW winding for outer, CW for counterform holes
  const sArea = signedAreaPoly(poly);
  const pts =
    (isCounterformHole && sArea > 0) || (!isCounterformHole && sArea < 0)
      ? [...poly].reverse()
      : poly;

  let pArea = 0;
  for (let i = 0; i < pCount; i++) {
    const a = profileRZInput[i];
    const b = profileRZInput[(i + 1) % pCount];
    pArea += a[0] * b[1] - b[0] * a[1];
  }
  const profileRZ = pArea < 0 ? [...profileRZInput].reverse() : profileRZInput;

  // Compute mitered vertex normals so corners don't pinch or self-intersect
  const vertProperties = new Float32Array(n * pCount * 3);
  for (let i = 0; i < n; i++) {
    const prev = pts[(i - 1 + n) % n];
    const curr = pts[i];
    const next = pts[(i + 1) % n];

    const dx1 = curr[0] - prev[0];
    const dy1 = curr[1] - prev[1];
    const l1 = Math.hypot(dx1, dy1) || 1;
    const n1x = dy1 / l1;
    const n1y = -dx1 / l1;

    const dx2 = next[0] - curr[0];
    const dy2 = next[1] - curr[1];
    const l2 = Math.hypot(dx2, dy2) || 1;
    const n2x = dy2 / l2;
    const n2y = -dx2 / l2;

    let bx = n1x + n2x;
    let by = n1y + n2y;
    const bl = Math.hypot(bx, by);
    let scale = 1.0;
    if (bl > 1e-4) {
      bx /= bl;
      by /= bl;
      const dot = Math.max(0.42, bx * n1x + by * n1y); // clamp sharp miter spikes
      scale = Math.min(2.2, 1 / dot);
    } else {
      bx = n1x;
      by = n1y;
    }

    for (let j = 0; j < pCount; j++) {
      const [r, z] = profileRZ[j];
      const idx = (i * pCount + j) * 3;
      vertProperties[idx] = curr[0] + bx * r * scale;
      vertProperties[idx + 1] = curr[1] + by * r * scale;
      vertProperties[idx + 2] = z;
    }
  }

  const triList: number[] = [];
  for (let i = 0; i < n; i++) {
    const iNext = (i + 1) % n;
    for (let j = 0; j < pCount; j++) {
      const jNext = (j + 1) % pCount;
      const v00 = i * pCount + j;
      const v01 = i * pCount + jNext;
      const v10 = iNext * pCount + j;
      const v11 = iNext * pCount + jNext;
      triList.push(v00, v10, v11);
      triList.push(v00, v11, v01);
    }
  }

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
