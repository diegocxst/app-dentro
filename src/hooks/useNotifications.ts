import { useCallback, useEffect, useState } from 'react'
import { listNotifications, openNotifications } from '@/data/notifications'
import { onNoticesChanged } from '@/lib/noticesBus'
import type { NotificationItem, NotificationPage } from '@/lib/notifications'
import { useWorkspace } from '@/workspace/workspace-context'

const POLL_MS = 60_000

/**
 * Notificaciones recientes (campana e Inicio). Se recargan con `reloadKey` (p. ej. al cambiar
 * de pantalla) y, con `poll`, cada minuto mientras la pestaña está visible (así llegan los
 * recordatorios a su hora) y en cuanto se abre un aviso en otra parte.
 */
export function useRecentNotifications(reloadKey: unknown, perPage = 20, poll = false) {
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

  useEffect(() => {
    if (!poll) return
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') setAttempt((n) => n + 1)
    }, POLL_MS)
    const off = onNoticesChanged(() => setAttempt((n) => n + 1))
    return () => {
      window.clearInterval(id)
      off()
    }
  }, [poll])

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
