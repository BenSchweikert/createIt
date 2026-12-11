import { describe, expect, it } from 'vitest';
import manifest from './index';

// Generic checks (translations, ids, shortcuts, settings) run for every module in
// tests/conformance. Test this module's own behaviour here.
describe('feature-loft', () => {
  it('contributes its command', () => {
    expect(manifest.contributes.commands?.map((c) => c.id)).toContain('feature-loft.loft');
  });
});
