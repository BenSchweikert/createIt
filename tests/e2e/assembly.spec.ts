import { expect, test, type Page } from '@playwright/test';

test.use({ locale: 'de-DE' });

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect.poll(() => page.evaluate(() => window.__createit?.kernelStatus()), { timeout: 45_000 }).toBe('ready');
});

type V3 = [number, number, number];
const settled = async (page: Page) => {
  await expect.poll(() => page.evaluate(() => window.__createit!.isBusy())).toBe(false);
  await expect.poll(() => page.evaluate(() => window.__createit!.isAnimating())).toBe(false);
};
async function click(page: Page, p: V3) {
  const box = (await page.getByTestId('viewport').boundingBox())!;
  const s = await page.evaluate((q) => window.__createit!.project(q), p);
  await page.mouse.move(box.x + s.x - 3, box.y + s.y - 3);
  await page.mouse.click(box.x + s.x, box.y + s.y);
}
const components = (page: Page) =>
  page.evaluate(() =>
    window
      .__createit!.getFeatures()
      .filter((f) => f.type === 'feature-component.component')
      .map((f) => ({ name: f.name, position: f.params.position as number[], grounded: f.params.grounded as boolean })),
  );

/** A 20 × 10 × 5 plate as another part file. */
const plateFile = JSON.stringify({
  format: 'createit-part',
  version: 1,
  units: 'mm',
  name: 'Platte',
  features: [{ id: 'p1', type: 'feature-primitives.box', version: 1, name: 'Quader1', params: { length: 20, width: 10, height: 5, x: 0, y: 0, z: 0, operation: 'join' } }],
});

async function place(page: Page, z: string) {
  await page.getByRole('tab', { name: 'Zusammenfügen' }).click();
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.locator('[data-command="feature-component.place"]').click()]);
  await chooser.setFiles({ name: 'Platte.cit.json', mimeType: 'application/json', buffer: Buffer.from(plateFile) });
  const dialog = page.locator('[data-panel="feature-component.dialog"]');
  await expect(dialog.getByTestId('component-part')).toHaveText('Platte');
  await dialog.locator('input[name="position-z"]').fill(z);
  await dialog.getByTestId('dialog-ok').click();
  await expect(dialog).toBeHidden();
  await settled(page);
}

test('assembly: place a part, constrain it flush onto the base, find interference', async ({ page }) => {
  // Base 60 × 40 × 10.
  await page.getByRole('tab', { name: '3D-Modell', exact: true }).click();
  await page.locator('[data-command="feature-primitives.box"]').click();
  const boxDialog = page.locator('[data-panel="feature-primitives.boxDialog"]');
  for (const [k, v] of Object.entries({ length: '60', width: '40', height: '10' })) await boxDialog.locator(`input[name="${k}"]`).fill(v);
  await boxDialog.getByTestId('dialog-ok').click();
  await settled(page);

  await place(page, '30');
  expect(await components(page)).toEqual([{ name: 'Komponente1', position: [0, 0, 30], grounded: false }]);
  await expect.poll(async () => (await page.evaluate(() => window.__createit!.getBodies())).length).toBe(2);

  // Flush: base top and plate top point the same way; 5 mm offset puts the plate onto the base.
  await page.locator('[data-command="feature-component.constrain"]').click();
  const constraint = page.locator('[data-panel="feature-component.constraintDialog"]');
  await constraint.locator('[data-kind="flush"]').click();
  await page.keyboard.press('F6');
  await settled(page);
  await click(page, [-25, -15, 10]);
  await expect(constraint.getByTestId('constraint-first')).toContainText('✓');
  await click(page, [5, 2, 35]);
  await constraint.locator('input[name="offset"]').fill('5');
  await expect.poll(async () => (await components(page))[0]!.position[2]).toBeCloseTo(10, 6);
  await constraint.getByTestId('dialog-ok').click();
  await expect(constraint).toBeHidden();
  await settled(page);

  // A second plate sunk 2 mm into the first one.
  await place(page, '13');
  await page.getByRole('tab', { name: 'Prüfen' }).click();
  await page.locator('[data-command="feature-component.interference"]').click();
  const analysis = page.locator('[data-panel="feature-component.interferenceDialog"]');
  await expect(analysis.getByTestId('interference-list').locator('tbody tr')).toHaveCount(1);
  await expect(analysis.getByTestId('interference-list')).toContainText('Komponente1 ↔ Komponente2');
  await expect(analysis.getByTestId('interference-list')).toContainText('400 mm³');
  await analysis.getByRole('button', { name: 'Schließen' }).last().click();

  // Kept with the part: after a reload the components are rebuilt from the file.
  await page.waitForTimeout(600);
  await page.reload();
  await expect.poll(() => page.evaluate(() => window.__createit?.kernelStatus()), { timeout: 45_000 }).toBe('ready');
  await expect.poll(async () => (await page.evaluate(() => window.__createit!.getBodies())).length).toBe(3);
  expect((await components(page)).map((c) => c.position[2])).toEqual([10, 13]);
});
