import type { ReactNode } from 'react'
import { Icon, type IconName } from './Icon'
import { btn } from './ui'

/** A warm card that asks her for one thing Monelle doesn't know yet. */
export function PeachAsk({ title, children, button, onClick, icon, testId }: { title: string; children: ReactNode; button: string; onClick: () => void; icon: IconName; testId: string }) {
  return (
    <div className="flex gap-3.5 rounded-[22px] bg-peach px-4 py-3.5" data-testid={testId}>
      <span className="grid size-11 flex-none place-items-center rounded-full bg-card text-amber" aria-hidden="true">
        <Icon name={icon} size={20} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-base font-semibold text-[light-dark(#4a3326,var(--ink))]">{title}</p>
        <p className="mt-0.5 text-[15px] text-amber">{children}</p>
        <button type="button" className={btn('plain', 'sm', 'mt-2.5')} onClick={onClick}>
          {button}
        </button>
      </div>
    </div>
  )
}
