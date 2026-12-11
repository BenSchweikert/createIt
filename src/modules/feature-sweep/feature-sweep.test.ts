import { describe, expect, it } from 'vitest';
import manifest from './index';

// Generic checks (translations, ids, shortcuts, settings) run for every module in
// tests/conformance. Test this module's own behaviour here.
describe('feature-sweep', () => {
  it('contributes its command', () => {
    expect(manifest.contributes.commands?.map((c) => c.id)).toContain('feature-sweep.sweep');
  });
});

describe('path candidates', () => {
  it('offers sketches with lines or arcs, not the profile sketch or construction-only sketches', async () => {
    const { pathCandidates } = await import('./SweepDialog');
    const sk = (id: string, entities: unknown[]) => ({ id, type: 'sketch-core.sketch', name: id, params: { entities } });
    const list = pathCandidates(
      [
        sk('profile', [{ kind: 'line' }]),
        sk('path', [{ kind: 'arc' }]),
        sk('helper', [{ kind: 'line', construction: true }]),
        sk('circle', [{ kind: 'circle' }]),
        { id: 'e', type: 'feature-extrude.extrude', name: 'e', params: {} },
      ],
      'profile',
    );
    expect(list.map((f) => f.id)).toEqual(['path']);
  });
});
