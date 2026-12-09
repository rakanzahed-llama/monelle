/**
 * "You're steady." (M-Steady): shown once, when every Steady step is done.
 * Either button saves that she has seen it. The Exit chip stays on top.
 */
import { useEffect, useRef } from 'react'
import { Link } from '@tanstack/react-router'
import { btn } from './ui'

export function SteadyScreen({ onSeen }: { onSeen: () => void }) {
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    heading.current?.focus()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onSeen()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onSeen])

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="steady-title" className="fixed inset-0 z-50 flex flex-col overflow-y-auto bg-peach" data-testid="steady-screen">
      <svg viewBox="0 0 390 300" preserveAspectRatio="xMidYMax slice" className="mx-auto h-[min(300px,34vh)] w-full max-w-[520px] flex-none" aria-hidden="true">
        <g strokeWidth="10" strokeLinecap="round" className="stroke-peach-bar">
          <path d="M195 20v40" />
          <path d="M75 70l26 30" />
          <path d="M315 70l-26 30" />
          <path d="M30 180h40" />
          <path d="M320 180h40" />
        </g>
        <circle cx="195" cy="230" r="120" className="fill-peach-2" />
        <circle cx="195" cy="230" r="84" className="fill-peach-bar" />
        <path d="M0 260 Q195 190 390 260 L390 300 L0 300 Z" className="fill-sage-bg" />
        <path d="M0 290 Q195 240 390 290 L390 300 L0 300 Z" className="fill-sage-bar" />
      </svg>
      <div className="mx-auto -mt-1 flex w-full max-w-[520px] flex-1 flex-col gap-3.5 rounded-t-[32px] bg-bg px-6 pt-6 pb-[calc(24px+env(safe-area-inset-bottom))] text-center">
        <span className="self-center rounded-full bg-sage-bg px-2.5 py-1 text-[13px] font-bold tracking-[0.03em] text-sage-dark">PART 1 DONE</span>
        <h1 id="steady-title" ref={heading} tabIndex={-1} className="text-[44px] leading-[1.05] outline-none">
          The basics are covered.
        </h1>
        <p className="text-[17px] text-soft">Bills covered, your own account, a month put aside, and everything in one place. You built that.</p>
        <div className="flex-1" />
        <p className="text-base">
          <b>Next: save for something you want</b>
        </p>
        <Link to="/goals/new" onClick={onSeen} className={btn('solid', 'md', 'min-h-14 w-full text-[17px]')}>
          Choose a goal
        </Link>
        <button type="button" onClick={onSeen} className="min-h-11 text-[15px] font-semibold text-sage">
          Maybe later
        </button>
      </div>
    </div>
  )
}
