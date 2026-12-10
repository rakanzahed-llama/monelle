import Anthropic from '@anthropic-ai/sdk'
import { createFileRoute } from '@tanstack/react-router'
import { fetchHousehold } from '~/lib/household-data'
import { longDate } from '~/lib/dates'
import { ChatRequest, MAX_TURNS_PER_THREAD, echoForHistory, plausibleToday, skippedToolResults, type DisplayItem, type StreamEvent } from '~/lib/mona/chat'
import { SYSTEM_PROMPT, turnContext } from '~/lib/mona/prompt'
import { DOCUMENT_TOOLS, TOOLS, ToolInputError, coveredBy, outcomeNote, runTool, type Proposal } from '~/lib/mona/tools'
import { runDocumentTool } from '~/lib/mona/documents.server'
import { LIMIT_MESSAGE, MODEL, addUsage, costUsd, emptyUsage, usageFrom } from '~/lib/mona/usage'
import { isPlusUser, overLimit } from '~/lib/mona/limits'
import { serverEnv } from '~/lib/server-env.server'
import { getServerSupabase } from '~/lib/supabase/supabase.server'
import { getServiceSupabase } from '~/lib/supabase/service.server'
import { verifiedUserId } from '~/lib/mfa.server'
import { logServerError } from '~/lib/errors.server'
import type { Json } from '~/lib/supabase/database.types'

const MAX_TOOL_ROUNDS = 6

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

/** Her Ask Monelle limits: free, or with Monelle Plus. */
const limitsFor = (plus: boolean) => {
  const env = serverEnv()
  return { perMinute: env.MONA_AI_PER_MINUTE, perMonth: plus ? env.MONA_PLUS_PER_MONTH : env.MONA_AI_PER_MONTH, costCap: plus ? env.MONA_PLUS_MONTHLY_CAP_USD : env.MONA_AI_MONTHLY_CAP_USD }
}

function friendlyError(err: unknown): string {
  if (err instanceof Anthropic.RateLimitError || err instanceof Anthropic.InternalServerError) return 'I’m getting a lot of questions right now. Give me a moment and try again.'
  if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) return 'Ask Monelle isn’t available right now. Your numbers are all still on the other pages.'
  if (err instanceof Anthropic.APIConnectionError) return 'I couldn’t reach my helper just now. Please check your connection and try again.'
  return 'Something went wrong on my side. Please try again.'
}

/**
 * Ask Monelle: streams her answer as newline-delimited JSON. The Anthropic key and the
 * model call stay on the server. Write tools only create cards; nothing is saved
 * until she taps Confirm.
 */
export const Route = createFileRoute('/api/mona')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const db = getServerSupabase()
        // Signed in, with any second step done (Ask Monelle's usage log is written with the service role).
        const userId = await verifiedUserId(db)
        if (!userId) return json(401, { error: 'Please sign in again.' })

        let body: ChatRequest
        try {
          const parsed = ChatRequest.safeParse(await request.json())
          if (!parsed.success) return json(400, { error: parsed.error.issues[0]?.message ?? 'Invalid request.' })
          body = parsed.data
        } catch {
          return json(400, { error: 'Invalid request.' })
        }
        if (!plausibleToday(body.today)) return json(400, { error: 'Your device’s date looks off. Please check it and try again.' })

        let env
        try {
          env = serverEnv()
          if (!env.ANTHROPIC_API_KEY) throw new Error('missing key')
        } catch {
          console.error('Ask Monelle: server environment is not configured')
          return json(503, { error: 'Ask Monelle isn’t set up yet.' })
        }

        const service = getServiceSupabase()
        const plus = await isPlusUser(service, userId)
        const limit = await overLimit(service, userId, limitsFor(plus))
        if (limit) return json(429, { error: LIMIT_MESSAGE[limit] + (plus || limit === 'per_minute' ? '' : ` Monelle Plus gives you ${limitsFor(true).perMonth} a month.`), limit: true })

        // Load or start her thread (Row-Level Security keeps it hers).
        let thread: { id: string; messages: Anthropic.Beta.BetaMessageParam[]; display: DisplayItem[]; proposals: Record<string, Proposal> }
        if (body.threadId) {
          const t = await db.from('chat_threads').select('id, messages, display, proposals').eq('id', body.threadId).maybeSingle()
          if (t.error || !t.data) return json(404, { error: 'That conversation wasn’t found. Start a new one.' })
          thread = {
            id: t.data.id,
            messages: t.data.messages as unknown as Anthropic.Beta.BetaMessageParam[],
            display: t.data.display as unknown as DisplayItem[],
            proposals: t.data.proposals as unknown as Record<string, Proposal>,
          }
        } else {
          const t = await db.from('chat_threads').insert({ title: body.message.slice(0, 80) }).select('id').single()
          if (t.error) return json(500, { error: 'Couldn’t start a conversation. Please try again.' })
          thread = { id: t.data.id, messages: [], display: [], proposals: {} }
        }
        if (thread.display.filter((x) => x.kind === 'user').length >= MAX_TURNS_PER_THREAD)
          return json(409, { error: 'This conversation is getting long. Start a new one and I’ll pick up from your current numbers.' })

        const household = await fetchHousehold(db, userId, body.today)
        const usageRow = await getServiceSupabase().from('ai_usage').insert({ user_id: userId, model: MODEL }).select('id').single()
        if (usageRow.error) return json(500, { error: 'Something went wrong on my side. Please try again.' })

        // What she decided on earlier cards, told to Monelle once.
        const decided = Object.values(thread.proposals).filter((p) => p.status !== 'pending' && !p.noted)
        const notes = decided.map(outcomeNote).filter((x): x is string => !!x)
        const newProposals: Record<string, Proposal> = Object.fromEntries(decided.map((p) => [p.id, { ...p, noted: true }]))

        const messages: Anthropic.Beta.BetaMessageParam[] = [
          ...thread.messages,
          { role: 'user', content: body.message },
          { role: 'system', content: turnContext(household.profile.first_name, longDate(body.today), body.today, notes) },
        ]
        const display: DisplayItem[] = [...thread.display, { kind: 'user', text: body.message }]
        const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY })
        const encoder = new TextEncoder()

        const stream = new ReadableStream<Uint8Array>({
          async start(controller) {
            const send = (e: StreamEvent) => controller.enqueue(encoder.encode(`${JSON.stringify(e)}\n`))
            let usage = emptyUsage()
            let model = MODEL
            let ok = false
            send({ t: 'thread', id: thread.id })
            try {
              for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
                let text = ''
                const s = client.beta.messages.stream(
                  {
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
                  },
                  { signal: request.signal },
                )
                s.on('text', (d) => {
                  text += d
                  send({ t: 'text', d })
                })
                const msg = await s.finalMessage()
                usage = addUsage(usage, usageFrom(msg.usage))
                model = msg.model
                if (text.trim()) display.push({ kind: 'assistant', text })
                messages.push({ role: 'assistant', content: echoForHistory(msg.content) })

                const toolUses = msg.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === 'tool_use')
                if (msg.stop_reason === 'refusal') {
                  if (toolUses.length) messages.push({ role: 'user', content: skippedToolResults(msg.content, 'Not run.') })
                  const notice = 'I can’t help with that one. For anything about your budget, bills or spending, I’m here.'
                  display.push({ kind: 'notice', text: notice })
                  send({ t: 'notice', text: notice })
                  break
                }
                if (msg.stop_reason === 'pause_turn') continue
                if (!toolUses.length) break
                if (msg.stop_reason !== 'tool_use') {
                  // Cut off mid tool call (max_tokens): never run a truncated call.
                  messages.push({ role: 'user', content: skippedToolResults(msg.content, 'Not run: the request was cut off.') })
                  break
                }

                const results: Anthropic.Beta.BetaToolResultBlockParam[] = []
                for (const tu of toolUses) {
                  if (DOCUMENT_TOOLS.has(tu.name)) {
                    // Her documents, read with her own session (storage policies apply).
                    const out = await runDocumentTool(tu.name, tu.input, { db, userId, plus, client, signal: request.signal })
                    usage = addUsage(usage, out.usage)
                    results.push({ type: 'tool_result', tool_use_id: tu.id, content: JSON.stringify(out.result) })
                    continue
                  }
                  try {
                    const out = runTool(tu.name, tu.input, household, body.today, () => crypto.randomUUID())
                    const covered = out.proposal && coveredBy(out.proposal, Object.values(newProposals))
                    if (covered) {
                      results.push({ type: 'tool_result', tool_use_id: tu.id, content: JSON.stringify({ status: 'already_on_a_card', proposal_id: covered.id, note: 'The card already shown covers this. No new card was made.' }) })
                      continue
                    }
                    if (out.proposal) {
                      newProposals[out.proposal.id] = out.proposal
                      display.push({ kind: 'card', id: out.proposal.id })
                      send({ t: 'card', proposal: out.proposal })
                    }
                    results.push({ type: 'tool_result', tool_use_id: tu.id, content: JSON.stringify(out.result) })
                  } catch (e) {
                    const message = e instanceof ToolInputError ? e.message : 'The tool failed.'
                    results.push({ type: 'tool_result', tool_use_id: tu.id, is_error: true, content: message })
                  }
                }
                messages.push({ role: 'user', content: results })
              }

              const saved = await db.rpc('save_chat_turn', {
                p_thread: thread.id,
                p_messages: messages as unknown as Json,
                p_display: display as unknown as Json,
                p_proposals: newProposals as unknown as Json,
                p_title: body.message,
              })
              if (saved.error) throw new Error('save failed')
              ok = true
              send({ t: 'done' })
            } catch (err) {
              if (!request.signal.aborted) {
                // Only the error type and status are logged: never her message or the model's reply.
                const what = err instanceof Anthropic.APIError ? new Error(`Anthropic ${err.status} ${err.name}`) : err
                void logServerError('/api/mona', what, userId)
                send({ t: 'error', text: friendlyError(err) })
              }
            } finally {
              await getServiceSupabase()
                .from('ai_usage')
                .update({
                  status: ok ? 'done' : 'failed',
                  model,
                  input_tokens: usage.input,
                  output_tokens: usage.output,
                  cache_read_tokens: usage.cacheRead,
                  cache_write_tokens: usage.cacheWrite,
                  cost_usd: costUsd(usage),
                })
                .eq('id', usageRow.data.id)
              try {
                controller.close()
              } catch {
                /* already closed by a disconnect */
              }
            }
          },
        })

        return new Response(stream, { headers: { 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } })
      },
    },
  },
})
