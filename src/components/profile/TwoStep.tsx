import { useState, type FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { z } from 'zod'
import { useToast } from '~/components/Toast'
import { Card, Field, Muted, Pill, Row, btn, inputCls } from '~/components/ui'
import { appName, isDiscreetCookie } from '~/lib/discreet'
import { isBroken, isConnection, whatNow } from '~/lib/failures'
import { reportFailure } from '~/lib/report-failure'
import { getBrowserSupabase } from '~/lib/supabase/client'

/** "ABCD EFGH IJKL …": easier to read and copy by hand. Authenticator apps ignore the spaces. */
const groupKey = (secret: string) => secret.replace(/(.{4})/g, '$1 ').trim()

const Code = z.string().regex(/^\d{6}$/, 'Type the 6-digit code from your code app.')

interface Setup {
  factorId: string
  qr: string
  secret: string
  /** otpauth:// link: on a phone, tapping it opens the authenticator app with Monelle filled in. */
  uri: string
  /** Setting up on the phone itself (so a QR code on this screen can't be scanned). */
  phone: boolean
}

/**
 * Two-step sign-in with an authenticator app (TOTP, through Supabase). Once it's on,
 * the database itself refuses her data until the code is entered at each sign-in.
 */
export function TwoStep({ userId, demo = false, onDone }: { userId: string; demo?: boolean; onDone?: () => void }) {
  const qc = useQueryClient()
  const toast = useToast()
  const [setup, setSetup] = useState<Setup | null>(null)
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [confirmOff, setConfirmOff] = useState(false)
  const [savedKey, setSavedKey] = useState(false)
  const [copied, setCopied] = useState(false)
  const key = ['mfa', userId]

  const factors = useQuery({
    queryKey: key,
    enabled: !demo,
    queryFn: async () => {
      const { data, error } = await getBrowserSupabase().auth.mfa.listFactors()
      if (error) throw error
      return data.all.filter((f) => f.factor_type === 'totp')
    },
  })
  const verified = factors.data?.find((f) => f.status === 'verified') ?? null

  async function start() {
    setError('')
    setBusy(true)
    const db = getBrowserSupabase()
    // Clear a half-finished setup from before, then start fresh.
    for (const f of factors.data ?? []) if (f.status !== 'verified') await db.auth.mfa.unenroll({ factorId: f.id })
    // In discreet mode the authenticator app lists it as "Notes", not Monelle.
    const issuer = appName(isDiscreetCookie(document.cookie))
    const { data, error: err } = await db.auth.mfa.enroll({ factorType: 'totp', friendlyName: `Authenticator ${new Date().toISOString().slice(0, 10)}`, issuer })
    setBusy(false)
    if (err || !data) {
      reportFailure('two-step', err)
      return setError(`Two-step sign-in wasn’t set up. ${whatNow(err)}`)
    }
    setSavedKey(false)
    setCopied(false)
    setSetup({ factorId: data.id, qr: data.totp.qr_code, secret: data.totp.secret, uri: data.totp.uri, phone: window.matchMedia('(pointer: coarse)').matches })
  }

  async function copyKey(secret: string) {
    try {
      await navigator.clipboard.writeText(secret)
      setCopied(true)
    } catch {
      toast.show('Couldn’t copy. Select the key and copy it instead.')
    }
  }

  async function confirm(e: FormEvent) {
    e.preventDefault()
    if (!setup) return
    if (!savedKey) return setError('Please save your setup key first. It’s how you get back in on a new phone.')
    setError('')
    const parsed = Code.safeParse(code.replace(/\s/g, ''))
    if (!parsed.success) return setError(parsed.error.issues[0]!.message)
    setBusy(true)
    const { error: err } = await getBrowserSupabase().auth.mfa.challengeAndVerify({ factorId: setup.factorId, code: parsed.data })
    setBusy(false)
    if (err && (isBroken(err) || isConnection(err))) {
      reportFailure('two-step', err)
      return setError(`We couldn’t check your code. ${whatNow(err)}`)
    }
    if (err) return setError('That code didn’t work. Check the time on your phone is right, and try the newest code.')
    setSetup(null)
    setCode('')
    await qc.invalidateQueries({ queryKey: key })
    toast.show('Two-step sign-in is on')
    onDone?.()
  }

  async function turnOff() {
    if (!verified) return
    setBusy(true)
    const { error: err } = await getBrowserSupabase().auth.mfa.unenroll({ factorId: verified.id })
    setBusy(false)
    setConfirmOff(false)
    if (err && (isBroken(err) || isConnection(err))) {
      reportFailure('two-step', err)
      return toast.show(`Two-step sign-in is still on. ${whatNow(err)}`)
    }
    if (err) return toast.show('That didn’t work. Please sign in again and try once more.')
    await qc.invalidateQueries({ queryKey: key })
    toast.show('Two-step sign-in is off')
  }

  if (demo)
    return (
      <Card>
        <h2>Two-step sign-in</h2>
        <Muted className="mt-1.5">With your own account, you can add a second lock: each time you sign in, you also type a 6-digit code from a free app on your phone. Even someone who knows your password can’t get in.</Muted>
      </Card>
    )

  return (
    <Card data-testid="two-step">
      <Row>
        <h2>Two-step sign-in</h2>
        {verified ? <Pill tone="ok">On</Pill> : factors.isSuccess && <Pill tone="warn">Off</Pill>}
      </Row>
      <Muted className="mt-1.5">
        {verified
          ? 'Each time you sign in, Monelle asks for a 6-digit code from the code app on your phone. Even someone who knows your password can’t see your numbers.'
          : 'Recommended. When you sign in, Monelle will ask for your password and a 6-digit code from a free app on your phone. So even someone who knows your password can’t get in.'}
      </Muted>

      {!verified && !setup && (
        <button type="button" className={btn('solid', 'sm', 'mt-3')} onClick={() => void start()} disabled={busy || !factors.isSuccess}>
          {busy ? 'One moment…' : 'Turn on two-step sign-in'}
        </button>
      )}

      {setup && (
        <form onSubmit={(e) => void confirm(e)} noValidate className="mt-4">
          <p className="text-sm font-semibold">1. Get a code app</p>
          <p className="mt-1 text-sm text-soft">
            You need a free app that makes the 6-digit codes. If you don’t have one, download <b className="font-semibold text-ink">Google Authenticator</b> or <b className="font-semibold text-ink">Microsoft Authenticator</b> from the App Store or Google Play. Already use 1Password or another one? That works too.
          </p>

          <p className="mt-4 text-sm font-semibold">2. Add Monelle to the app</p>
          {setup.phone ? (
            <>
              <p className="mt-1 text-sm text-soft">Tap the button. Your phone will ask which app to use: pick the one from step 1, then tap Save or Add.</p>
              <a href={setup.uri} className={btn('solid', 'sm', 'mt-2.5')}>
                Add Monelle to my code app
              </a>
              <p className="mt-2.5 text-[13px] text-soft">
                Nothing happened? Open the code app yourself, tap <b className="font-semibold text-ink">+</b>, choose <b className="font-semibold text-ink">Enter a setup key</b> (or similar), and paste the key from step 3.
              </p>
              <details className="mt-2 text-[13px] text-soft">
                <summary className="cursor-pointer font-semibold text-ink">Using a different phone for the codes?</summary>
                <p className="mt-1.5">In the code app on that phone, tap + and scan this:</p>
                <img src={setup.qr} alt="QR code to add Monelle to your code app" width={180} height={180} className="my-2 rounded-[12px] bg-white p-2" />
              </details>
            </>
          ) : (
            <>
              <p className="mt-1 text-sm text-soft">On your phone, open the code app, tap + (add), and point the camera at this square:</p>
              <p className="mt-1 text-sm text-soft">
                Can’t scan it? Choose <b className="font-semibold text-ink">Enter a setup key</b> below in the authenticator app, and then type the key from step 3.
              </p>
              <img src={setup.qr} alt="QR code to add Monelle to your code app" width={180} height={180} className="my-3 rounded-[12px] bg-white p-2" />
            </>
          )}

          <div className="mt-2 rounded-[14px] bg-amber-bg px-4 py-3.5" data-testid="setup-key">
            <p className="text-sm font-semibold">3. Save your setup key</p>
            <p className="mt-1 text-sm">
              If you lose or change your phone, this key is how you get back in: you add it to the code app on your new phone. <b>You’ll only see it now.</b>
            </p>
            <code className="my-2.5 block rounded-[10px] bg-card px-3 py-2.5 font-mono text-[15px] tracking-wide break-all select-all" data-testid="totp-secret">
              {groupKey(setup.secret)}
            </code>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={btn('ghost', 'sm')} onClick={() => void copyKey(setup.secret)}>
                {copied ? 'Copied' : 'Copy key'}
              </button>
            </div>
            <p className="mt-2 text-[13px] text-soft">
              Write it on paper and keep it somewhere safe, or save it in a password app only you can open. Don’t save it on a shared device or email it somewhere someone else can read.
            </p>
            <label className="mt-2.5 flex cursor-pointer items-start gap-2.5 text-sm font-semibold">
              <input type="checkbox" className="mt-0.5 size-[20px] flex-none accent-sage" checked={savedKey} onChange={(e) => setSavedKey(e.target.checked)} />
              I’ve saved my setup key somewhere safe
            </label>
          </div>

          <div className="mt-4">
            <Field label="4. Type the 6-digit code the app shows for Monelle" htmlFor="mfa-new" hint="It changes every 30 seconds. Use the newest one.">
              <input id="mfa-new" className={inputCls} inputMode="numeric" autoComplete="one-time-code" maxLength={7} value={code} onChange={(e) => setCode(e.target.value)} />
            </Field>
          </div>
          {!savedKey && (
            <p id="mfa-why" className="mb-2 text-[13px] text-soft">
              Tick “I’ve saved my setup key somewhere safe” above to turn it on.
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <button type="submit" className={btn('solid', 'sm')} disabled={busy || !savedKey} aria-describedby={savedKey ? undefined : 'mfa-why'}>
              {busy ? 'Checking…' : 'Turn it on'}
            </button>
            <button
              type="button"
              className={btn('plain', 'sm')}
              onClick={() => {
                void getBrowserSupabase().auth.mfa.unenroll({ factorId: setup.factorId })
                setSetup(null)
                setError('')
              }}
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {verified &&
        (confirmOff ? (
          <div className="mt-3 rounded-[12px] bg-amber-bg px-3.5 py-3 text-sm">
            <p>Turn off two-step sign-in? Anyone with your password could then sign in.</p>
            <div className="mt-2 flex gap-2">
              <button type="button" className={btn('solid', 'sm', '!border-rose !bg-rose')} onClick={() => void turnOff()} disabled={busy}>
                Turn it off
              </button>
              <button type="button" className={btn('plain', 'sm')} onClick={() => setConfirmOff(false)}>
                Keep it on
              </button>
            </div>
          </div>
        ) : (
          <button type="button" className={btn('plain', 'sm', 'mt-3')} onClick={() => setConfirmOff(true)}>
            Turn off
          </button>
        ))}

      <p className="mt-2 text-[13px] text-amber" role="alert">
        {error}
      </p>
    </Card>
  )
}
