import { useEffect, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router'
import { LoadError } from '@/components/feedback/LoadError'
import { TicketConversation } from '@/components/support/TicketConversation'
import { TicketList } from '@/components/support/TicketList'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { EmptyState } from '@/components/ui/EmptyState'
import { Input } from '@/components/ui/Input'
import { Skeleton } from '@/components/ui/Skeleton'
import { getTicket, platformTickets, setTicketStatus } from '@/data/support'
import { useRecentPlatformNotices } from '@/hooks/usePlatformNotices'
import { PLATFORM_TICKETS_PATH, STATUS_LABEL, type TicketDetail, type TicketPage, type TicketStatus } from '@/lib/support'
import { PageHeader } from '../PageHeader'

const FILTERS: { value: TicketStatus | null; label: string }[] = [
  { value: null, label: 'Todos' },
  { value: 'abierto', label: STATUS_LABEL.abierto },
  { value: 'en_proceso', label: STATUS_LABEL.en_proceso },
  { value: 'resuelto', label: STATUS_LABEL.resuelto },
]

/** «Tickets de soporte» en dentro - Admin (M15-B2-A): todos los de todas las clínicas. */
export function PlatformTicketsContent() {
  const [status, setStatus] = useState<TicketStatus | null>(null)
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(0)
  const [attempt, setAttempt] = useState(0)
  const key = `${status}|${query}|${page}|${attempt}`
  const [state, setState] = useState<{ key: string; data: TicketPage | null; failed: boolean }>({ key: '', data: null, failed: false })

  useEffect(() => {
    let current = true
    platformTickets({ status, search: query, page }).then(
      (r) => current && setState((prev) => ({ key, failed: false, data: page > 0 && prev.data ? { ...r, items: [...prev.data.items, ...r.items] } : r })),
      () => current && setState({ key, data: null, failed: true }),
    )
    return () => {
      current = false
    }
  }, [key, status, query, page])

  const onSearch = (e: FormEvent) => {
    e.preventDefault()
    setQuery(search.trim())
    setPage(0)
  }
  const data = state.data
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="dentro - Admin"
        title="Tickets de soporte"
        description={data?.open !== undefined ? `${data.open === 1 ? '1 ticket sin resolver' : `${data.open} tickets sin resolver`}. Primero van los que no están resueltos.` : 'Dudas, fallas y cambios de plan de las clínicas.'}
      />
      <form role="search" onSubmit={onSearch} className="flex flex-wrap items-end gap-3">
        <div className="min-w-60 grow">
          <Input label="Buscar ticket" placeholder="Asunto, clínica o número" value={search} maxLength={120} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <Button type="submit" variant="secondary">
          Buscar
        </Button>
      </form>
      <div role="group" aria-label="Filtrar por estatus" className="flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <Button key={f.label} size="sm" variant={status === f.value ? 'soft' : 'secondary'} aria-pressed={status === f.value} onClick={() => { setStatus(f.value); setPage(0) }}>
            {f.label}
          </Button>
        ))}
      </div>
      {state.failed && !data ? (
        <LoadError title="No pudimos cargar los tickets" onRetry={() => setAttempt((n) => n + 1)} />
      ) : !data ? (
        <Skeleton className="h-40" />
      ) : data.items.length === 0 ? (
        <EmptyState icon="ayuda" title="Sin tickets" description="Aquí verás las dudas, fallas y cambios de plan que escriban las clínicas." />
      ) : (
        <Card className="flex flex-col gap-2 p-2 sm:p-3">
          <p className="m-0 px-3 text-caption text-ink-muted">{data.total === 1 ? '1 ticket' : `${data.total} tickets`}</p>
          <TicketList items={data.items} hrefFor={(t) => `${PLATFORM_TICKETS_PATH}/${t.id}`} showTenant waitingFrom="clinic" />
          {data.items.length < data.total && (
            <Button variant="ghost" className="self-center" onClick={() => setPage((p) => p + 1)}>
              Ver más
            </Button>
          )}
        </Card>
      )}
    </div>
  )
}

/** Un ticket en dentro - Admin: contestar y cambiar el estatus. */
export function PlatformTicketContent() {
  const { id = '' } = useParams()
  const [attempt, setAttempt] = useState(0)
  const key = `${id}|${attempt}`
  const [state, setState] = useState<{ key: string; data: TicketDetail | null; failed: boolean }>({ key: '', data: null, failed: false })
  const [busy, setBusy] = useState(false)
  const { data: notices, open } = useRecentPlatformNotices(key, 50)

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

  // Abrir el ticket marca sus avisos (nuevo o respuesta) como leídos.
  useEffect(() => {
    for (const n of notices?.items ?? []) if (n.ticket_id === id && !n.opened_at) open(n)
  }, [notices, id, open])

  const t = state.data
  const changeStatus = async (s: TicketStatus) => {
    setBusy(true)
    try {
      await setTicketStatus(id, s)
    } finally {
      setBusy(false)
      setAttempt((n) => n + 1)
    }
  }
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <Link to={PLATFORM_TICKETS_PATH} className="self-start text-caption font-semibold text-violet">
        ← Tickets de soporte
      </Link>
      {state.failed && !t ? (
        <LoadError title="No pudimos abrir el ticket" onRetry={() => setAttempt((n) => n + 1)} />
      ) : !t ? (
        <Skeleton className="h-60" />
      ) : (
        <>
          <PageHeader
            eyebrow={`dentro - Admin · ${t.tenant_name}`}
            title={t.subject}
            actions={
              <div role="group" aria-label="Cambiar estatus" className="flex flex-wrap gap-2">
                {(['en_proceso', 'resuelto'] as const).filter((s) => s !== t.status).map((s) => (
                  <Button key={s} size="sm" variant={s === 'resuelto' ? 'success' : 'secondary'} disabled={busy} onClick={() => void changeStatus(s)}>
                    {s === 'resuelto' ? 'Marcar resuelto' : 'Marcar en proceso'}
                  </Button>
                ))}
              </div>
            }
          />
          <TicketConversation ticket={t} asPlatform onChanged={() => setAttempt((n) => n + 1)} />
        </>
      )}
    </div>
  )
}
