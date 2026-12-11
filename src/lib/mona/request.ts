import type { BetaMessageParam, BetaMessageStreamParams } from '@anthropic-ai/sdk/resources/beta/messages'
import { SYSTEM_PROMPT } from './prompt'
import { TOOLS } from './tools'
import { MODEL } from './usage'

/**
 * Every setting of an Ask Monelle request, in one place: used by /api/mona and by the saved
 * test questions (evals/mona.eval.ts), so the tests check exactly what she gets.
 */
export function monaRequest(messages: BetaMessageParam[]): BetaMessageStreamParams {
  return {
    model: MODEL,
    max_tokens: 8000,
    betas: ['server-side-fallback-2026-07-01', 'thinking-binding-controls-2026-08-01'],
    fallbacks: 'default',
    // If the prompt or tools changed since an older conversation was saved, its stored
    // reasoning no longer matches; drop it quietly instead of failing the request.
    thinking: { type: 'adaptive', block_binding: { prefix_mismatch_behavior: 'drop_block' } },
    output_config: { effort: 'low' },
    cache_control: { type: 'ephemeral' },
    system: [{ type: 'text', text: SYSTEM_PROMPT }],
    tools: TOOLS,
    messages,
  }
}
