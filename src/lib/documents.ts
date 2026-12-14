/**
 * Her document folder (Monelle Plus): files live in the private "documents" storage
 * bucket under her user id; details live in the documents table. Row-Level Security
 * and storage policies keep both hers (and readable by a helper only if she shares
 * the Documents section).
 */
import { useQuery } from '@tanstack/react-query'
import { z } from 'zod'
import { useIsDemo, useUserId } from './household'
import { isConnection } from './failures'
import { reportFailure } from './report-failure'
import type { Row } from './household-data'
import { getBrowserSupabase, type Supabase } from './supabase/client'

export type Doc = Row<'documents'>

export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024
export const DOCUMENT_TYPES: Record<string, 'pdf' | 'jpg' | 'png' | 'webp'> = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
}
export const DOCUMENT_KINDS = [
  ['agreement', 'Agreement'],
  ['court_order', 'Court order'],
  ['receipt', 'Receipt'],
  ['statement', 'Statement'],
  ['letter', 'Letter'],
  ['other', 'Other'],
] as const
export type DocumentKind = (typeof DOCUMENT_KINDS)[number][0]
export const kindLabel = (k: string) => DOCUMENT_KINDS.find(([v]) => v === k)?.[1] ?? 'Other'

export const DocumentMeta = z.object({
  title: z.string().trim().min(1, 'Add a short name.').max(120),
  kind: z.enum(['agreement', 'court_order', 'receipt', 'statement', 'letter', 'other']),
  document_date: z.iso.date().nullable(),
  note: z.string().trim().max(300).nullable(),
  child_cost_id: z.uuid().nullable(),
  support_receipt_id: z.uuid().nullable(),
  arrangement_id: z.uuid().nullable(),
})
export type DocumentMeta = z.infer<typeof DocumentMeta>

/** Why a file can't be added, or null if it's fine. */
export function fileProblem(file: { type: string; size: number }): string | null {
  if (!DOCUMENT_TYPES[file.type]) return 'Please choose a PDF or a photo (JPEG, PNG or WebP).'
  if (file.size > MAX_DOCUMENT_BYTES) return 'That file is over 10 MB. Try a smaller scan or photo.'
  if (file.size <= 0) return 'That file looks empty.'
  return null
}

export const documentsKey = (userId: string) => ['documents', userId] as const

export function useDocuments() {
  const userId = useUserId()
  const demo = useIsDemo()
  return useQuery({
    queryKey: documentsKey(userId),
    enabled: !demo,
    queryFn: () => listDocuments(getBrowserSupabase(), userId),
  })
}

export async function listDocuments(db: Supabase, userId: string): Promise<Doc[]> {
  // Only hers: a helper can also read documents others shared with them.
  const { data, error } = await db.from('documents').select('*').eq('user_id', userId).order('created_at', { ascending: false })
  if (error) throw error
  return data
}

/** Uploads the file, then saves its details. If saving fails, the file is removed again. */
export async function addDocument(db: Supabase, userId: string, file: File, meta: DocumentMeta): Promise<Doc> {
  const problem = fileProblem(file)
  if (problem) throw new Error(problem)
  const id = crypto.randomUUID()
  const path = `${userId}/${id}.${DOCUMENT_TYPES[file.type]}`
  const up = await db.storage.from('documents').upload(path, file, { contentType: file.type, upsert: false, cacheControl: 'private, max-age=0' })
  if (up.error) {
    // No answer doesn't mean it isn't there.
    await removeFile(db, path)
    throw up.error
  }
  const { data, error } = await db
    .from('documents')
    .insert({ id, ...meta, storage_path: path, mime_type: file.type, size_bytes: file.size })
    .select('*')
    .single()
  if (error) {
    await removeFile(db, path)
    throw error
  }
  return data
}

/** Takes back a file whose details weren't saved. If that fails too, it goes in the error log, so it's never left behind unnoticed. */
async function removeFile(db: Supabase, path: string): Promise<void> {
  const remove = async () => (await db.storage.from('documents').remove([path])).error
  const error = (await remove()) && (await remove())
  if (error) reportFailure('documents', isConnection(error) ? error : { code: 'file_left_behind' })
}

/** A short-lived private link (one minute) to open the file. */
export async function documentUrl(db: Supabase, path: string, download = false): Promise<string> {
  const { data, error } = await db.storage.from('documents').createSignedUrl(path, 60, download ? { download: true } : undefined)
  if (error) throw error
  return data.signedUrl
}

/**
 * Deletes the file first, then its line in the list: if only one works, what she wanted gone is gone.
 * Throws `half_deleted` if the line is still there; deleting it again finishes the job.
 */
export async function deleteDocument(db: Supabase, doc: Pick<Doc, 'id' | 'storage_path'>): Promise<void> {
  const rm = await db.storage.from('documents').remove([doc.storage_path])
  if (rm.error) throw rm.error
  const forget = async () => (await db.from('documents').delete().eq('id', doc.id)).error
  if ((await forget()) && (await forget())) throw Object.assign(new Error('The file is gone but its details are not'), { code: 'half_deleted' })
}

export function fileSize(bytes: number): string {
  return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`
}

/**
 * Opens (or downloads) a file through a one-minute private link. The new tab is opened
 * straight away, during her tap, so phones don't block it. Returns what went wrong, or null.
 */
export async function openDocument(db: Supabase, path: string, download = false): Promise<{ error: unknown } | null> {
  const tab = download ? null : window.open('about:blank', '_blank')
  if (tab) tab.opener = null
  try {
    const url = await documentUrl(db, path, download)
    if (tab) tab.location.href = url
    else window.location.href = url
    return null
  } catch (error) {
    tab?.close()
    reportFailure('documents', error)
    return { error }
  }
}
