import { Link } from 'react-router'
import { OverdueAsk } from '@/components/tasks/OverdueAsk'
import { Badge } from '@/components/ui/Badge'
import { cn } from '@/lib/cn'
import { appointmentLabel, appointmentPath, dueLabel, isOverdue, linkLabel, linkPath, type TaskItem } from '@/lib/tasks'

/** Una tarea: casilla para marcarla hecha (o reabrirla), cuándo, a qué va ligada y de quién. */
export function TaskRow({
  task,
  today,
  assigneeName,
  onToggle,
  busy = false,
  canWrite = true,
  hideLink = false,
  now,
  onResolved,
}: {
  task: TaskItem
  today: string
  /** Nombre de quien la tiene, si no es tuya ('' = no mostrarlo). */
  assigneeName?: string
  onToggle?: (task: TaskItem) => void
  busy?: boolean
  canWrite?: boolean
  /** En la ficha del paciente no se repite su nombre. */
  hideLink?: boolean
  /** Hora de la clínica («HH:MM»): una de hoy cuya hora ya pasó también está vencida. */
  now?: string
  /** Si se da, una vencida pregunta «¿Qué pasó?» y avisa aquí al resolverla. */
  onResolved?: (message: string) => void
}) {
  const overdue = isOverdue(task, today, now)
  const ask = overdue && canWrite && Boolean(onResolved)
  const link = linkLabel(task)
  const path = linkPath(task)
  const appt = appointmentLabel(task, today)
  const apptPath = appointmentPath(task)
  const done = task.status === 'hecha'
  const canToggle = Boolean(onToggle) && canWrite && task.status !== 'anulada'
  return (
    <li
      data-overdue={overdue || undefined}
      className={cn('flex items-start gap-3 rounded-lg border px-4 py-3', overdue ? 'border-error/25 border-l-4 border-l-error/60 bg-error-soft/40' : 'border-border bg-surface-raised')}
    >
      {canToggle ? (
        <input
          type="checkbox"
          aria-label={done ? `Reabrir: ${task.title}` : `Marcar como hecha: ${task.title}`}
          checked={done}
          disabled={busy}
          onChange={() => onToggle?.(task)}
          className="mt-0.5 size-5 shrink-0 cursor-pointer accent-violet"
        />
      ) : (
        <span aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
      )}
      <div className="flex min-w-0 grow flex-col gap-0.5">
        <div className="flex flex-wrap items-center gap-2">
          {task.status === 'pendiente' ? (
            <Link to={`/seguimientos/${task.id}`} className="text-ui font-semibold text-ink hover:text-violet">
              {task.title}
            </Link>
          ) : task.status === 'anulada' ? (
            // Abrirla permite eliminarla.
            <Link to={`/seguimientos/${task.id}`} className="text-ui font-semibold text-ink-muted hover:text-violet">
              {task.title}
            </Link>
          ) : (
            <span className={cn('text-ui font-semibold', done ? 'text-ink-muted line-through' : 'text-ink-muted')}>{task.title}</span>
          )}
          {task.is_new && <Badge tone="violet">Nueva</Badge>}
        </div>
        <span className="flex flex-wrap gap-x-2 text-caption text-ink-muted">
          <span className={overdue ? 'font-semibold text-error' : undefined}>
            {overdue ? 'Vencida · ' : ''}
            {dueLabel(task.due_date, task.due_time, today)}
          </span>
          {link && path && !hideLink && (
            <Link to={path} className="text-violet">
              {link}
            </Link>
          )}
          {appt && apptPath && (
            <Link to={apptPath} className="text-violet">
              {appt}
            </Link>
          )}
          {assigneeName && <span>Para {assigneeName}</span>}
        </span>
        {task.note && <span className="text-caption text-ink">{task.note}</span>}
        {task.status_note && <span className="text-caption text-ink-muted">{task.status === 'anulada' ? `Anulada: ${task.status_note}` : task.status_note}</span>}
        {ask && onResolved && <OverdueAsk task={task} today={today} now={now ?? '00:00'} onResolved={onResolved} />}
      </div>
    </li>
  )
}
