import * as THREE from 'three';
import type { Vec2 } from '../types/corporeo';
import type {
  QuadPoints,
  ReferenceRuler,
  SolvedCameraPose,
} from '../types/commercial';

/**
 * Pure linear-system solver (Gaussian elimination with partial pivoting) for Ax = b.
 * Returns null when matrix is singular or ill-conditioned.
 */
function solveLinearSystem(A: number[][], b: number[]): number[] | null {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxAbs = Math.abs(M[col][col]);
    for (let r = col + 1; r < n; r++) {
      const v = Math.abs(M[r][col]);
      if (v > maxAbs) {
        maxAbs = v;
        pivotRow = r;
      }
    }
    if (maxAbs < 1e-12) return null;
    if (pivotRow !== col) {
      const tmp = M[col];
      M[col] = M[pivotRow];
      M[pivotRow] = tmp;
    }

    const pivot = M[col][col];
    for (let j = col; j <= n; j++) M[col][j] /= pivot;

    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = M[r][col];
      for (let j = col; j <= n; j++) M[r][j] -= factor * M[col][j];
    }
  }

  return M.map((row) => row[n]);
}

/**
 * Computes a 3x3 planar homography H (row-major length 9, h[8] = 1) mapping src[i] -> dst[i].
 */
export function computeHomography(
  src: [Vec2, Vec2, Vec2, Vec2],
  dst: [Vec2, Vec2, Vec2, Vec2]
): number[] | null {
  const A: number[][] = [];
  const b: number[] = [];

  for (let i = 0; i < 4; i++) {
    const [x, y] = src[i];
    const [u, v] = dst[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]);
    b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]);
    b.push(v);
  }

  const h = solveLinearSystem(A, b);
  if (!h) return null;
  return [h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7], 1];
}

export function applyHomography(H: number[], pt: Vec2): Vec2 {
  const w = H[6] * pt[0] + H[7] * pt[1] + H[8];
  if (Math.abs(w) < 1e-12) return [pt[0], pt[1]];
  return [
    (H[0] * pt[0] + H[1] * pt[1] + H[2]) / w,
    (H[3] * pt[0] + H[4] * pt[1] + H[5]) / w,
  ];
}

export function invert3x3(m: number[]): number[] | null {
  const [a, b, c, d, e, f, g, h, i] = m;
  const A = e * i - f * h;
  const B = -(d * i - f * g);
  const C = d * h - e * g;
  const D = -(b * i - c * h);
  const E = a * i - c * g;
  const F = -(a * h - b * g);
  const G = b * f - c * e;
  const H = -(a * f - c * d);
  const I = a * e - b * d;
  const det = a * A + b * B + c * C;
  if (Math.abs(det) < 1e-12) return null;
  const inv = 1 / det;
  return [A * inv, D * inv, G * inv, B * inv, E * inv, H * inv, C * inv, F * inv, I * inv];
}

/**
 * Checks whether a 4-point polygon in image coordinates is strictly convex and non-degenerate.
 */
export function isQuadConvex(quad: QuadPoints): boolean {
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const a = quad[i];
    const b = quad[(i + 1) % 4];
    const c = quad[(i + 2) % 4];
    const cross = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    if (Math.abs(cross) < 1e-7) return false;
    const s = cross > 0 ? 1 : -1;
    if (sign === 0) sign = s;
    else if (s !== sign) return false;
  }
  return true;
}

export function computeQuadArea(quad: QuadPoints): number {
  let sum = 0;
  for (let i = 0; i < 4; i++) {
    const a = quad[i];
    const b = quad[(i + 1) % 4];
    sum += a[0] * b[1] - b[0] * a[1];
  }
  return Math.abs(sum) * 0.5;
}

/**
 * Estimates the natural width/height aspect ratio of the physical plane represented
 * by a perspective quad given photo dimensions and vertical FOV.
 */
export function estimateQuadAspectRatio(
  quad: QuadPoints,
  imgWidth: number,
  imgHeight: number,
  fovDeg = 38
): number {
  const f = (imgHeight * 0.5) / Math.tan(THREE.MathUtils.degToRad(Math.max(18, Math.min(85, fovDeg))) * 0.5);
  const cx = imgWidth * 0.5;
  const cy = imgHeight * 0.5;
  const toVec = (p: Vec2) => new THREE.Vector3(p[0] * imgWidth - cx, -(p[1] * imgHeight - cy), -f);

  const m1 = toVec(quad[0]);
  const m2 = toVec(quad[1]);
  const m3 = toVec(quad[2]);
  const m4 = toVec(quad[3]);

  // Zhang's vanishing-point aspect-ratio formula using diagonals/edges
  const k2 = m1.clone().cross(m4).dot(m3) / (m2.clone().cross(m4).dot(m3) || 1e-9);
  const k3 = m1.clone().cross(m4).dot(m2) / (m3.clone().cross(m4).dot(m2) || 1e-9);
  const n2 = m2.clone().multiplyScalar(k2).sub(m1);
  const n3 = m3.clone().multiplyScalar(k3).sub(m1);

  if (Math.abs(n2.z) > 1e-6 && Math.abs(n3.z) > 1e-6 && isFinite(k2) && isFinite(k3)) {
    const ratioSq =
      -(n2.x * n3.x + n2.y * n3.y + n2.z * n3.z) > -1e9
        ? (n2.lengthSq()) / Math.max(1e-9, n3.lengthSq())
        : 1;
    const ratio = Math.sqrt(Math.max(0.08, Math.min(18, ratioSq)));
    if (isFinite(ratio) && ratio > 0.12 && ratio < 12) return ratio;
  }

  // Fallback to average edge ratio in pixels
  const px = (i: number, j: number) =>
    Math.hypot((quad[j][0] - quad[i][0]) * imgWidth, (quad[j][1] - quad[i][1]) * imgHeight);
  const wAvg = (px(0, 1) + px(3, 2)) * 0.5;
  const hAvg = (px(0, 3) + px(1, 2)) * 0.5;
  return Math.max(0.15, Math.min(10, wAvg / Math.max(1, hAvg)));
}

/**
 * Decomposes the 4-corner perspective quad of a physical plane (planeWidthMm x planeHeightMm)
 * into an exact Three.js camera pose (position + quaternion) viewing the sign centered at (0,0,0)
 * facing +Z. Letters keep their exact rigid 3D geometry — zero artificial 2D skewing!
 */
export function decomposeHomographyToCameraPose(
  quad: QuadPoints,
  imgWidth: number,
  imgHeight: number,
  planeWidthMm: number,
  planeHeightMm: number,
  fovDeg: number,
  manualAdjust?: { yawDeg?: number; pitchDeg?: number; rollDeg?: number }
): SolvedCameraPose {
  const safeW = Math.max(50, planeWidthMm);
  const safeH = Math.max(50, planeHeightMm);
  const safeFov = Math.max(20, Math.min(78, fovDeg));
  const convex = isQuadConvex(quad);

  const halfW = safeW * 0.5;
  const halfH = safeH * 0.5;

  // World plane corners (sign plane Z=0, +X right, +Y up): TL, TR, BR, BL
  const planeCorners: [Vec2, Vec2, Vec2, Vec2] = [
    [-halfW, halfH],
    [halfW, halfH],
    [halfW, -halfH],
    [-halfW, -halfH],
  ];

  // Image corners in centered camera pixel coords (+X right, +Y up)
  const cx = imgWidth * 0.5;
  const cy = imgHeight * 0.5;
  const imgCornersPx: [Vec2, Vec2, Vec2, Vec2] = [
    [quad[0][0] * imgWidth - cx, -(quad[0][1] * imgHeight - cy)],
    [quad[1][0] * imgWidth - cx, -(quad[1][1] * imgHeight - cy)],
    [quad[2][0] * imgWidth - cx, -(quad[2][1] * imgHeight - cy)],
    [quad[3][0] * imgWidth - cx, -(quad[3][1] * imgHeight - cy)],
  ];

  const H = computeHomography(planeCorners, imgCornersPx);
  if (!H || !convex) {
    return {
      valid: false,
      position: [0, 0, Math.max(safeW, safeH) * 2.2],
      quaternion: [0, 0, 0, 1],
      fovDeg: safeFov,
      planeWidthMm: safeW,
      planeHeightMm: safeH,
      meanReprojErrPx: 999,
      homography: H ?? [1, 0, 0, 0, 1, 0, 0, 0, 1],
      invHomography: [1, 0, 0, 0, 1, 0, 0, 0, 1],
      isConvex: convex,
      reason: !convex
        ? 'El área delimitada no es un cuadrilátero convexo válido. Ajustá las esquinas sin cruzar bordes.'
        : 'No se pudo resolver la matriz de homografía para estos puntos.',
    };
  }

  const invH = invert3x3(H) ?? [1, 0, 0, 0, 1, 0, 0, 0, 1];

  // Intrinsic focal length in pixels for vertical FOV (Three.js camera looks down -Z)
  const f = (imgHeight * 0.5) / Math.tan(THREE.MathUtils.degToRad(safeFov) * 0.5);

  // K^-1 * H columns in right-handed OpenGL/Three.js camera space:
  // u = -f * (Xc / Zc), v = -f * (Yc / Zc)  =>  Xc = u * (-Zc / f), Yc = v * (-Zc / f)
  // So with positive scale s = -Zc > 0: [Xc, Yc, Zc] = s * [u/f, v/f, -1]
  const c1 = new THREE.Vector3(H[0] / f, H[3] / f, -H[6]);
  const c2 = new THREE.Vector3(H[1] / f, H[4] / f, -H[7]);
  const ct = new THREE.Vector3(H[2] / f, H[5] / f, -H[8]);

  const len1 = c1.length();
  const len2 = c2.length();
  const scale = (len1 + len2) * 0.5;
  if (scale < 1e-8) {
    return {
      valid: false,
      position: [0, 0, safeW * 2.2],
      quaternion: [0, 0, 0, 1],
      fovDeg: safeFov,
      planeWidthMm: safeW,
      planeHeightMm: safeH,
      meanReprojErrPx: 999,
      homography: H,
      invHomography: invH,
      isConvex: convex,
      reason: 'Escala de homografía degenerada.',
    };
  }

  // Ensure plane lies in front of camera (negative camera-space Z)
  const sign = ct.z > 0 ? -1 : 1;
  let r1 = c1.clone().multiplyScalar(sign / len1);
  let r2 = c2.clone().multiplyScalar(sign / len2);
  const t = ct.clone().multiplyScalar(sign / scale);

  // Orthonormalize r1, r2 symmetrically via Gram-Schmidt & enforce right-handed R
  const bisectorSum = r1.clone().add(r2).normalize();
  const bisectorDiff = r1.clone().sub(r2).normalize();
  if (bisectorSum.lengthSq() > 0.1 && bisectorDiff.lengthSq() > 0.1) {
    const s2 = Math.SQRT1_2;
    r1 = bisectorSum.clone().multiplyScalar(s2).add(bisectorDiff.clone().multiplyScalar(s2)).normalize();
    r2 = bisectorSum.clone().multiplyScalar(s2).sub(bisectorDiff.clone().multiplyScalar(s2)).normalize();
  }
  const r3 = new THREE.Vector3().crossVectors(r1, r2).normalize();
  // Re-orthogonalize r2 = r3 x r1
  r2 = new THREE.Vector3().crossVectors(r3, r1).normalize();

  // R maps World(sign) -> Camera: p_cam = R * p_world + t
  // Therefore Camera in World(sign) is:
  //   R_cam_to_world = R^T
  //   pos_cam = -R^T * t
  const R = new THREE.Matrix4().makeBasis(r1, r2, r3);
  const Rinv = R.clone().transpose();
  const camPos = t.clone().negate().applyMatrix4(Rinv);

  // Ensure camera sits on the front (+Z) side of the signage plane
  if (camPos.z < 5) {
    camPos.z = Math.abs(camPos.z) + safeW * 0.4;
  }

  const camQuat = new THREE.Quaternion().setFromRotationMatrix(Rinv);

  // Apply optional subtle manual orientation correction in camera space
  const yaw = THREE.MathUtils.degToRad(manualAdjust?.yawDeg ?? 0);
  const pitch = THREE.MathUtils.degToRad(manualAdjust?.pitchDeg ?? 0);
  const roll = THREE.MathUtils.degToRad(manualAdjust?.rollDeg ?? 0);
  if (Math.abs(yaw) > 1e-5 || Math.abs(pitch) > 1e-5 || Math.abs(roll) > 1e-5) {
    const deltaQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, roll, 'YXZ'));
    camQuat.multiply(deltaQ);
  }

  // Measure actual reprojection error of the 4 plane corners through this orthonormalized Three.js camera
  const testCam = new THREE.PerspectiveCamera(safeFov, imgWidth / Math.max(1, imgHeight), 1, 200000);
  testCam.position.copy(camPos);
  testCam.quaternion.copy(camQuat);
  testCam.updateMatrixWorld(true);
  testCam.updateProjectionMatrix();

  let errSum = 0;
  for (let i = 0; i < 4; i++) {
    const pw = new THREE.Vector3(planeCorners[i][0], planeCorners[i][1], 0);
    pw.project(testCam);
    const pxU = (pw.x * 0.5 + 0.5) * imgWidth;
    const pxV = (-pw.y * 0.5 + 0.5) * imgHeight;
    const targetU = quad[i][0] * imgWidth;
    const targetV = quad[i][1] * imgHeight;
    errSum += Math.hypot(pxU - targetU, pxV - targetV);
  }
  const meanReprojErrPx = errSum * 0.25;

  return {
    valid: true,
    position: [camPos.x, camPos.y, camPos.z],
    quaternion: [camQuat.x, camQuat.y, camQuat.z, camQuat.w],
    fovDeg: safeFov,
    planeWidthMm: safeW,
    planeHeightMm: safeH,
    meanReprojErrPx,
    homography: H,
    invHomography: invH,
    isConvex: convex,
  };
}

/**
 * Calibrates the plane width/height in mm using a 2-point Reference Ruler visible
 * in the photograph projected onto the installation plane via inverse homography.
 */
export function calibrateScaleFromRuler(
  ruler: ReferenceRuler,
  quad: QuadPoints,
  imgWidth: number,
  imgHeight: number,
  currentWidthMm: number,
  currentHeightMm: number
): { widthMm: number; heightMm: number; scaleFactor: number } | null {
  if (ruler.realLengthMm <= 10 || !isQuadConvex(quad)) return null;
  const halfW = currentWidthMm * 0.5;
  const halfH = currentHeightMm * 0.5;
  const cx = imgWidth * 0.5;
  const cy = imgHeight * 0.5;

  const H = computeHomography(
    [
      [-halfW, halfH],
      [halfW, halfH],
      [halfW, -halfH],
      [-halfW, -halfH],
    ],
    [
      [quad[0][0] * imgWidth - cx, -(quad[0][1] * imgHeight - cy)],
      [quad[1][0] * imgWidth - cx, -(quad[1][1] * imgHeight - cy)],
      [quad[2][0] * imgWidth - cx, -(quad[2][1] * imgHeight - cy)],
      [quad[3][0] * imgWidth - cx, -(quad[3][1] * imgHeight - cy)],
    ]
  );
  if (!H) return null;
  const invH = invert3x3(H);
  if (!invH) return null;

  const a = applyHomography(invH, [ruler.p1[0] * imgWidth - cx, -(ruler.p1[1] * imgHeight - cy)]);
  const b = applyHomography(invH, [ruler.p2[0] * imgWidth - cx, -(ruler.p2[1] * imgHeight - cy)]);
  const measuredMm = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (!isFinite(measuredMm) || measuredMm < 1) return null;

  const factor = Math.max(0.1, Math.min(10, ruler.realLengthMm / measuredMm));
  return {
    widthMm: Math.round(currentWidthMm * factor),
    heightMm: Math.round(currentHeightMm * factor),
    scaleFactor: factor,
  };
}

/**
 * Generates normalized image points for an optional perspective-correct grid over the quad.
 */
export function buildHomographyGridLines(
  quad: QuadPoints,
  cols = 6,
  rows = 3
): Array<[Vec2, Vec2]> {
  const H = computeHomography(
    [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ],
    quad
  );
  if (!H) return [];
  const lines: Array<[Vec2, Vec2]> = [];
  for (let c = 1; c < cols; c++) {
    const u = c / cols;
    lines.push([applyHomography(H, [u, 0]), applyHomography(H, [u, 1])]);
  }
  for (let r = 1; r < rows; r++) {
    const v = r / rows;
    lines.push([applyHomography(H, [0, v]), applyHomography(H, [1, v])]);
  }
  return lines;
}

/**
 * Client-side assisted surface detection (Sobel gradient profile).
 * Proposes a high-contrast horizontal fascia/signage region in the upper-middle photo
 * that the user can ALWAYS freely refine manually.
 */
export function detectCandidateSignPlane(image: HTMLImageElement): QuadPoints {
  const w = 160;
  const h = Math.max(90, Math.round((image.naturalHeight / Math.max(1, image.naturalWidth)) * w));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return [
      [0.2, 0.24],
      [0.8, 0.24],
      [0.8, 0.44],
      [0.2, 0.44],
    ];
  }
  ctx.drawImage(image, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h).data;
  const lum = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    lum[i] = 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2];
  }

  // Row energy of horizontal edges (peaks at fascia top & bottom borders)
  const rowScore = new Float32Array(h);
  for (let y = 2; y < h - 2; y++) {
    let acc = 0;
    for (let x = Math.floor(w * 0.12); x < Math.floor(w * 0.88); x++) {
      const gy = Math.abs(lum[(y + 1) * w + x] - lum[(y - 1) * w + x]);
      acc += gy;
    }
    rowScore[y] = acc / (w * 0.76);
  }

  // Pick top border inside y in [10%..36%] and bottom border inside y in [top+14%..60%]
  let topY = Math.floor(h * 0.22);
  let bestTop = -1;
  for (let y = Math.floor(h * 0.1); y <= Math.floor(h * 0.36); y++) {
    if (rowScore[y] > bestTop) {
      bestTop = rowScore[y];
      topY = y;
    }
  }

  let botY = Math.min(Math.floor(h * 0.55), topY + Math.floor(h * 0.22));
  let bestBot = -1;
  for (let y = topY + Math.floor(h * 0.13); y <= Math.min(Math.floor(h * 0.62), topY + Math.floor(h * 0.34)); y++) {
    if (rowScore[y] > bestBot) {
      bestBot = rowScore[y];
      botY = y;
    }
  }

  // Column energy inside the detected horizontal band to find left/right fascia bounds
  const colScore = new Float32Array(w);
  for (let x = 2; x < w - 2; x++) {
    let acc = 0;
    for (let y = topY; y <= botY; y++) {
      const gx = Math.abs(lum[y * w + (x + 1)] - lum[y * w + (x - 1)]);
      acc += gx;
    }
    colScore[x] = acc / Math.max(1, botY - topY);
  }

  let leftX = Math.floor(w * 0.18);
  let bestL = -1;
  for (let x = Math.floor(w * 0.08); x <= Math.floor(w * 0.36); x++) {
    if (colScore[x] > bestL) {
      bestL = colScore[x];
      leftX = x;
    }
  }

  let rightX = Math.floor(w * 0.82);
  let bestR = -1;
  for (let x = Math.floor(w * 0.64); x <= Math.floor(w * 0.92); x++) {
    if (colScore[x] > bestR) {
      bestR = colScore[x];
      rightX = x;
    }
  }

  return [
    [leftX / w, topY / h],
    [rightX / w, topY / h],
    [rightX / w, botY / h],
    [leftX / w, botY / h],
  ];
}

/**
 * Estimates dominant ambient light direction and average facade luminance from the loaded photo
 * so initial shadows and exposure harmonize naturally.
 */
export function estimatePhotoLighting(image: HTMLImageElement): {
  azimuthDeg: number;
  elevationDeg: number;
  ambientMatch: number;
} {
  const w = 96;
  const h = 64;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return { azimuthDeg: -28, elevationDeg: 54, ambientMatch: 0.72 };
  ctx.drawImage(image, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h).data;

  let leftSum = 0;
  let rightSum = 0;
  let topSum = 0;
  let botSum = 0;
  let total = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const lum = (0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]) / 255;
      total += lum;
      if (x < w * 0.5) leftSum += lum;
      else rightSum += lum;
      if (y < h * 0.4) topSum += lum;
      else if (y > h * 0.6) botSum += lum;
    }
  }
  const avgLum = total / (w * h);
  const lrDiff = (leftSum - rightSum) / (w * h * 0.5);
  const tbDiff = (topSum - botSum) / (w * h * 0.4);

  const azimuthDeg = Math.round(Math.max(-65, Math.min(65, -lrDiff * 140)));
  const elevationDeg = Math.round(Math.max(28, Math.min(72, 48 + tbDiff * 40)));
  const ambientMatch = Number(Math.max(0.42, Math.min(1.0, avgLum * 1.18)).toFixed(2));
  return { azimuthDeg, elevationDeg, ambientMatch };
}
