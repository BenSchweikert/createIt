import { readFile } from 'node:fs/promises';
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
const features = (page: Page) => page.evaluate(() => window.__createit!.getFeatures().map((f) => f.name));
const volume = async (page: Page) => (await page.evaluate(() => window.__createit!.getBodies()))[0]?.volume ?? 0;
const settled = (page: Page) => expect.poll(() => page.evaluate(() => window.__createit!.isAnimating())).toBe(false);

async function at(page: Page, p: V3) {
  const box = (await page.getByTestId('viewport').boundingBox())!;
  const s = await page.evaluate((q) => window.__createit!.project(q), p);
  return { x: box.x + s.x, y: box.y + s.y };
}
async function click(page: Page, p: V3) {
  const s = await at(page, p);
  await page.mouse.move(s.x - 3, s.y - 3);
  await page.mouse.move(s.x, s.y);
  await page.mouse.click(s.x, s.y);
}
async function box(page: Page, values: Record<string, string> = {}) {
  await page.getByRole('tab', { name: '3D-Modell' }).click();
  await page.locator('[data-command="feature-primitives.box"]').click();
  const dialog = page.locator('[data-panel="feature-primitives.boxDialog"]');
  for (const [k, v] of Object.entries(values)) await dialog.locator(`input[name="${k}"]`).fill(v);
  await dialog.getByTestId('dialog-ok').click();
  await expect.poll(() => volume(page)).toBeGreaterThan(0);
}
async function sketchOnXY(page: Page) {
  await page.getByText('Ursprung', { exact: true }).click();
  await page.locator('[data-origin="xy"]').click();
  await page.keyboard.press('s');
  await expect(page.getByRole('tab', { name: 'Skizze', exact: true })).toBeVisible();
  await settled(page);
}

test('undo and redo in the quick access toolbar and with Ctrl+Z / Ctrl+Y', async ({ page }) => {
  const undo = page.locator('.quick-access [data-command="app-history.undo"]');
  await expect(undo).toBeDisabled();
  await box(page);
  await expect(undo).toBeEnabled();
  await page.keyboard.press('Control+z');
  await expect.poll(() => features(page)).toEqual([]);
  await page.keyboard.press('Control+y');
  await expect.poll(() => features(page)).toEqual(['Quader1']);
  await undo.click();
  await expect.poll(() => features(page)).toEqual([]);
});

test('a sketch + extrusion are two undo steps; a dialog with live preview is one', async ({ page }) => {
  await sketchOnXY(page);
  await page.locator('[data-command="sketch-core.rectangle"]').click();
  await click(page, [0, 0, 0]);
  await click(page, [20, 10, 0]);
  await page.keyboard.press('e');
  const dialog = page.locator('[data-panel="feature-extrude.dialog"]');
  for (const d of ['3', '6', '9']) await dialog.locator('input[name="distance"]').fill(d);
  await dialog.getByTestId('dialog-ok').click();
  await expect.poll(() => volume(page)).toBeCloseTo(1800, 2);
  await page.keyboard.press('Control+z');
  await expect.poll(() => features(page)).toEqual(['Skizze1']);
  await page.keyboard.press('Control+z');
  await expect.poll(() => features(page)).toEqual([]);
});

test('undo inside a sketch removes the last geometry', async ({ page }) => {
  await sketchOnXY(page);
  await page.keyboard.press('l');
  await click(page, [0, 0, 0]);
  await click(page, [20, 5, 0]);
  await click(page, [20, 15, 0]);
  await page.keyboard.press('Escape');
  await expect(page.locator('.sketch.active .curves line')).toHaveCount(2);
  await page.keyboard.press('Control+z');
  await expect(page.locator('.sketch.active .curves line')).toHaveCount(1);
  await page.keyboard.press('Control+y');
  await expect(page.locator('.sketch.active .curves line')).toHaveCount(2);
});

test('the part survives a reload (autosave)', async ({ page }) => {
  await box(page, { length: '30' });
  await page.waitForTimeout(600);
  await page.reload();
  await expect.poll(() => page.evaluate(() => window.__createit?.kernelStatus()), { timeout: 45_000 }).toBe('ready');
  await expect.poll(() => features(page)).toEqual(['Quader1']);
  await expect.poll(() => volume(page)).toBeCloseTo(30 * 20 * 20, 2);
});

test('save, new and open a part file', async ({ page }) => {
  await box(page);
  const [download] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')]);
  expect(download.suggestedFilename()).toBe('Bauteil1.cit.json');
  const path = (await download.path())!;
  const file = JSON.parse(await readFile(path, 'utf8'));
  expect(file).toMatchObject({ format: 'createit-part', version: 1, units: 'mm' });

  await page.locator('.quick-access [data-command="app-file.new"]').click();
  await expect.poll(() => features(page)).toEqual([]);

  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.locator('.quick-access [data-command="app-file.open"]').click()]);
  await chooser.setFiles({ name: 'Halter.cit.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file)) });
  await expect.poll(() => features(page)).toEqual(['Quader1']);
  await expect(page.getByTestId('part-name')).toHaveText('Halter');
  await expect(page.getByTestId('notification')).toContainText('„Halter“ geöffnet');

  const [bad] = await Promise.all([page.waitForEvent('filechooser'), page.locator('.quick-access [data-command="app-file.open"]').click()]);
  await bad.setFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"hello":1}') });
  await expect(page.getByTestId('notification')).toContainText('kein createIt-Bauteil');
  await expect.poll(() => features(page)).toEqual(['Quader1']);
});

test('revolve a profile around a construction line (R)', async ({ page }) => {
  await sketchOnXY(page);
  await page.locator('[data-command="sketch-core.construction"]').click(); // construction mode for the axis
  await page.keyboard.press('l');
  await click(page, [0, 0, 0]);
  await click(page, [0, 25, 0]);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.locator('[data-command="sketch-core.construction"]').click();
  await page.locator('[data-command="sketch-core.rectangle"]').click();
  await click(page, [5, 0, 0]);
  await click(page, [10, 20, 0]);
  await page.keyboard.press('r');
  const dialog = page.locator('[data-panel="feature-revolve.dialog"]');
  await expect(dialog.locator('[data-select="axis"]')).toContainText('Achse gewählt');
  await dialog.getByTestId('dialog-ok').click();
  await expect.poll(() => volume(page)).toBeCloseTo(Math.PI * 75 * 20, 0);
  await expect(page.locator('[data-feature="Drehung1"]')).toBeVisible();
});

test('sketch on a planar face of a body and extrude a boss onto it', async ({ page }) => {
  await box(page); // 20 mm cube on the XY plane, top face at z = 20
  await click(page, [3, 3, 20]);
  await page.keyboard.press('s');
  await expect(page.getByRole('tab', { name: 'Skizze', exact: true })).toBeVisible();
  await settled(page);
  const view = await page.evaluate(() => window.__createit!.getView());
  expect(view.dir.map((v) => Math.round(v * 1000) / 1000)).toEqual([0, 0, 1]);
  await page.keyboard.press('c');
  await click(page, [0, 0, 20]);
  await click(page, [5, 0, 20]);
  await page.keyboard.press('e');
  await page.locator('[data-panel="feature-extrude.dialog"]').getByTestId('dialog-ok').click();
  await expect.poll(() => volume(page)).toBeCloseTo(8000 + Math.PI * 25 * 10, 1);
});

test('a through-all cut from a face sketch drills through the body', async ({ page }) => {
  await box(page);
  await click(page, [3, 3, 20]);
  await page.keyboard.press('s');
  await expect(page.getByRole('tab', { name: 'Skizze', exact: true })).toBeVisible();
  await settled(page);
  await page.keyboard.press('c');
  await click(page, [0, 0, 20]);
  await click(page, [4, 0, 20]);
  await page.keyboard.press('e');
  const dialog = page.locator('[data-panel="feature-extrude.dialog"]');
  await dialog.locator('select[name="extent"]').selectOption('throughAll');
  await dialog.locator('[data-direction="reversed"]').click();
  await dialog.locator('[data-operation="cut"]').click();
  await dialog.getByTestId('dialog-ok').click();
  await expect.poll(() => volume(page)).toBeCloseTo(8000 - Math.PI * 16 * 20, 1);
});
