/**
 * Triangle mesh utilities: welding, printability check, unit scaling.
 * Pure functions, used in the worker and in tests.
 */
import type { MeshReport, Vec3 } from '../core/geometry';

export interface IndexedMesh {
  positions: Float32Array;
  indices: Uint32Array;
}

/**
 * Merges vertices closer than `epsilon` (mm). OpenCascade emits separate
 * vertices per face; welding them is required for edge checks and smaller files.
 */
export function weld(positions: ArrayLike<number>, indices: ArrayLike<number>, epsilon = 1e-5): IndexedMesh {
  const map = new Map<string, number>();
  const remap = new Uint32Array(positions.length / 3);
  const out: number[] = [];
  for (let i = 0; i < positions.length / 3; i++) {
    const x = positions[3 * i]!;
    const y = positions[3 * i + 1]!;
    const z = positions[3 * i + 2]!;
    const key = `${Math.round(x / epsilon)},${Math.round(y / epsilon)},${Math.round(z / epsilon)}`;
    let index = map.get(key);
    if (index === undefined) {
      index = out.length / 3;
      map.set(key, index);
      out.push(x, y, z);
    }
    remap[i] = index;
  }
  const welded = new Uint32Array(indices.length);
  for (let i = 0; i < indices.length; i++) welded[i] = remap[indices[i]!]!;
  return { positions: new Float32Array(out), indices: welded };
}

/** Appends meshes into one (no welding across meshes). */
export function concat(meshes: IndexedMesh[]): IndexedMesh {
  const vertexCount = meshes.reduce((n, m) => n + m.positions.length, 0);
  const indexCount = meshes.reduce((n, m) => n + m.indices.length, 0);
  const positions = new Float32Array(vertexCount);
  const indices = new Uint32Array(indexCount);
  let pOffset = 0;
  let iOffset = 0;
  for (const m of meshes) {
    positions.set(m.positions, pOffset);
    for (let i = 0; i < m.indices.length; i++) indices[iOffset + i] = m.indices[i]! + pOffset / 3;
    pOffset += m.positions.length;
    iOffset += m.indices.length;
  }
  return { positions, indices };
}

export function scale(positions: Float32Array, factor: number): Float32Array {
  if (factor === 1) return positions;
  const out = new Float32Array(positions.length);
  for (let i = 0; i < positions.length; i++) out[i] = positions[i]! * factor;
  return out;
}

/**
 * Printability check of a welded mesh: closed and consistently oriented
 * (every edge used by exactly two triangles in opposite directions), no
 * degenerate triangles, positive volume. Self-intersections are not checked.
 */
export function checkMesh(mesh: IndexedMesh): MeshReport {
  const { positions: p, indices } = mesh;
  const triangles = indices.length / 3;
  // Per undirected edge: [use count, orientation balance].
  const edges = new Map<number, [number, number]>();
  const vertexCount = p.length / 3;
  let degenerate = 0;
  let volume = 0;
  let area = 0;
  const min: Vec3 = [Infinity, Infinity, Infinity];
  const max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (let v = 0; v < vertexCount; v++) {
    for (let k = 0; k < 3; k++) {
      const c = p[3 * v + k]!;
      if (c < min[k]!) min[k] = c;
      if (c > max[k]!) max[k] = c;
    }
  }

  for (let t = 0; t < triangles; t++) {
    const a = indices[3 * t]!;
    const b = indices[3 * t + 1]!;
    const c = indices[3 * t + 2]!;
    const ax = p[3 * a]!, ay = p[3 * a + 1]!, az = p[3 * a + 2]!;
    const bx = p[3 * b]!, by = p[3 * b + 1]!, bz = p[3 * b + 2]!;
    const cx = p[3 * c]!, cy = p[3 * c + 1]!, cz = p[3 * c + 2]!;
    // Cross product of (b-a) and (c-a).
    const ux = bx - ax, uy = by - ay, uz = bz - az;
    const vx = cx - ax, vy = cy - ay, vz = cz - az;
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    const doubleArea = Math.hypot(nx, ny, nz);
    if (a === b || b === c || a === c || doubleArea < 1e-12) degenerate++;
    area += doubleArea / 2;
    // Signed tetrahedron volume against the origin.
    volume += (ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx)) / 6;

    for (const [from, to] of [
      [a, b],
      [b, c],
      [c, a],
    ] as const) {
      const lo = Math.min(from, to);
      const hi = Math.max(from, to);
      const key = lo * vertexCount + hi;
      const entry = edges.get(key) ?? [0, 0];
      entry[0]++;
      entry[1] += from < to ? 1 : -1;
      edges.set(key, entry);
    }
  }

  let boundaryEdges = 0;
  let nonManifoldEdges = 0;
  let inconsistentEdges = 0;
  for (const [count, balance] of edges.values()) {
    if (count === 1) boundaryEdges++;
    else if (count > 2) nonManifoldEdges++;
    else if (balance !== 0) inconsistentEdges++;
  }

  return {
    triangles,
    vertices: vertexCount,
    watertight: triangles > 0 && boundaryEdges === 0 && nonManifoldEdges === 0 && inconsistentEdges === 0,
    boundaryEdges,
    nonManifoldEdges,
    inconsistentEdges,
    degenerateTriangles: degenerate,
    volume,
    area,
    bbox: triangles > 0 ? { min, max } : { min: [0, 0, 0], max: [0, 0, 0] },
  };
}

/** Unit normal of each triangle, for formats that store facet normals (STL). */
export function faceNormal(p: Float32Array, a: number, b: number, c: number): Vec3 {
  const ux = p[3 * b]! - p[3 * a]!, uy = p[3 * b + 1]! - p[3 * a + 1]!, uz = p[3 * b + 2]! - p[3 * a + 2]!;
  const vx = p[3 * c]! - p[3 * a]!, vy = p[3 * c + 1]! - p[3 * a + 1]!, vz = p[3 * c + 2]! - p[3 * a + 2]!;
  const n: Vec3 = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
  const l = Math.hypot(...n) || 1;
  return [n[0] / l, n[1] / l, n[2] / l];
}

/**
 * Turns the meshes so that `normal` points down (−Z) and lifts them onto Z = 0
 * (print bed); X and Y keep their centre. Returns new position arrays.
 */
export function layFlat(meshes: Float32Array[], normal: Vec3): Float32Array[] {
  const len = Math.hypot(...normal);
  const n: Vec3 = [normal[0] / len, normal[1] / len, normal[2] / len];
  // Rotation taking n to (0, 0, −1) (Rodrigues); antiparallel: half turn around X.
  const c = -n[2];
  let m: number[];
  if (c > 1 - 1e-12) m = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  else if (c < -1 + 1e-12) m = [1, 0, 0, 0, -1, 0, 0, 0, -1];
  else {
    // axis k = n × (0,0,−1) = (−n_y, n_x, 0)
    const k: Vec3 = [-n[1], n[0], 0];
    const s = Math.hypot(...k);
    const [x, y, z] = [k[0] / s, k[1] / s, k[2] / s];
    const t = 1 - c;
    m = [t * x * x + c, t * x * y - s * z, t * x * z + s * y, t * x * y + s * z, t * y * y + c, t * y * z - s * x, t * x * z - s * y, t * y * z + s * x, t * z * z + c];
  }
  const turned = meshes.map((p) => {
    const out = new Float32Array(p.length);
    for (let i = 0; i < p.length; i += 3) {
      const [a, b, d] = [p[i]!, p[i + 1]!, p[i + 2]!];
      out[i] = m[0]! * a + m[1]! * b + m[2]! * d;
      out[i + 1] = m[3]! * a + m[4]! * b + m[5]! * d;
      out[i + 2] = m[6]! * a + m[7]! * b + m[8]! * d;
    }
    return out;
  });
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (const p of turned)
    for (let i = 0; i < p.length; i++) {
      min[i % 3] = Math.min(min[i % 3]!, p[i]!);
      max[i % 3] = Math.max(max[i % 3]!, p[i]!);
    }
  const shift = [-(min[0]! + max[0]!) / 2, -(min[1]! + max[1]!) / 2, -min[2]!];
  for (const p of turned) for (let i = 0; i < p.length; i++) p[i] = p[i]! + shift[i % 3]!;
  return turned;
}
