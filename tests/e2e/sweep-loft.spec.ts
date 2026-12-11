import { expect, test, type Page } from '@playwright/test';

test.use({ locale: 'de-DE' });

test.beforeEach(async ({ page }) => {
  page.on('dialog', (d) => void d.accept());
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect.poll(() => page.evaluate(() => window.__createit?.kernelStatus()), { timeout: 45_000 }).toBe('ready');
});

type V3 = [number, number, number];
const volume = async (page: Page) => (await page.evaluate(() => window.__createit!.getBodies()))[0]?.volume ?? 0;
const settled = (page: Page) => expect.poll(() => page.evaluate(() => window.__createit!.isAnimating())).toBe(false);

async function click(page: Page, p: V3) {
  const box = (await page.getByTestId('viewport').boundingBox())!;
  const s = await page.evaluate((q) => window.__createit!.project(q), p);
  await page.mouse.move(box.x + s.x - 3, box.y + s.y - 3);
  await page.mouse.move(box.x + s.x, box.y + s.y);
  await page.mouse.click(box.x + s.x, box.y + s.y);
}
async function sketchOn(page: Page, plane: 'xy' | 'xz') {
  if (!(await page.locator(`[data-origin="${plane}"]`).isVisible())) await page.getByText('Ursprung').click();
  await page.locator(`[data-origin="${plane}"]`).click();
  await page.keyboard.press('s');
  await expect(page.getByRole('tab', { name: 'Skizze', exact: true })).toHaveAttribute('aria-selected', 'true');
  await settled(page);
}
async function finish(page: Page) {
  await page.locator('[data-command="sketch-core.finish"]').click();
  await settled(page);
}
async function circle(page: Page, center: V3, onRim: V3) {
  await page.keyboard.press('c');
  await click(page, center);
  await click(page, onRim);
  await page.keyboard.press('Escape');
}

test('sweep a circle along a path sketch (Shift+S)', async ({ page }) => {
  await sketchOn(page, 'xy');
  await circle(page, [0, 0, 0], [5, 0, 0]);
  await finish(page);
  await sketchOn(page, 'xz');
  await page.keyboard.press('l');
  await click(page, [0, 0, 0]);
  await click(page, [0, 0, 40]);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Shift+S'); // finishes the path sketch, takes the circle sketch as profile
  const dialog = page.locator('[data-panel="feature-sweep.dialog"]');
  await expect(dialog.getByTestId('profile-count')).toHaveText('1 Profil gewählt');
  await expect(dialog.locator('select[name="path"]')).toHaveValue(/.+/);
  await dialog.getByTestId('dialog-ok').click();
  await expect.poll(() => volume(page)).toBeCloseTo(Math.PI * 25 * 40, 0);
  await expect(page.locator('[data-feature="Sweeping1"]')).toBeVisible();
});

test('loft between a circle and a smaller one on a work plane (Shift+L)', async ({ page }) => {
  await sketchOn(page, 'xy');
  await circle(page, [0, 0, 0], [10, 0, 0]);
  await finish(page);
  await page.locator('[data-origin="xy"]').click(); // preselect the base plane in the browser
  await page.getByRole('tab', { name: '3D-Modell', exact: true }).click();
  await page.locator('[data-command="feature-workplane.plane"]').click();
  const plane = page.locator('[data-panel="feature-workplane.dialog"]');
  await plane.locator('input[name="offset"]').fill('20');
  await plane.getByTestId('dialog-ok').click();
  await settled(page);
  await click(page, [22, 22, 20]); // corner of the work plane
  await page.keyboard.press('s');
  await expect(page.getByRole('tab', { name: 'Skizze', exact: true })).toBeVisible();
  await settled(page);
  await circle(page, [0, 0, 20], [5, 0, 20]);
  await page.keyboard.press('Shift+L');
  const dialog = page.locator('[data-panel="feature-loft.dialog"]');
  await expect(dialog.locator('input[type="checkbox"][name^="section-"]:checked')).toHaveCount(2);
  await dialog.locator('input[name="ruled"]').check();
  await dialog.getByTestId('dialog-ok').click();
  await expect.poll(() => volume(page)).toBeCloseTo((Math.PI * 20 * (100 + 50 + 25)) / 3, 0);
  await expect(page.locator('[data-feature="Erhebung1"]')).toBeVisible();
});

test('coil: a spring from a circle and a construction axis', async ({ page }) => {
  await sketchOn(page, 'xy');
  await page.locator('[data-command="sketch-core.construction"]').click();
  await page.keyboard.press('l');
  await click(page, [0, 0, 0]);
  await click(page, [0, 25, 0]);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.locator('[data-command="sketch-core.construction"]').click();
  await circle(page, [10, 5, 0], [12, 5, 0]);
  await finish(page);
  await page.locator('[data-command="feature-coil.coil"]').click();
  const dialog = page.locator('[data-panel="feature-coil.dialog"]');
  await expect(dialog.locator('[data-select="axis"]')).toContainText('Achse gewählt');
  await expect(dialog.getByTestId('coil-size')).toHaveText('Steigung 5 mm, 3 Umdrehungen');
  await dialog.locator('select[name="method"]').selectOption('pitchHeight');
  await dialog.locator('input[name="height"]').fill('20');
  await expect(dialog.getByTestId('coil-size')).toHaveText('Steigung 5 mm, 4 Umdrehungen');
  await dialog.getByTestId('dialog-ok').click();
  await expect.poll(() => volume(page), { timeout: 20_000 }).toBeCloseTo(Math.PI * 4 * 2 * Math.PI * 10 * 4, -1);
  await expect(page.locator('[data-feature="Spirale1"]')).toBeVisible();
});
