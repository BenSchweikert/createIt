/** ISO metric coarse threads (ISO 261/262): nominal diameter and pitch in mm. */
export const ISO_COARSE: readonly { nominal: number; pitch: number }[] = [
  { nominal: 1.6, pitch: 0.35 },
  { nominal: 2, pitch: 0.4 },
  { nominal: 2.5, pitch: 0.45 },
  { nominal: 3, pitch: 0.5 },
  { nominal: 4, pitch: 0.7 },
  { nominal: 5, pitch: 0.8 },
  { nominal: 6, pitch: 1 },
  { nominal: 8, pitch: 1.25 },
  { nominal: 10, pitch: 1.5 },
  { nominal: 12, pitch: 1.75 },
  { nominal: 14, pitch: 2 },
  { nominal: 16, pitch: 2 },
  { nominal: 18, pitch: 2.5 },
  { nominal: 20, pitch: 2.5 },
  { nominal: 22, pitch: 2.5 },
  { nominal: 24, pitch: 3 },
  { nominal: 27, pitch: 3 },
  { nominal: 30, pitch: 3.5 },
  { nominal: 33, pitch: 3.5 },
  { nominal: 36, pitch: 4 },
  { nominal: 42, pitch: 4.5 },
  { nominal: 48, pitch: 5 },
];

/** Thread depth of the basic ISO profile: 5/8 of the fundamental triangle height H = √3/2 · P. */
export const threadDepth = (pitch: number) => (5 / 8) * (Math.sqrt(3) / 2) * pitch;

/** Minor (core) diameter of the basic profile = tap drill size for an internal thread. */
export const minorDiameter = (nominal: number, pitch: number) => nominal - 2 * threadDepth(pitch);

/**
 * The standard size that fits a round face: a shaft's diameter is the nominal (major)
 * diameter, a bore's diameter the core (minor) diameter of the nut thread.
 */
export function isoSizeFor(diameter: number, internal: boolean): { nominal: number; pitch: number } {
  const key = (s: { nominal: number; pitch: number }) => (internal ? minorDiameter(s.nominal, s.pitch) : s.nominal);
  let best = ISO_COARSE[0]!;
  for (const size of ISO_COARSE) if (Math.abs(key(size) - diameter) < Math.abs(key(best) - diameter)) best = size;
  return best;
}
