/**
 * Bank and imports: reading statements, matching vendors and suggesting what to do
 * with each transaction. Pure functions only; see CLAUDE.md "Bank and imports".
 *
 * Amounts follow the bank_items convention: positive = money out, negative = money in.
 */
import { monthEnd, monthStart, roundMoney, type Bucket, type IsoDate } from './finance'

// ---------------------------------------------------------------- providers

/** One transaction as a bank or statement gives it to us. */
export interface ImportedRow {
  /** Stable id for de-duplication, unique per user. */
  externalId: string
  description: string
  amount: number
  postedOn: IsoDate
  accountName: string | null
}

export type ImportResult =
  | { ok: true; rows: ImportedRow[]; outsideMonth: number; unreadable: number }
  | { ok: false; reason: 'empty' | 'columns'; found: string[] }

/**
 * Where transactions come from. Phase 1 has CSV only; live connections (Plaid in
 * the US, Lean or Tarabut in the GCC) will implement the same interface later,
 * on the server, so provider secrets never reach the browser.
 */
export interface BankProvider<Input> {
  readonly id: 'csv' | 'plaid' | 'lean' | 'tarabut'
  readonly label: string
  load(input: Input, today: IsoDate): Promise<ImportResult>
}

export const csvProvider: BankProvider<{ text: string; fileName: string }> = {
  id: 'csv',
  label: 'Statement upload (CSV)',
  load: async ({ text, fileName }, today) => readStatement(text, fileName, today),
}

// ---------------------------------------------------------------- CSV

/** RFC 4180-style CSV: quoted fields, doubled quotes, CRLF. Detects ";" or tab separators. */
export function parseCsv(input: string): string[][] {
  const text = input.replace(/^\uFEFF/, '')
  const firstLine = text.split(/\r?\n/, 1)[0] ?? ''
  const sep = [',', ';', '\t'].reduce((best, s) => (firstLine.split(s).length > firstLine.split(best).length ? s : best), ',')
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"'
          i++
        } else quoted = false
      } else field += c
    } else if (c === '"') quoted = true
    else if (c === sep) {
      row.push(field)
      field = ''
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else field += c
  }
  if (field || row.length) {
    row.push(field)
    rows.push(row)
  }
  return rows.filter((r) => r.some((v) => v.trim() !== ''))
}

export interface Columns {
  date: number
  description: number
  amount: number
  debit: number
  credit: number
}

/** Finds the date, description and amount (or debit/credit) columns from the header row. */
export function detectColumns(header: readonly string[]): Columns | null {
  const h = header.map((x) => x.toLowerCase().trim())
  const find = (re: RegExp, not?: RegExp) => h.findIndex((x) => re.test(x) && !(not && not.test(x)))
  const cols = {
    date: find(/date|posted/),
    description: find(/desc|merchant|payee|name|details|narrative|memo|reference|particulars/),
    amount: find(/amount|value/, /balance/),
    debit: find(/debit|withdraw|money out|paid out|outflow/),
    credit: find(/credit|deposit|money in|paid in|inflow/),
  }
  if (cols.date < 0 || cols.description < 0 || (cols.amount < 0 && cols.debit < 0)) return null
  return cols
}

/** "$1,234.50" -> 1234.5, "(12.00)" -> -12, "-3" -> -3, "12.00-" -> -12. NaN if not a number. */
export function parseMoney(raw: string): number {
  const s = raw.trim()
  if (!s) return NaN
  const negative = /^\(.*\)$/.test(s) || /^[^\d]*-/.test(s) || /-\s*$/.test(s)
  const n = parseFloat(s.replace(/[^\d.]/g, ''))
  return Number.isFinite(n) ? (negative ? -n : n) : NaN
}

const pad = (n: number) => String(n).padStart(2, '0')

/**
 * Reads statement dates. `dayFirst` decides 03/04/2026: April 3rd when true.
 * ISO (2026-11-03) and written dates ("3 Nov 2026") work either way.
 */
export function parseDate(raw: string, dayFirst: boolean): IsoDate | null {
  const s = raw.trim()
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(s)
  if (m) return valid(+m[1]!, +m[2]!, +m[3]!)
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/.exec(s)
  if (m) {
    const a = +m[1]!
    const b = +m[2]!
    let y = +m[3]!
    if (y < 100) y += 2000
    return dayFirst ? valid(y, b, a) : valid(y, a, b)
  }
  const t = Date.parse(s)
  if (Number.isNaN(t)) return null
  const d = new Date(t)
  return valid(d.getFullYear(), d.getMonth() + 1, d.getDate())
}

function valid(y: number, m: number, d: number): IsoDate | null {
  if (m < 1 || m > 12 || d < 1 || d > 31) return null
  const date = new Date(Date.UTC(y, m - 1, d))
  if (date.getUTCMonth() !== m - 1) return null
  return `${y}-${pad(m)}-${pad(d)}`
}

/** Decides day/month order for the whole file: day-first if any first number is over 12. */
function isDayFirst(values: readonly string[]): boolean {
  let dayFirst = false
  for (const v of values) {
    const m = /^(\d{1,2})[/.-](\d{1,2})[/.-]\d{2,4}/.exec(v.trim())
    if (!m) continue
    if (+m[1]! > 12) dayFirst = true
    if (+m[2]! > 12) return false
  }
  return dayFirst
}

/** Turns a CSV statement into rows for this month. Everything else is counted and left out. */
export function readStatement(text: string, fileName: string, today: IsoDate): ImportResult {
  const rows = parseCsv(text)
  if (rows.length < 2) return { ok: false, reason: 'empty', found: rows[0] ?? [] }
  const header = rows[0]!
  const cols = detectColumns(header)
  if (!cols) return { ok: false, reason: 'columns', found: header.map((x) => x.trim()).filter(Boolean) }

  const body = rows.slice(1)
  const cell = (r: string[], i: number) => (i >= 0 ? (r[i] ?? '') : '')
  const dayFirst = isDayFirst(body.map((r) => cell(r, cols.date)))
  // In a single amount column, banks that show spending as negative have some negatives.
  const spendingIsNegative = cols.amount >= 0 && body.some((r) => parseMoney(cell(r, cols.amount)) < 0)
  const first = monthStart(today)
  const last = monthEnd(today) < today ? monthEnd(today) : today

  const out: ImportedRow[] = []
  const seen = new Map<string, number>()
  let outsideMonth = 0
  let unreadable = 0
  for (const r of body) {
    const postedOn = parseDate(cell(r, cols.date), dayFirst)
    let amount = NaN
    const debit = parseMoney(cell(r, cols.debit))
    const credit = parseMoney(cell(r, cols.credit))
    if (Number.isFinite(debit) && debit !== 0) amount = Math.abs(debit)
    else if (Number.isFinite(credit) && credit !== 0) amount = -Math.abs(credit)
    else if (cols.amount >= 0) {
      const v = parseMoney(cell(r, cols.amount))
      amount = spendingIsNegative ? -v : v
    }
    if (!postedOn || !Number.isFinite(amount) || amount === 0) {
      unreadable++
      continue
    }
    if (postedOn < first || postedOn > last) {
      outsideMonth++
      continue
    }
    const description = cell(r, cols.description).replace(/\s+/g, ' ').trim().slice(0, 120) || 'Unnamed'
    const amt = roundMoney(amount)
    const key = `${postedOn}|${amt}|${description.toLowerCase()}`
    const n = (seen.get(key) ?? 0) + 1
    seen.set(key, n)
    out.push({ externalId: `csv:${key}|${n}`, description, amount: amt, postedOn, accountName: fileName.slice(0, 80) || null })
  }
  return { ok: true, rows: out, outsideMonth, unreadable }
}

// ---------------------------------------------------------------- vendors and rules

/** Card-terminal prefixes to drop from the start. */
const NOISE = new Set(['pos', 'purchase', 'debit', 'card', 'sq', 'tst', 'ach', 'visa', 'mc'])
/** Words that end the vendor name: "Venmo payment to M. Reyes" -> "venmo". */
const STOP = new Set(['payment', 'payments', 'pmt', 'to', 'from', 'for', 'ref', 'purchase', 'online', 'transfer'])

/** The vendor part of a description, lower case: "SQ *Corner Cafe #12" -> "corner cafe". */
export function vendorKey(description: string): string {
  const words = description
    .toLowerCase()
    .replace(/[#*\d]+/g, ' ')
    .replace(/[^\p{L}\s&'’.-]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w && !/^[.\-'’&]+$/.test(w))
  while (words.length > 1 && NOISE.has(words[0]!)) words.shift()
  const out: string[] = []
  for (const w of words) {
    if (out.length && STOP.has(w)) break
    out.push(w)
    if (out.length === 2) break
  }
  return out.join(' ')
}

/** "fresh market" -> "Fresh Market" */
export function titleCase(s: string): string {
  return s
    .split(' ')
    .map((w) => (w ? w[0]!.toUpperCase() + w.slice(1) : w))
    .join(' ')
}

export type RuleAction = 'skip' | 'categorize'

export interface Rule {
  id: string
  matchText: string
  action: RuleAction
  categoryId: string | null
}

/** The rule that applies to a description, if any. Longer (more specific) matches win. */
export function ruleFor<R extends Rule>(rules: readonly R[], description: string, action: RuleAction): R | undefined {
  const d = description.toLowerCase()
  return rules.filter((r) => r.action === action && r.matchText && d.includes(r.matchText)).sort((a, b) => b.matchText.length - a.matchText.length)[0]
}

// ---------------------------------------------------------------- suggestions

export interface SuggestCategory {
  id: string
  name: string
  bucket: Bucket
}

export interface SuggestContext {
  categories: readonly SuggestCategory[]
  rules: readonly Rule[]
  /** Spending she has already logged this month. */
  logged: readonly { amount: number; spentOn: IsoDate }[]
}

export interface Suggestion {
  skip: boolean
  categoryId: string | null
  reason: string | null
  /** A "skip this vendor" rule matched: it goes straight to Skipped. */
  skippedByRule: boolean
  /** She has included this vendor before (a categorize rule matched). */
  known: boolean
}

export const REASON = {
  moneyIn: 'Money in, not spending',
  vendorSkipped: 'Payments to this place are always skipped.',
  transfer: 'Looks like a move between your own accounts',
  bill: 'Already counted as a bill in your budget',
  duplicate: 'Looks like something you already logged',
} as const

const TRANSFER = /\btransfer\b|\bxfer\b|to savings|from savings|zelle to self|own account|internal/i
const BILL = /rent|property|mortgage|electric|water|utility|utilities|dewa|insurance|verizon|t-mobile|at&t|etisalat|\bdu\b|phone|loan payment|autolend|card payment|credit card payment|netflix|spotify|subscription|disney\+/i
const KEYWORDS: [RegExp, string][] = [
  // The more specific places first, so a pharmacy is Health before Personal care.
  [/pharmacy|prescription|\brx\b|doctor|medical|clinic|dental|dentist|orthodont|optician|optometr|therap|counsel|hospital|urgent care|copay/i, 'health'],
  [/petco|petsmart|chewy|\bvet\b|veterinar|animal hospital|pet supplies|pet food/i, 'pets'],
  [/attorney|lawyer|law office|law firm|legal|mediat|\bcourts?\b|u-haul|uhaul|movers|moving co|public storage|extra space|self storage|storage unit/i, 'legal and moving'],
  [/home depot|lowe'?s|hardware|cleaning|laundr|dry clean|bed bath|household/i, 'household'],
  [/cinema|movie|theat(er|re)|amc\b|regal|ticketmaster|eventbrite|museum|bowling|steam games|playstation|xbox|nintendo|craft|hobby|michaels|gym|fitness|yoga/i, 'fun and hobbies'],
  [/amazon|target|walmart|noon\.com|ikea/i, 'gifts & other'],
  [/grocer|market|foods|supermarket|aldi|kroger|safeway|trader joe|whole foods|carrefour|lulu|costco/i, 'groceries'],
  [/\bgas\b|shell|exxon|chevron|\bbp\b|fuel|uber|lyft|transit|metro|parking|taxi|careem|salik|\bbus\b|fare|train/i, 'transport'],
  [/caf[eé]|coffee|starbucks|restaurant|trattoria|pizza|grill|kitchen|doordash|deliveroo|talabat|bistro|burger|diner/i, 'dining out'],
  [/salon|spa|pharmacy|beauty|barber|cvs|walgreens/i, 'personal care'],
  [/uniform|school suppl|school shop|school store|diaper|nappies|pampers|huggies|kids'? ?clothes|children'?s ?place|carter'?s/i, 'school and kids’ clothes'],
  [/zara|h&m|\bgap\b|uniqlo|clothing|clothes|shoes|apparel/i, 'clothing'],
  [/swim|school|tutor|camp|art club|lesson|daycare/i, "kids' activities"],
]

/** A best guess at the category, from her rules, then keywords, then "Gifts & other". */
export function guessCategory(description: string, ctx: Pick<SuggestContext, 'categories' | 'rules'>): string | null {
  const spendable = ctx.categories.filter((c) => c.bucket !== 'fixed')
  const byId = new Set(spendable.map((c) => c.id))
  const rule = ruleFor(ctx.rules, description, 'categorize')
  if (rule?.categoryId && byId.has(rule.categoryId)) return rule.categoryId
  const byName = (name: string) => spendable.find((c) => c.name.toLowerCase() === name)?.id
  for (const [re, name] of KEYWORDS) if (re.test(description) && byName(name)) return byName(name)!
  return byName('gifts & other') ?? spendable.find((c) => c.bucket === 'flexible')?.id ?? spendable[0]?.id ?? null
}

/** What Monelle suggests for one incoming transaction, with the reason shown to her. */
export function suggest(item: { description: string; amount: number; postedOn: IsoDate }, ctx: SuggestContext): Suggestion {
  const skip = (reason: string, skippedByRule = false): Suggestion => ({ skip: true, categoryId: null, reason, skippedByRule, known: false })
  if (item.amount < 0) return skip(REASON.moneyIn)
  if (ruleFor(ctx.rules, item.description, 'skip')) return skip(REASON.vendorSkipped, true)
  const rule = ruleFor(ctx.rules, item.description, 'categorize')
  const ruleCat = rule?.categoryId && ctx.categories.some((c) => c.id === rule.categoryId && c.bucket !== 'fixed') ? rule.categoryId : null
  if (!ruleCat) {
    if (TRANSFER.test(item.description)) return skip(REASON.transfer)
    const fixed = ctx.categories.filter((c) => c.bucket === 'fixed')
    const d = item.description.toLowerCase()
    if (fixed.length && (BILL.test(item.description) || fixed.some((c) => c.name.length > 3 && d.includes(c.name.toLowerCase())))) return skip(REASON.bill)
  }
  if (ctx.logged.some((t) => t.spentOn === item.postedOn && Math.abs(t.amount - item.amount) < 0.005)) return skip(REASON.duplicate)
  if (ruleCat) return { skip: false, categoryId: ruleCat, reason: null, skippedByRule: false, known: true }
  return { skip: false, categoryId: guessCategory(item.description, ctx), reason: null, skippedByRule: false, known: false }
}
