import { useState } from 'react'
import { hasChildren } from '~/lib/kids'
import { Link, createFileRoute, useRouteContext } from '@tanstack/react-router'
import { useQueryClient } from '@tanstack/react-query'
import { useSheets } from '~/components/Sheets'
import { useToast } from '~/components/Toast'
import { PageLoading, useMoney } from '~/components/useMoney'
import { usePdfExport } from '~/components/usePdfExport'
import { LegalLinks } from '~/components/LegalPage'
import { MonaPlus } from '~/components/profile/MonaPlus'
import { SafetySettings } from '~/components/profile/SafetySettings'
import { Helpers } from '~/components/profile/Helpers'
import { Reminders } from '~/components/profile/Reminders'
import { TwoStep } from '~/components/profile/TwoStep'
import { Amt, Card, Field, Head, Sheet, SheetActions, Stack, btn, inputCls } from '~/components/ui'
import { deleteMyAccount } from '~/lib/account.functions'
import { getDemoChecklist, leaveDemo, resetDemo } from '~/lib/demo'
import { downloadFile, summaryText, transactionsCsv } from '~/lib/export'
import { formatMoney as fmt } from '~/lib/format'
import { useChange, useIsDemo, type HouseholdData } from '~/lib/household'
import { SITUATIONS } from '~/lib/onboarding'
import { turnOffReminders } from '~/lib/push-client'
import { signOut, endSession, wipeBrowserData } from '~/lib/sign-out'
import { allRows } from '~/lib/all-rows'
import { whatNow } from '~/lib/failures'
import { reportFailure } from '~/lib/report-failure'
import { getBrowserSupabase } from '~/lib/supabase/client'

export const Route = createFileRoute('/_app/profile')({
  head: () => ({ meta: [{ title: 'Profile · Monelle' }] }),
  component: Profile,
})

const SITUATION_LABEL: Record<(typeof SITUATIONS)[number], string> = {
  separated: 'Separated',
  divorced: 'Divorced',
  widowed: 'Widowed',
  starting_fresh: 'Starting fresh',
  prefer_not_to_say: 'Prefer not to say',
}

/** Everything she has in Monelle, for the JSON export. In demo mode, the example household. */
async function everything(demo: boolean, d: HouseholdData) {
  if (demo) {
    const { profile, income, categories, accounts, debts, transactions, goals, contributions, childCosts, receipts, arrangements, arrangementPayments, bankItems, bankRules, bigSums } = d
    return { profile, income, categories, accounts, debts, transactions, goals, goalContributions: contributions, childCosts, receipts, arrangements, arrangementPayments, bigSums, bankItems, bankRules, checklist: [...getDemoChecklist()] }
  }
  const db = getBrowserSupabase()
  // Every query names her: helpers can also read rows others shared with them.
  const me = d.profile.user_id
  const [income, categories, accounts, debts, transactions, goals, goalContributions, childCosts, receipts, arrangements, arrangementPayments, bankItems, bankRules, checklist, conversations, documents, bigSums] = await Promise.all([
    allRows((a, b) => db.from('income_sources').select('*').eq('user_id', me).order('id').range(a, b)),
    allRows((a, b) => db.from('budget_categories').select('*').eq('user_id', me).order('id').range(a, b)),
    allRows((a, b) => db.from('financial_accounts').select('*').eq('user_id', me).order('id').range(a, b)),
    allRows((a, b) => db.from('debts').select('*').eq('user_id', me).order('id').range(a, b)),
    allRows((a, b) => db.from('transactions').select('*').eq('user_id', me).order('spent_on').order('id').range(a, b)),
    allRows((a, b) => db.from('savings_goals').select('*').eq('user_id', me).order('id').range(a, b)),
    allRows((a, b) => db.from('goal_contributions').select('*').eq('user_id', me).order('contributed_on').order('id').range(a, b)),
    allRows((a, b) => db.from('shared_child_costs').select('*').eq('user_id', me).order('id').range(a, b)),
    allRows((a, b) => db.from('support_receipts').select('*').eq('user_id', me).order('month').order('id').range(a, b)),
    allRows((a, b) => db.from('arrangements').select('*').eq('user_id', me).order('id').range(a, b)),
    allRows((a, b) => db.from('arrangement_payments').select('*').eq('user_id', me).order('month').order('id').range(a, b)),
    allRows((a, b) => db.from('bank_items').select('*').eq('user_id', me).order('posted_on').order('id').range(a, b)),
    allRows((a, b) => db.from('bank_rules').select('*').eq('user_id', me).order('id').range(a, b)),
    allRows((a, b) => db.from('checklist_progress').select('task_key, completed_at').eq('user_id', me).order('task_key').range(a, b)),
    allRows((a, b) => db.from('chat_threads').select('title, display, updated_at').eq('user_id', me).order('updated_at').order('id').range(a, b)),
    // Her documents' details. The files themselves are downloaded from Documents.
    allRows((a, b) => db.from('documents').select('title, kind, document_date, mime_type, size_bytes, note, created_at').eq('user_id', me).order('id').range(a, b)),
    allRows((a, b) => db.from('big_sums').select('*').eq('user_id', me).order('received_on').order('id').range(a, b)),
  ])
  return { profile: d.profile, income, categories, accounts, debts, transactions, goals, goalContributions, childCosts, receipts, arrangements, arrangementPayments, bigSums, bankItems, bankRules, checklist, conversations, documents }
}

function Profile() {
  const { view, error } = useMoney()
  const demo = useIsDemo()
  const { user } = useRouteContext({ from: '/_app' })
  const qc = useQueryClient()
  const toast = useToast()
  const { openForm } = useSheets()
  const { change } = useChange()
  const [summary, setSummary] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [busy, setBusy] = useState(false)
  const pdf = usePdfExport()
  if (!view) return <PageLoading error={error} />
  const { data, today, spending, position: pos } = view
  const p = data.profile
  const kids = hasChildren(data)

  function editDetails() {
    openForm({
      title: 'Your details',
      fields: [
        { key: 'name', label: 'First name', value: p.first_name },
        {
          key: 'situation',
          label: 'Situation',
          type: 'select',
          value: p.situation ?? 'prefer_not_to_say',
          options: SITUATIONS.map((s) => [s, SITUATION_LABEL[s]]),
        },
        {
          key: 'kids',
          label: 'Do you have children?',
          type: 'select',
          value: kids ? 'yes' : 'no',
          options: [
            ['yes', 'Yes, and I look after or pay for them'],
            ['no', 'No, or they’re grown up'],
          ],
          info: 'If you choose No, Monelle leaves out children’s costs and calls support “Support payments”. Nothing you entered is deleted.',
        },
        {
          key: 'partner',
          label: 'Do you share money, bills or children with a former partner?',
          type: 'select',
          value: p.has_former_partner === false ? 'no' : 'yes',
          options: [
            ['yes', 'Yes'],
            ['no', 'No'],
          ],
          info: 'Say yes if one of you pays the other support, too. If you choose No, Monelle leaves those parts out. Nothing you entered is deleted.',
          when: (v) => v.situation !== 'widowed',
        },
      ],
      onSave: (v) => {
        const name = String(v.name).trim().slice(0, 80)
        if (!name) return 'Add your name.'
        const situation = SITUATIONS.find((s) => s === v.situation) ?? 'prefer_not_to_say'
        change([{ kind: 'profile', patch: { first_name: name, situation, has_children: v.kids === 'yes', ...(situation === 'widowed' ? {} : { has_former_partner: v.partner !== 'no' }) } }], { message: 'Saved' })
      },
    })
  }

  async function exportCsv() {
    setBusy(true)
    try {
      const all = await everything(demo, data)
      downloadFile(`my-spending-${today}.csv`, transactionsCsv(all.transactions as HouseholdData['transactions'], all.categories as HouseholdData['categories']), 'text/csv;charset=utf-8')
      toast.show('Spending file saved. Look in your Downloads.')
    } catch (e) {
      reportFailure('files', e)
      toast.show(`Couldn’t make the file. ${whatNow(e)}`)
    }
    setBusy(false)
  }

  async function exportJson() {
    setBusy(true)
    try {
      const all = await everything(demo, data)
      downloadFile(`my-data-for-another-app-${today}.json`, JSON.stringify({ exported: today, ...all }, null, 2), 'application/json')
      toast.show('File saved. Look in your Downloads.')
    } catch (e) {
      reportFailure('files', e)
      toast.show(`Couldn’t make the file. ${whatNow(e)}`)
    }
    setBusy(false)
  }

  async function copySummary() {
    const text = summaryText(data, today)
    try {
      await navigator.clipboard.writeText(text)
      toast.show('Summary copied')
    } catch {
      setSummary(text)
    }
  }

  return (
    <>
      <Head title="Profile" sub={demo ? 'Example household' : (user.email ?? '')} back={{ to: '/more' }} />
      <Stack>
        <Card>
          <div className="flex items-center gap-3">
            <span aria-hidden="true" className="soft grid size-12 flex-none place-items-center rounded-full bg-peach-2 text-[22px] text-amber">
              {(p.first_name || 'Y').charAt(0).toUpperCase()}
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="text-[20px]">{p.first_name || 'You'}</h2>
              <p className="text-sm text-soft">
                {p.situation ? SITUATION_LABEL[p.situation as keyof typeof SITUATION_LABEL] : 'Situation not set'} · {kids ? 'Has children' : 'No children to look after'}
              </p>
            </div>
            <button type="button" className={btn('ghost', 'sm')} onClick={editDetails}>
              Edit
            </button>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-3 border-t border-line pt-3">
            <div>
              <p className="text-sm text-soft">Money coming in</p>
              <Amt className="text-[17px] font-semibold">{fmt(spending.plan.income)} a month</Amt>
            </div>
            <div>
              <p className="text-sm text-soft">What’s yours, after what you owe</p>
              <Amt className="text-[17px] font-semibold">{fmt(pos.net)}</Amt>
            </div>
          </div>
          <p className="mt-2 text-[13px] text-soft">
            Yours only: {fmt(pos.assets)} owned, {fmt(pos.debts)} owed.
            {pos.jointAssets || pos.jointDebts ? ` Joint items are kept separate.` : ''}
          </p>
        </Card>

        <SafetySettings data={data} />
        <TwoStep userId={user.id} demo={demo} />
        <Reminders data={data} />

        <section aria-labelledby="your-data" className="grid gap-3.5">
          <h2 id="your-data">Your data</h2>
          <Card>
            <p className="text-[15px] text-soft">Useful for a lawyer, a financial counselor, or your own records. Files are made on this device and nothing is uploaded. On a phone, the PDF opens your share options.</p>
            <div className="mt-3 grid gap-2 sm:flex sm:flex-wrap">
              <button type="button" className={btn('solid', 'sm')} onClick={() => void pdf.run('summary', data, today)} disabled={pdf.busy !== null}>
                {pdf.busy === 'summary' ? 'Making PDF…' : 'Summary for my lawyer (PDF)'}
              </button>
              <button type="button" className={btn('ghost', 'sm')} onClick={() => void exportCsv()} disabled={busy}>
                My spending (spreadsheet)
              </button>
              <button type="button" className={btn('plain', 'sm')} onClick={() => void copySummary()}>
                Copy a summary
              </button>
            </div>
            {/* The full copy is for moving to another app. It isn't meant to be read, so it sits apart. */}
            <p className="mt-4 border-t border-line pt-3 text-sm text-soft">
              Moving to another app? You can{' '}
              <button type="button" className="font-semibold text-sage underline-offset-2 hover:underline" onClick={() => void exportJson()} disabled={busy}>
                download everything as a technical file
              </button>
              . It’s made for other apps to read, not for reading yourself, so most people never need it.
            </p>
          </Card>
        </section>

        <Helpers />
        <MonaPlus />

        <section aria-labelledby="change-entered" className="grid gap-3.5">
          <h2 id="change-entered">Change what you entered</h2>
          <div className="rounded-[26px] bg-card px-[18px] py-1 shadow-card [&>*+*]:border-t [&>*+*]:border-line">
            {(
              [
                ['/money', 'What’s mine', 'Income, accounts, what you own and owe'],
                ['/budget', 'My month', 'Bills, groceries and everyday spending'],
                ['/goals', 'Goals', 'Your safety cushion and savings goals'],
              ] as const
            ).map(([to, label, sub]) => (
              <Link key={to} to={to} className="flex min-h-11 items-center gap-3 py-3 text-ink no-underline">
                <span className="min-w-0 flex-1">
                  <span className="block text-base font-semibold">{label}</span>
                  <span className="block text-sm text-soft">{sub}</span>
                </span>
                <span className="text-soft" aria-hidden="true">
                  ›
                </span>
              </Link>
            ))}
          </div>
        </section>

        <Card>
          <h2 className="text-[17px] font-semibold [font-family:inherit]">Account</h2>
          <div className="mt-3 grid gap-2 sm:flex sm:flex-wrap">
            {demo ? (
              <>
                <a href="/signup" onClick={() => leaveDemo()} className={btn('solid', 'sm')}>
                  Create your own account
                </a>
                <button
                  type="button"
                  className={btn('plain', 'sm')}
                  onClick={() => {
                    resetDemo()
                    void qc.invalidateQueries()
                    toast.show('Example data reset')
                  }}
                >
                  Reset example data
                </button>
              </>
            ) : (
              <>
                <button type="button" className={btn('plain', 'sm')} onClick={() => void signOut(qc)}>
                  Sign out
                </button>
                <button type="button" className={btn('plain', 'sm', '!text-rose')} onClick={() => setDeleting(true)}>
                  Delete my data
                </button>
              </>
            )}
          </div>
          {!demo && <p className="mt-2 text-[13px] text-soft">Delete my data deletes everything, for good, including your documents.</p>}
        </Card>
        <LegalLinks />
      </Stack>

      <Sheet open={summary !== null} onClose={() => setSummary(null)} label="Your summary">
        <textarea readOnly className={`${inputCls} min-h-[180px]`} value={summary ?? ''} aria-label="Summary text" />
        <SheetActions>
          <button type="button" className={btn()} onClick={() => setSummary(null)}>
            Done
          </button>
        </SheetActions>
      </Sheet>

      <Sheet open={deleting} onClose={() => setDeleting(false)} label="Delete my data">
        <DeleteAccount onCancel={() => setDeleting(false)} />
      </Sheet>
    </>
  )
}

const DELETE_FAILED = {
  signed_out: 'You’ve been signed out, so nothing was deleted. Please sign in again, then come back here.',
  failed: 'Your account wasn’t deleted. The problem is on our side, not yours. Please tap Delete everything again in a few minutes.',
  partly: 'Some of your documents were deleted, but your account is still here. The problem is on our side, not yours. Please tap Delete everything again in a few minutes to finish.',
} as const

function DeleteAccount({ onCancel }: { onCancel: () => void }) {
  const qc = useQueryClient()
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  /** Banks that couldn't be disconnected. Nothing has been deleted yet. */
  const [banks, setBanks] = useState<string[]>([])

  async function confirm(evenIfBankStays = false) {
    if (typed.trim() !== 'DELETE') return setError('Type DELETE in capitals to confirm.')
    setBusy(true)
    setError('')
    try {
      const r = await deleteMyAccount({ data: { confirm: 'DELETE', evenIfBankStays } })
      if (!r.ok) {
        setBusy(false)
        setBanks(r.reason === 'bank' ? r.banks : [])
        return r.reason === 'bank' ? undefined : setError(DELETE_FAILED[r.reason])
      }
    } catch (e) {
      setBusy(false)
      reportFailure('delete', e)
      // No clear answer, so never promise either way. Asking twice does no harm.
      return setError(`We don’t know yet if everything was deleted. ${whatNow(e, 'Delete everything')}`)
    }
    // Gone on the server. Now clear everything this device kept, and leave.
    await turnOffReminders(null).catch(() => undefined)
    await qc.cancelQueries()
    qc.clear()
    await wipeBrowserData()
    await endSession()
    window.location.replace('/')
  }

  return (
    <>
      <p className="text-soft">This deletes your account and everything in it, for good: your plan, spending, accounts, goals, support record, payments from your bank, documents and conversations with Monelle. It can’t be undone.</p>
      <p className="mt-2 text-sm text-soft">Want a copy first? Tap Cancel, then use Summary for my lawyer (PDF) under Your data.</p>
      <div className="mt-4">
        <Field label="Type DELETE to confirm" htmlFor="del">
          <input id="del" className={inputCls} value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" autoCapitalize="characters" />
        </Field>
      </div>
      {banks.length > 0 && (
        <div ref={(el) => el?.scrollIntoView({ block: 'nearest' })} role="alert" className="mt-2 rounded-[18px] bg-peach px-4 py-3.5 text-[15px] text-amber">
          <p>
            <b>Nothing has been deleted yet.</b> We couldn’t disconnect {banks.join(' and ')}. The problem is on our side, not yours. Please tap Delete everything again in a few minutes.
          </p>
          <p className="mt-2">Don’t want to wait? You can delete now and stop the sharing yourself. Go to my.plaid.com, the website of the company that connects your bank, sign in, and stop sharing with Monelle there.</p>
          <button type="button" className={btn('plain', 'sm', 'mt-2.5 text-rose')} onClick={() => void confirm(true)} disabled={busy || typed.trim() !== 'DELETE'}>
            Delete now anyway
          </button>
        </div>
      )}
      {typed.trim() !== 'DELETE' && (
        <p id="del-why" className="mt-2 text-right text-[13px] text-soft">
          Type DELETE in the box above to use Delete everything.
        </p>
      )}
      <SheetActions
        note={
          <p className="mb-2 text-[13px] text-amber empty:hidden" role="alert">
            {error}
          </p>
        }
      >
        <button type="button" className={btn('plain')} onClick={onCancel} disabled={busy}>
          Cancel
        </button>
        <button type="button" className={btn('solid', 'md', '!border-rose !bg-rose')} onClick={() => void confirm()} disabled={busy || typed.trim() !== 'DELETE'} aria-describedby={typed.trim() === 'DELETE' ? undefined : 'del-why'}>
          {busy ? 'Deleting…' : 'Delete everything'}
        </button>
      </SheetActions>
    </>
  )
}
