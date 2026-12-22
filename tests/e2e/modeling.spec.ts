import { readFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { strFromU8, unzipSync } from 'fflate';

test.use({ locale: 'de-DE' });

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  // The OpenCascade WebAssembly is large; give the first load time.
  await expect.poll(() => page.evaluate(() => window.__createit?.kernelStatus()), { timeout: 45_000 }).toBe('ready');
});

const bodies = (page: Page) => page.evaluate(() => window.__createit!.getBodies());

async function settledBodies(page: Page) {
  await expect.poll(() => page.evaluate(() => window.__createit!.isBusy())).toBe(false);
  return bodies(page);
}

async function createPrimitive(page: Page, kind: 'box' | 'cylinder', values: Record<string, string>, operation?: string) {
  await page.getByRole('tab', { name: '3D-Modell' }).click();
  await page.locator(`[data-command="feature-primitives.${kind}"]`).click();
  const dialog = page.locator(`[data-panel="feature-primitives.${kind}Dialog"]`);
  await expect(dialog).toBeVisible();
  for (const [name, value] of Object.entries(values)) await dialog.locator(`input[name="${name}"]`).fill(value);
  if (operation) await dialog.locator(`[data-operation="${operation}"]`).click();
  await dialog.getByTestId('dialog-ok').click();
  await expect(dialog).toBeHidden();
}

/** Independent binary STL reader: signed volume of the triangle soup. */
function stlVolume(data: Buffer): { triangles: number; volume: number } {
  const count = data.readUInt32LE(80);
  expect(data.length).toBe(84 + 50 * count);
  let volume = 0;
  for (let t = 0; t < count; t++) {
    const v = Array.from({ length: 9 }, (_, k) => data.readFloatLE(84 + 50 * t + 12 + 4 * k));
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = v as [number, number, number, number, number, number, number, number, number];
    volume += (ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx)) / 6;
  }
  return { triangles: count, volume };
}

async function openExport(page: Page) {
  await page.getByRole('tab', { name: '3D-Modell' }).click();
  await page.locator('[data-command="app-export.export"]').click();
  const dialog = page.locator('[data-panel="app-export.dialog"]');
  await expect(dialog).toBeVisible();
  return dialog;
}

test('creates a 20 mm box and shows it in the model browser', async ({ page }) => {
  await createPrimitive(page, 'box', { length: '20', width: '20', height: '20' });
  const [body] = await settledBodies(page);
  expect(body!.volume).toBeCloseTo(8000, 3);
  expect(body!.triangles).toBe(12);
  await expect(page.locator('[data-feature="Quader1"]')).toBeVisible();
  await expect(page.getByTestId('bodies-folder')).toHaveText(/Volumenkörper\(1\)/);
});

test('acceptance: exported STL of a 20 mm cube is watertight with 8000 mm³', async ({ page }) => {
  await createPrimitive(page, 'box', { length: '20', width: '20', height: '20' });
  await settledBodies(page);
  const dialog = await openExport(page);
  await expect(dialog.getByTestId('export-watertight')).toContainText('Ja');
  await expect(dialog.getByTestId('export-volume')).toContainText('8000,00 mm³');
  await expect(dialog.getByTestId('export-size')).toHaveText('20 mm × 20 mm × 20 mm');
  await expect(dialog).toContainText('Passt in den Bauraum (Creality Ender-3 V3 KE)');

  const [download] = await Promise.all([page.waitForEvent('download'), dialog.getByTestId('export-save').click()]);
  expect(download.suggestedFilename()).toBe('Bauteil1.stl');
  const { triangles, volume } = stlVolume(await readFile((await download.path())!));
  expect(triangles).toBe(12);
  expect(Math.abs(volume - 8000) / 8000).toBeLessThan(0.001);
  await expect(dialog).toBeHidden();
});

test('exports 3MF in millimetres', async ({ page }) => {
  await createPrimitive(page, 'box', {});
  await settledBodies(page);
  const dialog = await openExport(page);
  await dialog.locator('select[name="format"]').selectOption('export-3mf.3mf');
  await expect(dialog.getByTestId('export-watertight')).toContainText('Ja');
  const [download] = await Promise.all([page.waitForEvent('download'), dialog.getByTestId('export-save').click()]);
  expect(download.suggestedFilename()).toBe('Bauteil1.3mf');
  const files = unzipSync(new Uint8Array(await readFile((await download.path())!)));
  const model = strFromU8(files['3D/3dmodel.model']!);
  expect(model).toContain('unit="millimeter"');
  expect(model.match(/<vertex /g)).toHaveLength(8);
});

test('editing a feature rebuilds the body', async ({ page }) => {
  await createPrimitive(page, 'box', { height: '20' });
  await settledBodies(page);
  await page.locator('[data-feature="Quader1"]').dblclick();
  const dialog = page.locator('[data-panel="feature-primitives.boxDialog"]');
  await expect(dialog.locator('input[name="height"]')).toHaveValue('20 mm');
  await dialog.locator('input[name="height"]').fill('10');
  await dialog.getByTestId('dialog-ok').click();
  await expect.poll(async () => (await bodies(page))[0]?.volume).toBeCloseTo(4000, 3);
});

test('a cylinder cut makes a hole; deleting it restores the box', async ({ page }) => {
  await createPrimitive(page, 'box', {});
  await createPrimitive(page, 'cylinder', { diameter: '8', height: '20' }, 'cut');
  await expect.poll(async () => (await bodies(page))[0]?.volume).toBeCloseTo(8000 - Math.PI * 16 * 20, 2);

  await page.locator('[data-feature="Zylinder1"]').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Löschen' }).click();
  await expect(page.locator('[data-feature="Zylinder1"]')).toHaveCount(0);
  await expect.poll(async () => (await bodies(page))[0]?.volume).toBeCloseTo(8000, 3);
});

test('lengths can be entered in other units', async ({ page }) => {
  await createPrimitive(page, 'box', { length: '1 in', width: '2 cm', height: '10' });
  await expect.poll(async () => (await bodies(page))[0]?.volume).toBeCloseTo(25.4 * 20 * 10, 2);
});

test('export reports an empty part', async ({ page }) => {
  const dialog = await openExport(page);
  await expect(dialog.getByTestId('export-report')).toContainText('noch keinen Volumenkörper');
  await expect(dialog.getByTestId('export-save')).toBeDisabled();
});

test('Esc closes dialogs even when the focus is outside', async ({ page }) => {
  const dialog = await openExport(page);
  await page.locator('.dialog-title').first().click();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();

  await page.getByRole('tab', { name: '3D-Modell' }).click();
  await page.locator('[data-command="feature-primitives.box"]').click();
  const box = page.locator('[data-panel="feature-primitives.boxDialog"]');
  await expect(box.locator('input[name="length"]')).toBeFocused();
  await page.getByTestId('viewport').click({ position: { x: 600, y: 400 } });
  await page.keyboard.press('Escape');
  await expect(box).toBeHidden();
  expect(await bodies(page)).toEqual([]);
});

test('the application menu opens the export dialog', async ({ page }) => {
  await createPrimitive(page, 'box', {});
  await page.getByRole('button', { name: 'Anwendungsmenü' }).click();
  await page.getByRole('menuitem', { name: 'Für 3D-Druck exportieren' }).click();
  await expect(page.locator('[data-panel="app-export.dialog"]')).toBeVisible();
});

test('export: a clicked face is laid on the print bed', async ({ page }) => {
  await createPrimitive(page, 'box', { length: '40', width: '20', height: '10' });
  await settledBodies(page);
  await expect.poll(() => page.evaluate(() => window.__createit!.isAnimating())).toBe(false);
  const dialog = await openExport(page);
  await expect(dialog.getByTestId('export-size')).toHaveText('40 mm × 20 mm × 10 mm');
  await expect(dialog.getByTestId('export-lay-flat')).toContainText('Wie modelliert');
  // Click the right face (normal +X): the part then stands 40 mm high.
  const box = (await page.getByTestId('viewport').boundingBox())!;
  const s = await page.evaluate(() => window.__createit!.project([20, 0, 5]));
  await page.mouse.move(box.x + s.x - 3, box.y + s.y - 3);
  await page.mouse.click(box.x + s.x, box.y + s.y);
  await expect(dialog.getByTestId('export-lay-flat')).toContainText('Gewählte Fläche liegt unten');
  await expect(dialog.getByTestId('export-size')).toHaveText('10 mm × 20 mm × 40 mm');
  await dialog.locator('button.link').click();
  await expect(dialog.getByTestId('export-size')).toHaveText('40 mm × 20 mm × 10 mm');
});

test('exports STEP for other CAD programs', async ({ page }) => {
  await createPrimitive(page, 'box', { length: '20', width: '20', height: '20' });
  await settledBodies(page);
  const dialog = await openExport(page);
  await dialog.locator('select[name="format"]').selectOption('export-step.step');
  await expect(dialog.getByTestId('export-watertight')).toContainText('Ja');
  const [download] = await Promise.all([page.waitForEvent('download'), dialog.getByTestId('export-save').click()]);
  expect(download.suggestedFilename()).toBe('Bauteil1.stp');
  const text = (await readFile((await download.path())!)).toString('utf8');
  expect(text.startsWith('ISO-10303-21;')).toBe(true);
  expect(text).toContain('MANIFOLD_SOLID_BREP');
});

test('imports an STL file as a body (Verwalten › Importieren)', async ({ page }) => {
  // 10 mm cube as ASCII STL.
  const v = [[0, 0, 0], [10, 0, 0], [10, 10, 0], [0, 10, 0], [0, 0, 10], [10, 0, 10], [10, 10, 10], [0, 10, 10]];
  const faces = [[0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7], [0, 1, 5], [0, 5, 4], [1, 2, 6], [1, 6, 5], [2, 3, 7], [2, 7, 6], [3, 0, 4], [3, 4, 7]];
  const stl = `solid c\n${faces.map((f) => `facet normal 0 0 0\nouter loop\n${f.map((i) => `vertex ${v[i]!.join(' ')}`).join('\n')}\nendloop\nendfacet`).join('\n')}\nendsolid c\n`;
  await page.getByRole('tab', { name: 'Verwalten' }).click();
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.locator('[data-command="import-file.import"]').click()]);
  await chooser.setFiles({ name: 'wuerfel.stl', mimeType: 'model/stl', buffer: Buffer.from(stl) });
  await expect(page.getByTestId('notification')).toContainText('„wuerfel.stl“ importiert.');
  const [body] = await settledBodies(page);
  expect(body!.volume).toBeCloseTo(1000, 3);
  await expect(page.locator('[data-feature="Importiert1"]')).toBeVisible();
});

test('imports a STEP file of several megabytes and keeps it over a reload', async ({ page }) => {
  test.setTimeout(90_000);
  await createPrimitive(page, 'box', { length: '20', width: '20', height: '20' });
  await settledBodies(page);
  const dialog = await openExport(page);
  await dialog.locator('select[name="format"]').selectOption('export-step.step');
  const [download] = await Promise.all([page.waitForEvent('download'), dialog.getByTestId('export-save').click()]);
  const step = (await readFile((await download.path())!)).toString('utf8');
  await page.keyboard.press('Escape');
  // A 4 MB comment of random text: about 3 MB even when compressed (the old limit).
  const junk = randomBytes(3_000_000).toString('base64').replace(/(.{72})/g, '$1\n');
  const big = Buffer.from(step.replace('DATA;', `DATA;\n/* ${junk} */`));
  expect(big.length).toBeGreaterThan(4_000_000);

  page.on('dialog', (d) => void d.accept());
  await page.locator('.quick-access [data-command="app-file.new"]').click();
  await page.getByRole('tab', { name: 'Verwalten' }).click();
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.locator('[data-command="import-file.import"]').click()]);
  await chooser.setFiles({ name: 'gross.stp', mimeType: 'application/step', buffer: big });
  await expect(page.getByTestId('notification')).toContainText('„gross.stp“ importiert.', { timeout: 30_000 });
  expect((await settledBodies(page))[0]!.volume).toBeCloseTo(8000, 3);

  // The autosave (IndexedDB) holds the part with the file.
  await page.waitForTimeout(1500);
  await page.reload();
  await expect.poll(() => page.evaluate(() => window.__createit?.kernelStatus()), { timeout: 45_000 }).toBe('ready');
  await expect(page.locator('[data-feature="Importiert1"]')).toBeVisible();
  await expect.poll(async () => (await bodies(page))[0]?.volume ?? 0, { timeout: 30_000 }).toBeCloseTo(8000, 3);
});

test('a dense STL becomes a mesh body: cuts work, fillet is off', async ({ page }) => {
  await page.getByRole('tab', { name: 'Verwalten' }).click();
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.locator('[data-command="import-file.import"]').click()]);
  await chooser.setFiles({ name: 'dicht.stl', mimeType: 'model/stl', buffer: sphereStl(130) }); // 67,340 triangles
  await expect(page.getByTestId('notification')).toContainText('Netzkörper', { timeout: 60_000 });
  const ball = (4 / 3) * Math.PI * 20 ** 3;
  expect((await settledBodies(page))[0]!.volume).toBeCloseTo(ball, -2);
  await page.getByTestId('bodies-folder').click();
  await expect(page.locator('[data-body="1"]')).toContainText('Netzkörper1');

  await page.getByRole('tab', { name: '3D-Modell' }).click();
  await expect(page.locator('[data-command="feature-fillet.fillet"]')).toBeDisabled();
  await expect(page.locator('[data-command="feature-shell.shell"]')).toBeDisabled();
  await createPrimitive(page, 'cylinder', { diameter: '10', height: '60', z: '-30' }, 'cut');
  const [body] = await settledBodies(page);
  expect(body!.volume).toBeCloseTo((4 / 3) * Math.PI * (20 ** 2 - 5 ** 2) ** 1.5, -2);
  expect(await page.evaluate(() => window.__createit!.getFeatures().length)).toBe(2);
});

test('several bodies: hide one in the model browser, export only the visible one', async ({ page }) => {
  await createPrimitive(page, 'box', { length: '20', width: '20', height: '20' });
  await createPrimitive(page, 'box', { length: '10', width: '10', height: '10', x: '40' }, 'newBody');
  expect((await settledBodies(page)).map((b) => Math.round(b.volume))).toEqual([8000, 1000]);
  const pickAt = (p: [number, number, number]) => page.evaluate((q) => window.__createit!.pickAt(q)?.kind ?? null, p);
  expect(await pickAt([0, 0, 20])).toBe('face');

  await page.getByTestId('bodies-folder').click();
  await page.locator('[data-body="1"]').click({ button: 'right' });
  await page.getByRole('menuitemcheckbox', { name: 'Sichtbarkeit' }).click();
  await expect(page.locator('[data-body="1"]')).toHaveClass(/hidden-item/);
  expect(await pickAt([0, 0, 20])).toBeNull();

  const dialog = await openExport(page);
  await expect(dialog.locator('input[name="body-1"]')).not.toBeChecked();
  await expect(dialog.locator('input[name="body-2"]')).toBeChecked();
  await expect(dialog.getByTestId('export-volume')).toContainText('1000,00 mm³');
  const [download] = await Promise.all([page.waitForEvent('download'), dialog.getByTestId('export-save').click()]);
  expect(download.suggestedFilename()).toBe('Bauteil1_2.stl');
  expect(stlVolume(await readFile((await download.path())!)).volume).toBeCloseTo(1000, 1);

  const again = await openExport(page);
  await again.locator('input[name="body-2"]').uncheck();
  await expect(again.getByTestId('export-report')).toContainText('mindestens einen Volumenkörper');
  await again.locator('input[name="body-1"]').check();
  await expect(again.getByTestId('export-volume')).toContainText('8000,00 mm³');
  await again.getByRole('button', { name: 'Abbrechen' }).click();

  await page.locator('[data-body="2"]').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Alle anzeigen' }).click();
  await expect(page.locator('[data-body="1"]')).not.toHaveClass(/hidden-item/);
  expect(await pickAt([0, 0, 20])).toBe('face');
});

test('drawing: standard views at an automatic scale, saved as PDF and DXF', async ({ page }) => {
  await createPrimitive(page, 'box', { length: '60', width: '40', height: '15' });
  await createPrimitive(page, 'cylinder', { diameter: '12', height: '8', z: '7' }, 'cut');
  await settledBodies(page);
  await page.getByRole('tab', { name: 'Verwalten' }).click();
  await page.locator('[data-command="app-drawing.open"]').click();
  const dialog = page.locator('[data-panel="app-drawing.dialog"]');
  const sheet = dialog.getByTestId('drawing-sheet');
  await expect(dialog.getByTestId('drawing-overlay')).toBeVisible({ timeout: 20_000 });
  await expect(sheet).toHaveAttribute('data-scale', '1:1');
  await expect(sheet.locator('svg text', { hasText: /^60$/ })).toHaveCount(1);
  await expect(sheet.locator('svg text', { hasText: 'Ø12' })).toHaveCount(1);
  await expect(sheet.locator('svg path.center')).toHaveCount(1);
  await expect(sheet.locator('svg path.hidden')).toHaveCount(1);
  await dialog.locator('input[name="section"]').check();
  await expect(sheet.locator('svg text', { hasText: 'A–A' })).toHaveCount(1);
  await dialog.locator('input[name="hidden"]').uncheck();
  await expect(sheet.locator('svg path.hidden')).toHaveCount(0);
  await dialog.locator('select[name="scale"]').selectOption('2');
  await expect(sheet).toHaveAttribute('data-scale', '2:1');

  const [pdf] = await Promise.all([page.waitForEvent('download'), dialog.getByTestId('drawing-pdf').click()]);
  expect(pdf.suggestedFilename()).toBe('Bauteil1.pdf');
  const bytes = await readFile((await pdf.path())!);
  expect(bytes.subarray(0, 8).toString('latin1')).toBe('%PDF-1.4');
  const [dxf] = await Promise.all([page.waitForEvent('download'), dialog.getByTestId('drawing-dxf').click()]);
  expect(dxf.suggestedFilename()).toBe('Bauteil1.dxf');
  expect((await readFile((await dxf.path())!)).toString('latin1')).toContain('SICHTBAR');
});

test('drawing: dimension between two points, kept with the part, picked and deleted', async ({ page }) => {
  await createPrimitive(page, 'box', { length: '60', width: '40', height: '15' });
  await createPrimitive(page, 'cylinder', { diameter: '5', height: '15', x: '20' }, 'cut');
  await settledBodies(page);
  const open = async () => {
    await page.getByRole('tab', { name: 'Verwalten' }).click();
    await page.locator('[data-command="app-drawing.open"]').click();
    const dialog = page.locator('[data-panel="app-drawing.dialog"]');
    await expect(dialog.getByTestId('drawing-overlay')).toBeVisible({ timeout: 20_000 });
    return dialog;
  };
  let dialog = await open();
  const sheet = dialog.getByTestId('drawing-sheet');
  await dialog.locator('select[name="scale"]').selectOption('1');
  /** Screen position of a sheet point (mm, y up) in the A4 overlay. */
  const screen = async (x: number, y: number) => {
    const box = (await dialog.getByTestId('drawing-overlay').boundingBox())!;
    const k = Math.min(box.width / 297, box.height / 210);
    return { x: box.x + (box.width - 297 * k) / 2 + x * k, y: box.y + (box.height - 210 * k) / 2 + (210 - y) * k };
  };
  const click = async (x: number, y: number) => {
    const p = await screen(x, y);
    await page.mouse.move(p.x, p.y);
    await page.mouse.click(p.x, p.y);
  };
  const views = JSON.parse((await sheet.getAttribute('data-views'))!) as { id: string; min: [number, number]; max: [number, number] }[];
  const front = views.find((v) => v.id === 'front')!;

  await dialog.getByTestId('drawing-dimension').click();
  await expect(dialog.getByTestId('drawing-tool-hint')).toContainText('Punkt (Ecke');
  // Bottom left corner, then the hole centre (50 / 20 from it at 1:1), placed below the view.
  await click(front.min[0] + 0.5, front.min[1] + 0.5);
  await click(front.min[0] + 50.4, front.min[1] + 20);
  await click(front.min[0] + 25, front.min[1] - 8);
  await expect(sheet.locator('svg text', { hasText: /^50$/ })).toHaveCount(1);
  // The hole's rim (r = 2.5 at 1:1): a diameter, next to the automatic one.
  await click(front.min[0] + 50 + 2.5, front.min[1] + 20 + 0.3);
  await click(front.min[0] + 50 + 10, front.min[1] + 20 - 10);
  await expect(sheet.locator('svg text', { hasText: /^Ø5$/ })).toHaveCount(2);
  await page.keyboard.press('Control+z');
  await expect(sheet.locator('svg text', { hasText: /^Ø5$/ })).toHaveCount(1);
  // Escape leaves the tool, not the window.
  await page.keyboard.press('Escape');
  await expect(dialog.getByTestId('drawing-tool-hint')).toBeHidden();
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Schließen', exact: true }).last().click();

  // Saved with the part: the autosave brings it back after a reload.
  await page.waitForTimeout(600);
  await page.reload();
  await expect.poll(() => page.evaluate(() => window.__createit?.kernelStatus()), { timeout: 45_000 }).toBe('ready');
  await settledBodies(page);
  dialog = await open();
  await expect(dialog.locator('select[name="scale"]')).toHaveValue('1');
  const text = dialog.getByTestId('drawing-sheet').locator('svg text', { hasText: /^50$/ });
  await expect(text).toHaveCount(1);
  const box = (await text.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await dialog.getByTestId('drawing-delete-dimension').click();
  await expect(text).toHaveCount(0);
});

/** Binary STL of a closed UV sphere (radius 20 mm) with 4n² − 2n triangles. */
function sphereStl(n: number): Buffer {
  const at = (i: number, j: number) => {
    const t = (Math.PI * i) / n;
    const p = (Math.PI * j) / n;
    return [20 * Math.sin(t) * Math.cos(p), 20 * Math.sin(t) * Math.sin(p), 20 * Math.cos(t)];
  };
  const triangles: number[][] = [];
  for (let i = 0; i < n; i++)
    for (let j = 0; j < 2 * n; j++) {
      const [a, b, c, d] = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)];
      if (i !== n - 1) triangles.push([...a!, ...b!, ...c!]);
      if (i !== 0) triangles.push([...a!, ...c!, ...d!]);
    }
  const buffer = Buffer.alloc(84 + triangles.length * 50);
  buffer.writeUInt32LE(triangles.length, 80);
  triangles.forEach((t, k) => t.forEach((x, q) => buffer.writeFloatLE(x, 84 + k * 50 + 12 + q * 4)));
  return buffer;
}
