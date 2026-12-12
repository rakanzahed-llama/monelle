/**
 * Trusted helpers (free): someone she invites (a counselor, lawyer or friend)
 * can see the sections she chooses, read-only. Access is checked by the database
 * (helper_can_read) and needs the helper's own two-step sign-in.
 */
import type { HouseholdData } from './household-data'
import { getsSupport, hasChildren, hasFormerPartner, showsAgreements, showsFormerPartnerItems } from './kids'

export const SECTIONS = [
  ['support', 'Support payments', 'Expected and received payments, and anything unpaid'],
  ['arrangements', 'Arrangements', 'Who agreed to pay what, and your notes'],
  ['child_costs', 'Shared child costs', 'Costs and payments between you, and who owes whom'],
  ['budget', 'Budget and spending', 'Income, bills, essentials, savings and this month’s spending'],
  ['accounts', 'What you own and owe', 'Accounts and debts: yours, joint and your former partner’s'],
  ['documents', 'Documents', 'The files in your document folder'],
] as const
/** The sections worth offering her: none about support, agreements or child costs she can't have. Ones already shared always show. */
export function sectionsFor(d: HouseholdData, picked: readonly string[] = []) {
  return SECTIONS.filter(([k]) =>
    picked.includes(k) || (k === 'support' ? getsSupport(d) || hasFormerPartner(d) : k === 'arrangements' ? showsAgreements(d) : k === 'child_costs' ? d.childCosts.length > 0 || (hasChildren(d) && hasFormerPartner(d)) : true),
  ).map(([k, label, sub]) => [k, label, k === 'accounts' && !showsFormerPartnerItems(d) ? 'Accounts and debts: yours and joint' : sub] as const)
}
export type Section = (typeof SECTIONS)[number][0]
export const SECTION_KEYS = new Set<string>(SECTIONS.map(([k]) => k))
export const sectionLabel = (k: string) => SECTIONS.find(([v]) => v === k)?.[1] ?? k

/**
 * The invite link she shares herself (by message, in person). The token is in the
 * part after "#", which browsers never send to a server or include in links onward.
 */
export const inviteLink = (origin: string, token: string) => `${origin}/helper#t=${token}`

export const INVITE_TOKEN_KEY = 'mona_helper_invite'

/** Reads an invite token from "#t=…", keeping only safe characters. */
export function tokenFromHash(hash: string): string | null {
  const m = /(?:^#|&)t=([a-f0-9]{40,80})(?:&|$)/i.exec(hash)
  return m ? m[1]!.toLowerCase() : null
}
