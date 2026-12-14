import { useState } from 'react'
import { useToast } from '~/components/Toast'
import { shareOrSave } from '~/lib/export'
import type { IsoDate } from '~/lib/finance'
import { useIsDemo, useUserId, type HouseholdData } from '~/lib/household'
import { listDocuments } from '~/lib/documents'
import { whatNow } from '~/lib/failures'
import { reportFailure } from '~/lib/report-failure'
import { getBrowserSupabase } from '~/lib/supabase/client'
import { lawyerSummary, reportFileName, supportHistoryReport, type Report } from '~/lib/reports'

/**
 * Builds a PDF on her device and opens the share sheet on a phone (or saves it elsewhere).
 * The PDF library loads only when she asks for a file.
 */
export function usePdfExport() {
  const toast = useToast()
  const demo = useIsDemo()
  const userId = useUserId()
  const [busy, setBusy] = useState<'summary' | 'support' | 'other' | null>(null)
  async function run(kind: 'summary' | 'support', data: HouseholdData, today: IsoDate) {
    setBusy(kind)
    try {
      const { renderPdf } = await import('~/lib/pdf')
      // Her documents' names go in the summary. If they can't be loaded it's still made, and both it and we say so.
      let noDocs: { error: unknown } | null = null
      const docs =
        kind === 'summary' && !demo
          ? await listDocuments(getBrowserSupabase(), userId).catch((error: unknown) => {
              reportFailure('documents', error)
              noDocs = { error }
              return null
            })
          : []
      const report = kind === 'summary' ? lawyerSummary(data, today, docs) : supportHistoryReport(data, today)
      const bytes = await renderPdf(report)
      const result = await shareOrSave(reportFileName(kind, today), bytes as Uint8Array<ArrayBuffer>, 'application/pdf')
      if (noDocs) toast.show(`Your summary is ready, but the list of your documents isn’t in it. ${whatNow((noDocs as { error: unknown }).error, 'Summary for my lawyer')}`)
      else if (result === 'saved') toast.show(kind === 'summary' ? 'Summary saved as a PDF' : 'Support history saved as a PDF')
    } catch (e) {
      reportFailure('files', e)
      toast.show(`Couldn’t make the PDF. ${whatNow(e)}`)
    }
    setBusy(null)
  }
  /** Any other report, such as the questions for an adviser. */
  async function runReport(report: Report, fileName: string, savedMessage: string) {
    setBusy('other')
    try {
      const { renderPdf } = await import('~/lib/pdf')
      const bytes = await renderPdf(report)
      const result = await shareOrSave(fileName, bytes as Uint8Array<ArrayBuffer>, 'application/pdf')
      if (result === 'saved') toast.show(savedMessage)
    } catch (e) {
      reportFailure('files', e)
      toast.show(`Couldn’t make the PDF. ${whatNow(e)}`)
    }
    setBusy(null)
  }
  return { busy, run, runReport }
}
