import { useEffect, useState } from 'react'
import { LoadError } from '@/components/feedback/LoadError'
import { NotificationList } from '@/components/notifications/NotificationList'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { EmptyState } from '@/components/ui/EmptyState'
import { Skeleton } from '@/components/ui/Skeleton'
import { listPlatformNotices, openPlatformNotices } from '@/data/platformNotices'
import { describePlatformNotice, type PlatformNotice, type PlatformNoticePage } from '@/lib/platformNotices'
import { PageHeader } from '../PageHeader'

/** Avisos de dentro - Admin (`/plataforma/avisos`): los de 15 días y los que sigues sin abrir. */
export function PlatformNoticesContent() {
  const [data, setData] = useState<PlatformNoticePage | null>(null)
  const [page, setPage] = useState(0)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let current = true
    listPlatformNotices({ scope: 'all', page }).then(
      (r) => {
        if (!current) return
        setFailed(false)
        setData((prev) => (page > 0 && prev ? { ...r, items: [...prev.items, ...r.items] } : r))
      },
      () => current && setFailed(true),
    )
    return () => {
      current = false
    }
  }, [page, attempt])

  const openOne = (n: PlatformNotice) => {
    if (!n.opened_at) openPlatformNotices(n.id).catch(() => undefined)
  }

  const openAll = async () => {
    setBusy(true)
    try {
      await openPlatformNotices()
      const at = new Date().toISOString()
      setData((d) => d && { ...d, unread: 0, items: d.items.map((x) => (x.opened_at ? x : { ...x, opened_at: at })) })
    } catch {
      setAttempt((n) => n + 1)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="dentro - Admin"
        title="Avisos de la plataforma"
        description="Lo de los últimos 15 días. Los que no has abierto se quedan aquí hasta que los abras."
        actions={
          data && data.unread > 0 ? (
            <Button variant="secondary" onClick={openAll} disabled={busy}>
              Marcar todos como leídos
            </Button>
          ) : undefined
        }
      />
      {failed && !data ? (
        <LoadError title="No pudimos cargar los avisos" onRetry={() => setAttempt((n) => n + 1)} />
      ) : !data ? (
        <Skeleton className="h-40" />
      ) : data.items.length === 0 ? (
        <EmptyState
          icon="notificaciones"
          title="Sin avisos"
          description="Aquí verás los registros nuevos, las pruebas por vencer o vencidas y cuando el espacio pase del 80 %."
        />
      ) : (
        <Card className="flex flex-col gap-3 p-2 sm:p-3">
          <p className="m-0 px-2 text-caption text-ink-muted">
            {data.total === 1 ? '1 aviso' : `${data.total} avisos`}
            {data.unread > 0 ? ` · ${data.unread} sin abrir` : ''}
          </p>
          <NotificationList items={data.items} onOpen={openOne} describeItem={describePlatformNotice} />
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
