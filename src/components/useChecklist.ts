/** Ticked tasks for the Action checklist and the credit report checklist (both in checklist_progress). */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { whatNow } from '~/lib/failures'
import { useToast } from '~/components/Toast'
import { CHECKLIST_KEYS } from '~/lib/content'
import { CREDIT_KEYS } from '~/lib/credit'
import { getDemoChecklist } from '~/lib/demo'
import { useIsDemo, useUserId } from '~/lib/household'
import { getBrowserSupabase } from '~/lib/supabase/client'

export function useChecklist() {
  const userId = useUserId()
  const demo = useIsDemo()
  const qc = useQueryClient()
  const toast = useToast()
  const key = ['checklist', userId]

  const query = useQuery({
    queryKey: key,
    queryFn: async (): Promise<string[]> => {
      if (demo) return [...getDemoChecklist()]
      const { data, error } = await getBrowserSupabase().from('checklist_progress').select('task_key')
      if (error) throw error
      return data.map((r) => r.task_key)
    },
  })

  const toggle = useMutation({
    // One tick at a time, in order, so a quick double tap can't get out of step.
    scope: { id: `checklist-${userId}` },
    mutationFn: async ({ task, done }: { task: string; done: boolean; before: string[] | undefined }) => {
      if (!CHECKLIST_KEYS.has(task) && !CREDIT_KEYS.has(task)) throw new Error('Unknown task')
      if (demo) {
        if (done) getDemoChecklist().add(task)
        else getDemoChecklist().delete(task)
        return
      }
      const db = getBrowserSupabase()
      const res = done ? await db.from('checklist_progress').upsert({ task_key: task }, { onConflict: 'user_id,task_key', ignoreDuplicates: true }) : await db.from('checklist_progress').delete().eq('task_key', task)
      if (res.error) throw res.error
    },
    onError: (e, vars) => {
      if (vars.before) qc.setQueryData(key, vars.before)
      toast.show(`That didn’t save. ${whatNow(e)}`)
    },
    onSettled: () => qc.invalidateQueries({ queryKey: key }),
  })

  // The tick shows straight away (no flicker), then saves.
  function set(task: string, done: boolean) {
    void qc.cancelQueries({ queryKey: key })
    const before = qc.getQueryData<string[]>(key)
    qc.setQueryData<string[]>(key, (xs = []) => (done ? [...new Set([...xs, task])] : xs.filter((x) => x !== task)))
    toggle.mutate({ task, done, before })
  }

  return { done: new Set(query.data ?? []), loaded: query.data !== undefined, error: query.isLoadingError, toggle: set }
}
