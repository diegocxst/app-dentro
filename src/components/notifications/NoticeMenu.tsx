import { useCallback, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { Icon } from '@/components/ui/Icon'
import { useDismiss } from '@/hooks/useDismiss'
import { cn } from '@/lib/cn'

type Props = {
  icon: 'notificaciones' | 'mensajes'
  /** Nombre del botón y del panel; con avisos se agrega «: N sin abrir». */
  label: string
  title: string
  unread: number
  tone: 'violet' | 'night'
  links: { to: string; label: string }[]
  children: (close: () => void) => ReactNode
}

/** Botón de la barra superior con número y panel: la campana (M8-A, M15-B1) y los mensajes. */
export function NoticeMenu({ icon, label, title, unread, tone, links, children }: Props) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const close = useCallback(() => setOpen(false), [])
  useDismiss(ref, open, close)
  return (
    // En celular el panel se acomoda en la barra (no en el botón) para que no se corte a la izquierda.
    <div ref={ref} className="shrink-0 md:relative">
      <button
        type="button"
        aria-label={unread ? `${label}: ${unread} sin abrir` : label}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="relative flex h-10 w-11 items-center justify-center rounded-md border border-border bg-surface-raised text-ink hover:bg-lavender"
      >
        <span className={cn('flex', unread > 0 && 'bell-ringing')} data-testid={icon === 'notificaciones' ? 'bell-icon' : 'messages-icon'}>
          <Icon name={icon} />
        </span>
        {unread > 0 && (
          <span
            aria-hidden="true"
            className={cn(
              'bell-dot-pulse absolute -top-1.5 -right-1.5 min-w-5 rounded-pill px-1 text-center text-label font-bold',
              tone === 'night' ? 'bg-night text-on-night' : 'bg-violet text-white',
            )}
          >
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>
      {open && (
        <div
          role="dialog"
          aria-label={label}
          className="absolute top-full right-0 z-30 mt-2 flex w-[min(24rem,calc(100vw-2rem))] flex-col gap-2 rounded-lg border border-border bg-surface-raised p-2 shadow-lg"
        >
          <div className="flex items-baseline justify-between gap-2 px-2 pt-1">
            <h2 className="m-0 text-ui font-semibold">{title}</h2>
            {unread > 0 && <span className="text-caption text-ink-muted">{unread === 1 ? '1 sin abrir' : `${unread} sin abrir`}</span>}
          </div>
          {children(close)}
          <div className="flex flex-wrap gap-x-4 px-2 pb-1">
            {links.map((l) => (
              <Link key={l.to} to={l.to} onClick={close} className="text-caption font-semibold text-violet">
                {l.label}
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
