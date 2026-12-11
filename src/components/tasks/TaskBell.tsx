import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router'
import { Icon } from '@/components/ui/Icon'
import { markTasksSeen, taskBell } from '@/data/tasks'
import { useClinicToday } from '@/hooks/useClinicToday'
import { useDismiss } from '@/hooks/useDismiss'
import { cn } from '@/lib/cn'
import { BELL_REASON_LABEL, dueLabel, linkLabel, type Bell } from '@/lib/tasks'
import { useWorkspace } from '@/workspace/workspace-context'

const EMPTY: Bell = { count: 0, new: 0, items: [] }

/**
 * Campana (M8-A): se calcula al momento con tus tareas pendientes nuevas (te las dio otra
 * persona), vencidas y de hoy. Abrirla marca como vistas las nuevas.
 */
export function TaskBell() {
  const { active } = useWorkspace()
  const tenantId = active?.tenant_id
  const today = useClinicToday()
  const { pathname } = useLocation()
  const [bell, setBell] = useState<Bell>(EMPTY)
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const close = useCallback(() => setOpen(false), [])
  useDismiss(ref, open, close)

  // Se recalcula al cambiar de pantalla (sin sondeo).
  useEffect(() => {
    if (!tenantId) return
    let current = true
    taskBell(tenantId).then(
      (b) => current && setBell(b),
      () => undefined,
    )
    return () => {
      current = false
    }
  }, [tenantId, pathname])

  const toggle = () => {
    const next = !open
    setOpen(next)
    if (next && tenantId && bell.new > 0) {
      // Las nuevas siguen marcadas en esta vista; ya no cuentan como nuevas después.
      markTasksSeen(tenantId).then(
        () => setBell((b) => ({ ...b, new: 0 })),
        () => undefined,
      )
    }
  }

  const label = bell.count ? `Notificaciones: ${bell.count} pendientes` : 'Notificaciones'
  return (
    <div ref={ref} className="relative shrink-0">
      <button
        type="button"
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={toggle}
        className="relative flex h-10 w-11 items-center justify-center rounded-md border border-border bg-surface-raised text-ink hover:bg-lavender"
      >
        <Icon name="notificaciones" />
        {bell.count > 0 && (
          <span
            aria-hidden="true"
            className={cn('absolute -top-1.5 -right-1.5 min-w-5 rounded-pill px-1 text-center text-label font-bold text-white', bell.new > 0 ? 'bg-violet' : 'bg-ink-muted')}
          >
            {bell.count > 9 ? '9+' : bell.count}
          </span>
        )}
      </button>
      {open && (
        <div
          role="dialog"
          aria-label="Notificaciones"
          className="absolute right-0 z-30 mt-2 flex w-[min(22rem,calc(100vw-2rem))] flex-col gap-2 rounded-lg border border-border bg-surface-raised p-3 shadow-lg"
        >
          {bell.items.length === 0 ? (
            <p className="m-0 p-2 text-ui text-ink-muted">No tienes avisos. Aquí verás las tareas que te asignen y las de hoy.</p>
          ) : (
            <ul className="m-0 flex max-h-96 list-none flex-col gap-1 overflow-y-auto p-0">
              {bell.items.map((i) => {
                const link = linkLabel(i)
                return (
                  <li key={i.id}>
                    <Link to={`/seguimientos/${i.id}`} onClick={close} className="flex flex-col gap-0.5 rounded-md px-2 py-2 hover:bg-lavender">
                      <span className="flex items-center gap-2">
                        <span
                          className={cn(
                            'text-label font-semibold',
                            i.reason === 'new' ? 'text-violet' : i.reason === 'overdue' ? 'text-error' : 'text-ink-muted',
                          )}
                        >
                          {BELL_REASON_LABEL[i.reason]}
                        </span>
                        <span className="truncate text-ui font-semibold text-ink">{i.title}</span>
                      </span>
                      <span className="truncate text-caption text-ink-muted">
                        {dueLabel(i.due_date, i.due_time, today)}
                        {link ? ` · ${link}` : ''}
                      </span>
                    </Link>
                  </li>
                )
              })}
            </ul>
          )}
          <Link to="/seguimientos" onClick={close} className="px-2 text-caption font-semibold text-violet">
            Ver seguimientos
          </Link>
        </div>
      )}
    </div>
  )
}
