import { Link } from '@tanstack/react-router'
import { agreementsLabel, getsSupport, hasChildren, showsAgreements, supportLabel } from '~/lib/kids'
import { useQueryClient } from '@tanstack/react-query'
import { Icon, type IconName } from '~/components/Icon'
import { PlusBadge } from '~/components/ui'
import { leaveDemo } from '~/lib/demo'
import { useIsDemo } from '~/lib/household'
import { signOut } from '~/lib/sign-out'

export type NavTo = '/home' | '/budget' | '/ask' | '/goals' | '/more' | '/afford' | '/bank' | '/plan' | '/documents' | '/money' | '/child-support' | '/agreements' | '/path' | '/week' | '/big-sum' | '/learn' | '/credit' | '/profile'

export interface NavItem {
  to: NavTo
  hash?: string
  icon: IconName
  label: string
  /** A Monelle Plus feature: shows the PLUS badge. */
  plus?: boolean
  /** Shows the number of new payments waiting. */
  count?: boolean
}

/** The four main places: the phone tab bar (with More) and the top of the desktop sidebar. */
export const MAIN: NavItem[] = [
  { to: '/home', icon: 'home', label: 'Home' },
  { to: '/budget', icon: 'month', label: 'My month' },
  { to: '/ask', icon: 'mona', label: 'Ask Monelle' },
  { to: '/goals', icon: 'goals', label: 'Goals' },
]

/** Everything else, grouped as on the More page (docs/design/screens/M-More.html). */
export const MORE_GROUPS: { title: string; items: NavItem[] }[] = [
  {
    title: 'Your money',
    items: [
      { to: '/afford', icon: 'afford', label: 'Can I afford it?' },
      { to: '/week', icon: 'sun', label: 'Your weekly check-in' },
      { to: '/bank', icon: 'payments', label: 'Payments from your bank', count: true },
      { to: '/money', icon: 'mine', label: 'What’s mine' },
      { to: '/big-sum', icon: 'sprout', label: 'A big sum of money' },
      { to: '/child-support', icon: 'support', label: 'Child support' },
      { to: '/agreements', icon: 'shared', label: 'Costs shared with your former partner' },
      { to: '/plan', icon: 'plan', label: 'Plan ahead (the next 3 months)' },
      { to: '/documents', icon: 'documents', label: 'Documents', plus: true },
    ],
  },
  {
    title: 'Help',
    items: [
      { to: '/path', icon: 'path', label: 'Your next steps and to-do list' },
      { to: '/learn', icon: 'learn', label: 'Learn' },
      { to: '/credit', icon: 'credit', label: 'Credit report check' },
    ],
  },
  {
    title: 'You',
    items: [
      { to: '/profile', hash: 'safety', icon: 'safety', label: 'Safety & privacy' },
      { to: '/profile', hash: 'helpers', icon: 'shared', label: 'Trusted helpers' },
      { to: '/profile', hash: 'plus', icon: 'plus', label: 'Monelle Plus' },
      { to: '/profile', icon: 'mine', label: 'Your details and downloads' },
    ],
  },
]

/**
 * The More groups for her: the support record only when she gets support, agreements
 * only when there is a former partner (not when she is widowed and has none), and the
 * support and agreements rows named to fit whether she has children. Until her data
 * loads, those two rows wait, so nobody sees a row that doesn't apply to her.
 */
export function moreGroups(d: Parameters<typeof hasChildren>[0] | undefined): typeof MORE_GROUPS {
  if (!d) return MORE_GROUPS.map((g) => ({ ...g, items: g.items.filter((i) => i.to !== '/child-support' && i.to !== '/agreements') }))
  return MORE_GROUPS.map((g) => ({
    ...g,
    items: g.items
      .filter((i) => (i.to !== '/child-support' || getsSupport(d)) && (i.to !== '/agreements' || showsAgreements(d)))
      .map((i) => (i.to === '/child-support' ? { ...i, label: supportLabel(d) } : i.to === '/agreements' ? { ...i, label: agreementsLabel(d) } : i)),
  }))
}

/** Pages that live under More: the More tab shows as current on them. */
// Can I afford it? also opens from Home and My month, so it doesn't light up More.
export const MORE_PATHS = ['/more', ...new Set(MORE_GROUPS.flatMap((g) => g.items.map((i) => i.to)).filter((to) => to !== '/afford'))]

/** In discreet mode no row names Monelle: Ask Monelle is "Assistant" and Monelle Plus is "Plus". */
export const navLabel = (item: NavItem, discreet: boolean) => (!discreet ? item.label : item.to === '/ask' ? 'Assistant' : item.label.replace(/^Monelle /, ''))

export function CountBadge({ n }: { n: number }) {
  return <span className="flex-none rounded-full bg-peach px-2.5 py-1 text-xs leading-none font-bold text-amber">{n}</span>
}

/** One group of rows in a white card, as on the More page. */
export function MoreCard({ items, review, discreet, onPick }: { items: NavItem[]; review: number; discreet: boolean; onPick?: () => void }) {
  return (
    <div className="rounded-[26px] bg-card px-[18px] shadow-card">
      {items.map((item) => (
        <Link
          key={`${item.to}#${item.hash ?? ''}`}
          to={item.to}
          hash={item.hash}
          search={item.to === '/afford' ? { from: 'more' } : undefined}
          onClick={onPick}
          className="flex min-h-[52px] items-center gap-3 border-t border-line py-1.5 text-ink no-underline first:border-t-0"
        >
          <span className="grid size-[34px] flex-none place-items-center rounded-full bg-warm text-soft">
            <Icon name={item.icon} size={18} />
          </span>
          <span className="flex-1 text-base">{navLabel(item, discreet)}</span>
          {item.count && review > 0 ? <CountBadge n={review} /> : null}
          {item.plus ? <PlusBadge /> : null}
          {!(item.count && review > 0) && !item.plus ? (
            <span className="text-dashed">
              <Icon name="chevron" size={16} strokeWidth={2} />
            </span>
          ) : null}
        </Link>
      ))}
    </div>
  )
}

/** "Sign out", or in the example, "Leave example" (forgets it and goes back to the start; nothing was saved). */
export function useLeave(): { label: string; leave: () => void } {
  const queryClient = useQueryClient()
  const demo = useIsDemo()
  return {
    label: demo ? 'Leave example' : 'Sign out',
    leave: () => {
      if (!demo) return void signOut(queryClient)
      queryClient.clear()
      leaveDemo()
      window.location.replace('/')
    },
  }
}
