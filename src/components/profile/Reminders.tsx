import { useEffect, useState } from 'react'
import { getsSupport, showsAgreements } from '~/lib/kids'
import { useToast } from '~/components/Toast'
import { Card, Muted, Row, Pill, btn } from '~/components/ui'
import { useChange, useIsDemo, type HouseholdData } from '~/lib/household'
import { currentSubscription, pushSupport, turnOffReminders, turnOnReminders, type PushSupport } from '~/lib/push-client'
import { sendTestReminder } from '~/lib/push.functions'
import { whatNow } from '~/lib/failures'
import { reportFailure } from '~/lib/report-failure'
import { getBrowserSupabase } from '~/lib/supabase/client'

const KINDS = [
  ['notify_support', 'A support payment hasn’t arrived'],
  ['notify_arrangements', 'A bill your former partner agreed to pay shows no payment'],
  ['notify_bills', 'One of your bills is due today or tomorrow'],
  ['notify_review', 'Payments from your bank are waiting for you to check (Mondays)'],
  ['notify_checkin', 'Your Sunday check-in is ready'],
] as const

const TEST_RESULT = {
  sent: 'Test reminder sent',
  none: 'This device has stopped getting reminders. Tap Turn off on this device, then Turn on reminders.',
  failed: 'The test didn’t send. The problem is on our side, not your phone. You don’t need to change anything.',
  signed_out: 'You’ve been signed out. Please sign in again, then tap Send a test.',
} as const

/** Phone reminders: at most one a day, never with amounts or details. */
export function Reminders({ data }: { data: HouseholdData }) {
  const demo = useIsDemo()
  const toast = useToast()
  const { change } = useChange()
  const [support, setSupport] = useState<PushSupport | null>(null)
  const [on, setOn] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let live = true
    const s = pushSupport()
    void currentSubscription()
      .catch(() => null)
      .then((sub) => {
        if (!live) return
        setSupport(s)
        setOn(!!sub && s === 'ok')
      })
    return () => {
      live = false
    }
  }, [])

  async function toggle(next: boolean) {
    setBusy(true)
    if (next) {
      const r = await turnOnReminders(getBrowserSupabase())
      setOn(r === 'on')
      toast.show(r === 'on' ? 'Reminders are on for this device' : r === 'denied' ? 'Notifications are blocked. You can allow them in your browser or phone settings.' : r === 'blocked' ? 'This phone or browser didn’t allow it. Check that notifications are allowed for Monelle in your phone’s settings, then tap Turn on reminders again.' : `Reminders weren’t turned on. ${whatNow(r.error, 'Turn on reminders')}`)
    } else {
      const failed = await turnOffReminders(getBrowserSupabase())
      setOn(!!failed)
      toast.show(failed ? `Reminders are still on for this device. ${whatNow(failed.error, 'Turn off on this device')}` : 'Reminders are off for this device')
    }
    setBusy(false)
  }

  async function test() {
    setBusy(true)
    const r = await sendTestReminder().catch((error: unknown) => {
      reportFailure('reminders', error)
      return { error }
    })
    setBusy(false)
    toast.show('error' in r ? `The test didn’t send. ${whatNow(r.error, 'Send a test')}` : TEST_RESULT[r.result])
  }

  const note =
    support === 'install-first'
      ? 'On iPhone, add Monelle to your Home Screen first: tap Share, then Add to Home Screen. Open Monelle from there and turn reminders on.'
      : support === 'unsupported'
        ? 'This browser can’t show reminders. Try Chrome, Edge, Firefox or Safari, or add Monelle to your home screen.'
        : support === 'not-configured'
          ? 'You can’t turn on reminders right now. The problem is on our side, not your phone.'
          : null

  return (
    <Card data-testid="reminders">
      <Row>
        <h2>Reminders</h2>
        {on && <Pill tone="ok">On for this device</Pill>}
      </Row>
      <Muted className="mt-1.5">At most one a day, only when something needs you. They never show amounts, names or details, so they’re safe on a locked screen. In discreet mode they just say “You have a new reminder.”</Muted>
      {demo ? (
        <Muted className="mt-2">With your own account, you can turn reminders on for your phone.</Muted>
      ) : (
        <>
          {note && <p className="mt-3 rounded-[12px] bg-slate-bg px-3.5 py-2.5 text-sm text-slate">{note}</p>}
          {support === 'ok' && (
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" className={btn(on ? 'plain' : 'solid', 'sm')} onClick={() => void toggle(!on)} disabled={busy}>
                {on ? 'Turn off on this device' : 'Turn on reminders'}
              </button>
              {on && (
                <button type="button" className={btn('ghost', 'sm')} onClick={() => void test()} disabled={busy}>
                  Send a test
                </button>
              )}
            </div>
          )}
          <fieldset className="mt-3">
            <legend className="mb-1 text-sm font-semibold">Remind me when</legend>
            {KINDS.filter(([key]) => (key === 'notify_support' ? getsSupport(data) : key === 'notify_arrangements' ? showsAgreements(data) : true)).map(([key, label]) => (
              <label key={key} className="flex cursor-pointer items-start gap-3 border-t border-line py-2.5 first-of-type:border-t-0">
                <input
                  type="checkbox"
                  className="mt-0.5 size-[20px] flex-none accent-sage"
                  checked={data.profile[key]}
                  onChange={(e) => change([{ kind: 'profile', patch: { [key]: e.target.checked } }])}
                />
                <span className="text-sm">{label}</span>
              </label>
            ))}
          </fieldset>
        </>
      )}
    </Card>
  )
}
