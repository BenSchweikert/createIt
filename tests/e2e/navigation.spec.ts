import { expect, test, type Page } from '@playwright/test';

type Vec = [number, number, number];

test.use({ locale: 'de-DE' });

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.getByTestId('viewport')).toBeVisible();
  await expect.poll(() => page.evaluate(() => !!window.__createit)).toBe(true);
});

const getView = (page: Page) => page.evaluate(() => window.__createit!.getView());

async function settled(page: Page) {
  await expect.poll(() => page.evaluate(() => window.__createit!.isAnimating())).toBe(false);
  return getView(page);
}

function expectVec(actual: number[], expected: Vec, digits = 3) {
  actual.forEach((v, i) => expect(v, `component ${i}`).toBeCloseTo(expected[i]!, digits));
}

const norm = (v: Vec): Vec => {
  const l = Math.hypot(...v);
  return v.map((x) => x / l) as Vec;
};

async function viewportCenter(page: Page) {
  const box = (await page.getByTestId('viewport').boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

async function clickCube(page: Page, dir: Vec) {
  // Let the cube hover state settle so the click lands on the projected piece.
  const point = await page.evaluate((d) => window.__createit!.viewCubePoint(d), dir);
  expect(point).not.toBeNull();
  await page.mouse.move(point!.x, point!.y);
  await page.mouse.click(point!.x, point!.y);
}

test('shows the Inventor-style frame in German', async ({ page }) => {
  for (const tab of ['3D-Modell', 'Prüfen', 'Extras', 'Verwalten', 'Ansicht']) {
    await expect(page.getByRole('tab', { name: tab, exact: true })).toBeVisible();
  }
  await expect(page.locator('.browser-header')).toHaveText('Modell');
  await expect(page.getByTestId('part-name')).toHaveText('Bauteil1');
  await expect(page.getByTestId('status-hint')).toHaveText('Bereit');
  await expect(page.getByTestId('viewcube')).toBeVisible();
  await expect(page).toHaveTitle('Bauteil1 – createIt');
});

test('starts in the isometric home view', async ({ page }) => {
  const view = await settled(page);
  expectVec(view.dir, norm([1, 1, 1]));
});

test('mouse wheel zooms around the cursor, forward zooms out', async ({ page }) => {
  const c = await viewportCenter(page);
  await page.mouse.move(c.x, c.y);
  const start = (await getView(page)).zoom;
  await page.mouse.wheel(0, -300);
  await expect.poll(async () => (await getView(page)).zoom).toBeLessThan(start);
  await page.mouse.wheel(0, 600);
  await expect.poll(async () => (await getView(page)).zoom).toBeGreaterThan(start);
});

test('middle mouse button pans, Shift + middle orbits', async ({ page }) => {
  const c = await viewportCenter(page);
  const before = await getView(page);

  await page.mouse.move(c.x, c.y);
  await page.mouse.down({ button: 'middle' });
  await page.mouse.move(c.x + 120, c.y + 40, { steps: 5 });
  await page.mouse.up({ button: 'middle' });
  const panned = await getView(page);
  expect(Math.hypot(...panned.target.map((v, i) => v - before.target[i]!))).toBeGreaterThan(5);
  expectVec(panned.dir, before.dir as Vec);

  await page.keyboard.down('Shift');
  await page.mouse.down({ button: 'middle' });
  await page.mouse.move(c.x + 220, c.y + 40, { steps: 5 });
  await page.mouse.up({ button: 'middle' });
  await page.keyboard.up('Shift');
  const orbited = await getView(page);
  expectVec(orbited.target, panned.target as Vec);
  expect(Math.hypot(...orbited.dir.map((v, i) => v - panned.dir[i]!))).toBeGreaterThan(0.2);
});

test('ViewCube faces, edges and corners set the view', async ({ page }) => {
  await clickCube(page, [0, 1, 0]);
  let view = await settled(page);
  expectVec(view.dir, [0, 1, 0]);
  expectVec(view.up, [0, 0, -1]);

  // From the top view the front edge is at the bottom of the cube.
  await clickCube(page, [0, 1, 1]);
  view = await settled(page);
  expectVec(view.dir, norm([0, 1, 1]));

  await clickCube(page, [1, 1, 1]);
  view = await settled(page);
  expectVec(view.dir, norm([1, 1, 1]));
});

test('F6 returns home and F5 goes back to the previous view', async ({ page }) => {
  await clickCube(page, [0, 0, 1]);
  let view = await settled(page);
  expectVec(view.dir, [0, 0, 1]);

  await page.keyboard.press('F6');
  view = await settled(page);
  expectVec(view.dir, norm([1, 1, 1]));

  await page.evaluate(() => ((window as unknown as { marker: number }).marker = 42));
  await page.keyboard.press('F5');
  view = await settled(page);
  expectVec(view.dir, [0, 0, 1]);
  // F5 must not reload the page.
  expect(await page.evaluate(() => (window as unknown as { marker?: number }).marker)).toBe(42);
});

test('F2 starts pan mode for the left mouse button, Esc ends it', async ({ page }) => {
  const c = await viewportCenter(page);
  await page.keyboard.press('F2');
  await expect(page.getByTestId('status-hint')).toContainText('verschieben');
  await expect(page.locator('.navbar [data-command="view-navigation.pan"]')).toHaveAttribute('aria-pressed', 'true');

  const before = await getView(page);
  await page.mouse.move(c.x, c.y);
  await page.mouse.down();
  await page.mouse.move(c.x - 100, c.y, { steps: 4 });
  await page.mouse.up();
  const after = await getView(page);
  expect(Math.hypot(...after.target.map((v, i) => v - before.target[i]!))).toBeGreaterThan(5);

  await page.keyboard.press('Escape');
  await expect(page.getByTestId('status-hint')).toHaveText('Bereit');
});

test('application options switch the language to English', async ({ page }) => {
  await page.getByRole('tab', { name: 'Extras' }).click();
  await page.locator('[data-command="app-options.open"]').click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.locator('select[name="ui.language"]').selectOption('en');
  await page.getByTestId('options-ok').click();
  await expect(page.getByRole('tab', { name: 'Tools' })).toBeVisible();
  await expect(page.locator('.browser-header')).toHaveText('Model');
  await expect(page.getByTestId('status-hint')).toHaveText('Ready');
});

test('length unit setting is applied and survives a reload', async ({ page }) => {
  await page.getByRole('tab', { name: 'Extras' }).click();
  await page.locator('[data-command="app-options.open"]').click();
  await page.locator('[data-settings-group="units"]').click();
  await page.locator('select[name="units.length"]').selectOption('in');
  await page.getByTestId('options-ok').click();
  await expect(page.getByTestId('status-unit')).toHaveText('in');
  await page.reload();
  await expect(page.getByTestId('status-unit')).toHaveText('in');
});

test('length settings are entered in the chosen unit and stored in mm', async ({ page }) => {
  await page.getByRole('tab', { name: 'Extras' }).click();
  await page.locator('[data-command="app-options.open"]').click();
  await page.locator('[data-settings-group="print"]').click();
  const minWall = page.locator('input[name="print.minWall"]');
  await expect(minWall).toHaveValue('0,80 mm');
  await minWall.fill('1,2');
  await minWall.press('Enter');
  await page.getByTestId('options-ok').click();
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('createit.settings.v1')!)['print.minWall']);
  expect(stored).toBeCloseTo(1.2);
});

test('origin items can be shown from the model browser', async ({ page }) => {
  await page.getByText('Ursprung').click();
  const row = page.locator('[data-origin="xy"]');
  await expect(row).toHaveClass(/hidden-item/);
  await row.click({ button: 'right' });
  await page.getByRole('menuitemcheckbox', { name: 'Sichtbarkeit' }).click();
  await expect(row).not.toHaveClass(/hidden-item/);
});
