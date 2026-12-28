import { createFileRoute } from '@tanstack/react-router'
import { MoreCard, moreGroups, useLeave } from '~/components/nav'
import { GroupLabel, Head, btn } from '~/components/ui'
import { useHousehold, useIsDemo } from '~/lib/household'

export const Route = createFileRoute('/_app/more')({
  head: () => ({ meta: [{ title: 'More · Monelle' }] }),
  component: More,
})

/** Everything that isn't a tab, grouped as Your money, Help and You (M-More). */
function More() {
  const household = useHousehold()
  const demo = useIsDemo()
  const review = household.data?.reviewCount ?? 0
  const discreet = !demo && !!household.data?.profile.discreet_mode
  const { label, leave } = useLeave()
  return (
    <>
      <Head title="More" back={{ to: '/home' }} />
      <div className="grid gap-2" data-testid="more">
        {moreGroups(household.data).map((g) => (
          <section key={g.title} aria-label={g.title} className="grid gap-2">
            <GroupLabel>{g.title}</GroupLabel>
            <MoreCard items={g.items} review={review} discreet={discreet} />
          </section>
        ))}
        <button type="button" onClick={leave} className={btn('plain', 'md', 'mt-4 w-full')}>
          {label}
        </button>
      </div>
    </>
  )
}
