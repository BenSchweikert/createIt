/**
 * OpenCascade adapter via replicad. Runs in the geometry worker (or in Node for tests).
 */
import opencascade from 'replicad-opencascadejs';
import { BlueprintSketcher, Plane, ProjectionCamera, compoundShapes, createAssembly, organiseBlueprints, measureArea, measureLength, assembleWire, cast, draw, genericSweep, getOC, iterTopo, loft, makeHelix, makeLine, makeThreePointArc, makeVertex, measureDistanceBetween, drawCircle, makeBaseBox, makeCylinder, measureVolume, setOC, type Drawing, type Shape3D } from 'replicad';
import type { CylinderData, ElementMeasure, MeasureResult, TessellationOptions, Vec3 } from '../../core/geometry';
import type { LengthUnit } from '../../core/units';
import { toWorld, type P2, type PlaneBasis } from '../../core/sketch';
import type { Edge2D, Loop2D, Region2D } from '../sketch2d';
import { HybridKernel } from '../hybridKernel';
import { loadManifold } from '../manifold';
import type { EdgeInfo, EdgeMesh, ExactKernel, ExtrudeDirection, FaceInfo, GeometryKernel, HoleSpec, Outline2D, ProjectedView, Solid, TriangleMesh } from '../types';

/** References match within this distance (mm). */
const MATCH = 1e-2;
const near = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < MATCH;
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** Checks that every reference was found; the message names how many are missing. */
function requireAll(found: boolean[], what: string): void {
  const missing = found.filter((f) => !f).length;
  if (missing > 0) throw new Error(`${missing} selected ${what} no longer exist in the body`);
}

function drawLoop(loop: Loop2D): Drawing {
  const first = loop[0];
  if (!first) throw new Error('Empty profile loop');
  if (first.kind === 'circle') return drawCircle(first.r).translate(first.c[0], first.c[1]);
  let pen = draw(first.from);
  for (const edge of loop) {
    if (edge.kind === 'line') pen = pen.lineTo(edge.to);
    else if (edge.kind === 'arc') pen = pen.threePointsArcTo(edge.to, edge.mid);
  }
  return pen.close();
}

function drawRegion(region: Region2D): Drawing {
  let drawing = drawLoop(region.outer);
  for (const hole of region.holes) drawing = drawing.cut(drawLoop(hole));
  return drawing;
}

type Face3D = Shape3D['faces'][number];
type Edge3D = Shape3D['edges'][number];
/** Upper bound for OpenCascade shape hashes (as replicad's `hashCode`). */
const HASH_MAX = 2147483647;

/**
 * The distinct faces or edges of a shape in explorer order, like replicad's `shape.faces` /
 * `shape.edges`. replicad compares every new sub-shape with all earlier ones, which takes minutes
 * for meshes with thousands of faces (imported STL files); an indexed map makes it linear.
 */
function subShapes(shape: Shape3D, kind: 'face'): Face3D[];
function subShapes(shape: Shape3D, kind: 'edge'): Edge3D[];
function subShapes(shape: Shape3D, kind: 'face' | 'edge'): (Face3D | Edge3D)[] {
  const oc = getOC();
  const topo = kind === 'face' ? oc.TopAbs_ShapeEnum.TopAbs_FACE : oc.TopAbs_ShapeEnum.TopAbs_EDGE;
  const explorer = new oc.TopExp_Explorer(shape.wrapped, topo, oc.TopAbs_ShapeEnum.TopAbs_SHAPE);
  // Same hash first, then IsSame: the hash ignores orientation, as IsSame does.
  const seen = new Map<number, (Face3D | Edge3D)[]>();
  const out: (Face3D | Edge3D)[] = [];
  try {
    for (; explorer.More(); explorer.Next()) {
      const item = explorer.Current();
      const hash = oc.ReplicadShapeHasher.HashCode(item, HASH_MAX);
      const bucket = seen.get(hash) ?? [];
      if (bucket.some((s) => s.wrapped.IsSame(item))) continue;
      const wrapped = cast(kind === 'face' ? oc.TopoDS.Face(item) : oc.TopoDS.Edge(item)) as Face3D | Edge3D;
      bucket.push(wrapped);
      seen.set(hash, bucket);
      out.push(wrapped);
    }
  } finally {
    explorer.delete();
  }
  return out;
}

/** Axis, radius and side of a cylindrical face, read from its OpenCascade surface. */
function cylinderOf(face: Face3D, center: Vec3): CylinderData | undefined {
  const oc = getOC();
  const adaptor = new oc.BRepAdaptor_Surface(face.wrapped, true);
  try {
    const cylinder = adaptor.Cylinder();
    const ax = cylinder.Axis();
    const loc = ax.Location();
    const dir = ax.Direction();
    const p: Vec3 = [loc.X(), loc.Y(), loc.Z()];
    const axis: Vec3 = [dir.X(), dir.Y(), dir.Z()];
    const radius = cylinder.Radius();
    const sweep = ((adaptor.LastUParameter() - adaptor.FirstUParameter()) * 180) / Math.PI;
    [loc, dir, ax, cylinder].forEach((o) => o.delete());
    const t = (center[0] - p[0]) * axis[0] + (center[1] - p[1]) * axis[1] + (center[2] - p[2]) * axis[2];
    const origin: Vec3 = [p[0] + axis[0] * t, p[1] + axis[1] * t, p[2] + axis[2] * t];
    // Convex when the outward normal at a point of the face points away from the axis.
    const point = face.pointOnSurface(0.5, 0.5).toTuple() as Vec3;
    const normal = face.normalAt(point).toTuple() as Vec3;
    const radial = point.map((v, k) => v - origin[k]!);
    const convex = normal[0] * radial[0]! + normal[1] * radial[1]! + normal[2] * radial[2]! > 0;
    const along = face.edges.flatMap((edge) =>
      [0, 0.25, 0.5, 0.75, 1].map((u) => {
        const q = edge.pointAt(u).toTuple();
        return (q[0] - origin[0]) * axis[0] + (q[1] - origin[1]) * axis[1] + (q[2] - origin[2]) * axis[2];
      }),
    );
    const span: [number, number] | undefined = along.length > 0 ? [Math.min(...along), Math.max(...along)] : undefined;
    return { origin, axis, radius, convex, sweep, ...(span ? { span } : {}) };
  } catch {
    return undefined;
  } finally {
    adaptor.delete();
  }
}

const toShape = (s: Solid) => s as unknown as Shape3D;
const toSolid = (s: Shape3D) => s as unknown as Solid;
const DEG = Math.PI / 180;

class OcctKernel implements ExactKernel {
  readonly name = 'OpenCascade (replicad)';

  box(size: Vec3, baseCenter: Vec3): Solid {
    if (size.some((v) => !(v > 0))) throw new Error('Box dimensions must be positive');
    // makeBaseBox is centred in X and Y and starts at Z = 0.
    return toSolid(makeBaseBox(size[0], size[1], size[2]).translate(baseCenter) as Shape3D);
  }

  cylinder(radius: number, height: number, baseCenter: Vec3, axis: Vec3 = [0, 0, 1]): Solid {
    if (!(radius > 0) || !(height > 0)) throw new Error('Cylinder dimensions must be positive');
    return toSolid(makeCylinder(radius, height, baseCenter, axis));
  }

  piecesNear(solid: Solid, points: Vec3[]): Solid {
    const pieces = [...iterTopo(toShape(solid).wrapped, 'solid')].map((s) => cast(s) as Shape3D);
    if (pieces.length === 0) throw new Error('Nothing left of the extrusion');
    const chosen = new Set<Shape3D>();
    for (const point of points) {
      const vertex = makeVertex(point);
      let best = pieces[0]!;
      let bestDistance = Infinity;
      for (const piece of pieces) {
        const d = measureDistanceBetween(piece, vertex);
        if (d < bestDistance) [best, bestDistance] = [piece, d];
      }
      chosen.add(best);
    }
    return toSolid([...chosen].reduce((a, b) => a.fuse(b)));
  }

  fuse(a: Solid, b: Solid): Solid {
    return toSolid(toShape(a).fuse(toShape(b)));
  }

  cut(a: Solid, tool: Solid): Solid {
    return toSolid(toShape(a).cut(toShape(tool)));
  }

  intersect(a: Solid, b: Solid): Solid {
    return toSolid(toShape(a).intersect(toShape(b)));
  }

  extrudeRegions(plane: PlaneBasis, regions: Region2D[], distance: number, direction: ExtrudeDirection): Solid {
    if (regions.length === 0) throw new Error('No profile selected');
    if (!(distance > 0)) throw new Error('Extrusion distance must be positive');
    let drawing = drawRegion(regions[0]!);
    for (const region of regions.slice(1)) drawing = drawing.fuse(drawRegion(region));
    const n = plane.normal;
    const shift = direction === 'symmetric' ? -distance / 2 : 0;
    const origin: Vec3 = [plane.origin[0] + n[0] * shift, plane.origin[1] + n[1] * shift, plane.origin[2] + n[2] * shift];
    const sketch = drawing.sketchOnPlane(new Plane(origin, plane.xDir, plane.normal));
    return toSolid(sketch.extrude(direction === 'reversed' ? -distance : distance) as Shape3D);
  }

  project(solids: Solid[], view: { direction: Vec3; xDir: Vec3 }, tolerance: number): ProjectedView {
    const oc = getOC() as any; // eslint-disable-line @typescript-eslint/no-explicit-any
    if (solids.length === 0) return { visible: new Float32Array(), hidden: new Float32Array() };
    const shape = solids.length === 1 ? toShape(solids[0]!) : (compoundShapes(solids.map((s) => toShape(s).clone())) as unknown as Shape3D);
    const camera = new ProjectionCamera([0, 0, 0], view.direction, view.xDir);
    const algo = new oc.HLRBRep_Algo();
    algo.Add(shape.wrapped, 0);
    const projector = new oc.HLRAlgo_Projector(camera.wrapped);
    algo.Projector(projector);
    algo.Update();
    algo.Hide();
    const result = new oc.HLRBRep_HLRToShape(algo);
    const segments = (compounds: unknown[]): Float32Array => {
      const out: number[] = [];
      for (const compound of compounds) {
        if (!compound || (compound as { IsNull(): boolean }).IsNull()) continue;
        const edges = [...iterTopo(compound as never, 'edge')].map((e) => cast(e));
        if (edges.length === 0) continue;
        for (const e of edges) oc.BRepLib.BuildCurves3d((e as { wrapped: unknown }).wrapped);
        const { lines, edgeGroups } = (compoundShapes(edges as never) as unknown as Shape3D).meshEdges({ tolerance, angularTolerance: 0.1 });
        for (const g of edgeGroups) {
          for (let i = g.start; i < g.start + g.count - 1; i++) out.push(lines[3 * i]!, lines[3 * i + 1]!, lines[3 * i + 3]!, lines[3 * i + 4]!);
        }
      }
      return new Float32Array(out);
    };
    try {
      return {
        visible: segments([result.VCompound(), result.Rg1LineVCompound(), result.OutLineVCompound()]),
        hidden: segments([result.HCompound(), result.Rg1LineHCompound(), result.OutLineHCompound()]),
      };
    } finally {
      result.delete();
      projector.delete();
      algo.delete();
      camera.delete();
      if (solids.length > 1) shape.delete();
    }
  }

  extrudeOutlines(plane: PlaneBasis, outlines: Outline2D[], distance: number, direction: ExtrudeDirection): Solid {
    if (!(distance > 0)) throw new Error('Extrusion distance must be positive');
    const near = (a: P2, b: P2) => Math.abs(a[0] - b[0]) < 1e-9 && Math.abs(a[1] - b[1]) < 1e-9;
    const blueprints = outlines.flatMap((outline) => {
      const sketcher = new BlueprintSketcher();
      sketcher.movePointerTo(outline.start);
      let last = outline.start;
      let count = 0;
      for (const s of outline.segments) {
        if (near(s.to, last)) continue;
        if (s.kind === 'line') sketcher.lineTo(s.to);
        else if (s.kind === 'quad') sketcher.quadraticBezierCurveTo(s.to, s.c);
        else sketcher.cubicBezierCurveTo(s.to, s.c1, s.c2);
        last = s.to;
        count++;
      }
      // A closed outline needs at least two pieces besides the closing line.
      return count >= 2 ? [sketcher.close()] : [];
    });
    if (blueprints.length === 0) throw new Error('Nothing to extrude');
    const n = plane.normal;
    const shift = direction === 'symmetric' ? -distance / 2 : 0;
    const origin: Vec3 = [plane.origin[0] + n[0] * shift, plane.origin[1] + n[1] * shift, plane.origin[2] + n[2] * shift];
    const sketches = organiseBlueprints(blueprints).sketchOnPlane(new Plane(origin, plane.xDir, plane.normal));
    return toSolid(sketches.extrude(direction === 'reversed' ? -distance : distance) as Shape3D);
  }

  sweepRegions(plane: PlaneBasis, regions: Region2D[], pathPlane: PlaneBasis, path: Edge2D[]): Solid {
    if (regions.length === 0) throw new Error('No profile selected');
    if (path.length === 0) throw new Error('No path');
    const spine = () =>
      assembleWire(
        path.map((e) =>
          e.kind === 'line'
            ? makeLine(toWorld(pathPlane, e.from), toWorld(pathPlane, e.to))
            : e.kind === 'arc'
              ? makeThreePointArc(toWorld(pathPlane, e.from), toWorld(pathPlane, e.mid), toWorld(pathPlane, e.to))
              : (() => {
                  throw new Error('A full circle cannot be a sweep path');
                })(),
        ),
      );
    const sweepLoop = (loop: Loop2D) => {
      const wire = drawLoop(loop).sketchOnPlane(new Plane(plane.origin, plane.xDir, plane.normal)) as unknown as { wire: Parameters<typeof genericSweep>[0] };
      return genericSweep(wire.wire, spine(), { transitionMode: 'right' });
    };
    let result: Shape3D | null = null;
    try {
      for (const region of regions) {
        let solid = sweepLoop(region.outer);
        for (const hole of region.holes) solid = solid.cut(sweepLoop(hole));
        result = result ? result.fuse(solid) : solid;
      }
    } catch (error) {
      if (error instanceof Error && !/WebAssembly|object/.test(error.message)) throw error;
      throw new Error('The sweep failed: the profile may be larger than a bend of the path, or the path has sharp kinks');
    }
    return toSolid(result!);
  }

  loftLoops(sections: { plane: PlaneBasis; loop: Loop2D }[], ruled: boolean): Solid {
    if (sections.length < 2) throw new Error('A loft needs at least two sections');
    const wires = sections.map(
      ({ plane, loop }) => (drawLoop(loop).sketchOnPlane(new Plane(plane.origin, plane.xDir, plane.normal)) as unknown as { wire: Parameters<typeof loft>[0][number] }).wire,
    );
    try {
      return toSolid(loft(wires, { ruled }));
    } catch {
      throw new Error('The loft failed: the sections may cross each other or lie in the same plane');
    }
  }

  revolveRegions(plane: PlaneBasis, regions: Region2D[], axis: { origin: Vec3; dir: Vec3 }, angle: number, direction: ExtrudeDirection): Solid {
    if (regions.length === 0) throw new Error('No profile selected');
    if (!(angle > 0) || angle > 360) throw new Error('Revolution angle must be between 0 and 360 degrees');
    const sketch = () => {
      let drawing = drawRegion(regions[0]!);
      for (const region of regions.slice(1)) drawing = drawing.fuse(drawRegion(region));
      return drawing.sketchOnPlane(new Plane(plane.origin, plane.xDir, plane.normal));
    };
    const turn = (a: number) => sketch().revolve(axis.dir, { origin: axis.origin, angle: a }) as Shape3D;
    if (angle >= 360 || direction === 'normal') return toSolid(turn(angle));
    if (direction === 'reversed') return toSolid(turn(-angle));
    return toSolid(turn(angle / 2).fuse(turn(-angle / 2)));
  }

  coilRegions(plane: PlaneBasis, regions: Region2D[], axis: { origin: Vec3; dir: Vec3 }, pitch: number, turns: number, leftHanded: boolean): Solid {
    if (regions.length === 0) throw new Error('No profile selected');
    if (!(pitch > 0)) throw new Error('The pitch must be positive');
    if (!(turns > 0)) throw new Error('The number of turns must be positive');
    const length = Math.hypot(...axis.dir);
    if (!(length > 0)) throw new Error('The axis has no length');
    const dir = axis.dir.map((v) => v / length) as Vec3;
    const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    if (Math.abs(dot(dir, plane.normal)) > 1e-6) throw new Error('The axis must lie in the sketch plane');
    // In-plane direction perpendicular to the axis: the radial direction of the profile.
    const u = cross(plane.normal, dir);
    const points = regions.flatMap((r) =>
      r.outer.flatMap((e): P2[] => (e.kind === 'circle' ? [[e.c[0] + e.r, e.c[1]], [e.c[0] - e.r, e.c[1]], [e.c[0], e.c[1] + e.r], [e.c[0], e.c[1] - e.r]] : e.kind === 'arc' ? [e.from, e.mid, e.to] : [e.from, e.to])),
    );
    const radial = points.map((p) => dot(sub(toWorld(plane, p), axis.origin), u));
    const along = points.map((p) => dot(sub(toWorld(plane, p), axis.origin), dir));
    const side = Math.sign(radial.reduce((a, b) => a + b, 0));
    if (side === 0 || radial.some((r) => r * side < -1e-6)) throw new Error('The profile must lie on one side of the axis');
    if (Math.max(...along) - Math.min(...along) > pitch + 1e-6) throw new Error('The pitch is smaller than the profile: the turns would overlap');
    const distances = radial.map((r) => r * side);
    const radius = (Math.min(...distances) + Math.max(...distances)) / 2;
    if (!(radius > 1e-6)) throw new Error('The profile must lie on one side of the axis');
    const height = (Math.min(...along) + Math.max(...along)) / 2;
    const center: Vec3 = [axis.origin[0] + dir[0] * height, axis.origin[1] + dir[1] * height, axis.origin[2] + dir[2] * height];
    const spine = () => {
      const helix = makeHelix(pitch, pitch * turns, radius, center, dir, leftHanded);
      // Turn the helix so it starts in the profile's half-plane.
      const start = sub(helix.startPoint.toTuple() as Vec3, center);
      const target: Vec3 = [u[0] * side, u[1] * side, u[2] * side];
      const angle = Math.atan2(dot(cross(start, target), dir), dot(start, target)) / DEG;
      return Math.abs(angle) > 1e-9 ? helix.rotate(angle, center, dir) : helix;
    };
    const sweepLoop = (loop: Loop2D) => {
      const wire = drawLoop(loop).sketchOnPlane(new Plane(plane.origin, plane.xDir, plane.normal)) as unknown as { wire: Parameters<typeof genericSweep>[0] };
      return genericSweep(wire.wire, spine(), { frenet: true });
    };
    let result: Shape3D | null = null;
    try {
      for (const region of regions) {
        let solid = sweepLoop(region.outer);
        for (const hole of region.holes) solid = solid.cut(sweepLoop(hole));
        result = result ? result.fuse(solid) : solid;
      }
    } catch (error) {
      if (error instanceof Error && !/WebAssembly|object/.test(error.message)) throw error;
      throw new Error('The coil failed: check the profile and the pitch');
    }
    return toSolid(result!);
  }

  importFile(format: 'step' | 'stl', data: Uint8Array, scale: number): Solid {
    if (!(scale > 0)) throw new Error('The scale must be positive');
    const oc = getOC();
    const fs = (oc as unknown as { FS: { writeFile(path: string, data: Uint8Array): void; unlink(path: string): void } }).FS;
    const path = `/import-${Date.now()}-${Math.random().toString(36).slice(2)}.${format}`;
    fs.writeFile(path, data);
    let shape: Shape3D;
    try {
      if (format === 'step') {
        const reader = new oc.STEPControl_Reader();
        try {
          if (reader.ReadFile(path) !== oc.IFSelect_ReturnStatus.IFSelect_RetDone) throw new Error('The STEP file could not be read');
          reader.TransferRoots(new oc.Message_ProgressRange());
          shape = cast(reader.OneShape()) as Shape3D;
        } finally {
          reader.delete();
        }
      } else {
        const reader = new oc.StlAPI_Reader();
        const triangles = new oc.TopoDS_Shell();
        const sew = new oc.BRepBuilderAPI_Sewing(1e-4, true, true, true, false);
        const progress = new oc.Message_ProgressRange();
        try {
          if (!reader.Read(triangles, path)) throw new Error('The STL file could not be read');
          // The reader returns loose triangles: sew them into closed shells first.
          sew.Add(triangles);
          sew.Perform(progress);
          const unify = new oc.ShapeUpgrade_UnifySameDomain(sew.SewedShape(), true, true, false);
          unify.Build();
          const maker = new oc.BRepBuilderAPI_MakeSolid();
          const shells = [...iterTopo(unify.Shape(), 'shell')];
          if (shells.length === 0) throw new Error('The STL mesh is not closed');
          for (const s of shells) maker.Add(oc.TopoDS.Shell(s));
          const solid = maker.Solid();
          oc.BRepLib.OrientClosedSolid(solid);
          shape = cast(solid) as Shape3D;
          unify.delete();
          maker.delete();
        } finally {
          [reader, triangles, sew, progress].forEach((o) => o.delete());
        }
      }
    } finally {
      fs.unlink(path);
    }
    const solids = [...iterTopo(shape.wrapped, 'solid')];
    if (solids.length === 0) throw new Error('The file contains no solid body');
    if (!(measureVolume(shape) > 0)) throw new Error('The imported body has no volume (open mesh?)');
    return toSolid(scale !== 1 ? shape.scale(scale, [0, 0, 0]) : shape);
  }

  stepFile(bodies: { name: string; solid: Solid }[], unit: LengthUnit, layFlat?: Vec3): Uint8Array {
    let shapes = bodies.map((b) => toShape(b.solid).clone());
    if (layFlat) {
      // Same placement as mesh.layFlat: normal to −Z, centred in X/Y, bottom on Z = 0.
      const l = Math.hypot(...layFlat);
      const n = layFlat.map((v) => v / l) as Vec3;
      const angle = (Math.acos(Math.max(-1, Math.min(1, -n[2]))) * 180) / Math.PI;
      if (angle > 1e-9) {
        const axis: Vec3 = Math.abs(angle - 180) < 1e-9 ? [1, 0, 0] : [-n[1], n[0], 0];
        shapes = shapes.map((s) => s.rotate(angle, [0, 0, 0], axis));
      }
      const box = shapes.map((s) => s.boundingBox.bounds);
      const min = [0, 1, 2].map((k) => Math.min(...box.map((b) => b[0][k]!)));
      const max = [0, 1, 2].map((k) => Math.max(...box.map((b) => b[1][k]!)));
      const shift: Vec3 = [-(min[0]! + max[0]!) / 2, -(min[1]! + max[1]!) / 2, -min[2]!];
      shapes = shapes.map((s) => s.translate(shift));
    }
    const units: Record<LengthUnit, 'MM' | 'CM' | 'M' | 'INCH'> = { mm: 'MM', cm: 'CM', m: 'M', in: 'INCH' };
    // As replicad's exportSTEP, but reading the file synchronously (writers are synchronous).
    const oc = getOC();
    const doc = createAssembly(shapes.map((shape, i) => ({ shape, name: bodies[i]!.name })));
    const unitSetup = new oc.STEPCAFControl_Writer();
    oc.Interface_Static.SetCVal('xstep.cascade.unit', 'MM');
    oc.Interface_Static.SetCVal('write.step.unit', units[unit]);
    const session = new oc.XSControl_WorkSession();
    const writer = new oc.STEPCAFControl_Writer(session, false);
    const progress = new oc.Message_ProgressRange();
    try {
      writer.SetColorMode(true);
      writer.SetNameMode(true);
      oc.Interface_Static.SetIVal('write.surfacecurve.mode', 1);
      oc.Interface_Static.SetIVal('write.precision.mode', 0);
      oc.Interface_Static.SetIVal('write.step.assembly', 2);
      // 4 = AP214 IS: read by older CAD programs too (5 would be AP242).
      oc.Interface_Static.SetIVal('write.step.schema', 4);
      if (!writer.Perform(doc.wrapped, 'createit.step', progress)) throw new Error('Writing the STEP file failed');
      const fs = (oc as unknown as { FS: { readFile(path: string): Uint8Array; unlink(path: string): void } }).FS;
      const data = fs.readFile('/createit.step');
      fs.unlink('/createit.step');
      return data;
    } finally {
      [progress, writer, session, unitSetup].forEach((o) => o.delete());
      doc.delete();
      shapes.forEach((s) => s.delete());
    }
  }

  measure(items: { solid: Solid; kind: 'face' | 'edge' | 'body'; index?: number }[]): MeasureResult {
    const oc = getOC();
    type Direction = { kind: 'plane' | 'line'; dir: Vec3 } | { kind: 'axis'; origin: Vec3; dir: Vec3 };
    const shapes: { wrapped: unknown }[] = [];
    const directions: (Direction | null)[] = [];
    const elements: ElementMeasure[] = items.map((item) => {
      const solid = toShape(item.solid);
      if (item.kind === 'body') {
        shapes.push(solid);
        directions.push(null);
        const [min, max] = solid.boundingBox.bounds;
        return { kind: 'body', volume: measureVolume(solid), area: measureArea(solid), size: [max[0] - min[0], max[1] - min[1], max[2] - min[2]] as Vec3 };
      }
      if (item.kind === 'face') {
        const face = subShapes(solid, 'face')[item.index ?? -1];
        if (!face) throw new Error('The face no longer exists');
        shapes.push(face);
        const element: ElementMeasure = { kind: 'face', area: measureArea(face) };
        let direction: Direction | null = null;
        if (face.geomType === 'PLANE') {
          const center = face.center.toTuple() as Vec3;
          direction = { kind: 'plane', dir: face.normalAt(center).toTuple() as Vec3 };
        } else if (face.geomType === 'CYLINDRE') {
          const cylinder = cylinderOf(face, face.center.toTuple() as Vec3);
          if (cylinder) {
            element.radius = cylinder.radius;
            direction = { kind: 'axis', origin: cylinder.origin, dir: cylinder.axis };
          }
        }
        directions.push(direction);
        return element;
      }
      const edge = subShapes(solid, 'edge')[item.index ?? -1];
      if (!edge) throw new Error('The edge no longer exists');
      shapes.push(edge);
      const element: ElementMeasure = { kind: 'edge', length: measureLength(edge) };
      let direction: Direction | null = null;
      if (edge.geomType === 'LINE') {
        const a = edge.startPoint.toTuple() as Vec3;
        const b = edge.endPoint.toTuple() as Vec3;
        direction = { kind: 'line', dir: [b[0] - a[0], b[1] - a[1], b[2] - a[2]] };
      } else if (edge.geomType === 'CIRCLE') {
        const adaptor = new oc.BRepAdaptor_Curve(edge.wrapped);
        try {
          const circle = adaptor.Circle();
          const ax = circle.Axis();
          const loc = ax.Location();
          const dir = ax.Direction();
          element.radius = circle.Radius();
          direction = { kind: 'axis', origin: [loc.X(), loc.Y(), loc.Z()], dir: [dir.X(), dir.Y(), dir.Z()] };
          [loc, dir, ax, circle].forEach((o) => o.delete());
        } finally {
          adaptor.delete();
        }
      }
      directions.push(direction);
      return element;
    });
    const result: MeasureResult = { elements };
    if (items.length !== 2) return result;

    const tool = new oc.BRepExtrema_DistShapeShape();
    try {
      tool.LoadS1(shapes[0]!.wrapped as never);
      tool.LoadS2(shapes[1]!.wrapped as never);
      tool.Perform();
      if (tool.IsDone() && tool.NbSolution() > 0) {
        const p1 = tool.PointOnShape1(1);
        const p2 = tool.PointOnShape2(1);
        result.distance = { value: tool.Value(), from: [p1.X(), p1.Y(), p1.Z()], to: [p2.X(), p2.Y(), p2.Z()] };
        p1.delete();
        p2.delete();
      }
    } finally {
      tool.delete();
    }

    const unit = (v: Vec3): Vec3 => {
      const l = Math.hypot(...v);
      return [v[0] / l, v[1] / l, v[2] / l];
    };
    const [a, b] = directions;
    if (a && b) {
      const cos = Math.min(1, Math.abs(unit(a.dir).reduce((s, v, k) => s + v * unit(b.dir)[k]!, 0)));
      let angle = (Math.acos(cos) * 180) / Math.PI;
      // A line against a plane: angle to the plane, not to its normal.
      if ((a.kind === 'plane') !== (b.kind === 'plane') && a.kind !== 'axis' && b.kind !== 'axis') angle = 90 - angle;
      if (a.kind !== 'axis' || b.kind !== 'axis') result.angle = angle;
      if (a.kind === 'axis' && b.kind === 'axis' && cos > 0.9999) {
        const d = unit(a.dir);
        const w: Vec3 = [b.origin[0] - a.origin[0], b.origin[1] - a.origin[1], b.origin[2] - a.origin[2]];
        const along = w[0] * d[0] + w[1] * d[1] + w[2] * d[2];
        result.axisDistance = Math.hypot(w[0] - d[0] * along, w[1] - d[1] * along, w[2] - d[2] * along);
      }
    }
    return result;
  }

  faces(solid: Solid): FaceInfo[] {
    return subShapes(toShape(solid), 'face').map((face) => {
      // Only planar faces need a normal (for sketches); on curved faces the centre of
      // mass is not on the surface and evaluating a normal there can fail.
      let center: Vec3 = [0, 0, 0];
      try {
        center = face.center.toTuple() as Vec3;
        if (face.geomType === 'CYLINDRE') return { planar: false, center, normal: [0, 0, 0] as Vec3, cylinder: cylinderOf(face, center) };
        if (face.geomType !== 'PLANE') return { planar: false, center, normal: [0, 0, 0] as Vec3 };
        return { planar: true, center, normal: face.normalAt(center).toTuple() as Vec3 };
      } catch {
        return { planar: false, center, normal: [0, 0, 0] as Vec3 };
      }
    });
  }

  edgeInfo(solid: Solid): EdgeInfo[] {
    return subShapes(toShape(solid), 'edge').map((edge) => ({ mid: edge.pointAt(0.5).toTuple() as Vec3 }));
  }

  fillet(solid: Solid, edges: Vec3[], radius: number): Solid {
    if (!(radius > 0)) throw new Error('Fillet radius must be positive');
    const shape = toShape(solid);
    const mids = subShapes(shape, 'edge').map((edge) => edge.pointAt(0.5).toTuple() as Vec3);
    requireAll(edges.map((e) => mids.some((m) => near(e, m))), 'edges');
    return toSolid(shape.fillet((edge) => (edges.some((e) => near(e, edge.pointAt(0.5).toTuple() as Vec3)) ? radius : null)));
  }

  chamfer(solid: Solid, edges: Vec3[], distance: number): Solid {
    if (!(distance > 0)) throw new Error('Chamfer distance must be positive');
    const shape = toShape(solid);
    const mids = subShapes(shape, 'edge').map((edge) => edge.pointAt(0.5).toTuple() as Vec3);
    requireAll(edges.map((e) => mids.some((m) => near(e, m))), 'edges');
    return toSolid(shape.chamfer((edge) => (edges.some((e) => near(e, edge.pointAt(0.5).toTuple() as Vec3)) ? distance : null)));
  }

  shell(solid: Solid, openFaces: Vec3[], thickness: number): Solid {
    if (!(thickness > 0)) throw new Error('Wall thickness must be positive');
    const shape = toShape(solid);
    const found = openFaces.map(() => false);
    const faces = subShapes(shape, 'face').filter((face) => {
      const i = openFaces.findIndex((c) => near(c, face.center.toTuple() as Vec3));
      if (i >= 0) found[i] = true;
      return i >= 0;
    });
    requireAll(found, 'faces');
    return toSolid(shape.shell(thickness, (finder) => finder.inList(faces)));
  }

  holeTool(plane: PlaneBasis, centers: P2[], spec: HoleSpec): Solid {
    if (centers.length === 0) throw new Error('A hole needs at least one center point');
    if (!(spec.diameter > 0) || !(spec.depth > 0)) throw new Error('Hole diameter and depth must be positive');
    const r = spec.diameter / 2;
    const lead = 0.05; // start slightly above the face for a clean cut
    // Half cross-section (radius, height) from the axis outwards, height along the plane normal.
    const outline: P2[] = [[0, lead]];
    if (spec.counterbore) {
      const cb = spec.counterbore.diameter / 2;
      if (cb <= r) throw new Error('The counterbore must be larger than the hole');
      outline.push([cb, lead], [cb, -spec.counterbore.depth], [r, -spec.counterbore.depth]);
    } else if (spec.countersink) {
      const cs = spec.countersink.diameter / 2;
      if (cs <= r) throw new Error('The countersink must be larger than the hole');
      const sink = (cs - r) / Math.tan((spec.countersink.angle * Math.PI) / 360);
      outline.push([cs + lead * Math.tan((spec.countersink.angle * Math.PI) / 360), lead], [cs, 0], [r, -sink]);
    } else {
      outline.push([r, lead]);
    }
    outline.push([r, -spec.depth], [0, -spec.depth]);
    let pen = draw(outline[0]!);
    for (const p of outline.slice(1)) pen = pen.lineTo(p);
    const profile = pen.close();
    const n = plane.normal;
    let tool: Shape3D | null = null;
    for (const [u, v] of centers) {
      const c: Vec3 = [
        plane.origin[0] + u * plane.xDir[0] + v * plane.yDir[0],
        plane.origin[1] + u * plane.xDir[1] + v * plane.yDir[1],
        plane.origin[2] + u * plane.xDir[2] + v * plane.yDir[2],
      ];
      // Profile plane through the axis: x = sketch x, y = plane normal.
      const section = new Plane(c, plane.xDir, cross(plane.xDir, n));
      const one = profile.clone().sketchOnPlane(section).revolve(n, { origin: c }) as Shape3D;
      tool = tool ? tool.fuse(one) : one;
    }
    return toSolid(tool!);
  }

  translate(solid: Solid, vector: Vec3): Solid {
    return toSolid(toShape(solid).clone().translate(vector));
  }

  rotate(solid: Solid, angle: number, origin: Vec3, axis: Vec3): Solid {
    return toSolid(toShape(solid).clone().rotate(angle, origin, axis));
  }

  mirror(solid: Solid, origin: Vec3, normal: Vec3): Solid {
    return toSolid(toShape(solid).clone().mirror(normal, origin));
  }

  volume(solid: Solid): number {
    return measureVolume(toShape(solid));
  }

  tessellate(solid: Solid, options: TessellationOptions): TriangleMesh {
    const mesh = toShape(solid).mesh({
      tolerance: options.chordTolerance,
      angularTolerance: options.angularTolerance * DEG,
    });
    // faceGroups come in face order but are keyed by hash; map them onto faces() order.
    const order = new Map(subShapes(toShape(solid), 'face').map((f, i) => [f.hashCode, i]));
    const faceGroups = new Array<{ start: number; count: number }>(order.size).fill({ start: 0, count: 0 });
    for (const g of mesh.faceGroups) {
      const i = order.get(g.faceId);
      if (i !== undefined) faceGroups[i] = { start: g.start, count: g.count };
    }
    return {
      positions: new Float32Array(mesh.vertices),
      normals: new Float32Array(mesh.normals),
      indices: new Uint32Array(mesh.triangles),
      faceGroups,
    };
  }

  edges(solid: Solid, options: TessellationOptions): EdgeMesh {
    const shape = toShape(solid);
    const { lines, edgeGroups } = shape.meshEdges({
      tolerance: options.chordTolerance,
      angularTolerance: options.angularTolerance * DEG,
    });
    const byHash = new Map(edgeGroups.map((g) => [g.edgeId, g]));
    // Each edge is a polyline of `count` points; turn it into segments, in edgeInfo() order.
    const out: number[] = [];
    const groups: EdgeMesh['groups'] = [];
    for (const edge of subShapes(shape, 'edge')) {
      const g = byHash.get(edge.hashCode);
      const start = out.length / 6;
      if (g) {
        for (let i = g.start; i < g.start + g.count - 1; i++) {
          out.push(lines[3 * i]!, lines[3 * i + 1]!, lines[3 * i + 2]!, lines[3 * i + 3]!, lines[3 * i + 4]!, lines[3 * i + 5]!);
        }
      }
      groups.push({ start, count: out.length / 6 - start });
    }
    return { segments: new Float32Array(out), groups };
  }
}

let ready: Promise<GeometryKernel> | null = null;

/**
 * Loads OpenCascade and Manifold (mesh bodies) once. In the browser pass the URLs of
 * `replicad_single.wasm` and `manifold.wasm`; in Node the modules find them next to themselves.
 */
export function createOcctKernel(wasmUrl?: string, manifoldUrl?: string): Promise<GeometryKernel> {
  ready ??= (async () => {
    const [oc] = await Promise.all([
      (opencascade as (options?: { locateFile?: () => string }) => Promise<unknown>)(wasmUrl ? { locateFile: () => wasmUrl } : undefined),
      loadManifold(manifoldUrl),
    ]);
    setOC(oc as Parameters<typeof setOC>[0]);
    return new HybridKernel(new OcctKernel());
  })();
  return ready;
}
