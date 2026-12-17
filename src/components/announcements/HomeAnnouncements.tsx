import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { AnnouncementList } from '@/components/announcements/AnnouncementList'
import { buttonClasses } from '@/components/ui/button-styles'
import { listAnnouncements } from '@/data/announcements'
import { ANNOUNCEMENTS_PATH, HOME_ANNOUNCEMENTS, type AnnouncementPage } from '@/lib/announcements'
import { useWorkspace } from '@/workspace/workspace-context'

/** Tarjeta «Anuncios» de Inicio (M15-B3): los no leídos. Sin pendientes, no se muestra. */
export function HomeAnnouncements() {
  const { active } = useWorkspace()
  const tenantId = active?.tenant_id
  const [data, setData] = useState<{ tenant: string; page: AnnouncementPage } | null>(null)

  useEffect(() => {
    if (!tenantId) return
    let current = true
    listAnnouncements({ tenantId, scope: 'unread', limit: HOME_ANNOUNCEMENTS }).then(
      (page) => current && setData({ tenant: tenantId, page }),
      () => undefined,
    )
    return () => {
      current = false
    }
  }, [tenantId])

  const page = data && data.tenant === tenantId ? data.page : null
  if (!page || page.items.length === 0) return null
  return (
    <section aria-labelledby="anuncios-inicio" className="flex flex-col gap-2 rounded-lg border border-border bg-surface-raised p-4 sm:p-5">
      <h2 id="anuncios-inicio" className="m-0 text-subtitle">
        Anuncios
        <span className="ml-2 align-middle text-caption font-semibold text-violet">{page.unread === 1 ? '1 sin leer' : `${page.unread} sin leer`}</span>
      </h2>
      <AnnouncementList items={page.items} />
      <Link to={ANNOUNCEMENTS_PATH} className={buttonClasses('secondary', 'sm', 'self-start')}>
        Ver todos
      </Link>
    </section>
  )
}
