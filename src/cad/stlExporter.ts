import type { TransferableMeshData } from '../types/corporeo';

/**
 * Serializes a TransferableMeshData (already in real millimeters) into a Binary STL buffer.
 * Computes exact outward face normals for every triangle.
 */
export function exportBinaryStl(mesh: TransferableMeshData, headerLabel = 'CORPOREO 3D'): Uint8Array {
  if (!mesh.isManifold || mesh.triangleCount === 0) {
    throw new Error('No se puede exportar a STL una malla vacía o no manifold.');
  }

  const triCount = mesh.triangleCount;
  const byteLength = 84 + triCount * 50;
  const buffer = new ArrayBuffer(byteLength);
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);

  // 80-byte ASCII header (never start with "solid" to avoid ASCII misdetection)
  const headerText = `BINARY STL - ${headerLabel} - UNITS: MM`.slice(0, 79);
  for (let i = 0; i < headerText.length; i++) {
    bytes[i] = headerText.charCodeAt(i);
  }

  // Triangle count (little-endian uint32)
  view.setUint32(80, triCount, true);

  const pos = mesh.positions;
  const idx = mesh.indices;

  let offset = 84;
  for (let t = 0; t < triCount; t++) {
    const i0 = idx[t * 3] * 3;
    const i1 = idx[t * 3 + 1] * 3;
    const i2 = idx[t * 3 + 2] * 3;

    const ax = pos[i0],
      ay = pos[i0 + 1],
      az = pos[i0 + 2];
    const bx = pos[i1],
      by = pos[i1 + 1],
      bz = pos[i1 + 2];
    const cx = pos[i2],
      cy = pos[i2 + 1],
      cz = pos[i2 + 2];

    const abx = bx - ax,
      aby = by - ay,
      abz = bz - az;
    const acx = cx - ax,
      acy = cy - ay,
      acz = cz - az;

    let nx = aby * acz - abz * acy;
    let ny = abz * acx - abx * acz;
    let nz = abx * acy - aby * acx;
    const len = Math.hypot(nx, ny, nz);
    if (len > 1e-12) {
      nx /= len;
      ny /= len;
      nz /= len;
    } else {
      nx = 0;
      ny = 0;
      nz = 1;
    }

    // Normal
    view.setFloat32(offset, nx, true);
    view.setFloat32(offset + 4, ny, true);
    view.setFloat32(offset + 8, nz, true);

    // Vertex 1
    view.setFloat32(offset + 12, ax, true);
    view.setFloat32(offset + 16, ay, true);
    view.setFloat32(offset + 20, az, true);

    // Vertex 2
    view.setFloat32(offset + 24, bx, true);
    view.setFloat32(offset + 28, by, true);
    view.setFloat32(offset + 32, bz, true);

    // Vertex 3
    view.setFloat32(offset + 36, cx, true);
    view.setFloat32(offset + 40, cy, true);
    view.setFloat32(offset + 44, cz, true);

    // Attribute byte count = 0
    view.setUint16(offset + 48, 0, true);
    offset += 50;
  }

  return bytes;
}

export interface StlInspectionResult {
  valid: boolean;
  triangleCount: number;
  byteLength: number;
  min: [number, number, number];
  max: [number, number, number];
  size: [number, number, number];
  signedVolumeMm3: number;
  nonFiniteValues: number;
}

/**
 * Parses and verifies a Binary STL buffer (used in automated geometry/export verification tests).
 */
export function verifyBinaryStl(stlBytes: Uint8Array): StlInspectionResult {
  if (stlBytes.byteLength < 84) {
    return {
      valid: false,
      triangleCount: 0,
      byteLength: stlBytes.byteLength,
      min: [0, 0, 0],
      max: [0, 0, 0],
      size: [0, 0, 0],
      signedVolumeMm3: 0,
      nonFiniteValues: 0,
    };
  }

  const view = new DataView(stlBytes.buffer, stlBytes.byteOffset, stlBytes.byteLength);
  const triCount = view.getUint32(80, true);
  const expectedLength = 84 + triCount * 50;
  if (stlBytes.byteLength !== expectedLength || triCount === 0) {
    return {
      valid: false,
      triangleCount: triCount,
      byteLength: stlBytes.byteLength,
      min: [0, 0, 0],
      max: [0, 0, 0],
      size: [0, 0, 0],
      signedVolumeMm3: 0,
      nonFiniteValues: 0,
    };
  }

  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  let signedVolume6 = 0;
  let nonFiniteValues = 0;

  let offset = 84;
  for (let t = 0; t < triCount; t++) {
    const v: number[] = [];
    for (let k = 0; k < 12; k++) {
      const f = view.getFloat32(offset + k * 4, true);
      if (!Number.isFinite(f)) nonFiniteValues++;
      v.push(f);
    }

    const ax = v[3],
      ay = v[4],
      az = v[5];
    const bx = v[6],
      by = v[7],
      bz = v[8];
    const cx = v[9],
      cy = v[10],
      cz = v[11];

    for (const [x, y, z] of [
      [ax, ay, az],
      [bx, by, bz],
      [cx, cy, cz],
    ]) {
      if (x < min[0]) min[0] = x;
      if (y < min[1]) min[1] = y;
      if (z < min[2]) min[2] = z;
      if (x > max[0]) max[0] = x;
      if (y > max[1]) max[1] = y;
      if (z > max[2]) max[2] = z;
    }

    // Signed tetrahedron volume * 6 = dot(a, cross(b, c))
    const cxbcx = by * cz - bz * cy;
    const cxbcy = bz * cx - bx * cz;
    const cxbcz = bx * cy - by * cx;
    signedVolume6 += ax * cxbcx + ay * cxbcy + az * cxbcz;

    offset += 50;
  }

  const signedVolumeMm3 = signedVolume6 / 6;

  return {
    valid: nonFiniteValues === 0 && signedVolumeMm3 > 0,
    triangleCount: triCount,
    byteLength: stlBytes.byteLength,
    min,
    max,
    size: [max[0] - min[0], max[1] - min[1], max[2] - min[2]],
    signedVolumeMm3,
    nonFiniteValues,
  };
}
