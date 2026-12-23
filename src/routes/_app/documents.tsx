import { useRef, useState, type FormEvent } from 'react'
import { Link, createFileRoute } from '@tanstack/react-router'
import { useQueryClient } from '@tanstack/react-query'
import { LoadFailed, LoadingText } from '~/components/PageLoading'
import { Icon } from '~/components/Icon'
import { PlusNote } from '~/components/PlusGate'
import { useSheets } from '~/components/Sheets'
import { useToast } from '~/components/Toast'
import { PageLoading, useMoney } from '~/components/useMoney'
import { Card, Disclaimer, Field, Head, Muted, Pill, PlusBadge, Sheet, Stack, btn, inputCls, smallLink } from '~/components/ui'
import { shortDate, todayIso } from '~/lib/dates'
import { whatNow } from '~/lib/failures'
import { reportFailure } from '~/lib/report-failure'
import { hasChildren, hasFormerPartner } from '~/lib/kids'
import { DOCUMENT_KINDS, DocumentMeta, addDocument, deleteDocument, documentsKey, openDocument, fileProblem, fileSize, kindLabel, useDocuments, type Doc } from '~/lib/documents'
import { useIsDemo, useUserId, type HouseholdData } from '~/lib/household'
import { usePlus } from '~/lib/plus'
import { getBrowserSupabase } from '~/lib/supabase/client'

export const Route = createFileRoute('/_app/documents')({
  head: () => ({ meta: [{ title: 'Documents · Monelle' }] }),
  component: Documents,
})

const monthLong = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })

/** What a document can be about: a shared child cost, a support payment month or an arrangement. */
function aboutOptions(d: HouseholdData): [string, string][] {
  const support = new Map(d.income.map((i) => [i.id, i.name]))
  return [
    ['', 'Nothing in particular'],
    ...d.childCosts.filter((c) => c.kind !== 'repayment').map((c): [string, string] => [`cc:${c.id}`, `Shared cost: ${c.name} (${shortDate(c.incurred_on)})`]),
    ...d.receipts.map((r): [string, string] => [`sr:${r.id}`, `${support.get(r.income_source_id) ?? 'Support'}: ${monthLong(r.month)}`]),
    ...d.arrangements.map((a): [string, string] => [`ar:${a.id}`, `Arrangement: ${a.title}`]),
  ]
}

function aboutPatch(v: string) {
  const [k, id] = v.split(':')
  return { child_cost_id: k === 'cc' ? id! : null, support_receipt_id: k === 'sr' ? id! : null, arrangement_id: k === 'ar' ? id! : null }
}
const aboutValue = (x: Pick<Doc, 'child_cost_id' | 'support_receipt_id' | 'arrangement_id'>) =>
  x.child_cost_id ? `cc:${x.child_cost_id}` : x.support_receipt_id ? `sr:${x.support_receipt_id}` : x.arrangement_id ? `ar:${x.arrangement_id}` : ''

function Documents() {
  const demo = useIsDemo()
  const { view, error } = useMoney()
  const plus = usePlus()
  const docs = useDocuments()
  const head = (
    <Head
      title="Documents"
      back={{ to: '/more' }}
      sub={
        <span className="flex flex-wrap items-center gap-2">
          Private and encrypted <PlusBadge />
        </span>
      }
    />
  )
  if (demo)
    return (
      <>
        {head}
        <Card>
          <p className="text-soft">Agreements, court orders, receipts and letters, in one private place. With your own account and Monelle Plus, you can keep your documents here and ask Monelle questions about them.</p>
        </Card>
      </>
    )
  if (!view || !plus.loaded) return <PageLoading error={error || plus.failed} />
  return (
    <>
      {head}
      <Stack>
        <DocList docs={docs.data ?? []} loading={docs.isLoading} failed={docs.isLoadingError} data={view.data} />
        {plus.active ? <Upload data={view.data} /> : <PlusNote feature="Adding documents" />}
        <p className="text-center text-[13px] text-soft">Only you can see them, unless you share them with a trusted helper. Files never go into your chats. Deleting your account deletes them too.</p>
      </Stack>
      <Disclaimer />
    </>
  )
}

function Upload({ data }: { data: HouseholdData }) {
  const userId = useUserId()
  const qc = useQueryClient()
  const toast = useToast()
  const fileRef = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [title, setTitle] = useState('')
  const partner = hasFormerPartner(data)
  const [kind, setKind] = useState<string>(partner ? 'agreement' : 'letter')
  const [date, setDate] = useState('')
  const [about, setAbout] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  function pick(f: File | null) {
    setError('')
    setFile(f)
    if (!f) return
    const problem = fileProblem(f)
    if (problem) setError(problem)
    if (!title) setTitle(f.name.replace(/\.[a-z0-9]+$/i, '').replace(/[_-]+/g, ' ').slice(0, 120))
  }

  async function save(e: FormEvent) {
    e.preventDefault()
    if (!file) return setError('Choose a file first.')
    const problem = fileProblem(file)
    if (problem) return setError(problem)
    const meta = DocumentMeta.safeParse({ title, kind, document_date: date || null, note: null, ...aboutPatch(about) })
    if (!meta.success) return setError(meta.error.issues[0]?.message ?? 'Please check the details.')
    setBusy(true)
    try {
      await addDocument(getBrowserSupabase(), userId, file, meta.data)
      await qc.invalidateQueries({ queryKey: documentsKey(userId) })
      toast.show('Document saved')
      setFile(null)
      setTitle('')
      setDate('')
      setAbout('')
      if (fileRef.current) fileRef.current.value = ''
    } catch (e) {
      reportFailure('documents', e)
      setError(`That didn’t upload. ${whatNow(e)}`)
    }
    setBusy(false)
  }

  return (
    <Card>
      <h2>Add a document</h2>
      <Muted className="mt-1.5">A PDF, or a photo of a paper document or receipt. Up to 10 MB.</Muted>
      <form onSubmit={(e) => void save(e)} noValidate className="mt-3">
        <Field label="File" htmlFor="doc-file">
          <input
            id="doc-file"
            ref={fileRef}
            type="file"
            accept="application/pdf,image/jpeg,image/png,image/webp"
            className="block w-full text-sm file:mr-3 file:min-h-10 file:rounded-full file:border file:border-line file:bg-card file:px-4 file:font-semibold"
            onChange={(e) => pick(e.target.files?.[0] ?? null)}
          />
        </Field>
        <div className="grid gap-x-4 sm:grid-cols-2">
          <Field label="Name" htmlFor="doc-title">
            <input id="doc-title" className={inputCls} value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} placeholder={!partner ? 'e.g. Letter from the bank' : hasChildren(data) ? 'e.g. Temporary custody agreement' : 'e.g. Separation agreement'} />
          </Field>
          <Field label="Type" htmlFor="doc-kind">
            <select id="doc-kind" className={inputCls} value={kind} onChange={(e) => setKind(e.target.value)}>
              {DOCUMENT_KINDS.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Date on it (optional)" htmlFor="doc-date">
            <input id="doc-date" type="date" className={inputCls} value={date} max={todayIso()} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <Field label="It’s about (optional)" htmlFor="doc-about" info="Link a receipt to a shared child cost, a bank letter to a support payment, or an agreement to an arrangement. It helps you, and anyone you share with, find it later.">
            <select id="doc-about" className={inputCls} value={about} onChange={(e) => setAbout(e.target.value)}>
              {aboutOptions(data).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <p className="text-[13px] text-amber" role="alert">
          {error}
        </p>
        <button type="submit" className={btn('solid', 'sm', 'mt-1')} disabled={busy || !file} aria-describedby={file ? undefined : 'doc-why'}>
          {busy ? 'Uploading…' : 'Save document'}
        </button>
        {!file && (
          <p id="doc-why" className="mt-1.5 text-[13px] text-soft">
            Choose a file above first.
          </p>
        )}
      </form>
    </Card>
  )
}

function DocList({ docs, loading, failed, data }: { docs: Doc[]; loading: boolean; failed: boolean; data: HouseholdData }) {
  const userId = useUserId()
  const qc = useQueryClient()
  const toast = useToast()
  const { openForm } = useSheets()
  const [deleting, setDeleting] = useState<Doc | null>(null)
  const options = aboutOptions(data)
  const aboutText = (d: Doc) => options.find(([v]) => v && v === aboutValue(d))?.[1]

  async function open(d: Doc, download = false) {
    const failed = await openDocument(getBrowserSupabase(), d.storage_path, download)
    if (failed) toast.show(`That didn’t open. ${whatNow(failed.error)}`)
  }

  function edit(d: Doc) {
    openForm({
      title: 'Edit document',
      fields: [
        { key: 'title', label: 'Name', value: d.title, maxLength: 120 },
        { key: 'kind', label: 'Type', type: 'select', value: d.kind, options: DOCUMENT_KINDS.map(([v, l]) => [v, l]) },
        { key: 'date', label: 'Date on it (optional)', type: 'date', value: d.document_date },
        { key: 'about', label: 'It’s about (optional)', type: 'select', value: aboutValue(d), options },
        { key: 'note', label: 'Note (optional)', type: 'textarea', value: d.note, maxLength: 300 },
      ],
      onSave: (v) => {
        const meta = DocumentMeta.safeParse({ title: v.title, kind: v.kind, document_date: String(v.date) || null, note: String(v.note) || null, ...aboutPatch(String(v.about)) })
        if (!meta.success) return meta.error.issues[0]?.message ?? 'Please check the details.'
        void getBrowserSupabase()
          .from('documents')
          .update(meta.data)
          .eq('id', d.id)
          .then(({ error }) => {
            if (error) reportFailure('documents', error)
            toast.show(error ? `That didn’t save. ${whatNow(error)}` : 'Saved')
            void qc.invalidateQueries({ queryKey: documentsKey(userId) })
          })
      },
    })
  }

  async function remove(d: Doc) {
    setDeleting(null)
    try {
      await deleteDocument(getBrowserSupabase(), d)
      toast.show('Document deleted')
    } catch (e) {
      reportFailure('documents', e)
      toast.show((e as { code?: string }).code === 'half_deleted' ? 'The file is deleted, but its name is still in your list. Please delete it again in a few minutes.' : `That didn’t delete. ${whatNow(e)}`)
    }
    void qc.invalidateQueries({ queryKey: documentsKey(userId) })
  }

  return (
    <section data-testid="documents" aria-label="Your documents" className="grid gap-3">
      <h2 className="sr-only">Your documents</h2>
      
      <ul className="m-0 list-none rounded-[26px] bg-card px-[18px] py-1 shadow-card [&>li+li]:border-t [&>li+li]:border-line">
        {failed ? (
          <li className="py-3.5 text-soft">
            <LoadFailed what="your documents" />
          </li>
        ) : loading ? (
          <li className="py-3.5 text-soft">
            <LoadingText />
          </li>
        ) : docs.length ? (
          docs.map((d) => (
            <li key={d.id} className="flex gap-3 py-3">
              <span className="grid size-10 flex-none place-items-center rounded-full bg-peach text-amber">
                <Icon name="documents" size={18} />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5 text-base">
                  {d.title} <Pill tone="quiet">{kindLabel(d.kind)}</Pill>
                </div>
                <div className="text-sm text-soft">
                  {d.mime_type === 'application/pdf' ? 'PDF' : 'Photo'} · added {shortDate(d.created_at.slice(0, 10))}
                  {d.document_date ? ` · dated ${shortDate(d.document_date)}` : ''} · {fileSize(d.size_bytes)}
                  {aboutText(d) ? ` · ${aboutText(d)}` : ''}
                </div>
                {d.note && <div className="mt-0.5 text-sm break-words text-soft italic">{d.note}</div>}
                <div className="mt-1 flex flex-wrap gap-x-4">
                  <button type="button" className={smallLink} onClick={() => void open(d)}>
                    View
                  </button>
                  <button type="button" className={smallLink} onClick={() => void open(d, true)}>
                    Download
                  </button>
                  <button type="button" className={smallLink} onClick={() => edit(d)} aria-label={`Edit ${d.title}`}>
                    Edit
                  </button>
                  <Link to="/ask" state={{ ask: `Please read my document “${d.title}” and tell me in plain words what it says.` }} className={smallLink}>
                    Ask Monelle about it
                  </Link>
                  <button type="button" className={`${smallLink} !text-rose`} onClick={() => setDeleting(d)} aria-label={`Delete ${d.title}`}>
                    Delete
                  </button>
                </div>
              </div>
            </li>
          ))
        ) : (
          <li className="py-3.5 text-soft">No documents yet.</li>
        )}
      </ul>
      <Sheet open={!!deleting} onClose={() => setDeleting(null)} label="Delete document">
        <h2>Delete “{deleting?.title}”?</h2>
        <p className="mt-2 text-soft">The file is deleted for good. If you might need it, download a copy first.</p>
        <div className="mt-5 flex justify-between gap-3">
          <button type="button" className={btn('plain')} onClick={() => setDeleting(null)}>
            Keep it
          </button>
          <button type="button" className={btn('solid', 'md', '!border-rose !bg-rose')} onClick={() => deleting && void remove(deleting)}>
            Delete
          </button>
        </div>
      </Sheet>
    </section>
  )
}
