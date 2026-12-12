/**
 * What fits her life: children, support, and whether there is a former partner at
 * all (she may be widowed, or starting fresh after something else). Screens, menus, Ask Monelle and Learn use these so
 * nobody is shown things that don't apply. Anything she already entered always
 * shows. Support itself isn't only for children
 * (setup asks about "child or spousal support"), so the support record follows
 * whether she gets support, and is named to fit.
 */
import type { HouseholdData } from './household-data'

type Kids = Pick<HouseholdData, 'profile' | 'categories' | 'childCosts' | 'arrangements' | 'income' | 'receipts'>

/** Common costs for children, offered as one-tap agreements under Who pays for what. */
export const KIDS_ITEMS = [
  'Childcare',
  'School fees',
  'School uniforms and supplies',
  'School trips and lunches',
  'Clubs, sports and lessons',
  'Clothes and shoes',
  'Doctor, dentist and glasses',
  'Phone',
] as const

const CHILD_WORDS = /\b(kid|kids|kids’|kids'|child|children|childcare|school)\b/i

/**
 * Her answer, if she gave one (setup or Your details). People who set up before
 * the question was saved: yes if anything she entered is about children.
 */
export function hasChildren(d: Kids): boolean {
  const said = d.profile.has_children
  if (said !== null && said !== undefined) return said
  return (
    d.profile.shares_child_costs ||
    d.childCosts.length > 0 ||
    d.categories.some((c) => CHILD_WORDS.test(c.name)) ||
    d.income.some((i) => CHILD_WORDS.test(i.name)) ||
    d.arrangements.some((a) => KIDS_ITEMS.some((k) => k.toLowerCase() === a.title.trim().toLowerCase()))
  )
}

/** She gets support from her former partner, or has recorded some. */
export const getsSupport = (d: Pick<HouseholdData, 'income' | 'receipts'>) => d.income.some((i) => i.is_support) || d.receipts.length > 0

/** The support record's name: child support, or just support when she has no children. */
export const supportLabel = (d: Kids) => (hasChildren(d) ? 'Child support' : 'Support payments')

/** The agreements page's name in menus. */
export const agreementsLabel = (d: Kids) => (hasChildren(d) ? 'Costs shared with your former partner' : 'Agreements with your former partner')

/** Her partner has died. There may be no former partner, so separation wording doesn't fit. */
export const isWidowed = (d: { profile: Pick<HouseholdData['profile'], 'situation'> }) => d.profile.situation === 'widowed'

/**
 * There is a former partner to think about. No when she is widowed, or when she said
 * she shares nothing with one (asked in setup for "Starting fresh" and "Prefer not to
 * say", and on Your details). People who were never asked count as yes.
 */
export const hasFormerPartner = (d: { profile: Pick<HouseholdData['profile'], 'situation' | 'has_former_partner'> }) => !isWidowed(d) && d.profile.has_former_partner !== false

/** Show agreements and shared costs: when there is a former partner, or she has entered some. */
export const showsAgreements = (d: Pick<HouseholdData, 'profile' | 'arrangements' | 'childCosts'>) => hasFormerPartner(d) || d.arrangements.length > 0 || d.childCosts.length > 0

/** Show a former partner's own accounts and debts: when there is a former partner, or she has entered some. */
export const showsFormerPartnerItems = (d: Pick<HouseholdData, 'profile' | 'accounts' | 'debts'>) =>
  hasFormerPartner(d) || [...d.accounts, ...d.debts].some((x) => x.owner === 'former_partner')

/** What decides which to-dos and lessons she sees. */
export interface FitsHer {
  kids: boolean
  support: boolean
  widowed: boolean
  /** There is a former partner (see hasFormerPartner). */
  partner: boolean
}
export const fitsHer = (d: Kids): FitsHer => ({ kids: hasChildren(d), support: getsSupport(d), widowed: isWidowed(d), partner: hasFormerPartner(d) })
