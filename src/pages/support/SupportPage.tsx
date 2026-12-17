import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { LoadError } from '@/components/feedback/LoadError'
import { TicketList } from '@/components/support/TicketList'
import { buttonClasses } from '@/components/ui/button-styles'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { EmptyState } from '@/components/ui/EmptyState'
import { Skeleton } from '@/components/ui/Skeleton'
import { listTickets } from '@/data/support'
import { newTicketHref, STATUS_LABEL, SUPPORT_PATH, type TicketPage, type TicketStatus } from '@/lib/support'
import { PageHeader } from '@/pages/PageHeader'
import { useWorkspace } from '@/workspace/workspace-context'

const FILTERS: { value: TicketStatus | null; label: string }[] = [
  { value: null, label: 'Todos' },
  { value: 'abierto', label: STATUS_LABEL.abierto },
  { value: 'en_proceso', label: STATUS_LABEL.en_proceso },
  { value: 'resuelto', label: STATUS_LABEL.resuelto },
]

/** «Ayuda y soporte» (M15-B2-A): tus tickets (la gerencia ve todos los de la clínica). */
export function SupportPage() {
  const { active } = useWorkspace()
  const tenantId = active?.tenant_id
  const manager = active?.role === 'owner' || active?.role === 'admin'
  const [status, setStatus] = useState<TicketStatus | null>(null)
  const [page, setPage] = useState(0)
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState<{ key: string; data: TicketPage | null; failed: boolean }>({ key: '', data: null, failed: false })
  const key = `${tenantId}|${status}|${page}|${attempt}`

  useEffect(() => {
    if (!tenantId) return
    let current = true
    listTickets({ tenantId, status, page }).then(
      (r) => current && setState((prev) => ({ key, failed: false, data: page > 0 && prev.data ? { ...r, items: [...prev.data.items, ...r.items] } : r })),
      () => current && setState({ key, data: null, failed: true }),
    )
    return () => {
      current = false
    }
  }, [key, tenantId, status, page])

  const data = state.data
  return (
    <>
      <PageHeader
        title="Ayuda y soporte"
        description={manager ? 'Escríbenos tus dudas, fallas o cambios de plan. Aquí ves los tickets de toda tu clínica.' : 'Escríbenos tus dudas o fallas. Aquí ves los tickets que abriste.'}
        actions={
          <Link to={newTicketHref()} className={buttonClasses('primary')}>
            Nuevo ticket
          </Link>
        }
      />
      <div role="group" aria-label="Filtrar por estatus" className="mb-4 flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <Button
            key={f.label}
            size="sm"
            variant={status === f.value ? 'soft' : 'secondary'}
            aria-pressed={status === f.value}
            onClick={() => {
              setStatus(f.value)
              setPage(0)
            }}
          >
            {f.label}
          </Button>
        ))}
      </div>
      {state.failed && !data ? (
        <LoadError title="No pudimos cargar tus tickets" onRetry={() => setAttempt((n) => n + 1)} />
      ) : !data ? (
        <Skeleton className="h-40" />
      ) : data.items.length === 0 ? (
        <EmptyState
          icon="ayuda"
          title={status ? 'Sin tickets con ese estatus' : 'Aún no tienes tickets'}
          description="Si algo no funciona o tienes una duda, abre un ticket y te contestamos aquí mismo."
          action={
            <Link to={newTicketHref()} className={buttonClasses('primary')}>
              Nuevo ticket
            </Link>
          }
        />
      ) : (
        <Card className="flex flex-col gap-2 p-2 sm:p-3">
          <p className="m-0 px-3 text-caption text-ink-muted">{data.total === 1 ? '1 ticket' : `${data.total} tickets`}</p>
          <TicketList items={data.items} hrefFor={(t) => `${SUPPORT_PATH}/${t.id}`} waitingFrom="platform" />
          {data.items.length < data.total && (
            <Button variant="ghost" className="self-center" onClick={() => setPage((p) => p + 1)}>
              Ver más
            </Button>
          )}
        </Card>
      )}
    </>
  )
}
