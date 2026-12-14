import Anthropic from '@anthropic-ai/sdk'
import { z } from 'zod'
import { kindLabel } from '../documents'
import { logServerError } from '../errors.server'
import { errorCode } from '../failures'
import type { Supabase } from '../supabase/client'
import { MODEL, emptyUsage, usageFrom, type TokenUsage } from './usage'

const Ask = z.object({ document_id: z.uuid(), question: z.string().trim().min(1).max(500) })

/**
 * Reads one document for Ask Monelle. It runs as a separate request, so the file itself is
 * never added to (or saved with) her conversation: only the short answer is.
 */
const DOCUMENT_PROMPT = `You read one document for Monelle, a money app for women managing on their own after a separation or other big change. Answer her question using only this document.

- Quote the exact words that matter, briefly, in quotation marks. For a PDF, say which page.
- If the document doesn't say, say so plainly. Never guess or fill gaps.
- Explain in plain words, without legal or financial jargon. Under 150 words.
- You report what it says, not legal advice. If her question is about what it means for her rights or what she should do, say a lawyer or legal aid service can advise.
- Never repeat full account, card or ID numbers: give only the last 4 digits.`

export interface DocToolContext {
  db: Supabase
  userId: string
  plus: boolean
  client: Anthropic
  signal?: AbortSignal
}

export async function runDocumentTool(name: string, input: unknown, ctx: DocToolContext): Promise<{ result: unknown; usage: TokenUsage }> {
  const none = { usage: emptyUsage() }
  if (name === 'list_documents') {
    const { data, error } = await ctx.db.from('documents').select('id, title, kind, document_date, created_at, note').eq('user_id', ctx.userId).order('created_at', { ascending: false }).limit(50)
    if (error) return { result: { error: 'Couldn’t load her documents.' }, ...none }
    return { result: data.map((d) => ({ id: d.id, name: d.title, type: kindLabel(d.kind), dated: d.document_date, added: d.created_at.slice(0, 10), note: d.note })), ...none }
  }

  if (!ctx.plus) return { result: { error: 'Reading documents is part of Monelle Plus. She can still open her documents on the Documents page.' }, ...none }
  const parsed = Ask.safeParse(input ?? {})
  if (!parsed.success) return { result: { error: 'Invalid input: document_id must be an id from list_documents, and question is required.' }, ...none }
  const doc = await ctx.db.from('documents').select('title, storage_path, mime_type').eq('id', parsed.data.document_id).eq('user_id', ctx.userId).maybeSingle()
  if (doc.error || !doc.data) return { result: { error: 'That document wasn’t found. Use list_documents for the ids.' }, ...none }
  const file = await ctx.db.storage.from('documents').download(doc.data.storage_path)
  if (file.error) await logServerError('ask-document', new Error(`file not opened (${errorCode(file.error)})`), ctx.userId)
  if (file.error || !file.data) return { result: { error: 'Couldn’t open that document right now.' }, ...none }

  const data = Buffer.from(await file.data.arrayBuffer()).toString('base64')
  const block: Anthropic.ContentBlockParam =
    doc.data.mime_type === 'application/pdf'
      ? { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data } }
      : { type: 'image', source: { type: 'base64', media_type: doc.data.mime_type as 'image/jpeg' | 'image/png' | 'image/webp', data } }
  try {
    const msg = await ctx.client.messages.create(
      {
        model: MODEL,
        max_tokens: 1200,
        system: DOCUMENT_PROMPT,
        messages: [{ role: 'user', content: [block, { type: 'text', text: `Her question: ${parsed.data.question}` }] }],
      },
      { signal: ctx.signal },
    )
    const answer = msg.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('\n').trim()
    return { result: { document: doc.data.title, answer: answer || 'The document didn’t give an answer to that.' }, usage: usageFrom(msg.usage) }
  } catch (e) {
    // Refused as unreadable is about the file. Anything else, unless she tapped Stop, is on our side.
    if (!ctx.signal?.aborted && !(e instanceof Anthropic.BadRequestError)) {
      await logServerError('ask-document', new Error(`not read (${errorCode(e)})`), ctx.userId)
      return { result: { error: 'Couldn’t read that document right now because of a problem on Monelle’s side. She can try again in a few minutes.' }, ...none }
    }
    // Too long, unreadable : say so rather than guessing.
    return { result: { error: 'Couldn’t read that document. It may be too long (over 100 pages) or a scan that’s hard to read.' }, ...none }
  }
}
