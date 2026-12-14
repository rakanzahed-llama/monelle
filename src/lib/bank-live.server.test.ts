import { beforeEach, describe, expect, it, vi } from 'vitest'
import { revokeAllLiveBanks } from './bank-live.server'

const m = vi.hoisted(() => ({ disconnect: vi.fn(), logged: vi.fn(), tables: {} as Record<string, { data: unknown; error: unknown }>, on: true }))
vi.mock('./plaid.server', () => ({ ProviderNotReady: class extends Error {}, plaidProvider: { id: 'plaid', configured: () => m.on, disconnect: m.disconnect } }))
vi.mock('./errors.server', () => ({ logServerError: m.logged }))
vi.mock('./supabase/service.server', () => ({
  getServiceSupabase: () => ({
    from: (t: string) => {
      const q = { select: () => q, eq: () => q, neq: () => q, then: (ok: (x: unknown) => void) => ok(m.tables[t]) }
      return q
    },
  }),
}))

beforeEach(() => {
  vi.clearAllMocks()
  m.on = true
  m.tables = {
    bank_connections: { data: [{ id: '1', provider: 'plaid', institution: 'Chase' }, { id: '2', provider: 'plaid', institution: 'Ally' }], error: null },
    bank_connection_secrets: { data: [{ connection_id: '1', access_token: 'a' }, { connection_id: '2', access_token: 'b' }], error: null },
  }
})

describe('stopping her banks before her account is deleted', () => {
  it('names only the banks that may still be sharing', async () => {
    m.disconnect.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('down'))
    expect(await revokeAllLiveBanks('u')).toEqual(['Ally'])
    expect(m.logged).toHaveBeenCalledOnce()
  })
  it('none left when every bank confirmed', async () => expect(await revokeAllLiveBanks('u')).toEqual([]))
  it('a missing Plaid setting isn’t mistaken for disconnected', async () => {
    m.on = false
    expect(await revokeAllLiveBanks('u')).toEqual(['Chase', 'Ally'])
  })
  it('a failed look-up stops the deletion', async () => {
    m.tables.bank_connections = { data: null, error: { code: '57014' } }
    await expect(revokeAllLiveBanks('u')).rejects.toMatchObject({ code: '57014' })
  })
})
