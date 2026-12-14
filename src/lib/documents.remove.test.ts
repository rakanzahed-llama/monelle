import { beforeEach, describe, expect, it, vi } from 'vitest'
import { addDocument, deleteDocument, type DocumentMeta } from './documents'
import type { Supabase } from './supabase/client'

const reported = vi.hoisted(() => vi.fn())
vi.mock('./report-failure', () => ({ reportFailure: reported }))
beforeEach(() => reported.mockClear())

const broken = { code: '57014', message: 'no' }
const turns = (...xs: unknown[]) => vi.fn<(...args: unknown[]) => Promise<unknown>>(async () => ({ data: [], error: xs.shift() ?? null }))

function fakeDb({ upload = null, remove = turns(), row = turns() }: { upload?: unknown; remove?: ReturnType<typeof turns>; row?: ReturnType<typeof turns> }) {
  const db = {
    storage: { from: () => ({ upload: async () => ({ error: upload }), remove }) },
    from: () => ({ insert: () => ({ select: () => ({ single: row }) }), delete: () => ({ eq: row }) }),
  }
  return { db: db as unknown as Supabase, remove, row }
}
const file = new File(['x'], 'a.pdf', { type: 'application/pdf' })
const meta = { title: 'A', kind: 'letter' } as unknown as DocumentMeta

describe('a document that only half worked', () => {
  it('a file whose details weren’t saved is taken back, with one more try', async () => {
    const f = fakeDb({ remove: turns(broken), row: turns(broken) })
    await expect(addDocument(f.db, 'u', file, meta)).rejects.toBe(broken)
    expect(f.remove).toHaveBeenCalledTimes(2)
    expect(reported).not.toHaveBeenCalled()
  })

  it('if it can’t be taken back, whoever runs Monelle is told', async () => {
    await expect(addDocument(fakeDb({ remove: turns(broken, broken), row: turns(broken) }).db, 'u', file, meta)).rejects.toBe(broken)
    expect(reported).toHaveBeenCalledWith('documents', { code: 'file_left_behind' })
  })

  it('an upload with no answer is taken back too', async () => {
    const f = fakeDb({ upload: new TypeError('Failed to fetch') })
    await expect(addDocument(f.db, 'u', file, meta)).rejects.toThrow('Failed to fetch')
    expect(f.remove).toHaveBeenCalledOnce()
  })

  it('deleting says so when only the file went', async () => {
    const doc = { id: 'd', storage_path: 'u/d.pdf' }
    await expect(deleteDocument(fakeDb({ row: turns(broken) }).db, doc)).resolves.toBeUndefined()
    await expect(deleteDocument(fakeDb({ row: turns(broken, broken) }).db, doc)).rejects.toMatchObject({ code: 'half_deleted' })
    const f = fakeDb({ remove: turns(broken) })
    await expect(deleteDocument(f.db, doc)).rejects.toBe(broken)
    expect(f.row).not.toHaveBeenCalled()
  })
})
