import Module, { type Manifold, type ManifoldToplevel } from 'manifold-3d';
import wasmUrl from 'manifold-3d/manifold.wasm?url';
import type { BoundingBox3D, TransferableMeshData, Vec3 } from '../types/corporeo';

let manifoldPromise: Promise<ManifoldToplevel> | null = null;

/**
 * Initializes and caches the Manifold-3D WASM module across Browser, Web Worker, and Node/Vitest.
 */
export async function getManifold(): Promise<ManifoldToplevel> {
  if (!manifoldPromise) {
    const isNode =
      typeof process !== 'undefined' &&
      typeof process.versions === 'object' &&
      typeof process.versions.node === 'string';

    manifoldPromise = (
      isNode
        ? Module()
        : Module({
            locateFile: () => wasmUrl,
          })
    ).then((wasm) => {
      wasm.setup();
      return wasm;
    });
  }
  return manifoldPromise;
}

/**
 * Extracts a TransferableMeshData object from a Manifold solid, verifying manifoldness,
 * positive volume, triangle orientation, and degenerate triangles.
 */
export function extractMeshData(solid: Manifold): TransferableMeshData {
  const status = solid.status();
  if (status !== 'NoError' || solid.isEmpty()) {
    return {
      positions: new Float32Array(0),
      indices: new Uint32Array(0),
      normals: new Float32Array(0),
      triangleCount: 0,
      vertexCount: 0,
      volumeMm3: 0,
      surfaceAreaMm2: 0,
      bbox: { min: [0, 0, 0], max: [0, 0, 0], size: [0, 0, 0] },
      isManifold: false,
      status,
      degenerateTriangles: 0,
      invertedNormals: 0,
    };
  }

  const volumeMm3 = solid.volume();
  const surfaceAreaMm2 = solid.surfaceArea();
  const rawBox = solid.boundingBox();
  const bbox: BoundingBox3D = {
    min: [rawBox.min[0], rawBox.min[1], rawBox.min[2]],
    max: [rawBox.max[0], rawBox.max[1], rawBox.max[2]],
    size: [
      rawBox.max[0] - rawBox.min[0],
      rawBox.max[1] - rawBox.min[1],
      rawBox.max[2] - rawBox.min[2],
    ],
  };

  // Compute crisp CAD crease normals (angles > 38 deg remain sharp)
  const withNormals = solid.calculateNormals(38);
  const mesh = withNormals.getMesh();

  const numVert = mesh.numVert;
  const numTri = mesh.numTri;
  const numProp = mesh.numProp;
  const vp = mesh.vertProperties;
  const tv = mesh.triVerts;

  const positions = new Float32Array(numVert * 3);
  const normals = new Float32Array(numVert * 3);

  for (let i = 0; i < numVert; i++) {
    const src = i * numProp;
    const dst = i * 3;
    positions[dst] = vp[src];
    positions[dst + 1] = vp[src + 1];
    positions[dst + 2] = vp[src + 2];
    if (numProp >= 6) {
      normals[dst] = vp[src + 3];
      normals[dst + 1] = vp[src + 4];
      normals[dst + 2] = vp[src + 5];
    }
  }

  const indices = new Uint32Array(tv);

  // Check geometric triangle quality (degenerate area & normal consistency)
  let degenerateTriangles = 0;
  let invertedNormals = 0;

  for (let t = 0; t < numTri; t++) {
    const i0 = indices[t * 3] * 3;
    const i1 = indices[t * 3 + 1] * 3;
    const i2 = indices[t * 3 + 2] * 3;

    const ax = positions[i0],
      ay = positions[i0 + 1],
      az = positions[i0 + 2];
    const bx = positions[i1],
      by = positions[i1 + 1],
      bz = positions[i1 + 2];
    const cx = positions[i2],
      cy = positions[i2 + 1],
      cz = positions[i2 + 2];

    const abx = bx - ax,
      aby = by - ay,
      abz = bz - az;
    const acx = cx - ax,
      acy = cy - ay,
      acz = cz - az;

    const nx = aby * acz - abz * acy;
    const ny = abz * acx - abx * acz;
    const nz = abx * acy - aby * acx;
    const crossLen = Math.hypot(nx, ny, nz);

    if (crossLen < 1e-10 || !Number.isFinite(crossLen)) {
      degenerateTriangles++;
    } else if (numProp >= 6) {
      const avgNx = normals[i0] + normals[i1] + normals[i2];
      const avgNy = normals[i0 + 1] + normals[i1 + 1] + normals[i2 + 1];
      const avgNz = normals[i0 + 2] + normals[i1 + 2] + normals[i2 + 2];
      const dot = nx * avgNx + ny * avgNy + nz * avgNz;
      if (dot < -1e-6) {
        invertedNormals++;
      }
    }
  }

  withNormals.delete();

  return {
    positions,
    indices,
    normals,
    triangleCount: numTri,
    vertexCount: numVert,
    volumeMm3,
    surfaceAreaMm2,
    bbox,
    isManifold: status === 'NoError' && volumeMm3 > 0 && numTri > 0,
    status,
    degenerateTriangles,
    invertedNormals,
  };
}

/**
 * Helper to create a 3D oriented cylinder between two 3D points p1 and p2.
 */
export function createCylinderBetween(
  wasm: ManifoldToplevel,
  p1: Vec3,
  p2: Vec3,
  radius: number,
  segments = 20
): Manifold {
  const dx = p2[0] - p1[0];
  const dy = p2[1] - p1[1];
  const dz = p2[2] - p1[2];
  const len = Math.hypot(dx, dy, dz);
  if (len < 1e-6) {
    return wasm.Manifold.cylinder(0.01, radius, radius, segments, true).translate(p1);
  }

  const cyl = wasm.Manifold.cylinder(len, radius, radius, segments, false);
  // Align +Z axis to unit vector u = (dx/len, dy/len, dz/len)
  const ux = dx / len;
  const uy = dy / len;
  const uz = dz / len;

  // Build orthonormal basis for column-major Mat4
  let rx: number, ry: number, rz: number;
  if (Math.abs(uz) < 0.999) {
    // cross([0,0,1], u) = (-uy, ux, 0)
    const inv = 1 / Math.hypot(-uy, ux);
    rx = -uy * inv;
    ry = ux * inv;
    rz = 0;
  } else {
    rx = 1;
    ry = 0;
    rz = 0;
  }
  // v = cross(u, r)
  const vx = uy * rz - uz * ry;
  const vy = uz * rx - ux * rz;
  const vz = ux * ry - uy * rx;

  // Column-major 4x4 affine matrix (Manifold Mat4 is column-major)
  const mat4: [
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
  ] = [
    rx,
    ry,
    rz,
    0,
    vx,
    vy,
    vz,
    0,
    ux,
    uy,
    uz,
    0,
    p1[0],
    p1[1],
    p1[2],
    1,
  ];

  const oriented = cyl.transform(mat4);
  cyl.delete();
  return oriented;
}
