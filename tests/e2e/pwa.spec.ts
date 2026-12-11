import { expect, test } from '@playwright/test';

const production = !!process.env.E2E_BASE_URL;

test('the web app manifest is linked and lists installable icons', async ({ page, request }) => {
  await page.goto('/');
  const href = await page.locator('link[rel="manifest"]').getAttribute('href');
  const manifest = await (await request.get(href!)).json();
  expect(manifest.display).toBe('standalone');
  const sizes = manifest.icons.map((i: { sizes: string }) => i.sizes);
  expect(sizes).toEqual(expect.arrayContaining(['192x192', '512x512']));
  for (const icon of manifest.icons) expect((await request.get(icon.src)).ok()).toBe(true);
});

test('offline after the first visit (production build only)', async ({ page, context }) => {
  test.skip(!production, 'the service worker exists only in the production build');
  test.setTimeout(120_000);
  await page.goto('/');
  await expect.poll(() => page.evaluate(() => window.__createit?.kernelStatus()), { timeout: 45_000 }).toBe('ready');
  // Wait until the service worker has precached everything and controls the page.
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller), { timeout: 60_000 }).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await expect.poll(() => page.evaluate(() => window.__createit?.kernelStatus()), { timeout: 45_000 }).toBe('ready');
  await page.locator('[data-command="feature-primitives.box"]').click();
  await page.locator('[data-panel="feature-primitives.boxDialog"]').getByTestId('dialog-ok').click();
  await expect.poll(() => page.evaluate(() => window.__createit!.getBodies()[0]?.volume ?? 0)).toBeCloseTo(8000, 0);
});

test('the application menu names version and licence and links the source code (AGPL)', async ({ page, request }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /Anwendungsmenü|Application menu/ }).click();
  await expect(page.getByTestId('app-about')).toContainText(/createIt \d+\.\d+\.\d+ · AGPL-3\.0/);
  await expect(page.getByTestId('app-source')).toHaveAttribute('href', /^https:\/\/github\.com\/.+\/createIt$/);
  if (production) {
    const notice = await (await request.get('third-party-licenses.txt')).text();
    expect(notice).toContain('replicad-opencascadejs');
    expect(notice).toContain('GNU LESSER GENERAL PUBLIC LICENSE');
  }
});
