import { expect, test, type Page } from '@playwright/test';

test.use({ locale: 'de-DE' });

type V3 = [number, number, number];
async function at(page: Page, p: V3) {
  const box = (await page.getByTestId('viewport').boundingBox())!;
  const s = await page.evaluate((q) => window.__createit!.project(q), p);
  return { x: box.x + s.x, y: box.y + s.y };
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect.poll(() => page.evaluate(() => window.__createit?.kernelStatus()), { timeout: 45_000 }).toBe('ready');
  await page.getByRole('tab', { name: '3D-Modell' }).click();
  await page.locator('[data-command="feature-primitives.box"]').click();
  await page.locator('[data-panel="feature-primitives.boxDialog"]').getByTestId('dialog-ok').click();
  await expect.poll(() => page.evaluate(() => window.__createit!.getBodies().length)).toBe(1);
  await expect.poll(() => page.evaluate(() => window.__createit!.isAnimating())).toBe(false);
});

test('right click on a face offers a new sketch and opens the dark sketch environment', async ({ page }) => {
  const s = await at(page, [3, 3, 20]);
  await page.mouse.move(s.x, s.y);
  await page.mouse.click(s.x, s.y, { button: 'right' });
  const menu = page.getByRole('menu');
  await expect(menu.getByRole('menuitem', { name: 'Neue Skizze' })).toBeVisible();
  await expect(menu.getByRole('menuitem', { name: 'Wandung' })).toBeVisible();
  await expect(menu.getByRole('menuitem', { name: 'Rundung' })).toHaveCount(0);
  await expect(menu.getByRole('menuitem', { name: 'Ausgangsansicht' })).toBeVisible();
  await menu.getByRole('menuitem', { name: 'Neue Skizze' }).click();
  await expect(page.getByRole('tab', { name: 'Skizze', exact: true })).toBeVisible();
  await expect(page.locator('.viewport')).toHaveClass(/env-sketch/);
  await expect(page.getByTestId('sketch-grid')).toBeVisible();
});

test('right click on an edge offers fillet with the edge preselected', async ({ page }) => {
  const s = await at(page, [0, -10, 20]);
  await page.mouse.move(s.x, s.y);
  await page.mouse.click(s.x, s.y, { button: 'right' });
  await page.getByRole('menu').getByRole('menuitem', { name: 'Rundung' }).click();
  await expect(page.locator('[data-panel="feature-fillet.filletDialog"]').getByTestId('edge-count')).toHaveText('1 Kante gewählt');
});

test('right click on empty space offers repeat and the view commands', async ({ page }) => {
  const box = (await page.getByTestId('viewport').boundingBox())!;
  await page.mouse.click(box.x + 60, box.y + box.height - 120, { button: 'right' });
  const menu = page.getByRole('menu');
  // The marking menu starts with "Repeat" for the last command (the box from beforeEach).
  await expect(menu.getByRole('menuitem')).toHaveText(['Wiederholen: Quader', 'Ausgangsansicht', 'Alles zoomen', 'Vorherige Ansicht']);
  await expect(menu.getByRole('menuitem', { name: 'Wiederholen: Quader' })).toHaveAttribute('data-slot', 'n');
  await menu.getByRole('menuitem', { name: 'Wiederholen: Quader' }).click();
  await expect(page.locator('[data-panel="feature-primitives.boxDialog"]')).toBeVisible();
});

test('marking gesture: hold the right button, move up, release repeats the last command', async ({ page }) => {
  const box = (await page.getByTestId('viewport').boundingBox())!;
  const x = box.x + 200;
  const y = box.y + box.height - 150;
  await page.mouse.move(x, y);
  await page.mouse.down({ button: 'right' });
  await expect(page.getByTestId('marking-menu')).toBeVisible();
  await page.mouse.move(x + 3, y - 40, { steps: 4 });
  await expect(page.getByRole('menuitem', { name: 'Wiederholen: Quader' })).toHaveClass(/active/);
  await page.mouse.move(x + 5, y - 70, { steps: 4 });
  await page.mouse.up({ button: 'right' });
  await expect(page.getByTestId('marking-menu')).toHaveCount(0);
  await expect(page.locator('[data-panel="feature-primitives.boxDialog"]')).toBeVisible();
});

test('sketch marking menu: finish, frequent tools and repeat of the last sketch tool', async ({ page }) => {
  await page.getByText('Ursprung', { exact: true }).click();
  await page.locator('[data-origin="xy"]').click();
  await page.keyboard.press('s');
  await expect(page.getByRole('tab', { name: 'Skizze', exact: true })).toBeVisible();
  await page.locator('[data-command="sketch-core.circle"]').click();
  const box = (await page.getByTestId('viewport').boundingBox())!;
  await page.mouse.click(box.x + 200, box.y + 200, { button: 'right' });
  const menu = page.getByRole('menu');
  await expect(menu.getByRole('menuitem')).toHaveText(['Wiederholen: Kreis', 'OK', 'Skizze fertig stellen', 'Linie', 'Rechteck', 'Bemaßung']);
  await menu.getByRole('menuitem', { name: 'Linie' }).click();
  await expect(page.locator('[data-command="sketch-core.line"]')).toHaveAttribute('aria-pressed', 'true');
});

test('the running sketch tool is shown pressed in the ribbon', async ({ page }) => {
  await page.getByText('Ursprung', { exact: true }).click();
  await page.locator('[data-origin="xy"]').click();
  await page.keyboard.press('s');
  await expect(page.getByRole('tab', { name: 'Skizze', exact: true })).toBeVisible();
  const line = page.locator('[data-command="sketch-core.line"]');
  const circle = page.locator('[data-command="sketch-core.circle"]');
  await expect(line).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('l');
  await expect(line).toHaveAttribute('aria-pressed', 'true');
  await expect(line).toHaveClass(/active/);
  await circle.click();
  await expect(circle).toHaveAttribute('aria-pressed', 'true');
  await expect(line).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('Escape');
  await expect(circle).toHaveAttribute('aria-pressed', 'false');
});

test('emboss: text raised on a face, then engraved', async ({ page }) => {
  const s = await at(page, [3, 3, 20]);
  await page.mouse.move(s.x, s.y);
  await page.mouse.click(s.x, s.y, { button: 'right' });
  await page.getByRole('menu').getByRole('menuitem', { name: 'Neue Skizze' }).click();
  await page.locator('[data-command="sketch-core.finish"]').click();
  await page.getByRole('tab', { name: '3D-Modell' }).click();
  await page.locator('[data-command="feature-emboss.emboss"]').click();
  const dialog = page.locator('[data-panel="feature-emboss.dialog"]');
  await expect(dialog.getByTestId('emboss-points')).toHaveText('Am Skizzenursprung');
  await dialog.locator('textarea[name="text"]').fill('Hi');
  await dialog.locator('input[name="height"]').fill('6');
  await dialog.locator('input[name="depth"]').fill('1');
  await dialog.locator('input[name="depth"]').press('Tab');
  await expect.poll(() => page.evaluate(() => window.__createit!.isBusy())).toBe(false);
  await dialog.getByTestId('dialog-ok').click();
  await expect(dialog).toBeHidden();
  const volume = () => page.evaluate(() => window.__createit!.getBodies()[0]!.volume);
  await expect.poll(volume).toBeGreaterThan(8000 + 10);
  const raised = (await volume()) - 8000;

  await page.locator('[data-feature="Prägung1"]').dblclick();
  await dialog.locator('select[name="mode"]').selectOption('engraved');
  await dialog.getByTestId('dialog-ok').click();
  await expect.poll(volume).toBeCloseTo(8000 - raised, 1);
});
