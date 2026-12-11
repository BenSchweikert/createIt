import { z } from 'zod';
import { AiError, userText, type PlanRequest } from './ai';
import { planSchema, type Plan } from './plan';
import { SYSTEM_PROMPT } from './prompt';

/** JSON schema of the plan, without $refs and with anyOf (understood by more grammar converters). */
export function planJsonSchema(): Record<string, unknown> {
  const schema = z.toJSONSchema(planSchema, { target: 'draft-7' }) as Record<string, unknown>;
  delete schema.$schema;
  return JSON.parse(JSON.stringify(schema).replaceAll('"oneOf":', '"anyOf":')) as Record<string, unknown>;
}

/** The plan object from a model answer: tolerates code fences and leading reasoning. */
export function parsePlan(text: string): Plan {
  const cleaned = text.replace(/<think>[\s\S]*?<\/think>/g, '').trim();
  const fenced = /```(?:json)?\s*([\s\S]*?)```/.exec(cleaned)?.[1];
  const candidate = fenced ?? cleaned.slice(cleaned.indexOf('{'), cleaned.lastIndexOf('}') + 1);
  let json: unknown;
  try {
    json = JSON.parse(candidate);
  } catch {
    throw new AiError('invalid', 'The answer contained no JSON build plan.');
  }
  const result = planSchema.safeParse(json);
  if (!result.success) {
    const issue = result.error.issues[0]!;
    throw new AiError('invalid', `${issue.path.join('.')}: ${issue.message}`);
  }
  return result.data;
}

/**
 * One text to paste into a chat (claude.ai with a Pro or Max plan, or any other chat):
 * instructions, the user's notes and the schema. The files are attached there by hand.
 */
export function manualPrompt(request: PlanRequest): string {
  return [
    SYSTEM_PROMPT,
    'The drawings, PDFs or photos of the part are attached to this message.',
    userText(request),
    `Answer with exactly one JSON object in a \`\`\`json code block, matching this JSON schema:\n${JSON.stringify(planJsonSchema())}`,
  ].join('\n\n');
}
