import { useState } from 'react'
import { Link } from 'react-router'
import { useClinicToday } from '@/hooks/useClinicToday'
import { cn } from '@/lib/cn'
import { ago, describe, type NotificationItem } from '@/lib/notifications'

type Notice = { id: string; created_at: string; opened_at: string | null }
type Described = { label: string; title: string; detail: string; href: string }

/**
 * Lista de notificaciones (campana, Inicio y página). Cada una va en su propio
 * contenedor (Diego, 2026-12-17). Las no abiertas llevan un fondo lavanda sutil y un punto; tocar una la marca abierta y lleva a lo que avisa.
 * M15-B1: con `describeItem` sirve también para los avisos de dentro - Admin.
 */
export function NotificationList<T extends Notice = NotificationItem>({
  items,
  onOpen,
  compact = false,
  describeItem,
}: {
  items: T[]
  onOpen: (n: T) => void
  compact?: boolean
  describeItem?: (n: T) => Described
}) {
  const today = useClinicToday()
  const [now] = useState(() => Date.now())
  return (
    <ul className="m-0 flex list-none flex-col gap-2 p-0">
      {items.map((n) => {
        const d = describeItem ? describeItem(n) : describe(n as unknown as NotificationItem, today)
        const unread = !n.opened_at
        return (
          <li key={n.id}>
            <Link
              to={d.href}
              onClick={() => onOpen(n)}
              className={cn(
                'flex items-start gap-2.5 rounded-md border px-3 py-2.5 hover:border-violet hover:bg-lavender',
                unread ? 'border-border-strong bg-lavender/60' : 'border-border bg-transparent',
              )}
            >
              <span
                aria-hidden="true"
                className={cn('mt-1.5 size-2 shrink-0 rounded-pill', unread ? 'bg-violet' : 'bg-transparent')}
              />
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="flex items-baseline justify-between gap-2">
                  <span className={cn('truncate text-label', unread ? 'font-semibold text-violet' : 'text-ink-muted')}>{d.label}</span>
                  <span className="shrink-0 text-label text-ink-muted">{ago(n.created_at, now)}</span>
                </span>
                <span className={cn('text-ui text-ink', unread ? 'font-semibold' : 'font-medium', compact && 'truncate')}>{d.title}</span>
                {d.detail && <span className={cn('text-caption text-ink-muted', compact && 'truncate')}>{d.detail}</span>}
                <span className="sr-only">{unread ? 'Sin abrir' : 'Abierta'}</span>
              </span>
            </Link>
          </li>
        )
      })}
    </ul>
  )
}
