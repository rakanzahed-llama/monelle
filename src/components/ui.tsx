/** Shared building blocks in the "Morning light" style (docs/design/DESIGN.md). */
import { BackButton, type BackTo } from '~/components/BackButton'
import { Icon } from '~/components/Icon'
import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react'
import { evenPace, paceStatus, type IsoDate, type Owner } from '~/lib/finance'

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')

export type BtnVariant = 'solid' | 'ghost' | 'plain'
/**
 * Pill buttons. solid: sage, the main action. ghost: sage-tinted, a second choice.
 * plain: white with a soft shadow, a quiet choice. md is 54 tall, sm 44 (the smallest tap target).
 */
export function btn(variant: BtnVariant = 'solid', size: 'md' | 'sm' = 'md', extra?: string) {
  return cx(
    'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full font-semibold no-underline transition-[filter] hover:brightness-[.97] disabled:cursor-not-allowed disabled:opacity-45',
    size === 'md' ? 'min-h-[54px] px-6 text-base' : 'min-h-11 px-4 text-[15px]',
    variant === 'solid' && 'bg-sage text-on-sage',
    variant === 'ghost' && 'bg-sage-bg text-sage-dark',
    variant === 'plain' && 'bg-card text-ink shadow-card',
    extra,
  )
}

/** A round on/off switch for an <input type="checkbox" role="switch">. */
export const switchCls =
  'relative h-[30px] w-[50px] flex-none cursor-pointer appearance-none rounded-full bg-sand transition-colors checked:bg-sage disabled:cursor-not-allowed disabled:opacity-50 after:absolute after:top-[3px] after:left-[3px] after:size-6 after:rounded-full after:bg-white after:shadow-[0_1px_3px_rgba(0,0,0,.2)] after:transition-[left] checked:after:left-[23px] motion-reduce:after:transition-none'

export const linkBtn = 'min-h-11 bg-transparent px-1 py-1.5 text-[15px] font-semibold text-sage'
export const smallLink = 'min-h-8 bg-transparent p-0 text-sm font-semibold text-sage'
export const inputCls =
  'min-h-[52px] w-full rounded-[18px] border-[1.5px] border-field bg-card px-4 py-3 text-[17px] text-ink placeholder:text-soft focus-visible:border-sage focus-visible:outline-2 focus-visible:outline-sage'

/** A white card: radius 26, soft warm shadow. */
export function Card({ className, ...p }: ComponentProps<'div'>) {
  return <div className={cx('rounded-[26px] bg-card p-5 shadow-card', className)} {...p} />
}

/** A tinted panel (no shadow): sage for "on track", peach for a warm nudge. */
export function Panel({ tone = 'sage', className, ...p }: ComponentProps<'div'> & { tone?: 'sage' | 'peach' | 'warm' }) {
  const t = { sage: 'bg-sage-bg text-sage-dark', peach: 'bg-peach text-ink', warm: 'bg-warm text-ink' }[tone]
  return <div className={cx('rounded-[22px] px-[18px] py-3.5', t, className)} {...p} />
}

/** Small uppercase label above a group: 13/700, 0.03em tracking. */
export function GroupLabel({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cx('mt-1.5 text-[13px] font-bold tracking-[0.03em] text-soft uppercase', className)}>{children}</p>
}

/** The "PLUS" badge beside a Monelle Plus feature. */
export function PlusBadge({ className }: { className?: string }) {
  return <span className={cx('inline-block flex-none rounded-full bg-amber px-2.5 py-1 text-[11px] leading-none font-bold tracking-[0.03em] whitespace-nowrap text-on-amber', className)}>PLUS</span>
}

export function Grid({ className, ...p }: ComponentProps<'div'>) {
  return <div className={cx('grid gap-3.5 sm:grid-cols-2', className)} {...p} />
}

/** Vertical rhythm for a page: 14px between cards, grids and alerts. */
export function Stack({ className, ...p }: ComponentProps<'div'>) {
  return <div className={cx('grid gap-3.5', className)} {...p} />
}

export const Label = ({ children }: { children: ReactNode }) => <div className="text-[15px] font-medium text-soft">{children}</div>
export const Muted = ({ children, className }: { children: ReactNode; className?: string }) => <p className={cx('text-[15px] text-soft', className)}>{children}</p>

export function Big({ children, small }: { children: ReactNode; small?: ReactNode }) {
  return (
    <div className="soft mt-1 mb-1 text-[48px] leading-[1.05] sm:text-[clamp(48px,5vw,60px)]">
      {children} {small && <small className="font-sans text-base text-soft [font-variation-settings:normal]">{small}</small>}
    </div>
  )
}

/**
 * Page title. With `back`, a round back button sits beside a smaller title (27), as on
 * pages reached from More or another page.
 */
export function Head({ title, sub, action, back }: { title: ReactNode; sub?: ReactNode; action?: ReactNode; back?: { to: BackTo } }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      {/* Room on the right for the Exit chip on phones. */}
      <div className={cx('min-w-0 pr-[76px] md:pr-0', back && 'flex items-center gap-3')}>
        {back && (
          <BackButton to={back.to} />
        )}
        <div className="min-w-0">
          <h1 className={back ? 'text-[27px]' : undefined}>{title}</h1>
          {sub && <p className={cx('text-soft', back ? 'mt-0.5 text-[15px]' : 'mt-1.5 text-[17px]')}>{sub}</p>}
        </div>
      </div>
      {action}
    </div>
  )
}

/** A white card holding rows split by thin lines (lists of accounts, months, bills). */
export function ListCard({ className, ...p }: ComponentProps<'div'>) {
  return <div className={cx('rounded-[26px] bg-card px-5 py-1 shadow-card [&>*+*]:border-t [&>*+*]:border-line', className)} {...p} />
}

/**
 * One row in a ListCard: title and a quiet line under it, something on the right.
 * Tappable when given onClick. `children` (such as a document link) sit under the row, outside the button.
 */
export function ItemRow({ title, sub, right, onClick, label, children }: { title: ReactNode; sub?: ReactNode; right?: ReactNode; onClick?: () => void; label?: string; children?: ReactNode }) {
  const body = (
    <>
      <span className="min-w-0 flex-1">
        <span className="block text-base">{title}</span>
        {sub && <span className="block text-sm text-soft">{sub}</span>}
      </span>
      {right !== undefined && <span className="flex-none text-right text-base font-semibold whitespace-nowrap">{right}</span>}
    </>
  )
  const cls = 'flex w-full min-h-[52px] items-center gap-3 py-3 text-left text-ink'
  const row = onClick ? (
    <button type="button" className={cls} onClick={onClick}>
      {/* Read first by screen readers ("Edit Car loan, …"), then what's written on the row, so voice control can use the visible words. */}
      {label && <span className="sr-only">{label}, </span>}
      {body}
    </button>
  ) : (
    <div className={cls}>{body}</div>
  )
  if (!children) return row
  return (
    <div>
      {row}
      <div className="-mt-2 pb-2.5">{children}</div>
    </div>
  )
}

export function Row({ className, ...p }: ComponentProps<'div'>) {
  return <div className={cx('flex flex-wrap items-center justify-between gap-3', className)} {...p} />
}

/** Progress bar. With `today`, colours by pace and can show the even-pace marker. */
export function Bar({ spent, limit, today, pace, height = 12, tone }: { spent: number; limit: number; today?: IsoDate; pace?: boolean; height?: number; tone?: 'ok' | 'ahead' | 'over' }) {
  const status = tone ?? (today ? paceStatus(spent, limit, today) : 'ok')
  const pct = Math.min(100, limit > 0 ? (spent / limit) * 100 : spent > 0 ? 100 : 0)
  return (
    <div className="relative mt-3 mb-2 rounded-full bg-track" style={{ height }}>
      <i className={cx('absolute inset-y-0 left-0 rounded-full motion-safe:transition-[width] motion-safe:duration-500', status === 'ok' ? 'bg-sage-bar' : status === 'ahead' ? 'bg-peach-bar' : 'bg-rose')} style={{ width: `${pct}%` }} />
      {pace && today && <span className="absolute -top-[3px] -bottom-[3px] w-0.5 bg-ink opacity-45" style={{ left: `${evenPace(today) * 100}%` }} title="Where you’d be if spending evenly" />}
    </div>
  )
}

/** A progress ring (the safety cushion), with the percentage in the middle. */
export function Ring({ progress, size = 76 }: { progress: number; size?: number }) {
  const r = 32
  const c = 2 * Math.PI * r
  const pct = Math.round(Math.min(1, Math.max(0, progress)) * 100)
  return (
    <div className="relative flex-none" style={{ width: size, height: size }}>
      <svg viewBox="0 0 76 76" width={size} height={size} aria-hidden="true" className="-rotate-90">
        <circle cx="38" cy="38" r={r} fill="none" strokeWidth="9" className="stroke-track" />
        <circle cx="38" cy="38" r={r} fill="none" strokeWidth="9" strokeLinecap="round" className="stroke-sage-bar" strokeDasharray={`${(c * pct) / 100} ${c}`} />
      </svg>
      <span className="absolute inset-0 grid place-items-center text-[15px] font-bold">{pct}%</span>
    </div>
  )
}

const OWNER_LABEL: Record<Owner, string> = { mine: 'Mine', joint: 'Joint', former_partner: 'Former partner' }
export const ownerLabel = (o: Owner) => OWNER_LABEL[o]

export function Pill({ tone, children }: { tone: 'mine' | 'joint' | 'ex' | 'ok' | 'warn' | 'over' | 'quiet' | 'white'; children: ReactNode }) {
  const t = { mine: 'bg-sage-bg text-sage-dark', ok: 'bg-sage-bg text-sage-dark', joint: 'bg-slate-bg text-slate', ex: 'bg-peach text-amber', warn: 'bg-peach text-amber', over: 'bg-rose-bg text-rose', quiet: 'bg-warm text-soft', white: 'bg-card text-ink' }[tone]
  return <span className={cx('inline-block shrink-0 rounded-full px-2.5 py-1 text-xs font-bold whitespace-nowrap', t)}>{children}</span>
}

export function OwnerPill({ owner }: { owner: Owner }) {
  return <Pill tone={owner === 'mine' ? 'mine' : owner === 'joint' ? 'joint' : 'ex'}>{ownerLabel(owner)}</Pill>
}

export function Alert({ tone = 'warn', children, actions, more }: { tone?: 'warn' | 'ok' | 'info' | 'over'; children: ReactNode; actions?: ReactNode; more?: ReactNode }) {
  const bg = { warn: 'bg-peach', ok: 'bg-sage-bg', info: 'bg-slate-bg', over: 'bg-rose-bg' }[tone]
  return (
    <div className={cx('flex flex-wrap items-center gap-x-4 gap-y-2.5 rounded-[22px] px-[18px] py-3.5', bg)}>
      <div className="flex-[1_1_260px]">{children}</div>
      {actions}
      {more}
    </div>
  )
}

export function List({ children }: { children: ReactNode }) {
  return <ul className="m-0 mt-2 list-none p-0 [&>li]:flex [&>li]:items-center [&>li]:justify-between [&>li]:gap-3 [&>li]:border-t [&>li]:border-line [&>li]:py-3 [&>li:first-child]:border-t-0">{children}</ul>
}

export const Amt = ({ children, className }: { children: ReactNode; className?: string }) => <div className={cx('flex-none text-right font-semibold whitespace-nowrap', className)}>{children}</div>

export function Disclaimer() {
  return <p className="mt-8 text-center text-xs text-soft">General information, not financial or legal advice.</p>
}

/** A circled "i" that opens a short explanation. Tap again (or anywhere on it) to close. */
export function InfoButton({ open, onToggle, controls, describedBy }: { open: boolean; onToggle: () => void; controls: string; describedBy?: string }) {
  // A neutral name, so a field's label still finds only the field. The label it explains is its description.
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      aria-controls={controls}
      aria-describedby={describedBy}
      aria-label="What does this mean?"
      className={cx('-my-2 inline-grid size-9 flex-none place-items-center rounded-full', open ? 'text-sage' : 'text-soft')}
    >
      <svg width="18" height="18" viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <circle cx="10" cy="10" r="8.25" stroke="currentColor" strokeWidth="1.5" fill={open ? 'currentColor' : 'none'} fillOpacity={open ? 0.12 : 0} />
        <path d="M10 9v5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
        <circle cx="10" cy="6.2" r="1.05" fill="currentColor" />
      </svg>
    </button>
  )
}

/** The explanation an InfoButton opens. */
export function InfoText({ id, open, children }: { id: string; open: boolean; children: ReactNode }) {
  if (!open) return null
  return (
    <p id={id} className="rounded-[16px] bg-sage-bg px-3.5 py-2.5 text-[15px] text-ink">
      {children}
    </p>
  )
}

export function Field({ label, hint, htmlFor, info, children }: { label: ReactNode; hint?: ReactNode; htmlFor: string; info?: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const infoId = `${htmlFor}-info`
  return (
    <div className="mb-3.5 grid gap-1.5">
      <div className="flex items-center gap-0.5">
        <label id={`${htmlFor}-label`} htmlFor={htmlFor} className="text-base font-semibold">
          {label}
        </label>
        {info ? <InfoButton open={open} onToggle={() => setOpen((o) => !o)} controls={infoId} describedBy={`${htmlFor}-label`} /> : null}
      </div>
      {info ? (
        <InfoText id={infoId} open={open}>
          {info}
        </InfoText>
      ) : null}
      {children}
      {hint && <span className="text-sm text-soft">{hint}</span>}
    </div>
  )
}

/**
 * Opens a pop-up. By itself the browser jumps to the first box in it, and on a phone that brings up the
 * keyboard, which hides half of what she came to read. On touch screens the pop-up itself is chosen
 * instead (screen readers still read its name), and the keyboard waits until she taps a box.
 */
function openSheet(d: HTMLDialogElement) {
  if (!window.matchMedia('(pointer: coarse)').matches) {
    d.showModal()
    // With a real keyboard, start in the first box, not on the X.
    d.querySelector<HTMLElement>('[data-sheet-body] :is(input:not([type=checkbox], [type=radio]), select, textarea:not([readonly]))')?.focus()
    return
  }
  // Nothing inside can be chosen while it opens, so the keyboard never even starts to appear.
  const inside = [...d.children].filter((el) => !el.hasAttribute('inert'))
  inside.forEach((el) => el.setAttribute('inert', ''))
  d.showModal()
  d.focus({ preventScroll: true })
  inside.forEach((el) => el.removeAttribute('inert'))
}

/**
 * Modal sheet built on <dialog>: focus stays inside, Escape closes it. On phones it
 * rises from the bottom (rounded top, a grab handle); on wider screens it sits in the middle.
 *
 * She must always see the way out: never taller than three quarters of the screen, so the page she
 * came from still shows behind it, with the title and an X that never scroll away. The height is a
 * percentage and not `vh`, which on phones ignores the browser's own bars and made it fill the screen.
 * Put the buttons in `SheetActions`, which stays at the bottom. `label` names it for screen readers;
 * `title` is what she reads, when that's different.
 */
export function Sheet({ open, onClose, label, title, children }: { open: boolean; onClose: () => void; label: string; title?: ReactNode; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) openSheet(d)
    if (!open && d.open) d.close()
  }, [open])
  return (
    <dialog
      ref={ref}
      tabIndex={-1}
      aria-label={label}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose()
      }}
      className="mx-0 mt-auto mb-0 max-h-[75%] w-full max-w-none flex-col overflow-hidden rounded-t-[30px] bg-bg p-0 text-ink outline-none backdrop:bg-[rgb(58_46_43/.35)] open:flex sm:m-auto sm:w-[min(480px,calc(100%-32px))] sm:rounded-[28px]"
    >
      {open && (
        <>
          <div className="flex-none px-5 pt-3 pb-2.5 sm:px-6 sm:pt-5">
            <span aria-hidden="true" className="mx-auto mb-2 block h-[5px] w-11 rounded-full bg-dashed sm:hidden" />
            <div className="flex items-center justify-between gap-3">
              <h2 className="min-w-0 text-[23px] break-words">{title ?? label}</h2>
              <button type="button" aria-label="Close" onClick={onClose} className="grid size-11 flex-none place-items-center rounded-full bg-card text-ink shadow-card">
                <Icon name="close" size={20} strokeWidth={2} />
              </button>
            </div>
          </div>
          {/* Only this part scrolls. The padding keeps a box she's typing in clear of the buttons. */}
          <div data-sheet-body="" className="min-h-0 flex-1 scroll-pb-24 overflow-y-auto overscroll-contain px-5 pt-0.5 pb-[calc(20px+env(safe-area-inset-bottom))] has-[[data-sheet-actions]]:pb-0 sm:px-6">
            {children}
          </div>
        </>
      )}
    </dialog>
  )
}

/** The buttons of a pop-up. They stay at the bottom while the rest scrolls. Not inside a grid, or they won't stay. */
export function SheetActions({ note, children }: { note?: ReactNode; children: ReactNode }) {
  return (
    <div data-sheet-actions="" className="sticky bottom-0 z-[1] -mx-5 mt-4 border-t border-line bg-bg px-5 pt-2.5 pb-[calc(12px+env(safe-area-inset-bottom))] sm:-mx-6 sm:px-6">
      {note}
      <div className="flex justify-between gap-3">{children}</div>
    </div>
  )
}

/** Parses a typed amount: "$1,200.50" -> 1200.5. Empty or invalid -> 0. */
export function parseAmount(v: string): number {
  const n = parseFloat(v.replace(/[$,\s]/g, ''))
  return Number.isFinite(n) ? n : 0
}
