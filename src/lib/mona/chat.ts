/** Shapes shared by the Ask Monelle server route and page. No secrets, no I/O. */
import type Anthropic from '@anthropic-ai/sdk'
import { z } from 'zod'
import type { Proposal } from './tools'

/** What the chat screen shows, in order. The exact API history is stored separately. */
export type DisplayItem = { kind: 'user'; text: string } | { kind: 'assistant'; text: string; example?: boolean } | { kind: 'card'; id: string } | { kind: 'notice'; text: string }

/** One line of the streamed response (newline-delimited JSON). */
export type StreamEvent =
  | { t: 'thread'; id: string }
  | { t: 'text'; d: string }
  | { t: 'card'; proposal: Proposal }
  | { t: 'notice'; text: string }
  | { t: 'error'; text: string; limit?: boolean }
  | { t: 'done' }

export const ChatRequest = z.object({
  threadId: z.uuid().nullable(),
  message: z.string().trim().min(1, 'Type a message.').max(2000, 'That message is a little long. Please keep it under 2,000 characters.'),
  /** Her local date, so "today" matches her clock. Checked against the server's. */
  today: z.iso.date(),
})
export type ChatRequest = z.infer<typeof ChatRequest>

/** Long conversations get slower and cost more; past this, suggest a fresh one. */
export const MAX_TURNS_PER_THREAD = 40

type Block = Anthropic.Beta.BetaContentBlock

/**
 * The assistant content to keep in history. After a mid-output fallback (another
 * model took over because the main model declined), thinking and tool_use blocks before the
 * last fallback block must be left out; the fallback block itself stays in place.
 */
export function echoForHistory(content: readonly Block[]): Block[] {
  const last = content.map((b) => b.type).lastIndexOf('fallback')
  if (last < 0) return [...content]
  return content.filter((b, i) => i >= last || !['thinking', 'redacted_thinking', 'tool_use', 'server_tool_use'].includes(b.type))
}

/** Tool results for tool calls that will not run, so the history stays valid. */
export function skippedToolResults(content: readonly Block[], reason: string): Anthropic.Beta.BetaToolResultBlockParam[] {
  return content
    .filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === 'tool_use')
    .map((b) => ({ type: 'tool_result', tool_use_id: b.id, is_error: true, content: reason }))
}

/** Server date check: her date may differ from UTC by a day either way. */
export function plausibleToday(today: string, now = new Date()): boolean {
  const t = Date.parse(`${today}T12:00:00Z`)
  return Number.isFinite(t) && Math.abs(t - now.getTime()) < 40 * 3_600_000
}
