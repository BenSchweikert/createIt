import type { TessellationOptions } from '@core/api';

export type Resolution = 'high' | 'medium' | 'low' | 'custom';

/** Like Inventor's STL options: three presets plus custom values from the settings. */
export const PRESETS: Record<Exclude<Resolution, 'custom'>, TessellationOptions> = {
  high: { chordTolerance: 0.01, angularTolerance: 5 },
  medium: { chordTolerance: 0.05, angularTolerance: 10 },
  low: { chordTolerance: 0.2, angularTolerance: 20 },
};

export function tessellationFor(resolution: Resolution, custom: TessellationOptions): TessellationOptions {
  return resolution === 'custom' ? custom : PRESETS[resolution];
}

/** Whether a part of the given size fits the build volume without rotating it. */
export function fitsBuildVolume(size: [number, number, number], volume: { x: number; y: number; z: number }): boolean {
  return size[0] <= volume.x && size[1] <= volume.y && size[2] <= volume.z;
}
