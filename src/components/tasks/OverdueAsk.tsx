import { useState } from 'react'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { setTaskStatus, updateTask } from '@/data/tasks'
import { rescheduleProblem, taskErrorMessage, type TaskItem } from '@/lib/tasks'

type Mode = 'ask' | 'move' | 'drop'

/** En una tarea vencida: «¿Qué pasó?» → la hice, cambiar fecha o no se hará (con motivo). */
export function OverdueAsk({ task, today, now, onResolved }: { task: TaskItem; today: string; now: string; onResolved: (message: string) => void }) {
  const [mode, setMode] = useState<Mode>('ask')
  const [date, setDate] = useState(today)
  const [time, setTime] = useState('')
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const run = async (action: () => Promise<void>, message: string) => {
    setBusy(true)
    setError(null)
    try {
      await action()
      onResolved(message)
    } catch (e) {
      setError(taskErrorMessage(e))
      setBusy(false)
    }
  }

  const move = () => {
    const problem = rescheduleProblem(date, time, today, now)
    if (problem) return setError(problem)
    void run(() => updateTask(task.id, { dueDate: date, dueTime: time }), 'Listo. Cambiamos la fecha de la tarea.')
  }

  const drop = () => {
    if (!reason.trim()) return setError('Escribe por qué no se hará.')
    void run(() => setTaskStatus(task.id, 'anulada', reason), 'Listo. Anulamos la tarea.')
  }

  const back = () => {
    setMode('ask')
    setError(null)
  }

  return (
    <div role="group" aria-label={`¿Qué pasó con «${task.title}»?`} className="mt-2 flex flex-col gap-2">
      {error && <Alert tone="error">{error}</Alert>}
      {mode === 'ask' && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-caption font-semibold text-ink">¿Qué pasó?</span>
          <Button size="sm" variant="success" loading={busy} onClick={() => void run(() => setTaskStatus(task.id, 'hecha'), 'Listo. Marcamos la tarea como hecha.')}>
            Sí, la hice
          </Button>
          <Button size="sm" variant="secondary" disabled={busy} onClick={() => setMode('move')}>
            Cambiar fecha
          </Button>
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => setMode('drop')}>
            No se hará
          </Button>
        </div>
      )}
      {mode === 'move' && (
        <div className="flex flex-wrap items-end gap-2">
          <Input label="Nueva fecha" type="date" min={today} value={date} onChange={(e) => setDate(e.target.value)} className="w-40" />
          <Input label="Hora (opcional)" type="time" value={time} onChange={(e) => setTime(e.target.value)} className="w-32" />
          <Button size="sm" loading={busy} onClick={move}>
            Guardar fecha
          </Button>
          <Button size="sm" variant="ghost" disabled={busy} onClick={back}>
            Cancelar
          </Button>
        </div>
      )}
      {mode === 'drop' && (
        <div className="flex flex-wrap items-end gap-2">
          <Input label="¿Por qué no se hará?" value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} className="w-64" />
          <Button size="sm" variant="danger" loading={busy} onClick={drop}>
            Anular tarea
          </Button>
          <Button size="sm" variant="ghost" disabled={busy} onClick={back}>
            Cancelar
          </Button>
        </div>
      )}
    </div>
  )
}
