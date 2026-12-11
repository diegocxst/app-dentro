import { useCallback, useEffect, useState } from 'react'
import { listNotifications, openNotifications } from '@/data/notifications'
import type { NotificationItem, NotificationPage } from '@/lib/notifications'
import { useWorkspace } from '@/workspace/workspace-context'

/** Notificaciones recientes (campana e Inicio). Se recargan con `reloadKey` (p. ej. al cambiar de pantalla). */
export function useRecentNotifications(reloadKey: unknown, perPage = 20) {
  const { active } = useWorkspace()
  const tenantId = active?.tenant_id
  const [data, setData] = useState<NotificationPage | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!tenantId) return
    let current = true
    listNotifications({ tenantId, scope: 'recent', perPage }).then(
      (r) => {
        if (!current) return
        setFailed(false)
        setData(r)
      },
      () => current && setFailed(true),
    )
    return () => {
      current = false
    }
  }, [tenantId, perPage, reloadKey, attempt])

  const open = useCallback(
    (n: NotificationItem) => {
      if (!tenantId || n.opened_at) return
      const at = new Date().toISOString()
      setData((d) => d && { ...d, unread: Math.max(0, d.unread - 1), items: d.items.map((x) => (x.id === n.id ? { ...x, opened_at: at } : x)) })
      openNotifications(tenantId, { id: n.id }).catch(() => undefined)
    },
    [tenantId],
  )

  return { data, failed, retry: () => setAttempt((n) => n + 1), open }
}
