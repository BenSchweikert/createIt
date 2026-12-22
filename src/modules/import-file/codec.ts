import { deflateSync, inflateSync } from 'fflate';

/** File bytes → compressed base64 text, to keep imported files inside the part (project file, autosave). */
export function pack(bytes: Uint8Array): string {
  // Level 6: nearly as small as 9 and several times faster on files of many megabytes.
  const packed = deflateSync(bytes, { level: 6 });
  let binary = '';
  for (let i = 0; i < packed.length; i += 0x8000) binary += String.fromCharCode(...packed.subarray(i, i + 0x8000));
  return btoa(binary);
}

export function unpack(text: string): Uint8Array {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return inflateSync(bytes);
}

/** Format from the file name; null if not supported. */
export function formatOf(fileName: string): 'step' | 'stl' | null {
  const ext = fileName.toLowerCase().split('.').pop();
  if (ext === 'step' || ext === 'stp') return 'step';
  if (ext === 'stl') return 'stl';
  return null;
}

/** mm per unit of an STL file (STL has no unit; STEP files carry their own). */
export const STL_UNITS = { mm: 1, cm: 10, m: 1000, in: 25.4 } as const;

/** Largest file that can be imported (bytes). */
export const MAX_FILE_BYTES = 100 * 1024 * 1024;

/**
 * Up to this count every STL triangle becomes a face of an exact solid. Above it OpenCascade's
 * WebAssembly memory would run out (about 100,000 triangles crash it; 62,000 work), so denser
 * meshes are imported as mesh bodies.
 */
export const MAX_STL_TRIANGLES = 60_000;

/** Number of triangles of a binary or ASCII STL file. */
export function stlTriangleCount(bytes: Uint8Array): number {
  if (bytes.length >= 84) {
    const count = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(80, true);
    if (84 + count * 50 === bytes.length) return count;
  }
  // ASCII: one "facet" per triangle ("endfacet" is not counted).
  const text = new TextDecoder().decode(bytes);
  return text.match(/(^|\s)facet\s/g)?.length ?? 0;
}

/** Why a file cannot be imported (translation key and values), or null. */
export function importProblem(bytes: Uint8Array): { key: string; values?: Record<string, number> } | null {
  if (bytes.length > MAX_FILE_BYTES) return { key: 'import-file.tooLarge', values: { max: MAX_FILE_BYTES / 1024 / 1024 } };
  return null;
}

/** STL files with more triangles than `MAX_STL_TRIANGLES` become mesh bodies. */
export function importsAsMesh(format: 'step' | 'stl', bytes: Uint8Array): boolean {
  return format === 'stl' && stlTriangleCount(bytes) > MAX_STL_TRIANGLES;
}
