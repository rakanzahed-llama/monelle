import { createFileRoute } from '@tanstack/react-router'
import { Arrangements } from '~/components/money/Arrangements'
import { ChildCosts } from '~/components/money/ChildCosts'
import { PageLoading, useMoney } from '~/components/useMoney'
import { Head, Stack } from '~/components/ui'
import { hasChildren } from '~/lib/kids'

export const Route = createFileRoute('/_app/agreements')({
  head: () => ({ meta: [{ title: 'Agreements · Monelle' }] }),
  component: Agreements,
})

/**
 * Who pays for what with her former partner (M-Shared). With children, also the
 * running balance of shared children's costs. Without children, only agreements,
 * unless she already recorded shared costs.
 */
function Agreements() {
  const { view, error } = useMoney()
  if (!view) return <PageLoading error={error} />
  const { data, today } = view
  const kids = hasChildren(data)
  return (
    <>
      <Head
        title={kids ? 'Shared costs' : 'Agreements'}
        sub={kids ? 'Who pays for what, and costs for the children' : 'Who pays for what, agreed with your former partner'}
        back={{ to: '/more' }}
      />
      <Stack className="max-w-[640px]">
        <Arrangements data={data} today={today} />
        {(kids || data.childCosts.length > 0) && <ChildCosts data={data} today={today} />}
        <p className="text-center text-[13px] text-soft">Keep a copy of anything you agreed in writing. General information, not legal advice.</p>
      </Stack>
    </>
  )
}
