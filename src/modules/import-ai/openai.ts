import { AiError, userText, type OpenAiSettings, type PlanRequest, type Upload } from './ai';
import { pdfToImages } from './pdf';
import { parsePlan, planJsonSchema } from './parse';
import type { Plan } from './plan';
import { SYSTEM_PROMPT } from './prompt';

/**
 * Build plan from an OpenAI-compatible chat completions endpoint: llama.cpp's
 * llama-server, Ollama, LM Studio, vLLM … usually a local model. Images go as data URLs,
 * PDFs are rendered to images first. The model needs vision support (e.g. llama-server
 * with --mmproj). Structured output via response_format json_schema; servers that
 * reject it are asked again with the schema in the prompt.
 */

const trimSlash = (url: string) => url.trim().replace(/\/+$/, '');

function headers(settings: OpenAiSettings): Record<string, string> {
  return { 'content-type': 'application/json', ...(settings.apiKey ? { authorization: `Bearer ${settings.apiKey}` } : {}) };
}

async function call(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, init);
  } catch (error) {
    if (init.signal?.aborted) throw new AiError('aborted', 'Cancelled');
    // A TypeError here means the server is not reachable or blocks the browser (CORS).
    throw new AiError('network', `${url}: ${(error as Error).message}`);
  }
}

async function failure(response: Response): Promise<AiError> {
  let detail = '';
  try {
    const body = (await response.json()) as { error?: { message?: string } | string };
    detail = typeof body.error === 'string' ? body.error : (body.error?.message ?? '');
  } catch {
    // no JSON body
  }
  const message = `${response.status} ${detail || response.statusText}`.trim();
  if (response.status === 401 || response.status === 403) return new AiError('auth', message);
  if (response.status === 429) return new AiError('rateLimit', message);
  return new AiError('api', message);
}

/** Models the server offers (GET /models), for the model picker. */
export async function listModels(settings: OpenAiSettings, signal?: AbortSignal): Promise<string[]> {
  const response = await call(`${trimSlash(settings.endpoint)}/models`, { headers: headers(settings), signal });
  if (!response.ok) throw await failure(response);
  const body = (await response.json()) as { data?: { id: string }[]; models?: { name?: string; model?: string }[] };
  return [...(body.data?.map((m) => m.id) ?? []), ...(body.models?.map((m) => m.model ?? m.name ?? '') ?? [])].filter(
    (id, i, all) => id && all.indexOf(id) === i,
  );
}

export async function requestPlanOpenAi(request: PlanRequest, settings: OpenAiSettings, signal: AbortSignal): Promise<Plan> {
  if (!settings.endpoint.trim()) throw new AiError('api', 'No server address configured.');
  const model = settings.model.trim() || (await listModels(settings, signal))[0];
  if (!model) throw new AiError('api', 'The server lists no model.');

  const images: Upload[] = [];
  for (const file of request.files) images.push(...(file.mediaType === 'application/pdf' ? await pdfToImages(file) : [file]));
  const user = [
    ...images.map((image) => ({ type: 'image_url', image_url: { url: `data:${image.mediaType};base64,${image.data}` } })),
    { type: 'text', text: userText(request) },
  ];
  const schema = planJsonSchema();

  const ask = async (structured: boolean): Promise<Response> =>
    call(`${trimSlash(settings.endpoint)}/chat/completions`, {
      method: 'POST',
      headers: headers(settings),
      signal,
      body: JSON.stringify({
        model,
        stream: false,
        messages: [
          {
            role: 'system',
            content: structured
              ? SYSTEM_PROMPT
              : `${SYSTEM_PROMPT}\n\nAnswer with one JSON object only, no other text, matching this JSON schema:\n${JSON.stringify(schema)}`,
          },
          { role: 'user', content: user },
        ],
        ...(structured ? { response_format: { type: 'json_schema', json_schema: { name: 'build_plan', strict: true, schema } } } : {}),
      }),
    });

  let response = await ask(true);
  // Some servers do not support response_format json_schema: ask again without it.
  if (response.status === 400 || response.status === 422) response = await ask(false);
  if (!response.ok) throw await failure(response);
  const body = (await response.json()) as { choices?: { message?: { content?: string | null }; finish_reason?: string }[] };
  const choice = body.choices?.[0];
  if (choice?.finish_reason === 'length') throw new AiError('truncated', 'The answer was cut off (context or token limit of the server).');
  const content = choice?.message?.content;
  if (!content) throw new AiError('invalid', 'The answer was empty.');
  return parsePlan(content);
}
