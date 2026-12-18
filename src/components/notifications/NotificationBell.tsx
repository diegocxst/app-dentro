import { NotificationList } from '@/components/notifications/NotificationList'
import { useNotices } from '@/notices/notices-context'
import { NoticeMenu } from './NoticeMenu'

const SHOWN = 20

/**
 * Campana (M8-A): tus notificaciones guardadas. Mientras haya sin abrir, el número va en
 * violeta y la campana se mueve. Abrir el panel no las marca: se marcan al tocarlas.
 * Las abiertas se quedan 48 h; las no abiertas, hasta que las abras. Se revisa cada minuto.
 */
export function NotificationBell() {
  const { data, open } = useNotices().clinic
  const items = (data?.items ?? []).slice(0, SHOWN)
  return (
    <NoticeMenu icon="notificaciones" label="Notificaciones" title="Notificaciones" unread={data?.unread ?? 0} tone="violet" links={[{ to: '/notificaciones', label: 'Ver todas' }]}>
      {(close) =>
        items.length === 0 ? (
          <p className="m-0 px-2 py-3 text-ui text-ink-muted">No tienes avisos. Aquí verás las tareas que te asignen, las de hoy, tus recordatorios y los presupuestos sin respuesta.</p>
        ) : (
          <div className="max-h-96 overflow-y-auto">
            <NotificationList
              items={items}
              compact
              onOpen={(n) => {
                open(n)
                close()
              }}
            />
          </div>
        )
      }
    </NoticeMenu>
  )
}
