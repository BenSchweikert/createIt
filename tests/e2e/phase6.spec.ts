import { expect, test, type Page } from '@playwright/test';

test.use({ locale: 'de-DE' });

type V3 = [number, number, number];
type Sketch = {
  points: { id: string; x: number; y: number; fixed?: boolean }[];
  entities: { id: string; kind: string; construction?: boolean; radius?: number; p1?: string; p2?: string }[];
  constraints: { kind: string }[];
  dimensions: { kind: string; value: number }[];
};

test.beforeEach(async ({ page }) => {
  page.on('dialog', (d) => void d.accept());
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect.poll(() => page.evaluate(() => window.__createit?.kernelStatus()), { timeout: 45_000 }).toBe('ready');
});

const volume = async (page: Page) => (await page.evaluate(() => window.__createit!.getBodies()))[0]?.volume ?? 0;
const settled = (page: Page) => expect.poll(() => page.evaluate(() => window.__createit!.isAnimating())).toBe(false);

async function click(page: Page, p: V3, modifiers: ('Control' | 'Shift')[] = []) {
  const box = (await page.getByTestId('viewport').boundingBox())!;
  const s = await page.evaluate((q) => window.__createit!.project(q), p);
  await page.mouse.move(box.x + s.x - 3, box.y + s.y - 3);
  await page.mouse.move(box.x + s.x, box.y + s.y);
  for (const m of modifiers) await page.keyboard.down(m);
  await page.mouse.click(box.x + s.x, box.y + s.y);
  for (const m of modifiers) await page.keyboard.up(m);
}

/** New sketch on the XY origin plane, zoomed so 1 mm ≈ several pixels. */
async function sketchOnXY(page: Page) {
  await page.getByRole('tab', { name: '3D-Modell' }).click();
  await page.getByText('Ursprung', { exact: true }).click();
  await page.locator('[data-origin="xy"]').click();
  await page.keyboard.press('s');
  await expect(page.getByRole('tab', { name: 'Skizze', exact: true })).toBeVisible();
  await settled(page);
}

const tool = (page: Page, id: string) => page.locator(`[data-command="sketch-core.${id}"]`).click();

async function rectangle(page: Page, a: [number, number], b: [number, number]) {
  await tool(page, 'rectangle');
  await click(page, [a[0], a[1], 0]);
  await click(page, [b[0], b[1], 0]);
}

async function finish(page: Page): Promise<Sketch> {
  await page.keyboard.press('Escape');
  await tool(page, 'finish');
  await expect(page.getByRole('tab', { name: 'Skizze', exact: true })).toHaveCount(0);
  const features = await page.evaluate(() => window.__createit!.getFeatures());
  return features.filter((f) => f.type === 'sketch-core.sketch').at(-1)!.params as unknown as Sketch;
}

async function extrude(page: Page, distance = '10') {
  await page.keyboard.press('e');
  const dialog = page.locator('[data-panel="feature-extrude.dialog"]');
  await dialog.locator('input[name="distance"]').fill(distance);
  await dialog.getByTestId('dialog-ok').click();
}

test('polygon: hexagon from centre and corner, extruded', async ({ page }) => {
  await sketchOnXY(page);
  await tool(page, 'polygon');
  await expect(page.getByTestId('tool-options')).toBeVisible();
  await expect(page.getByTestId('tool-options').locator('input[name="sides"]')).toHaveValue('6');
  await click(page, [0, 0, 0]);
  await click(page, [10, 0, 0]);
  await finish(page);
  await extrude(page);
  await expect.poll(() => volume(page)).toBeCloseTo(((3 * Math.sqrt(3)) / 2) * 100 * 10, 0);
});

test('slot centre to centre, extruded', async ({ page }) => {
  await sketchOnXY(page);
  await tool(page, 'slot');
  await click(page, [0, 0, 0]);
  await click(page, [20, 0, 0]);
  await click(page, [10, 5, 0]);
  const sketch = await finish(page);
  expect(sketch.constraints.filter((c) => c.kind === 'tangent')).toHaveLength(4);
  await extrude(page);
  await expect.poll(() => volume(page)).toBeCloseTo((20 * 10 + Math.PI * 25) * 10, 0);
});

test('2D fillet and chamfer on rectangle corners', async ({ page }) => {
  await sketchOnXY(page);
  await rectangle(page, [0, 0], [20, 10]);
  await tool(page, 'sketchFillet');
  const options = page.getByTestId('tool-options');
  await options.locator('input[name="radius"]').fill('3');
  await options.locator('input[name="radius"]').press('Enter');
  await click(page, [20, 0, 0]);
  await tool(page, 'sketchChamfer');
  await options.locator('input[name="distance"]').fill('2');
  await options.locator('input[name="distance"]').press('Enter');
  await click(page, [0, 10, 0]);
  const sketch = await finish(page);
  expect(sketch.dimensions).toEqual([expect.objectContaining({ kind: 'radius', value: 3 })]);
  await extrude(page);
  await expect.poll(() => volume(page)).toBeCloseTo((200 - (9 - (9 * Math.PI) / 4) - 2) * 10, 0);
});

test('trim (X) cuts a line back to the rectangle', async ({ page }) => {
  await sketchOnXY(page);
  await rectangle(page, [0, 0], [20, 10]);
  await page.keyboard.press('Escape');
  await page.keyboard.press('l');
  await click(page, [10, -6, 0]);
  await click(page, [10, 16, 0]);
  await page.keyboard.press('Escape');
  await page.keyboard.press('x');
  await expect(page.locator('[data-command="sketch-core.trim"]')).toHaveAttribute('aria-pressed', 'true');
  await click(page, [10, 13, 0]);
  await click(page, [10, -3, 0]);
  const sketch = await finish(page);
  const at = (id: string) => sketch.points.find((p) => p.id === id)!;
  const lines = sketch.entities.filter((e) => e.kind === 'line');
  const isVertical = (e: (typeof lines)[number]) => Math.abs(at(e.p1!).x - at(e.p2!).x) < 1e-6;
  const horizontalYs = [...new Set(lines.filter((e) => !isVertical(e)).map((e) => at(e.p1!).y))].sort((a, b) => a - b);
  // The middle vertical line (not a rectangle side) now ends exactly on the top and bottom edges.
  const xs = lines.filter(isVertical).map((e) => at(e.p1!).x).sort((a, b) => a - b);
  const middle = lines.find((e) => isVertical(e) && at(e.p1!).x === xs[1])!;
  const ys = [at(middle.p1!).y, at(middle.p2!).y].sort((a, b) => a - b);
  expect(horizontalYs).toHaveLength(2);
  expect(ys[0]).toBeCloseTo(horizontalYs[0]!, 6);
  expect(ys[1]).toBeCloseTo(horizontalYs[1]!, 6);
  expect(lines).toHaveLength(5);
});

test('offset a selected rectangle outwards', async ({ page }) => {
  await sketchOnXY(page);
  await rectangle(page, [0, 0], [20, 10]);
  await page.keyboard.press('Escape');
  await tool(page, 'offset');
  // Nothing selected yet: pick the four lines, then continue.
  await expect(page.getByTestId('tool-continue')).toBeDisabled();
  for (const p of [[10, 0], [20, 5], [10, 10], [0, 5]] as const) await click(page, [p[0], p[1], 0]);
  await page.getByTestId('tool-continue').click();
  await click(page, [10, -2, 0]);
  const sketch = await finish(page);
  expect(sketch.entities).toHaveLength(8);
  expect(sketch.constraints.filter((c) => c.kind === 'parallel')).toHaveLength(4);
});

test('mirror a circle across a line, and a rectangular pattern', async ({ page }) => {
  await sketchOnXY(page);
  await page.keyboard.press('l');
  await click(page, [0, -10, 0]);
  await click(page, [0, 10, 0]);
  await page.keyboard.press('Escape');
  await page.keyboard.press('c');
  await click(page, [6, 0, 0]);
  await click(page, [8, 0, 0]);
  await page.keyboard.press('Escape');
  await click(page, [8, 0, 0]); // select the circle
  await tool(page, 'mirror');
  await click(page, [0, 5, 0]); // mirror line
  await expect(page.locator('[data-command="sketch-core.mirror"]')).toHaveAttribute('aria-pressed', 'false');
  await click(page, [-8, 0, 0]); // select the mirrored circle
  await tool(page, 'patternRect');
  const options = page.getByTestId('tool-options');
  await options.locator('input[name="count1"]').fill('1');
  await options.locator('input[name="count2"]').fill('3');
  await options.locator('input[name="spacing2"]').fill('6');
  await options.locator('input[name="spacing2"]').press('Enter');
  await page.getByTestId('tool-ok').click();
  const sketch = await finish(page);
  expect(sketch.entities.filter((e) => e.kind === 'circle')).toHaveLength(4);
  expect(sketch.constraints.some((c) => c.kind === 'symmetric')).toBe(true);
});

test('project a model edge onto a sketch on the top face (P)', async ({ page }) => {
  await page.getByRole('tab', { name: '3D-Modell' }).click();
  await page.locator('[data-command="feature-primitives.box"]').click();
  await page.locator('[data-panel="feature-primitives.boxDialog"]').getByTestId('dialog-ok').click();
  await expect.poll(() => volume(page)).toBeGreaterThan(0);
  await settled(page);
  await click(page, [3, 3, 20]);
  await page.keyboard.press('s');
  await expect(page.getByRole('tab', { name: 'Skizze', exact: true })).toBeVisible();
  await settled(page);
  await page.keyboard.press('p');
  await click(page, [0, 10, 20]); // top back edge, seen from above
  await click(page, [10, 0, 20]); // top right edge
  const sketch = await finish(page);
  expect(sketch.entities.filter((e) => e.kind === 'line')).toHaveLength(2);
  expect(sketch.points.filter((p) => p.fixed && p.id !== 'o')).toHaveLength(3); // the shared corner once
});

test('tangent and concentric constraints', async ({ page }) => {
  await sketchOnXY(page);
  await page.keyboard.press('c');
  await click(page, [0, 0, 0]);
  await click(page, [5, 0, 0]);
  await click(page, [1, 1, 0]);
  await click(page, [3, 1, 0]);
  await page.keyboard.press('Escape');
  await tool(page, 'concentric');
  await click(page, [5, 0, 0]);
  await click(page, [1, 3, 0]);
  await page.keyboard.press('Escape');
  await page.keyboard.press('l');
  await click(page, [-10, 8, 0]);
  await click(page, [10, 7, 0]);
  await page.keyboard.press('Escape');
  await tool(page, 'tangent');
  await click(page, [0, 7.5, 0]);
  await click(page, [0, -5, 0]);
  const sketch = await finish(page);
  expect(sketch.constraints.map((c) => c.kind)).toEqual(expect.arrayContaining(['concentric', 'tangent']));
  const circles = sketch.entities.filter((e) => e.kind === 'circle');
  const centre = (e: (typeof circles)[number]) => sketch.points.find((p) => p.id === (e as unknown as { center: string }).center)!;
  expect(centre(circles[0]!).x).toBeCloseTo(centre(circles[1]!).x, 6);
});
