import { useCallback, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router'
import { NotificationList } from '@/components/notifications/NotificationList'
import { Icon } from '@/components/ui/Icon'
import { useDismiss } from '@/hooks/useDismiss'
import { useRecentPlatformNotices } from '@/hooks/usePlatformNotices'
import { cn } from '@/lib/cn'
import { describePlatformNotice, PLATFORM_NOTICES_PATH } from '@/lib/platformNotices'

/**
 * Campana de dentro - Admin (M15-B1): solo avisos de la plataforma, nunca los de la clínica.
 * Registros nuevos, pruebas por vencer o vencidas y espacio de Supabase.
 */
export function PlatformBell() {
  const { pathname } = useLocation()
  const { data, open: openOne } = useRecentPlatformNotices(pathname)
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const close = useCallback(() => setOpen(false), [])
  useDismiss(ref, open, close)

  const unread = data?.unread ?? 0
  const items = data?.items ?? []
  const label = unread ? `Avisos de dentro - Admin: ${unread} sin abrir` : 'Avisos de dentro - Admin'
  return (
    <div ref={ref} className="relative shrink-0">
      <button
        type="button"
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="relative flex h-10 w-11 items-center justify-center rounded-md border border-border bg-surface-raised text-ink hover:bg-lavender"
      >
        <span className={cn('flex', unread > 0 && 'bell-ringing')}>
          <Icon name="notificaciones" />
        </span>
        {unread > 0 && (
          <span aria-hidden="true" className="bell-dot-pulse absolute -top-1.5 -right-1.5 min-w-5 rounded-pill bg-night px-1 text-center text-label font-bold text-on-night">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>
      {open && (
        <div
          role="dialog"
          aria-label="Avisos de dentro - Admin"
          className="absolute right-0 z-30 mt-2 flex w-[min(24rem,calc(100vw-2rem))] flex-col gap-2 rounded-lg border border-border bg-surface-raised p-2 shadow-lg"
        >
          <div className="flex items-baseline justify-between gap-2 px-2 pt-1">
            <h2 className="m-0 text-ui font-semibold">Avisos de la plataforma</h2>
            {unread > 0 && <span className="text-caption text-ink-muted">{unread === 1 ? '1 sin abrir' : `${unread} sin abrir`}</span>}
          </div>
          {items.length === 0 ? (
            <p className="m-0 px-2 py-3 text-ui text-ink-muted">
              Sin avisos. Aquí verás los registros nuevos, las pruebas por vencer o vencidas y cuando el espacio pase del 80 %.
            </p>
          ) : (
            <div className="max-h-96 overflow-y-auto">
              <NotificationList
                items={items}
                compact
                describeItem={describePlatformNotice}
                onOpen={(n) => {
                  openOne(n)
                  close()
                }}
              />
            </div>
          )}
          <Link to={PLATFORM_NOTICES_PATH} onClick={close} className="px-2 pb-1 text-caption font-semibold text-violet">
            Ver todos
          </Link>
        </div>
      )}
    </div>
  )
}
