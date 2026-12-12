import { CheckDays } from '~/components/CheckDays'
import { Link, createFileRoute } from '@tanstack/react-router'
import { SupportRecord } from '~/components/money/SupportRecord'
import { PageLoading, useMoney } from '~/components/useMoney'
import { Card, Head, Stack } from '~/components/ui'
import { formatMoney as fmt } from '~/lib/format'
import { ordinal } from '~/lib/dates'
import { supportLabel } from '~/lib/kids'

export const Route = createFileRoute('/_app/child-support')({
  head: () => ({ meta: [{ title: 'Support payments · Monelle' }] }),
  component: Support,
})

/** The support payment record (M-Support): what was due, what arrived, what's still owed. */
function Support() {
  const { view, error } = useMoney()
  if (!view) return <PageLoading error={error} />
  const { data, today } = view
  const sources = data.income.filter((i) => i.is_support)
  const one = sources.length === 1 ? sources[0]! : null
  return (
    <>
      <Head title={one?.name ?? supportLabel(data)} sub={one ? (one.day_checked ? `${fmt(one.amount)} due on the ${ordinal(one.pay_day)} each month` : `${fmt(one.amount)} each month`) : undefined} back={{ to: '/more' }} />
      <Stack className="max-w-[640px]">
        {sources.length === 0 ? (
          <Card>
            <h2 className="text-[19px]">No support payments yet</h2>
            <p className="mt-1.5 text-[15px] text-soft">
              If your former partner pays support, add it so Monelle can keep a record of each month. Go to <Link to="/money">What’s mine</Link>, tap Add income, and choose Support from a former partner.
            </p>
          </Card>
        ) : (
          <>
            <CheckDays data={data} where="support" />
            <SupportRecord data={data} today={today} />
          </>
        )}
        <p className="text-center text-[13px] text-soft">General information, not legal advice. A legal aid service can help if payments stop.</p>
      </Stack>
    </>
  )
}
