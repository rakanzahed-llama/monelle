// Creates a Monelle Plus code (admin only). Uses the service role key from .env.local,
// which never leaves this machine.
//
//   npm run plus:code -- --days 90 --uses 25 --expires 2027-06-30 --note "Legal aid partner"
//
// Prints the new code. Codes are 12 random letters and digits, shown in groups of four.
import { randomInt } from 'node:crypto'
import { parseArgs } from 'node:util'
import { config } from 'dotenv'
import { createClient } from '@supabase/supabase-js'

config({ path: '.env.local', quiet: true })
const { values } = parseArgs({
  options: { days: { type: 'string', default: '30' }, uses: { type: 'string', default: '1' }, expires: { type: 'string' }, note: { type: 'string' } },
})
const days = Number(values.days)
const uses = Number(values.uses)
if (!Number.isInteger(days) || days < 1 || days > 3660) throw new Error('--days must be 1 to 3660')
if (!Number.isInteger(uses) || uses < 1) throw new Error('--uses must be 1 or more')
const expires = values.expires ? new Date(`${values.expires}T23:59:59Z`) : null
if (expires && Number.isNaN(expires.getTime())) throw new Error('--expires must be a date like 2027-06-30')

// No 0/O or 1/I, so codes are easy to read aloud and type.
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const code = Array.from({ length: 12 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('')

const admin = createClient(process.env.VITE_SUPABASE_URL ?? '', process.env.SUPABASE_SERVICE_ROLE_KEY ?? '', { auth: { persistSession: false } })
const { error } = await admin.from('plus_codes').insert({ code, plus_days: days, uses_remaining: uses, expires_at: expires?.toISOString() ?? null, note: values.note ?? null })
if (error) throw error
console.log(`Created ${code.match(/.{4}/g).join('-')}: ${days} days of Monelle Plus, ${uses} use${uses === 1 ? '' : 's'}${expires ? `, expires ${values.expires}` : ''}.`)
