import { useState, type FormEvent } from 'react'
import { roundMoney, splitLeft } from '~/lib/finance'
import { formatMoney as fmt } from '~/lib/format'
import { useChange, type Row as DbRow } from '~/lib/household'
import { Sheet, SheetActions, btn, inputCls, parseAmount } from './ui'

type Cat = DbRow<'budget_categories'>

/**
 * Sharing her spending money between types of spending, if she wants to. Any type can stay empty,
 * and whatever she doesn't share out is still hers to spend.
 */
export function SplitSpending({ open, onClose, types, allowance }: { open: boolean; onClose: () => void; types: Cat[]; allowance: number }) {
  return (
    <Sheet open={open} onClose={onClose} label="Split my spending money" title="Split my spending money">
      <SplitForm types={types} allowance={allowance} onDone={onClose} />
    </Sheet>
  )
}

function SplitForm({ types, allowance, onDone }: { types: Cat[]; allowance: number; onDone: () => void }) {
  const { change } = useChange()
  const [typed, setTyped] = useState<Record<string, string>>(() => Object.fromEntries(types.map((c) => [c.id, c.monthly_limit > 0 ? String(c.monthly_limit) : ''])))
  const [error, setError] = useState('')
  const amountOf = (c: Cat) => Math.max(0, roundMoney(parseAmount(typed[c.id] ?? '')))
  const left = splitLeft(allowance, types.map(amountOf))

  const save = (to: (c: Cat) => number, message: string) => {
    const ops = types.filter((c) => to(c) !== c.monthly_limit).map((c) => ({ kind: 'update' as const, list: 'categories' as const, id: c.id, patch: { monthly_limit: to(c) } }))
    if (ops.length) change(ops, { message })
    onDone()
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    if (left < 0) return setError(`That’s ${fmt(-left)} more than you have. Lower one of the amounts.`)
    save(amountOf, types.some((c) => amountOf(c) > 0) ? 'Your split is saved' : 'Back to one total')
  }

  return (
    <form onSubmit={submit} noValidate>
      <p className="text-base text-soft">Type an amount for the ones you care about. Leave the rest empty.</p>
      <p className={`mt-3 rounded-[18px] px-4 py-3 text-base ${left < 0 ? 'bg-peach text-amber' : 'bg-sage-bg text-sage-dark'}`} aria-live="polite" data-testid="split-left">
        You have <b>{fmt(allowance)}</b> a month. {left < 0 ? <b>That’s {fmt(-left)} too much.</b> : left === 0 ? <b>All of it is split.</b> : <><b>{fmt(left)}</b> left to split.</>}
      </p>
      <div className="mt-2 [&>*+*]:border-t [&>*+*]:border-line">
        {types.map((c) => (
          <div key={c.id} className="grid grid-cols-[minmax(0,1fr)_130px] items-center gap-3 py-2">
            <label htmlFor={`split-${c.id}`} className="text-base font-semibold">
              {c.name}
            </label>
            <input
              id={`split-${c.id}`}
              className={`${inputCls} text-right`}
              type="number"
              inputMode="decimal"
              min={0}
              step="any"
              placeholder="No amount"
              value={typed[c.id] ?? ''}
              onChange={(e) => {
                setError('')
                setTyped((t) => ({ ...t, [c.id]: e.target.value }))
              }}
            />
          </div>
        ))}
      </div>
      <p className="mt-2 text-sm text-soft">Anything you don’t split is still yours to spend.</p>
      {types.some((c) => c.monthly_limit > 0) && (
        <button type="button" className={btn('plain', 'sm', 'mt-3')} onClick={() => save(() => 0, 'Back to one total')}>
          Clear all amounts
        </button>
      )}
      <SheetActions
        note={
          <p className="mb-2 text-[13px] text-amber empty:hidden" role="alert">
            {error}
          </p>
        }
      >
        <button type="button" className={btn('plain')} onClick={onDone}>
          Cancel
        </button>
        <button type="submit" className={btn()}>
          Save
        </button>
      </SheetActions>
    </form>
  )
}
