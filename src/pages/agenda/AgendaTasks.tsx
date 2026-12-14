import type { CSSProperties } from 'react'
import { Link } from 'react-router'
import { dayLabel } from '@/lib/agenda'
import { cn } from '@/lib/cn'
import { TASK_BLOCK, type AgendaTask } from '@/lib/tasks'

type Toggle = { onToggle: (t: AgendaTask) => void; busyId: string | null; canWrite: boolean }

/** Casilla para marcarla hecha o reabrirla. */
function TaskCheck({ t, onToggle, busyId, canWrite }: Toggle & { t: AgendaTask }) {
  if (!canWrite) return null
  const done = t.status === 'hecha'
  return (
    <input
      type="checkbox"
      aria-label={done ? `Reabrir: ${t.title}` : `Marcar como hecha: ${t.title}`}
      checked={done}
      disabled={busyId === t.id}
      onChange={() => onToggle(t)}
      className="size-4 shrink-0 cursor-pointer accent-violet"
    />
  )
}

function TaskTitle({ t, className }: { t: AgendaTask; className?: string }) {
  return (
    <Link to={`/seguimientos/${t.id}`} className={cn('truncate font-semibold hover:text-violet', t.status === 'hecha' ? 'text-ink-muted line-through' : 'text-ink', className)}>
      {t.title}
    </Link>
  )
}

/**
 * Franja «Mis tareas» arriba de la agenda (M8-B2): las tareas con hora de quien no tiene
 * columna (recepción, administración), o en el celular, donde no hay cuadrícula.
 */
export function MyTasksStrip({ tasks, showDay, className, ...toggle }: Toggle & { tasks: AgendaTask[]; showDay: boolean; className?: string | undefined }) {
  if (tasks.length === 0) return null
  return (
    <section aria-label="Mis tareas" className={cn('mb-3 flex flex-col gap-2', className)}>
      <h3 className="m-0 text-caption font-semibold text-ink-muted">Mis tareas</h3>
      <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
        {tasks.map((t) => (
          <li key={t.id} className={cn('flex min-h-9 max-w-full items-center gap-2 rounded-sm border-l-4 px-3 py-1.5 text-caption', TASK_BLOCK)}>
            <TaskCheck t={t} {...toggle} />
            <span className="shrink-0 text-ink-muted">{showDay ? `${dayLabel(t.due_date)} · ${t.due_time}` : t.due_time}</span>
            <TaskTitle t={t} />
          </li>
        ))}
      </ul>
    </section>
  )
}

/** Una tarea en la cuadrícula (columna del doctor o del día). */
export function TaskBlock({ t, style, ...toggle }: Toggle & { t: AgendaTask; style: CSSProperties }) {
  return (
    <div
      role="group"
      aria-label={`${t.due_time} ${t.title} · Tarea${t.status === 'hecha' ? ' hecha' : ''}`}
      title={`${t.due_time} · ${t.title}`}
      className={cn('absolute z-10 flex items-center gap-1.5 overflow-hidden rounded-sm border-l-4 px-2 text-caption', TASK_BLOCK, t.status === 'hecha' && 'opacity-70')}
      style={style}
    >
      <TaskCheck t={t} {...toggle} />
      <span className="shrink-0 text-ink-muted">{t.due_time}</span>
      <TaskTitle t={t} className="min-w-0" />
    </div>
  )
}
