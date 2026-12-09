import { createFileRoute } from '@tanstack/react-router'
import { Arrangements } from '~/components/money/Arrangements'
import { ChildCosts } from '~/components/money/ChildCosts'
import { KidsWhoPays } from '~/components/money/KidsWhoPays'
import { PageLoading, useMoney } from '~/components/useMoney'
import { Head, Stack } from '~/components/ui'

export const Route = createFileRoute('/_app/agreements')({
  head: () => ({ meta: [{ title: 'Shared costs · Monelle' }] }),
  component: Agreements,
})

/** Shared child costs and the agreements about who pays what, for now (M-Shared). */
function Agreements() {
  const { view, error } = useMoney()
  if (!view) return <PageLoading error={error} />
  const { data, today } = view
  return (
    <>
      <Head title="Shared costs" sub="Costs for the children, and who agreed to pay what" back={{ to: '/more' }} />
      <Stack className="max-w-[640px]">
        <KidsWhoPays data={data} today={today} />
        <ChildCosts data={data} today={today} />
        <Arrangements data={data} today={today} />
        <p className="text-center text-[13px] text-soft">Keep a copy of anything you agreed in writing. General information, not legal advice.</p>
      </Stack>
    </>
  )
}
