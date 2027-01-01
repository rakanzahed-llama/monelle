import { createHash, randomBytes } from 'node:crypto'
import { config } from 'dotenv'
import { createClient } from '@supabase/supabase-js'

/**
 * Runs `work` with the address of the sign-up page for someone who was invited, so these tests
 * work whether sign-up is open or closed. The made-up invitation is taken off the list again, and no email is sent.
 */
export async function invited(work: (signup: string) => Promise<void>) {
  config({ path: '.env.local', quiet: true })
  const list = createClient(process.env.VITE_SUPABASE_URL ?? '', process.env.SUPABASE_SERVICE_ROLE_KEY ?? '', { auth: { persistSession: false } }).from('early_access')
  const email = `mona-invited-${randomBytes(4).toString('hex')}@example.com`
  const token = randomBytes(32).toString('base64url')
  const { error } = await list.insert({
    email,
    invited_at: new Date().toISOString(),
    invite_expires_at: new Date(Date.now() + 3_600_000).toISOString(),
    invite_hash: createHash('sha256').update(token).digest('hex'),
  })
  if (error) throw error
  try {
    await work(`/signup?invite=${token}`)
  } finally {
    await list.delete().eq('email', email)
  }
}
