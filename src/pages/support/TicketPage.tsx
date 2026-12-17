import { useEffect, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router'
import { LoadError } from '@/components/feedback/LoadError'
import { TicketConversation } from '@/components/support/TicketConversation'
import { Alert } from '@/components/ui/Alert'
import { Skeleton } from '@/components/ui/Skeleton'
import { getTicket } from '@/data/support'
import { SUPPORT_TICKETS_PATH, type TicketDetail } from '@/lib/support'
import { useRecentNotifications } from '@/hooks/useNotifications'
import { PageHeader } from '@/pages/PageHeader'

/** Un ticket de la clínica con su conversación. Abrirlo marca sus avisos como leídos. */
export function TicketPage() {
  const { id = '' } = useParams()
  const location = useLocation()
  const flash = location.state as { created?: boolean; filesFailed?: boolean } | null
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState<{ key: string; data: TicketDetail | null; failed: boolean }>({ key: '', data: null, failed: false })
  const key = `${id}|${attempt}`
  const { data: notices, open } = useRecentNotifications(key, 50)

  useEffect(() => {
    let current = true
    getTicket(id).then(
      (data) => current && setState({ key, data, failed: false }),
      () => current && setState({ key, data: null, failed: true }),
    )
    return () => {
      current = false
    }
  }, [id, key])

  // Abrir el ticket marca sus avisos (respuesta o estatus) como leídos.
  useEffect(() => {
    for (const n of notices?.items ?? []) if (n.ticket_id === id && !n.opened_at) open(n)
  }, [notices, id, open])

  const t = state.data
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <Link to={SUPPORT_TICKETS_PATH} className="self-start text-caption font-semibold text-violet">
        ← Ayuda y soporte
      </Link>
      {state.failed && !t ? (
        <LoadError title="No pudimos abrir el ticket" onRetry={() => setAttempt((n) => n + 1)} />
      ) : !t ? (
        <Skeleton className="h-60" />
      ) : (
        <>
          <PageHeader eyebrow="Ayuda y soporte" title={t.subject} />
          {flash?.created && <Alert tone="success">Recibimos tu ticket. Te avisamos en la campana cuando te contestemos.</Alert>}
          {flash?.filesFailed && <Alert tone="warning">No pudimos subir las capturas. Mándalas en un mensaje nuevo.</Alert>}
          <TicketConversation ticket={t} onChanged={() => setAttempt((n) => n + 1)} />
        </>
      )}
    </div>
  )
}
