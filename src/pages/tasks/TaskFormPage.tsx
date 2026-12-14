import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { LoadError } from '@/components/feedback/LoadError'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { buttonClasses } from '@/components/ui/button-styles'
import { Card } from '@/components/ui/Card'
import { EmptyState } from '@/components/ui/EmptyState'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { Skeleton } from '@/components/ui/Skeleton'
import { openNotifications } from '@/data/notifications'
import { createTask, deleteTask, getTask, setTaskReminder, setTaskStatus, taskLinkInfo, updateTask, type Task } from '@/data/tasks'
import { fetchTeam, type TeamMember } from '@/data/team'
import { useClinicToday } from '@/hooks/useClinicToday'
import { ROLE_LABEL } from '@/lib/roles'
import { canReceive } from '@/lib/taskAssignees'
import { linkLabel, linkPath, NOTE_MAX, quoteTaskDraft, REMINDER_OPTIONS, taskErrorMessage, TITLE_MAX, validateTask, type TaskDraft } from '@/lib/tasks'
import { PageHeader } from '@/pages/PageHeader'
import { useWorkspace } from '@/workspace/workspace-context'

type LinkInfo = Awaited<ReturnType<typeof taskLinkInfo>>

const textareaClasses = 'w-full rounded-sm border border-border bg-surface-raised p-3 text-ui text-ink placeholder:text-ink-muted focus:outline-2 focus:outline-violet'

/**
 * P25 · Nueva tarea (`/seguimientos/nueva`, opcional `?paciente=`, `?presupuesto=` o `?lead=`)
 * y editar una pendiente (`/seguimientos/:id`): marcarla hecha o anularla con motivo.
 */
export function TaskFormPage() {
  const { id } = useParams()
  const [params] = useSearchParams()
  const { active } = useWorkspace()
  const tenantId = active?.tenant_id ?? ''
  const [loaded, setLoaded] = useState<{ task: Task | null; link: LinkInfo; team: TeamMember[] } | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const patientParam = params.get('paciente')
  const quoteParam = params.get('presupuesto')
  const leadParam = params.get('lead')

  useEffect(() => {
    if (!tenantId) return
    let current = true
    const load = async () => {
      const task = id ? await getTask(id) : null
      const link = await taskLinkInfo(
        task ? { patientId: task.patient_id, leadId: task.lead_id, quoteId: task.quote_id } : { patientId: patientParam, leadId: leadParam, quoteId: quoteParam },
      )
      const team = await fetchTeam(tenantId)
      // Abrir una tarea tuya abre sus avisos (deja de ser «Nueva»).
      if (task && task.assigned_to === active?.id) await openNotifications(tenantId, { task: task.id }).catch(() => undefined)
      return { task, link, team }
    }
    load().then(
      (r) => {
        if (!current) return
        setFailed(false)
        setLoaded(r)
      },
      () => current && setFailed(true),
    )
    return () => {
      current = false
    }
  }, [id, tenantId, active?.id, patientParam, quoteParam, leadParam, attempt])

  if (!active) return null
  if (failed) return <LoadError title="No pudimos abrir la tarea" onRetry={() => setAttempt((n) => n + 1)} />
  if (loaded === null) return <Skeleton className="h-96 w-full" label="Abriendo la tarea" />
  if (id && !loaded.task) {
    return (
      <EmptyState
        headingLevel="h1"
        icon="seguimientos"
        title="No encontramos esta tarea"
        description="Puede que no exista o que no tengas acceso."
        action={
          <Link to="/seguimientos" className={buttonClasses('primary')}>
            Ir a Seguimientos
          </Link>
        }
      />
    )
  }
  return <TaskForm key={loaded.task?.id ?? 'nueva'} task={loaded.task} link={loaded.link} team={loaded.team} />
}

function TaskForm({ task, link, team }: { task: Task | null; link: LinkInfo; team: TeamMember[] }) {
  const { active } = useWorkspace()
  const navigate = useNavigate()
  const today = useClinicToday()
  const canWrite = active?.tenant.status === 'active'
  const editable = canWrite && (!task || task.status === 'pendiente')
  const [draft, setDraft] = useState<TaskDraft>(() => {
    // Desde un presupuesto, la tarea llega llena con sus datos.
    const fromQuote = !task && link.quote && link.quote_folio !== null ? quoteTaskDraft(link.quote_folio, link.quote, today) : null
    return {
      title: task?.title ?? fromQuote?.title ?? '',
      dueDate: task?.due_date ?? fromQuote?.dueDate ?? today,
      dueTime: task?.due_time ? task.due_time.slice(0, 5) : '',
      note: task?.note ?? fromQuote?.note ?? '',
      assignedTo: task?.assigned_to ?? active?.id ?? '',
      remind: task?.remind_minutes != null ? String(task.remind_minutes) : '',
    }
  })
  const [errors, setErrors] = useState<Partial<Record<keyof TaskDraft, string>>>({})
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [voiding, setVoiding] = useState(false)
  const [reason, setReason] = useState('')
  const [deleting, setDeleting] = useState(false)
  // Sin hora no hay recordatorio: al quitar la hora se quita también.
  const set = (k: keyof TaskDraft) => (v: string) => setDraft((d) => ({ ...d, [k]: v, ...(k === 'dueTime' && !v ? { remind: '' } : {}) }))
  const remindValue = (r: string | undefined) => (r ? Number(r) : null)

  const options = team
    .filter((m) => m.hasAccess && (m.id === draft.assignedTo || canReceive(m, link)))
    .map((m) => ({ value: m.id, label: m.id === active?.id ? `${m.fullName} (yo)` : `${m.fullName} · ${ROLE_LABEL[m.role]}` }))
  const label = linkLabel(link)
  const path = linkPath(link)
  const done = (notice: string) => navigate('/seguimientos', { state: { notice } })

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const next = validateTask(draft)
    setErrors(next)
    setError(null)
    if (Object.keys(next).length) return
    setBusy(true)
    try {
      const delegated = draft.assignedTo !== active?.id
      const name = team.find((m) => m.id === draft.assignedTo)?.fullName ?? ''
      if (task) {
        await updateTask(task.id, {
          title: draft.title,
          dueDate: draft.dueDate,
          dueTime: draft.dueTime,
          note: draft.note,
          ...(draft.assignedTo !== task.assigned_to ? { assignedTo: draft.assignedTo } : {}),
        })
        if (draft.dueTime && remindValue(draft.remind) !== task.remind_minutes) await setTaskReminder(task.id, remindValue(draft.remind))
        done(draft.assignedTo !== task.assigned_to && delegated ? `Guardamos la tarea y le avisamos a ${name}.` : 'Guardamos la tarea.')
      } else {
        const created = await createTask({
          tenantId: active?.tenant_id ?? '',
          title: draft.title,
          dueDate: draft.dueDate,
          ...(draft.dueTime ? { dueTime: draft.dueTime } : {}),
          ...(draft.assignedTo ? { assignedTo: draft.assignedTo } : {}),
          note: draft.note,
          ...(link.quote_id ? { quoteId: link.quote_id } : link.patient_id ? { patientId: link.patient_id } : {}),
          ...(link.lead_id ? { leadId: link.lead_id } : {}),
        })
        if (draft.dueTime && draft.remind) await setTaskReminder(created.id, remindValue(draft.remind))
        done(delegated && name ? `Creamos la tarea y le avisamos a ${name}.` : 'Creamos la tarea.')
      }
    } catch (err) {
      setError(taskErrorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const close = async (status: 'hecha' | 'anulada') => {
    if (!task) return
    if (status === 'anulada' && !reason.trim()) {
      setError('Escribe por qué la anulas.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      await setTaskStatus(task.id, status, status === 'anulada' ? reason : undefined)
      done(status === 'hecha' ? 'Listo. Marcamos la tarea como hecha.' : 'Anulamos la tarea.')
    } catch (err) {
      setError(taskErrorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    if (!task) return
    setBusy(true)
    setError(null)
    try {
      await deleteTask(task.id)
      done('Eliminamos la tarea.')
    } catch (err) {
      setError(taskErrorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mx-auto w-full max-w-3xl">
      <PageHeader
        eyebrow="Seguimientos"
        title={task ? 'Tarea' : 'Nueva tarea'}
        actions={
          <Link to="/seguimientos" className="text-ui font-semibold text-violet">
            Volver
          </Link>
        }
      />
      <form noValidate onSubmit={(e) => void submit(e)} className="flex flex-col gap-5">
        {error && <Alert tone="error">{error}</Alert>}
        {task && task.status !== 'pendiente' && (
          <Alert tone="info">{task.status === 'hecha' ? 'Esta tarea ya está hecha.' : `Esta tarea está anulada${task.status_note ? `: ${task.status_note}` : '.'}`}</Alert>
        )}
        {label && (
          <Card className="flex flex-col gap-1">
            <span className="text-caption text-ink-muted">Seguimiento de</span>
            {path ? (
              <Link to={path} className="text-ui font-semibold text-violet">
                {label}
              </Link>
            ) : (
              <span className="text-ui font-semibold">{label}</span>
            )}
          </Card>
        )}
        <Card className="flex flex-col gap-4">
          <Input
            label="Tarea"
            placeholder="Llamar para confirmar el plan de pagos"
            value={draft.title}
            maxLength={TITLE_MAX}
            onChange={(e) => set('title')(e.target.value)}
            error={errors.title}
            disabled={!editable}
          />
          <div className="grid grid-cols-2 gap-3">
            <Input label="Fecha" type="date" value={draft.dueDate} onChange={(e) => set('dueDate')(e.target.value)} error={errors.dueDate} disabled={!editable} />
            <Input
              label="Hora (opcional)"
              type="time"
              value={draft.dueTime}
              onChange={(e) => set('dueTime')(e.target.value)}
              error={errors.dueTime}
              disabled={!editable}
            />
          </div>
          <Select
            label="Recordatorio"
            hint={draft.dueTime ? 'Le llega a la campana de quien tenga la tarea, en el momento que elijas.' : 'Ponle hora a la tarea para recordarte antes.'}
            options={[...REMINDER_OPTIONS]}
            value={draft.dueTime ? (draft.remind ?? '') : ''}
            onChange={(e) => set('remind')(e.target.value)}
            disabled={!editable || !draft.dueTime}
          />
          <Select
            label="Responsable"
            hint="Si se la asignas a otra persona, le llega a su campana."
            options={options}
            value={draft.assignedTo}
            onChange={(e) => set('assignedTo')(e.target.value)}
            disabled={!editable}
          />
          <div className="flex flex-col gap-1.5">
            <label htmlFor="nota" className="text-ui font-semibold">
              Nota (opcional)
            </label>
            <textarea
              id="nota"
              rows={3}
              maxLength={NOTE_MAX}
              value={draft.note}
              onChange={(e) => set('note')(e.target.value)}
              disabled={!editable}
              placeholder="Lo que necesita saber quien la recibe"
              className={textareaClasses}
            />
            {errors.note && <p className="m-0 text-caption text-error">{errors.note}</p>}
          </div>
        </Card>

        {editable && (
          <div className="flex flex-wrap gap-3">
            <Button type="submit" loading={busy}>
              {task ? 'Guardar cambios' : 'Crear tarea'}
            </Button>
            {task && (
              <>
                <Button type="button" variant="secondary" disabled={busy} onClick={() => void close('hecha')}>
                  Marcar como hecha
                </Button>
                <Button type="button" variant="ghost" disabled={busy} onClick={() => setVoiding((v) => !v)}>
                  Anular tarea
                </Button>
              </>
            )}
          </div>
        )}
        {task && voiding && editable && (
          <Card className="flex flex-col gap-3">
            <Input label="¿Por qué la anulas?" value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} />
            <Button type="button" variant="secondary" className="self-start" disabled={busy} onClick={() => void close('anulada')}>
              Confirmar anulación
            </Button>
          </Card>
        )}
        {task && task.status === 'anulada' && canWrite && (
          <div className="flex flex-col gap-3">
            {!deleting ? (
              <Button type="button" variant="ghost" className="self-start" onClick={() => setDeleting(true)}>
                Eliminar tarea
              </Button>
            ) : (
              <Card className="flex flex-col gap-3">
                <p className="m-0 text-ui">La tarea y sus avisos se eliminan para siempre. No se puede deshacer.</p>
                <div className="flex flex-wrap gap-3">
                  <Button type="button" variant="danger" loading={busy} onClick={() => void remove()}>
                    Sí, eliminarla
                  </Button>
                  <Button type="button" variant="ghost" disabled={busy} onClick={() => setDeleting(false)}>
                    Cancelar
                  </Button>
                </div>
              </Card>
            )}
          </div>
        )}
      </form>
    </div>
  )
}
