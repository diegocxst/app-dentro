import { useEffect, useState } from 'react'
import { LoadError } from '@/components/feedback/LoadError'
import { NotificationList } from '@/components/notifications/NotificationList'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { EmptyState } from '@/components/ui/EmptyState'
import { Skeleton } from '@/components/ui/Skeleton'
import { listNotifications, openNotifications } from '@/data/notifications'
import { type NotificationItem, type NotificationPage } from '@/lib/notifications'
import { sectionById } from '@/app/navigation'
import { PageHeader } from '@/pages/PageHeader'
import { useWorkspace } from '@/workspace/workspace-context'

/** Notificaciones (`/notificaciones`): las de los últimos 15 días y las que sigues sin abrir. */
export function NotificationsPage() {
  const { active } = useWorkspace()
  const tenantId = active?.tenant_id
  const [data, setData] = useState<NotificationPage | null>(null)
  const [page, setPage] = useState(0)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!tenantId) return
    let current = true
    listNotifications({ tenantId, scope: 'all', page }).then(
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
  }, [tenantId, page, attempt])

  const openOne = (n: NotificationItem) => {
    if (!tenantId || n.opened_at) return
    openNotifications(tenantId, { id: n.id }).catch(() => undefined)
  }

  const openAll = async () => {
    if (!tenantId) return
    setBusy(true)
    try {
      await openNotifications(tenantId)
      const at = new Date().toISOString()
      setData((d) => d && { ...d, unread: 0, items: d.items.map((x) => (x.opened_at ? x : { ...x, opened_at: at })) })
    } catch {
      setAttempt((n) => n + 1)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <PageHeader
        title="Notificaciones"
        description="Lo de los últimos 15 días. Las que no has abierto se quedan aquí hasta que las abras."
        actions={
          data && data.unread > 0 ? (
            <Button variant="secondary" onClick={openAll} disabled={busy}>
              Marcar todas como leídas
            </Button>
          ) : undefined
        }
      />
      {failed && !data ? (
        <LoadError title="No pudimos cargar tus notificaciones" onRetry={() => setAttempt((n) => n + 1)} />
      ) : !data ? (
        <Skeleton className="h-40" />
      ) : data.items.length === 0 ? (
        <EmptyState icon="notificaciones" title={sectionById('notificaciones').empty.title} description={sectionById('notificaciones').empty.description} />
      ) : (
        <Card className="flex flex-col gap-3 p-2 sm:p-3">
          <p className="m-0 px-2 text-caption text-ink-muted">
            {data.total === 1 ? '1 notificación' : `${data.total} notificaciones`}
            {data.unread > 0 ? ` · ${data.unread} sin abrir` : ''}
          </p>
          <NotificationList items={data.items} onOpen={openOne} />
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
