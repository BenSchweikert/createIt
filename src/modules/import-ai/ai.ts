/**
 * Where the build plan comes from: Anthropic's API, any OpenAI-compatible server (local
 * models), or by hand through a chat such as claude.ai (Pro/Max plans have no API access).
 */
export type Provider = 'anthropic' | 'openai' | 'manual';

export interface AnthropicSettings {
  apiKey: string;
  model: string;
  effort: 'low' | 'medium' | 'high' | 'xhigh' | 'max';
  /** Empty: api.anthropic.com. Otherwise a proxy that speaks the Messages API. */
  endpoint: string;
}

export interface OpenAiSettings {
  /** Base URL including /v1, e.g. http://localhost:8080/v1 (llama-server) or http://localhost:11434/v1 (Ollama). */
  endpoint: string;
  /** Empty: the first model the server lists. */
  model: string;
  /** Optional; most local servers need none. */
  apiKey: string;
}

export type AiSettings = { provider: 'anthropic'; anthropic: AnthropicSettings } | { provider: 'openai'; openai: OpenAiSettings };

export interface Upload {
  name: string;
  mediaType: 'application/pdf' | 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif';
  /** Base64 without a data: prefix. */
  data: string;
}

export interface PlanRequest {
  files: Upload[];
  notes: string;
  /** For photos: a known dimension to scale by, e.g. "the plate is 80 mm wide". */
  reference: string;
  /** Language for names, comments and assumptions ("German", "English"). */
  language: string;
  /** Existing user parameter names, so the plan does not reuse them for other things. */
  existingParameters: string[];
}

export class AiError extends Error {
  constructor(
    readonly code: 'auth' | 'rateLimit' | 'refusal' | 'truncated' | 'invalid' | 'network' | 'api' | 'aborted',
    message: string,
  ) {
    super(message);
  }
}

/** The user's part of the request, the same for every provider. */
export function userText(request: PlanRequest): string {
  return [
    `Language for summary, step names, parameter comments and assumptions: ${request.language}.`,
    request.notes.trim() ? `Notes from the user:\n${request.notes.trim()}` : 'No notes from the user.',
    request.reference.trim() ? `Known dimension for scale: ${request.reference.trim()}` : '',
    request.existingParameters.length > 0
      ? `The part already has these user parameters; do not define parameters with these names: ${request.existingParameters.join(', ')}`
      : '',
    'Create the build plan.',
  ]
    .filter(Boolean)
    .join('\n\n');
}
