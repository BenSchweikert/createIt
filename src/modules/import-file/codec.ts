import { deflateSync, inflateSync } from 'fflate';

/** File bytes → compressed base64 text, to keep imported files inside the part (project file, autosave). */
export function pack(bytes: Uint8Array): string {
  const packed = deflateSync(bytes, { level: 9 });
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
