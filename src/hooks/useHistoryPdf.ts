import { useCallback, useState } from 'react'
import { fetchHistoryPrint } from '@/data/historyPrint'
import { useClinicPdf } from '@/hooks/useClinicPdf'
import { exportFileName } from '@/lib/arco'
import { rpcErrorMessage } from '@/lib/errors'
import { downloadBlob } from '@/lib/quoteShare'

export const NOTES_NOT_INCLUDED = 'Descargamos el PDF sin las notas de evolución: no tienes permiso para verlas.'

/**
 * Descarga el PDF de la historia clínica (lo vigente) con la identidad de la clínica.
 * Sacarlo queda en la bitácora del paciente. El motor de PDF se carga solo al usarlo.
 */
export function useHistoryPdf(patientId: string) {
  const clinicPdf = useClinicPdf()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const download = useCallback(async () => {
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      const [data, clinic, { renderHistoryPdf }] = await Promise.all([fetchHistoryPrint(patientId), clinicPdf(), import('@/pages/patients/historyPdf')])
      const blob = await renderHistoryPdf({ clinic, data })
      downloadBlob(blob, exportFileName(data.patient.full_name, 'pdf', undefined, 'historia-clinica'))
      // HC-D2b: sin permiso para ver las notas, el PDF sale sin ellas y se avisa aquí (no en el PDF).
      if (data.notes_included === false) setNotice(NOTES_NOT_INCLUDED)
    } catch (e) {
      setError(rpcErrorMessage(e as { code?: string }))
    } finally {
      setBusy(false)
    }
  }, [patientId, clinicPdf])

  return { download, busy, error, notice }
}
