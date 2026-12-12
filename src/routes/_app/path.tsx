import { useMemo, type ReactNode } from 'react'
import { Link, createFileRoute } from '@tanstack/react-router'
import { LoadFailed } from '~/components/PageLoading'
import { BigSumCard } from '~/components/BigSumCard'
import { useChecklist } from '~/components/useChecklist'
import { PageLoading, useMoney } from '~/components/useMoney'
import { Icon } from '~/components/Icon'
import { Alert, Card, Head, Row, Stack, btn } from '~/components/ui'
import { CREDIT_KEYS } from '~/lib/credit'
import { checklistFor, checklistTip } from '~/lib/content'
import { fitsHer } from '~/lib/kids'
import { STEP_LINK, pathFor, thingsToSort } from '~/lib/path'
import type { JourneyStep } from '~/lib/journey'

export const Route = createFileRoute('/_app/path')({
  head: () => ({ meta: [{ title: 'Your path · Monelle' }] }),
  component: Path,
})

const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1)

function Path() {
  const { view, error } = useMoney()
  const { done, loaded, error: listError, toggle } = useChecklist()
  const path = useMemo(() => (view && loaded ? pathFor(view.data, view.today, done) : null), [view, loaded, done])
  if (!view) return <PageLoading error={error} />
  const involvement = view.data.profile.involvement
  const her = fitsHer(view.data)
  const things = thingsToSort(done, involvement, her)
  const tip = checklistTip(involvement, her.widowed, her.partner)
  const creditDone = [...done].filter((k) => CREDIT_KEYS.has(k)).length
  const j = path?.journey

  return (
    <>
      <Head title="Your path" sub="Two parts: cover the basics first, then save for what’s next." back={{ to: '/home' }} />
      <Stack>
        {path && j && (
          <>
            <StageCard n={1} name="Cover the basics" sub="Bills paid, your own account, a little put aside" state={j.steadyDone ? 'done' : 'here'}>
              {j.steady.map((s) => (
                <StepRow key={s.key} s={s} next={j.next?.key === s.key} words={path.words(s)} />
              ))}
            </StageCard>
            {j.steadyDone ? (
              <StageCard n={2} name="Save for what’s next" sub="A full safety cushion, then your own goals" state={j.growingDone ? 'done' : 'here'}>
                {j.growing.map((s) => (
                  <StepRow key={s.key} s={s} next={j.next?.key === s.key} words={path.words(s)} />
                ))}
              </StageCard>
            ) : (
              <div className="rounded-[24px] border-2 border-dashed border-sand bg-warm px-5 py-4">
                <div className="flex items-center gap-3">
                  <span className="grid size-10 flex-none place-items-center rounded-full bg-card" aria-hidden="true">
                    <span className="soft text-[19px] text-amber">2</span>
                  </span>
                  <div>
                    <h2 className="text-[21px]">Save for what’s next</h2>
                    <p className="text-sm text-soft">Opens when the basics are covered</p>
                  </div>
                </div>
                <p className="mt-2 text-[15px] text-soft">Build your full safety cushion and save for things you want, with a plan from Monelle for each goal.</p>
              </div>
            )}
          </>
        )}

        <BigSumCard data={view.data} today={view.today} where="path" />

        <a href="#things" className="flex items-center gap-3.5 rounded-[22px] bg-card px-4 py-3.5 text-ink no-underline shadow-card">
          <span className="grid size-11 flex-none place-items-center rounded-full bg-sage-bg text-sage-dark" aria-hidden="true">
            <Icon name="check" size={20} strokeWidth={2} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-base font-semibold">Things to sort</span>
            <span className="block text-sm text-soft">
              {things.next ? `Next: ${lowerFirst(things.next)}` : 'All done'}
            </span>
          </span>
          <Icon name="chevron" size={16} strokeWidth={2} />
        </a>

        <section id="things" aria-labelledby="things-title" className="grid scroll-mt-6 gap-3.5">
          <div className="mt-3">
            <h2 id="things-title" className="text-[24px]">
              Things to sort
            </h2>
            <p className="mt-1 text-[15px] text-soft">{things.next ? `Next: ${lowerFirst(things.next)}. One step at a time is enough.` : 'One step at a time is enough.'}</p>
          </div>
          {tip && (
            <Alert tone="info">
              <p>{tip}</p>
            </Alert>
          )}
          {listError && (
            <Alert>
              <LoadFailed what="your progress" />
            </Alert>
          )}
          {/* One group open at a time: the one with her next task. The rest stay folded. */}
          {checklistFor(her).map((p) => {
            const d = p.tasks.filter((t) => done.has(t.key)).length
            return (
              <details key={p.key} open={p.key === things.nextGroup} className="group rounded-[26px] bg-card p-5 shadow-card">
                <summary className="flex min-h-11 cursor-pointer list-none items-center gap-3 [&::-webkit-details-marker]:hidden">
                  <span className="min-w-0 flex-1">
                    <span className="block text-[17px] font-semibold">{p.title}</span>
                    <span className="block text-sm text-soft">{p.sub}</span>
                  </span>
                  <span className="text-sm text-soft">
                    {d} of {p.tasks.length}
                  </span>
                  <span className="text-soft transition-transform group-open:rotate-90" aria-hidden="true">
                    <Icon name="chevron" size={16} strokeWidth={2} />
                  </span>
                </summary>
                <div className="mt-2">
                  {p.tasks.map((t) => {
                    const on = done.has(t.key)
                    return (
                      <label key={t.key} className="flex min-h-11 cursor-pointer items-start gap-3 border-t border-line py-3">
                        <input type="checkbox" className="mt-0.5 size-[22px] flex-none accent-sage" checked={on} disabled={!loaded} onChange={(e) => toggle(t.key, e.target.checked)} />
                        <span className={on ? 'text-soft line-through' : ''}>{t.text}</span>
                      </label>
                    )
                  })}
                </div>
              </details>
            )
          })}
          <Card data-testid="credit-card">
            <Row>
              <h3 className="text-[17px] font-semibold">Check your credit report</h3>
              <span className="text-sm text-soft">
                {creditDone}/{CREDIT_KEYS.size}
              </span>
            </Row>
            <p className="mt-1 text-sm text-soft">A guided look at what’s in your name: accounts you may not know about, joint debts still open, and late payments that aren’t yours. Worth doing every few months.</p>
            <Link to="/credit" className={btn(creditDone ? 'ghost' : 'solid', 'sm', 'mt-3')}>
              {creditDone === 0 ? 'Start the check' : creditDone === CREDIT_KEYS.size ? 'Look at it again' : 'Carry on'}
            </Link>
          </Card>
        </section>
      </Stack>
    </>
  )
}

function StageCard({ n, name, sub, state, children }: { n: number; name: string; sub: string; state: 'here' | 'done'; children: ReactNode }) {
  return (
    <section className="rounded-[26px] bg-card px-5 pt-4 pb-1.5 shadow-card" aria-label={`Stage ${n}: ${name}`}>
      <div className="flex items-center gap-3">
        <span className="grid size-10 flex-none place-items-center rounded-full bg-sage-bg" aria-hidden="true">
          <span className="soft text-[19px] text-sage-dark">{n}</span>
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-[21px]">{name}</h2>
          <p className="text-sm text-soft">{sub}</p>
        </div>
        <span className="rounded-full bg-sage-bg px-2.5 py-1 text-xs font-bold whitespace-nowrap text-sage-dark">{state === 'here' ? 'You’re here' : 'Done'}</span>
      </div>
      <ul className="mt-1">{children}</ul>
    </section>
  )
}

function StepRow({ s, next, words }: { s: JourneyStep; next: boolean; words: { title: string; detail: string } }) {
  return (
    <li className="flex items-start gap-3 py-3">
      {s.done ? (
        <span className="mt-px grid size-[26px] flex-none place-items-center rounded-full bg-sage text-on-sage">
          <Icon name="check" size={15} strokeWidth={2.6} />
        </span>
      ) : (
        <span className={`mt-px size-[26px] flex-none rounded-full border-[2.5px] ${next ? 'border-peach-bar' : 'border-sand'}`} aria-hidden="true" />
      )}
      <div className="min-w-0 flex-1">
        <p className="text-base">
          {next ? <b>{words.title}</b> : words.title}
          <span className="sr-only">{s.done ? ', done' : next ? ', next step' : ', not yet'}</span>
        </p>
        {next && (
          <>
            <p className="mt-0.5 text-sm text-soft">{words.detail}</p>
            <Link to={STEP_LINK[s.key]} className="mt-1 inline-flex min-h-11 items-center text-[15px] font-semibold">
              Show me
            </Link>
          </>
        )}
      </div>
    </li>
  )
}
