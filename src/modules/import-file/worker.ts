import { defineWorkerModule, type Solid } from '@kernel/api';
import { MAX_STL_TRIANGLES, STL_UNITS, stlTriangleCount, unpack } from './codec';
import { importParams } from './params';

/**
 * Imported solids by file content: the whole feature list is rebuilt on every change, and
 * reading a large STEP file takes seconds. Kernel operations never delete their inputs, so a
 * cached solid can be reused. Only the latest few files are kept.
 */
const cache = new Map<string, Solid>();
const CACHE_SIZE = 4;

/** FNV-1a over the packed text, with its length: identifies the file content. */
function keyOf(format: string, scale: number, data: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < data.length; i++) {
    hash ^= data.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `${format}:${scale}:${data.length}:${(hash >>> 0).toString(16)}`;
}

export default defineWorkerModule({
  id: 'import-file',
  features: {
    'import-file.body': (raw, kernel) => {
      const p = importParams.parse(raw);
      const scale = p.format === 'stl' ? STL_UNITS[p.unit] : 1;
      const key = keyOf(p.format, scale, p.data);
      let solid = cache.get(key);
      if (!solid) {
        const bytes = unpack(p.data);
        // Too dense meshes would exhaust OpenCascade's memory and break the kernel for good.
        if (p.format === 'stl') {
          const count = stlTriangleCount(bytes);
          if (count > MAX_STL_TRIANGLES) throw new Error(`The STL mesh has ${count} triangles; at most ${MAX_STL_TRIANGLES} can become a solid body`);
        }
        solid = kernel.importFile(p.format, bytes, scale);
        cache.set(key, solid);
        while (cache.size > CACHE_SIZE) cache.delete(cache.keys().next().value!);
      } else {
        // Most recently used last.
        cache.delete(key);
        cache.set(key, solid);
      }
      return { solid, operation: p.operation };
    },
  },
});
