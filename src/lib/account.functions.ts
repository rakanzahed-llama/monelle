import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import { getServerSupabase } from '~/lib/supabase/supabase.server'
import { getServiceSupabase } from '~/lib/supabase/service.server'
import { verifiedUserId } from '~/lib/mfa.server'
import { revokeAllLiveBanks } from '~/lib/bank-live.server'
import { logServerError } from '~/lib/errors.server'
import { errorCode } from '~/lib/failures'

/**
 * `partly`: some of her documents are gone, but her account is still here.
 * `bank`: a bank couldn't be disconnected, so nothing was deleted: without our key to it, nobody could
 * stop it later. She can try again, or delete anyway and disconnect it herself.
 */
export type DeleteResult = { ok: true } | { ok: false; reason: 'signed_out' | 'failed' | 'partly' } | { ok: false; reason: 'bank'; banks: string[] }

/**
 * "Delete my data": permanently deletes her account. Every table references her
 * user with ON DELETE CASCADE, so all her rows go with it (tests/rls proves it).
 * She must type DELETE to confirm, and it only ever deletes the signed-in user.
 */
export const deleteMyAccount = createServerFn({ method: 'POST' })
  .validator(z.object({ confirm: z.literal('DELETE'), evenIfBankStays: z.boolean().optional() }))
  .handler(async ({ data }): Promise<DeleteResult> => {
    // Only a fully signed-in session (including any second step) can delete the account.
    let userId: string | null
    try {
      userId = await verifiedUserId(getServerSupabase())
    } catch (e) {
      await logServerError('delete', e)
      return { ok: false, reason: 'failed' }
    }
    if (!userId) return { ok: false, reason: 'signed_out' }
    // Logged without her user id: entries with it go when her account does, and this one must outlive that.
    const failed = async (step: string, e: unknown) => {
      await logServerError('delete', new Error(`${step} (${errorCode(e)})`))
      return { ok: false as const, reason: files.deleted ? ('partly' as const) : ('failed' as const) }
    }
    const files = { deleted: 0 }
    // First, stop her banks sharing with us, while we still have the keys.
    try {
      const banks = await revokeAllLiveBanks(userId)
      if (banks.length && !data.evenIfBankStays) return { ok: false, reason: 'bank', banks }
    } catch (e) {
      return failed('Her banks could not be looked up', e)
    }
    try {
      // Files in storage aren't removed by deleting the user, so delete her documents first.
      await deleteAllFiles(userId, files)
    } catch (e) {
      return failed('Her documents were not all deleted', e)
    }
    try {
      const { error } = await getServiceSupabase().auth.admin.deleteUser(userId)
      // Already gone: an earlier try worked, but its answer never reached her.
      if (error && error.status !== 404) return await failed('Her account was not deleted', error)
    } catch (e) {
      return failed('Her account was not deleted', e)
    }
    // End the session on this device too (the cookies are cleared in the browser after).
    await getServerSupabase().auth.signOut({ scope: 'local' }).catch(() => undefined)
    return { ok: true }
  })

/** Deletes every file in her storage folder, counting as it goes. Throws if any are left. */
async function deleteAllFiles(userId: string, files: { deleted: number }): Promise<void> {
  const bucket = getServiceSupabase().storage.from('documents')
  for (let round = 0; round < 50; round++) {
    const { data, error } = await bucket.list(userId, { limit: 100 })
    if (error) throw error
    if (!data.length) return
    const rm = await bucket.remove(data.map((f) => `${userId}/${f.name}`))
    if (rm.error) throw rm.error
    files.deleted += rm.data.length
  }
  throw Object.assign(new Error('Too many files'), { code: 'too_many' })
}
