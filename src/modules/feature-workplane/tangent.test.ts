import { describe, expect, it } from 'vitest';
import type { CylinderData, Vec3 } from '@kernel/api';
import { matchCylinder, tangentPlane, zeroDirection } from './tangent';

const round = (v: Vec3) => v.map((x) => Math.round(x * 1e9) / 1e9 + 0);
const pipeAlongX: CylinderData = { origin: [30, 0, 10], axis: [1, 0, 0], radius: 10, convex: true };

describe('tangent work plane', () => {
  it('0° is up (+Z), or +X for a vertical axis', () => {
    expect(round(zeroDirection([1, 0, 0]))).toEqual([0, 0, 1]);
    expect(round(zeroDirection([0, 1, 0]))).toEqual([0, 0, 1]);
    expect(round(zeroDirection([0, 0, -1]))).toEqual([1, 0, 0]);
  });

  it('touches the surface at the angle, normal away from the axis, x along the axis', () => {
    const top = tangentPlane(pipeAlongX, 0, 0, 0);
    expect(round(top.origin)).toEqual([30, 0, 20]);
    expect(round(top.normal)).toEqual([0, 0, 1]);
    expect(round(top.xDir)).toEqual([1, 0, 0]);
    // right-handed basis
    const [x, y, n] = [top.xDir, top.yDir, top.normal];
    expect(round([x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]])).toEqual(round(n));
    // 90° turns right-handed around +X: from +Z to -Y
    const side = tangentPlane(pipeAlongX, 90, 5, 2);
    expect(round(side.origin)).toEqual([35, -12, 10]);
    expect(round(side.normal)).toEqual([0, -1, 0]);
  });

  it('follows the face: same side and axis, closest radius', () => {
    const outer = { ...pipeAlongX, origin: [50, 0, 10] as Vec3, radius: 12 };
    const bore = { ...outer, radius: 8, convex: false };
    const other = { ...outer, origin: [50, 5, 10] as Vec3, radius: 10 };
    expect(matchCylinder(pipeAlongX, [bore, other, outer, undefined])).toEqual({ ...pipeAlongX, radius: 12 });
    expect(matchCylinder({ ...pipeAlongX, convex: false }, [outer, bore])?.radius).toBe(8);
    expect(matchCylinder(pipeAlongX, [other])).toBeNull();
  });
});
