import { Link } from 'react-router'
import { Badge } from '@/components/ui/Badge'
import { announcementHref, endsLabel, publishedLabel, readsLabel, sourceLabel, type Announcement } from '@/lib/announcements'

/** Lista de anuncios de la clínica (M15-B3): «Nuevo» en los no leídos. */
export function AnnouncementList({ items, past = false }: { items: Announcement[]; past?: boolean }) {
  return (
    <ul className="m-0 flex list-none flex-col divide-y divide-border p-0">
      {items.map((a) => (
        <li key={a.id}>
          <Link to={announcementHref(a.id)} className="flex flex-col gap-1 rounded-md px-3 py-3 no-underline hover:bg-lavender">
            <span className="flex flex-wrap items-center gap-2">
              <span className="text-ui font-semibold text-ink">{a.title}</span>
              {!past && !a.read && <Badge tone="violet">Nuevo</Badge>}
              {a.from_platform && <Badge tone="info">De dentro</Badge>}
              {past && <Badge>{a.archived_at ? 'Archivado' : 'Vencido'}</Badge>}
            </span>
            <span className="line-clamp-2 text-caption text-ink">{a.body}</span>
            <span className="text-caption text-ink-muted">
              {[a.from_platform ? null : sourceLabel(a), publishedLabel(a.created_at), a.ends_on && !past ? endsLabel(a.ends_on) : null, a.reads != null ? readsLabel(a.reads) : null]
                .filter(Boolean)
                .join(' · ')}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  )
}
