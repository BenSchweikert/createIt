// Takes the README screenshots: builds a pillow block through the AI import's manual mode (no API
// call), then shows modelling, a sketch, the drawing, the print analysis and the export check.
//   npm run build && npx vite preview --port 4180 &   then   node docs/screenshots/capture.mjs
import { chromium } from '@playwright/test';

const BASE = process.env.BASE_URL ?? 'http://localhost:4180/';
const OUT = new URL('./', import.meta.url).pathname;

const CORNER = [1, 1, -1]; // print analysis seen from behind and below
const ZOOM = 4;
const CROSS_Y = -22; // the XZ sketch's y axis points along -Z

const PLAN = {
  summary: 'Pillow block with bearing eye, cross hole and four mounting holes.',
  parameters: [
    { name: 'length', value: 80, unit: 'mm', comment: 'Length of the base plate' },
    { name: 'width', value: 40, unit: 'mm', comment: 'Width of the base plate' },
    { name: 'thickness', value: 8, unit: 'mm', comment: 'Thickness of the base plate' },
    { name: 'bearing', value: 16, unit: 'mm', comment: 'Bearing bore' },
  ],
  steps: [
    { type: 'extrude', name: 'Base plate', plane: { base: 'xy', offset: 0 }, profile: { kind: 'rectangle', center: { x: 0, y: 0 }, width: 'length', height: 'width' }, distance: 'thickness', direction: 'normal', operation: 'newBody' },
    { type: 'extrude', name: 'Bearing eye', plane: { base: 'xy', offset: 8 }, profile: { kind: 'circle', center: { x: 0, y: 0 }, diameter: '32' }, distance: '28', direction: 'normal', operation: 'join' },
    { type: 'extrude', name: 'Bearing bore', plane: { base: 'xy', offset: 0 }, profile: { kind: 'circle', center: { x: 0, y: 0 }, diameter: 'bearing' }, distance: '100', direction: 'symmetric', operation: 'cut' },
    { type: 'extrude', name: 'Cross hole', plane: { base: 'xz', offset: 0 }, profile: { kind: 'circle', center: { x: 0, y: CROSS_Y }, diameter: '6' }, distance: '50', direction: 'symmetric', operation: 'cut' },
    ...[[-30, -12], [30, -12], [-30, 12], [30, 12]].map(([x, y], i) => ({
      type: 'extrude', name: `Mounting hole ${i + 1}`, plane: { base: 'xy', offset: 0 }, profile: { kind: 'circle', center: { x, y }, diameter: '6.5' }, distance: '30', direction: 'symmetric', operation: 'cut',
    })),
  ],
  assumptions: ['Fillets on the base plate were left out.'],
};

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 860 }, locale: 'en-US', deviceScaleFactor: 1 });
const until = async (fn, want, ms = 60_000) => {
  const start = Date.now();
  for (;;) {
    const value = await page.evaluate(fn).catch(() => undefined);
    if (value === want) return;
    if (Date.now() - start > ms) throw new Error(`timeout waiting for ${want}, got ${value}`);
    await page.waitForTimeout(200);
  }
};
const settle = async () => {
  await until(() => window.__createit?.isBusy(), false);
  await page.waitForTimeout(600);
};
const shot = (name) => page.screenshot({ path: `${OUT}${name}.png` });

await page.goto(BASE);
await page.evaluate(() => {
  localStorage.clear();
  localStorage.setItem('createit.settings.v1', JSON.stringify({ 'ui.language': 'en', 'ai.enabled': true, 'ai.provider': 'manual' }));
});
await page.reload();
await until(() => window.__createit?.kernelStatus(), 'ready');

// AI import: the plan pasted as the answer from claude.ai.
await page.getByRole('tab', { name: 'Manage' }).click();
await page.locator('[data-command="import-ai.open"]').click();
const ai = page.getByTestId('ai-import');
await ai.locator('textarea[name="notes"]').fill('Pillow block for a 16 mm bearing, base plate 80 × 40 mm, four M6 screws');
await ai.locator('summary').click();
await ai.locator('textarea[name="answer"]').fill('```json\n' + JSON.stringify(PLAN, null, 2) + '\n```');
await page.getByTestId('ai-read-answer').click();
await page.getByTestId('ai-result').waitFor();
await page.getByTestId('ai-result').scrollIntoViewIfNeeded();
await shot('ai-import');
await page.getByTestId('ai-apply').click();
await settle();
console.log('bodies', JSON.stringify(await page.evaluate(() => window.__createit.getBodies())));
await page.getByRole('tab', { name: '3D Model' }).click();
await page.mouse.move(5, 500);
await shot('model');

// Sketch: the base plate's sketch with its dimensions driven by the parameters.
await page.locator('[data-feature^="Extru"]').locator('xpath=..').getByText('+').first().click().catch(() => {});
await page.locator('[data-feature="Sketch1"]').click({ button: 'right' });
await page.getByRole('menuitem', { name: 'Edit Sketch' }).click();
await settle();
await page.waitForTimeout(1200);
await page.mouse.move(5, 500);
await shot('sketch');
await page.locator('[data-command="sketch-core.finish"]').click();
await settle();
await page.locator('.viewcube-home').click();
await page.waitForTimeout(1500);

// Print analysis: overhang of the cross hole, bed contact.
await page.getByRole('tab', { name: 'Inspect' }).click();
await page.locator('[data-command="analysis-print.open"]').click();
await page.waitForSelector('[data-testid="analysis-panel"][data-computing="false"]');
// Seen from behind and below: the bed contact (blue) and the cross hole's ceiling (red).
const corner = await page.evaluate((d) => window.__createit.viewCubePoint(d), CORNER);
await page.mouse.click(corner.x, corner.y);
await page.waitForTimeout(1500);
for (let i = 0; i < ZOOM; i++) {
  await page.mouse.move(980, 520);
  await page.mouse.wheel(0, 100); // Inventor default: wheel towards the user zooms in
  await page.waitForTimeout(120);
}
await page.waitForTimeout(800);
await page.mouse.move(5, 500);
await shot('analysis');
await page.getByTestId('analysis-close').click();

// Export with printability check.
await page.getByRole('tab', { name: '3D Model' }).click();
await page.locator('[data-command="app-export.export"]').click();
await page.locator('[data-panel="app-export.dialog"]').getByTestId('export-watertight').waitFor();
await page.waitForTimeout(800);
await shot('export');
await page.keyboard.press('Escape');

// Drawing: standard views with the section A-A.
await page.getByRole('tab', { name: 'Manage' }).click();
await page.locator('[data-command="app-drawing.open"]').click();
const drawing = page.locator('[data-panel="app-drawing.dialog"]');
await drawing.getByTestId('drawing-overlay').waitFor({ timeout: 30_000 });
await drawing.locator('input[name="section"]').check();
await drawing.getByTestId('drawing-sheet').locator('svg text', { hasText: 'A–A' }).first().waitFor({ timeout: 30_000 });
await page.waitForTimeout(800);
await shot('drawing');

await browser.close();
