/**
 * One place that shows sheets: the edit forms and "Add spending".
 * Any page can open them with useSheets().
 */
import { createContext, useContext, useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { z } from 'zod'
import { monthSpending, monthStart, roundMoney } from '~/lib/finance'
import { formatMoney } from '~/lib/format'
import { todayIso } from '~/lib/dates'
import { toHousehold, useChange, useHousehold } from '~/lib/household'
import { HELP } from '~/lib/field-help'
import { Icon } from './Icon'
import { Field, Sheet, btn, inputCls, parseAmount } from './ui'

export interface FormField {
  key: string
  label: string
  type?: 'text' | 'number' | 'select' | 'date' | 'textarea'
  value?: string | number | null
  options?: [string, string][]
  placeholder?: string
  hint?: string
  maxLength?: number
  /** Number fields: an empty box comes back as '' instead of 0, so "not filled in" isn't mistaken for zero. */
  optional?: boolean
  /** Shown behind a circled "i" next to the label. */
  info?: string
  /** Show this field only when the rest of the form says so (for example, a date only for weekly pay). */
  when?: (v: FormValues) => boolean
}

export type FormValues = Record<string, string | number>

export interface FormConfig {
  title: string
  sub?: ReactNode
  fields: FormField[]
  /** Return an error message to keep the sheet open. */
  onSave: (v: FormValues) => string | void
  onDelete?: () => string | void
  deleteLabel?: string
}

interface SheetsApi {
  openForm(c: FormConfig): void
  openAddSpending(prefill?: { amount?: number; categoryId?: string; note?: string }): void
}

const Ctx = createContext<SheetsApi>({ openForm: () => {}, openAddSpending: () => {} })
export const useSheets = () => useContext(Ctx)

type Open = { kind: 'form'; config: FormConfig } | { kind: 'add'; amount?: number; categoryId?: string; note?: string } | null

export function SheetsProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState<Open>(null)
  const close = () => setOpen(null)
  return (
    <Ctx.Provider value={{ openForm: (config) => setOpen({ kind: 'form', config }), openAddSpending: (p) => setOpen({ kind: 'add', ...p }) }}>
      {children}
      <Sheet open={open !== null} onClose={close} label={open?.kind === 'form' ? open.config.title : 'I spent something'}>
        {open?.kind === 'form' && <FormSheet config={open.config} onDone={close} />}
        {open?.kind === 'add' && <AddSpending amount={open.amount} categoryId={open.categoryId} note={open.note} onDone={close} />}
      </Sheet>
    </Ctx.Provider>
  )
}

function FormSheet({ config: c, onDone }: { config: FormConfig; onDone: () => void }) {
  const [error, setError] = useState('')
  // What the lists say now, for fields that depend on them.
  const [picked, setPicked] = useState<FormValues>(() => Object.fromEntries(c.fields.filter((f) => f.type === 'select').map((f) => [f.key, f.value ?? ''])))
  const fields = c.fields.filter((f) => !f.when || f.when(picked))
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const data = new FormData(e.currentTarget)
    const v: FormValues = {}
    for (const f of fields) {
      const raw = String(data.get(f.key) ?? '')
      v[f.key] = f.type === 'number' && !(f.optional && !raw.trim()) ? parseAmount(raw) : raw.trim()
    }
    const err = c.onSave(v)
    if (err) setError(err)
    else onDone()
  }
  return (
    <>
      <h2>{c.title}</h2>
      {c.sub ? <p className="mt-1.5 mb-3.5 text-sm text-soft">{c.sub}</p> : <div className="h-3.5" />}
      <form onSubmit={submit} noValidate>
        {fields.map((f) => {
          const id = `fs_${f.key}`
          return (
            <Field key={f.key} label={f.label} hint={f.hint} info={f.info} htmlFor={id}>
              {f.type === 'select' ? (
                <select id={id} name={f.key} defaultValue={String(f.value ?? '')} className={inputCls} onChange={(e) => setPicked((x) => ({ ...x, [f.key]: e.target.value }))}>
                  {f.options?.map(([v, l]) => (
                    <option key={v} value={v}>
                      {l}
                    </option>
                  ))}
                </select>
              ) : f.type === 'textarea' ? (
                <textarea id={id} name={f.key} className={`${inputCls} min-h-[96px]`} defaultValue={f.value ?? ''} placeholder={f.placeholder} maxLength={f.maxLength ?? 500} />
              ) : (
                <input
                  id={id}
                  name={f.key}
                  className={inputCls}
                  defaultValue={f.value ?? ''}
                  placeholder={f.placeholder}
                  {...(f.type === 'number' ? { type: 'number', inputMode: 'decimal', step: 'any', min: 0 } : f.type === 'date' ? { type: 'date' } : { maxLength: f.maxLength ?? 60 })}
                />
              )}
            </Field>
          )
        })}
        <p className="text-[13px] text-amber" role="alert">
          {error}
        </p>
        <div className="mt-6 flex justify-between gap-3">
          {c.onDelete ? (
            <button
              type="button"
              className={btn('plain', 'md', 'text-rose')}
              onClick={() => {
                const err = c.onDelete?.()
                if (err) setError(err)
                else onDone()
              }}
            >
              {c.deleteLabel ?? 'Remove'}
            </button>
          ) : (
            <button type="button" className={btn('plain')} onClick={onDone}>
              Cancel
            </button>
          )}
          <button type="submit" className={btn()}>
            Save
          </button>
        </div>
      </form>
    </>
  )
}

const Spend = z.object({
  amount: z.number().positive('Enter an amount.').max(100_000, 'That amount looks too large.'),
  categoryId: z.uuid(),
  note: z.string().trim().max(80),
})

function AddSpending({ amount, categoryId, note, onDone }: { amount?: number; categoryId?: string; note?: string; onDone: () => void }) {
  const { data } = useHousehold()
  const { change } = useChange()
  const [error, setError] = useState('')
  const today = todayIso()
  const first = monthStart(today)
  const cats = (data?.categories ?? []).filter((c) => c.bucket !== 'fixed')
  const fallback = cats.find((c) => c.bucket === 'variable' && c.name === 'Groceries') ?? cats[0]
  const [amt, setAmt] = useState(amount ? String(amount) : '')
  const [cat, setCat] = useState(categoryId ?? fallback?.id ?? '')

  // What it does before she saves: worked out by finance.ts with this spending added.
  const effect = useMemo(() => {
    const value = roundMoney(parseAmount(amt))
    const c = data?.categories.find((x) => x.id === cat && x.bucket !== 'fixed')
    if (!data || !c || !(value > 0)) return null
    const h = toHousehold(data)
    const after = monthSpending({ ...h, transactions: [...h.transactions, { id: 'preview', categoryId: c.id, amount: value, spentOn: today }] }, today)
    const left = after.categories.find((x) => x.categoryId === c.id)
    if (c.bucket === 'flexible') return <>You’ll have <b>{formatMoney(after.leftThisMonth)}</b> of spending money left this month.</>
    if (left && left.left >= 0) return <>{c.name} will have <b>{formatMoney(left.left)}</b> left this month.</>
    return <>That’s over the plan for {c.name}. The extra comes out of your spending money, which will have <b>{formatMoney(after.leftThisMonth)}</b> left.</>
  }, [amt, cat, data, today])

  const header = (
    <div className="mb-3.5 flex items-center justify-between gap-3">
      <h2 className="text-[26px]">I spent something</h2>
      <button type="button" aria-label="Close" onClick={onDone} className="grid size-11 flex-none place-items-center rounded-full bg-card text-ink shadow-card">
        <Icon name="close" size={20} strokeWidth={2} />
      </button>
    </div>
  )

  if (!cats.length)
    return (
      <>
        {header}
        <p className="mb-4 text-soft">First add what you spend money on. Open My month and tap Add a grocery or transport cost.</p>
        <button className={btn()} onClick={onDone}>
          Close
        </button>
      </>
    )

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    const parsed = Spend.safeParse({ amount: roundMoney(parseAmount(amt)), categoryId: cat, note: String(f.get('note') ?? '') })
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? 'Please check the form.')
    let date = String(f.get('date') ?? '')
    if (!date || date > today || date < first) date = today
    const c = cats.find((x) => x.id === parsed.data.categoryId)
    change(
      [{ kind: 'insert', list: 'transactions', row: { id: crypto.randomUUID(), category_id: parsed.data.categoryId, amount: parsed.data.amount, spent_on: date, note: parsed.data.note || null } }],
      { message: `Added ${formatMoney(parsed.data.amount)} for ${c?.name ?? 'spending'}` },
    )
    onDone()
  }

  return (
    <>
      {header}
      <form onSubmit={submit} noValidate className="grid gap-3.5">
        <div className="grid gap-1.5">
          <label htmlFor="fA" className="text-base font-semibold">
            How much?
          </label>
          <div className="flex min-h-16 items-center rounded-[18px] bg-card px-4 shadow-card focus-within:outline-2 focus-within:outline-sage">
            <span className="text-[28px] text-soft" aria-hidden="true">
              $
            </span>
            <input id="fA" name="amount" type="number" inputMode="decimal" step="0.01" min="0.01" value={amt} onChange={(e) => setAmt(e.target.value)} autoFocus className="min-w-0 flex-1 bg-transparent px-1 text-[28px] outline-none" />
          </div>
        </div>
        <fieldset className="grid gap-2">
          <legend className="mb-2 flex items-center text-base font-semibold">What for?</legend>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="What for?">
            {cats.map((c) => (
              <label key={c.id} className={`relative grid min-h-11 cursor-pointer place-items-center rounded-full px-4 text-[15px] font-semibold has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-sage ${cat === c.id ? 'bg-sage text-on-sage' : 'bg-card text-ink shadow-card'}`}>
                <input type="radio" name="category" value={c.id} checked={cat === c.id} onChange={() => setCat(c.id)} className="absolute inset-0 m-0 cursor-pointer appearance-none rounded-full opacity-0" />
                {c.name}
              </label>
            ))}
          </div>
          <p className="text-sm text-soft">{HELP.spendCategory}</p>
        </fieldset>
        <div className="grid gap-1.5">
          <label htmlFor="fN" className="text-base font-semibold">
            Where? (optional)
          </label>
          <input id="fN" name="note" className={inputCls} maxLength={80} placeholder="e.g. Lidl, or Pizza night" defaultValue={note} />
        </div>
        <div className="grid gap-1.5">
          <label htmlFor="fD" className="text-base font-semibold">
            When?
          </label>
          <input id="fD" name="date" className={inputCls} type="date" min={first} max={today} defaultValue={today} />
        </div>
        {effect && (
          <p className="rounded-[18px] bg-sage-bg px-4 py-3 text-[15px] text-sage-dark" aria-live="polite" data-testid="spend-effect">
            {effect}
          </p>
        )}
        <p className="text-[13px] text-amber empty:hidden" role="alert">
          {error}
        </p>
        <button className={btn('solid', 'md', 'min-h-14 w-full text-[17px]')} type="submit">
          Add it
        </button>
      </form>
    </>
  )
}

export function AddSpendingButton({ className }: { className?: string }) {
  const { openAddSpending } = useSheets()
  return (
    <button type="button" className={className ?? btn('ghost', 'sm')} onClick={() => openAddSpending()}>
      I spent something
    </button>
  )
}
