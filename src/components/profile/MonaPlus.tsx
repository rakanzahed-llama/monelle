import { useState, type FormEvent } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { z } from 'zod'
import { Icon } from '~/components/Icon'
import { Card, Field, Panel, Pill, Row, btn, inputCls } from '~/components/ui'
import { useDiscreet, useIsDemo, useUserId } from '~/lib/household'
import { whatNow } from '~/lib/failures'
import { reportFailure } from '~/lib/report-failure'
import { getBrowserSupabase } from '~/lib/supabase/client'
import { PLUS_FEATURES, PLUS_PRICES, plusKey, usePlus } from '~/lib/plus'

const Code = z
  .string()
  .transform((s) => s.toUpperCase().replace(/[^A-Z0-9]/g, ''))
  .pipe(z.string().min(8, 'Check the code and try again.').max(32, 'Check the code and try again.'))

const Result = z.union([z.object({ ok: z.literal(true), plus_until: z.string() }), z.object({ ok: z.literal(false), reason: z.string() })])

const REASON: Record<string, string> = {
  invalid: 'That code wasn’t recognized. Check it and try again.',
  expired: 'That code has expired.',
  used_up: 'That code has already been used as many times as it allows.',
  already_used: 'You’ve already used this code.',
  too_many_attempts: 'Too many tries. Please wait an hour and try again.',
}

const longDate = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })

/**
 * Monelle Plus (M-Plus): what's free, what Plus adds, the prices and "Enter a code".
 * Paying isn't built yet, so the prices are shown for information. Redeeming a code
 * happens in the database, which checks it.
 */
export function MonaPlus() {
  const demo = useIsDemo()
  const discreet = useDiscreet()
  const userId = useUserId()
  const qc = useQueryClient()
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState('')
  const key = plusKey(userId)

  const status = usePlus()
  const plus = { data: demo ? null : status.until }

  async function redeem(e: FormEvent) {
    e.preventDefault()
    setError('')
    setDone('')
    const parsed = Code.safeParse(code)
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? 'Check the code and try again.')
    setBusy(true)
    try {
      const { data, error } = await getBrowserSupabase().rpc('redeem_plus_code', { p_code: parsed.data })
      if (error) throw error
      const r = Result.parse(data)
      if (r.ok) {
        setCode('')
        setDone(`Monelle Plus is on until ${longDate(r.plus_until)}.`)
        await qc.invalidateQueries({ queryKey: key })
      } else setError(REASON[r.reason] ?? REASON.invalid!)
    } catch (e) {
      reportFailure('plus', e)
      setError(`That didn’t work. ${whatNow(e)}`)
    }
    setBusy(false)
  }

  return (
    <section id="plus" aria-labelledby="plus-title" className="grid scroll-mt-20 gap-3.5" data-testid="mona-plus">
      <Row className="mt-2">
        <h2 id="plus-title">{discreet ? 'Plus' : 'Monelle Plus'}</h2>
        {plus.data && <Pill tone="ok">Active</Pill>}
      </Row>
      <Panel tone="peach" className="rounded-[26px] px-5 py-[18px]">
        <p className="soft text-[25px] leading-[1.2]">Monelle is free to use. You don’t need Plus.</p>
        <p className="mt-1.5 text-[15px] text-amber">Your plan, goals, bank files, support record and every safety feature stay free. Plus adds the few things below that cost us money each time you use them.</p>
      </Panel>
      <Card className="px-[18px] py-1">
        <ul className="m-0 list-none p-0">
          {PLUS_FEATURES.map((f) => (
            <li key={f.title} className="flex items-center gap-3 border-t border-line py-3 first:border-t-0">
              <span className="grid size-10 flex-none place-items-center rounded-full bg-sage-bg text-sage-dark">
                <Icon name={f.icon} size={22} />
              </span>
              <span className="min-w-0 flex-1">
                <b className="block font-semibold">{f.title}</b>
                <span className="text-sm text-soft">{f.detail}</span>
              </span>
              {f.soon && <span className="flex-none rounded-full bg-warm px-2.5 py-1 text-[11px] font-bold tracking-[0.03em] text-soft">SOON</span>}
            </li>
          ))}
        </ul>
      </Card>
      {plus.data ? (
        <Panel>
          <p className="font-semibold">Your Plus is on until {longDate(plus.data)}.</p>
          <p className="mt-1 text-[15px]">When it ends, you keep everything you made.</p>
        </Panel>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-[20px] bg-card px-4 py-3.5 shadow-card">
              <p className="text-sm text-soft">Monthly</p>
              <p className="soft mt-1 text-[30px] leading-[1.05]">{PLUS_PRICES.monthly}</p>
              <p className="text-sm text-soft">a month</p>
            </div>
            <div className="rounded-[20px] border-2 border-sage-bar bg-sage-bg px-4 py-3.5 text-sage-dark">
              <div className="flex items-center justify-between gap-1">
                <p className="text-sm">Yearly</p>
                <span className="flex-none rounded-full bg-card px-2 py-1 text-[11px] font-bold tracking-[0.03em] whitespace-nowrap text-ink">SAVE {PLUS_PRICES.yearlySaving}</span>
              </div>
              <p className="soft mt-1 text-[30px] leading-[1.05]">{PLUS_PRICES.yearly}</p>
              <p className="text-sm">a year</p>
            </div>
          </div>
          <p className="text-center text-[15px] text-soft">You can’t pay for Plus in Monelle yet. For now, it comes with a code from a support organization.</p>
        </>
      )}
      {demo ? (
        <p className="text-center text-[15px] text-soft">Codes can be used with your own account.</p>
      ) : (
        <Card>
          <form onSubmit={(e) => void redeem(e)} noValidate>
            <Field label={plus.data ? 'Have another code? Enter it here' : 'Have a code from a support organization? Enter it here'} htmlFor="plus-code">
              <div className="flex gap-2">
                <input id="plus-code" className={inputCls} value={code} onChange={(e) => setCode(e.target.value)} autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={64} placeholder="e.g. ABCD-2026-WXYZ" />
                <button type="submit" className={btn('solid', 'md', 'flex-none')} disabled={busy || !code.trim()}>
                  {busy ? 'Checking…' : 'Redeem'}
                </button>
              </div>
            </Field>
            <p className="text-[13px] text-amber" role="alert">
              {error}
            </p>
            <p className="text-[13px] text-sage" aria-live="polite">
              {done}
            </p>
          </form>
        </Card>
      )}
    </section>
  )
}
