import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import {
  fitSphere,
  halfHeight,
  homeView,
  interpolate,
  orbit,
  pan,
  rightOf,
  sameView,
  standardUp,
  viewFrom,
  zoomAt,
} from './cameraMath';

const close = (a: Vector3, b: [number, number, number]) => expect(a.distanceTo(new Vector3(...b))).toBeLessThan(1e-9);

describe('standard views', () => {
  it('front view looks along -Z with Y up and X to the right', () => {
    const v = viewFrom(new Vector3(0, 0, 1), homeView());
    close(v.up, [0, 1, 0]);
    close(rightOf(v), [1, 0, 0]);
  });

  it('top view keeps the front edge at the bottom of the screen', () => {
    close(standardUp(new Vector3(0, 1, 0)), [0, 0, -1]);
    close(standardUp(new Vector3(0, -1, 0)), [0, 0, 1]);
  });

  it('home view is the isometric front-right-top corner', () => {
    const v = homeView();
    close(v.dir, [1 / Math.sqrt(3), 1 / Math.sqrt(3), 1 / Math.sqrt(3)]);
    expect(v.up.dot(v.dir)).toBeCloseTo(0);
    expect(v.up.y).toBeGreaterThan(0);
  });
});

describe('navigation', () => {
  const front = viewFrom(new Vector3(0, 0, 1), homeView());

  it('pan moves the scene with the cursor', () => {
    const v = pan(front, 100, 0, 600);
    // Dragging right moves the scene right, so the target moves left (-X).
    expect(v.target.x).toBeCloseTo(-(2 * halfHeight(front) * 100) / 600);
    expect(v.target.y).toBeCloseTo(0);
  });

  it('orbit right turns the camera to the left around Y', () => {
    const v = orbit(front, 100, 0);
    expect(v.dir.x).toBeLessThan(0);
    expect(v.dir.y).toBeCloseTo(0);
    expect(v.dir.length()).toBeCloseTo(1);
  });

  it('orbit down lifts the camera and keeps the basis orthonormal', () => {
    const v = orbit(front, 0, 80);
    expect(v.dir.y).toBeGreaterThan(0);
    expect(v.up.dot(v.dir)).toBeCloseTo(0);
    expect(v.up.length()).toBeCloseTo(1);
  });

  it('zoom keeps the point under the cursor fixed', () => {
    const aspect = 1.5;
    const ndc: [number, number] = [0.5, -0.25];
    const before = front.target.clone().addScaledVector(rightOf(front), ndc[0] * aspect * halfHeight(front)).addScaledVector(front.up, ndc[1] * halfHeight(front));
    const v = zoomAt(front, 2, ndc[0], ndc[1], aspect);
    const after = v.target.clone().addScaledVector(rightOf(v), ndc[0] * aspect * halfHeight(v)).addScaledVector(v.up, ndc[1] * halfHeight(v));
    expect(v.zoom).toBe(2);
    expect(after.distanceTo(before)).toBeLessThan(1e-9);
  });

  it('fit frames a sphere around its center', () => {
    const v = fitSphere(front, new Vector3(10, 0, 0), 30, 1.5);
    close(v.target, [10, 0, 0]);
    expect(halfHeight(v)).toBeGreaterThan(30);
  });

  it('interpolation hits both ends', () => {
    const a = homeView();
    const b = viewFrom(new Vector3(0, 1, 0), a);
    expect(sameView(interpolate(a, b, 0), a, 1e-6)).toBe(true);
    expect(sameView(interpolate(a, b, 1), b, 1e-6)).toBe(true);
  });
});
