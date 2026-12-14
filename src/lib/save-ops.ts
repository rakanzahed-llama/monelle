/**
 * Saves a change. A change with one part is an ordinary request. A change with several parts, or
 * one from an Ask Monelle card, goes through `save_changes` (0021_save_changes.sql), which saves every part
 * or none: never half a change that gets counted twice when she tries again.
 */
import { DECIDED, GONE, OFFLINE } from './failures'
import type { Op } from './household'
import { TABLE, check } from './household-data'
import type { Json } from './supabase/database.types'
import type { Supabase } from './supabase/client'
import { noSignal } from './time-limit'

/** The Ask Monelle card a change came from. It's marked in the same save, so "Confirmed" always means saved. */
export interface CardRef {
  threadId: string
  proposalId: string
  status: 'confirmed' | 'undone'
}

const problem = (code: string, message: string) => Object.assign(new Error(message), { code })

/** One part of a change, as `save_changes` reads it. */
function part(op: Op): Json {
  if (op.kind === 'profile') return { kind: 'profile', patch: op.patch as Json }
  const table = TABLE[op.list]
  if (op.kind === 'insert') return { kind: 'insert', table, row: op.row as Json }
  if (op.kind === 'update') return { kind: 'update', table, id: op.id, patch: op.patch as Json }
  if (op.kind === 'put') return { kind: 'put', table, rows: op.rows as Json }
  return { kind: 'remove', table, ids: op.kind === 'remove' ? op.ids : [op.id] }
}

export async function saveOps(db: Supabase, ops: readonly Op[], userId: string, card?: CardRef): Promise<void> {
  // Known to be offline: nothing is sent, so it certainly didn't save.
  if (noSignal()) throw problem(OFFLINE, 'No connection')
  if (!card && ops.length === 1) return saveOne(db, ops[0]!, userId)
  if (!card && !ops.length) return
  const res = await db.rpc('save_changes', {
    p_ops: ops.map(part),
    ...(card ? { p_thread: card.threadId, p_proposal: card.proposalId, p_status: card.status } : {}),
  })
  check(res)
  if (res.data === false) throw problem(DECIDED, 'Already decided')
}

async function saveOne(db: Supabase, op: Op, userId: string): Promise<void> {
  if (op.kind === 'profile') {
    changed(await db.from('profiles').update(op.patch).eq('user_id', userId).select('user_id'))
    return
  }
  const table = TABLE[op.list]
  if (op.kind === 'insert') check(await db.from(table).insert(op.row as never))
  else if (op.kind === 'update') changed(await db.from(table).update(op.patch as never).eq('id', op.id).eq('user_id', userId).select('id'))
  else if (op.kind === 'put') {
    if (op.rows.length) check(await db.from(table).upsert(op.rows as never))
  } else if (op.kind === 'remove') {
    if (op.ids.length) check(await db.from(table).delete().eq('user_id', userId).in('id', op.ids))
  } else {
    const res = await db.from(table).delete().eq('user_id', userId).eq('id', op.id)
    // A category with spending from earlier months can't be deleted; hide it instead.
    // (Newer versions of Postgres say 23001 where older ones say 23503.)
    if ((res.error?.code === '23503' || res.error?.code === '23001') && op.list === 'categories') {
      check(await db.from('budget_categories').update({ archived: true }).eq('user_id', userId).eq('id', op.id))
      return
    }
    check(res)
  }
}

/** Nothing changed means it was deleted on another device: say so, instead of "Saved". */
function changed(res: { data: unknown[] | null; error: { message: string; code?: string } | null }): void {
  check(res)
  if (!res.data?.length) throw problem(GONE, 'Nothing to update')
}
