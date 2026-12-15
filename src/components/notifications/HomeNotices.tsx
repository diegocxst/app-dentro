import { Link } from 'react-router'
import { NotificationList } from '@/components/notifications/NotificationList'
import { buttonClasses } from '@/components/ui/button-styles'
import { useRecentNotifications } from '@/hooks/useNotifications'
import { HOME_NOTICES } from '@/lib/notifications'

/**
 * Tarjeta «Avisos» de Inicio (M8-A): tus 3 notificaciones más recientes y «Ver más» (E4-B2).
 * Aquí entrarán también los anuncios de la plataforma (M15).
 */
export function HomeNotices() {
  const { data, open } = useRecentNotifications('home', HOME_NOTICES)
  return (
    <section aria-labelledby="avisos" className="flex flex-col gap-2 rounded-lg border border-border bg-surface-raised p-4 sm:p-5">
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="avisos" className="m-0 text-subtitle">
          Avisos
          {data && data.unread > 0 && <span className="ml-2 align-middle text-caption font-semibold text-violet">{data.unread === 1 ? '1 sin abrir' : `${data.unread} sin abrir`}</span>}
        </h2>
      </div>
      {!data ? (
        <p className="m-0 text-ui text-ink-muted">Cargando avisos…</p>
      ) : data.items.length === 0 ? (
        <p className="m-0 text-ui text-ink-muted">No tienes avisos nuevos.</p>
      ) : (
        <NotificationList items={data.items} onOpen={open} compact />
      )}
      <Link to="/notificaciones" className={buttonClasses('secondary', 'sm', 'self-start')}>
        Ver más
      </Link>
    </section>
  )
}
