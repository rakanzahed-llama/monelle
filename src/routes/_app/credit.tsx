import { Link, createFileRoute } from '@tanstack/react-router'
import { LoadFailed } from '~/components/PageLoading'
import { PageLoading } from '~/components/useMoney'
import { useChecklist } from '~/components/useChecklist'
import { Icon } from '~/components/Icon'
import { Alert, Bar, Disclaimer, Head, Stack } from '~/components/ui'
import { CREDIT_KEYS, creditGroupsFor } from '~/lib/credit'
import { useHousehold } from '~/lib/household'
import { hasFormerPartner, isWidowed } from '~/lib/kids'

export const Route = createFileRoute('/_app/credit')({
  head: () => ({ meta: [{ title: 'Credit report check · Monelle' }] }),
  component: Credit,
})

function Credit() {
  const { done, loaded, error, toggle } = useChecklist()
  const household = useHousehold()
  const groups = household.data ? creditGroupsFor(isWidowed(household.data), hasFormerPartner(household.data)) : creditGroupsFor(false)
  const total = CREDIT_KEYS.size
  const n = [...done].filter((k) => CREDIT_KEYS.has(k)).length

  if (household.isPending) return <PageLoading />
  return (
    <>
      <Head title="Credit report check" sub="Make sure nothing is in your name that shouldn’t be" back={{ to: '/more' }} />
      <Stack>
        {error && (
          <Alert>
            <LoadFailed what="your progress" />
          </Alert>
        )}
        <div>
          <p className="text-base text-soft">Your credit report is a free list of every card and loan in your name, including ones you may not know about. This takes about 15 minutes. Worth doing every few months.</p>
          {loaded && (
            <div className="mt-3 flex items-center gap-3" aria-hidden="true">
              <div className="flex-1">
                <Bar spent={n} limit={total} height={8} />
              </div>
            </div>
          )}
          {loaded && <p className="mt-1 text-sm text-soft">{n === total ? `All ${total} done. You did that.` : `${n} of ${total} done`}</p>}
        </div>
        {groups.map((g) => (
          <section key={g.title} aria-label={g.title}>
            <div className="mb-2 flex items-baseline justify-between gap-3 px-1">
              <h2 className="text-[13px] font-bold tracking-[0.03em] text-soft uppercase [font-family:inherit]">{g.title}</h2>
              <span className="text-sm text-soft">
                {g.steps.filter((s) => done.has(s.key)).length} of {g.steps.length}
              </span>
            </div>
            <div className="rounded-[26px] bg-card px-5 py-1 shadow-card">
              <p className="pt-3 text-[15px] text-soft">{g.sub}</p>
              {g.steps.map((s) => {
                const on = done.has(s.key)
                return (
                  <label key={s.key} className="flex cursor-pointer items-start gap-3 border-t border-line py-3 first-of-type:border-t-0">
                    <span className="relative mt-px grid size-[26px] flex-none place-items-center">
                      <input
                        type="checkbox"
                        className="peer size-[26px] cursor-pointer appearance-none rounded-full border-[2.5px] border-peach-bar checked:border-sage checked:bg-sage disabled:opacity-60"
                        checked={on}
                        disabled={!loaded}
                        onChange={(e) => toggle(s.key, e.target.checked)}
                        aria-label={s.title}
                      />
                      <span className="pointer-events-none absolute hidden text-on-sage peer-checked:block">
                        <Icon name="check" size={14} strokeWidth={2.5} />
                      </span>
                    </span>
                    <span>
                      <span className={`block text-base ${on ? '' : 'font-semibold'}`}>{s.title}</span>
                      <span className="mt-0.5 block text-[15px] text-soft">{on ? 'Done' : s.detail}</span>
                    </span>
                  </label>
                )
              })}
            </div>
          </section>
        ))}
        <div className="rounded-[20px] bg-sage-bg px-[18px] py-3.5">
          <p className="text-[15px] text-sage-dark">
            Found an account you didn’t know about? Add it to{' '}
            <Link to="/money" className="font-semibold text-sage-dark">
              What’s mine
            </Link>{' '}
            and mark whose it is, so your numbers stay right.
          </p>
        </div>
        <p className="text-sm text-soft">
          If you think someone is using your details without permission, or controlling your money, you’re not alone. A domestic abuse helpline or legal aid service can help you plan next steps safely.
        </p>
      </Stack>
      <Disclaimer />
    </>
  )
}
