import { describe, expect, it } from 'vitest';
import { slotForOffset } from './MarkingMenu';

describe('marking menu gesture', () => {
  it('needs some travel before a direction counts', () => {
    expect(slotForOffset(5, -10, 8)).toBeNull();
  });
  it('maps screen directions to slots n, e, s, w, ne, se, sw, nw', () => {
    expect(slotForOffset(0, -50, 8)).toBe(0);
    expect(slotForOffset(50, 0, 8)).toBe(1);
    expect(slotForOffset(0, 50, 8)).toBe(2);
    expect(slotForOffset(-50, 0, 8)).toBe(3);
    expect(slotForOffset(40, -40, 8)).toBe(4);
    expect(slotForOffset(-40, -40, 8)).toBe(7);
  });
  it('only chooses among used slots, and not when far off', () => {
    expect(slotForOffset(40, -40, 2)).toBe(0); // NE between N and E: N wins the tie
    expect(slotForOffset(-50, 0, 2)).toBeNull(); // W unused; nearest N/E are 90° away
  });
});
