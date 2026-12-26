import { useState, type ReactNode } from 'react'
import { hasFormerPartner, isWidowed } from '~/lib/kids'
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { z } from 'zod'
import { PageLoading, useMoney } from '~/components/useMoney'
import { usePdfExport } from '~/components/usePdfExport'
import { Icon } from '~/components/Icon'
import { Card, Disclaimer, Head, Muted, Stack, btn, inputCls, parseAmount, smallLink } from '~/components/ui'
import { roundMoney, type BigSumKind, type BigSumStep } from '~/lib/finance'
import { formatMoney as fmt } from '~/lib/format'
import { longDate, shortDate } from '~/lib/dates'
import { BIG_SUM_KINDS, type Row } from '~/lib/household-data'
import { useChange, type HouseholdData } from '~/lib/household'
import {
  ADVISER_KEY,
  bigSumExamples,
  kindsFor,
  KIND_ACCOUNT,
  KIND_LABEL,
  KIND_SHORT,
  PAUSE_STEPS,
  TAX_NOTE,
  adviserFileName,
  adviserReport,
  bigSumView,
  recordBigSumOps,
  stepAction,
  stepOps,
  stepTitle,
  tickOps,
  type BigSumView,
  type KeptIn,
} from '~/lib/big-sum'

const Search = z.object({ id: z.string().uuid().optional().catch(undefined), add: z.boolean().optional().catch(undefined) })

export const Route = createFileRoute('/_app/big-sum')({
  head: () => ({ meta: [{ title: 'A big sum · Monelle' }] }),
  validateSearch: Search,
  component: BigSumPage,
})

function BigSumPage() {
  const { view, error } = useMoney()
  const search = Route.useSearch()
  if (!view) return <PageLoading error={error} />
  const sums = view.data.bigSums
  const row = sums.find((s) => s.id === search.id) ?? sums[sums.length - 1]
  if (search.add || !row) return <AddBigSum data={view.data} today={view.today} canCancel={!!row} />
  return <PlanPage data={view.data} row={row} today={view.today} />
}

// ---------------------------------------------------------------- adding one

const NewSum = z.object({
  kind: z.enum(BIG_SUM_KINDS),
  amount: z.number().positive().max(100_000_000),
  receivedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
})

type Where = 'new' | 'existing' | 'none'

function AddBigSum({ data, today, canCancel }: { data: HouseholdData; today: string; canCancel: boolean }) {
  const { change } = useChange()
  const navigate = useNavigate()
  const partner = hasFormerPartner(data)
  const mineAccounts = data.accounts.filter((a) => a.owner === 'mine')
  const [kind, setKind] = useState<BigSumKind | null>(null)
  const [amount, setAmount] = useState('')
  const [date, setDate] = useState(today)
  const [where, setWhere] = useState<Where | null>(null)
  const [name, setName] = useState('')
  const [type, setType] = useState<'savings' | 'checking'>('savings')
  const [accountId, setAccountId] = useState(mineAccounts[0]?.id ?? '')
  const [err, setErr] = useState('')

  function save() {
    if (!kind) return setErr('Choose what the money is.')
    const parsed = NewSum.safeParse({ kind, amount: roundMoney(parseAmount(amount)), receivedOn: date })
    if (!parsed.success) return setErr(parsed.error.issues[0]?.path[0] === 'receivedOn' ? 'Pick the date it arrived.' : 'Enter how much it is.')
    if (!where) return setErr('Choose where the money is now.')
    if (where === 'existing' && !accountId) return setErr('Choose the account.')
    const keptIn: KeptIn = where === 'new' ? { kind: 'new', name: name.trim().slice(0, 60) || KIND_ACCOUNT[kind], type } : where === 'existing' ? { kind: 'existing', accountId } : { kind: 'none' }
    const { ops, id } = recordBigSumOps({ ...parsed.data, keptIn })
    change(ops, { message: where === 'new' ? 'Added, with a new account on What’s mine' : 'Added' })
    void navigate({ to: '/big-sum', search: { id } })
  }

  const radio = (on: boolean) => `relative flex min-h-12 cursor-pointer items-center gap-3 rounded-[18px] border-2 px-4 py-3 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-sage ${on ? 'border-sage-bar bg-sage-bg' : 'border-transparent bg-card shadow-card'}`

  return (
    <>
      <Head title="A big sum" sub={bigSumExamples(partner)} back={{ to: '/more' }} />
      <Stack className="max-w-[640px]">
        <div className="rounded-[26px] bg-peach px-5 py-4">
          <p className="soft text-[23px] leading-snug">Got a large amount of money at once? Monelle helps you decide what to do with it, safely.</p>
          <p className="mt-1.5 text-[15px]">Tell Monelle what it is and how much. You’ll get steps in a safe order, one at a time. Monelle never moves money, and nothing here is shared.</p>
        </div>

        <fieldset className="grid gap-2">
          <legend className="mb-2 text-base font-semibold">What is it?</legend>
          {kindsFor(partner).map((k) => (
            <label key={k} className={radio(kind === k)}>
              <input type="radio" name="kind" value={k} checked={kind === k} onChange={() => setKind(k)} className="size-5 accent-sage" />
              <span className="text-base">{KIND_LABEL[k]}</span>
            </label>
          ))}
        </fieldset>
        {kind === 'retirement_split' && <p className="rounded-[18px] bg-warm px-4 py-3 text-[15px]">If it’s in a retirement account, leave it there for now. Taking it out as cash can cost tax and charges. Monelle will help you get ready to talk to an adviser.</p>}

        <div className="grid gap-1.5">
          <label htmlFor="big-amount" className="text-base font-semibold">
            How much?
          </label>
          <input id="big-amount" className={inputCls} type="number" inputMode="decimal" step="any" placeholder="Type the amount, like 25000" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </div>
        <div className="grid gap-1.5">
          <label htmlFor="big-date" className="text-base font-semibold">
            When did it arrive?
          </label>
          <input id="big-date" className={inputCls} type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          <p className="text-sm text-soft">If it hasn’t arrived yet, pick the day you expect it.</p>
        </div>

        <fieldset className="grid gap-2">
          <legend className="mb-2 text-base font-semibold">Where is it now?</legend>
          <label className={radio(where === 'new')}>
            <input type="radio" name="where" checked={where === 'new'} onChange={() => setWhere('new')} className="size-5 accent-sage" />
            <span className="text-base">In an account. Add it to What’s mine for me</span>
          </label>
          {where === 'new' && (
            <div className="grid gap-2 rounded-[18px] bg-warm px-4 py-3">
              <label htmlFor="big-account-name" className="text-[15px] font-semibold">
                Name for the account
              </label>
              <input id="big-account-name" className={inputCls} value={name} maxLength={60} placeholder={kind ? KIND_ACCOUNT[kind] : 'e.g. Big sum'} onChange={(e) => setName(e.target.value)} />
              <label htmlFor="big-account-type" className="text-[15px] font-semibold">
                What kind of account?
              </label>
              <select id="big-account-type" className={inputCls} value={type} onChange={(e) => setType(e.target.value === 'checking' ? 'checking' : 'savings')}>
                <option value="savings">A savings account</option>
                <option value="checking">An everyday account</option>
              </select>
            </div>
          )}
          {mineAccounts.length > 0 && (
            <label className={radio(where === 'existing')}>
              <input type="radio" name="where" checked={where === 'existing'} onChange={() => setWhere('existing')} className="size-5 accent-sage" />
              <span className="text-base">In an account already on What’s mine, and its balance there includes it</span>
            </label>
          )}
          {where === 'existing' && (
            <div className="rounded-[18px] bg-warm px-4 py-3">
              <label htmlFor="big-account" className="mb-1.5 block text-[15px] font-semibold">
                Which account?
              </label>
              <select id="big-account" className={inputCls} value={accountId} onChange={(e) => setAccountId(e.target.value)}>
                {mineAccounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({fmt(a.balance)})
                  </option>
                ))}
              </select>
            </div>
          )}
          <label className={radio(where === 'none')}>
            <input type="radio" name="where" checked={where === 'none'} onChange={() => setWhere('none')} className="size-5 accent-sage" />
            <span className="text-base">It hasn’t arrived yet</span>
          </label>
        </fieldset>

        <p className="text-[15px] text-rose empty:hidden" role="alert">
          {err}
        </p>
        <button type="button" className={btn('solid', 'md', 'min-h-14 w-full text-[17px]')} onClick={save}>
          See my plan
        </button>
        {canCancel && (
          <Link to="/big-sum" className={btn('plain', 'md', 'w-full')}>
            Cancel
          </Link>
        )}
      </Stack>
      <Disclaimer />
    </>
  )
}

// ---------------------------------------------------------------- the plan

function PlanPage({ data, row, today }: { data: HouseholdData; row: Row<'big_sums'>; today: string }) {
  const { change } = useChange()
  const pdf = usePdfExport()
  const v = bigSumView(data, row)
  const { sum, plan: p } = v
  const others = data.bigSums.filter((s) => s.id !== row.id)

  return (
    <>
      <Head title="A big sum" sub={`Your ${KIND_SHORT[sum.kind]}`} back={{ to: '/more' }} />
      <Stack className="max-w-[640px]">
        {others.length > 0 && (
          <nav aria-label="Your big sums" className="flex flex-wrap gap-2">
            {data.bigSums.map((s) => (
              <Link key={s.id} to="/big-sum" search={{ id: s.id }} aria-current={s.id === row.id ? 'page' : undefined} className={`min-h-11 rounded-full px-4 py-2.5 text-sm font-semibold no-underline ${s.id === row.id ? 'bg-sage text-on-sage' : 'bg-card text-ink shadow-card'}`}>
                {KIND_ACCOUNT[BIG_SUM_KINDS.find((k) => k === s.kind) ?? 'other']} · {fmt(s.amount)}
              </Link>
            ))}
          </nav>
        )}

        <Card data-testid="big-sum-hero">
          <p className="text-[15px] text-soft">{KIND_LABEL[sum.kind]}</p>
          <p className="soft text-[48px] leading-[1.1]">{fmt(sum.amount)}</p>
          <p className="mt-1 text-[15px] text-soft">
            {sum.receivedOn > today ? 'Expected' : 'Arrived'} {longDate(sum.receivedOn)}
            {v.account ? ` · in ${v.account.name}` : ''}
          </p>
          {p.monthsOfEssentials != null && p.monthsOfEssentials >= 1 && <p className="mt-2 text-[15px]">That’s about {p.monthsOfEssentials} month{p.monthsOfEssentials === 1 ? '' : 's'} of your bills and essentials.</p>}
        </Card>

        <div className="rounded-[22px] bg-peach px-5 py-4 text-[15px]">
          <b className="font-semibold">There’s no rush.</b> Monelle never moves money. Each step says what to do in your bank. When you’ve done it, tap the button under it so Monelle can keep track.
        </div>

        <Stage n={1} title="Pause first" sub={`Big decisions can wait until about ${shortDate(p.pauseUntil)}.`}>
          {PAUSE_STEPS.map((s) =>
            s.key === 'pause:tax' ? (
              <TaxStep key={s.key} v={v} today={today} />
            ) : (
              <Tick key={s.key} checked={v.ticked.has(s.key)} onChange={(on) => change(tickOps(row, s.key, on, today), { message: on ? 'Ticked' : 'Unticked' })} title={s.title} body={s.body} />
            ),
          )}
        </Stage>

        {v.retirement ? (
          <div className="rounded-[22px] bg-warm px-5 py-4">
            <h2 className="font-sans text-[17px] font-semibold">Leave retirement money where it is for now</h2>
            <p className="mt-1.5 text-[15px]">Monelle doesn’t plan steps for retirement money, because moving it can cost tax and charges. Take the questions below to an adviser before you move any of it.</p>
          </div>
        ) : (
          <>
            <Stage n={2} title="Make yourself safe" sub="Fill your safety cushion first, then pay off what you owe.">
              {p.steady.length === 0 && <Muted>Your cushion is full and your own debts are clear. Nothing to do here.</Muted>}
              {p.steady.map((s) => (
                <StepCard key={s.key} v={v} step={s} data={data} today={today} />
              ))}
              {p.freesMonthly > 0 && (
                <p className="text-[15px]">
                  Paying off these debts frees <b className="font-semibold">{fmt(p.freesMonthly)} a month</b> in your budget.
                </p>
              )}
              {p.lowRateDebts.map((d) => (
                <p key={d.id} className="rounded-[18px] bg-warm px-4 py-3 text-[15px]">
                  {d.name} has a low rate ({d.interestRate}%). Ask an adviser whether paying it early is worth it.
                </p>
              ))}
              {p.jointDebts.length > 0 && (
                <p className="rounded-[18px] bg-slate-bg px-4 py-3 text-[15px] text-slate" data-testid="joint-debts">
                  {p.jointDebts.map((d) => `${d.name} (${fmt(d.balance)})`).join(', ')} {p.jointDebts.length > 1 ? 'are' : 'is'} joint, so it isn’t in this plan. {isWidowed(data) ? 'Ask a lawyer or legal aid what happens to it now, before you pay it all off. Until then, keep up the smallest payment if you can.' : 'Paying it can help your former partner too. Talk to your lawyer before you pay it.'}
                </p>
              )}
              <ExtraMonths row={row} />
            </Stage>

            <Stage n={3} title="Then the rest" sub="Your goals first. Decide on the rest when you’re ready.">
              {p.grow.map((s) => (
                <StepCard key={s.key} v={v} step={s} data={data} today={today} />
              ))}
              {data.goals.filter((g) => !g.is_emergency_fund).length === 0 && (
                <Link to="/goals/new" className="flex min-h-12 items-center gap-3 rounded-[22px] border-2 border-dashed border-dashed px-4 py-3 text-base font-semibold text-sage no-underline">
                  <Icon name="plusSign" size={18} /> Start a goal for something that matters to you
                </Link>
              )}
            </Stage>
          </>
        )}

        <section className="rounded-[26px] bg-card px-5 py-[18px] shadow-card" aria-labelledby="decide" data-testid="to-decide">
          {!v.retirement && (
            <>
              <p className="text-[15px] text-soft">Left to decide on</p>
              <p id="decide" className="soft text-[40px] leading-tight">
                {fmt(p.toDecide)}
              </p>
            </>
          )}
          {v.retirement && (
            <h2 id="decide" className="font-sans text-[17px] font-semibold">
              Talk it through with an adviser
            </h2>
          )}
          <p className="mt-1.5 text-[15px]">
            A good choice is a <b className="font-semibold">fee-only</b> financial adviser: you pay them directly, and they don’t earn commission from selling you products. Take your questions with you.
          </p>
          <button type="button" className={btn('ghost', 'md', 'mt-3 w-full')} disabled={pdf.busy !== null} onClick={() => void pdf.runReport(adviserReport(data, v, today), adviserFileName(today), 'Questions saved as a PDF')}>
            {pdf.busy === 'other' ? 'Making PDF…' : 'Questions to ask an adviser (PDF)'}
          </button>
          <p className="mt-1.5 text-center text-[13px] text-soft">Made on this phone or computer. Nothing is uploaded.</p>
          <div className="mt-2">
            <Tick checked={v.ticked.has(ADVISER_KEY)} onChange={(on) => change(tickOps(row, ADVISER_KEY, on, today), { message: on ? 'Ticked' : 'Unticked' })} title="I’ve talked to an adviser" body="" />
          </div>
        </section>

        {sum.kind !== 'retirement_split' && (
          <Link to="/plan" search={{ try: 'bill' }} hash="what-if" className="flex min-h-14 items-center gap-3.5 rounded-[22px] bg-card px-4 py-3.5 text-ink no-underline shadow-card">
            <span className="grid size-11 flex-none place-items-center rounded-full bg-warm text-soft" aria-hidden="true">
              <Icon name="home" size={20} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-base font-semibold">Thinking about keeping the home?</span>
              <span className="block text-sm text-soft">Try the new monthly cost in Plan ahead first.</span>
            </span>
            <Icon name="chevron" size={16} />
          </Link>
        )}

        <div className="grid gap-1">
          <p className="text-[13px] font-bold tracking-[0.03em] text-soft uppercase">Read more</p>
          {[
            ['before-you-decide', 'Before you decide anything'],
            ['is-a-big-sum-taxed', 'Is it taxed?'],
            ['choosing-an-adviser', 'Choosing an adviser'],
          ].map(([slug, title]) => (
            <Link key={slug} to="/learn/$slug" params={{ slug: slug! }} className="flex min-h-11 items-center justify-between text-base font-semibold">
              {title} <Icon name="chevron" size={16} />
            </Link>
          ))}
        </div>

        <div className="flex flex-wrap justify-center gap-x-6">
          <Link to="/big-sum" search={{ add: true }} className={smallLink + ' inline-flex min-h-11 items-center'}>
            Add another big sum
          </Link>
          <button type="button" className={smallLink + ' min-h-11 text-soft'} onClick={() => change([{ kind: 'delete', list: 'bigSums', id: row.id }], { message: 'Big sum removed' })}>
            Remove this big sum
          </button>
        </div>
      </Stack>
      <Disclaimer />
    </>
  )
}

function Stage({ n, title, sub, children }: { n: number; title: string; sub: string; children: ReactNode }) {
  return (
    <section className="grid gap-2.5" aria-labelledby={`stage-${n}`}>
      <div className="mt-2 flex items-center gap-3">
        <span className="grid size-9 flex-none place-items-center rounded-full bg-sage-bg font-semibold text-sage-dark" aria-hidden="true">
          {n}
        </span>
        <div>
          <h2 id={`stage-${n}`} className="text-[22px]">
            {title}
          </h2>
          <p className="text-sm text-soft">{sub}</p>
        </div>
      </div>
      {children}
    </section>
  )
}

function Tick({ checked, onChange, title, body, children }: { checked: boolean; onChange: (on: boolean) => void; title: string; body: string; children?: ReactNode }) {
  return (
    <div className="rounded-[22px] bg-card px-4 py-3.5 shadow-card">
      <label className="flex min-h-11 cursor-pointer items-start gap-3">
        <input type="checkbox" className="mt-0.5 size-6 flex-none accent-sage" checked={checked} onChange={(e) => onChange(e.target.checked)} />
        <span className="min-w-0">
          <span className={`block text-base font-semibold ${checked ? 'text-soft line-through' : ''}`}>{title}</span>
          {body && <span className="mt-0.5 block text-[15px] text-soft">{body}</span>}
        </span>
      </label>
      {children}
    </div>
  )
}

function TaxStep({ v, today }: { v: BigSumView; today: string }) {
  const { change } = useChange()
  const [text, setText] = useState(v.row.tax_set_aside ? String(v.row.tax_set_aside) : '')
  const [err, setErr] = useState('')
  const ticked = v.ticked.has('pause:tax')
  function save() {
    const n = text.trim() === '' ? null : roundMoney(parseAmount(text))
    if (n != null && !(n >= 0 && n <= v.sum.amount)) return setErr(`Enter an amount up to ${fmt(v.sum.amount)}.`)
    setErr('')
    change([{ kind: 'update', list: 'bigSums', id: v.row.id, patch: { tax_set_aside: n && n > 0 ? n : null } }, ...(ticked ? [] : tickOps(v.row, 'pause:tax', true, today))], { message: n ? `${fmt(n)} kept for tax` : 'Saved' })
  }
  return (
    <Tick checked={ticked} onChange={(on) => change(tickOps(v.row, 'pause:tax', on, today), { message: on ? 'Ticked' : 'Unticked' })} title="Find out if tax is due" body={TAX_NOTE[v.sum.kind]}>
      {!v.retirement && (
        <div className="mt-2.5 grid gap-1.5 pl-9">
          <label htmlFor="tax-amount" className="text-[15px] font-semibold">
            Money to keep for tax (optional)
          </label>
          <div className="flex gap-2">
            <input id="tax-amount" className={inputCls} type="number" inputMode="decimal" step="any" placeholder="0" value={text} onChange={(e) => setText(e.target.value)} />
            <button type="button" className={btn('ghost', 'sm', 'flex-none')} onClick={save}>
              Save
            </button>
          </div>
          <p className="text-sm text-soft">Only if a professional told you an amount. It comes first in your plan.</p>
          <p className="text-sm text-rose empty:hidden" role="alert">
            {err}
          </p>
        </div>
      )}
    </Tick>
  )
}

function ExtraMonths({ row }: { row: Row<'big_sums'> }) {
  const { change } = useChange()
  return (
    <div className="rounded-[22px] bg-warm px-4 py-3">
      <p id="extra-q" className="text-[15px] font-semibold">
        Extra months of bills, groceries and transport to keep ready
      </p>
      <p className="text-sm text-soft">On top of your safety cushion, for a job change, a move or a big repair.</p>
      <div className="mt-2 flex gap-2" role="radiogroup" aria-labelledby="extra-q">
        {[0, 3, 6].map((m) => (
          <button
            key={m}
            type="button"
            role="radio"
            aria-checked={row.extra_months === m}
            onClick={() => change([{ kind: 'update', list: 'bigSums', id: row.id, patch: { extra_months: m } }])}
            className={`min-h-11 flex-1 rounded-full text-sm font-semibold ${row.extra_months === m ? 'bg-sage text-on-sage' : 'bg-card text-ink'}`}
          >
            {m === 0 ? 'None' : `${m} months`}
          </button>
        ))}
      </div>
    </div>
  )
}

function detail(s: BigSumStep, v: BigSumView, cushionTarget: number): string | null {
  if (s.kind === 'cushion') return s.amount >= s.need ? `That takes your cushion to ${fmt(cushionTarget)}, so hard months are covered.` : `Your cushion needs ${fmt(s.need)} in all. This is what’s left of the sum for it.`
  if (s.kind === 'debt') {
    const rate = s.interestRate != null ? `${s.interestRate}% interest. ` : 'Add its interest rate on What’s mine. '
    return s.clears ? `${rate}Paying it off frees ${fmt(s.freesMonthly ?? 0)} a month.` : `${rate}It owes ${fmt(s.need)} in all.`
  }
  if (s.kind === 'extra') return `${v.sum.extraMonths} months of your bills and essentials.`
  if (s.kind === 'goal') return s.amount >= s.need ? 'That finishes this goal.' : `It needs ${fmt(s.need)} in all.`
  return null
}

function StepCard({ v, step, data, today }: { v: BigSumView; step: BigSumStep; data: HouseholdData; today: string }) {
  const { change } = useChange()
  const { view } = useMoney()
  const [open, setOpen] = useState(false)
  const [text, setText] = useState(String(step.amount))
  const [err, setErr] = useState('')
  const title = stepTitle(step, v.sum.extraMonths)
  const isNext = v.plan.next?.key === step.key

  if (step.done)
    return (
      <div className="flex items-center gap-3 rounded-[22px] bg-sage-bg px-4 py-3.5 text-sage-dark" data-testid={`step-${step.key}`}>
        <span className="grid size-8 flex-none place-items-center rounded-full bg-sage text-on-sage" aria-hidden="true">
          <Icon name="check" size={16} strokeWidth={2.4} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-base font-semibold">{title}</span>
          <span className="block text-sm">
            {fmt(step.amount)} · Done {step.doneOn ? shortDate(step.doneOn) : ''}
          </span>
        </span>
      </div>
    )

  const action = stepAction(step, v.plan, fmt)
  const max = Math.min(step.kind === 'debt' ? step.need : Infinity, v.plan.notUsed)
  function save() {
    const n = roundMoney(parseAmount(text))
    if (!(n > 0)) return setErr('Enter the amount.')
    if (n > max) return setErr(`That’s more than ${step.kind === 'debt' ? 'it owes or ' : ''}what’s left of the sum (${fmt(max)}).`)
    setErr('')
    setOpen(false)
    change(stepOps(data, v.row, step, n, today), { message: `${title}: done` })
  }

  return (
    <div className={`rounded-[22px] bg-card px-4 py-4 shadow-card ${isNext ? 'ring-2 ring-sage-bar' : ''}`} data-testid={`step-${step.key}`}>
      {isNext && <p className="mb-1 text-[13px] font-bold tracking-[0.03em] text-sage uppercase">Next step</p>}
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="font-sans text-[17px] font-semibold">{title}</h3>
        <b className="flex-none text-[17px] font-semibold tabular-nums">{fmt(step.amount)}</b>
      </div>
      <p className="mt-1 text-[15px] text-soft">{detail(step, v, view?.ef.target ?? 0)}</p>
      <p className="mt-1.5 text-[15px]">{action.how}</p>
      {open ? (
        <div className="mt-3 grid gap-2">
          <label htmlFor={`amt-${step.key}`} className="text-[15px] font-semibold">
            {action.ask}
          </label>
          <div className="flex gap-2">
            <input id={`amt-${step.key}`} className={inputCls} type="number" inputMode="decimal" step="any" value={text} onChange={(e) => setText(e.target.value)} />
            <button type="button" className={btn('solid', 'sm', 'flex-none')} onClick={save}>
              Save
            </button>
          </div>
          <p className="text-sm text-soft">We filled in {fmt(step.amount)}. If it was a different amount, change it before you save.</p>
          <p className="text-sm text-rose empty:hidden" role="alert">
            {err}
          </p>
          <button type="button" className={smallLink + ' justify-self-start'} onClick={() => setOpen(false)}>
            Cancel
          </button>
        </div>
      ) : (
        <button type="button" className={btn(isNext ? 'solid' : 'ghost', 'sm', 'mt-3 w-full')} onClick={() => (setText(String(step.amount)), setOpen(true))}>
          {action.button}
        </button>
      )}
    </div>
  )
}
