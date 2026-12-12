import { useEffect, useRef, useState } from 'react'
import { Icon } from './Icon'

/**
 * A password box with an eye button to see what she typed. It starts hidden, and hides again when she
 * sends the form or leaves the page, so a password is never left on screen for someone else to read.
 */
export function PasswordField({
  label,
  what = 'password',
  hint,
  hintId,
  value,
  onChange,
  autoComplete,
  autoFocus,
  inputClass,
}: {
  label: string
  /** Read out on the eye button: "Show password". */
  what?: string
  hint?: string
  hintId?: string
  value: string
  onChange: (v: string) => void
  autoComplete: 'current-password' | 'new-password'
  autoFocus?: boolean
  inputClass: string
}) {
  const [shown, setShown] = useState(false)
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const hide = () => setShown(false)
    const onVisibility = () => {
      if (document.hidden) hide()
    }
    const form = input.current?.form
    form?.addEventListener('submit', hide)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      form?.removeEventListener('submit', hide)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [])

  return (
    <div className="relative mb-3.5">
      <label className="grid gap-1.5">
        <span className="text-base font-semibold">{label}</span>
        {hint && (
          <span id={hintId} className="-mt-1 text-sm text-soft">
            {hint}
          </span>
        )}
        {/* Edge adds an eye of its own; ours is the same everywhere. */}
        <input
          ref={input}
          className={`${inputClass} pr-14 [&::-ms-reveal]:hidden`}
          type={shown ? 'text' : 'password'}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          autoComplete={autoComplete}
          autoFocus={autoFocus}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          aria-describedby={hint ? hintId : undefined}
        />
      </label>
      <button
        type="button"
        aria-label={`${shown ? 'Hide' : 'Show'} ${what}`}
        title={`${shown ? 'Hide' : 'Show'} ${what}`}
        // Keeps the phone keyboard open and her place in the box.
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setShown((s) => !s)}
        className="absolute right-0.5 bottom-0 grid h-[52px] w-12 place-items-center rounded-[18px] text-soft hover:text-ink focus-visible:outline-2 focus-visible:outline-sage"
      >
        <Icon name={shown ? 'eyeOff' : 'eye'} size={22} />
      </button>
    </div>
  )
}
