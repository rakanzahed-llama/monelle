/**
 * Whether she has children, and the names that follow from it. Child screens,
 * menus, Ask Monelle and Learn use these so someone without children isn't shown
 * child support or children's costs. Support itself isn't only for children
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
    d.arrangements.some((a) => KIDS_ITEMS.some((k) => k.toLowerCase() === a.title.trim().toLowerCase()))
  )
}

/** She gets support from her former partner, or has recorded some. */
export const getsSupport = (d: Pick<HouseholdData, 'income' | 'receipts'>) => d.income.some((i) => i.is_support) || d.receipts.length > 0

/** The support record's name: child support, or just support when she has no children. */
export const supportLabel = (d: Kids) => (hasChildren(d) ? 'Child support' : 'Support payments')

/** The agreements page's name in menus. */
export const agreementsLabel = (d: Kids) => (hasChildren(d) ? 'Costs shared with your former partner' : 'Agreements with your former partner')
