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
import { agendaErrorMessage, createAppointment, createLeadAppointment, getAppointment, getPatientName, setAppointmentReminder, updateAppointment, type Appointment } from '@/data/agenda'
import { listEvents, type AgendaEvent } from '@/data/events'
import { getLead } from '@/data/leads'
import { fetchChairs, fetchTreatments, type Chair, type Treatment } from '@/data/catalog'
import { useDoctors } from '@/hooks/useDoctors'
import {
  APPOINTMENT_KINDS,
  DEFAULT_TZ,
  DURATIONS,
  doctorRanges,
  OUT_OF_DOCTOR_HOURS,
  OUT_OF_HOURS,
  startOptions,
  pastWarning,
  todayIn,
  toMinutes,
  fromMinutes,
  withinHours,
  zonedParts,
  zonedToUtc,
  type AppointmentKind,
  type Hours,
} from '@/lib/agenda'
import { formatPhone } from '@/lib/phone'
import { PatientPicker } from '@/components/patients/PatientPicker'
import { PageHeader } from '@/pages/PageHeader'
import { isTreating } from '@/lib/access'
import { eventTitle, eventWhen } from '@/lib/events'
import { reminderForm, reminderMinutes } from '@/lib/reminders'
import { useWorkspace } from '@/workspace/workspace-context'

const OTHER_TIME = 'otra'
const canWrite = (ev: AgendaEvent) => ev.can_edit
const textareaClasses = 'w-full rounded-sm border border-border bg-surface-raised p-3 text-ui text-ink placeholder:text-ink-muted focus:outline-2 focus:outline-violet'

/** P09 · Nueva cita (/agenda/nueva) y editar cita (/agenda/:id/editar). */
export function AppointmentFormPage() {
  const { id } = useParams()
  const { active } = useWorkspace()
  const [existing, setExisting] = useState<Appointment | null | undefined>(id ? undefined : null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (!id) return
    let current = true
    getAppointment(id).then(
      (a) => current && setExisting(a),
      () => current && setFailed(true),
    )
    return () => {
      current = false
    }
  }, [id])

  if (!active) return null
  if (active.tenant.status !== 'active') {
    return <EmptyState headingLevel="h1" icon="agenda" title="Tu clínica está en solo lectura" description="Mientras esté suspendida no se pueden agendar ni mover citas." />
  }
  if (failed) return <LoadError title="No pudimos abrir la cita" onRetry={() => window.location.reload()} />
  if (existing === undefined) return <Skeleton className="h-96 w-full" label="Abriendo la cita" />
  if (id && existing === null) {
    return (
      <EmptyState
        headingLevel="h1"
        icon="agenda"
        title="No encontramos esta cita"
        description="Puede que no exista o que no tengas acceso."
        action={
          <Link to="/agenda" className={buttonClasses('primary')}>
            Ir a la agenda
          </Link>
        }
      />
    )
  }
  return <AppointmentForm existing={existing} />
}

function AppointmentForm({ existing }: { existing: Appointment | null }) {
  const { active, branches, activeBranchId } = useWorkspace()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const tenantId = active?.tenant_id ?? ''
  const isDoctor = isTreating(active?.role)
  const doctors = useDoctors(tenantId)
  const [chairs, setChairs] = useState<Chair[]>([])
  const [treatments, setTreatments] = useState<Treatment[]>([])

  // La sucursal se calcula en cada render: al abrir la URL directo, el espacio de trabajo
  // puede terminar de cargar las sucursales después del primer render.
  const [pickedBranch, setPickedBranch] = useState<string | null>(null)
  const branchId = pickedBranch ?? existing?.branch_id ?? activeBranchId ?? branches[0]?.id ?? ''
  const branch = branches.find((b) => b.id === branchId) ?? null
  const tz = branch?.timezone ?? DEFAULT_TZ
  const startLocal = existing ? zonedParts(new Date(existing.starts_at), tz) : null
  const initialDuration = existing ? Math.round((new Date(existing.ends_at).getTime() - new Date(existing.starts_at).getTime()) / 60000) : 60

  // Cita de un lead (valoración sin ser paciente) o de un paciente.
  const presetLead = existing?.lead_id ?? (existing ? null : params.get('lead'))
  const isLead = Boolean(presetLead)
  const [lead, setLead] = useState<{ id: string; name: string } | null>(null)
  const [patient, setPatient] = useState<{ id: string; name: string } | null>(existing?.patient_id ? { id: existing.patient_id, name: '' } : null)
  const [doctorId, setDoctorId] = useState(existing?.doctor_id ?? (isDoctor ? (active?.id ?? '') : (params.get('doctor') ?? '')))
  const [chairId, setChairId] = useState(existing?.chair_id ?? params.get('sillon') ?? '')
  const [treatmentId, setTreatmentId] = useState(existing?.treatment_id ?? '')
  const [kind, setKind] = useState<AppointmentKind>(existing?.kind ?? (isLead ? 'valoracion' : 'tratamiento'))
  const [date, setDate] = useState(startLocal?.date ?? params.get('fecha') ?? todayIn(tz))
  const [duration, setDuration] = useState(initialDuration)
  const [time, setTime] = useState(startLocal?.time ?? params.get('hora') ?? '')
  // «Otra hora»: cualquier minuto, no solo los de la lista (cada 15).
  const [exactTime, setExactTime] = useState(false)
  const [notes, setNotes] = useState(existing?.notes ?? '')
  // Una cita nueva avisa a la hora, salvo que se elija otra cosa (Diego, 2026-12-19).
  const [remind, setRemind] = useState(() => reminderForm(existing ? existing.remind_minutes : 0))
  // La cita ya se guardó pero el recordatorio no: al reintentar se edita esa, no se crea otra.
  const [savedId, setSavedId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [outOfHours, setOutOfHours] = useState(false)
  const [busy, setBusy] = useState(false)
  // Cita encima de un evento del doctor o de todo el equipo (M8-B1): avisa y deja agendar.
  // Se guarda con la hora y el doctor revisados: si cambian, el aviso ya no aplica.
  const [clashState, setEventClash] = useState<{ key: string; list: AgendaEvent[] } | null>(null)
  const clashKey = `${branchId}|${doctorId}|${date}|${time}|${duration}`
  const eventClash = clashState?.key === clashKey ? clashState.list : null

  useEffect(() => {
    if (!tenantId) return
    let current = true
    Promise.all([fetchChairs(tenantId), fetchTreatments(tenantId)]).then(
      ([c, t]) => {
        if (!current) return
        setChairs(c)
        setTreatments(t.filter((x) => x.is_active))
      },
      () => undefined,
    )
    return () => {
      current = false
    }
  }, [tenantId])

  useEffect(() => {
    if (!presetLead) return
    let current = true
    getLead(presetLead).then(
      (l) => current && l && setLead({ id: l.id, name: l.full_name }),
      () => undefined,
    )
    return () => {
      current = false
    }
  }, [presetLead])

  // Paciente que viene de la ficha (?paciente=) o de la cita que se reagenda.
  const presetPatient = existing?.patient_id ?? (isLead ? null : params.get('paciente'))
  useEffect(() => {
    if (!presetPatient) return
    let current = true
    getPatientName(presetPatient).then(
      (name) => current && name && setPatient({ id: presetPatient, name }),
      () => undefined,
    )
    return () => {
      current = false
    }
  }, [presetPatient])

  const branchChairs = chairs.filter((c) => c.branch_id === branchId && (c.is_active || c.id === existing?.chair_id))
  // Sucursal y, si tiene, el horario del doctor elegido (M6-B2a).
  const ranges = doctorRanges(branch?.opening_hours as Hours | null, doctors.find((d) => d.id === doctorId)?.schedule as Hours | null | undefined, date)
  const options = startOptions(ranges, duration)
  const timeOptions = time && !exactTime && !options.includes(time) ? [time, ...options].sort() : options
  const doctorOptions = isDoctor ? doctors.filter((d) => d.id === active?.id) : doctors

  const submit = async (e: FormEvent, force = false) => {
    e.preventDefault()
    setError(null)
    setOutOfHours(false)
    setEventClash(null)
    if (!isLead && !patient) return setError('Elige al paciente.')
    if (isLead && !existing && !lead) return setError('No encontramos el lead.')
    if (!doctorId) return setError('Elige al doctor.')
    if (!chairId) return setError('Elige la unidad dental.')
    if (!time) return setError('Elige la hora.')
    const endTime = fromMinutes(toMinutes(time) + duration)
    if (!withinHours(ranges, time, endTime)) {
      setOutOfHours(true)
      // ¿Es la sucursal o el horario del doctor?
      return setError(withinHours(doctorRanges(branch?.opening_hours as Hours | null, null, date), time, endTime) ? OUT_OF_DOCTOR_HOURS : OUT_OF_HOURS)
    }
    if (!branch) return setError('Elige la sucursal.')
    const reminder = reminderMinutes(remind)
    if ('error' in reminder) return setError(reminder.error)
    const input = {
      patientId: patient?.id ?? '',
      doctorId,
      branchId,
      chairId,
      startsAt: zonedToUtc(date, time, tz),
      endsAt: zonedToUtc(date, endTime, tz),
      kind,
      treatmentId: treatmentId || null,
      notes,
    }
    setBusy(true)
    try {
      if (!force) {
        // Si no se pueden leer los eventos, se agenda igual (el servidor no los exige).
        const clash = await listEvents({ branchId, from: input.startsAt, to: input.endsAt, memberId: doctorId }).catch(() => [])
        if (clash.length > 0) {
          setEventClash({ key: clashKey, list: clash })
          return
        }
      }
      const targetId = existing?.id ?? savedId
      const saved = targetId
        ? await updateAppointment(targetId, input)
        : isLead && lead
          ? await createLeadAppointment(lead.id, input)
          : await createAppointment(input)
      if (reminder.minutes !== (saved.remind_minutes ?? null)) {
        try {
          await setAppointmentReminder(saved.id, reminder.minutes)
        } catch {
          setSavedId(saved.id)
          return setError('La cita ya quedó guardada, pero no el recordatorio. Inténtalo otra vez.')
        }
      }
      navigate(`/agenda?${new URLSearchParams({ fecha: date, cita: saved.id }).toString()}`)
    } catch (err) {
      const ex = err as { code?: string; message?: string }
      setOutOfHours(ex.code === 'DH001' || ex.code === 'DH002')
      setError(agendaErrorMessage(ex))
    } finally {
      setBusy(false)
    }
  }

  const whatsapp = active?.tenant.whatsapp_e164
  // Fecha u hora en el pasado (E4-B2): solo avisa. Al editar, solo si se cambió.
  const untouched = Boolean(startLocal && startLocal.date === date && startLocal.time === time)
  const pastNote = untouched ? null : pastWarning(date, time, tz)
  // Desde la ficha de un lead o de un paciente, «Volver» y «Cancelar» regresan ahí (E4-B2).
  const fromParam = existing ? null : params.get('lead') ? `/leads/${params.get('lead')}` : params.get('paciente') ? `/pacientes/${params.get('paciente')}` : null
  const backTo = fromParam ?? '/agenda'
  return (
    <div className="mx-auto w-full max-w-3xl">
      <PageHeader
        eyebrow="Agenda"
        title={existing ? 'Editar cita' : isLead ? 'Agendar valoración' : 'Nueva cita'}
        actions={
          <Link to={backTo} className="text-ui font-semibold text-violet">
            Volver
          </Link>
        }
      />
      <form onSubmit={(e) => void submit(e)} noValidate className="flex flex-col gap-6">
        <Card as="section" aria-label={isLead ? 'Lead' : 'Paciente'} className="flex flex-col gap-3">
          <h2 className="m-0 text-subtitle">{isLead ? 'Lead (paciente nuevo)' : 'Paciente'}</h2>
          {isLead ? (
            <div className="flex flex-col gap-1">
              <span className="text-ui font-semibold">{lead?.name || 'Cargando…'}</span>
              <span className="text-caption text-ink-muted">Es su valoración. Cuando llegue y firme el aviso, conviértelo en paciente desde su ficha de lead.</span>
            </div>
          ) : patient ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-ui font-semibold">{patient.name || 'Cargando…'}</span>
              {!existing && (
                <button type="button" onClick={() => setPatient(null)} className="min-h-11 text-ui font-semibold text-violet">
                  Cambiar
                </button>
              )}
            </div>
          ) : (
            <PatientPicker tenantId={tenantId} onPick={setPatient} />
          )}
        </Card>

        <Card as="section" aria-label="Cuándo y con quién" className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {branches.length > 1 && (
            <Select
              label="Sucursal"
              options={branches.map((b) => ({ value: b.id, label: b.name }))}
              value={branchId}
              onChange={(e) => {
                setPickedBranch(e.target.value)
                setChairId('')
              }}
            />
          )}
          <Select
            label="Doctor"
            options={doctorOptions.map((d) => ({ value: d.id, label: d.name }))}
            placeholder="Elige al doctor"
            value={doctorId}
            disabled={isDoctor}
            onChange={(e) => setDoctorId(e.target.value)}
          />
          <Select
            label="Unidad dental"
            options={branchChairs.map((c) => ({ value: c.id, label: c.name }))}
            placeholder={branchChairs.length ? 'Elige la unidad dental' : 'Esta sucursal no tiene unidades dentales'}
            value={chairId}
            onChange={(e) => setChairId(e.target.value)}
          />
          <Select
            label="Tratamiento (opcional)"
            options={treatments.map((t) => ({ value: t.id, label: t.name }))}
            placeholder="Sin tratamiento"
            value={treatmentId}
            onChange={(e) => {
              setTreatmentId(e.target.value)
              const t = treatments.find((x) => x.id === e.target.value)
              if (t?.duration_minutes) setDuration(t.duration_minutes)
            }}
          />
          <Select label="Tipo de cita" options={APPOINTMENT_KINDS} value={kind} disabled={isLead} onChange={(e) => setKind(e.target.value as AppointmentKind)} />
          <Input label="Fecha" type="date" min={todayIn(tz)} value={date} onChange={(e) => setDate(e.target.value)} />
          <Select
            label="Duración"
            options={[...new Set([...DURATIONS, duration])].sort((a, b) => a - b).map((m) => ({ value: String(m), label: m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}` }))}
            value={String(duration)}
            onChange={(e) => setDuration(Number(e.target.value))}
          />
          <Select
            label="Hora"
            options={[...timeOptions.map((t) => ({ value: t, label: t })), ...(ranges.length ? [{ value: OTHER_TIME, label: 'Otra hora' }] : [])]}
            placeholder={options.length ? 'Elige la hora' : 'Sin horario disponible'}
            value={exactTime ? OTHER_TIME : time}
            onChange={(e) => {
              setExactTime(e.target.value === OTHER_TIME)
              if (e.target.value !== OTHER_TIME) setTime(e.target.value)
            }}
            hint={ranges.length ? `Horario del día: ${ranges.map(([a, b]) => `${a}–${b}`).join(', ')}` : undefined}
          />
          {exactTime && <Input label="Hora exacta" type="time" value={time} onChange={(e) => setTime(e.target.value)} hint="Cualquier minuto dentro del horario." />}
          <ReminderField
            value={remind}
            onChange={setRemind}
            at="de la cita"
            hint="Les llega al doctor y a quien agendó la cita. Al paciente no."
            startsAt={date && time ? zonedToUtc(date, time, tz) : null}
          />
          {pastNote && (
            <p role="status" className="m-0 text-caption font-semibold text-warning sm:col-span-2">
              {pastNote}
            </p>
          )}
          {ranges.length === 0 && (
            <p className="m-0 text-caption text-warning sm:col-span-2">
              La sucursal no abre ese día. No se agendan citas fuera del horario: escribe a la clínica o al doctor para revisar este caso.
            </p>
          )}
        </Card>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="cita-notas" className="text-ui font-medium">
            Notas (opcional)
          </label>
          <textarea id="cita-notas" rows={2} maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Ej. Trae sus radiografías." className={textareaClasses} />
        </div>

        {eventClash && (
          <Alert tone="warning" title={eventClash.length === 1 ? 'Tiene un evento a esa hora' : `Tiene ${eventClash.length} eventos a esa hora`}>
            <ul className="m-0 mb-2 flex list-none flex-col gap-1 p-0">
              {eventClash.map((ev) => (
                <li key={ev.id}>
                  <span className="font-semibold">{eventTitle(ev)}</span> · {eventWhen(ev, tz)}
                  {canWrite(ev) && (
                    <>
                      {' · '}
                      <Link to={`/agenda/evento/${ev.id}/editar`} className="font-semibold underline">
                        Editar ese evento
                      </Link>
                    </>
                  )}
                </li>
              ))}
            </ul>
            ¿Quieres moverlo antes o agendar de todos modos?
          </Alert>
        )}
        {error && (
          <Alert tone="error">
            {error}
            {outOfHours && whatsapp && (
              <>
                {' '}
                <a href={`https://wa.me/${whatsapp.replace('+', '')}`} target="_blank" rel="noreferrer" className="font-semibold underline">
                  Escribir a la clínica por WhatsApp ({formatPhone(whatsapp)})
                </a>
              </>
            )}
          </Alert>
        )}

        <div className="flex gap-2">
          {eventClash ? (
            <Button type="button" loading={busy} onClick={(e) => void submit(e, true)}>
              Agendar de todos modos
            </Button>
          ) : (
            <Button type="submit" loading={busy}>
              {existing || savedId ? 'Guardar cambios' : 'Agendar cita'}
            </Button>
          )}
          <Link to={backTo} className={buttonClasses('ghost')}>
            Cancelar
          </Link>
        </div>
      </form>
    </div>
  )
}
