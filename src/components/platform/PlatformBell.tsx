import { NoticeMenu } from '@/components/notifications/NoticeMenu'
import { NotificationList } from '@/components/notifications/NotificationList'
import { isPlatformMessage } from '@/lib/menuNotices'
import { describePlatformNotice, PLATFORM_NOTICES_PATH } from '@/lib/platformNotices'
import { PLATFORM_VISITORS_PATH } from '@/lib/visitorChat'
import { useNotices } from '@/notices/notices-context'

const SHOWN = 20

/**
 * Campana de dentro - Admin (M15-B1): solo avisos de la plataforma, nunca los de la clínica.
 * Registros nuevos, pruebas por vencer o vencidas, espacio de Supabase y tickets de las clínicas.
 * Lo que escriben los visitantes de dentro.mx va aparte, en `PlatformMessages`.
 */
export function PlatformBell() {
  return (
    <PlatformNotices
      icon="notificaciones"
      messages={false}
      label="Avisos de dentro - Admin"
      title="Avisos de la plataforma"
      empty="Sin avisos. Aquí verás los registros nuevos, las pruebas por vencer o vencidas, los tickets de las clínicas y cuando el espacio pase del 80 %."
      links={[{ to: PLATFORM_NOTICES_PATH, label: 'Ver todos' }]}
    />
  )
}

/** Mensajes (Diego, 2026-12-18): lo que escriben los visitantes de dentro.mx. Solo superadmin. */
export function PlatformMessages() {
  return (
    <PlatformNotices
      icon="mensajes"
      messages
      label="Mensajes"
      title="Mensajes"
      empty="Sin mensajes nuevos. Aquí verás cuando alguien escriba desde dentro.mx."
      links={[{ to: PLATFORM_VISITORS_PATH, label: 'Ver todos' }]}
    />
  )
}

function PlatformNotices({ messages, empty, ...menu }: { icon: 'notificaciones' | 'mensajes'; messages: boolean; label: string; title: string; empty: string; links: { to: string; label: string }[] }) {
  const { data, open } = useNotices().platform
  const items = (data?.items ?? []).filter((n) => isPlatformMessage(n) === messages)
  return (
    <NoticeMenu {...menu} tone="night" unread={items.filter((n) => !n.opened_at).length}>
      {(close) =>
        items.length === 0 ? (
          <p className="m-0 px-2 py-3 text-ui text-ink-muted">{empty}</p>
        ) : (
          <div className="max-h-96 overflow-y-auto">
            <NotificationList
              items={items.slice(0, SHOWN)}
              compact
              describeItem={describePlatformNotice}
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
