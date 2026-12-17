import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { AnnouncementList } from '@/components/announcements/AnnouncementList'
import { Icon } from '@/components/ui/Icon'
import { listAnnouncements } from '@/data/announcements'
import { ANNOUNCEMENTS_PATH, HOME_ANNOUNCEMENTS, type AnnouncementPage } from '@/lib/announcements'
import { useWorkspace } from '@/workspace/workspace-context'

/**
 * «Anuncios» de Inicio, como publicidad (Diego, 2026-12-17): carrusel deslizable con los
 * vigentes, los no leídos primero. Sin anuncios vigentes, no se muestra.
 */
export function HomeAnnouncements() {
  const { active } = useWorkspace()
  const tenantId = active?.tenant_id
  const [data, setData] = useState<{ tenant: string; page: AnnouncementPage } | null>(null)
  const track = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!tenantId) return
    let current = true
    listAnnouncements({ tenantId, scope: 'active', limit: HOME_ANNOUNCEMENTS }).then(
      (page) => current && setData({ tenant: tenantId, page }),
      () => undefined,
    )
    return () => {
      current = false
    }
  }, [tenantId])

  const page = data && data.tenant === tenantId ? data.page : null
  if (!page || page.items.length === 0) return null
  // Los no leídos primero; dentro de cada grupo, el orden del servidor (los más recientes).
  const items = [...page.items].sort((a, b) => Number(a.read) - Number(b.read))
  const scroll = (dir: 1 | -1) => {
    const el = track.current?.querySelector('ul')
    if (el) el.scrollBy({ left: dir * Math.max(el.clientWidth * 0.8, 280), behavior: 'smooth' })
  }
  const arrow = 'hidden size-9 items-center justify-center rounded-pill border border-border bg-surface-raised text-ink hover:border-violet hover:text-violet sm:flex'
  return (
    <section aria-labelledby="anuncios-inicio" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="anuncios-inicio" className="m-0 text-subtitle">
          Anuncios
          {page.unread > 0 && (
            <span className="ml-2 align-middle text-caption font-semibold text-violet">{page.unread === 1 ? '1 sin leer' : `${page.unread} sin leer`}</span>
          )}
        </h2>
        <div className="flex items-center gap-2">
          {items.length > 1 && (
            <>
              <button type="button" className={arrow} aria-label="Anuncios anteriores" onClick={() => scroll(-1)}>
                <Icon name="chevronRight" size={18} className="rotate-180" />
              </button>
              <button type="button" className={arrow} aria-label="Más anuncios" onClick={() => scroll(1)}>
                <Icon name="chevronRight" size={18} />
              </button>
            </>
          )}
          <Link to={ANNOUNCEMENTS_PATH} className="text-caption font-semibold text-violet">
            Ver todos
          </Link>
        </div>
      </div>
      <div ref={track}>
        <AnnouncementList items={items} layout="carousel" />
      </div>
    </section>
  )
}
