import { parse, type Font } from 'opentype.js';
import boldUrl from './fonts/LiberationSans-Bold.ttf?inline';
import regularUrl from './fonts/LiberationSans-Regular.ttf?inline';

/** The fonts ship inside the worker bundle (data URLs), so features rebuild synchronously and offline. */
const SOURCES = { regular: regularUrl, bold: boldUrl } as const;
const cache = new Map<keyof typeof SOURCES, Font>();

function decode(dataUrl: string): ArrayBuffer {
  const binary = atob(dataUrl.slice(dataUrl.indexOf(',') + 1));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

export function fontFor(style: keyof typeof SOURCES): Font {
  let font = cache.get(style);
  if (!font) {
    font = parse(decode(SOURCES[style]));
    cache.set(style, font);
  }
  return font;
}
