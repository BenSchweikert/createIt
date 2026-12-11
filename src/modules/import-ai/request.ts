import type { AiSettings, PlanRequest } from './ai';
import type { Plan } from './plan';

/** Asks the configured provider for a build plan; the clients are loaded on first use. */
export async function requestPlan(request: PlanRequest, settings: AiSettings, signal: AbortSignal): Promise<Plan> {
  if (settings.provider === 'openai') {
    const { requestPlanOpenAi } = await import('./openai');
    return requestPlanOpenAi(request, settings.openai, signal);
  }
  const { requestPlanAnthropic } = await import('./claude');
  return requestPlanAnthropic(request, settings.anthropic, signal);
}
