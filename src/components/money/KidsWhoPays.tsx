import { useChange, type HouseholdData, type Row as DbRow } from '~/lib/household'
import type { IsoDate } from '~/lib/finance'

type Arrangement = DbRow<'arrangements'>

/** Common costs for children. Each answer is saved as an agreement with this title. */
export const KIDS_ITEMS = [
  'Childcare',
  'School fees',
  'School uniforms and supplies',
  'School trips and lunches',
  'Clubs, sports and lessons',
  'Clothes and shoes',
  'Doctor, dentist and glasses',
  'Phone',
] as const

const isKidsItem = (title: string) => KIDS_ITEMS.some((k) => k.toLowerCase() === title.trim().toLowerCase())
/** Agreements that come from this list (shown here, not again under Agreements). */
export const fromKidsList = (a: Pick<Arrangement, 'title' | 'category_id' | 'debt_id' | 'notes'>) => isKidsItem(a.title) && !a.category_id && !a.debt_id && !a.notes

const SHARES = [10, 20, 25, 30, 40, 50, 60, 70, 75, 80, 90]
const CHOICES: [Arrangement['payer'], string][] = [
  ['me', 'Me'],
  ['former_partner', 'Former partner'],
  ['split', 'We split'],
]

/** "Who pays for what for the kids": one tap per cost. Tap the chosen answer again to clear it. */
export function KidsWhoPays({ data, today }: { data: HouseholdData; today: IsoDate }) {
  const { change } = useChange()
  const share = data.profile.child_cost_share_pct ?? 50

  function pick(item: string, payer: Arrangement['payer'], current: Arrangement | undefined) {
    if (current && current.payer === payer) return change([{ kind: 'delete', list: 'arrangements', id: current.id }], { message: `${item}: cleared` })
    const patch = { payer, her_share_pct: payer === 'split' ? share : payer === 'me' ? 100 : 0 }
    const who = payer === 'me' ? 'you pay' : payer === 'former_partner' ? 'your former partner pays' : 'you split it'
    if (current) change([{ kind: 'update', list: 'arrangements', id: current.id, patch }], { message: `${item}: ${who}` })
    else change([{ kind: 'insert', list: 'arrangements', row: { id: crypto.randomUUID(), title: item, category_id: null, debt_id: null, start_date: today, notes: null, ...patch } }], { message: `${item}: ${who}` })
  }

  const answered = KIDS_ITEMS.filter((item) => data.arrangements.some((a) => fromKidsList(a) && a.title.toLowerCase() === item.toLowerCase())).length

  return (
    <section data-testid="kids-who-pays" aria-labelledby="kids-who-pays-title" className="grid gap-3.5">
      <div>
        <h2 id="kids-who-pays-title">Who pays for what for the kids</h2>
        <p className="mt-1 text-[15px] text-soft">
          For each one, tap who pays. Skip anything you don’t have. {answered > 0 ? `${answered} of ${KIDS_ITEMS.length} answered.` : ''}
        </p>
      </div>
      <div className="rounded-[22px] bg-card px-[18px] py-1 shadow-card">
        {KIDS_ITEMS.map((item) => {
          const current = data.arrangements.find((a) => fromKidsList(a) && a.title.toLowerCase() === item.toLowerCase())
          return (
            <div key={item} role="group" aria-label={item} className="border-t border-line py-3 first:border-t-0">
              <p className="text-base font-semibold">{item}</p>
              <div className="mt-2 grid grid-cols-3 gap-1.5">
                {CHOICES.map(([payer, label]) => {
                  const on = current?.payer === payer
                  return (
                    <button
                      key={payer}
                      type="button"
                      aria-pressed={on}
                      onClick={() => pick(item, payer, current)}
                      className={`flex min-h-11 items-center justify-center gap-1 rounded-full px-2 text-center text-sm font-semibold leading-tight ${on ? 'bg-sage text-on-sage' : 'bg-warm text-ink'}`}
                    >
                      {on && (
                        <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" className="flex-none">
                          <path d="M5 12.5l4.5 4.5L19 7" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                      )}
                      {label}
                    </button>
                  )
                })}
              </div>
              {current?.payer === 'split' && (
                <label className="mt-2 flex items-center gap-2 text-[15px] text-soft">
                  Your part
                  <select
                    className="min-h-11 rounded-[14px] border border-dashed bg-card px-3 text-ink"
                    value={current.her_share_pct}
                    onChange={(e) => change([{ kind: 'update', list: 'arrangements', id: current.id, patch: { her_share_pct: Number(e.target.value) } }], { message: `${item}: your part is ${e.target.value}%` })}
                  >
                    {SHARES.includes(current.her_share_pct) ? null : <option value={current.her_share_pct}>{current.her_share_pct}%</option>}
                    {SHARES.map((p) => (
                      <option key={p} value={p}>
                        {p}%
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
          )
        })}
      </div>
    </section>
  )
}
