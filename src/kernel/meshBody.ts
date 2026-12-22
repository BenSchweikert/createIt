/**
 * Mesh bodies: triangle meshes (dense STL files) that stay meshes instead of becoming
 * B-rep solids. OpenCascade turns every triangle into a face and runs out of memory at
 * around 100,000 of them; a mesh body keeps only the triangles. Booleans run in
 * `manifold.ts`; everything here is plain TypeScript (no WebAssembly) and testable in Node.
 *
 * Faces of a mesh body are groups of triangles: connected coplanar triangles form a planar
 * face (sketchable), the rest is split into smooth regions at sharp edges. Edges are the
 * borders between those faces.
 */
import type { ElementMeasure, Vec3 } from '../core/geometry';
import type { EdgeInfo, EdgeMesh, FaceInfo, TriangleMesh } from './types';

/** Coplanar: normals within ~0.6°, points within this distance (mm) of the face's plane. */
const PLANAR_DOT = 0.99995;
const PLANAR_DISTANCE = 1e-3;
/** Planar faces need at least two triangles and this area (mm²); smaller ones join a smooth region. */
const PLANAR_MIN_AREA = 1;
/** A flat face with smooth neighbours must be this many times larger than each of them. */
const PLANAR_DOMINANCE = 4;
/** Neighbouring triangles bent by more than this belong to different faces (sharp edge). */
const SMOOTH_DOT = Math.cos((30 * Math.PI) / 180);

export interface MeshFace extends FaceInfo {
  /** Triangle ids of the face. */
  tris: Uint32Array;
  area: number;
}

export interface MeshEdge extends EdgeInfo {
  /** Vertex index pairs of the edge's segments. */
  segments: Uint32Array;
  length: number;
}

interface Analysis {
  faces: MeshFace[];
  edges: MeshEdge[];
}

/** An immutable triangle mesh with shared vertices, in mm. */
export class MeshBody {
  readonly kind = 'mesh';
  private analysed?: Analysis;

  constructor(
    readonly positions: Float64Array,
    readonly indices: Uint32Array,
  ) {}

  get triangleCount(): number {
    return this.indices.length / 3;
  }

  /** Faces and edges, computed once (a body never changes). */
  get analysis(): Analysis {
    return (this.analysed ??= analyse(this));
  }
}

export function isMeshBody(value: unknown): value is MeshBody {
  return value instanceof MeshBody;
}

/**
 * Merges vertices closer than `epsilon` (quantised positions, hash table) and drops
 * triangles that collapse. Linear time, also for millions of triangles.
 */
export function weldMesh(positions: ArrayLike<number>, indices: ArrayLike<number>, epsilon = 1e-6): MeshBody {
  const count = positions.length / 3;
  let size = 16;
  while (size < count * 2) size *= 2;
  const mask = size - 1;
  const table = new Int32Array(size).fill(-1);
  const keys = new Float64Array(count * 3);
  const out = new Float64Array(count * 3);
  const remap = new Uint32Array(count);
  let unique = 0;
  for (let i = 0; i < count; i++) {
    const qx = Math.round(positions[3 * i]! / epsilon);
    const qy = Math.round(positions[3 * i + 1]! / epsilon);
    const qz = Math.round(positions[3 * i + 2]! / epsilon);
    let slot = (Math.imul(qx | 0, 73856093) ^ Math.imul(qy | 0, 19349663) ^ Math.imul(qz | 0, 83492791)) & mask;
    for (;;) {
      const at = table[slot]!;
      if (at < 0) {
        table[slot] = unique;
        keys[3 * unique] = qx;
        keys[3 * unique + 1] = qy;
        keys[3 * unique + 2] = qz;
        out[3 * unique] = positions[3 * i]!;
        out[3 * unique + 1] = positions[3 * i + 1]!;
        out[3 * unique + 2] = positions[3 * i + 2]!;
        remap[i] = unique++;
        break;
      }
      if (keys[3 * at] === qx && keys[3 * at + 1] === qy && keys[3 * at + 2] === qz) {
        remap[i] = at;
        break;
      }
      slot = (slot + 1) & mask;
    }
  }
  const tris: number[] = [];
  for (let t = 0; t < indices.length; t += 3) {
    const a = remap[indices[t]!]!;
    const b = remap[indices[t + 1]!]!;
    const c = remap[indices[t + 2]!]!;
    if (a !== b && b !== c && a !== c) tris.push(a, b, c);
  }
  return new MeshBody(out.slice(0, unique * 3), Uint32Array.from(tris));
}

/** Reads a binary or ASCII STL file into a welded mesh body, scaled to mm. */
export function meshFromStl(bytes: Uint8Array, scale: number): MeshBody {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const binaryCount = bytes.length >= 84 ? view.getUint32(80, true) : -1;
  let soup: Float64Array;
  if (binaryCount >= 0 && 84 + binaryCount * 50 === bytes.length) {
    soup = new Float64Array(binaryCount * 9);
    for (let t = 0; t < binaryCount; t++) {
      const base = 84 + t * 50 + 12; // skip the stored normal
      for (let k = 0; k < 9; k++) soup[t * 9 + k] = view.getFloat32(base + 4 * k, true) * scale;
    }
  } else {
    const text = new TextDecoder().decode(bytes);
    const values: number[] = [];
    const vertex = /vertex\s+(\S+)\s+(\S+)\s+(\S+)/g;
    for (let m = vertex.exec(text); m; m = vertex.exec(text)) values.push(Number(m[1]) * scale, Number(m[2]) * scale, Number(m[3]) * scale);
    if (values.length === 0 || values.length % 9 !== 0 || values.some((v) => !Number.isFinite(v))) throw new Error('The file is not a readable STL file');
    soup = Float64Array.from(values);
  }
  if (soup.length === 0) throw new Error('The STL file contains no triangles');
  const indices = new Uint32Array(soup.length / 3);
  for (let i = 0; i < indices.length; i++) indices[i] = i;
  const body = weldMesh(soup, indices);
  if (body.triangleCount === 0) throw new Error('The STL file contains no triangles');
  return body;
}

/** A 3×4 affine matrix, row-major: [r00 r01 r02 tx, r10 … ty, r20 … tz]. */
export type Affine = readonly number[];

/** Applies an affine transform; a mirroring transform flips the triangles to keep them outward. */
export function transformMesh(body: MeshBody, m: Affine): MeshBody {
  const p = body.positions;
  const out = new Float64Array(p.length);
  for (let i = 0; i < p.length; i += 3) {
    const [x, y, z] = [p[i]!, p[i + 1]!, p[i + 2]!];
    out[i] = m[0]! * x + m[1]! * y + m[2]! * z + m[3]!;
    out[i + 1] = m[4]! * x + m[5]! * y + m[6]! * z + m[7]!;
    out[i + 2] = m[8]! * x + m[9]! * y + m[10]! * z + m[11]!;
  }
  const det = m[0]! * (m[5]! * m[10]! - m[6]! * m[9]!) - m[1]! * (m[4]! * m[10]! - m[6]! * m[8]!) + m[2]! * (m[4]! * m[9]! - m[5]! * m[8]!);
  let indices = body.indices;
  if (det < 0) {
    indices = indices.slice();
    for (let t = 0; t < indices.length; t += 3) [indices[t + 1], indices[t + 2]] = [indices[t + 2]!, indices[t + 1]!];
  }
  return new MeshBody(out, indices);
}

export function translation(v: Vec3): Affine {
  return [1, 0, 0, v[0], 0, 1, 0, v[1], 0, 0, 1, v[2]];
}

/** Rotation by `degrees` around the axis through `origin` (right-handed). */
export function rotation(degrees: number, origin: Vec3, axis: Vec3): Affine {
  const len = Math.hypot(...axis) || 1;
  const [x, y, z] = axis.map((v) => v / len) as Vec3;
  const a = (degrees * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  const t = 1 - c;
  const r = [t * x * x + c, t * x * y - s * z, t * x * z + s * y, t * x * y + s * z, t * y * y + c, t * y * z - s * x, t * x * z - s * y, t * y * z + s * x, t * z * z + c];
  return withOrigin(r, origin);
}

/** Mirror at the plane through `origin` with `normal`. */
export function mirroring(origin: Vec3, normal: Vec3): Affine {
  const len = Math.hypot(...normal) || 1;
  const n = normal.map((v) => v / len);
  const r = [0, 1, 2].flatMap((i) => [0, 1, 2].map((j) => (i === j ? 1 : 0) - 2 * n[i]! * n[j]!));
  return withOrigin(r, origin);
}

/** Linear part `r` (3×3, row-major) applied around `o`: x' = r(x − o) + o. */
function withOrigin(r: number[], o: Vec3): Affine {
  const t = [0, 1, 2].map((i) => o[i]! - (r[3 * i]! * o[0] + r[3 * i + 1]! * o[1] + r[3 * i + 2]! * o[2]));
  return [r[0]!, r[1]!, r[2]!, t[0]!, r[3]!, r[4]!, r[5]!, t[1]!, r[6]!, r[7]!, r[8]!, t[2]!];
}

/** Enclosed volume (divergence theorem), mm³. */
export function meshVolume(body: MeshBody): number {
  const p = body.positions;
  const ix = body.indices;
  let sum = 0;
  for (let t = 0; t < ix.length; t += 3) {
    const a = 3 * ix[t]!;
    const b = 3 * ix[t + 1]!;
    const c = 3 * ix[t + 2]!;
    sum +=
      p[a]! * (p[b + 1]! * p[c + 2]! - p[b + 2]! * p[c + 1]!) -
      p[a + 1]! * (p[b]! * p[c + 2]! - p[b + 2]! * p[c]!) +
      p[a + 2]! * (p[b]! * p[c + 1]! - p[b + 1]! * p[c]!);
  }
  return sum / 6;
}

export function meshBounds(body: MeshBody): { min: Vec3; max: Vec3 } {
  const min: Vec3 = [Infinity, Infinity, Infinity];
  const max: Vec3 = [-Infinity, -Infinity, -Infinity];
  const p = body.positions;
  for (let i = 0; i < p.length; i++) {
    const k = i % 3;
    if (p[i]! < min[k]!) min[k] = p[i]!;
    if (p[i]! > max[k]!) max[k] = p[i]!;
  }
  return { min, max };
}

/** Unnormalised normal (length = twice the area) of triangle `t`. */
function triangleCross(p: Float64Array, ix: Uint32Array, t: number): Vec3 {
  const a = 3 * ix[3 * t]!;
  const b = 3 * ix[3 * t + 1]!;
  const c = 3 * ix[3 * t + 2]!;
  const u = [p[b]! - p[a]!, p[b + 1]! - p[a + 1]!, p[b + 2]! - p[a + 2]!];
  const v = [p[c]! - p[a]!, p[c + 1]! - p[a + 1]!, p[c + 2]! - p[a + 2]!];
  return [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!];
}

/** For each triangle edge (3t + e, edge from corner e to e+1): the neighbouring triangle, or −1. */
function neighbours(ix: Uint32Array, vertexCount: number): Int32Array {
  const result = new Int32Array(ix.length).fill(-1);
  const open = new Map<number, number>();
  for (let h = 0; h < ix.length; h++) {
    const t = (h / 3) | 0;
    const a = ix[h]!;
    const b = ix[t * 3 + ((h % 3) + 1) % 3]!;
    const key = Math.min(a, b) * vertexCount + Math.max(a, b);
    const other = open.get(key);
    if (other === undefined) open.set(key, h);
    else {
      // A third triangle on the same edge (non-manifold) starts over: it stays unpaired.
      open.delete(key);
      result[h] = (other / 3) | 0;
      result[other] = t;
    }
  }
  return result;
}

function analyse(body: MeshBody): Analysis {
  const p = body.positions;
  const ix = body.indices;
  const triCount = ix.length / 3;
  const normals = new Float64Array(triCount * 3);
  const areas = new Float64Array(triCount);
  for (let t = 0; t < triCount; t++) {
    const n = triangleCross(p, ix, t);
    const len = Math.hypot(...n);
    areas[t] = len / 2;
    if (len > 0) normals.set([n[0] / len, n[1] / len, n[2] / len], 3 * t);
  }
  const next = neighbours(ix, p.length / 3);
  const dot = (a: number, b: number) => normals[3 * a]! * normals[3 * b]! + normals[3 * a + 1]! * normals[3 * b + 1]! + normals[3 * a + 2]! * normals[3 * b + 2]!;

  // Planar candidates: flood fill over coplanar neighbours of a seed triangle.
  const candidate = new Int32Array(triCount).fill(-1);
  const candidates: { tris: number[]; area: number }[] = [];
  const stack: number[] = [];
  for (let seed = 0; seed < triCount; seed++) {
    if (candidate[seed] !== -1) continue;
    const a = 3 * ix[3 * seed]!;
    const offset = normals[3 * seed]! * p[a]! + normals[3 * seed + 1]! * p[a + 1]! + normals[3 * seed + 2]! * p[a + 2]!;
    const onPlane = (t: number) => {
      if (areas[seed] === 0 || dot(seed, t) < PLANAR_DOT) return false;
      for (let k = 0; k < 3; k++) {
        const v = 3 * ix[3 * t + k]!;
        const d = normals[3 * seed]! * p[v]! + normals[3 * seed + 1]! * p[v + 1]! + normals[3 * seed + 2]! * p[v + 2]! - offset;
        if (Math.abs(d) > PLANAR_DISTANCE) return false;
      }
      return true;
    };
    const id = candidates.length;
    const tris = [seed];
    candidate[seed] = id;
    stack.push(seed);
    let area = 0;
    while (stack.length > 0) {
      const t = stack.pop()!;
      area += areas[t]!;
      for (let e = 0; e < 3; e++) {
        const n = next[3 * t + e]!;
        if (n >= 0 && candidate[n] === -1 && onPlane(n)) {
          candidate[n] = id;
          tris.push(n);
          stack.push(n);
        }
      }
    }
    candidates.push({ tris, area });
  }
  // A facet of a tessellated curve (a bore, a fillet) is coplanar too, but its smooth neighbours
  // are about as large. A real flat face borders only sharp edges, or is much larger than the
  // smoothly adjoining facets (a flat top with rounded edges).
  const largestSmoothNeighbour = new Float64Array(candidates.length).fill(-1);
  for (let h = 0; h < ix.length; h++) {
    const t = (h / 3) | 0;
    const n = next[h]!;
    if (n < 0 || candidate[n] === candidate[t] || dot(t, n) < SMOOTH_DOT) continue;
    const g = candidate[t]!;
    largestSmoothNeighbour[g] = Math.max(largestSmoothNeighbour[g]!, candidates[candidate[n]!]!.area);
  }
  const faceOf = new Int32Array(triCount).fill(-1);
  const groups: { tris: number[]; planar: boolean }[] = [];
  candidates.forEach(({ tris, area }, g) => {
    const neighbour = largestSmoothNeighbour[g]!;
    if (tris.length < 2 || area < PLANAR_MIN_AREA || (neighbour >= 0 && area < PLANAR_DOMINANCE * neighbour)) return;
    for (const t of tris) faceOf[t] = groups.length;
    groups.push({ tris, planar: true });
  });

  // The rest: smooth regions, split at sharp edges.
  for (let seed = 0; seed < triCount; seed++) {
    if (faceOf[seed] !== -1) continue;
    const id = groups.length;
    const tris = [seed];
    faceOf[seed] = id;
    stack.push(seed);
    while (stack.length > 0) {
      const t = stack.pop()!;
      for (let e = 0; e < 3; e++) {
        const n = next[3 * t + e]!;
        if (n >= 0 && faceOf[n] === -1 && dot(t, n) >= SMOOTH_DOT) {
          faceOf[n] = id;
          tris.push(n);
          stack.push(n);
        }
      }
    }
    groups.push({ tris, planar: false });
  }

  const faces: MeshFace[] = groups.map(({ tris, planar }) => {
    let area = 0;
    const center = [0, 0, 0];
    const normal = [0, 0, 0];
    for (const t of tris) {
      const w = areas[t]!;
      area += w;
      for (let k = 0; k < 3; k++) {
        normal[k] = normal[k]! + normals[3 * t + k]! * w;
        const c = (p[3 * ix[3 * t]! + k]! + p[3 * ix[3 * t + 1]! + k]! + p[3 * ix[3 * t + 2]! + k]!) / 3;
        center[k] = center[k]! + c * w;
      }
    }
    const len = Math.hypot(...normal) || 1;
    return {
      planar,
      center: center.map((v) => (area > 0 ? v / area : v)) as Vec3,
      normal: normal.map((v) => v / len) as Vec3,
      tris: Uint32Array.from(tris),
      area,
    };
  });

  // Edges: the borders between faces (and open borders), one edge per pair of faces.
  const byPair = new Map<number, number[]>();
  const faceCount = faces.length + 1;
  for (let h = 0; h < ix.length; h++) {
    const t = (h / 3) | 0;
    const n = next[h]!;
    const f = faceOf[t]!;
    const g = n >= 0 ? faceOf[n]! : faces.length; // faces.length = "outside" (open border)
    if (f === g || (n >= 0 && n < t)) continue; // inside a face, or already seen from the other side
    const key = Math.min(f, g) * faceCount + Math.max(f, g);
    const list = byPair.get(key) ?? [];
    list.push(ix[h]!, ix[t * 3 + ((h % 3) + 1) % 3]!);
    byPair.set(key, list);
  }
  const edges: MeshEdge[] = [...byPair.values()].map((list) => {
    let length = 0;
    for (let i = 0; i < list.length; i += 2) length += distance(p, list[i]!, list[i + 1]!);
    // Fingerprint: middle of the middle segment.
    const m = 2 * Math.floor(list.length / 4);
    const a = 3 * list[m]!;
    const b = 3 * list[m + 1]!;
    return { mid: [(p[a]! + p[b]!) / 2, (p[a + 1]! + p[b + 1]!) / 2, (p[a + 2]! + p[b + 2]!) / 2], segments: Uint32Array.from(list), length };
  });
  return { faces, edges };
}

function distance(p: Float64Array, a: number, b: number): number {
  return Math.hypot(p[3 * a]! - p[3 * b]!, p[3 * a + 1]! - p[3 * b + 1]!, p[3 * a + 2]! - p[3 * b + 2]!);
}

/**
 * Display mesh: triangles ordered by face; planar faces are shaded flat, smooth regions with
 * averaged normals. Fresh arrays on every call (the worker transfers their buffers).
 */
export function meshTessellation(body: MeshBody): TriangleMesh {
  const { faces } = body.analysis;
  const p = body.positions;
  const ix = body.indices;
  const vertexOf = new Int32Array(p.length / 3).fill(-1);
  const stamp = new Int32Array(p.length / 3).fill(-1);
  const positions: number[] = [];
  // At most one output vertex per corner.
  const normals = new Float64Array(ix.length * 3);
  const indices = new Uint32Array(ix.length);
  const faceGroups: TriangleMesh['faceGroups'] = [];
  let written = 0;
  faces.forEach((face, f) => {
    const start = written;
    const first = positions.length / 3;
    for (const t of face.tris) {
      const n = face.planar ? face.normal : triangleCross(p, ix, t); // weighted by area
      for (let k = 0; k < 3; k++) {
        const v = ix[3 * t + k]!;
        if (stamp[v] !== f) {
          stamp[v] = f;
          vertexOf[v] = positions.length / 3;
          positions.push(p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!);
        }
        const out = vertexOf[v]!;
        normals[3 * out]! += n[0];
        normals[3 * out + 1]! += n[1];
        normals[3 * out + 2]! += n[2];
        indices[written++] = out;
      }
    }
    for (let v = first; v < positions.length / 3; v++) {
      const len = Math.hypot(normals[3 * v]!, normals[3 * v + 1]!, normals[3 * v + 2]!) || 1;
      for (let k = 0; k < 3; k++) normals[3 * v + k]! /= len;
    }
    faceGroups.push({ start, count: written - start });
  });
  return { positions: new Float32Array(positions), normals: Float32Array.from(normals.subarray(0, positions.length)), indices, faceGroups };
}

/** Edge segments for display, grouped per edge in the order of `analysis.edges`. */
export function meshEdges(body: MeshBody): EdgeMesh {
  const p = body.positions;
  const out: number[] = [];
  const groups: EdgeMesh['groups'] = [];
  for (const edge of body.analysis.edges) {
    const start = out.length / 6;
    for (const v of edge.segments) out.push(p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!);
    groups.push({ start, count: out.length / 6 - start });
  }
  return { segments: new Float32Array(out), groups };
}

/** Area, length, volume and size of mesh faces, edges and bodies (no radii: a mesh has no circles). */
export function measureMeshElement(body: MeshBody, kind: 'face' | 'edge' | 'body', index?: number): ElementMeasure {
  if (kind === 'face') {
    const face = body.analysis.faces[index ?? -1];
    if (!face) throw new Error('The face no longer exists');
    return { kind, area: face.area };
  }
  if (kind === 'edge') {
    const edge = body.analysis.edges[index ?? -1];
    if (!edge) throw new Error('The edge no longer exists');
    return { kind, length: edge.length };
  }
  const { min, max } = meshBounds(body);
  const area = body.analysis.faces.reduce((sum, f) => sum + f.area, 0);
  return { kind, volume: meshVolume(body), area, size: [max[0] - min[0], max[1] - min[1], max[2] - min[2]] };
}

/** Points of an element, for distances between mesh elements. */
export function elementPoints(body: MeshBody, kind: 'face' | 'edge' | 'body', index?: number): Vec3[] {
  const p = body.positions;
  const vertices = new Set<number>();
  if (kind === 'face') for (const t of body.analysis.faces[index ?? -1]?.tris ?? []) for (let k = 0; k < 3; k++) vertices.add(body.indices[3 * t + k]!);
  else if (kind === 'edge') for (const v of body.analysis.edges[index ?? -1]?.segments ?? []) vertices.add(v);
  else for (let v = 0; v < p.length / 3; v++) vertices.add(v);
  return [...vertices].map((v) => [p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!] as Vec3);
}

/**
 * Hidden-line view of meshes for drawings: face borders and silhouettes, each segment
 * visible or hidden by rays towards the viewer from three points on it (no exact splitting).
 * Returns 2D segments (x1, y1, x2, y2 …) like `GeometryKernel.project`.
 */
export function projectMeshes(bodies: MeshBody[], view: { direction: Vec3; xDir: Vec3 }): { visible: Float32Array; hidden: Float32Array } {
  const d = view.direction;
  const x = view.xDir;
  const y: Vec3 = [d[1] * x[2] - d[2] * x[1], d[2] * x[0] - d[0] * x[2], d[0] * x[1] - d[1] * x[0]];
  // All triangles in view coordinates (u, v, depth towards the viewer).
  const triangles: number[] = [];
  const projected = bodies.map((body) => {
    const p = body.positions;
    const q = new Float64Array(p.length);
    for (let i = 0; i < p.length; i += 3) {
      q[i] = p[i]! * x[0] + p[i + 1]! * x[1] + p[i + 2]! * x[2];
      q[i + 1] = p[i]! * y[0] + p[i + 1]! * y[1] + p[i + 2]! * y[2];
      q[i + 2] = p[i]! * d[0] + p[i + 1]! * d[1] + p[i + 2]! * d[2];
    }
    for (const v of body.indices) triangles.push(q[3 * v]!, q[3 * v + 1]!, q[3 * v + 2]!);
    return q;
  });
  const grid = new TriangleGrid(Float64Array.from(triangles));
  const visible: number[] = [];
  const hidden: number[] = [];
  bodies.forEach((body, b) => {
    const q = projected[b]!;
    const segments: number[] = [];
    for (const edge of body.analysis.edges) segments.push(...edge.segments);
    // Silhouettes: edges between a triangle facing the viewer and one facing away.
    const ix = body.indices;
    const next = neighbours(ix, q.length / 3);
    const facing = (t: number) => {
      const n = triangleCross(body.positions, ix, t);
      return n[0] * d[0] + n[1] * d[1] + n[2] * d[2] > 0;
    };
    const count = q.length / 3;
    const known = new Set<number>();
    for (let i = 0; i < segments.length; i += 2) known.add(Math.min(segments[i]!, segments[i + 1]!) * count + Math.max(segments[i]!, segments[i + 1]!));
    for (let h = 0; h < ix.length; h++) {
      const t = (h / 3) | 0;
      const n = next[h]!;
      const [a, c] = [ix[h]!, ix[t * 3 + ((h % 3) + 1) % 3]!];
      if (n > t && facing(t) !== facing(n) && !known.has(Math.min(a, c) * count + Math.max(a, c))) segments.push(a, c);
    }
    for (let i = 0; i < segments.length; i += 2) {
      const a = 3 * segments[i]!;
      const c = 3 * segments[i + 1]!;
      // Three samples decide by majority: a single one may fall exactly on a border between faces.
      const covered = [0.25, 0.5, 0.75].filter((f) => grid.covered([q[a]! + (q[c]! - q[a]!) * f, q[a + 1]! + (q[c + 1]! - q[a + 1]!) * f, q[a + 2]! + (q[c + 2]! - q[a + 2]!) * f])).length;
      (covered >= 2 ? hidden : visible).push(q[a]!, q[a + 1]!, q[c]!, q[c + 1]!);
    }
  });
  return { visible: new Float32Array(visible), hidden: new Float32Array(hidden) };
}

/** Triangles binned on a 2D grid, to find what lies in front of a point quickly. */
class TriangleGrid {
  private readonly cells: number[][];
  private readonly min: [number, number] = [Infinity, Infinity];
  private readonly cell: number;
  private readonly n: number;

  constructor(private readonly t: Float64Array) {
    const count = t.length / 9;
    const max: [number, number] = [-Infinity, -Infinity];
    for (let i = 0; i < t.length; i += 3) {
      this.min[0] = Math.min(this.min[0], t[i]!);
      this.min[1] = Math.min(this.min[1], t[i + 1]!);
      max[0] = Math.max(max[0], t[i]!);
      max[1] = Math.max(max[1], t[i + 1]!);
    }
    this.n = Math.max(1, Math.min(512, Math.ceil(Math.sqrt(count))));
    this.cell = Math.max(max[0] - this.min[0], max[1] - this.min[1], 1e-9) / this.n;
    this.cells = Array.from({ length: this.n * this.n }, () => []);
    for (let k = 0; k < count; k++) {
      const o = 9 * k;
      const [i0, j0] = this.index(Math.min(t[o]!, t[o + 3]!, t[o + 6]!), Math.min(t[o + 1]!, t[o + 4]!, t[o + 7]!));
      const [i1, j1] = this.index(Math.max(t[o]!, t[o + 3]!, t[o + 6]!), Math.max(t[o + 1]!, t[o + 4]!, t[o + 7]!));
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) this.cells[j * this.n + i]!.push(k);
    }
  }

  private index(u: number, v: number): [number, number] {
    const clamp = (k: number) => Math.max(0, Math.min(this.n - 1, Math.floor(k)));
    return [clamp((u - this.min[0]) / this.cell), clamp((v - this.min[1]) / this.cell)];
  }

  /** Is the point behind a triangle (seen from the viewer)? */
  covered(point: Vec3): boolean {
    const [i, j] = this.index(point[0], point[1]);
    const t = this.t;
    const eps = 1e-4 + 1e-6 * this.cell * this.n;
    for (const k of this.cells[j * this.n + i]!) {
      const o = 9 * k;
      const [ax, ay, az, bx, by, bz, cx, cy, cz] = [t[o]!, t[o + 1]!, t[o + 2]!, t[o + 3]!, t[o + 4]!, t[o + 5]!, t[o + 6]!, t[o + 7]!, t[o + 8]!];
      const det = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
      if (Math.abs(det) < 1e-12) continue;
      const l1 = ((by - cy) * (point[0] - cx) + (cx - bx) * (point[1] - cy)) / det;
      const l2 = ((cy - ay) * (point[0] - cx) + (ax - cx) * (point[1] - cy)) / det;
      const l3 = 1 - l1 - l2;
      // Borders count: the triangles an edge belongs to do not hide it anyway (same depth).
      if (l1 < -1e-9 || l2 < -1e-9 || l3 < -1e-9) continue;
      if (l1 * az + l2 * bz + l3 * cz > point[2] + eps) return true;
    }
    return false;
  }
}

/** Faceted STEP files get large (about 300 bytes per triangle); denser meshes are refused. */
export const MAX_STEP_TRIANGLES = 250_000;

/**
 * Faceted STEP (AP214, one faceted B-rep per body) written by hand: a mesh has no exact
 * surfaces. Every triangle is a planar face; triangles of one planar face share its plane.
 * `positions` replaces the body's own (e.g. turned onto the print bed), in mm.
 */
export function facetedStep(bodies: { name: string; body: MeshBody; positions?: ArrayLike<number> }[], unitName: 'MILLI' | 'CENTI' | 'METRE' | 'INCH', factor: number): Uint8Array {
  const triangles = bodies.reduce((n, b) => n + b.body.triangleCount, 0);
  if (triangles > MAX_STEP_TRIANGLES) {
    throw new Error(`The mesh has ${triangles} triangles; STEP files of meshes are limited to ${MAX_STEP_TRIANGLES}. Export STL or 3MF instead`);
  }
  const lines: string[] = [];
  let id = 0;
  const add = (entity: string) => {
    lines.push(`#${++id}=${entity};`);
    return `#${id}`;
  };
  // STEP reals need a decimal point: 1., 0.5, 1.E-07.
  const num = (v: number) => {
    const [mantissa, exponent] = String(v).split('e');
    const m = mantissa!.includes('.') ? mantissa! : `${mantissa}.`;
    return exponent === undefined ? m : `${m}E${exponent}`;
  };
  const text = (s: string) => `'${s.replace(/'/g, "''").replace(/[^\x20-\x7e]/g, '_')}'`;

  const app = add("APPLICATION_CONTEXT('automotive design')");
  add(`APPLICATION_PROTOCOL_DEFINITION('international standard','automotive_design',2000,${app})`);
  const lengthUnit =
    unitName === 'INCH'
      ? (() => {
          const mm = add('(LENGTH_UNIT()NAMED_UNIT(*)SI_UNIT(.MILLI.,.METRE.))');
          const measure = add(`LENGTH_MEASURE_WITH_UNIT(LENGTH_MEASURE(25.4),${mm})`);
          const exponents = add('DIMENSIONAL_EXPONENTS(1.,0.,0.,0.,0.,0.,0.)');
          return add(`(CONVERSION_BASED_UNIT('INCH',${measure})LENGTH_UNIT()NAMED_UNIT(${exponents}))`);
        })()
      : add(`(LENGTH_UNIT()NAMED_UNIT(*)SI_UNIT(${unitName === 'METRE' ? '$' : `.${unitName}.`},.METRE.))`);
  const angle = add('(NAMED_UNIT(*)PLANE_ANGLE_UNIT()SI_UNIT($,.RADIAN.))');
  const solidAngle = add('(NAMED_UNIT(*)SI_UNIT($,.STERADIAN.)SOLID_ANGLE_UNIT())');
  const uncertainty = add(`UNCERTAINTY_MEASURE_WITH_UNIT(LENGTH_MEASURE(1.E-06),${lengthUnit},'distance_accuracy_value','confusion accuracy')`);
  const context = add(
    `(GEOMETRIC_REPRESENTATION_CONTEXT(3)GLOBAL_UNCERTAINTY_ASSIGNED_CONTEXT((${uncertainty}))GLOBAL_UNIT_ASSIGNED_CONTEXT((${lengthUnit},${angle},${solidAngle}))REPRESENTATION_CONTEXT('Context3D','3D Context'))`,
  );
  const origin = add("CARTESIAN_POINT('',(0.,0.,0.))");
  const zDir = add("DIRECTION('',(0.,0.,1.))");
  const xDir = add("DIRECTION('',(1.,0.,0.))");
  const placement = add(`AXIS2_PLACEMENT_3D('',${origin},${zDir},${xDir})`);
  const productContext = add(`PRODUCT_CONTEXT('',${app},'mechanical')`);
  const definitionContext = add(`PRODUCT_DEFINITION_CONTEXT('part definition',${app},'design')`);

  for (const { name, body, positions: given } of bodies) {
    const p = given ?? body.positions;
    const ix = body.indices;
    const points: string[] = [];
    for (let i = 0; i < p.length; i += 3) points.push(add(`CARTESIAN_POINT('',(${num(p[i]! * factor)},${num(p[i + 1]! * factor)},${num(p[i + 2]! * factor)}))`));
    const plane = (t: number) => {
      const a = 3 * ix[3 * t]!;
      const b = 3 * ix[3 * t + 1]!;
      const c = 3 * ix[3 * t + 2]!;
      const u = [p[b]! - p[a]!, p[b + 1]! - p[a + 1]!, p[b + 2]! - p[a + 2]!];
      const v = [p[c]! - p[a]!, p[c + 1]! - p[a + 1]!, p[c + 2]! - p[a + 2]!];
      const n = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!];
      const len = Math.hypot(n[0]!, n[1]!, n[2]!);
      const dir = len > 0 ? n.map((k) => k / len) : [0, 0, 1];
      const direction = add(`DIRECTION('',(${dir.map(num).join(',')}))`);
      return add(`PLANE('',${add(`AXIS2_PLACEMENT_3D('',${points[ix[3 * t]!]},${direction},$)`)})`);
    };
    const faces: string[] = [];
    for (const face of body.analysis.faces) {
      const shared = face.planar ? plane(face.tris[0]!) : null;
      for (const t of face.tris) {
        const loop = add(`POLY_LOOP('',(${points[ix[3 * t]!]},${points[ix[3 * t + 1]!]},${points[ix[3 * t + 2]!]}))`);
        const bound = add(`FACE_OUTER_BOUND('',${loop},.T.)`);
        faces.push(add(`FACE_SURFACE('',(${bound}),${shared ?? plane(t)},.T.)`));
      }
    }
    const shell = add(`CLOSED_SHELL('',(${faces.join(',')}))`);
    const brep = add(`FACETED_BREP(${text(name)},${shell})`);
    const shape = add(`FACETED_BREP_SHAPE_REPRESENTATION(${text(name)},(${placement},${brep}),${context})`);
    const product = add(`PRODUCT(${text(name)},${text(name)},'',(${productContext}))`);
    add(`PRODUCT_RELATED_PRODUCT_CATEGORY('part',$,(${product}))`);
    const formation = add(`PRODUCT_DEFINITION_FORMATION('','',${product})`);
    const definition = add(`PRODUCT_DEFINITION('design','',${formation},${definitionContext})`);
    const definitionShape = add(`PRODUCT_DEFINITION_SHAPE('','',${definition})`);
    add(`SHAPE_DEFINITION_REPRESENTATION(${definitionShape},${shape})`);
  }

  const fileName = text(bodies[0]?.name ?? 'part');
  const header = [
    'ISO-10303-21;',
    'HEADER;',
    "FILE_DESCRIPTION(('createIt faceted mesh'),'2;1');",
    `FILE_NAME(${fileName},'',(''),(''),'createIt','createIt','');`,
    "FILE_SCHEMA(('AUTOMOTIVE_DESIGN { 1 0 10303 214 1 1 1 1 }'));",
    'ENDSEC;',
    'DATA;',
  ];
  return new TextEncoder().encode([...header, ...lines, 'ENDSEC;', 'END-ISO-10303-21;', ''].join('\n'));
}
