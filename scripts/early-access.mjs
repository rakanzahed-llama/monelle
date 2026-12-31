// The early access list (admin only). Uses the service role key and Resend key from .env.local,
// which never leave this machine. Nothing is sent or changed without --yes.
//
//   npm run early-access                                  how many are waiting, and if sign-up is open
//   npm run early-access -- invite 10 --yes               invites the 10 who have waited longest
//   npm run early-access -- invite --email a@b.com --yes  invites one person, on the list or not (a helper, say)
//   npm run early-access -- close --yes                   only invited people can create an account
//   npm run early-access -- open --yes                    anyone can
//
// Emails are never printed, except the one you typed.
import { createHash, randomBytes } from 'node:crypto'
import { parseArgs } from 'node:util'
import { config } from 'dotenv'
import { createClient } from '@supabase/supabase-js'
import { inviteEmail, INVITE_DAYS } from './invite-email.mjs'

config({ path: '.env.local', quiet: true })
const { values, positionals } = parseArgs({ allowPositionals: true, options: { email: { type: 'string' }, yes: { type: 'boolean', default: false } } })
const [cmd = 'status', howMany] = positionals
const stop = (why) => {
  console.error(why)
  process.exit(1)
}
const db = createClient(process.env.VITE_SUPABASE_URL ?? '', process.env.SUPABASE_SERVICE_ROLE_KEY ?? '', { auth: { persistSession: false } })
const must = async (query) => {
  const r = await query
  if (r.error) throw r.error
  return r
}
const list = () => db.from('early_access').select('id', { count: 'exact', head: true })

if (cmd === 'status') {
  const [waiting, invited, settings] = await Promise.all([must(list().is('invited_at', null)), must(list().gt('invite_expires_at', new Date().toISOString())), must(db.from('signup_settings').select('open').single())])
  console.log(`Waiting: ${waiting.count}. Invited, no account yet: ${invited.count}. Sign-up is ${settings.data.open ? 'open to anyone' : 'closed: invited people only'}.`)
} else if (cmd === 'open' || cmd === 'close') {
  if (!values.yes) stop(`Nothing changed. Add --yes to ${cmd} sign-up on the live site.`)
  await must(db.from('signup_settings').update({ open: cmd === 'open' }).eq('id', true).select().single())
  console.log(cmd === 'open' ? 'Sign-up is open to anyone.' : 'Sign-up is closed: only invited people can create an account. Existing accounts work as before.')
} else if (cmd === 'invite') {
  const n = Number(howMany)
  if (!values.email && (!Number.isInteger(n) || n < 1 || n > 50)) stop('Say how many to invite, 1 to 50, or --email someone@example.com')
  const email = values.email?.trim().toLowerCase()
  const people = email ? [{ email }] : (await must(db.from('early_access').select('email').is('invited_at', null).order('joined_at').order('id').limit(n))).data
  if (!people.length) stop('Nobody is waiting.')
  if (!values.yes) stop(`Nothing sent. This would email an invitation to ${email ?? `${people.length} ${people.length === 1 ? 'person' : 'people'}`}. Add --yes to send.`)
  const key = process.env.RESEND_API_KEY
  const from = process.env.INVITE_EMAIL_FROM
  if (!key || !from) stop('Add RESEND_API_KEY and INVITE_EMAIL_FROM to .env.local first (docs/DEPLOY.md, Early access).')

  let sent = 0
  for (const p of people) {
    const token = randomBytes(32).toString('base64url')
    const now = Date.now()
    const row = { email: p.email, invited_at: new Date(now).toISOString(), invite_expires_at: new Date(now + INVITE_DAYS * 86_400_000).toISOString(), invite_hash: createHash('sha256').update(token).digest('hex') }
    // Saved before sending, so a link that arrives always works.
    await must(db.from('early_access').upsert(row, { onConflict: 'email' }))
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to: [p.email], ...inviteEmail(token) }),
    }).catch((e) => ({ ok: false, status: e.name }))
    if (!res.ok) {
      // Back to waiting, so the next run tries again.
      await must(db.from('early_access').update({ invited_at: null, invite_expires_at: null, invite_hash: null }).eq('email', p.email))
      stop(`Sent ${sent}, then Resend refused one (${res.status}). That person is still waiting. Check the key and the sender, then run it again.`)
    }
    sent++
    await new Promise((r) => setTimeout(r, 600)) // Resend allows a few a second
  }
  console.log(`Sent ${sent} invitation${sent === 1 ? '' : 's'}. Each works for ${INVITE_DAYS} days.`)
} else stop('Use: status, invite, open or close')
