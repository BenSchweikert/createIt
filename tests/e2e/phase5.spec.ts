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
const cyl = (r: number, h: number) => Math.PI * r * r * h;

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
async function command(page: Page, id: string, tab = '3D-Modell') {
  await page.getByRole('tab', { name: tab, exact: true }).click();
  await page.locator(`[data-command="${id}"]`).click();
}
async function box(page: Page, values: Record<string, string> = {}) {
  await command(page, 'feature-primitives.box');
  const dialog = page.locator('[data-panel="feature-primitives.boxDialog"]');
  for (const [k, v] of Object.entries(values)) await dialog.locator(`input[name="${k}"]`).fill(v);
  await dialog.getByTestId('dialog-ok').click();
  await expect.poll(() => volume(page)).toBeGreaterThan(0);
  await settled(page);
}

test('fillet and chamfer edges picked in the graphics window', async ({ page }) => {
  await box(page); // 20 mm cube, x/y −10..10, z 0..20
  await command(page, 'feature-fillet.fillet');
  const fillet = page.locator('[data-panel="feature-fillet.filletDialog"]');
  await click(page, [0, -10, 20]); // top front edge
  await expect(fillet.getByTestId('edge-count')).toHaveText('1 Kante gewählt');
  await fillet.locator('input[name="radius"]').fill('3');
  await fillet.getByTestId('dialog-ok').click();
  await expect.poll(() => volume(page)).toBeCloseTo(8000 - 20 * (9 - (Math.PI * 9) / 4), 1);

  await command(page, 'feature-fillet.chamfer');
  const chamfer = page.locator('[data-panel="feature-fillet.chamferDialog"]');
  await click(page, [10, 0, 0]); // bottom right edge
  await chamfer.locator('input[name="distance"]').fill('2');
  await chamfer.getByTestId('dialog-ok').click();
  await expect.poll(() => volume(page)).toBeCloseTo(8000 - 20 * (9 - (Math.PI * 9) / 4) - 40, 1);
  await expect(page.locator('[data-feature="Rundung1"]')).toBeVisible();
  await expect(page.locator('[data-feature="Fase1"]')).toBeVisible();
});

test('shell with an open top face', async ({ page }) => {
  await box(page);
  await command(page, 'feature-shell.shell');
  const dialog = page.locator('[data-panel="feature-shell.dialog"]');
  await click(page, [2, 2, 20]);
  await expect(dialog.getByTestId('face-count')).toHaveText('1 Fläche offen');
  await dialog.getByTestId('dialog-ok').click();
  await expect.poll(() => volume(page)).toBeCloseTo(8000 - 16 * 16 * 18, 1);
});

test('holes through all at sketch points on the top face (H)', async ({ page }) => {
  await box(page);
  await click(page, [3, 3, 20]);
  await page.keyboard.press('s');
  await expect(page.getByRole('tab', { name: 'Skizze', exact: true })).toBeVisible();
  await settled(page);
  await page.locator('[data-command="sketch-core.point"]').click();
  await click(page, [-5, 0, 20]);
  await click(page, [5, 0, 20]);
  await page.keyboard.press('h');
  const dialog = page.locator('[data-panel="feature-hole.dialog"]');
  await expect(dialog.getByTestId('hole-count')).toHaveText('2 Punkte');
  await dialog.locator('input[name="diameter"]').fill('4');
  await expect.poll(() => volume(page)).toBeCloseTo(8000 - 2 * cyl(2, 20), 1);
  await dialog.locator('select[name="kind"]').selectOption('counterbore');
  await dialog.locator('input[name="counterboreDiameter"]').fill('8');
  await dialog.locator('input[name="counterboreDepth"]').fill('3');
  await expect.poll(() => volume(page)).toBeCloseTo(8000 - 2 * (cyl(4, 3) + cyl(2, 17)), 1);
  await dialog.getByTestId('dialog-ok').click();
  await expect(page.locator('[data-feature="Bohrung1"]')).toBeVisible();
});

test('rectangular pattern of a feature selected in the browser', async ({ page }) => {
  await box(page, { length: '100', width: '100', height: '5' });
  await command(page, 'feature-primitives.cylinder');
  const cylDialog = page.locator('[data-panel="feature-primitives.cylinderDialog"]');
  for (const [k, v] of Object.entries({ diameter: '4', height: '5', x: '-40', y: '-40', z: '5' })) await cylDialog.locator(`input[name="${k}"]`).fill(v);
  await cylDialog.getByTestId('dialog-ok').click();
  await command(page, 'feature-pattern.rectangular');
  const dialog = page.locator('[data-panel="feature-pattern.rectangularDialog"]');
  await page.locator('[data-feature="Zylinder1"]').click();
  await expect(dialog.getByTestId('feature-count')).toHaveText('1 Feature gewählt');
  await dialog.locator('input[name="count1"]').fill('4');
  await dialog.locator('input[name="spacing1"]').fill('25');
  await expect.poll(() => volume(page)).toBeCloseTo(100 * 100 * 5 + 4 * cyl(2, 5), 1);
  await dialog.getByTestId('dialog-ok').click();
  await page.keyboard.press('Control+z');
  await expect.poll(() => volume(page)).toBeCloseTo(100 * 100 * 5 + cyl(2, 5), 1);
});

test('mirror a feature across a planar face', async ({ page }) => {
  await box(page);
  await command(page, 'feature-primitives.cylinder');
  const cylDialog = page.locator('[data-panel="feature-primitives.cylinderDialog"]');
  for (const [k, v] of Object.entries({ diameter: '4', height: '5', x: '5', y: '0', z: '20' })) await cylDialog.locator(`input[name="${k}"]`).fill(v);
  await cylDialog.getByTestId('dialog-ok').click();
  await command(page, 'feature-mirror.mirror');
  const dialog = page.locator('[data-panel="feature-mirror.dialog"]');
  await page.locator('[data-feature="Zylinder1"]').click();
  await click(page, [10, 3, 5]); // right face (x = 10)
  await expect(dialog.getByTestId('mirror-plane')).toHaveText('Ebene gewählt');
  await expect.poll(() => volume(page)).toBeCloseTo(8000 + 2 * cyl(2, 5), 1);
  await dialog.getByTestId('dialog-ok').click();
  await expect(page.locator('[data-feature="Spiegeln1"]')).toBeVisible();
});

test('work plane offset from a face, then a sketch on it', async ({ page }) => {
  await box(page);
  await command(page, 'feature-workplane.plane');
  const dialog = page.locator('[data-panel="feature-workplane.dialog"]');
  await click(page, [3, 3, 20]);
  await expect(dialog.getByTestId('base-plane')).toHaveText('Ebene gewählt');
  await dialog.locator('input[name="offset"]').fill('15');
  await dialog.getByTestId('dialog-ok').click();
  await expect(page.locator('[data-feature="Arbeitsebene1"]')).toBeVisible();
  await settled(page);
  await click(page, [22, 22, 35]); // corner of the 50 mm work plane, beside the cube
  await page.keyboard.press('s');
  await expect(page.getByRole('tab', { name: 'Skizze', exact: true })).toBeVisible();
  await settled(page);
  await page.keyboard.press('c');
  await click(page, [0, 0, 35]);
  await click(page, [4, 0, 35]);
  await page.keyboard.press('e');
  await page.locator('[data-panel="feature-extrude.dialog"]').getByTestId('dialog-ok').click();
  // A separate cylinder Ø8 × 10 floating 15 mm above the cube, joined into the body.
  await expect.poll(() => volume(page)).toBeCloseTo(8000 + cyl(4, 10), 1);
});

test('user parameters drive feature values and sketch dimensions', async ({ page }) => {
  await command(page, 'manage-parameters.open', 'Verwalten');
  const params = page.locator('[data-panel="manage-parameters.dialog"]');
  await params.getByTestId('add-parameter').click();
  await params.locator('input[name="name-0"]').fill('breite');
  await params.locator('input[name="expression-0"]').fill('30');
  await params.getByTestId('add-parameter').click();
  await params.locator('input[name="name-1"]').fill('hoehe');
  await params.locator('input[name="expression-1"]').fill('breite / 3');
  await expect(params.locator('[data-parameter="hoehe"] .param-value')).toHaveText('10 mm');
  await params.getByTestId('dialog-ok').click();

  await command(page, 'feature-primitives.box');
  const boxDialog = page.locator('[data-panel="feature-primitives.boxDialog"]');
  await boxDialog.locator('input[name="length"]').fill('breite');
  await boxDialog.locator('input[name="height"]').fill('hoehe');
  await boxDialog.getByTestId('dialog-ok').click();
  await expect.poll(() => volume(page)).toBeCloseTo(30 * 20 * 10, 1);

  await command(page, 'manage-parameters.open', 'Verwalten');
  await params.locator('input[name="expression-0"]').fill('60');
  await params.getByTestId('dialog-ok').click();
  await expect.poll(() => volume(page)).toBeCloseTo(60 * 20 * 20, 1);
  await page.keyboard.press('Control+z');
  await expect.poll(() => volume(page)).toBeCloseTo(30 * 20 * 10, 1);
});

test('a sketch dimension follows a parameter', async ({ page }) => {
  await command(page, 'manage-parameters.open', 'Verwalten');
  const params = page.locator('[data-panel="manage-parameters.dialog"]');
  await params.getByTestId('add-parameter').click();
  await params.locator('input[name="name-0"]').fill('laenge');
  await params.locator('input[name="expression-0"]').fill('25');
  await params.getByTestId('dialog-ok').click();

  await page.getByRole('tab', { name: '3D-Modell' }).click();
  await page.getByText('Ursprung', { exact: true }).click();
  await page.locator('[data-origin="xy"]').click();
  await page.keyboard.press('s');
  await expect(page.getByRole('tab', { name: 'Skizze', exact: true })).toBeVisible();
  await settled(page);
  await page.locator('[data-command="sketch-core.rectangle"]').click();
  await click(page, [0, 0, 0]);
  await click(page, [20, 10, 0]);
  await page.keyboard.press('d');
  await click(page, [10, 0, 0]);
  await click(page, [10, -5, 0]);
  await page.getByTestId('dimension-input').fill('laenge');
  await page.getByTestId('dimension-input').press('Enter');
  await expect(page.locator('.dimension text', { hasText: 'fx: 25' })).toBeVisible();
  await page.keyboard.press('e');
  const extrude = page.locator('[data-panel="feature-extrude.dialog"]');
  await extrude.locator('input[name="distance"]').fill('laenge / 5');
  await extrude.getByTestId('dialog-ok').click();
  await expect.poll(() => volume(page)).toBeCloseTo(25 * 10 * 5, 1);

  await command(page, 'manage-parameters.open', 'Verwalten');
  await params.locator('input[name="expression-0"]').fill('40');
  await params.getByTestId('dialog-ok').click();
  await expect.poll(() => volume(page)).toBeCloseTo(40 * 10 * 8, 1);
});

test('a sketch dimension with the print clearance follows the setting, also after a reload', async ({ page }) => {
  await page.getByText('Ursprung', { exact: true }).click();
  await page.locator('[data-origin="xy"]').click();
  await page.keyboard.press('s');
  await expect(page.getByRole('tab', { name: 'Skizze', exact: true })).toBeVisible();
  await settled(page);
  await page.locator('[data-command="sketch-core.rectangle"]').click();
  await click(page, [0, 0, 0]);
  await click(page, [20, 10, 0]);
  await page.keyboard.press('d');
  await click(page, [10, 0, 0]);
  await click(page, [10, -5, 0]);
  await page.getByTestId('dimension-input').fill('20 + 100 * clearance');
  await page.getByTestId('dimension-input').press('Enter');
  await expect(page.locator('.dimension text', { hasText: 'fx: 40' })).toBeVisible();
  await page.keyboard.press('e');
  const extrude = page.locator('[data-panel="feature-extrude.dialog"]');
  await extrude.locator('input[name="distance"]').fill('5');
  await extrude.getByTestId('dialog-ok').click();
  await expect.poll(() => volume(page)).toBeCloseTo(40 * 10 * 5, 1);

  await command(page, 'app-options.open', 'Extras');
  await page.locator('[data-settings-group="print"]').click();
  await page.locator('input[name="print.clearance"]').fill('0,3');
  await page.locator('input[name="print.clearance"]').press('Enter');
  await page.getByTestId('options-ok').click();
  await expect.poll(() => volume(page)).toBeCloseTo(50 * 10 * 5, 1);

  // Another machine's clearance: the restored part follows it.
  await page.evaluate(() => {
    const settings = JSON.parse(localStorage.getItem('createit.settings.v1')!);
    localStorage.setItem('createit.settings.v1', JSON.stringify({ ...settings, 'print.clearance': 0.25 }));
  });
  await page.reload();
  await expect.poll(() => volume(page), { timeout: 45_000 }).toBeCloseTo(45 * 10 * 5, 1);
});

test('hole with fit: the diameter grows by twice the print clearance', async ({ page }) => {
  await box(page); // 20 mm cube, z 0…20
  await settled(page);
  const s = await at(page, [3, 3, 20]);
  await page.mouse.click(s.x, s.y, { button: 'right' });
  await page.getByRole('menu').getByRole('menuitem', { name: 'Neue Skizze' }).click();
  await expect(page.getByRole('tab', { name: 'Skizze', exact: true })).toBeVisible();
  await settled(page);
  await page.locator('[data-command="sketch-core.point"]').click();
  await click(page, [4, 3, 20]);
  await page.keyboard.press('Escape');
  await page.keyboard.press('h');
  const dialog = page.locator('[data-panel="feature-hole.dialog"]');
  await expect(dialog.getByTestId('hole-count')).toHaveText('1 Punkt');
  await dialog.locator('input[name="diameter"]').fill('5');
  await expect.poll(() => volume(page)).toBeCloseTo(8000 - cyl(2.5, 20), 1);
  await dialog.locator('input[name="fit"]').check();
  await expect(dialog.getByTestId('hole-fit')).toHaveText('Ø 5,4 mm (je Seite 0,2 mm)');
  await expect.poll(() => volume(page)).toBeCloseTo(8000 - cyl(2.7, 20), 1);
  await dialog.getByTestId('dialog-ok').click();
  const hole = await page.evaluate(() => window.__createit!.getFeatures().find((f) => f.type === 'feature-hole.hole')!);
  expect(hole.expressions).toEqual({ clearance: 'clearance' });
});

test('emboss wrapped onto a rod from a tangent work plane', async ({ page }) => {
  await command(page, 'feature-primitives.cylinder');
  const cylDialog = page.locator('[data-panel="feature-primitives.cylinderDialog"]');
  await cylDialog.locator('input[name="diameter"]').fill('20');
  await cylDialog.locator('input[name="height"]').fill('60');
  await cylDialog.getByTestId('dialog-ok').click();
  await expect.poll(() => volume(page)).toBeCloseTo(cyl(10, 60), 0);
  await settled(page);

  await command(page, 'feature-workplane.plane');
  const plane = page.locator('[data-panel="feature-workplane.dialog"]');
  await click(page, [0, -10, 30]);
  await plane.locator('input[name="angle"]').fill('0');
  await plane.getByTestId('dialog-ok').click();
  await settled(page);
  await click(page, [10, -20, 50]); // corner of the work plane beside the rod
  await page.keyboard.press('s');
  await expect(page.getByRole('tab', { name: 'Skizze', exact: true })).toBeVisible();
  await page.locator('[data-command="sketch-core.finish"]').click();

  await command(page, 'feature-emboss.emboss');
  const dialog = page.locator('[data-panel="feature-emboss.dialog"]');
  await dialog.locator('textarea[name="text"]').fill('AB');
  await dialog.locator('input[name="wrap"]').check();
  await expect(dialog.getByTestId('emboss-wrap')).toHaveText('Zylinderfläche wählen');
  await expect(dialog.getByTestId('dialog-ok')).toBeDisabled();
  await page.keyboard.press('F6');
  await settled(page);
  await click(page, [-5, 8.66, 30]); // top of the rod, away from the work plane
  await expect(dialog.getByTestId('emboss-wrap')).toHaveText('Zylinder Ø 20 mm');
  await expect.poll(() => volume(page), { timeout: 20_000 }).toBeGreaterThan(cyl(10, 60) + 5);
  await dialog.getByTestId('dialog-ok').click();
  const feature = await page.evaluate(() => window.__createit!.getFeatures().find((f) => f.type === 'feature-emboss.emboss')!);
  expect(feature.params.wrap).toMatchObject({ radius: 10 });
});

test('suppress a feature from the browser', async ({ page }) => {
  await box(page);
  await command(page, 'feature-primitives.cylinder');
  const cylDialog = page.locator('[data-panel="feature-primitives.cylinderDialog"]');
  for (const [k, v] of Object.entries({ diameter: '6', height: '20' })) await cylDialog.locator(`input[name="${k}"]`).fill(v);
  await cylDialog.locator('[data-operation="cut"]').click();
  await cylDialog.getByTestId('dialog-ok').click();
  await expect.poll(() => volume(page)).toBeCloseTo(8000 - cyl(3, 20), 1);
  await page.locator('[data-feature="Zylinder1"]').click({ button: 'right' });
  await page.getByRole('menuitemcheckbox', { name: 'Features unterdrücken' }).click();
  await expect.poll(() => volume(page)).toBeCloseTo(8000, 1);
  await expect(page.locator('[data-feature="Zylinder1"]')).toHaveClass(/suppressed/);
});

test('work plane tangent to a round face at an angle: a branch on a rod', async ({ page }) => {
  await command(page, 'feature-primitives.cylinder');
  const cylDialog = page.locator('[data-panel="feature-primitives.cylinderDialog"]');
  await cylDialog.locator('input[name="diameter"]').fill('20');
  await cylDialog.locator('input[name="height"]').fill('60');
  await cylDialog.getByTestId('dialog-ok').click();
  await expect.poll(() => volume(page)).toBeCloseTo(cyl(10, 60), 0);
  await settled(page);

  await command(page, 'feature-workplane.plane');
  const dialog = page.locator('[data-panel="feature-workplane.dialog"]');
  await click(page, [0, -10, 30]); // front of the rod
  await expect(dialog.getByTestId('base-plane')).toHaveText('Runde Außenfläche, Ø 20 mm');
  await expect(dialog).toContainText('0° = Richtung +X');
  await dialog.locator('input[name="angle"]').fill('0');
  await dialog.locator('input[name="offset"]').fill('15');
  await dialog.getByTestId('dialog-ok').click();
  await expect(page.locator('[data-feature="Arbeitsebene1"]')).toBeVisible();
  const planes = await page.evaluate(() => window.__createit!.getFeatures().filter((f) => f.type === 'feature-workplane.tangent'));
  expect(planes).toHaveLength(1);
  await settled(page);

  await click(page, [25, -20, 50]); // corner of the work plane at x = 25, beside the rod
  await page.keyboard.press('s');
  await expect(page.getByRole('tab', { name: 'Skizze', exact: true })).toBeVisible();
  await settled(page);
  await page.keyboard.press('c');
  await click(page, [25, 0, 30]);
  await click(page, [25, 0, 35]);
  await page.keyboard.press('e');
  const extrude = page.locator('[data-panel="feature-extrude.dialog"]');
  await extrude.locator('select[name="extent"]').selectOption('toNext');
  await expect(extrude.locator('[data-direction="symmetric"]')).toHaveCount(0);
  await extrude.locator('[data-direction="reversed"]').click();
  await extrude.getByTestId('dialog-ok').click();
  // "Bis Nächste": the branch ends at the round surface.
  await expect.poll(() => volume(page)).toBeGreaterThan(cyl(10, 60) + cyl(5, 15));
  expect(await volume(page)).toBeLessThan(cyl(10, 60) + cyl(5, 15 + 10 - Math.sqrt(75)));
  const sketches = await page.evaluate(() => window.__createit!.getFeatures().filter((f) => f.type === 'sketch-core.sketch'));
  expect(sketches.at(-1)!.params.planeRef).toBe(planes[0]!.id); // the sketch follows its work plane
});

test('a sketch can be started while Orbit (F4) is active', async ({ page }) => {
  await box(page);
  const canvas = page.getByTestId('viewport');
  // Click without dragging selects in orbit mode; S then starts the sketch on that face.
  await page.keyboard.press('F4');
  await expect(canvas).toHaveAttribute('data-nav-mode', 'orbit');
  await click(page, [3, 3, 20]);
  await page.keyboard.press('s');
  await expect(page.getByRole('tab', { name: 'Skizze', exact: true })).toBeVisible();
  await expect(canvas).toHaveAttribute('data-nav-mode', '');
  await page.getByRole('tab', { name: 'Skizze', exact: true }).click();
  await page.locator('[data-command="sketch-core.finish"]').click();
  await settled(page);

  // S first (ends orbit), then click the face.
  await page.keyboard.press('F4');
  await expect(canvas).toHaveAttribute('data-nav-mode', 'orbit');
  await page.keyboard.press('s');
  await expect(canvas).toHaveAttribute('data-nav-mode', '');
  await click(page, [-3, -3, 20]);
  await expect(page.getByRole('tab', { name: 'Skizze', exact: true })).toBeVisible();
});

test('modelled M8 thread on a shaft, picked in the graphics window', async ({ page }) => {
  await command(page, 'feature-primitives.cylinder');
  const cylDialog = page.locator('[data-panel="feature-primitives.cylinderDialog"]');
  await cylDialog.locator('input[name="diameter"]').fill('8');
  await cylDialog.locator('input[name="height"]').fill('20');
  await cylDialog.getByTestId('dialog-ok').click();
  await expect.poll(() => volume(page)).toBeCloseTo(cyl(4, 20), 0);
  await settled(page);

  await command(page, 'feature-thread.thread');
  const dialog = page.locator('[data-panel="feature-thread.dialog"]');
  await click(page, [0, -4, 10]); // front of the shaft
  await expect(dialog.getByTestId('thread-face')).toHaveText('Außengewinde auf Ø 8 mm');
  await expect(dialog.locator('select[name="size"]')).toHaveValue('8');
  await expect(dialog.locator('input[name="pitch"]')).toHaveValue('1,25 mm');
  await expect.poll(() => volume(page), { timeout: 30_000 }).toBeLessThan(cyl(4, 20) * 0.9);
  await dialog.getByTestId('dialog-ok').click();
  await expect(page.locator('[data-feature="Gewinde1"]')).toBeVisible();
  const threads = await page.evaluate(() => window.__createit!.getFeatures().filter((f) => f.type === 'feature-thread.thread'));
  expect(threads[0]!.params).toMatchObject({ nominal: 8, pitch: 1.25, fullLength: true, clearance: 0.2 });
  expect(threads[0]!.expressions).toEqual({ clearance: 'clearance' });

  // The central print clearance (Options › Printing) drives the thread.
  await page.getByRole('tab', { name: 'Extras' }).click();
  await page.locator('[data-command="app-options.open"]').click();
  await page.locator('[data-settings-group="print"]').click();
  const setting = page.locator('input[name="print.clearance"]');
  await expect(setting).toHaveValue('0,20 mm');
  await setting.fill('0,3');
  await setting.press('Enter');
  await page.getByTestId('options-ok').click();
  await expect
    .poll(() => page.evaluate(() => window.__createit!.getFeatures().find((f) => f.type === 'feature-thread.thread')!.params.clearance))
    .toBeCloseTo(0.3, 9);

  await page.getByRole('tab', { name: 'Verwalten' }).click();
  await page.locator('[data-command="manage-parameters.open"]').click();
  await expect(page.locator('[data-parameter="clearance"]')).toContainText('0,3 mm');
});

test('measure: angle between two faces, volume and mass of the body', async ({ page }) => {
  await box(page); // 20 mm cube, z 0…20
  await command(page, 'feature-primitives.cylinder');
  const cylDialog = page.locator('[data-panel="feature-primitives.cylinderDialog"]');
  for (const [k, v] of Object.entries({ diameter: '6', height: '20' })) await cylDialog.locator(`input[name="${k}"]`).fill(v);
  await cylDialog.locator('[data-operation="cut"]').click();
  await cylDialog.getByTestId('dialog-ok').click();
  await expect.poll(() => volume(page)).toBeCloseTo(8000 - cyl(3, 20), 0);
  await settled(page);

  await command(page, 'tool-measure.measure', 'Prüfen');
  const panel = page.getByTestId('measure');
  await expect(panel.getByTestId('measure-volume')).toHaveText(`${((8000 - cyl(3, 20)) / 1000).toFixed(3).replace('.', ',')} cm³`);
  await expect(panel.getByTestId('measure-mass')).toContainText(' g');
  await click(page, [5, 5, 20]); // top face
  await expect(panel.getByTestId('measure-area-0')).toBeVisible();
  await click(page, [5, -10, 5]); // front face
  await expect(panel.getByTestId('measure-angle')).toHaveText('90°');
  await click(page, [8, 8, 20]); // third click: a new measurement with the top face
  await expect(panel.getByTestId('measure-angle')).toHaveCount(0);
  await panel.getByRole('button', { name: 'Neu beginnen' }).click();
  await panel.getByTestId('dialog-ok').click();
  await expect(panel).toHaveCount(0);
});

test('half section view through the XY plane, then end it', async ({ page }) => {
  await box(page); // 20 mm cube, z 0…20
  if (!(await page.locator('[data-origin="xy"]').isVisible())) await page.getByText('Ursprung', { exact: true }).click();
  await page.locator('[data-origin="xy"]').click();
  await command(page, 'view-section.half', 'Ansicht');
  const dialog = page.locator('[data-panel="view-section.dialog"]');
  await expect(dialog.getByTestId('section-plane')).toHaveText('Ebene gewählt');
  await dialog.locator('input[name="offset"]').fill('10');
  await expect.poll(() => page.evaluate(() => window.__createit!.getSection())).toEqual({ origin: [0, 0, 10], normal: [-0, -0, -1] });
  await dialog.getByTestId('dialog-ok').click();
  // The front half (z > 10) is cut away: clicking into the opening picks no face or edge behind it.
  await click(page, [5, 5, 10]);
  const picked = await page.evaluate(() => window.__createit!.getSelection());
  expect(picked).not.toContain('face');
  expect(picked).not.toContain('edge');
  await command(page, 'view-section.end', 'Ansicht');
  await expect.poll(() => page.evaluate(() => window.__createit!.getSection())).toBeNull();
});
