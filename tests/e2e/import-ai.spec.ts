import { expect, test, type Page, type Route } from '@playwright/test';

test.use({ locale: 'de-DE' });

const PLAN = {
  summary: 'Platte mit Bohrung und Zapfen.',
  parameters: [
    { name: 'breite', value: 40, unit: 'mm', comment: 'Plattenbreite' },
    { name: 'dicke', value: 5, unit: 'mm', comment: 'Plattendicke' },
  ],
  steps: [
    {
      type: 'extrude',
      name: 'Platte',
      plane: { base: 'xy', offset: 0 },
      profile: { kind: 'rectangle', center: { x: 0, y: 0 }, width: 'breite', height: '30' },
      distance: 'dicke',
      direction: 'normal',
      operation: 'newBody',
    },
    {
      type: 'extrude',
      name: 'Bohrung',
      plane: { base: 'xy', offset: 0 },
      profile: { kind: 'circle', center: { x: 12, y: 0 }, diameter: '5' },
      distance: '20',
      direction: 'symmetric',
      operation: 'cut',
    },
    {
      type: 'revolve',
      name: 'Zapfen',
      plane: { base: 'xz', offset: 0 },
      profile: { kind: 'polygon', points: [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: -12 }, { x: 0, y: -12 }] },
      axis: 'sketchY',
      angle: 360,
      operation: 'join',
    },
  ],
  assumptions: ['Die Fase an der Oberkante wurde weggelassen.'],
};

/** The Messages API streaming answer (server-sent events) with the plan as JSON text. */
function sse(text: string): string {
  const events: [string, unknown][] = [
    ['message_start', { type: 'message_start', message: { id: 'msg_test', type: 'message', role: 'assistant', model: 'claude-opus-5-5', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 100, output_tokens: 1 } } }],
    ['content_block_start', { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }],
    ['content_block_delta', { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: text.slice(0, 50) } }],
    ['content_block_delta', { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: text.slice(50) } }],
    ['content_block_stop', { type: 'content_block_stop', index: 0 }],
    ['message_delta', { type: 'message_delta', delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 500 } }],
    ['message_stop', { type: 'message_stop' }],
  ];
  return events.map(([event, data]) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`).join('');
}

async function start(page: Page, settings: Record<string, unknown>) {
  await page.goto('/');
  await page.evaluate((values) => {
    localStorage.clear();
    localStorage.setItem('createit.settings.v1', JSON.stringify(values));
  }, settings);
  await page.reload();
  await expect.poll(() => page.evaluate(() => window.__createit?.kernelStatus()), { timeout: 45_000 }).toBe('ready');
  await page.getByRole('tab', { name: 'Verwalten' }).click();
  await page.locator('[data-command="import-ai.open"]').click();
}

test('off by default: the dialog points to the options', async ({ page }) => {
  let called = false;
  await page.route('https://api.anthropic.com/**', (route) => {
    called = true;
    return route.abort();
  });
  await start(page, {});
  await expect(page.getByTestId('ai-disabled')).toContainText('ausgeschaltet');
  await page.getByRole('button', { name: 'Optionen öffnen' }).click();
  await expect(page.getByRole('dialog').getByText('KI-Import', { exact: true }).first()).toBeVisible();
  expect(called).toBe(false);
});

test('a drawing becomes a parametric part (API mocked)', async ({ page }) => {
  let body: Record<string, unknown> | null = null;
  let headers: Record<string, string> = {};
  await page.route('https://api.anthropic.com/v1/messages**', async (route: Route) => {
    body = route.request().postDataJSON();
    headers = await route.request().allHeaders();
    await route.fulfill({ status: 200, headers: { 'content-type': 'text/event-stream' }, body: sse(JSON.stringify(PLAN)) });
  });
  await start(page, { 'ai.enabled': true, 'ai.apiKey': 'sk-ant-test-key' });
  const dialog = page.getByTestId('ai-import');
  await dialog.locator('input[name="files"]').setInputFiles({ name: 'platte.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 test') });
  await dialog.locator('textarea[name="notes"]').fill('Halteplatte');
  // Upload needs the explicit confirmation (default setting).
  await expect(page.getByTestId('ai-analyse')).toBeDisabled();
  await dialog.locator('input[name="confirm"]').check();
  await page.getByTestId('ai-analyse').click();

  await expect(page.getByTestId('ai-result')).toContainText('Platte mit Bohrung und Zapfen.');
  await expect(page.getByTestId('ai-steps').locator('li')).toHaveCount(3);
  await expect(page.getByTestId('ai-result')).toContainText('Fase an der Oberkante');

  const request = body as unknown as {
    model: string;
    fallbacks: string;
    output_config: { effort: string; format: { type: string } };
    messages: { content: { type: string; source?: { media_type: string } ; text?: string }[] }[];
  };
  expect(request.model).toBe('claude-opus-5-5');
  expect(request.fallbacks).toBe('default');
  expect(request.output_config.effort).toBe('high');
  expect(request.output_config.format.type).toBe('json_schema');
  expect(request.messages[0]!.content[0]).toEqual(expect.objectContaining({ type: 'document' }));
  expect(request.messages[0]!.content.at(-1)!.text).toContain('Halteplatte');
  // SDK 1.x sends the key as a bearer token (API version 2026-10-21).
  expect(headers['authorization']).toBe('Bearer sk-ant-test-key');
  expect(headers['anthropic-dangerous-direct-browser-access']).toBe('true');

  await page.getByTestId('ai-apply').click();
  await expect(page.getByTestId('ai-import')).toHaveCount(0);
  const expected = 40 * 30 * 5 - Math.PI * 2.5 ** 2 * 5 + Math.PI * 4 ** 2 * 7;
  await expect.poll(async () => (await page.evaluate(() => window.__createit!.getBodies()))[0]?.volume ?? 0, { timeout: 15_000 }).toBeCloseTo(expected, 0);
  const features = await page.evaluate(() => window.__createit!.getFeatures());
  expect(features.map((f) => f.type)).toEqual([
    'sketch-core.sketch',
    'feature-extrude.extrude',
    'sketch-core.sketch',
    'feature-extrude.extrude',
    'sketch-core.sketch',
    'feature-revolve.revolve',
  ]);
  // Parametric: the plate width is a parameter; changing it rebuilds the part.
  await page.locator('[data-command="manage-parameters.open"]').click();
  await page.locator('[data-parameter="breite"] input[name^="expression-"]').fill('50');
  await page.locator('[data-panel="manage-parameters.dialog"]').getByTestId('dialog-ok').click();
  await expect.poll(async () => (await page.evaluate(() => window.__createit!.getBodies()))[0]?.volume ?? 0, { timeout: 15_000 }).toBeCloseTo(expected + 10 * 30 * 5, 0);
  // The key stays in the settings; it is not part of the part file.
  expect(await page.evaluate(() => localStorage.getItem('createit.autosave.v1') ?? '')).not.toContain('sk-ant-test-key');
  // One undo step removes the whole import.
  await page.locator('[data-command="app-history.undo"]').first().click();
  await page.locator('[data-command="app-history.undo"]').first().click();
  await expect.poll(() => page.evaluate(() => window.__createit!.getFeatures().length)).toBe(0);
});

test('API errors are shown in the dialog', async ({ page }) => {
  await page.route('https://api.anthropic.com/v1/messages**', (route) =>
    route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } }) }),
  );
  await start(page, { 'ai.enabled': true, 'ai.apiKey': 'wrong', 'ai.confirmUpload': false });
  const dialog = page.getByTestId('ai-import');
  await dialog.locator('input[name="files"]').setInputFiles({ name: 'foto.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==', 'base64') });
  await page.getByTestId('ai-analyse').click();
  await expect(page.getByTestId('ai-error')).toContainText('Der API-Schlüssel wurde abgelehnt.');
});

/** A valid one-page PDF with a rectangle and a label (for the PDF → image path). */
function tinyPdf(): Buffer {
  const content = 'BT /F1 24 Tf 50 150 Td (Platte 40 x 30) Tj ET 50 50 m 250 50 l 250 120 l 50 120 l h S';
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [];
  objects.forEach((o, i) => {
    offsets.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(pdf, 'latin1');
}

test('local model behind an OpenAI-compatible server; PDFs become images (server mocked)', async ({ page }) => {
  let anthropicCalled = false;
  await page.route('https://api.anthropic.com/**', (route) => {
    anthropicCalled = true;
    return route.abort();
  });
  const captured: { body?: { model: string; response_format?: { type: string }; messages: { role: string; content: unknown }[] } } = {};
  await page.route('http://localhost:8080/v1/**', async (route) => {
    const url = route.request().url();
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (url.endsWith('/models')) return route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify({ data: [{ id: 'qwen3-vl' }, { id: 'gemma3' }] }) });
    captured.body = route.request().postDataJSON();
    return route.fulfill({
      status: 200,
      headers: cors,
      contentType: 'application/json',
      body: JSON.stringify({ choices: [{ message: { role: 'assistant', content: JSON.stringify(PLAN) }, finish_reason: 'stop' }] }),
    });
  });
  await start(page, { 'ai.enabled': true, 'ai.provider': 'openai', 'ai.localEndpoint': 'http://localhost:8080/v1' });
  const dialog = page.getByTestId('ai-import');
  await expect(dialog.locator('select[name="model"]')).toHaveValue('qwen3-vl');
  await dialog.locator('select[name="model"]').selectOption('gemma3');
  await expect(dialog.locator('.ai-confirm')).toContainText('http://localhost:8080/v1');
  await dialog.locator('input[name="files"]').setInputFiles({ name: 'zeichnung.pdf', mimeType: 'application/pdf', buffer: tinyPdf() });
  await dialog.locator('input[name="confirm"]').check();
  await page.getByTestId('ai-analyse').click();
  await expect(page.getByTestId('ai-result')).toContainText('Platte mit Bohrung und Zapfen.');
  const sent = captured.body!;
  expect(sent.model).toBe('gemma3');
  expect(sent.response_format?.type).toBe('json_schema');
  const parts = sent.messages[1]!.content as { type: string; image_url?: { url: string } }[];
  expect(parts[0]!.type).toBe('image_url');
  expect(parts[0]!.image_url!.url).toMatch(/^data:image\/png;base64,/);
  expect(parts[0]!.image_url!.url.length).toBeGreaterThan(2000); // a rendered page, not the PDF bytes
  await page.getByTestId('ai-apply').click();
  await expect.poll(() => page.evaluate(() => window.__createit!.getFeatures().length)).toBe(6);
  expect(anthropicCalled).toBe(false);
});

test('local server not reachable: the dialog says so', async ({ page }) => {
  await page.route('http://localhost:8080/v1/**', (route) => route.abort('connectionrefused'));
  await start(page, { 'ai.enabled': true, 'ai.provider': 'openai', 'ai.localEndpoint': 'http://localhost:8080/v1' });
  await expect(page.getByTestId('ai-model-status')).toContainText('antwortet nicht');
});

test('Claude plan without API: prompt for claude.ai, answer pasted back', async ({ page }) => {
  let apiCalled = false;
  await page.route('https://api.anthropic.com/**', (route) => {
    apiCalled = true;
    return route.abort();
  });
  await start(page, { 'ai.enabled': true, 'ai.provider': 'manual' });
  const dialog = page.getByTestId('ai-import');
  await dialog.locator('textarea[name="notes"]').fill('Halteplatte mit Zapfen');
  await dialog.locator('summary').click();
  await expect(page.getByTestId('ai-prompt')).toHaveValue(/Halteplatte mit Zapfen/);
  await expect(page.getByTestId('ai-prompt')).toHaveValue(/"steps"/);
  await expect(page.getByTestId('ai-read-answer')).toBeDisabled();
  await dialog.locator('textarea[name="answer"]').fill('Gern, hier der Bauplan:\n```json\n{"summary": "kaputt"\n```');
  await page.getByTestId('ai-read-answer').click();
  await expect(page.getByTestId('ai-error')).toBeVisible();
  await dialog.locator('textarea[name="answer"]').fill('Gern, hier der Bauplan:\n```json\n' + JSON.stringify(PLAN, null, 2) + '\n```\nViel Erfolg!');
  await page.getByTestId('ai-read-answer').click();
  await expect(page.getByTestId('ai-result')).toContainText('Platte mit Bohrung und Zapfen.');
  await page.getByTestId('ai-apply').click();
  await expect.poll(() => page.evaluate(() => window.__createit!.getFeatures().length)).toBe(6);
  expect(apiCalled).toBe(false);
});

test('another Claude model id from the options is used', async ({ page }) => {
  let model = '';
  await page.route('https://api.anthropic.com/v1/messages**', async (route: Route) => {
    model = (route.request().postDataJSON() as { model: string }).model;
    await route.fulfill({ status: 200, headers: { 'content-type': 'text/event-stream' }, body: sse(JSON.stringify(PLAN)) });
  });
  await start(page, { 'ai.enabled': true, 'ai.apiKey': 'sk-ant-test-key', 'ai.model': 'claude-fable-5-2', 'ai.customModel': 'claude-opus-4-8', 'ai.confirmUpload': false });
  await page.getByTestId('ai-import').locator('input[name="files"]').setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64') });
  await page.getByTestId('ai-analyse').click();
  await expect(page.getByTestId('ai-result')).toBeVisible();
  expect(model).toBe('claude-opus-4-8');
});

test('"Prompt kopieren" puts the prompt on the clipboard', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await start(page, { 'ai.enabled': true, 'ai.provider': 'manual' });
  await page.getByTestId('ai-import').locator('textarea[name="notes"]').fill('Halteplatte');
  await page.getByTestId('ai-copy-prompt').click();
  await expect(page.getByTestId('ai-copy-prompt')).toHaveText('Kopiert');
  const text = await page.evaluate(() => navigator.clipboard.readText());
  expect(text).toContain('Halteplatte');
  expect(text).toContain('"steps"');
});

test('without a Clipboard API (plain http on the LAN) the copy falls back or selects the prompt', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'isSecureContext', { value: false });
    Object.defineProperty(navigator, 'clipboard', { value: undefined });
    let copied = '';
    (window as unknown as { __copied: () => string }).__copied = () => copied;
    document.execCommand = ((command: string) => {
      if (command !== 'copy') return false;
      copied = (document.activeElement as HTMLTextAreaElement | null)?.value ?? '';
      return (window as unknown as { __allowCopy?: boolean }).__allowCopy === true;
    }) as typeof document.execCommand;
  });
  await start(page, { 'ai.enabled': true, 'ai.provider': 'manual' });
  await page.getByTestId('ai-import').locator('textarea[name="notes"]').fill('Halteplatte');

  await page.evaluate(() => ((window as unknown as { __allowCopy: boolean }).__allowCopy = true));
  await page.getByTestId('ai-copy-prompt').click();
  await expect(page.getByTestId('ai-copy-prompt')).toHaveText('Kopiert');
  expect(await page.evaluate(() => (window as unknown as { __copied: () => string }).__copied())).toContain('Halteplatte');

  await page.evaluate(() => ((window as unknown as { __allowCopy: boolean }).__allowCopy = false));
  await page.getByTestId('ai-copy-prompt').click();
  await expect(page.getByTestId('ai-copy-failed')).toBeVisible();
  await expect(page.getByTestId('ai-prompt')).toBeVisible();
  await expect(page.getByTestId('ai-prompt')).toBeFocused();
});
