import { describe, expect, it, vi } from 'vitest'
import type Anthropic from '@anthropic-ai/sdk'
import type { Supabase } from '../supabase/client'
import { runDocumentTool } from './documents.server'

const DOC_ID = '0f8fad5b-d9cb-469f-a165-70867728950e'

/** A stand-in for her Supabase session: one document and its file. */
function fakeDb(row: Record<string, unknown> | null) {
  const chain = {
    select: () => chain,
    eq: () => chain,
    order: () => chain,
    limit: async () => ({ data: row ? [{ id: DOC_ID, title: row.title, kind: 'agreement', document_date: '2026-07-01', created_at: '2026-11-01T00:00:00Z', note: null }] : [], error: null }),
    maybeSingle: async () => ({ data: row, error: null }),
  }
  return {
    from: () => chain,
    storage: { from: () => ({ download: async () => ({ data: new Blob(['%PDF-1.4 test']), error: null }) }) },
  } as unknown as Supabase
}

function fakeClient(answer = 'It says “school fees are split 50/50” (page 3).') {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- typed so the test can read the request back
  const create = vi.fn(async (_params: unknown) => ({ content: [{ type: 'text', text: answer }], usage: { input_tokens: 1500, output_tokens: 40 } }))
  return { client: { messages: { create } } as unknown as Anthropic, create }
}

const row = { title: 'Temporary agreement', storage_path: `u/${DOC_ID}.pdf`, mime_type: 'application/pdf' }

describe('Ask Monelle reading documents', () => {
  it('lists her documents without reading them', async () => {
    const { client, create } = fakeClient()
    const out = await runDocumentTool('list_documents', {}, { db: fakeDb(row), userId: 'u', plus: false, client })
    expect(out.result).toEqual([{ id: DOC_ID, name: 'Temporary agreement', type: 'Agreement', dated: '2026-07-01', added: '2026-11-01', note: null }])
    expect(create).not.toHaveBeenCalled()
  })

  it('reading a document is Monelle Plus only', async () => {
    const { client, create } = fakeClient()
    const out = await runDocumentTool('ask_document', { document_id: DOC_ID, question: 'School fees?' }, { db: fakeDb(row), userId: 'u', plus: false, client })
    expect(JSON.stringify(out.result)).toContain('Monelle Plus')
    expect(create).not.toHaveBeenCalled()
  })

  it('sends the file in a separate request and returns only the answer', async () => {
    const { client, create } = fakeClient()
    const out = await runDocumentTool('ask_document', { document_id: DOC_ID, question: 'What about school fees?' }, { db: fakeDb(row), userId: 'u', plus: true, client })
    expect(out.result).toEqual({ document: 'Temporary agreement', answer: 'It says “school fees are split 50/50” (page 3).' })
    expect(out.usage).toMatchObject({ input: 1500, output: 40 })
    const call = create.mock.calls[0]![0] as unknown as { messages: { content: { type: string }[] }[]; system: string }
    expect(call.messages[0]!.content.map((b) => b.type)).toEqual(['document', 'text'])
    expect(call.system).toContain('not legal advice')
    // The file never comes back into the conversation.
    expect(JSON.stringify(out.result)).not.toContain('PDF')
  })

  it('refuses ids that aren’t hers or aren’t ids', async () => {
    const { client, create } = fakeClient()
    expect(JSON.stringify((await runDocumentTool('ask_document', { document_id: 'x', question: 'q' }, { db: fakeDb(row), userId: 'u', plus: true, client })).result)).toContain('Invalid input')
    expect(JSON.stringify((await runDocumentTool('ask_document', { document_id: DOC_ID, question: 'q' }, { db: fakeDb(null), userId: 'u', plus: true, client })).result)).toContain('wasn’t found')
    expect(create).not.toHaveBeenCalled()
  })
})
