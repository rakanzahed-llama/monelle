import { Fragment, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link, createFileRoute, useLocation, useRouter } from '@tanstack/react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { renderMarkdown } from '~/components/Markdown'
import { Disclaimer, Panel, Sheet, btn, linkBtn } from '~/components/ui'
import { formatMoney as fmt } from '~/lib/format'
import { shortDate, todayIso } from '~/lib/dates'
import { useChange, useHousehold, useIsDemo, useUserId } from '~/lib/household'
import { demoReply } from '~/lib/mona/demo'
import type { DisplayItem, StreamEvent } from '~/lib/mona/chat'
import { SUGGESTED_PROMPTS } from '~/lib/mona/prompt'
import { allowanceLine, questionsLeft } from '~/lib/mona/usage'
import { getMonaAllowance } from '~/lib/mona.functions'
import type { Proposal } from '~/lib/mona/tools'
import { getBrowserSupabase } from '~/lib/supabase/client'
import { useToast } from '~/components/Toast'

export const Route = createFileRoute('/_app/mona')({
  head: () => ({ meta: [{ title: 'Ask Monelle · Monelle' }] }),
  component: AskMona,
})

declare module '@tanstack/react-router' {
  interface HistoryState {
    /** A question another page asks Monelle on her behalf (kept out of the URL). */
    ask?: string
  }
}

interface Thread {
  id: string | null
  display: DisplayItem[]
  proposals: Record<string, Proposal>
}

const EMPTY: Thread = { id: null, display: [], proposals: {} }

/**
 * The conversation open in this tab, by id only. Kept for the tab so a refresh or
 * a trip to another page carries on where she was; signing out (or quick exit)
 * clears session storage, so each sign-in starts a fresh conversation.
 */
const OPEN_THREAD_KEY = 'mona-open-thread'
function readOpenThread(): string | null {
  try {
    return sessionStorage.getItem(OPEN_THREAD_KEY)
  } catch {
    return null
  }
}
function rememberOpenThread(id: string | null) {
  try {
    if (id) sessionStorage.setItem(OPEN_THREAD_KEY, id)
    else sessionStorage.removeItem(OPEN_THREAD_KEY)
  } catch {
    /* storage blocked: she just starts fresh after a refresh */
  }
}

function useOpenThread(userId: string, demo: boolean) {
  return useQuery({
    queryKey: ['mona-thread', userId],
    queryFn: async (): Promise<Thread> => {
      // The example conversation lives only in memory.
      if (demo) return EMPTY
      const id = readOpenThread()
      if (!id) return EMPTY
      const { data, error } = await getBrowserSupabase().from('chat_threads').select('id, display, proposals').eq('id', id).eq('user_id', userId).maybeSingle()
      if (error) throw error
      if (!data) {
        rememberOpenThread(null)
        return EMPTY
      }
      return { id: data.id, display: data.display as unknown as DisplayItem[], proposals: data.proposals as unknown as Record<string, Proposal> }
    },
    staleTime: Infinity,
  })
}

function AskMona() {
  const userId = useUserId()
  const qc = useQueryClient()
  const router = useRouter()
  const location = useLocation()
  const demo = useIsDemo()
  const saved = useOpenThread(userId, demo)
  const household = useHousehold().data
  const firstName = household?.profile.first_name ?? ''
  const [thread, setThread] = useState<Thread | null>(null)
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [streaming, setStreaming] = useState('')
  const abort = useRef<AbortController | null>(null)
  const endRef = useRef<HTMLDivElement>(null)
  const asked = useRef(false)
  const [historyOpen, setHistoryOpen] = useState(false)

  const t = thread ?? saved.data ?? null

  // Questions left this month (not in the example, which never calls the AI).
  const allowanceKey = ['mona-allowance', userId]
  const allowance = useQuery({ queryKey: allowanceKey, enabled: !demo, queryFn: () => getMonaAllowance() }).data ?? null
  const usedUp = !!allowance && questionsLeft(allowance.used, allowance.limit) === 0

  // Remember which conversation is open in this tab (not in the example).
  const openId = t?.id
  useEffect(() => {
    if (!demo && t) rememberOpenThread(openId ?? null)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only the id matters
  }, [openId, demo, !!t])

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'nearest' })
  }, [t?.display.length, streaming])

  async function ask(question: string) {
    const text = question.trim()
    if (!text || busy || !t || usedUp) return
    setDraft('')
    setBusy(true)
    setStreaming('')
    let current: Thread = { ...t, display: [...t.display, { kind: 'user', text }] }
    setThread(current)
    const update = (fn: (x: Thread) => Thread) => {
      current = fn(current)
      setThread(current)
    }
    let buffer = ''
    const flushText = () => {
      if (buffer.trim()) update((x) => ({ ...x, display: [...x.display, { kind: 'assistant', text: buffer }] }))
      buffer = ''
      setStreaming('')
    }
    const ctrl = new AbortController()
    abort.current = ctrl
    if (demo) {
      // Example mode: answered in the browser from the example numbers. No AI call, nothing saved.
      await new Promise((r) => setTimeout(r, 400))
      const reply = household ? demoReply(text, household, todayIso(), () => crypto.randomUUID()) : { text: 'One moment, the example is still loading.' }
      update((x) => ({ ...x, display: [...x.display, { kind: 'assistant', text: reply.text, example: true }] }))
      if (reply.proposal) {
        const p = reply.proposal
        update((x) => ({ ...x, proposals: { ...x.proposals, [p.id]: p }, display: [...x.display, { kind: 'card', id: p.id }] }))
      }
      abort.current = null
      setBusy(false)
      qc.setQueryData(['mona-thread', userId], current)
      return
    }
    try {
      const res = await fetch('/api/mona', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ threadId: current.id, message: text, today: todayIso() }),
        signal: ctrl.signal,
      })
      if (!res.ok || !res.body) {
        const err = (await res.json().catch(() => null)) as { error?: string } | null
        update((x) => ({ ...x, display: [...x.display, { kind: 'notice', text: err?.error ?? 'Something went wrong on my side. Please try again.' }] }))
        return
      }
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader()
      let pending = ''
      for (;;) {
        const { value, done } = await reader.read()
        if (done) break
        pending += value
        const lines = pending.split('\n')
        pending = lines.pop() ?? ''
        for (const line of lines) {
          if (!line.trim()) continue
          const e = JSON.parse(line) as StreamEvent
          if (e.t === 'thread') update((x) => ({ ...x, id: e.id }))
          else if (e.t === 'text') {
            buffer += e.d
            setStreaming(buffer)
          } else if (e.t === 'card') {
            flushText()
            update((x) => ({ ...x, proposals: { ...x.proposals, [e.proposal.id]: e.proposal }, display: [...x.display, { kind: 'card', id: e.proposal.id }] }))
          } else if (e.t === 'notice' || e.t === 'error') {
            flushText()
            update((x) => ({ ...x, display: [...x.display, { kind: 'notice', text: e.text }] }))
          }
        }
      }
      flushText()
    } catch {
      flushText()
      if (ctrl.signal.aborted) update((x) => ({ ...x, display: [...x.display, { kind: 'notice', text: 'Stopped.' }] }))
      else update((x) => ({ ...x, display: [...x.display, { kind: 'notice', text: 'I couldn’t reach Monelle just now. Please check your connection and try again.' }] }))
    } finally {
      abort.current = null
      setBusy(false)
      setStreaming('')
      qc.setQueryData(['mona-thread', userId], current)
      void qc.invalidateQueries({ queryKey: allowanceKey })
    }
  }

  // A question from another page ("What can I do?", "Ask Monelle"), passed in history state.
  useEffect(() => {
    const q = location.state.ask
    if (!q || asked.current || !t) return
    asked.current = true
    void router.navigate({ to: '/mona', replace: true, state: {} })
    void ask(q)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.state.ask, t])

  function startOver() {
    abort.current?.abort()
    setThread(EMPTY)
    qc.setQueryData(['mona-thread', userId], EMPTY)
  }

  /** Reopens a past conversation so she can read it or carry on. */
  async function openThread(id: string): Promise<boolean> {
    const { data, error } = await getBrowserSupabase().from('chat_threads').select('id, display, proposals').eq('id', id).eq('user_id', userId).maybeSingle()
    if (error || !data) return false
    const next: Thread = { id: data.id, display: data.display as unknown as DisplayItem[], proposals: data.proposals as unknown as Record<string, Proposal> }
    setThread(next)
    qc.setQueryData(['mona-thread', userId], next)
    return true
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    void ask(draft)
  }

  const setStatus = (id: string, status: Proposal['status']) =>
    setThread((x) => {
      const base = x ?? t
      if (!base) return x
      const p = base.proposals[id]
      return p ? { ...base, proposals: { ...base.proposals, [id]: { ...p, status } } } : base
    })

  const items = t?.display ?? []
  const greeting = `Hi${firstName ? ` ${firstName}` : ''}. Ask me about your money in your own words, or tap a question below. If you tell me something you bought, nothing is saved until you tap Confirm.`

  return (
    <>
      {/* Stays at the top while the conversation scrolls underneath. */}
      <div data-testid="mona-header" className="sticky top-0 z-10 -mt-6 mb-4 border-b border-line bg-bg pt-6 pb-3 md:-mt-16 md:pt-10">
        <div className="flex items-center gap-3 pr-[76px] md:pr-0">
          <span aria-hidden="true" className="soft grid size-11 flex-none place-items-center rounded-full bg-peach-2 text-xl text-amber">
            M
          </span>
          <div className="min-w-0">
            <h1 className="text-[26px] leading-tight">Ask Monelle</h1>
            <p className="text-sm text-soft">Nothing changes unless you tap Confirm.</p>
          </div>
        </div>
        {(!demo || items.length > 0) && (
          <div className="mt-2.5 flex flex-wrap gap-2">
            {!demo && (
              <button type="button" className={btn('ghost', 'sm', 'text-[14px]')} onClick={() => setHistoryOpen(true)} disabled={busy}>
                Past conversations
              </button>
            )}
            {items.length > 0 && (
              <button type="button" className={btn('ghost', 'sm', 'text-[14px]')} onClick={startOver} disabled={busy}>
                New conversation
              </button>
            )}
          </div>
        )}
      </div>
      <Sheet open={historyOpen} onClose={() => setHistoryOpen(false)} label="Past conversations">
        <History
          currentId={t?.id ?? null}
          onOpen={async (id) => {
            const ok = await openThread(id)
            if (ok) setHistoryOpen(false)
            return ok
          }}
          onDeleted={(id) => {
            if (t?.id === id) startOver()
          }}
          onClose={() => setHistoryOpen(false)}
        />
      </Sheet>
      <div className="flex min-h-[120px] flex-col gap-3" aria-live="polite" aria-busy={busy}>
        {!t && <p className="text-soft">{saved.isError ? 'We couldn’t load your conversation. Please refresh.' : 'Loading…'}</p>}
        {t && <Bubble role="assistant">{greeting}</Bubble>}
        {items.map((item, i) => (
          <Fragment key={i}>
            {item.kind === 'user' && <Bubble role="user">{item.text}</Bubble>}
            {item.kind === 'assistant' && (
              <Bubble role="assistant">
                {renderMarkdown(item.text)}
                {item.example && <div className="mt-2 text-xs text-soft">Example answer</div>}
              </Bubble>
            )}
            {item.kind === 'notice' && <p className="self-start rounded-[12px] bg-slate-bg px-3.5 py-2.5 text-sm text-slate">{item.text}</p>}
            {item.kind === 'card' && t?.proposals[item.id] && (t.id || demo) && <ConfirmCard proposal={t.proposals[item.id]!} threadId={t.id} demo={demo} onStatus={setStatus} />}
          </Fragment>
        ))}
        {busy && (streaming ? <Bubble role="assistant">{renderMarkdown(streaming)}</Bubble> : <Bubble role="assistant" typing>Thinking…</Bubble>)}
        {/* Ideas to start with, in the conversation itself so they never cover a message. */}
        {t && !busy && !usedUp && items.length < 4 && (
          <div role="group" className="flex flex-wrap gap-2 pt-1" aria-label="Questions you can ask">
            {SUGGESTED_PROMPTS.map((s) => (
              <button key={s} type="button" onClick={() => void ask(s)} className="min-h-11 rounded-full bg-sage-bg px-4 py-2 text-left text-[15px] font-semibold text-sage-dark">
                {s}
              </button>
            ))}
          </div>
        )}
        <div ref={endRef} />
      </div>

      <div className="sticky bottom-[calc(64px+env(safe-area-inset-bottom))] z-[5] mt-3 bg-bg pt-3 pb-4 md:bottom-0">
        {usedUp && allowance && (
          <Panel tone="peach" className="mb-3" data-testid="mona-used-up">
            <p className="font-semibold">You’ve used your {allowance.limit} {allowance.plus ? '' : 'free '}questions for this month.</p>
            <p className="mt-1 text-[15px]">
              They start again on the 1st. Your numbers are still on Home and My month, and everything else in Monelle works as usual.
              {!allowance.plus && (
                <>
                  {' '}
                  <Link to="/profile" hash="plus" className="font-semibold">
                    About Monelle Plus
                  </Link>
                </>
              )}
            </p>
          </Panel>
        )}
        <form onSubmit={submit} className="flex items-center gap-2 rounded-full bg-card p-1.5 pl-2 shadow-card">
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Ask about your money…"
            aria-label="Message Monelle"
            autoComplete="off"
            maxLength={2000}
            disabled={usedUp}
            className="min-w-0 flex-1 border-0 bg-transparent px-3 py-2 text-base outline-none"
          />
          {busy ? (
            <button type="button" className={btn('plain', 'sm')} onClick={() => abort.current?.abort()}>
              Stop
            </button>
          ) : (
            <button type="submit" aria-label="Send" className="grid size-11 flex-none place-items-center rounded-full bg-sage text-on-sage disabled:opacity-50" disabled={!draft.trim() || !t || usedUp}>
              <svg aria-hidden="true" width="20" height="20" viewBox="0 0 20 20">
                <path d="M10 16V4M5 9l5-5 5 5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
          )}
        </form>
        {allowance && !usedUp && (
          <p className="mt-2 text-center text-[13px] text-soft" data-testid="mona-allowance">
            {allowanceLine(allowance.used, allowance.limit, allowance.plus)}
          </p>
        )}
      </div>
      <Disclaimer />
    </>
  )
}

/** Her saved conversations, newest first. Open one to carry on, or delete it. */
function History({ currentId, onOpen, onDeleted, onClose }: { currentId: string | null; onOpen: (id: string) => Promise<boolean>; onDeleted: (id: string) => void; onClose: () => void }) {
  const userId = useUserId()
  const qc = useQueryClient()
  const toast = useToast()
  const [confirming, setConfirming] = useState<string | null>(null)
  const [opening, setOpening] = useState<string | null>(null)
  const list = useQuery({
    queryKey: ['mona-threads', userId],
    queryFn: async () => {
      const { data, error } = await getBrowserSupabase().from('chat_threads').select('id, title, updated_at').order('updated_at', { ascending: false }).limit(50)
      if (error) throw error
      return data
    },
    staleTime: 0,
  })

  async function remove(id: string) {
    const { error } = await getBrowserSupabase().from('chat_threads').delete().eq('id', id)
    setConfirming(null)
    if (error) return toast.show('Couldn’t delete that conversation. Please try again.')
    qc.setQueryData(['mona-threads', userId], (xs: typeof list.data) => xs?.filter((x) => x.id !== id))
    onDeleted(id)
    toast.show('Conversation deleted')
  }

  const when = (iso: string) => new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })

  return (
    <>
      <h2>Past conversations</h2>
      <p className="mt-1 mb-3 text-sm text-soft">Open one to read it or carry on where you left off.</p>
      {list.isPending && <p className="py-3 text-soft">Loading…</p>}
      {list.isError && <p className="py-3 text-soft">We couldn’t load your conversations. Please try again.</p>}
      {list.data?.length === 0 && <p className="py-3 text-soft">No conversations yet. Ask Monelle something to start one.</p>}
      <ul className="m-0 list-none p-0">
        {list.data?.map((c) => (
          <li key={c.id} className="border-t border-line py-2 first:border-t-0">
            {confirming === c.id ? (
              <div className="flex flex-wrap items-center gap-2 py-1">
                <span className="flex-1 text-sm">Delete this conversation? It can’t be undone.</span>
                <button type="button" className={btn('plain', 'sm', 'text-rose')} onClick={() => void remove(c.id)}>
                  Delete
                </button>
                <button type="button" className={btn('plain', 'sm')} onClick={() => setConfirming(null)}>
                  Keep
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={opening !== null}
                  onClick={async () => {
                    setOpening(c.id)
                    const ok = await onOpen(c.id)
                    setOpening(null)
                    if (!ok) toast.show('Couldn’t open that conversation. Please try again.')
                  }}
                  className="min-h-12 min-w-0 flex-1 rounded-[10px] px-1 text-left"
                >
                  <span className="block truncate font-medium">{c.title || 'Conversation'}</span>
                  <span className="text-sm text-soft">
                    {when(c.updated_at)}
                    {c.id === currentId ? ' · open now' : ''}
                  </span>
                </button>
                <button type="button" className={linkBtn} onClick={() => setConfirming(c.id)} aria-label={`Delete conversation: ${c.title ?? 'Conversation'}`}>
                  Delete
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
      <button type="button" className={btn('ghost', 'md', 'mt-4')} onClick={onClose}>
        Close
      </button>
    </>
  )
}

function Bubble({ role, typing, children }: { role: 'user' | 'assistant'; typing?: boolean; children: ReactNode }) {
  return role === 'user' ? (
    <div className="max-w-[min(620px,85%)] self-end rounded-[22px] rounded-br-[6px] bg-sage px-4 py-3 text-base text-on-sage">{children}</div>
  ) : (
    <div data-testid="mona-reply" className={`max-w-[min(620px,88%)] self-start rounded-[22px] rounded-bl-[6px] bg-card px-4 py-3 text-base shadow-card ${typing ? 'text-soft' : ''}`}>
      {children}
    </div>
  )
}

/** The confirmation card for add_spending / set_budget. Data changes only on Confirm. */
function ConfirmCard({ proposal: p, threadId, demo, onStatus }: { proposal: Proposal; threadId: string | null; demo: boolean; onStatus: (id: string, s: Proposal['status']) => void }) {
  const { change } = useChange()
  const household = useHousehold().data
  const [working, setWorking] = useState(false)
  const [note, setNote] = useState('')

  async function decide(status: 'confirmed' | 'cancelled') {
    setWorking(true)
    setNote('')
    // Claim the card first, so it can only be decided once. The example has no saved thread.
    const { data: claimed, error } =
      demo || !threadId ? { data: true, error: null } : await getBrowserSupabase().rpc('set_proposal_status', { p_thread: threadId, p_proposal: p.id, p_status: status })
    setWorking(false)
    if (error) return setNote('That didn’t go through. Please try again.')
    if (!claimed) return setNote('This card was already decided.')
    onStatus(p.id, status)
    if (status === 'cancelled') return
    const fail = () => {
      onStatus(p.id, 'failed')
      // Awaited inside, because a Supabase query only runs once it's awaited.
      if (!demo && threadId) void (async () => await getBrowserSupabase().rpc('set_proposal_status', { p_thread: threadId, p_proposal: p.id, p_status: 'failed' }))()
    }
    const category = household?.categories.find((c) => c.id === p.categoryId)
    if (!category) return fail()
    if (p.kind === 'add_spending')
      change(
        [{ kind: 'insert', list: 'transactions', row: { id: crypto.randomUUID(), category_id: p.categoryId, amount: p.amount, spent_on: p.date, note: p.note || null, source: 'mona' } }],
        { message: `Logged ${fmt(p.amount)} for ${p.categoryName}`, undoable: false, onError: fail },
      )
    else change([{ kind: 'update', list: 'categories', id: p.categoryId, patch: { monthly_limit: p.to } }], { message: `${p.categoryName} set to ${fmt(p.to)}`, undoable: false, onError: fail })
  }

  const decided = p.status !== 'pending'
  return (
    <div className={`w-[min(440px,100%)] self-start rounded-[22px] border-2 bg-card p-[18px] shadow-card ${decided ? 'border-line opacity-85' : 'border-sage-bg'}`} data-testid="confirm-card">
      <p className="text-[13px] font-bold tracking-[0.03em] text-sage-dark uppercase">{p.kind === 'add_spending' ? 'Add spending' : 'Change your plan'}</p>
      <h3 className="mt-1 text-[17px] font-semibold">{p.kind === 'add_spending' ? 'Log this spending?' : 'Change this budget?'}</h3>
      <div className="mt-2.5 mb-3.5 grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-2 text-[15px] [&>span]:text-soft">
        {p.kind === 'add_spending' ? (
          <>
            <span>Amount</span>
            <b className="text-right">{fmt(p.amount)}</b>
            <span>Category</span>
            <b className="text-right">{p.categoryName}</b>
            <span>Date</span>
            <b className="text-right">{shortDate(p.date)}</b>
            {p.note && (
              <>
                <span>Note</span>
                <b className="text-right">{p.note}</b>
              </>
            )}
            <span>{p.categoryName} left</span>
            <b className="text-right">
              {fmt(p.impact.categoryLeft.before)} → {fmt(p.impact.categoryLeft.after)}
            </b>
            <span>Spending money left</span>
            <b className="text-right">
              {fmt(p.impact.monthLeft.before)} → <span className={p.impact.monthLeft.after < 0 ? 'text-rose' : ''}>{fmt(p.impact.monthLeft.after)}</span>
            </b>
          </>
        ) : (
          <>
            <span>{p.categoryName}</span>
            <b className="text-right">
              {fmt(p.from)} → {fmt(p.to)} a month
            </b>
            <span>Spending money each month</span>
            <b className="text-right">
              {fmt(p.impact.allowance.before)} → <span className={p.impact.allowance.after < 0 ? 'text-rose' : ''}>{fmt(p.impact.allowance.after)}</span>
            </b>
          </>
        )}
      </div>
      {decided ? (
        <p className="text-sm font-semibold text-soft">{p.status === 'confirmed' ? 'Confirmed' : p.status === 'cancelled' ? 'Cancelled. Nothing changed.' : 'Couldn’t save this. Nothing changed.'}</p>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <button type="button" className={btn('solid', 'sm')} disabled={working} onClick={() => void decide('confirmed')}>
            Confirm
          </button>
          <button type="button" className={btn('ghost', 'sm')} disabled={working} onClick={() => void decide('cancelled')}>
            Cancel
          </button>
        </div>
      )}
      {note && (
        <p className="mt-2 text-[13px] text-amber" role="alert">
          {note}
        </p>
      )}
    </div>
  )
}
