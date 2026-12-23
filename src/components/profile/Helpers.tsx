import { useState, type FormEvent, type ReactNode } from 'react'
import { hasFormerPartner } from '~/lib/kids'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { z } from 'zod'
import { LoadFailed, LoadingText } from '~/components/PageLoading'
import { useToast } from '~/components/Toast'
import { Card, Field, Muted, Pill, Sheet, btn, inputCls, smallLink } from '~/components/ui'
import { SECTION_KEYS, sectionsFor, inviteLink, sectionLabel } from '~/lib/helpers'
import { useHousehold, useIsDemo, useUserId } from '~/lib/household'
import { whatNow } from '~/lib/failures'
import { reportFailure } from '~/lib/report-failure'
import { getBrowserSupabase } from '~/lib/supabase/client'

const Invite = z.object({
  label: z.string().trim().min(1, 'Add a name, so you know who this is.').max(60),
  sections: z.array(z.string().refine((s) => SECTION_KEYS.has(s))).min(1, 'Choose at least one thing to share.'),
})
const Created = z.union([z.object({ ok: z.literal(true), id: z.string(), token: z.string() }), z.object({ ok: z.literal(false), reason: z.string() })])

const when = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })

/**
 * Trusted helpers: she chooses who can see what, read-only. Always shown (even after
 * she can see and remove anyone with access. Free for everyone.
 */
export function Helpers() {
  const demo = useIsDemo()
  const userId = useUserId()
  const qc = useQueryClient()
  const toast = useToast()
  const [inviting, setInviting] = useState(false)
  const [link, setLink] = useState<string | null>(null)
  const [editing, setEditing] = useState<{ id: string; label: string; sections: string[] } | null>(null)
  const [removing, setRemoving] = useState<{ id: string; label: string } | null>(null)
  const key = ['helpers', userId]

  const list = useQuery({
    queryKey: key,
    enabled: !demo,
    queryFn: async () => {
      const { data, error } = await getBrowserSupabase().from('helpers').select('id, label, sections, helper_user_id, accepted_at, invite_expires_at, last_viewed_at, created_at').eq('user_id', userId).order('created_at')
      if (error) throw error
      return data
    },
  })
  const helpers = list.data ?? []

  async function remove(id: string) {
    setRemoving(null)
    const { error } = await getBrowserSupabase().from('helpers').delete().eq('id', id).eq('user_id', userId)
    if (error) reportFailure('helpers', error)
    toast.show(error ? `They weren’t removed, so they can still see what you share. ${whatNow(error)}` : 'Removed. They can no longer see anything.')
    void qc.invalidateQueries({ queryKey: key })
  }

  async function saveSections(id: string, sections: string[]) {
    const { error } = await getBrowserSupabase().from('helpers').update({ sections }).eq('id', id).eq('user_id', userId)
    if (error) reportFailure('helpers', error)
    toast.show(error ? `That didn’t save, so they can still see what they could before. ${whatNow(error)}` : 'Saved')
    setEditing(null)
    void qc.invalidateQueries({ queryKey: key })
  }

  if (demo)
    return (
      <Card id="helpers" className="scroll-mt-20">
        <h2>Trusted helpers</h2>
        <Muted className="mt-1.5">With your own account, you can let a counselor, lawyer or friend see the parts of Monelle you choose. They can only look, never change anything.</Muted>
      </Card>
    )

  return (
    <Card data-testid="helpers" id="helpers" className="scroll-mt-20">
      <h2>Trusted helpers</h2>
      <Muted className="mt-1.5">
        Let someone you trust, like a counselor, lawyer or friend, see the parts of Monelle you choose. They can only look, never change anything, and they need two-step sign-in. You can remove them at any time.
      </Muted>
      {/* Never look empty when we don't know: she needs to know who can see her information. */}
      {list.isPending && (
        <p className="mt-3 text-soft">
          <LoadingText />
        </p>
      )}
      {list.isLoadingError && (
        <div className="mt-3 text-soft">
          <LoadFailed what="who can see your information" unsure />
        </div>
      )}
      <ul className="m-0 mt-2 list-none p-0">
        {helpers.map((h) => (
          <li key={h.id} className="border-t border-line py-3 first:border-t-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold">{h.label}</span>
              {h.helper_user_id ? <Pill tone="ok">Can see</Pill> : <Pill tone="warn">Invite not used yet</Pill>}
            </div>
            <div className="mt-0.5 text-sm text-soft">
              {h.sections.map(sectionLabel).join(', ')}
              {h.helper_user_id ? ` · since ${when(h.accepted_at!)}${h.last_viewed_at ? ` · last looked ${when(h.last_viewed_at)}` : ' · hasn’t looked yet'}` : h.invite_expires_at ? ` · link works until ${when(h.invite_expires_at)}` : ''}
            </div>
            <div className="mt-1 flex gap-3">
              <button type="button" className={smallLink} onClick={() => setEditing({ id: h.id, label: h.label, sections: [...h.sections] })}>
                Change what they see
              </button>
              <button type="button" className={`${smallLink} !text-rose`} onClick={() => setRemoving({ id: h.id, label: h.label })}>
                Remove
              </button>
            </div>
          </li>
        ))}
      </ul>
      <button type="button" className={btn(helpers.length ? 'ghost' : 'solid', 'sm', 'mt-3')} onClick={() => setInviting(true)} disabled={!list.data || helpers.length >= 5} aria-describedby={helpers.length >= 5 ? 'helpers-why' : undefined}>
        Invite a helper
      </button>
      {helpers.length >= 5 && (
        <p id="helpers-why" className="mt-1.5 text-[13px] text-soft">
          You can have up to 5 helpers. To invite someone new, tap Remove next to one of them first.
        </p>
      )}

      <Sheet open={inviting} onClose={() => (setInviting(false), setLink(null))} label="Invite a helper">
        {link ? (
          <InviteLink link={link} onDone={() => (setInviting(false), setLink(null))} />
        ) : (
          <InviteForm
            onCancel={() => setInviting(false)}
            onCreated={(l) => {
              setLink(l)
              void qc.invalidateQueries({ queryKey: key })
            }}
          />
        )}
      </Sheet>

      <Sheet open={!!editing} onClose={() => setEditing(null)} label="Change what they see">
        {editing && <SectionsForm title={`What ${editing.label} can see`} initial={editing.sections} submitLabel="Save" onCancel={() => setEditing(null)} onSubmit={(s) => void saveSections(editing.id, s)} />}
      </Sheet>

      <Sheet open={!!removing} onClose={() => setRemoving(null)} label="Remove helper">
        <h2>Remove {removing?.label}?</h2>
        <p className="mt-2 text-soft">They’ll immediately stop seeing anything in your Monelle. They won’t be told.</p>
        <div className="mt-5 flex justify-between gap-3">
          <button type="button" className={btn('plain')} onClick={() => setRemoving(null)}>
            Keep
          </button>
          <button type="button" className={btn('solid', 'md', '!border-rose !bg-rose')} onClick={() => removing && void remove(removing.id)}>
            Remove
          </button>
        </div>
      </Sheet>
    </Card>
  )
}

function SectionsForm({ title, initial, submitLabel, onSubmit, onCancel, children }: { title: string; initial: string[]; submitLabel: string; onSubmit: (sections: string[]) => void; onCancel: () => void; children?: ReactNode }) {
  const [picked, setPicked] = useState<string[]>(initial)
  const [error, setError] = useState('')
  const household = useHousehold()
  // Kept from the start, so unticking a section doesn't make it vanish.
  const sections = household.data ? sectionsFor(household.data, initial) : []
  return (
    <form
      noValidate
      onSubmit={(e: FormEvent) => {
        e.preventDefault()
        if (!picked.length) return setError('Choose at least one thing to share.')
        onSubmit(picked)
      }}
    >
      <h2>{title}</h2>
      {children}
      <fieldset className="mt-3">
        <legend className="mb-1 text-sm font-semibold">They can see</legend>
        {sections.map(([k, label, sub]) => (
          <label key={k} className="flex cursor-pointer items-start gap-3 border-t border-line py-2.5 first-of-type:border-t-0">
            <input type="checkbox" className="mt-0.5 size-[20px] flex-none accent-sage" checked={picked.includes(k)} onChange={(e) => setPicked((p) => (e.target.checked ? [...p, k] : p.filter((x) => x !== k)))} />
            <span>
              <span className="block text-sm font-semibold">{label}</span>
              <span className="block text-[13px] text-soft">{sub}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <p className="text-[13px] text-amber" role="alert">
        {error}
      </p>
      <div className="mt-4 flex justify-between gap-3">
        <button type="button" className={btn('plain')} onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className={btn()}>
          {submitLabel}
        </button>
      </div>
    </form>
  )
}

function InviteForm({ onCreated, onCancel }: { onCreated: (link: string) => void; onCancel: () => void }) {
  const household = useHousehold()
  const [label, setLabel] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function create(sections: string[]) {
    const parsed = Invite.safeParse({ label, sections })
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? 'Please check the form.')
    setBusy(true)
    setError('')
    const { data, error: err } = await getBrowserSupabase().rpc('create_helper_invite', { p_label: parsed.data.label, p_sections: parsed.data.sections })
    setBusy(false)
    const r = Created.safeParse(data)
    if (err || !r.success) {
      const why = err ?? r.error
      reportFailure('helpers', why)
      return setError(`The link wasn’t made. ${whatNow(why, 'Create invite link')}`)
    }
    if (!r.data.ok) return setError(r.data.reason === 'too_many' ? 'You can have up to 5 helpers. Remove one first.' : 'That didn’t work. Please try again.')
    onCreated(inviteLink(window.location.origin, r.data.token))
  }

  return (
    <SectionsForm title="Invite a helper" initial={household.data && !hasFormerPartner(household.data) ? [] : ['support', 'arrangements']} submitLabel={busy ? 'One moment…' : 'Create invite link'} onCancel={onCancel} onSubmit={(s) => void create(s)}>
      <p className="mt-1.5 text-sm text-soft">You’ll get a private link to send them yourself. It works once, for 7 days.</p>
      <div className="mt-3">
        <Field label="Who is it?" htmlFor="helper-label" hint="Only you see this name.">
          <input id="helper-label" className={inputCls} value={label} maxLength={60} onChange={(e) => setLabel(e.target.value)} placeholder="e.g. Sam, legal aid" />
        </Field>
      </div>
      {error && (
        <p className="text-[13px] text-amber" role="alert">
          {error}
        </p>
      )}
    </SectionsForm>
  )
}

function InviteLink({ link, onDone }: { link: string; onDone: () => void }) {
  const [copied, setCopied] = useState(false)
  return (
    <>
      <h2>Send this link</h2>
      <p className="mt-2 text-sm text-soft">Send it only to the person you mean, for example by text message. They’ll create a Monelle account (or sign in) and turn on two-step sign-in. You’ll see here when they’ve joined.</p>
      <code className="my-3 block rounded-[10px] bg-bg px-3 py-2.5 text-sm break-all select-all" data-testid="invite-link">
        {link}
      </code>
      <p className="text-[13px] text-amber">This is the only time you’ll see this link.</p>
      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          className={btn('solid', 'sm')}
          onClick={() =>
            void navigator.clipboard
              .writeText(link)
              .then(() => setCopied(true))
              .catch(() => undefined)
          }
        >
          {copied ? 'Copied' : 'Copy link'}
        </button>
        {typeof navigator !== 'undefined' && typeof navigator.share === 'function' && (
          <button type="button" className={btn('ghost', 'sm')} onClick={() => void navigator.share({ text: 'Here’s the link to see what I’ve shared with you in Monelle:', url: link }).catch(() => undefined)}>
            Share…
          </button>
        )}
        <button type="button" className={btn('plain', 'sm')} onClick={onDone}>
          Done
        </button>
      </div>
    </>
  )
}
