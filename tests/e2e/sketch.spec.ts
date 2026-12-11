import { expect, test, type Page } from '@playwright/test';

test.use({ locale: 'de-DE' });

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect.poll(() => page.evaluate(() => window.__createit?.kernelStatus()), { timeout: 45_000 }).toBe('ready');
});

const settled = (page: Page) => expect.poll(() => page.evaluate(() => window.__createit!.isAnimating())).toBe(false);

/** Screen position of a point on the XY plane (sketch coordinates = world X, Y). */
async function at(page: Page, x: number, y: number) {
  const box = (await page.getByTestId('viewport').boundingBox())!;
  const p = await page.evaluate(([px, py]) => window.__createit!.project([px!, py!, 0]), [x, y]);
  return { x: box.x + p.x, y: box.y + p.y };
}

async function click(page: Page, x: number, y: number) {
  const p = await at(page, x, y);
  await page.mouse.move(p.x - 3, p.y - 3);
  await page.mouse.move(p.x, p.y);
  await page.mouse.click(p.x, p.y);
}

async function startSketchOnXY(page: Page) {
  await page.getByText('Ursprung').click();
  await page.locator('[data-origin="xy"]').click();
  await page.keyboard.press('s');
  await expect(page.getByRole('tab', { name: 'Skizze', exact: true })).toHaveAttribute('aria-selected', 'true');
  await settled(page);
}

async function dimension(page: Page, pick: [number, number], place: [number, number], value: string) {
  await click(page, ...pick);
  await click(page, ...place);
  const input = page.getByTestId('dimension-input');
  await expect(input).toBeFocused();
  await input.fill(value);
  await input.press('Enter');
  await expect(input).toBeHidden();
}

test('S on a selected origin plane opens a sketch looking straight at it', async ({ page }) => {
  await startSketchOnXY(page);
  const view = await page.evaluate(() => window.__createit!.getView());
  expect(view.dir.map((v) => Math.round(v * 1000) / 1000)).toEqual([0, 0, 1]);
  await expect(page.locator('[data-command="sketch-core.line"]')).toBeEnabled();
  // An empty sketch has nothing left to dimension.
  await expect(page.getByTestId('status-info')).toHaveText('Vollständig bestimmt');
});

test('create 2D sketch without a selection asks for a plane, Esc cancels', async ({ page }) => {
  await page.locator('[data-command="sketch-core.create"]').click();
  await expect(page.getByTestId('status-hint')).toContainText('ebene Fläche für die Skizze wählen');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('status-hint')).toHaveText('Bereit');
});

test('picking the plane in the graphics window starts the sketch', async ({ page }) => {
  await page.locator('[data-command="sketch-core.create"]').click();
  // The XY plane is centred on the origin; a point near +X/+Y lies on it only.
  const box = (await page.getByTestId('viewport').boundingBox())!;
  const p = await page.evaluate(() => window.__createit!.project([15, 15, 0]));
  await page.mouse.move(box.x + p.x, box.y + p.y);
  await page.mouse.click(box.x + p.x, box.y + p.y);
  await expect(page.getByRole('tab', { name: 'Skizze', exact: true })).toBeVisible();
});

test('sketch a dimensioned rectangle and extrude it (Inventor workflow)', async ({ page }) => {
  await startSketchOnXY(page);

  await page.locator('[data-command="sketch-core.rectangle"]').click();
  await click(page, 0, 0); // snaps to the projected origin
  await click(page, 37, 18);
  await expect(page.getByTestId('status-info')).toHaveText('2 Maße erforderlich');

  await page.keyboard.press('d');
  await dimension(page, [18, 0], [18, -6], '40');
  await expect(page.getByTestId('status-info')).toHaveText('1 Maß erforderlich');
  await dimension(page, [40, 9], [47, 9], '20');
  await expect(page.getByTestId('status-info')).toHaveText('Vollständig bestimmt');
  await expect(page.locator('.sketch.active')).toHaveClass(/defined/);

  await page.locator('[data-command="sketch-core.finish"]').click();
  await expect(page.getByRole('tab', { name: 'Skizze', exact: true })).toHaveCount(0);
  const sketch = (await page.evaluate(() => window.__createit!.getFeatures()))[0]!;
  expect(sketch.name).toBe('Skizze1');
  const points = (sketch.params.points as { id: string; x: number; y: number }[]).map((p) => [Math.round(p.x * 1e4) / 1e4, Math.round(p.y * 1e4) / 1e4]);
  expect(points).toEqual(expect.arrayContaining([[0, 0], [40, 0], [40, 20], [0, 20]]));

  await page.keyboard.press('e');
  const dialog = page.locator('[data-panel="feature-extrude.dialog"]');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByTestId('profile-count')).toHaveText('1 Profil gewählt');
  await dialog.locator('input[name="distance"]').fill('10');
  await expect.poll(async () => (await page.evaluate(() => window.__createit!.getBodies()))[0]?.volume).toBeCloseTo(8000, 3);
  await dialog.getByTestId('dialog-ok').click();
  await expect(dialog).toBeHidden();

  // The sketch is consumed by the extrusion and nested below it in the browser.
  await expect(page.locator('[data-feature="Extrusion1"]')).toBeVisible();
  await expect(page.locator('[data-feature="Skizze1"]')).toHaveCount(0);
  await expect.poll(async () => (await page.evaluate(() => window.__createit!.getBodies()))[0]?.volume).toBeCloseTo(8000, 3);
});

test('a line chain closes into a profile; a circle inside becomes a hole', async ({ page }) => {
  await startSketchOnXY(page);
  await page.keyboard.press('l');
  for (const [x, y] of [[0, 0], [30, 0], [30, 20], [0, 20], [0, 0]] as const) await click(page, x, y);
  // Nearly horizontal/vertical segments got H/V constraints, the loop is closed.
  await expect(page.locator('.glyph')).toHaveCount(4);
  await page.keyboard.press('c');
  await click(page, 10, 10);
  await click(page, 14, 10);
  await page.keyboard.press('Escape');
  await page.locator('[data-command="sketch-core.finish"]').click();

  await page.keyboard.press('e');
  const dialog = page.locator('[data-panel="feature-extrude.dialog"]');
  await expect(dialog.getByTestId('profile-count')).toHaveText('0 Profile gewählt');
  await click(page, 25, 15); // inside the frame, outside the circle
  await expect(dialog.getByTestId('profile-count')).toHaveText('1 Profil gewählt');
  await dialog.getByTestId('dialog-ok').click();
  await expect.poll(async () => (await page.evaluate(() => window.__createit!.getBodies()))[0]?.volume).toBeCloseTo((600 - Math.PI * 16) * 10, 1);
});

test('cancelling the extrusion dialog leaves no feature behind', async ({ page }) => {
  await startSketchOnXY(page);
  await page.locator('[data-command="sketch-core.rectangle"]').click();
  await click(page, 0, 0);
  await click(page, 20, 20);
  await page.keyboard.press('e'); // finishes the sketch and starts the extrusion
  const dialog = page.locator('[data-panel="feature-extrude.dialog"]');
  await expect(dialog).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.__createit!.getFeatures().length)).toBe(2);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect.poll(() => page.evaluate(() => window.__createit!.getFeatures().map((f) => f.type))).toEqual(['sketch-core.sketch']);
});

test('over-constraining dimension becomes a driven dimension', async ({ page }) => {
  await startSketchOnXY(page);
  await page.locator('[data-command="sketch-core.rectangle"]').click();
  await click(page, 0, 0);
  await click(page, 30, 20);
  await page.keyboard.press('d');
  await dimension(page, [15, 0], [15, -6], '30');
  // Top edge: same length as the bottom one, already determined.
  await click(page, 15, 20);
  await click(page, 15, 26);
  await expect(page.getByTestId('notification')).toContainText('Referenzbemaßung');
  await expect(page.locator('.dimension text', { hasText: '(30)' })).toBeVisible();
});

test('edit sketch from the browser and change a dimension', async ({ page }) => {
  await startSketchOnXY(page);
  await page.locator('[data-command="sketch-core.rectangle"]').click();
  await click(page, 0, 0);
  await click(page, 30, 20);
  await page.keyboard.press('d');
  await dimension(page, [15, 0], [15, -6], '30');
  await page.locator('[data-command="sketch-core.finish"]').click();

  await page.locator('[data-feature="Skizze1"]').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Skizze bearbeiten' }).click();
  await expect(page.getByRole('tab', { name: 'Skizze', exact: true })).toBeVisible();
  await settled(page);
  const label = page.locator('.dimension text', { hasText: '30' });
  const box = (await label.boundingBox())!;
  await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2);
  const input = page.getByTestId('dimension-input');
  await input.fill('50');
  await input.press('Enter');
  await page.locator('[data-command="sketch-core.finish"]').click();
  const points = await page.evaluate(() => window.__createit!.getFeatures()[0]!.params.points as { x: number }[]);
  expect(Math.max(...points.map((p) => p.x))).toBeCloseTo(50, 4);
});

test('an extrusion can be edited from the browser', async ({ page }) => {
  await startSketchOnXY(page);
  await page.locator('[data-command="sketch-core.rectangle"]').click();
  await click(page, 0, 0);
  await click(page, 20, 10);
  await page.keyboard.press('e');
  const dialog = page.locator('[data-panel="feature-extrude.dialog"]');
  await dialog.locator('input[name="distance"]').fill('5');
  await dialog.getByTestId('dialog-ok').click();
  const volume = async () => (await page.evaluate(() => window.__createit!.getBodies()))[0]?.volume ?? 0;
  const first = await (async () => {
    await expect.poll(volume).toBeGreaterThan(0);
    return volume();
  })();

  await page.locator('[data-feature="Extrusion1"]').dblclick();
  await expect(dialog.locator('input[name="distance"]')).toHaveValue('5 mm');
  await dialog.locator('input[name="distance"]').fill('15');
  await dialog.locator('[data-direction="symmetric"]').click();
  await dialog.getByTestId('dialog-ok').click();
  await expect.poll(volume).toBeCloseTo(first * 3, 1);
});

test('dragging an under-constrained point reshapes the sketch; Delete removes a line', async ({ page }) => {
  await startSketchOnXY(page);
  await page.keyboard.press('l');
  await click(page, 0, 0);
  await click(page, 20, 7);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape'); // back to the select tool

  const from = await at(page, 20, 7);
  const to = await at(page, 30, 15);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 6 });
  await page.mouse.up();
  await page.locator('[data-command="sketch-core.finish"]').click();
  let points = await page.evaluate(() => window.__createit!.getFeatures()[0]!.params.points as { id: string; x: number; y: number }[]);
  const end = points.find((p) => p.id !== 'o')!;
  expect(end.x).toBeCloseTo(30, 0);
  expect(end.y).toBeCloseTo(15, 0);

  await page.locator('[data-feature="Skizze1"]').dblclick();
  await settled(page);
  await click(page, 15, 7.5);
  await page.keyboard.press('Delete');
  await page.locator('[data-command="sketch-core.finish"]').click();
  points = await page.evaluate(() => window.__createit!.getFeatures()[0]!.params.points as { id: string; x: number; y: number }[]);
  expect(await page.evaluate(() => (window.__createit!.getFeatures()[0]!.params.entities as unknown[]).length)).toBe(0);
  expect(points.map((p) => p.id)).toEqual(['o']);
});

test('three-point arc, equal constraint and constraint display toggle', async ({ page }) => {
  await startSketchOnXY(page);
  await page.locator('[data-command="sketch-core.arc"]').click();
  await click(page, 0, 0);
  await click(page, 20, 0);
  await click(page, 10, 8);
  await page.locator('[data-command="sketch-core.circle"]').click();
  await click(page, 40, 0);
  await click(page, 44, 0);
  await page.keyboard.press('Escape');
  await page.locator('[data-command="sketch-core.equal"]').click();
  await click(page, 10, 8); // apex of the arc
  await click(page, 44, 0); // on the circle
  await expect(page.locator('.glyph')).toHaveCount(2);
  await page.keyboard.press('F9');
  await expect(page.locator('.glyph')).toHaveCount(0);
  await page.keyboard.press('F8');
  await expect(page.locator('.glyph')).toHaveCount(2);
  await page.locator('[data-command="sketch-core.finish"]').click();
  const entities = await page.evaluate(() => window.__createit!.getFeatures()[0]!.params.entities as { kind: string; radius?: number }[]);
  const [arc, circle] = [entities.find((e) => e.kind === 'arc')!, entities.find((e) => e.kind === 'circle')!];
  expect(arc.radius).toBeCloseTo(circle.radius!, 6);
});
