import { Link } from 'react-router'
import { isInternalLink } from '@/lib/announcements'

/** Enlace de un anuncio: una ruta de la app se abre aquí; uno externo, en otra pestaña. */
export function AnnouncementLink({ href }: { href: string }) {
  const cls = 'self-start text-ui font-semibold break-all text-violet'
  return isInternalLink(href) ? (
    <Link to={href} className={cls}>
      Abrir en dentro
    </Link>
  ) : (
    <a href={href} target="_blank" rel="noopener noreferrer" className={cls}>
      {href.replace(/^https?:\/\//, '')}
    </a>
  )
}
