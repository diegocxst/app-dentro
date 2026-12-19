import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { ReminderField } from '@/components/agenda/ReminderField'
import { LoadError } from '@/components/feedback/LoadError'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { buttonClasses } from '@/components/ui/button-styles'
import { Card } from '@/components/ui/Card'
import { EmptyState } from '@/components/ui/EmptyState'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { Skeleton } from '@/components/ui/Skeleton'
import { createEvent, eventConflicts, getEvent, setEventReminder, updateEvent, type CalendarEvent, type EventConflict, type EventInput } from '@/data/events'
import { useDoctors } from '@/hooks/useDoctors'
import { addDays, dayLabel, DEFAULT_TZ, pastWarning, todayIn, zonedParts, zonedToUtc } from '@/lib/agenda'
import { isTreating } from '@/lib/access'
import {
  EVENT_KINDS,
  eventDays,
  eventErrorMessage,
  eventTimes,
  maxRepeatUntil,
  repeatLabel,
  REPEATS,
  type EventForm,
  type EventKind,
  type EventRepeat,
  type EventScope,
} from '@/lib/events'
import { reminderForm, reminderMinutes } from '@/lib/reminders'
import { PageHeader } from '@/pages/PageHeader'
import { useWorkspace } from '@/workspace/workspace-context'

const textareaClasses = 'w-full rounded-sm border border-border bg-surface-raised p-3 text-ui text-ink placeholder:text-ink-muted focus:outline-2 focus:outline-violet'
const TEAM = 'equipo'
const MANAGERS = ['owner', 'admin', 'reception']

/** M8-B1 · Nuevo evento (/agenda/evento/nuevo) y editar evento (/agenda/evento/:id/editar). */
export function EventFormPage() {
  const { id } = useParams()
  const { active } = useWorkspace()
  const [existing, setExisting] = useState<CalendarEvent | null | undefined>(id ? undefined : null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (!id) return
    let current = true
    getEvent(id).then(
      (e) => current && setExisting(e),
      () => current && setFailed(true),
    )
    return () => {
      current = false
    }
  }, [id])

  if (!active) return null
  if (active.tenant.status !== 'active') {
    return <EmptyState headingLevel="h1" icon="agenda" title="Tu clínica está en solo lectura" description="Mientras esté suspendida no se pueden agendar ni mover eventos." />
  }
  if (failed) return <LoadError title="No pudimos abrir el evento" onRetry={() => window.location.reload()} />
  if (existing === undefined) return <Skeleton className="h-96 w-full" label="Abriendo el evento" />
  if (id && existing === null) {
    return (
      <EmptyState
        headingLevel="h1"
        icon="agenda"
        title="No encontramos este evento"
        description="Puede que ya no exista o que no tengas acceso."
        action={
          <Link to="/agenda" className={buttonClasses('primary')}>
            Ir a la agenda
          </Link>
        }
      />
    )
  }
  return <EventFormView existing={existing} />
}

function EventFormView({ existing }: { existing: CalendarEvent | null }) {
  const { active, branches, activeBranchId } = useWorkspace()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const tenantId = active?.tenant_id ?? ''
  const doctors = useDoctors(tenantId)
  const canPickOthers = MANAGERS.includes(active?.role ?? '') && !isTreating(active?.role)
  const branchId = existing?.branch_id ?? activeBranchId ?? branches[0]?.id ?? ''
  const branch = branches.find((b) => b.id === branchId) ?? null
  const tz = branch?.timezone ?? DEFAULT_TZ
  const today = todayIn(tz)

  const start = existing ? zonedParts(new Date(existing.starts_at), tz) : null
  const end = existing ? zonedParts(new Date(existing.ends_at), tz) : null
  const days = existing ? eventDays(existing, tz) : null
  const presetDate = /^\d{4}-\d{2}-\d{2}$/.test(params.get('fecha') ?? '') ? (params.get('fecha') as string) : today
  const presetFrom = /^\d{2}:\d{2}$/.test(params.get('hora') ?? '') ? (params.get('hora') as string) : '13:00'

  const [form, setForm] = useState<EventForm>({
    title: existing?.title ?? '',
    kind: existing?.kind ?? 'compromiso',
    allDay: existing?.all_day ?? false,
    date: days?.first ?? presetDate,
    endDate: days?.last ?? presetDate,
    from: existing && !existing.all_day ? (start?.time ?? '') : presetFrom,
    to: existing && !existing.all_day ? (end && end.date !== start?.date ? '23:59' : (end?.time ?? '')) : addMinutes(presetFrom, 60),
    repeat: 'none',
    until: '',
    notes: existing?.notes ?? '',
  })
  const initialWho = existing ? (existing.for_team ? TEAM : existing.member_id === active?.id ? '' : (existing.member_id ?? '')) : (params.get('doctor') ?? '')
  const [whoValue, setWho] = useState(canPickOthers ? initialWho : '')
  const [scope, setScope] = useState<EventScope>('one')
  // Fecha u hora en el pasado (E4-B2): solo avisa. Al editar, solo si se cambió.
  const untouched = Boolean(existing && form.date === (days?.first ?? '') && (form.allDay || form.from === (start?.time ?? '')))
  const pastNote = untouched ? null : pastWarning(form.date, form.allDay ? null : form.from, tz)
  const [conflicts, setConflicts] = useState<EventConflict[] | null>(null)
  // Un evento nuevo avisa a la hora, salvo que se elija otra cosa (Diego, 2026-12-19).
  const [remind, setRemind] = useState(() => reminderForm(existing ? existing.remind_minutes : 0))
  // El evento ya se guardó pero el recordatorio no: al reintentar se edita ese, no se crea otro.
  const [saved, setSaved] = useState<{ id: string; scope: EventScope } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const set = <K extends keyof EventForm>(k: K, v: EventForm[K]) => {
    setForm((f) => ({ ...f, [k]: v }))
    setConflicts(null)
  }

  const whoOptions = [
    { value: '', label: 'Para mí' },
    ...doctors.filter((d) => d.id !== active?.id).map((d) => ({ value: d.id, label: d.name || 'Sin nombre' })),
    // El evento ya aparta a alguien que no es doctor (p. ej. a recepción): se puede dejar igual.
    ...(initialWho && initialWho !== TEAM && !doctors.some((d) => d.id === initialWho) ? [{ value: initialWho, label: 'Quien lo tiene ahora' }] : []),
    { value: TEAM, label: 'Todo el equipo' },
  ]

  const submit = async (e: FormEvent, force = false) => {
    e.preventDefault()
    setError(null)
    if (!branch) return setError('Elige la sucursal.')
    const times = eventTimes(form, tz)
    if ('error' in times) return setError(times.error)
    const reminder = form.allDay ? { minutes: null } : reminderMinutes(remind)
    if ('error' in reminder) return setError(reminder.error)
    const input: EventInput = {
      branchId,
      title: form.title,
      startsAt: times.startsAt,
      endsAt: times.endsAt,
      allDay: form.allDay,
      kind: form.kind,
      memberId: whoValue && whoValue !== TEAM ? whoValue : null,
      forTeam: whoValue === TEAM,
      notes: form.notes,
      repeat: existing ? 'none' : form.repeat,
      until: !existing && form.repeat !== 'none' ? form.until : null,
    }
    setBusy(true)
    try {
      // Evento encima de citas: avisa con la lista y deja guardarlo (decisión del 2026-12-12).
      if (!force) {
        const found = await eventConflicts(input)
        if (found.length > 0) {
          setConflicts(found)
          return
        }
      }
      let target = existing ? { id: existing.id, scope } : saved
      if (target) await updateEvent(target.id, input, target.scope)
      else {
        const made = await createEvent(input)
        target = { id: made.id, scope: made.series_id ? 'series' : 'one' }
      }
      // En toda la serie se fija siempre: los demás pueden traer otro recordatorio.
      if (!form.allDay && (existing ? scope === 'series' || reminder.minutes !== existing.remind_minutes : saved || reminder.minutes !== null)) {
        try {
          await setEventReminder(target.id, reminder.minutes, target.scope)
        } catch {
          if (!existing) setSaved(target)
          return setError('El evento ya quedó guardado, pero no el recordatorio. Inténtalo otra vez.')
        }
      }
      const savedId = target.id
      navigate(`/agenda?${new URLSearchParams({ fecha: form.date, evento: savedId }).toString()}`)
    } catch (err) {
      setConflicts(null)
      setError(eventErrorMessage(err as { code?: string; message?: string }))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mx-auto w-full max-w-3xl">
      <PageHeader
        eyebrow="Agenda"
        title={existing ? 'Editar evento' : 'Nuevo evento'}
        actions={
          <Link to="/agenda" className="text-ui font-semibold text-violet">
            Volver
          </Link>
        }
      />
      <form onSubmit={(e) => void submit(e)} noValidate className="flex flex-col gap-6">
        <p className="m-0 text-ui text-ink-muted">
          Un evento aparta el horario (juntas, cursos, comidas, pendientes personales). El equipo lo ve como «Ocupado»; el detalle solo lo ven quien lo crea, a quien
          se le aparta y la dueña o el dueño. Si es para todo el equipo, lo ven todos.
        </p>
        <Card as="section" aria-label="Evento" className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input label="Título" value={form.title} maxLength={120} onChange={(e) => set('title', e.target.value)} placeholder="Ej. Junta con el laboratorio" className="sm:col-span-2" />
          <Select label="Tipo" options={EVENT_KINDS} value={form.kind} onChange={(e) => set('kind', e.target.value as EventKind)} />
          {canPickOthers ? (
            <Select label="Para quién" options={whoOptions} value={whoValue} onChange={(e) => (setWho(e.target.value), setConflicts(null))} />
          ) : (
            <p className="m-0 self-end text-ui text-ink-muted">Aparta tu horario.</p>
          )}
        </Card>

        <Card as="section" aria-label="Cuándo" className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {/* Sin <label>: solo se marca al tocar el recuadro, no el texto ni el espacio de al lado (Diego). */}
          <div className="flex min-h-11 items-center gap-2 text-ui font-medium sm:col-span-2">
            <input type="checkbox" aria-labelledby="evento-todo-el-dia" checked={form.allDay} onChange={(e) => set('allDay', e.target.checked)} className="size-6 accent-violet" />
            <span id="evento-todo-el-dia">Todo el día</span>
          </div>
          <Input
            label={form.allDay ? 'Primer día' : 'Fecha'}
            type="date"
            min={existing ? undefined : today}
            value={form.date}
            onChange={(e) => {
              const d = e.target.value
              setForm((f) => ({ ...f, date: d, endDate: f.endDate < d ? d : f.endDate }))
              setConflicts(null)
            }}
          />
          {form.allDay ? (
            <Input label="Último día" type="date" min={form.date} max={addDays(form.date, 30)} value={form.endDate} onChange={(e) => set('endDate', e.target.value)} />
          ) : (
            <div className="grid grid-cols-2 gap-4">
              <Input label="Desde" type="time" value={form.from} onChange={(e) => set('from', e.target.value)} />
              <Input label="Hasta" type="time" value={form.to} onChange={(e) => set('to', e.target.value)} />
            </div>
          )}
          {existing ? (
            existing.series_id && (
              <fieldset className="m-0 flex flex-col gap-2 border-0 p-0 sm:col-span-2">
                <legend className="mb-1 text-ui font-medium">Se repite: {repeatLabel(existing.repeat).toLowerCase()}. ¿Qué quieres cambiar?</legend>
                {(
                  [
                    ['one', 'Solo este evento'],
                    ['series', 'Toda la serie (los que no han pasado)'],
                  ] as const
                ).map(([v, label]) => (
                  <label key={v} className="flex min-h-11 items-center gap-2 text-ui">
                    <input type="radio" name="alcance" value={v} checked={scope === v} onChange={() => setScope(v)} className="size-5 accent-violet" />
                    {label}
                  </label>
                ))}
              </fieldset>
            )
          ) : (
            <>
              <Select label="Repetir" options={REPEATS} value={form.repeat} onChange={(e) => set('repeat', e.target.value as EventRepeat)} />
              {form.repeat !== 'none' && (
                <Input
                  label="Hasta"
                  type="date"
                  min={form.date}
                  max={maxRepeatUntil(form.date)}
                  value={form.until}
                  onChange={(e) => set('until', e.target.value)}
                  hint="Máximo un año. Cada repetición se puede mover o quitar por separado."
                />
              )}
            </>
          )}
          <ReminderField
            value={remind}
            onChange={setRemind}
            at="del evento"
            hint={form.allDay ? 'Un evento de todo el día no lleva recordatorio.' : whoValue === TEAM ? 'Le llega a todo el equipo de la sucursal.' : whoValue ? 'Le llega a quien le apartas el horario.' : 'Te llega a ti.'}
            startsAt={form.date && form.from ? zonedToUtc(form.date, form.from, tz) : null}
            disabled={form.allDay}
          />
          {pastNote && (
            <p role="status" className="m-0 text-caption font-semibold text-warning sm:col-span-2">
              {pastNote}
            </p>
          )}
          {form.allDay && <p className="m-0 text-caption text-ink-muted sm:col-span-2">Aparta todo el horario de esos días. Aun así se pueden poner eventos con hora.</p>}
        </Card>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="evento-notas" className="text-ui font-medium">
            Nota (opcional)
          </label>
          <textarea id="evento-notas" rows={2} maxLength={1000} value={form.notes} onChange={(e) => set('notes', e.target.value)} className={textareaClasses} />
        </div>

        {conflicts && conflicts.length > 0 && (
          <Alert tone="warning" title={conflicts.length === 1 ? 'Tienes 1 cita a esa hora' : `Tienes ${conflicts.length} citas a esa hora`}>
            <ul className="m-0 mb-2 flex list-none flex-col gap-1 p-0">
              {conflicts.map((c) => {
                const s = zonedParts(new Date(c.starts_at), tz)
                return (
                  <li key={c.id}>
                    <Link to={`/agenda?${new URLSearchParams({ fecha: s.date, cita: c.id }).toString()}`} className="font-semibold underline">
                      {dayLabel(s.date)} · {s.time} · {c.patient_name}
                    </Link>{' '}
                    · {c.doctor_name}
                  </li>
                )
              })}
            </ul>
            Las citas no se mueven solas: muévelas desde la agenda si hace falta.
          </Alert>
        )}
        {error && <Alert tone="error">{error}</Alert>}

        <div className="flex flex-wrap gap-2">
          {conflicts && conflicts.length > 0 ? (
            <Button type="button" loading={busy} onClick={(e) => void submit(e, true)}>
              Guardar de todos modos
            </Button>
          ) : (
            <Button type="submit" loading={busy}>
              {existing || saved ? 'Guardar cambios' : 'Guardar evento'}
            </Button>
          )}
          <Link to="/agenda" className={buttonClasses('ghost')}>
            Cancelar
          </Link>
        </div>
      </form>
    </div>
  )
}

function addMinutes(hhmm: string, n: number): string {
  const [h = 0, m = 0] = hhmm.split(':').map(Number)
  const t = Math.min(h * 60 + m + n, 23 * 60 + 45)
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`
}
