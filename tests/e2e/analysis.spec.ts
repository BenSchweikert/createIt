import { expect, test, type Page } from '@playwright/test';

test.use({ locale: 'de-DE' });

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect.poll(() => page.evaluate(() => window.__createit?.kernelStatus()), { timeout: 45_000 }).toBe('ready');
});

async function box(page: Page, values: Record<string, string>) {
  const before = (await page.evaluate(() => window.__createit!.getFeatures())).length;
  await page.getByRole('tab', { name: '3D-Modell' }).click();
  await page.locator('[data-command="feature-primitives.box"]').click();
  const dialog = page.locator('[data-panel="feature-primitives.boxDialog"]');
  for (const [name, value] of Object.entries(values)) await dialog.locator(`input[name="${name}"]`).fill(value);
  await dialog.getByTestId('dialog-ok').click();
  await expect.poll(async () => (await page.evaluate(() => window.__createit!.getFeatures())).length).toBe(before + 1);
}

const area = (page: Page, i: number) =>
  page.getByTestId(`analysis-class-${i}`).getAttribute('data-area').then((a) => Number(a));

async function openAnalysis(page: Page) {
  await page.getByRole('tab', { name: 'Prüfen' }).click();
  await page.locator('[data-command="analysis-print.open"]').click();
  await expect(page.getByTestId('analysis-panel')).toHaveAttribute('data-computing', 'false');
}

test('overhang: a block sticking out over the edge needs supports; the panel follows undo', async ({ page }) => {
  await box(page, {});
  await box(page, { length: '40', height: '5', z: '15' });
  await openAnalysis(page);
  const panel = page.getByTestId('analysis-panel');
  await expect.poll(() => area(page, 2)).toBeCloseTo(400, 1); // bed contact 20 × 20
  expect(await area(page, 1)).toBeCloseTo(400, 1); // underside of the arm from x 20 to 40
  await expect(panel.locator('[data-note="analysis-print.note.supports"]')).toBeVisible();
  await expect(panel.locator('[data-note="analysis-print.note.fits"]')).toContainText('Ender-3 V3 KE');
  await page.locator('[data-command="app-history.undo"]').first().click();
  await expect.poll(() => area(page, 1)).toBe(0);
  await expect(panel.locator('[data-note="analysis-print.note.supports"]')).toHaveCount(0);
  await page.getByTestId('analysis-close').click();
  await expect(panel).toHaveCount(0);
});

test('wall thickness: a 0.5 mm plate is thinner than the minimum wall', async ({ page }) => {
  await box(page, { height: '0,5' });
  await openAnalysis(page);
  await page.getByTestId('analysis-panel').locator('select[name="analysis"]').selectOption('analysis-print.thickness');
  await expect.poll(() => area(page, 1)).toBeCloseTo(800, 1);
  expect(await area(page, 2)).toBe(0);
  await expect(page.locator('[data-note="analysis-print.note.thinnest"]')).toContainText('0,5 mm');
});
