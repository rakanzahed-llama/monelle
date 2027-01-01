/**
 * The lawyer summary and the support payment history, as plain data (sections,
 * paragraphs and tables of text). pdf.ts draws them; tests read them directly.
 * Every figure comes from finance.ts.
 */
import { everyWords } from './days'
import {
  arrangementChecks,
  childCostLedger,
  monthSpending,
  plan,
  nextBillDate,
  position,
  supportSummary,
  type Bucket,
  type IsoDate,
  type Owner,
  type SupportEntryStatus,
  noAmountSet,
} from './finance'
import { getsSupport, hasChildren, hasFormerPartner, showsFormerPartnerItems } from './kids'
import { formatMoney } from './format'
import { ordinal } from './dates'
import { toArrangementPayments, toArrangements, toChildCosts, toHousehold, toSupportRecords, toSupportSources, type HouseholdData } from './household-data'

export const REPORT_FOOTER = 'Prepared from her own records. Not legal or financial advice.'

export interface ReportTable {
  columns: string[]
  /** Right-align number columns. */
  numeric?: boolean[]
  rows: string[][]
  /** A bold last row. */
  total?: string[]
}

export type ReportBlock = { kind: 'p'; text: string } | { kind: 'h3'; text: string } | { kind: 'table'; table: ReportTable }

export interface ReportSection {
  heading: string
  blocks: ReportBlock[]
}

export interface Report {
  title: string
  /** Her name, as she entered it. */
  name: string
  generatedOn: IsoDate
  sections: ReportSection[]
  footer: string
}

/** Two decimals always: these go to a lawyer. */
const money = (n: number) => formatMoney(n, 2)
const p = (text: string): ReportBlock => ({ kind: 'p', text })
const h3 = (text: string): ReportBlock => ({ kind: 'h3', text })
const table = (t: ReportTable): ReportBlock => ({ kind: 'table', table: t })

/** "18 Nov 2026" — unambiguous in any country. */
export function reportDate(iso: IsoDate): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
}
const monthLabel = (iso: IsoDate) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })

export const SUPPORT_STATUS_LABEL: Record<SupportEntryStatus, string> = {
  received: 'Received',
  partial: 'Partial',
  late: 'Late',
  missed: 'Missed',
  unmarked: 'Not recorded',
  due: 'Not due yet',
}

const OWNER_LABEL: Record<Owner, string> = { mine: 'Mine', joint: 'Joint', former_partner: 'Former partner' }
const BUCKET_LABEL: Record<Bucket, string> = { fixed: 'Bills', variable: 'Groceries and transport', flexible: 'Spending money' }
const ACCOUNT_LABEL: Record<string, string> = { checking: 'Checking', savings: 'Savings', retirement: 'Retirement', investment: 'Investment', property: 'Property', other: 'Other' }

const displayName = (d: HouseholdData) => d.profile.first_name.trim() || 'Not given'

export function reportFileName(kind: 'summary' | 'support', today: IsoDate): string {
  return kind === 'summary' ? `financial-summary-${today}.pdf` : `support-payment-history-${today}.pdf`
}

// ---------------------------------------------------------------- sections

function incomeSection(d: HouseholdData): ReportSection {
  const h = toHousehold(d)
  const rows = d.income.map((i) => [i.name, i.is_support ? 'Support from former partner' : 'Own income', i.frequency === 'weekly' ? 'Every week' : i.frequency === 'two_weeks' ? 'Every two weeks' : i.day_checked === false ? '' : ordinal(i.pay_day), money(i.amount)])
  return {
    heading: 'Income',
    blocks: rows.length
      ? [p('Money that comes in each month, after tax.'), table({ columns: ['Source', 'Type', 'Usually arrives', 'Monthly'], numeric: [false, false, false, true], rows, total: ['Total', '', '', money(plan(h).income)] })]
      : [p('No income recorded.')],
  }
}

function expensesSection(d: HouseholdData, today: IsoDate): ReportSection {
  const h = toHousehold(d)
  const s = monthSpending(h, today)
  const pl = s.plan
  const blocks: ReportBlock[] = [
    p(
      `Monthly plan: money in ${money(pl.income)}; bills ${money(pl.fixed)}; groceries and transport ${money(pl.variable)}; ` +
        `saving ${money(pl.savings)}; left as spending money ${money(pl.flexibleAllowance)}.` +
        (pl.shortfall > 0 ? ` The plan is ${money(pl.shortfall)} short each month.` : ''),
    ),
    p('Joint bills show her share only. "Spent" is spending recorded so far this month.'),
  ]
  for (const bucket of ['fixed', 'variable', 'flexible'] as const) {
    const cats = d.categories.filter((c) => c.bucket === bucket)
    if (!cats.length) continue
    const rows = cats.map((c) => {
      const cs = s.categories.find((x) => x.categoryId === c.id)
      return [
        c.name + (c.every_months > 1 ? ` (${money(c.bill_amount ?? 0)} ${everyWords(c.every_months)})` : ''),
        OWNER_LABEL[c.owner] + (c.owner === 'joint' && c.split_pct ? ` (her share ${c.split_pct}%)` : ''),
        bucket === 'fixed' && c.due_day && c.day_checked !== false ? (c.next_due_on ? reportDate(nextBillDate(h.categories.find((x) => x.id === c.id)!, today) ?? c.next_due_on) : ordinal(c.due_day)) : '',
        noAmountSet(c.bucket, c.monthly_limit) ? 'No set amount' : money(c.monthly_limit),
        money(cs?.spent ?? 0),
      ]
    })
    const planned = bucket === 'fixed' ? pl.fixed : bucket === 'variable' ? pl.variable : cats.some((c) => noAmountSet(c.bucket, c.monthly_limit)) ? Math.max(0, pl.flexibleAllowance) : pl.flexiblePlanned
    const spent = s.categories.filter((c) => c.bucket === bucket).reduce((t, c) => t + Math.round(c.spent * 100), 0) / 100
    blocks.push(h3(BUCKET_LABEL[bucket]))
    blocks.push(table({ columns: ['Category', 'Whose', 'Due', 'Monthly', 'Spent'], numeric: [false, false, false, true, true], rows, total: ['Total', '', '', money(planned), money(spent)] }))
  }
  if (d.goals.length) {
    blocks.push(h3('Saving each month'))
    blocks.push(table({ columns: ['Goal', 'Monthly'], numeric: [false, true], rows: d.goals.map((g) => [g.title, money(g.monthly_contribution)]), total: ['Total', money(pl.savings)] }))
  }
  return { heading: 'Monthly expenses', blocks }
}

/** The day each balance was last typed in or confirmed, so a lawyer can see how current it is. */
const asOf = (updatedAt: string) => (/^\d{4}-\d{2}-\d{2}/.test(updatedAt) ? reportDate(updatedAt.slice(0, 10)) : '')

function assetsSection(d: HouseholdData): ReportSection {
  const pos = position(toHousehold(d))
  const blocks: ReportBlock[] = [p(`What is hers (items marked Mine only): ${money(pos.assets)} owned minus ${money(pos.debts)} owed = ${money(pos.net)}. ${showsFormerPartnerItems(d) ? 'Joint and former partner items' : 'Joint items'} are listed separately and not counted.`)]
  const groups: [Owner, number, number][] = [
    ['mine', pos.assets, pos.debts],
    ['joint', pos.jointAssets, pos.jointDebts],
    ['former_partner', pos.formerPartnerAssets, pos.formerPartnerDebts],
  ]
  for (const [owner, assetTotal, debtTotal] of groups) {
    if (owner === 'former_partner' && !showsFormerPartnerItems(d)) continue
    const accounts = d.accounts.filter((a) => a.owner === owner)
    const debts = d.debts.filter((x) => x.owner === owner)
    blocks.push(h3(owner === 'mine' ? 'Mine' : owner === 'joint' ? 'Joint (not counted as hers)' : 'Former partner (for reference only)'))
    if (!accounts.length && !debts.length) {
      blocks.push(p('Nothing recorded.'))
      continue
    }
    if (accounts.length)
      blocks.push(
        table({
          columns: ['Asset', 'Type', 'Institution', 'As of', 'Balance or value'],
          numeric: [false, false, false, false, true],
          rows: accounts.map((a) => [a.name, ACCOUNT_LABEL[a.account_type] ?? a.account_type, a.institution ?? '', asOf(a.updated_at), money(a.balance)]),
          total: ['Total assets', '', '', '', money(assetTotal)],
        }),
      )
    if (debts.length)
      blocks.push(
        table({
          columns: ['Debt', 'Lender', 'Rate', 'Minimum / month', 'As of', 'Owed'],
          numeric: [false, false, true, true, false, true],
          rows: debts.map((x) => [x.name + (x.note ? ` (${x.note})` : ''), x.lender ?? '', x.interest_rate ? `${x.interest_rate}%` : '', x.payment_checked ? money(x.minimum_payment) : 'Not given', asOf(x.updated_at), money(x.balance)]),
          total: ['Total debts', '', '', '', '', money(debtTotal)],
        }),
      )
  }
  return { heading: 'Assets and debts', blocks }
}

function supportBlocks(d: HouseholdData, today: IsoDate): ReportBlock[] {
  const sources = toSupportSources(d)
  const records = toSupportRecords(d)
  const notes = new Map(d.receipts.map((r) => [`${r.income_source_id}|${r.month}`, r.note]))
  if (!sources.length) return [p('No support payments recorded.')]
  const blocks: ReportBlock[] = []
  for (const s of sources) {
    const sum = supportSummary(s, records, today)
    const first = sum.entries[0]?.month ?? today
    blocks.push(h3(`${s.name}: ${money(s.amount)} a month${s.dayChecked === false ? '' : `, due on the ${ordinal(s.payDay)}`}`))
    if (s.dayChecked === false) blocks.push(p('The day it is due is not confirmed, so this record does not say which payments were on time.'))
    blocks.push(
      p(
        `Since ${monthLabel(first)}. In the months she recorded, ${money(sum.expectedRecorded)} was expected and ${money(sum.received)} arrived. ` +
          `Unpaid to date: ${money(sum.arrears)}.` +
          (sum.unmarked ? ` ${sum.unmarked} past month${sum.unmarked === 1 ? ' is' : 's are'} not recorded (${money(sum.unmarkedAmount)} expected) and not counted above.` : ''),
      ),
    )
    blocks.push(
      table({
        columns: ['Month', 'Due', 'Expected', 'Received', 'Date received', 'Status', 'Note'],
        numeric: [false, false, true, true, false, false, false],
        rows: sum.entries.map((e) => [
          monthLabel(e.month),
          e.dayChecked ? reportDate(e.dueDate) : '',
          money(e.expected),
          e.status === 'due' || e.status === 'unmarked' ? '' : money(e.received),
          e.receivedOn ? reportDate(e.receivedOn) : '',
          SUPPORT_STATUS_LABEL[e.status],
          notes.get(`${s.id}|${e.month}`) ?? '',
        ]),
        total: ['Total recorded', '', money(sum.expectedRecorded), money(sum.received), '', `Unpaid ${money(sum.arrears)}`, ''],
      }),
    )
  }
  return blocks
}

function childCostsSection(d: HouseholdData): ReportSection {
  const ledger = childCostLedger(toChildCosts(d))
  if (!ledger.entries.length) return { heading: 'Shared child costs', blocks: [p('No shared child costs recorded.')] }
  const who = (paidBy: 'me' | 'former_partner') => (paidBy === 'me' ? 'Her' : 'Former partner')
  const balance = (n: number) => (n > 0 ? `${money(n)} owed to her` : n < 0 ? `${money(-n)} she owes` : 'Square')
  return {
    heading: 'Shared child costs',
    blocks: [
      p(`Balance: ${ledger.net > 0 ? `her former partner owes her ${money(ledger.net)}` : ledger.net < 0 ? `she owes her former partner ${money(-ledger.net)}` : 'they are square'}. Settled items are listed but not counted.`),
      table({
        columns: ['Date', 'Item', 'Paid by', 'Her share', 'Amount', 'Running balance'],
        numeric: [false, false, false, true, true, true],
        rows: ledger.entries.map(({ item, running }) => [
          reportDate(item.date),
          item.kind === 'repayment' ? `Payment between them${item.name ? `: ${item.name}` : ''}` : item.name + (item.settled ? ' (settled)' : ''),
          who(item.paidBy),
          item.kind === 'repayment' ? '' : `${item.herSharePct}%`,
          money(item.amount),
          balance(running),
        ]),
      }),
    ],
  }
}

const PAYER = (payer: string, pct: number) => (payer === 'me' ? 'She pays' : payer === 'former_partner' ? 'Former partner pays' : `Split, her share ${pct}%`)
const STATE_LABEL = { not_started: 'Starts later', none: '', paid: 'Payment shows', due: 'Not due yet', missing: 'No payment shows' } as const

function arrangementsSection(d: HouseholdData, today: IsoDate): ReportSection {
  if (!d.arrangements.length) return { heading: 'Arrangements', blocks: [p('No arrangements recorded.')] }
  const checks = arrangementChecks(toHousehold(d), toArrangements(d), toArrangementPayments(d), today)
  const rows = d.arrangements.map((a) => {
    const c = checks.find((x) => x.id === a.id)
    return [a.title, PAYER(a.payer, a.her_share_pct), c?.linkedName ? `${c.linkedName}${c.amount !== null ? ` (${money(c.amount)})` : ''}` : '', reportDate(a.start_date), c ? STATE_LABEL[c.state] : '', a.notes ?? '']
  })
  return {
    heading: 'Arrangements',
    blocks: [
      p('Temporary agreements about who pays what, as she recorded them. "This month" shows whether a payment is recorded for bills her former partner agreed to pay.'),
      table({ columns: ['Arrangement', 'Who pays', 'Linked to', 'Since', 'This month', 'Notes'], rows }),
    ],
  }
}

// ---------------------------------------------------------------- reports

/** Everything a lawyer or mediator usually asks for, in one document. */
export interface DocumentListing {
  title: string
  kind: string
  document_date: string | null
  created_at: string
}

const KIND_LABEL: Record<string, string> = { agreement: 'Agreement', court_order: 'Court order', receipt: 'Receipt', statement: 'Statement', letter: 'Letter', other: 'Other' }

/** Names her documents (Monelle Plus), so a lawyer knows what she has. The files aren't included. */
function documentsSection(docs: readonly DocumentListing[] | null): ReportSection {
  if (!docs) return { heading: 'Documents on file', blocks: [p('The list of documents she keeps in Monelle could not be added to this copy. Please ask her about them.')] }
  return {
    heading: 'Documents on file',
    blocks: [
      p('Documents she keeps in Monelle. Copies are available from her on request.'),
      table({
        columns: ['Document', 'Type', 'Dated', 'Added'],
        rows: [...docs].sort((a, b) => (a.document_date ?? a.created_at).localeCompare(b.document_date ?? b.created_at)).map((x) => [x.title, KIND_LABEL[x.kind] ?? 'Other', x.document_date ? reportDate(x.document_date) : '', reportDate(x.created_at.slice(0, 10))]),
      }),
    ],
  }
}

/** `docs` is null when they couldn't be loaded: the summary says so, rather than leaving them out quietly. */
export function lawyerSummary(d: HouseholdData, today: IsoDate, docs: readonly DocumentListing[] | null = []): Report {
  return {
    title: 'Financial summary',
    name: displayName(d),
    generatedOn: today,
    sections: [
      incomeSection(d),
      expensesSection(d, today),
      assetsSection(d),
      // Sections that can't apply to her are left out: no "none recorded" about a former partner or children.
      ...(getsSupport(d) || hasFormerPartner(d) ? [{ heading: 'Support payments', blocks: supportBlocks(d, today) }] : []),
      ...(d.childCosts.length || (hasChildren(d) && hasFormerPartner(d)) ? [childCostsSection(d)] : []),
      ...(d.arrangements.length || hasFormerPartner(d) ? [arrangementsSection(d, today)] : []),
      ...(!docs || docs.length ? [documentsSection(docs)] : []),
    ],
    footer: REPORT_FOOTER,
  }
}

/** The full support payment record, month by month. */
export function supportHistoryReport(d: HouseholdData, today: IsoDate): Report {
  return {
    title: 'Support payment history',
    name: displayName(d),
    generatedOn: today,
    sections: [{ heading: 'Support payments', blocks: supportBlocks(d, today) }],
    footer: REPORT_FOOTER,
  }
}
