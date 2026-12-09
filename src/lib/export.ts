/**
 * Exports for Profile: transactions as CSV, everything as JSON, and a short summary
 * she can paste for a lawyer or counselor. Figures come from finance.ts.
 */
import { emergencyFund, monthSpending, position, type IsoDate } from './finance'
import { formatMoney as fmt } from './format'
import { shortDate } from './dates'
import { toHousehold, type HouseholdData, type Row } from './household-data'

/**
 * One CSV cell. Quotes when needed, and stops spreadsheet apps from running a cell
 * as a formula (a description starting with "=", "+", "-" or "@" is prefixed with ').
 */
export function csvCell(v: unknown): string {
  if (v === null || v === undefined) return ''
  let s = typeof v === 'number' ? String(v) : String(v)
  if (typeof v !== 'number' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export function toCsv(rows: unknown[][]): string {
  return rows.map((r) => r.map(csvCell).join(',')).join('\r\n')
}

const SOURCE: Record<string, string> = { manual: 'Added by you', csv: 'Bank statement', bank: 'Bank', mona: 'Ask Monelle' }

export function transactionsCsv(transactions: readonly Row<'transactions'>[], categories: readonly Row<'budget_categories'>[]): string {
  const cat = new Map(categories.map((c) => [c.id, c]))
  const rows = [...transactions]
    .sort((a, b) => a.spent_on.localeCompare(b.spent_on) || a.created_at.localeCompare(b.created_at))
    .map((t) => [t.spent_on, cat.get(t.category_id)?.name ?? 'Removed category', cat.get(t.category_id)?.bucket ?? '', t.amount, t.note ?? '', SOURCE[t.source] ?? t.source])
  return toCsv([['date', 'category', 'bucket', 'amount', 'note', 'source'], ...rows])
}

/** A plain-text summary of where things stand, for pasting into an email or notes. */
export function summaryText(d: HouseholdData, today: IsoDate): string {
  const h = toHousehold(d)
  const s = monthSpending(h, today)
  const pos = position(h)
  const ef = emergencyFund(h)
  const name = d.profile.first_name || 'My'
  return [
    `${name === 'My' ? 'My' : `${name}’s`} money summary, ${shortDate(today)}`,
    `Income: ${fmt(s.plan.income)}/month`,
    `Essentials: ${fmt(s.plan.essentials)} · Savings: ${fmt(s.plan.savings)} · Flexible: ${fmt(s.plan.flexibleAllowance)}`,
    `Spending money left this month: ${fmt(s.leftThisMonth)}`,
    `Net position (mine only): ${fmt(pos.net)}`,
    `Joint, tracked separately: ${fmt(pos.jointAssets)} assets, ${fmt(pos.jointDebts)} debts`,
    `Safety cushion: ${fmt(ef.current)} of ${fmt(ef.target)}`,
  ].join('\n')
}

/** Saves text or bytes as a file on her device. */
export function downloadFile(filename: string, content: string | Uint8Array<ArrayBuffer>, type: string): void {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/**
 * On a phone, opens the native share sheet (Mail, Messages, Files, AirDrop...) with the
 * file. Elsewhere, or if sharing isn't possible, saves it to the device instead.
 */
export async function shareOrSave(filename: string, bytes: Uint8Array<ArrayBuffer>, type: string): Promise<'shared' | 'saved' | 'cancelled'> {
  const phone = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
  if (phone && typeof navigator.share === 'function' && typeof File === 'function') {
    const file = new File([bytes], filename, { type })
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file] })
        return 'shared'
      } catch (e) {
        if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled'
        // Sharing failed for another reason: save it instead.
      }
    }
  }
  downloadFile(filename, bytes, type)
  return 'saved'
}
