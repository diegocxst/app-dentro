import { useCallback, useEffect, useState } from 'react'
import { listPlatformNotices, openPlatformNotices } from '@/data/platformNotices'
import type { PlatformNotice, PlatformNoticePage } from '@/lib/platformNotices'

const POLL_MS = 60_000

/** Avisos recientes de dentro - Admin (M15-B1). Se recargan con `reloadKey` y cada minuto. */
export function useRecentPlatformNotices(reloadKey: unknown, perPage = 20) {
  const [data, setData] = useState<PlatformNoticePage | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let current = true
    listPlatformNotices({ scope: 'recent', perPage }).then(
      (r) => current && setData(r),
      () => undefined,
    )
    return () => {
      current = false
    }
  }, [perPage, reloadKey, attempt])

  useEffect(() => {
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') setAttempt((n) => n + 1)
    }, POLL_MS)
    return () => window.clearInterval(id)
  }, [])

  const open = useCallback((n: PlatformNotice) => {
    if (n.opened_at) return
    const at = new Date().toISOString()
    setData((d) => d && { ...d, unread: Math.max(0, d.unread - 1), items: d.items.map((x) => (x.id === n.id ? { ...x, opened_at: at } : x)) })
    openPlatformNotices(n.id).catch(() => undefined)
  }, [])

  return { data, open }
}
