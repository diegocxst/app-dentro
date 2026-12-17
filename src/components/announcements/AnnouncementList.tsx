import { Link } from 'react-router'
import { Badge } from '@/components/ui/Badge'
import { Icon } from '@/components/ui/Icon'
import { useAnnouncementImages } from '@/hooks/useAnnouncementImages'
import { announcementHref, endsLabel, publishedLabel, readsLabel, sourceLabel, type Announcement } from '@/lib/announcements'
import { cn } from '@/lib/cn'

/**
 * Anuncios en tarjetas con la imagen arriba (Diego, 2026-12-17). `grid`: la página de
 * Anuncios; `carousel`: Inicio, en fila deslizable. Sin imagen, un recuadro con el megáfono.
 */
export function AnnouncementList({ items, past = false, layout = 'grid' }: { items: Announcement[]; past?: boolean; layout?: 'grid' | 'carousel' }) {
  const urls = useAnnouncementImages(items.map((a) => a.image_path))
  return (
    <ul
      className={cn(
        'm-0 list-none p-0',
        layout === 'grid'
          ? 'grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3'
          : 'flex snap-x snap-mandatory gap-4 overflow-x-auto scroll-smooth pb-2 [scrollbar-width:thin]',
      )}
    >
      {items.map((a) => (
        <li key={a.id} className={cn('min-w-0', layout === 'carousel' && 'w-[82%] shrink-0 snap-start sm:w-80')}>
          <AnnouncementCard a={a} url={a.image_path ? urls[a.image_path] : undefined} past={past} />
        </li>
      ))}
    </ul>
  )
}

function AnnouncementCard({ a, url, past }: { a: Announcement; url: string | undefined; past: boolean }) {
  return (
    <Link
      to={announcementHref(a.id)}
      className="flex h-full flex-col overflow-hidden rounded-lg border border-border bg-surface-raised no-underline transition-colors hover:border-violet"
    >
      <div className="relative aspect-[16/9] w-full bg-lavender">
        {a.image_path ? (
          url && <img src={url} alt="" loading="lazy" decoding="async" className="size-full object-cover" />
        ) : (
          <span className="flex size-full items-center justify-center text-violet">
            <Icon name="anuncios" size={40} strokeWidth={1.5} />
          </span>
        )}
        <span className="absolute top-2 left-2 flex flex-wrap gap-1.5">
          {!past && !a.read && <Badge tone="violet">Nuevo</Badge>}
          {a.from_platform && <Badge tone="info">De dentro</Badge>}
          {past && <Badge>{a.archived_at ? 'Archivado' : 'Vencido'}</Badge>}
        </span>
      </div>
      <span className="flex grow flex-col gap-1 p-4">
        <span className="text-ui font-semibold text-ink">{a.title}</span>
        <span className="line-clamp-3 text-caption text-ink">{a.body}</span>
        <span className="mt-auto pt-2 text-caption text-ink-muted">
          {[a.from_platform ? null : sourceLabel(a), publishedLabel(a.created_at), a.ends_on && !past ? endsLabel(a.ends_on) : null, a.reads != null ? readsLabel(a.reads) : null]
            .filter(Boolean)
            .join(' · ')}
        </span>
      </span>
    </Link>
  )
}
