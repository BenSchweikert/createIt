/**
 * Booleans of mesh bodies with Manifold (manifold-3d, Apache-2.0). Manifold objects live in
 * WebAssembly memory without garbage collection, so they exist only inside one call; mesh
 * bodies themselves are plain typed arrays.
 */
import Module, { type Manifold, type ManifoldToplevel } from 'manifold-3d';
import type { Vec3 } from '../core/geometry';
import { MeshBody } from './meshBody';

let wasm: ManifoldToplevel | null = null;
let loading: Promise<void> | null = null;

/** Loads Manifold once. In the browser pass the URL of `manifold.wasm`. */
export function loadManifold(wasmUrl?: string): Promise<void> {
  loading ??= Module(wasmUrl ? { locateFile: () => wasmUrl } : undefined).then((module) => {
    module.setup();
    wasm = module;
  });
  return loading;
}

function api(): ManifoldToplevel {
  if (!wasm) throw new Error('The mesh kernel (Manifold) is not loaded');
  return wasm;
}

function toManifold(body: MeshBody): Manifold {
  const { Manifold, Mesh64 } = api();
  try {
    return new Manifold(new Mesh64({ numProp: 3, vertProperties: body.positions, triVerts: body.indices }));
  } catch (error) {
    const code = (error as { code?: string }).code;
    throw new Error(
      code === 'NotManifold'
        ? 'The mesh body is not closed (it has holes or loose triangles), so it cannot be combined with other bodies'
        : `The mesh body cannot be combined: ${code ?? String(error)}`,
    );
  }
}

function fromManifold(manifold: Manifold): MeshBody {
  const mesh = manifold.getMesh64();
  const positions = new Float64Array(mesh.numVert * 3);
  const p = mesh.vertProperties;
  for (let v = 0; v < positions.length / 3; v++) {
    positions[3 * v] = p[v * mesh.numProp]!;
    positions[3 * v + 1] = p[v * mesh.numProp + 1]!;
    positions[3 * v + 2] = p[v * mesh.numProp + 2]!;
  }
  return new MeshBody(positions, mesh.triVerts.slice());
}

/** Union, difference or intersection of two closed meshes. */
export function meshBoolean(a: MeshBody, b: MeshBody, operation: 'add' | 'subtract' | 'intersect'): MeshBody {
  const ma = toManifold(a);
  try {
    const mb = toManifold(b);
    try {
      const result = ma[operation](mb);
      try {
        return fromManifold(result);
      } finally {
        result.delete();
      }
    } finally {
      mb.delete();
    }
  } finally {
    ma.delete();
  }
}

/** The connected pieces of a mesh body. */
export function meshPieces(body: MeshBody): MeshBody[] {
  const manifold = toManifold(body);
  try {
    const pieces = manifold.decompose();
    try {
      return pieces.map(fromManifold);
    } finally {
      pieces.forEach((piece) => piece.delete());
    }
  } finally {
    manifold.delete();
  }
}

/** Squared distance from `point` to the nearest vertex of the body (pieces are told apart by it). */
export function vertexDistance(body: MeshBody, point: Vec3): number {
  const p = body.positions;
  let best = Infinity;
  for (let i = 0; i < p.length; i += 3) {
    const d = (p[i]! - point[0]) ** 2 + (p[i + 1]! - point[1]) ** 2 + (p[i + 2]! - point[2]) ** 2;
    if (d < best) best = d;
  }
  return best;
}
