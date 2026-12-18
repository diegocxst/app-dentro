import { useCallback, useEffect, useState } from 'react'
import { listPlatformNotices, openPlatformNotices } from '@/data/platformNotices'
import { onNoticesChanged } from '@/lib/noticesBus'
import type { PlatformNotice, PlatformNoticePage } from '@/lib/platformNotices'

const POLL_MS = 60_000

/**
 * Avisos recientes de dentro - Admin (M15-B1). Se recargan con `reloadKey` y cada minuto; con
 * `live`, también en cuanto se abre un aviso en otra parte. `enabled`: solo el superadmin los pide.
 */
export function useRecentPlatformNotices(reloadKey: unknown, perPage = 20, { enabled = true, live = false }: { enabled?: boolean; live?: boolean } = {}) {
  const [data, setData] = useState<PlatformNoticePage | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!enabled) return
    let current = true
    listPlatformNotices({ scope: 'recent', perPage }).then(
      (r) => current && setData(r),
      () => undefined,
    )
    return () => {
      current = false
    }
  }, [enabled, perPage, reloadKey, attempt])

  useEffect(() => {
    if (!enabled) return
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') setAttempt((n) => n + 1)
    }, POLL_MS)
    const off = live ? onNoticesChanged(() => setAttempt((n) => n + 1)) : undefined
    return () => {
      window.clearInterval(id)
      off?.()
    }
  }, [enabled, live])

  const open = useCallback((n: PlatformNotice) => {
    if (n.opened_at) return
    const at = new Date().toISOString()
    setData((d) => d && { ...d, unread: Math.max(0, d.unread - 1), items: d.items.map((x) => (x.id === n.id ? { ...x, opened_at: at } : x)) })
    openPlatformNotices(n.id).catch(() => undefined)
  }, [])

  return { data, open }
}
