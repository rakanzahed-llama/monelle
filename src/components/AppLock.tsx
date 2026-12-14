import { useEffect, useState } from 'react'
import { RELOCK_AFTER_MS, disableLock, lockEnabled, unlock } from '~/lib/app-lock'
import { appName } from '~/lib/discreet'
import { endSession, wipeBrowserData } from '~/lib/sign-out'
import { btn } from './ui'

/**
 * Covers the whole app until the device confirms it's her (Face ID, fingerprint or
 * passcode). The page is already hidden by an inline script before it paints; this
 * shows the unlock screen on top. Quick exit stays reachable above it.
 */
export function AppLock() {
  const [locked, setLocked] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const html = document.documentElement
    if (html.hasAttribute('data-locked')) {
      // The lock state lives outside React (set before hydration), so it's read once here.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (lockEnabled()) setLocked(true)
      else html.removeAttribute('data-locked')
    }
    let hiddenAt = 0
    const onVisibility = () => {
      if (document.hidden) hiddenAt = Date.now()
      else if (hiddenAt && Date.now() - hiddenAt > RELOCK_AFTER_MS && lockEnabled()) {
        html.setAttribute('data-locked', '')
        setLocked(true)
      }
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [])

  async function tryUnlock() {
    setBusy(true)
    setError('')
    const ok = await unlock()
    setBusy(false)
    if (ok) {
      document.documentElement.removeAttribute('data-locked')
      setLocked(false)
    } else setError('That didn’t work. Please try again.')
  }

  async function forgot() {
    // Without the device lock she can still get in, but only with her password:
    // sign out on this device first (that also removes the lock), then sign in again.
    setBusy(true)
    // The sign-in goes last and for certain: the lock is gone by then.
    await wipeBrowserData()
    disableLock()
    await endSession()
    window.location.replace('/login')
  }

  return (
    <div id="app-lock">
      {locked && (
        <div role="dialog" aria-modal="true" aria-labelledby="lock-title" className="fixed inset-0 z-40 grid place-items-center bg-bg px-6">
          <div className="w-full max-w-[360px] text-center">
            <div id="lock-title" className="font-heading text-[32px] font-semibold text-sage">
              {appName(document.documentElement.hasAttribute('data-discreet'))}
            </div>
            <p className="mt-2 text-soft">Locked. Use Face ID, your fingerprint or your device passcode to open it.</p>
            <button type="button" className={btn('solid', 'md', 'mt-6 w-full')} onClick={() => void tryUnlock()} disabled={busy}>
              {busy ? 'Waiting…' : 'Unlock'}
            </button>
            <p className="mt-3 min-h-5 text-[13px] text-amber" role="alert">
              {error}
            </p>
            <button type="button" className={btn('plain', 'sm', 'mt-2')} onClick={() => void forgot()} disabled={busy}>
              Can’t unlock? Sign out and sign in again
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
