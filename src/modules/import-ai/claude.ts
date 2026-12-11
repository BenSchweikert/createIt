import type { BetaContentBlockParam } from '@anthropic-ai/sdk/resources/beta/messages/messages';
import { AiError, type AnthropicSettings, type PlanRequest, userText } from './ai';
import type { Plan } from './plan';
import { SYSTEM_PROMPT } from './prompt';

/** Models offered in the options (the first is the default); all take effort and structured output. */
export const MODELS = [
  'claude-opus-5-5',
  'claude-fable-5-2',
  'claude-sonnet-5-5',
  'claude-haiku-5-5',
  'claude-opus-5',
  'claude-sonnet-5',
  'claude-opus-4-8',
] as const;

/** Server-side refusal fallback ("default") for the models with safety classifiers; not for Haiku. */
const supportsFallback = (model: string) => /^claude-(fable|opus-5|sonnet-5-5)/.test(model);

/**
 * Asks Claude for a build plan. The request goes straight from the browser to the
 * Messages API with the user's own key (kept only in this browser), or to the
 * configured endpoint. The SDK is loaded on first use, not with the app.
 */
export async function requestPlanAnthropic(request: PlanRequest, settings: AnthropicSettings, signal: AbortSignal): Promise<Plan> {
  const [{ default: Anthropic }, { betaZodOutputFormat }, { planSchema }] = await Promise.all([
    import('@anthropic-ai/sdk'),
    import('@anthropic-ai/sdk/helpers/beta/zod'),
    import('./plan'),
  ]);
  const client = new Anthropic({
    apiKey: settings.apiKey,
    ...(settings.endpoint.trim() ? { baseURL: settings.endpoint.trim() } : {}),
    // The key belongs to the user and never leaves their browser except to the API.
    dangerouslyAllowBrowser: true,
  });

  const content: BetaContentBlockParam[] = [];
  for (const file of request.files) {
    if (file.mediaType === 'application/pdf')
      content.push({ type: 'document', title: file.name, source: { type: 'base64', media_type: 'application/pdf', data: file.data } });
    else content.push({ type: 'image', source: { type: 'base64', media_type: file.mediaType, data: file.data } });
  }
  content.push({ type: 'text', text: userText(request) });

  try {
    const stream = client.beta.messages.stream(
      {
        model: settings.model,
        max_tokens: 64000,
        system: SYSTEM_PROMPT,
        messages: [{ role: 'user', content }],
        output_config: { effort: settings.effort, format: betaZodOutputFormat(planSchema) },
        ...(supportsFallback(settings.model) ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const } : {}),
      },
      { signal },
    );
    const message = await stream.finalMessage();
    if (message.stop_reason === 'refusal')
      throw new AiError('refusal', message.stop_details?.explanation ?? 'Claude declined to answer this request.');
    if (message.stop_reason === 'max_tokens') throw new AiError('truncated', 'The answer was cut off.');
    if (!message.parsed_output) throw new AiError('invalid', 'The answer was not a valid build plan.');
    return message.parsed_output;
  } catch (error) {
    if (error instanceof AiError) throw error;
    if (signal.aborted || error instanceof Anthropic.APIUserAbortError) throw new AiError('aborted', 'Cancelled');
    if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError)
      throw new AiError('auth', error.message);
    if (error instanceof Anthropic.RateLimitError) throw new AiError('rateLimit', error.message);
    if (error instanceof Anthropic.APIConnectionError) throw new AiError('network', error.message);
    if (error instanceof Anthropic.APIError) throw new AiError('api', `${error.status ?? ''} ${error.message}`.trim());
    throw new AiError('invalid', (error as Error).message);
  }
}
