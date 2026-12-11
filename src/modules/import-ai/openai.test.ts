import { afterEach, describe, expect, it, vi } from 'vitest';
import { AiError } from './ai';
import { listModels, requestPlanOpenAi } from './openai';
import { manualPrompt, parsePlan, planJsonSchema } from './parse';
import type { Plan } from './plan';

const PLAN: Plan = {
  summary: 'Würfel',
  parameters: [{ name: 'a', value: 20, unit: 'mm', comment: '' }],
  steps: [
    {
      type: 'extrude',
      name: 'Würfel',
      plane: { base: 'xy', offset: 0 },
      profile: { kind: 'rectangle', center: { x: 0, y: 0 }, width: 'a', height: 'a' },
      distance: 'a',
      direction: 'normal',
      operation: 'newBody',
    },
  ],
  assumptions: [],
};

const request = { files: [{ name: 'f.png', mediaType: 'image/png' as const, data: 'AAAA' }], notes: 'Würfel', reference: '', language: 'German', existingParameters: [] };
const settings = { endpoint: 'http://localhost:8080/v1/', model: '', apiKey: '' };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const answer = (content: string, finish = 'stop') => json({ choices: [{ message: { role: 'assistant', content }, finish_reason: finish }] });

afterEach(() => vi.unstubAllGlobals());

describe('plan from text', () => {
  it('reads plain JSON, code fences and answers with reasoning before', () => {
    expect(parsePlan(JSON.stringify(PLAN))).toEqual(PLAN);
    expect(parsePlan('Hier ist der Plan:\n```json\n' + JSON.stringify(PLAN) + '\n```')).toEqual(PLAN);
    expect(parsePlan('<think>erst überlegen {x}</think>\n' + JSON.stringify(PLAN))).toEqual(PLAN);
  });
  it('rejects text without a valid plan, naming the field', () => {
    expect(() => parsePlan('keine Ahnung')).toThrow(AiError);
    expect(() => parsePlan(JSON.stringify({ ...PLAN, steps: [{ type: 'loft' }] }))).toThrow(/steps/);
  });
  it('manual prompt for a chat contains instructions, notes and the schema', () => {
    const text = manualPrompt(request);
    expect(text).toContain('build plan for createIt');
    expect(text).toContain('Würfel');
    expect(text).toContain('"steps"');
  });
  it('schema for grammar-based servers has no $refs and no oneOf', () => {
    const text = JSON.stringify(planJsonSchema());
    expect(text).not.toContain('$ref');
    expect(text).not.toContain('oneOf');
    expect(text).toContain('anyOf');
  });
});

describe('OpenAI-compatible server', () => {
  it('lists models of OpenAI and Ollama style servers', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json({ data: [{ id: 'qwen-vl' }], models: [{ model: 'qwen-vl' }, { name: 'llava' }] })));
    expect(await listModels(settings)).toEqual(['qwen-vl', 'llava']);
  });

  it('sends images as data URLs with a json_schema response format, using the first model', async () => {
    const calls: { url: string; body?: Record<string, unknown> }[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        calls.push({ url, body: init?.body ? JSON.parse(String(init.body)) : undefined });
        return url.endsWith('/models') ? json({ data: [{ id: 'qwen-vl' }] }) : answer(JSON.stringify(PLAN));
      }),
    );
    expect(await requestPlanOpenAi(request, settings, new AbortController().signal)).toEqual(PLAN);
    expect(calls.map((c) => c.url)).toEqual(['http://localhost:8080/v1/models', 'http://localhost:8080/v1/chat/completions']);
    const body = calls[1]!.body as { model: string; response_format: { type: string }; messages: { role: string; content: unknown }[] };
    expect(body.model).toBe('qwen-vl');
    expect(body.response_format.type).toBe('json_schema');
    expect(body.messages[1]!.content).toEqual([
      { type: 'image_url', image_url: { url: 'data:image/png;base64,AAAA' } },
      expect.objectContaining({ type: 'text' }),
    ]);
  });

  it('asks again with the schema in the prompt when the server rejects response_format', async () => {
    const bodies: Record<string, unknown>[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init?: RequestInit) => {
        const body = JSON.parse(String(init!.body)) as Record<string, unknown>;
        bodies.push(body);
        return body.response_format ? json({ error: { message: 'response_format not supported' } }, 400) : answer('```json\n' + JSON.stringify(PLAN) + '\n```');
      }),
    );
    expect(await requestPlanOpenAi(request, { ...settings, model: 'm', apiKey: 'k' }, new AbortController().signal)).toEqual(PLAN);
    expect(bodies).toHaveLength(2);
    expect(JSON.stringify(bodies[1]!.messages)).toContain('JSON schema');
  });

  it('maps errors: unreachable, rejected key, cut-off answer', async () => {
    const signal = new AbortController().signal;
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))));
    await expect(requestPlanOpenAi(request, { ...settings, model: 'm' }, signal)).rejects.toMatchObject({ code: 'network' });
    vi.stubGlobal('fetch', vi.fn(async () => json({ error: 'invalid api key' }, 401)));
    await expect(requestPlanOpenAi(request, { ...settings, model: 'm' }, signal)).rejects.toMatchObject({ code: 'auth' });
    vi.stubGlobal('fetch', vi.fn(async () => answer('{"summary": "abgeschn', 'length')));
    await expect(requestPlanOpenAi(request, { ...settings, model: 'm' }, signal)).rejects.toMatchObject({ code: 'truncated' });
  });
});
