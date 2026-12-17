import { useEffect, useState } from 'react'
import { announcementImageUrls } from '@/data/announcements'

/** Enlaces firmados de varias portadas a la vez (M15-B3). Mientras cargan, `{}`. */
export function useAnnouncementImages(paths: (string | null | undefined)[]): Record<string, string> {
  const list = paths.filter((p): p is string => Boolean(p))
  const key = list.join('|')
  const [state, setState] = useState<{ key: string; urls: Record<string, string> }>({ key: '', urls: {} })

  useEffect(() => {
    if (!key) return
    let current = true
    announcementImageUrls(key.split('|')).then(
      (urls) => current && setState({ key, urls }),
      () => current && setState({ key, urls: {} }),
    )
    return () => {
      current = false
    }
  }, [key])

  return state.key === key ? state.urls : {}
}
