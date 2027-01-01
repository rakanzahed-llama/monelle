import type { ReactNode } from 'react'
import { useToast } from '~/components/Toast'
import { Amt, Big, Card, Grid, List, Muted, OwnerPill, Pill, Row, Stack, smallLink } from '~/components/ui'
import { arrangementChecks, childCostLedger, monthSpending, noAmountSet, position, supportSummary, type IsoDate, type Owner } from '~/lib/finance'
import { formatMoney as fmt } from '~/lib/format'
import { shortDate } from '~/lib/dates'
import { kindLabel, openDocument } from '~/lib/documents'
import { whatNow } from '~/lib/failures'
import { toArrangementPayments, toArrangements, toChildCosts, toHousehold, toSupportRecords, toSupportSources } from '~/lib/household-data'
import { SUPPORT_STATUS_LABEL } from '~/lib/reports'
import type { Share, SharedData } from '~/lib/shared-data'
import { getBrowserSupabase } from '~/lib/supabase/client'

const monthLong = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })

/** Each section she shared, read-only. Every figure comes from finance.ts, the same as she sees. */
export function SharedSections({ share, data, today }: { share: Share; data: SharedData; today: IsoDate }) {
  const has = (s: string) => share.sections.includes(s)
  return (
    <Stack>
      {has('support') && <Support data={data} today={today} />}
      {has('arrangements') && <Arrangements data={data} today={today} />}
      {has('child_costs') && <ChildCosts data={data} />}
      {has('budget') && <Budget data={data} today={today} />}
      {has('accounts') && <Accounts data={data} />}
      {has('documents') && <Documents data={data} />}
    </Stack>
  )
}

function Section({ title, children, testid }: { title: string; children: ReactNode; testid?: string }) {
  return (
    <Card data-testid={testid}>
      <h2>{title}</h2>
      {children}
    </Card>
  )
}

function Support({ data, today }: { data: SharedData; today: IsoDate }) {
  const sources = toSupportSources(data.household)
  const records = toSupportRecords(data.household)
  if (!sources.length)
    return (
      <Section title="Support payments">
        <Muted className="mt-1.5">No support payments recorded.</Muted>
      </Section>
    )
  return (
    <>
      {sources.map((s) => {
        const sum = supportSummary(s, records, today)
        return (
          <Section key={s.id} title={s.name} testid="shared-support">
            <Muted className="mt-1">
              {fmt(s.amount)} a month. Unpaid to date: <b className="text-ink">{fmt(sum.arrears)}</b>
              {sum.unmarked ? ` (${sum.unmarked} past month${sum.unmarked === 1 ? '' : 's'} not recorded)` : ''}.
            </Muted>
            <List>
              {[...sum.entries].reverse().map((e) => (
                <li key={e.month}>
                  <div>
                    <div>{monthLong(e.month)}</div>
                    <div className="text-sm text-soft">
                      {SUPPORT_STATUS_LABEL[e.status]}
                      {e.receivedOn ? ` · arrived ${shortDate(e.receivedOn)}` : ''}
                    </div>
                  </div>
                  <Amt>{e.status === 'due' || e.status === 'unmarked' ? fmt(e.expected) : `${fmt(e.received)} of ${fmt(e.expected)}`}</Amt>
                </li>
              ))}
            </List>
          </Section>
        )
      })}
    </>
  )
}

const PAYER: Record<string, string> = { me: 'She pays', former_partner: 'Former partner pays' }

function Arrangements({ data, today }: { data: SharedData; today: IsoDate }) {
  const checks = arrangementChecks(toHousehold(data.household), toArrangements(data.household), toArrangementPayments(data.household), today)
  return (
    <Section title="Arrangements">
      <List>
        {data.household.arrangements.length ? (
          data.household.arrangements.map((a) => {
            const c = checks.find((x) => x.id === a.id)
            return (
              <li key={a.id} className="!items-start">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {a.title}
                    {c?.state === 'missing' && <Pill tone="over">No payment shows</Pill>}
                    {c?.state === 'paid' && <Pill tone="ok">Paid this month</Pill>}
                  </div>
                  <div className="text-sm text-soft">
                    {PAYER[a.payer] ?? `Split, her share ${a.her_share_pct}%`}
                    {c?.linkedName ? ` · ${c.linkedName}` : ''} · since {shortDate(a.start_date)}
                  </div>
                  {a.notes && <div className="mt-0.5 text-sm break-words text-soft italic">{a.notes}</div>}
                </div>
              </li>
            )
          })
        ) : (
          <li className="text-sm text-soft">No arrangements recorded.</li>
        )}
      </List>
    </Section>
  )
}

function ChildCosts({ data }: { data: SharedData }) {
  const ledger = childCostLedger(toChildCosts(data.household))
  return (
    <Section title="Shared child costs">
      <Big>{ledger.net > 0 ? `${fmt(ledger.net)} owed to her` : ledger.net < 0 ? `${fmt(-ledger.net)} she owes` : 'Square'}</Big>
      <List>
        {[...ledger.entries].reverse().map(({ item, running }) => (
          <li key={item.id}>
            <div>
              <div>{item.kind === 'repayment' ? 'Payment between them' : item.name}</div>
              <div className="text-sm text-soft">
                {shortDate(item.date)} · {item.paidBy === 'me' ? 'she paid' : 'former partner paid'}
                {item.kind === 'repayment' ? '' : ` · her share ${item.herSharePct}%`}
                {item.settled ? ' · settled' : ` · balance ${running >= 0 ? '+' : '−'}${fmt(Math.abs(running))}`}
              </div>
            </div>
            <Amt>{fmt(item.amount)}</Amt>
          </li>
        ))}
      </List>
    </Section>
  )
}

function Budget({ data, today }: { data: SharedData; today: IsoDate }) {
  const s = monthSpending(toHousehold(data.household), today)
  const p = s.plan
  const line = (label: string, value: number) => (
    <li key={label}>
      <span>{label}</span>
      <Amt>{fmt(value)}</Amt>
    </li>
  )
  return (
    <Section title="Budget and spending">
      <List>
        {line('Money in each month', p.income)}
        {line('Bills', p.fixed)}
        {line('Groceries and transport', p.variable)}
        {line('Saving', p.savings)}
        {p.income > 0 && line('Spending money for the month', p.flexibleAllowance)}
        {p.income > 0 && line('Spending money left', s.leftThisMonth)}
      </List>
      <h3 className="mt-4">This month by category</h3>
      <List>
        {data.household.categories.map((c) => {
          const cs = s.categories.find((x) => x.categoryId === c.id)
          return (
            <li key={c.id}>
              <span>{c.name}</span>
              <Amt>
                {noAmountSet(c.bucket, c.monthly_limit) ? `${fmt(cs?.spent ?? 0)} spent` : `${fmt(cs?.spent ?? 0)} of ${fmt(c.monthly_limit)}`}
              </Amt>
            </li>
          )
        })}
      </List>
    </Section>
  )
}

function Accounts({ data }: { data: SharedData }) {
  const pos = position(toHousehold(data.household))
  const group = (owner: Owner, title: string) => {
    const accounts = data.household.accounts.filter((a) => a.owner === owner)
    const debts = data.household.debts.filter((x) => x.owner === owner)
    if (!accounts.length && !debts.length) return null
    return (
      <div className="mt-3">
        <Row>
          <h3>{title}</h3>
          <OwnerPill owner={owner} />
        </Row>
        <List>
          {accounts.map((a) => (
            <li key={a.id}>
              <span>{a.name}</span>
              <Amt>{fmt(a.balance)}</Amt>
            </li>
          ))}
          {debts.map((x) => (
            <li key={x.id}>
              <span>{x.name} (owed)</span>
              <Amt>−{fmt(x.balance)}</Amt>
            </li>
          ))}
        </List>
      </div>
    )
  }
  return (
    <Section title="What she owns and owes">
      <Big small="what’s hers, after what she owes">{fmt(pos.net)}</Big>
      <Muted>Only items marked as hers count. Joint and former partner items are shown separately.</Muted>
      <Grid>
        {group('mine', 'Hers')}
        {group('joint', 'Joint')}
        {group('former_partner', 'Former partner’s')}
      </Grid>
    </Section>
  )
}

function Documents({ data }: { data: SharedData }) {
  const toast = useToast()
  return (
    <Section title="Documents" testid="shared-documents">
      <List>
        {data.documents.length ? (
          data.documents.map((d) => (
            <li key={d.id}>
              <div className="min-w-0">
                <div>{d.title}</div>
                <div className="text-sm text-soft">
                  {kindLabel(d.kind)}
                  {d.document_date ? ` · dated ${shortDate(d.document_date)}` : ''}
                </div>
              </div>
              <button
                type="button"
                className={smallLink}
                onClick={() => void openDocument(getBrowserSupabase(), d.storage_path).then((r) => r && toast.show(`That didn’t open. ${whatNow(r.error, 'View')}`))}
              >
                View
              </button>
            </li>
          ))
        ) : (
          <li className="text-sm text-soft">No documents.</li>
        )}
      </List>
    </Section>
  )
}
