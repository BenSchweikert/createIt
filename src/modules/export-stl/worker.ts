import { defineWorkerModule, faceNormal, type ExportBody, type ExportContext } from '@kernel/api';

/** Binary STL: 80-byte header, triangle count, 50 bytes per triangle. All bodies in one file. */
export function writeBinaryStl(bodies: ExportBody[], context: ExportContext): Uint8Array {
  const count = bodies.reduce((n, b) => n + b.indices.length / 3, 0);
  const buffer = new ArrayBuffer(84 + 50 * count);
  const view = new DataView(buffer);
  const header = `createIt STL ${context.name} unit=${context.unit}`.slice(0, 80);
  for (let i = 0; i < header.length; i++) view.setUint8(i, header.charCodeAt(i) & 0x7f);
  view.setUint32(80, count, true);
  let offset = 84;
  for (const { positions: p, indices } of bodies) {
    for (let t = 0; t < indices.length; t += 3) {
      const corners = [indices[t]!, indices[t + 1]!, indices[t + 2]!] as const;
      const n = faceNormal(p, ...corners);
      for (const v of n) {
        view.setFloat32(offset, v, true);
        offset += 4;
      }
      for (const c of corners) {
        for (let k = 0; k < 3; k++) {
          view.setFloat32(offset, p[3 * c + k]!, true);
          offset += 4;
        }
      }
      view.setUint16(offset, 0, true);
      offset += 2;
    }
  }
  return new Uint8Array(buffer);
}

export function writeAsciiStl(bodies: ExportBody[], context: ExportContext): Uint8Array {
  const name = context.name.replace(/\s+/g, '_') || 'createIt';
  const lines: string[] = [`solid ${name}`];
  const f = (v: number) => v.toExponential(6);
  for (const { positions: p, indices } of bodies) {
    for (let t = 0; t < indices.length; t += 3) {
      const corners = [indices[t]!, indices[t + 1]!, indices[t + 2]!] as const;
      const n = faceNormal(p, ...corners);
      lines.push(`  facet normal ${n.map(f).join(' ')}`, '    outer loop');
      for (const c of corners) lines.push(`      vertex ${f(p[3 * c]!)} ${f(p[3 * c + 1]!)} ${f(p[3 * c + 2]!)}`);
      lines.push('    endloop', '  endfacet');
    }
  }
  lines.push(`endsolid ${name}`, '');
  return new TextEncoder().encode(lines.join('\n'));
}

export default defineWorkerModule({
  id: 'export-stl',
  exporters: {
    'export-stl.stl': (bodies, context) =>
      context.options.ascii === true ? writeAsciiStl(bodies, context) : writeBinaryStl(bodies, context),
  },
});
