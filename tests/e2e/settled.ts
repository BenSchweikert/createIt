import { expect, type Page } from '@playwright/test';

/**
 * Waits until the camera rests: no animation and an unchanged view over 250 ms. Checking only
 * `isAnimating()` once is racy on slow machines: a view animation (e.g. into a sketch) can start a
 * frame after the check, and clicks then land on the wrong model points.
 */
export const settled = (page: Page) =>
  expect
    .poll(() =>
      page.evaluate(async () => {
        const hooks = window.__createit!;
        const before = JSON.stringify(hooks.getView());
        await new Promise((resolve) => setTimeout(resolve, 250));
        return !hooks.isAnimating() && JSON.stringify(hooks.getView()) === before;
      }),
    )
    .toBe(true);
