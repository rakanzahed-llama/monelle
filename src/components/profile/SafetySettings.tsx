import { useEffect, useState } from 'react'
import { Link } from '@tanstack/react-router'
import { useToast } from '~/components/Toast'
import { Icon, type IconName } from '~/components/Icon'
import { Card, btn, switchCls } from '~/components/ui'
import { disableLock, enableLock, lockEnabled, lockSupported } from '~/lib/app-lock'
import { NEUTRAL_NAME, appName, setDiscreetCookie } from '~/lib/discreet'
import { useIsDemo, useUserId, type HouseholdData } from '~/lib/household'
import { whatNow } from '~/lib/failures'
import { reportFailure } from '~/lib/report-failure'
import { getBrowserSupabase } from '~/lib/supabase/client'

export function Toggle({ id, icon, label, sub, on, disabled, onChange }: { id: string; icon: IconName; label: string; sub: string; on: boolean; disabled?: boolean; onChange: (on: boolean) => void }) {
  return (
    <label htmlFor={id} className="flex cursor-pointer items-center gap-3 py-3">
      <span className="grid size-10 flex-none place-items-center self-start rounded-full bg-sage-bg text-sage-dark">
        <Icon name={icon} size={18} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-base font-semibold">{label}</span>
        <span className="mt-0.5 block text-sm text-soft">{sub}</span>
      </span>
      <input id={id} type="checkbox" role="switch" className={switchCls} checked={on} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
    </label>
  )
}

const NOTE_KEY = 'mona-safety-note'

/** Quick exit, discreet mode, the device lock and the credit report check. */
export function SafetySettings({ data }: { data: HouseholdData }) {
  const demo = useIsDemo()
  const toast = useToast()
  const userId = useUserId()
  const [supported, setSupported] = useState<boolean | null>(null)
  const [locked, setLocked] = useState(false)
  const [busy, setBusy] = useState(false)
  const discreet = data.profile.discreet_mode

  useEffect(() => {
    let live = true
    void lockSupported().then((ok) => {
      if (!live) return
      setSupported(ok)
      setLocked(lockEnabled())
    })
    return () => {
      live = false
    }
  }, [])

  // After the reload below, say what changed.
  useEffect(() => {
    try {
      const note = sessionStorage.getItem(NOTE_KEY)
      if (note) {
        sessionStorage.removeItem(NOTE_KEY)
        toast.show(note)
      }
    } catch {
      /* storage blocked */
    }
  }, [toast])

  /**
   * Saves it, then reloads the page: phone browsers (Chrome on iPhone especially)
   * only pick up a new tab name and icon when a page loads.
   */
  async function setDiscreet(on: boolean) {
    setBusy(true)
    const { error } = await getBrowserSupabase().from('profiles').update({ discreet_mode: on }).eq('user_id', userId)
    if (error) {
      setBusy(false)
      reportFailure('save', error)
      return toast.show(`That didn’t save. ${whatNow(error)}`)
    }
    setDiscreetCookie(on)
    const homeScreen = window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true
    const note = on
      ? homeScreen
        ? `Discreet mode is on. To change the name under the icon on your home screen too, delete the app from your home screen and add it again. It will be called “${NEUTRAL_NAME}”.`
        : `Discreet mode is on. Monelle now shows as “${NEUTRAL_NAME}”.`
      : homeScreen
        ? 'Discreet mode is off. To change the name on your home screen back, delete the app from your home screen and add it again.'
        : 'Discreet mode is off.'
    try {
      sessionStorage.setItem(NOTE_KEY, note)
    } catch {
      /* the change still happened */
    }
    window.location.reload()
  }

  async function setLock(on: boolean) {
    if (!on) {
      disableLock()
      setLocked(false)
      toast.show('Lock turned off on this device')
      return
    }
    setBusy(true)
    const ok = await enableLock(appName(discreet))
    setBusy(false)
    setLocked(ok)
    toast.show(ok ? 'Lock turned on for this device' : 'The lock wasn’t set up. Nothing changed.')
  }

  return (
    <section id="safety" aria-labelledby="safety-title" className="grid scroll-mt-20 gap-3.5">
      <h2 id="safety-title">Safety and privacy</h2>
      <div className="flex gap-3 rounded-[22px] bg-peach px-4 py-3.5">
        <span className="grid size-10 flex-none place-items-center rounded-full bg-card text-amber">
          <Icon name="safety" size={18} />
        </span>
        <div>
          <p className="text-base">
            <b className="font-semibold">Quick exit</b> is always on
          </p>
          <p className="mt-0.5 text-sm text-[light-dark(#5a3a26,var(--soft))]">Tap Exit at the top of any screen. Monelle closes, a weather page opens, and you’re signed out on this phone. On a keyboard, press Esc twice.</p>
        </div>
      </div>
      <Card className="px-[18px] py-1 [&>*+*]:border-t [&>*+*]:border-line">
        <Toggle
          id="discreet"
          icon="more"
          label="Discreet name and icon"
          sub={`Shows as “${NEUTRAL_NAME}”, with a plain icon. Notifications never show amounts, and in discreet mode they don’t mention money at all. Inside the app, the name changes everywhere. If the app is already on your home screen, delete it and add it again to change the name there.`}
          on={discreet}
          disabled={demo || busy}
          onChange={(on) => void setDiscreet(on)}
        />
        <Toggle
          id="lock"
          icon="safety"
          label="App lock"
          sub={
            supported === false
              ? 'This phone or browser can’t do this. On a phone, add Monelle to your home screen or use Safari or Chrome.'
              : 'Face ID, your fingerprint or your passcode to open Monelle, and after a minute away. Only on this device.'
          }
          on={locked}
          disabled={demo || busy || !supported}
          onChange={(on) => void setLock(on)}
        />
      </Card>
      <Link to="/credit" className={btn('ghost', 'sm', 'justify-self-start')}>
        Check your credit report
      </Link>
    </section>
  )
}
