import { createFileRoute } from '@tanstack/react-router'
import { agreementsLabel, getsSupport, hasFormerPartner, isWidowed, showsAgreements, showsFormerPartnerItems, supportLabel } from '~/lib/kids'
import { AddSpendingButton, useSheets, type FormValues } from '~/components/Sheets'
import { MoreCard } from '~/components/nav'
import { usePdfExport } from '~/components/usePdfExport'
import { BigSumCard } from '~/components/BigSumCard'
import { PageLoading, useMoney } from '~/components/useMoney'
import { Card, Disclaimer, GroupLabel, Head, ItemRow, ListCard, Pill, Stack, btn, switchCls } from '~/components/ui'
import { monthlyFromPay, roundMoney, type Owner, type PayEvery } from '~/lib/finance'
import { DAY_OPTIONS, dayValue, isDate, readDay } from '~/lib/days'
import { formatMoney as fmt } from '~/lib/format'
import { checkedWords } from '~/lib/balances'
import { CheckBalances } from '~/components/CheckBalances'
import { CheckDebts } from '~/components/CheckDebts'
import { HELP } from '~/lib/field-help'
import { ordinal } from '~/lib/dates'
import { useChange, type Row as DbRow } from '~/lib/household'

export const Route = createFileRoute('/_app/money')({
  head: () => ({ meta: [{ title: 'What’s mine · Monelle' }] }),
  component: Money,
})

type Income = DbRow<'income_sources'>
type Account = DbRow<'financial_accounts'>
type Debt = DbRow<'debts'>

const OWNERS: [Owner, string][] = [
  ['mine', 'Mine'],
  ['joint', 'Joint'],
  ['former_partner', 'Former partner'],
]
const ACCOUNT_TYPES = ['checking', 'savings', 'retirement', 'investment', 'property', 'other'] as const
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const money = (v: unknown) => Math.max(0, roundMoney(Number(v) || 0))
const PAY_EVERY: [PayEvery, string][] = [
  ['monthly', 'Once a month'],
  ['two_weeks', 'Every two weeks'],
  ['weekly', 'Every week'],
]
const asOwner = (v: unknown): Owner => (OWNERS.some(([o]) => o === v) ? (v as Owner) : 'mine')
const text = (v: unknown, max = 60) => String(v ?? '').slice(0, max)

function Money() {
  const { view, error } = useMoney()
  const { openForm } = useSheets()
  const { change } = useChange()
  const pdf = usePdfExport()
  if (!view) return <PageLoading error={error} />
  const { data, today, position: pos } = view
  const widowed = isWidowed(data)
  const showFormer = showsFormerPartnerItems(data)
  const ownerField = (value: Owner) => ({
    key: 'owner',
    label: 'Whose is it',
    type: 'select' as const,
    info: showFormer ? HELP.owner : HELP.ownerWidowed,
    value,
    options: OWNERS.filter(([o]) => showFormer || o !== 'former_partner'),
  })
  const mine = <X extends { owner: Owner }>(xs: X[], o: Owner) => xs.filter((x) => x.owner === o)

  const monthlyPay = (v: FormValues) => v.kind === 'support' || v.every === 'monthly'

  function editIncome(x: Income | null) {
    openForm({
      title: x ? 'Edit income' : 'Add income',
      sub: 'Money that comes in each month, after tax.',
      fields: [
        { key: 'name', label: 'Name', value: x?.name, placeholder: 'e.g. Pay, pension or benefits' },
        {
          key: 'kind',
          label: 'Type',
          type: 'select',
          info: HELP.incomeType,
          value: x?.is_support ? 'support' : 'mine',
          options: [
            ['mine', 'My own income'],
            ['support', 'Support from a former partner'],
          ],
        },
        { key: 'every', label: 'How often does it arrive?', type: 'select', value: x?.frequency ?? 'monthly', options: PAY_EVERY, when: (v) => v.kind !== 'support' },
        { key: 'amount', label: 'Amount each month', type: 'number', value: x?.amount, info: HELP.incomeAmount, when: monthlyPay },
        { key: 'day', label: 'Which day does it arrive?', type: 'select', value: dayValue(x?.pay_day, !!x && x.day_checked !== false), options: DAY_OPTIONS, info: HELP.payDay, when: monthlyPay },
        { key: 'each', label: 'Amount each time', type: 'number', value: x?.pay_amount, info: HELP.incomeAmount, when: (v) => !monthlyPay(v) },
        { key: 'next', label: 'Your next pay day', type: 'date', value: x?.next_pay_on, hint: 'Leave it empty if you’re not sure.', when: (v) => !monthlyPay(v) },
      ],
      onSave: (v: FormValues) => {
        const name = text(v.name)
        if (!name) return 'Add a name.'
        const support = v.kind === 'support'
        const every: PayEvery = support ? 'monthly' : (PAY_EVERY.find(([k]) => k === v.every)?.[0] ?? 'monthly')
        const monthly = every === 'monthly'
        const each = money(monthly ? v.amount : v.each)
        if (!(each > 0)) return monthly ? 'Enter the monthly amount.' : 'Enter how much arrives each time.'
        const day = monthly ? readDay(v.day) : null
        const next = !monthly && isDate(v.next) ? v.next : null
        const patch = {
          name,
          amount: monthlyFromPay(each, every),
          frequency: every,
          pay_amount: monthly ? null : each,
          next_pay_on: next,
          // Not sure yet: keep what's there, or the end of the month for support so it's never called late too early.
          pay_day: day ?? x?.pay_day ?? (support ? 28 : 1),
          day_checked: monthly ? day !== null : next !== null,
          is_support: support,
          owner: (support ? 'former_partner' : 'mine') as Owner,
        }
        if (x) change([{ kind: 'update', list: 'income', id: x.id, patch }], { message: 'Saved' })
        else change([{ kind: 'insert', list: 'income', row: { id: crypto.randomUUID(), ...patch } }], { message: 'Added' })
      },
      onDelete: x ? () => void change([{ kind: 'delete', list: 'income', id: x.id }], { message: 'Removed' }) : undefined,
    })
  }

  function editAccount(x: Account | null, owner: Owner = 'mine') {
    openForm({
      title: x ? 'Edit account' : 'Add an account',
      sub: 'Only accounts marked Mine count as yours. Savings marked Mine count toward your safety cushion.',
      fields: [
        { key: 'name', label: 'Name', value: x?.name, placeholder: 'e.g. Everyday checking' },
        { key: 'inst', label: 'Bank (optional)', value: x?.institution, info: HELP.institution },
        { key: 'type', label: 'Type', type: 'select', value: x?.account_type ?? 'checking', options: ACCOUNT_TYPES.map((t) => [t, cap(t)]), info: HELP.accountType },
        { key: 'bal', label: 'Balance or value', type: 'number', value: x?.balance, info: HELP.accountBalance },
        ownerField(x?.owner ?? owner),
      ],
      onSave: (v) => {
        const name = text(v.name)
        if (!name) return 'Add a name.'
        const type = ACCOUNT_TYPES.find((t) => t === v.type) ?? 'other'
        const patch = { name, institution: text(v.inst) || null, account_type: type, balance: money(v.bal), owner: asOwner(v.owner), updated_at: new Date().toISOString() }
        if (x) change([{ kind: 'update', list: 'accounts', id: x.id, patch }], { message: 'Saved' })
        else change([{ kind: 'insert', list: 'accounts', row: { id: crypto.randomUUID(), ...patch } }], { message: 'Added' })
      },
      onDelete: x ? () => void change([{ kind: 'delete', list: 'accounts', id: x.id }], { message: 'Removed' }) : undefined,
    })
  }

  function editDebt(x: Debt | null, owner: Owner = 'mine') {
    openForm({
      title: x ? 'Edit debt' : 'Add a debt',
      sub: 'Minimum payments on debts marked Mine are included in your fixed bills.',
      fields: [
        { key: 'name', label: 'Name', value: x?.name, placeholder: 'e.g. Credit card' },
        { key: 'lender', label: 'Lender (optional)', value: x?.lender, info: HELP.lender },
        { key: 'bal', label: 'Amount owed', type: 'number', value: x?.balance, info: HELP.debtBalance },
        { key: 'rate', label: 'Interest rate %', type: 'number', value: x?.interest_rate, info: HELP.interestRate },
        { key: 'min', label: 'Minimum payment each month', type: 'number', optional: true, value: x && !x.payment_checked ? null : x?.minimum_payment, hint: 'Leave it empty if you’re not sure.', info: HELP.minimumPayment },
        ownerField(x?.owner ?? owner),
      ],
      onSave: (v) => {
        const name = text(v.name)
        if (!name) return 'Add a name.'
        const rate = Number(v.rate)
        if (rate > 100) return 'Enter the interest rate as a percentage, like 19.9.'
        const patch = { name, lender: text(v.lender) || null, balance: money(v.bal), interest_rate: rate > 0 ? roundMoney(rate) : null, minimum_payment: money(v.min), payment_checked: v.min !== '', owner: asOwner(v.owner), updated_at: new Date().toISOString() }
        if (x) change([{ kind: 'update', list: 'debts', id: x.id, patch }], { message: 'Saved' })
        else change([{ kind: 'insert', list: 'debts', row: { id: crypto.randomUUID(), ...patch } }], { message: 'Added' })
      },
      onDelete: x ? () => void change([{ kind: 'delete', list: 'debts', id: x.id }], { message: 'Removed' }) : undefined,
    })
  }

  const typeLabel = (a: Account) => (a.account_type === 'checking' ? 'Everyday account' : a.account_type === 'retirement' ? 'Retirement or pension' : cap(a.account_type))
  const accountRow = (a: Account) => (
    <ItemRow
      key={a.id}
      onClick={() => editAccount(a)}
      label={`Edit ${a.name}`}
      title={a.name}
      sub={[...(a.owner === 'mine' && a.account_type === 'savings' ? ['Counts toward your safety cushion'] : [a.institution, typeLabel(a)]), checkedWords(a.updated_at, today)].filter(Boolean).join(' · ')}
      right={fmt(a.balance)}
    />
  )
  const debtRow = (d: Debt) => (
    <ItemRow
      key={d.id}
      onClick={() => editDebt(d)}
      label={`Edit ${d.name}`}
      title={d.name}
      sub={[d.lender, d.interest_rate ? `${d.interest_rate}% interest` : null, d.payment_checked ? `Pay at least ${fmt(d.minimum_payment)} a month` : 'Monthly payment not checked', d.note, checkedWords(d.updated_at, today)].filter(Boolean).join(' · ')}
      right={fmt(d.balance)}
    />
  )
  /** Owned and owed, each under its own heading, so nobody has to read a minus sign (joint and former partner). */
  const split = (accounts: Account[], debts: Debt[], labels: [string, string], empty: string) => (
    <>
      {accounts.length > 0 && <GroupLabel className="mt-0 pt-3">{labels[0]}</GroupLabel>}
      {accounts.length > 0 && <div className="[&>*+*]:border-t [&>*+*]:border-line">{accounts.map(accountRow)}</div>}
      {debts.length > 0 && <GroupLabel className="mt-0 pt-3">{labels[1]}</GroupLabel>}
      {debts.length > 0 && <div className="[&>*+*]:border-t [&>*+*]:border-line">{debts.map(debtRow)}</div>}
      {accounts.length + debts.length === 0 && <p className="py-3 text-[15px] text-soft">{empty}</p>}
    </>
  )
  const addBtns = (owner: Owner, labels: [string, string]) => (
    <div className="grid grid-cols-2 gap-2">
      <button type="button" className={btn('ghost', 'sm', 'px-2')} onClick={() => editAccount(null, owner)}>
        {labels[0]}
      </button>
      <button type="button" className={btn('ghost', 'sm', 'px-2')} onClick={() => editDebt(null, owner)}>
        {labels[1]}
      </button>
    </div>
  )

  const myAccounts = mine(data.accounts, 'mine')
  const myDebts = mine(data.debts, 'mine')
  const jointAccounts = mine(data.accounts, 'joint')
  const jointDebts = mine(data.debts, 'joint')
  const exAccounts = mine(data.accounts, 'former_partner')
  const exDebts = mine(data.debts, 'former_partner')
  const hasSupport = getsSupport(data)
  const hasAgreements = showsAgreements(data)

  return (
    <>
      <Head title="What’s mine" sub="Your money coming in, your accounts and what you owe. Shared things are kept apart." back={{ to: '/more' }} action={<AddSpendingButton />} />
      <Stack className="max-w-[640px]">
        <Card>
          <p className="text-base text-soft">What’s yours, after what you owe</p>
          <p className="soft text-[48px] leading-[1.1]" data-testid="net-position">
            {fmt(pos.net)}
          </p>
          <p className="mt-1 text-[15px] text-soft">
            The {fmt(pos.assets)} you own, take away the {fmt(pos.debts)} you owe.
          </p>
        </Card>

        <CheckDebts data={data} />
        <CheckBalances data={data} today={today} />

        <section data-testid="owned" className="overflow-hidden rounded-[26px] bg-card shadow-card">
          <SumHead title="What you own" sub="Money and savings in your name" total={fmt(pos.assets)} tone="bg-sage-bg text-sage-dark" />
          <div className="px-5 py-1 [&>*+*]:border-t [&>*+*]:border-line">
            {myAccounts.map(accountRow)}
            {myAccounts.length === 0 && <p className="py-3.5 text-[15px] text-soft">Nothing added yet. Add your bank account first.</p>}
          </div>
          <div className="px-5 pb-4">
            <button type="button" className={btn('ghost', 'sm')} onClick={() => editAccount(null, 'mine')}>
              Add an account
            </button>
          </div>
        </section>

        <section data-testid="owed" className="overflow-hidden rounded-[26px] bg-card shadow-card">
          <SumHead title="What you owe" sub="Cards and loans to pay back" total={fmt(pos.debts)} tone="bg-peach text-amber" />
          <div className="px-5 py-1 [&>*+*]:border-t [&>*+*]:border-line">
            {myDebts.map(debtRow)}
            {myDebts.length === 0 && <p className="py-3.5 text-[15px] text-soft">{data.profile.no_debts ? 'Nothing owed.' : 'Nothing added yet.'}</p>}
          </div>
          <div className="px-5 pb-4">
            <button type="button" className={btn('ghost', 'sm')} onClick={() => editDebt(null, 'mine')}>
              Add a debt
            </button>
          </div>
        </section>
        {data.debts.length === 0 && (
          <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-[22px] bg-card px-[18px] py-3.5 shadow-card">
            <span className="min-w-0 flex-1">
              <span className="block text-base font-semibold">I don’t have any debts</span>
              <span className="block text-sm text-soft">No cards, loans or overdrafts in your name. Turn this off if that changes.</span>
            </span>
            <input
              type="checkbox"
              role="switch"
              className={switchCls}
              checked={data.profile.no_debts}
              onChange={(e) => change([{ kind: 'profile', patch: { no_debts: e.target.checked } }], { message: e.target.checked ? 'Noted: no debts' : 'Saved' })}
            />
          </label>
        )}

        <BigSumCard data={data} today={today} where="money" />

        <div id="income" className="scroll-mt-20">
          <GroupLabel>Money coming in</GroupLabel>
        </div>
        <ListCard>
          {data.income.map((i) => {
            const received = data.receipts.some((r) => r.income_source_id === i.id && r.month === data.month && r.status !== 'missed')
            return (
              <ItemRow
                key={i.id}
                onClick={() => editIncome(i)}
                label={`Edit ${i.name}`}
                title={i.name}
                sub={`${i.frequency !== 'monthly' ? `${fmt(i.pay_amount ?? 0)} every ${i.frequency === 'weekly' ? 'week' : 'two weeks'}. This is the monthly amount` : i.day_checked === false ? 'Each month, day not checked' : `Each month on the ${ordinal(i.pay_day)}`}${i.is_support ? (received ? ' · arrived this month' : ' · not arrived yet') : ''}`}
                right={fmt(i.amount)}
              />
            )
          })}
          {data.income.length === 0 && <p className="py-3.5 text-[15px] text-soft">Nothing added yet.</p>}
        </ListCard>
        <button type="button" className={btn('ghost', 'sm', 'justify-self-start')} onClick={() => editIncome(null)}>
          Add income
        </button>

        {(hasSupport || hasAgreements) && (
          <MoreCard
            items={[
              ...(hasSupport ? [{ to: '/child-support' as const, icon: 'support' as const, label: `${supportLabel(data)} record` }] : []),
              ...(hasAgreements ? [{ to: '/agreements' as const, icon: 'shared' as const, label: agreementsLabel(data) }] : []),
            ]}
            review={0}
            discreet={false}
          />
        )}

        <div className="rounded-[22px] bg-slate-bg px-[18px] py-3.5 text-slate" data-testid="joint">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-sans text-base font-semibold">Joint, kept separate</h2>
            <Pill tone="white">Not counted</Pill>
          </div>
          <p className="mt-1 text-[15px]">
            Not counted in your {fmt(pos.net)}.{' '}
            {widowed
              ? 'For things you shared with your partner, ask the bank or company what happens now. Once something is only yours, tap it, then change Whose is it to Mine.'
              : !hasFormerPartner(data)
                ? 'These are things in your name and someone else’s.'
                : data.profile.situation === 'divorced'
                  ? 'Who keeps joint things is set out in your divorce papers, not here.'
                  : 'How joint things are divided is settled in your separation agreement, not here.'}
          </p>
          <div className="mt-2 rounded-[18px] bg-card px-4 py-0.5">{split(jointAccounts, jointDebts, ['Owned together', 'Owed together'], 'Nothing joint added.')}</div>
          <p className="mt-2 text-[15px]">
            Owned together: {fmt(pos.jointAssets)} · Owed together: {fmt(pos.jointDebts)}
          </p>
          <div className="mt-2.5">{addBtns('joint', ['Add joint account', 'Add joint debt'])}</div>
        </div>

        {showFormer && (
          <details className="group rounded-[22px] bg-card px-[18px] shadow-card">
            <summary className="flex min-h-[64px] cursor-pointer list-none items-center gap-3.5 [&::-webkit-details-marker]:hidden">
              <span className="flex-1">
                <span className="block text-base font-semibold">Former partner’s</span>
                <span className="block text-sm text-soft">For your records only. Not counted anywhere.</span>
              </span>
              <span className="text-dashed transition-transform group-open:rotate-90">
                <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M9 5l7 7-7 7" />
                </svg>
              </span>
            </summary>
            <div className="border-t border-line">{split(exAccounts, exDebts, ['What they own', 'What they owe'], 'Nothing added.')}</div>
            <div className="pb-3.5">{addBtns('former_partner', ['Add their account', 'Add their debt'])}</div>
          </details>
        )}

        <button type="button" className={btn('plain', 'md', 'w-full')} onClick={() => void pdf.run('summary', data, today)} disabled={pdf.busy !== null}>
          {pdf.busy === 'summary' ? 'Making PDF…' : 'Summary for my lawyer (PDF)'}
        </button>
        <p className="text-center text-[13px] text-soft">One PDF with your income, bills, what you own and owe{hasSupport || hasAgreements ? ', support payments and agreements' : ''}. It’s made on this phone or computer; nothing is uploaded.</p>
      </Stack>
      <Disclaimer />
    </>
  )
}

/** The coloured top of "What you own" and "What you owe": the name, a plain line, and the total. */
function SumHead({ title, sub, total, tone }: { title: string; sub: string; total: string; tone: string }) {
  return (
    <div className={`flex items-center justify-between gap-3 px-5 py-3.5 ${tone}`}>
      <div className="min-w-0">
        <h2 className="text-[22px]">{title}</h2>
        <p className="text-[15px]">{sub}</p>
      </div>
      <p className="soft flex-none text-[26px] leading-none">{total}</p>
    </div>
  )
}
