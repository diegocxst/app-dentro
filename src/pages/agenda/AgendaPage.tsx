import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { LoadError } from '@/components/feedback/LoadError'
import { buttonClasses } from '@/components/ui/button-styles'
import { Card } from '@/components/ui/Card'
import { EmptyState } from '@/components/ui/EmptyState'
import { Icon } from '@/components/ui/Icon'
import { Skeleton } from '@/components/ui/Skeleton'
import { listAppointments, type AgendaItem } from '@/data/agenda'
import { listEvents, type AgendaEvent } from '@/data/events'
import { listAgendaTasks, setTaskStatus } from '@/data/tasks'
import { fetchAlertFlags } from '@/data/clinicalHistory'
import { fetchChairs, type Chair } from '@/data/catalog'
import { useDoctors } from '@/hooks/useDoctors'
import {
  addDays,
  addMonths,
  assignLanes,
  DEFAULT_TZ,
  dayLabel,
  fromMinutes,
  doctorRanges,
  hoursFor,
  monthGrid,
  monthLabel,
  STATUS,
  todayIn,
  toMinutes,
  weekStart,
  zonedParts,
  zonedToUtc,
  type Hours,
} from '@/lib/agenda'
import { isTreating } from '@/lib/access'
import { cn } from '@/lib/cn'
import { ALL_DAY_BLOCK, coversDay, EVENT_BLOCK, eventMinutes, eventTitle, eventWhen, eventWho } from '@/lib/events'
import { taskErrorMessage, type AgendaTask } from '@/lib/tasks'
import { PageHeader } from '@/pages/PageHeader'
import { useWorkspace } from '@/workspace/workspace-context'
import { MyTasksStrip, TaskBlock } from './AgendaTasks'
import { AppointmentDetail } from './AppointmentDetail'
import { EventDetail } from './EventDetail'
import { MonthView } from './MonthView'
import { useOpenBranch } from './useOpenBranch'

const PX_PER_MIN = 1.2
const LEGEND = (['confirmada', 'programada', 'llego', 'no_asistio'] as const).map((s) => ({ s, ...STATUS[s] }))
type View = 'dia' | 'semana' | 'mes' | 'sillon'
const VIEWS: { id: View; label: string }[] = [
  { id: 'dia', label: 'Día' },
  { id: 'semana', label: 'Semana' },
  { id: 'mes', label: 'Mes' },
  { id: 'sillon', label: 'Por unidad' },
]
const shortDay = new Intl.DateTimeFormat('es-MX', { weekday: 'short', day: 'numeric', timeZone: 'UTC' })

/** P08 · Agenda: Día (por doctor), Semana, Mes y Por unidad. */
export function AgendaPage() {
  const { active, branches, activeBranchId } = useWorkspace()
  const branch = branches.find((b) => b.id === activeBranchId) ?? null
  const tz = branch?.timezone ?? DEFAULT_TZ
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const today = todayIn(tz)
  const date = /^\d{4}-\d{2}-\d{2}$/.test(params.get('fecha') ?? '') ? (params.get('fecha') as string) : today
  const view: View = (['semana', 'mes', 'sillon'] as const).find((v) => v === params.get('vista')) ?? 'dia'
  const selectedId = params.get('cita')
  const selectedEventId = params.get('evento')
  useOpenBranch(selectedEventId, selectedId)
  const [items, setItems] = useState<AgendaItem[] | null>(null)
  const [events, setEvents] = useState<AgendaEvent[]>([])
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [chairs, setChairs] = useState<Chair[]>([])
  // Mis tareas con hora (M8-B2): solo las de quien las tiene.
  const [tasks, setTasks] = useState<AgendaTask[]>([])
  const [taskTick, setTaskTick] = useState(0)
  const [busyTaskId, setBusyTaskId] = useState<string | null>(null)
  const [taskError, setTaskError] = useState<string | null>(null)
  const reload = useCallback(() => setAttempt((n) => n + 1), [])
  const allDoctors = useDoctors(active?.tenant_id)
  const isDoctor = isTreating(active?.role)
  const canWrite = active?.tenant.status === 'active'
  const monthDays = useMemo(() => (view === 'mes' ? monthGrid(date) : []), [view, date])
  const from = view === 'semana' ? weekStart(date) : view === 'mes' ? monthDays[0]! : date
  const days = view === 'semana' ? 7 : view === 'mes' ? monthDays.length : 1

  useEffect(() => {
    if (!branch) return
    let current = true
    listAppointments({ branchId: branch.id, from: zonedToUtc(from, '00:00', tz), to: zonedToUtc(addDays(from, days), '00:00', tz) }).then(
      (r) => {
        if (!current) return
        setFailed(false)
        setItems(r)
        // HC-A2: aviso corto de alertas médicas (sin detalle). Si falla, la agenda sigue igual.
        fetchAlertFlags(r.map((a) => a.patient_id).filter(Boolean)).then(
          (flags) => current && flags.size > 0 && setItems(r.map((a) => ({ ...a, has_alerts: flags.has(a.patient_id) }))),
          () => undefined,
        )
      },
      () => current && setFailed(true),
    )
    // Eventos (M8-B1): si fallan, la agenda sigue con las citas.
    listEvents({ branchId: branch.id, from: zonedToUtc(from, '00:00', tz), to: zonedToUtc(addDays(from, days), '00:00', tz) }).then(
      (r) => current && setEvents(r),
      () => current && setEvents([]),
    )
    return () => {
      current = false
    }
  }, [branch, from, days, tz, attempt])

  const tenantId = active?.tenant_id
  useEffect(() => {
    if (!tenantId) return
    let current = true
    // Si fallan, la agenda sigue con las citas.
    listAgendaTasks({ tenantId, from, to: addDays(from, days - 1) }).then(
      (r) => current && setTasks(r),
      () => current && setTasks([]),
    )
    return () => {
      current = false
    }
  }, [tenantId, view, from, days, attempt, taskTick])

  const toggleTask = async (t: AgendaTask) => {
    setBusyTaskId(t.id)
    setTaskError(null)
    try {
      await setTaskStatus(t.id, t.status === 'hecha' ? 'pendiente' : 'hecha')
      setTaskTick((n) => n + 1)
    } catch (e) {
      setTaskError(taskErrorMessage(e))
    } finally {
      setBusyTaskId(null)
    }
  }

  useEffect(() => {
    if (!active?.tenant_id) return
    let current = true
    fetchChairs(active.tenant_id).then(
      (c) => current && setChairs(c),
      () => undefined,
    )
    return () => {
      current = false
    }
  }, [active?.tenant_id])

  const go = (next: Record<string, string | null>) => {
    const p = new URLSearchParams(params)
    for (const [k, v] of Object.entries(next)) {
      if (v === null) p.delete(k)
      else p.set(k, v)
    }
    setParams(p, { replace: true })
  }

  // Escape cierra la cita abierta (el panel tapa la agenda en pantallas medianas y el celular).
  const selectedParam = params.get('cita') ?? params.get('evento')
  useEffect(() => {
    if (!selectedParam) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setParams((prev) => {
        const p = new URLSearchParams(prev)
        p.delete('cita')
        p.delete('evento')
        return p
      }, { replace: true })
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [selectedParam, setParams])

  const doctors = useMemo(() => {
    const list = isDoctor ? allDoctors.filter((d) => d.id === active?.id) : allDoctors
    // Siempre incluir a quien tenga citas (aunque ya no esté en la lista).
    const extra = (items ?? []).filter((a) => !list.some((d) => d.id === a.doctor_id)).map((a) => ({ id: a.doctor_id, name: a.doctor_name }))
    return [...list, ...extra.filter((d, i) => extra.findIndex((x) => x.id === d.id) === i)]
  }, [allDoctors, items, isDoctor, active?.id])

  if (!active) return null
  if (!branch) {
    return (
      <EmptyState
        headingLevel="h1"
        icon="sucursal"
        title="Agrega una sucursal para usar la agenda"
        description="La agenda se organiza por sucursal, unidad dental y doctor."
        action={
          <Link to="/configuracion/sucursales" className={buttonClasses('primary')}>
            Ir a Sucursales
          </Link>
        }
      />
    )
  }

  const hours = branch.opening_hours as Hours | null
  const scheduleOf = (id: string | undefined) => (allDoctors.find((d) => d.id === id)?.schedule as Hours | null | undefined) ?? null
  // Solo las citas de los días que se ven: mientras llega la consulta nueva,
  // `items` todavía trae las de la vista anterior (p. ej. de la semana).
  const rangeEnd = addDays(from, days)
  const inRange = (a: AgendaItem) => {
    const d = zonedParts(new Date(a.starts_at), tz).date
    return d >= from && d < rangeEnd
  }
  const shown = (items ?? []).filter((a) => a.status !== 'cancelada' && inRange(a))
  const selected = (items ?? []).find((a) => a.id === selectedId) ?? null
  const selectedEvent = selected ? null : (events.find((e) => e.id === selectedEventId) ?? null)
  // Un doctor ve los eventos que le apartan horario (los suyos y los de todo el equipo).
  const myEvents = isDoctor ? events.filter((e) => e.for_team || e.member_id === active?.id) : events
  const eventsInRange = myEvents.filter((e) => Array.from({ length: days }, (_, i) => addDays(from, i)).some((d) => coversDay(e, d, tz)))
  const allDayEvents = eventsInRange.filter((e) => e.all_day)
  const timedEvents = eventsInRange.filter((e) => !e.all_day)
  const newEventHref = `/agenda/evento/nuevo?${new URLSearchParams({ fecha: date }).toString()}`
  const newHref = (extra: Record<string, string> = {}) => `/agenda/nueva?${new URLSearchParams({ fecha: date, ...extra }).toString()}`
  const step = view === 'semana' ? 7 : 1
  const shift = (n: number) => (view === 'mes' ? addMonths(date, n) : addDays(date, n * step))
  const prevLabel = view === 'semana' ? 'Semana anterior' : view === 'mes' ? 'Mes anterior' : 'Día anterior'
  const nextLabel = view === 'semana' ? 'Semana siguiente' : view === 'mes' ? 'Mes siguiente' : 'Día siguiente'
  const localOf = (a: AgendaItem) => ({ date: zonedParts(new Date(a.starts_at), tz).date, from: toMinutes(zonedParts(new Date(a.starts_at), tz).time), to: toMinutes(zonedParts(new Date(a.ends_at), tz).time) || 24 * 60 })
  const title =
    view === 'semana'
      ? `Semana del ${dayLabel(from).toLowerCase()} al ${dayLabel(addDays(from, 6)).toLowerCase()}`
      : view === 'mes'
        ? monthLabel(date)
        : date === today
        ? `Hoy, ${dayLabel(date).toLowerCase()}`
        : dayLabel(date)

  // Columnas y horario según la vista.
  const branchChairs = [
    ...chairs.filter((c) => c.branch_id === branch.id && c.is_active),
    ...shown.filter((a) => !chairs.some((c) => c.id === a.chair_id && c.is_active)).map((a) => ({ id: a.chair_id, name: a.chair_name })),
  ].filter((c, i, arr) => arr.findIndex((x) => x.id === c.id) === i)
  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(from, i))
  const grid =
    view === 'semana'
      ? {
          columns: weekDays.map((d) => ({ id: d, name: shortDay.format(new Date(`${d}T12:00:00Z`)).replace('.', ''), today: d === today })),
          colOf: (a: AgendaItem) => localOf(a).date,
          eventCols: (e: AgendaEvent) => [eventMinutes(e, tz).date],
          allDayOf: (colId: string) => allDayEvents.filter((e) => coversDay(e, colId, tz)),
          stripLabel: (e: AgendaEvent) => `Evento · ${eventWho(e)}`,
          // Un doctor ve su semana: también su horario.
          rangesOf: (colId: string) => (isDoctor ? doctorRanges(hours, scheduleOf(active?.id), colId) : hoursFor(hours, colId)),
          slotLabel: (colName: string, time: string) => `Agendar el ${colName} a las ${time}`,
          slotHref: (colId: string, time: string) => newHref({ fecha: colId, hora: time }),
          countLabel: false,
          onHeader: (colId: string) => go({ vista: null, fecha: colId, cita: null }),
        }
      : view === 'sillon'
        ? {
            columns: branchChairs.map((c) => ({ id: c.id, name: c.name, today: false })),
            colOf: (a: AgendaItem) => a.chair_id,
            // Un evento aparta a una persona, no una unidad dental: va en la franja «Eventos» (E4-B1).
            eventCols: (): string[] => [],
            allDayOf: (): AgendaEvent[] => [],
            stripLabel: (e: AgendaEvent) => eventTitle(e),
            rangesOf: () => hoursFor(hours, date),
            slotLabel: (colName: string, time: string) => `Agendar a las ${time} en ${colName}`,
            slotHref: (colId: string, time: string) => newHref({ sillon: colId, hora: time }),
            countLabel: true,
            onHeader: undefined,
          }
        : {
            columns: doctors.map((d) => ({ id: d.id, name: d.name, today: false })),
            colOf: (a: AgendaItem) => a.doctor_id,
            eventCols: (e: AgendaEvent) => (eventMinutes(e, tz).date !== date ? [] : e.for_team ? doctors.map((d) => d.id) : [e.member_id ?? '']),
            allDayOf: (colId: string) => allDayEvents.filter((e) => (e.for_team || e.member_id === colId) && coversDay(e, date, tz)),
            stripLabel: (e: AgendaEvent) => `Todo el día · ${eventTitle(e)}`,
            // Cada columna, con el horario de su doctor: fuera de él se sombrea y no se agenda.
            rangesOf: (colId: string) => doctorRanges(hours, scheduleOf(colId), date),
            slotLabel: (colName: string, time: string) => `Agendar a las ${time} con ${colName}`,
            slotHref: (colId: string, time: string) => newHref({ doctor: colId, hora: time }),
            countLabel: true,
            onHeader: undefined,
          }
  const anyOpen = grid.columns.some((c) => grid.rangesOf(c.id).length > 0)

  // Mis tareas con hora: en mi columna (Día, si tengo columna) o en el día (Semana);
  // si no, en la franja «Mis tareas». En el celular no hay cuadrícula: siempre la franja.
  const tasksShown = tasks.filter((t) => t.due_date >= from && t.due_date < rangeEnd && (view === 'semana' || t.due_date === date))
  const myColumn = view === 'dia' && grid.columns.some((c) => c.id === active.id)
  const tasksInGrid = anyOpen && grid.columns.length > 0 && (view === 'semana' || myColumn)
  const gridTasks = tasksInGrid ? tasksShown.map((t) => ({ t, col: view === 'semana' ? t.due_date : active.id, from: toMinutes(t.due_time) })) : []
  const taskToggle = { onToggle: (t: AgendaTask) => void toggleTask(t), busyId: busyTaskId, canWrite }

  return (
    <>
      <PageHeader
        eyebrow={branch.name}
        title="Agenda"
        actions={
          canWrite && (
            <div className="flex flex-wrap gap-2">
              <Link to={newEventHref} className={buttonClasses('secondary')}>
                Nuevo evento
              </Link>
              <Link to={newHref()} className={buttonClasses('primary')}>
                Nueva cita
              </Link>
            </div>
          )
        }
      />

      <div role="group" aria-label="Vista de la agenda" className="mb-4 inline-flex rounded-md border border-border bg-surface-raised p-1">
        {VIEWS.map((v) => (
          <button
            key={v.id}
            type="button"
            aria-pressed={view === v.id}
            onClick={() => go({ vista: v.id === 'dia' ? null : v.id, cita: null })}
            className={cn('min-h-9 rounded-sm px-3 text-ui font-semibold', view === v.id ? 'bg-violet text-on-violet' : 'text-ink-muted hover:text-ink')}
          >
            {v.label}
          </button>
        ))}
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => go({ fecha: shift(-1), cita: null })}
          aria-label={prevLabel}
          className={buttonClasses('secondary', 'sm')}
        >
          <Icon name="chevronRight" className="size-4 rotate-180" />
        </button>
        <button type="button" onClick={() => go({ fecha: today, cita: null })} className={buttonClasses('secondary', 'sm')}>
          Hoy
        </button>
        <button
          type="button"
          onClick={() => go({ fecha: shift(1), cita: null })}
          aria-label={nextLabel}
          className={buttonClasses('secondary', 'sm')}
        >
          <Icon name="chevronRight" className="size-4" />
        </button>
        <h2 className="m-0 grow text-subtitle">{title}</h2>
        <label className="flex items-center gap-2 text-caption text-ink-muted">
          <span className="sr-only">Ir a la fecha</span>
          <input
            type="date"
            value={date}
            onChange={(e) => e.target.value && go({ fecha: e.target.value, cita: null })}
            className="h-9 rounded-sm border border-border bg-surface-raised px-2 text-ui text-ink"
          />
        </label>
      </div>

      <ul aria-label="Estados de cita" className={cn('m-0 mb-4 flex list-none flex-wrap gap-3 p-0 text-caption text-ink-muted', view === 'mes' && 'hidden')}>
        {LEGEND.map((l) => (
          <li key={l.s} className="flex items-center gap-1.5">
            <span aria-hidden="true" className={cn('size-3 rounded-xs border-l-4', l.block)} />
            {l.label}
          </li>
        ))}
      </ul>

      {failed ? (
        <LoadError title="No pudimos cargar la agenda" onRetry={reload} />
      ) : items === null ? (
        <Skeleton className="h-96 w-full" label="Cargando la agenda" />
      ) : view === 'mes' ? (
        <MonthView
          days={monthDays}
          month={date}
          today={today}
          items={shown}
          events={myEvents}
          tasks={tasks}
          doctors={doctors}
          hours={hours}
          tz={tz}
          onDay={(d) => go({ vista: null, fecha: d, cita: null })}
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1fr_340px]">
          <div className="min-w-0">
            {!anyOpen && (
              <Card className="mb-4 flex flex-col gap-1">
                <span className="text-ui font-semibold">{view === 'semana' ? 'La sucursal no abre esta semana.' : 'La sucursal no abre este día.'}</span>
                <span className="text-caption text-ink-muted">
                  No se agendan citas fuera del horario. Si hace falta, escribe a la clínica o al doctor para revisar el caso.
                </span>
              </Card>
            )}
            {taskError && (
              <p role="alert" className="m-0 mb-3 text-ui text-error">
                {taskError}
              </p>
            )}
            <MyTasksStrip tasks={tasksShown} showDay={view === 'semana'} className={tasksInGrid ? 'md:hidden' : undefined} {...taskToggle} />
            {allDayEvents.length > 0 && (
              <ul aria-label="Eventos de todo el día" className="m-0 mb-3 flex list-none flex-wrap gap-2 p-0">
                {allDayEvents.map((e) => (
                  <li key={e.id}>
                    <button
                      type="button"
                      onClick={() => go({ evento: e.id, cita: null })}
                      aria-current={e.id === selectedEventId ? 'true' : undefined}
                      className={cn('flex min-h-9 items-center gap-2 rounded-sm border-l-4 px-3 text-left text-caption', ALL_DAY_BLOCK, e.id === selectedEventId && 'outline-2 outline-violet')}
                    >
                      <span className="font-semibold">{eventTitle(e)}</span>
                      <span className="text-ink-muted">
                        {eventWhen(e, tz)} · {eventWho(e)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {view === 'sillon' && timedEvents.length > 0 && (
              <section aria-label="Eventos" className="mb-3 flex flex-col gap-2">
                <h3 className="m-0 text-caption font-semibold text-ink-muted">Eventos</h3>
                <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
                  {[...timedEvents]
                    .sort((x, y) => x.starts_at.localeCompare(y.starts_at))
                    .map((e) => (
                      <li key={e.id} className="max-w-full">
                        <button
                          type="button"
                          onClick={() => go({ evento: e.id, cita: null })}
                          aria-current={e.id === selectedEventId ? 'true' : undefined}
                          className={cn('flex min-h-9 max-w-full items-center gap-2 rounded-sm border-l-4 border-dashed px-3 text-left text-caption', EVENT_BLOCK, e.id === selectedEventId && 'outline-2 outline-violet')}
                        >
                          <span className="shrink-0 text-ink-muted">{eventWhen(e, tz)}</span>
                          <span className="truncate font-semibold">{eventTitle(e)}</span>
                          <span className="truncate text-ink-muted">{eventWho(e)}</span>
                        </button>
                      </li>
                    ))}
                </ul>
              </section>
            )}
            {view === 'sillon' && branchChairs.length === 0 && (
              <Card className="mb-4 flex flex-col gap-1">
                <span className="text-ui font-semibold">Esta sucursal no tiene unidades dentales.</span>
                <Link to="/configuracion/sucursales" className="text-ui font-semibold text-violet">
                  Agregar unidades dentales
                </Link>
              </Card>
            )}
            {anyOpen && grid.columns.length > 0 && (
              <TimeGrid
                columns={grid.columns}
                items={shown.map((a) => ({ a, col: grid.colOf(a), ...localOf(a) }))}
                events={timedEvents.flatMap((e) => grid.eventCols(e).map((col) => ({ e, col, ...eventMinutes(e, tz) })))}
                selectedEventId={selectedEventId}
                tasks={gridTasks}
                taskToggle={taskToggle}
                allDayOf={grid.allDayOf}
                stripLabel={grid.stripLabel}
                onSelectEvent={(id) => go({ evento: id, cita: null })}
                rangesOf={grid.rangesOf}
                selectedId={selectedId}
                lanes={view === 'semana'}
                countLabel={grid.countLabel}
                onHeader={grid.onHeader}
                onSelect={(id) => go({ cita: id, evento: null })}
                slot={canWrite ? { label: grid.slotLabel, onClick: (colId, time) => navigate(grid.slotHref(colId, time)) } : undefined}
              />
            )}
            {view === 'semana' ? (
              <WeekList days={weekDays} items={shown} events={timedEvents} tz={tz} selectedId={selectedId ?? selectedEventId} onSelect={(id) => go({ cita: id, evento: null })} onSelectEvent={(id) => go({ evento: id, cita: null })} />
            ) : (
              <>
                <DayList items={shown} events={view === 'dia' ? timedEvents : []} tz={tz} selectedId={selectedId ?? selectedEventId} onSelect={(id) => go({ cita: id, evento: null })} onSelectEvent={(id) => go({ evento: id, cita: null })} className={anyOpen ? 'md:hidden' : ''} />
                {shown.length === 0 && anyOpen && <p className="m-0 mt-3 text-ui text-ink-muted md:hidden">No hay citas este día.</p>}
              </>
            )}
          </div>
          {/* Sin columna lateral (menos de 1280 px) la cita se abre a la vista: panel a la derecha o
              hoja abajo en el celular, sobre la agenda (decisión del 2026-12-09). */}
          {(selected || selectedEvent) && <div aria-hidden="true" className="fixed inset-0 z-40 bg-night/40 xl:hidden" onClick={() => go({ cita: null, evento: null })} />}
          <aside
            aria-label={selectedEvent ? 'Evento seleccionado' : 'Cita seleccionada'}
            className={
              selected || selectedEvent
                ? 'fixed inset-x-0 bottom-0 z-50 max-h-[85vh] min-w-0 overflow-y-auto md:top-4 md:right-4 md:bottom-auto md:left-auto md:max-h-[calc(100vh-2rem)] md:w-[420px] xl:static xl:z-auto xl:max-h-none xl:w-auto xl:overflow-visible'
                : 'min-w-0'
            }
          >
            {selected ? (
              <AppointmentDetail
                key={selected.id}
                item={selected}
                tz={tz}
                clinicName={active.tenant.display_name}
                canWrite={canWrite}
                canSeeLeads={['owner', 'admin', 'reception'].includes(active.role)}
                onChanged={reload}
                onClose={() => go({ cita: null })}
              />
            ) : selectedEvent ? (
              <EventDetail key={selectedEvent.id} item={selectedEvent} tz={tz} canWrite={canWrite} onChanged={reload} onClose={() => go({ evento: null })} />
            ) : (
              <Card className="hidden flex-col gap-1 xl:flex">
                <span className="text-ui font-semibold">Elige una cita</span>
                <span className="text-caption text-ink-muted">Verás sus datos y podrás confirmarla, marcar la llegada o editarla.</span>
              </Card>
            )}
          </aside>
        </div>
      )}
    </>
  )
}

type Placed = { a: AgendaItem; col: string; from: number; to: number }
type PlacedEvent = { e: AgendaEvent; col: string; from: number; to: number }
type PlacedTask = { t: AgendaTask; col: string; from: number }
/** Una tarea ocupa media hora en la cuadrícula (para leerla y encimarla con lo demás). */
const TASK_MIN = 30
type GridProps = {
  columns: { id: string; name: string; today: boolean }[]
  items: Placed[]
  events: PlacedEvent[]
  tasks: PlacedTask[]
  taskToggle: { onToggle: (t: AgendaTask) => void; busyId: string | null; canWrite: boolean }
  /** Eventos de todo el día de cada columna: franja bajo el nombre o la fecha. */
  allDayOf: (colId: string) => AgendaEvent[]
  stripLabel: (e: AgendaEvent) => string
  selectedEventId: string | null
  onSelectEvent: (id: string) => void
  rangesOf: (colId: string) => [string, string][]
  selectedId: string | null
  lanes: boolean
  countLabel: boolean
  onHeader: ((colId: string) => void) | undefined
  onSelect: (id: string) => void
  slot: { label: (colName: string, time: string) => string; onClick: (colId: string, time: string) => void } | undefined
}

/** Cuadrícula por columnas (doctores, unidades dentales o días). En celular se usa la lista. */
function TimeGrid({ columns, items, events, tasks, taskToggle, allDayOf, stripLabel, selectedEventId, onSelectEvent, rangesOf, selectedId, lanes, countLabel, onHeader, onSelect, slot }: GridProps) {
  const allRanges = columns.flatMap((c) => rangesOf(c.id))
  const shownEvents = events.filter((x) => columns.some((c) => c.id === x.col))
  const shownTasks = tasks.filter((x) => columns.some((c) => c.id === x.col))
  const open = Math.min(...allRanges.map(([a]) => toMinutes(a)), ...items.map((x) => x.from), ...shownEvents.map((x) => x.from), ...shownTasks.map((x) => x.from))
  const close = Math.max(
    ...allRanges.map(([, b]) => toMinutes(b)),
    ...items.map((x) => x.to),
    ...shownEvents.map((x) => x.to),
    ...shownTasks.map((x) => Math.min(x.from + TASK_MIN, 24 * 60)),
  )
  const start = Math.floor(open / 60) * 60
  const end = Math.ceil(close / 60) * 60
  const hours = Array.from({ length: (end - start) / 60 }, (_, i) => start + i * 60)
  const slots = Array.from({ length: (end - start) / 30 }, (_, i) => start + i * 30)
  const height = (end - start) * PX_PER_MIN
  const minCol = lanes ? 100 : 160

  return (
    <div className="hidden overflow-x-auto rounded-lg border border-border bg-surface-raised md:block">
      <div className="grid" style={{ gridTemplateColumns: `64px repeat(${columns.length}, minmax(${minCol}px, 1fr))`, minWidth: 64 + columns.length * minCol }}>
        <div className="border-b border-border" />
        {columns.map((c) => {
          const n = items.filter((x) => x.col === c.id).length
          const body = (
            <>
              <span className={cn('block truncate text-ui font-semibold', c.today && 'text-violet')}>{c.name}</span>
              {countLabel && (
                <span className="text-caption text-ink-muted">
                  {n} {n === 1 ? 'cita' : 'citas'}
                </span>
              )}
            </>
          )
          return (
            <div key={c.id} className="border-b border-l border-border px-3 py-2">
              {onHeader ? (
                <button type="button" onClick={() => onHeader(c.id)} className="w-full text-left capitalize hover:text-violet" aria-label={`Ver el día ${c.name}`}>
                  {body}
                </button>
              ) : (
                body
              )}
              {allDayOf(c.id).map((e) => (
                <button
                  key={e.id}
                  type="button"
                  onClick={() => onSelectEvent(e.id)}
                  aria-label={`Todo el día: ${eventTitle(e)} · ${eventWho(e)}`}
                  title={`${stripLabel(e)} · ${eventWho(e)}`}
                  aria-current={e.id === selectedEventId ? 'true' : undefined}
                  className={cn('mt-1 block w-full truncate rounded-xs border-l-4 px-1.5 py-0.5 text-left text-micro font-semibold', ALL_DAY_BLOCK, e.id === selectedEventId && 'outline-2 outline-violet')}
                >
                  {stripLabel(e)}
                </button>
              ))}
            </div>
          )
        })}

        <div className="relative" style={{ height }}>
          {hours.map((h) => (
            <span key={h} className="absolute right-2 -translate-y-1/2 text-caption text-ink-muted first:translate-y-0" style={{ top: (h - start) * PX_PER_MIN }}>
              {fromMinutes(h)}
            </span>
          ))}
        </div>
        {columns.map((c) => {
          const ranges = rangesOf(c.id)
          const isOpen = (m: number) => ranges.some(([a, b]) => m >= toMinutes(a) && m + 30 <= toMinutes(b))
          const mine = items.filter((x) => x.col === c.id)
          const myEvents = shownEvents.filter((x) => x.col === c.id)
          const myTasks = shownTasks.filter((x) => x.col === c.id)
          // Carriles para lo que se encima: citas entre sí (Semana), eventos y tareas con citas (no impiden agendar).
          const laneMap = assignLanes([
            ...mine.map((x) => ({ id: x.a.id, from: x.from, to: x.to })),
            ...myEvents.map((x) => ({ id: `ev-${x.e.id}`, from: x.from, to: x.to })),
            ...myTasks.map((x) => ({ id: `tk-${x.t.id}`, from: x.from, to: x.from + TASK_MIN })),
          ])
          return (
            <div key={c.id} className="relative border-l border-border" style={{ height }}>
              {slots.map((m) =>
                isOpen(m) && slot ? (
                  <button
                    key={m}
                    type="button"
                    aria-label={slot.label(c.name, fromMinutes(m))}
                    onClick={() => slot.onClick(c.id, fromMinutes(m))}
                    className="absolute inset-x-0 border-t border-border/60 hover:bg-lavender/60 focus-visible:bg-lavender"
                    style={{ top: (m - start) * PX_PER_MIN, height: 30 * PX_PER_MIN }}
                  />
                ) : (
                  <div
                    key={m}
                    aria-hidden="true"
                    className={cn('absolute inset-x-0 border-t border-border/60', !isOpen(m) && 'bg-surface')}
                    style={{ top: (m - start) * PX_PER_MIN, height: 30 * PX_PER_MIN }}
                  />
                ),
              )}
              {mine.map(({ a, from, to }) => {
                const lane = laneMap.get(a.id) ?? { lane: 0, lanes: 1 }
                return (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => onSelect(a.id)}
                    aria-label={`${fromMinutes(from)} ${a.patient_name} · ${STATUS[a.status].label}${a.has_alerts ? ' · Alertas médicas' : ''}`}
                    aria-current={a.id === selectedId ? 'true' : undefined}
                    className={cn(
                      'absolute z-10 flex flex-col overflow-hidden rounded-sm border-l-4 px-2 py-1 text-left',
                      STATUS[a.status].block,
                      a.kind === 'valoracion' && 'ring-1 ring-violet/40',
                      a.id === selectedId && 'outline-2 outline-violet',
                    )}
                    style={{
                      top: (from - start) * PX_PER_MIN + 1,
                      height: Math.max((to - from) * PX_PER_MIN - 2, 22),
                      left: `calc(${(lane.lane / lane.lanes) * 100}% + 4px)`,
                      width: `calc(${100 / lane.lanes}% - 8px)`,
                    }}
                  >
                    <span className="flex min-w-0 items-center gap-1">
                      {a.has_alerts && <span aria-hidden="true" title="Alertas médicas" className="size-2 shrink-0 rounded-pill bg-error" />}
                      <span className="truncate text-caption font-semibold text-ink">{a.patient_name}</span>
                    </span>
                    <span className="truncate text-caption text-ink-muted">
                      {fromMinutes(from)} · {lanes ? a.doctor_name : (a.treatment_name ?? (a.kind === 'valoracion' ? 'Valoración' : a.kind === 'revision' ? 'Revisión' : 'Tratamiento'))}
                    </span>
                  </button>
                )
              })}
              {myEvents.map(({ e, from, to }) => {
                const lane = laneMap.get(`ev-${e.id}`) ?? { lane: 0, lanes: 1 }
                return (
                  <button
                    key={e.id}
                    type="button"
                    onClick={() => onSelectEvent(e.id)}
                    aria-label={`${fromMinutes(from)} ${eventTitle(e)} · Evento${lanes || e.for_team ? ` · ${eventWho(e)}` : ''}`}
                    aria-current={e.id === selectedEventId ? 'true' : undefined}
                    className={cn(
                      'absolute z-10 flex flex-col overflow-hidden rounded-sm border-l-4 border-dashed px-2 py-1 text-left',
                      EVENT_BLOCK,
                      e.id === selectedEventId && 'outline-2 outline-violet',
                    )}
                    style={{
                      top: (from - start) * PX_PER_MIN + 1,
                      height: Math.max((to - from) * PX_PER_MIN - 2, 22),
                      left: `calc(${(lane.lane / lane.lanes) * 100}% + 4px)`,
                      width: `calc(${100 / lane.lanes}% - 8px)`,
                    }}
                  >
                    <span className="truncate text-caption font-semibold">{eventTitle(e)}</span>
                    <span className="truncate text-caption text-ink-muted">
                      {fromMinutes(from)} · {eventWho(e)}
                    </span>
                  </button>
                )
              })}
              {myTasks.map(({ t, from }) => {
                const lane = laneMap.get(`tk-${t.id}`) ?? { lane: 0, lanes: 1 }
                return (
                  <TaskBlock
                    key={t.id}
                    t={t}
                    {...taskToggle}
                    style={{
                      top: (from - start) * PX_PER_MIN + 1,
                      height: TASK_MIN * PX_PER_MIN - 2,
                      left: `calc(${(lane.lane / lane.lanes) * 100}% + 4px)`,
                      width: `calc(${100 / lane.lanes}% - 8px)`,
                    }}
                  />
                )
              })}
            </div>
          )
        })}
      </div>
    </div>
  )
}

type ListProps = { tz: string; selectedId: string | null; onSelect: (id: string) => void; onSelectEvent: (id: string) => void }

/** Citas y eventos con hora mezclados por hora de inicio. */
function Entries({ items, events, tz, selectedId, onSelect, onSelectEvent }: ListProps & { items: AgendaItem[]; events: AgendaEvent[] }) {
  const rows = [...items.map((a) => ({ at: a.starts_at, a, e: null })), ...events.map((e) => ({ at: e.starts_at, a: null, e }))].sort((x, y) => x.at.localeCompare(y.at))
  return rows.map((r) =>
    r.a ? (
      <li key={r.a.id}>
        <ItemButton a={r.a} tz={tz} selected={r.a.id === selectedId} onSelect={onSelect} />
      </li>
    ) : (
      <li key={r.e.id}>
        <EventButton e={r.e} tz={tz} selected={r.e.id === selectedId} onSelect={onSelectEvent} />
      </li>
    ),
  )
}

function DayList({ items, events, className, ...rest }: ListProps & { items: AgendaItem[]; events: AgendaEvent[]; className?: string }) {
  if (items.length === 0 && events.length === 0) return null
  return (
    <ul aria-label="Citas del día" className={cn('m-0 flex list-none flex-col gap-2 p-0', className)}>
      <Entries items={items} events={events} {...rest} />
    </ul>
  )
}

/** Semana en celular: lista agrupada por día. */
function WeekList({ days, items, events, ...rest }: ListProps & { days: string[]; items: AgendaItem[]; events: AgendaEvent[] }) {
  const { tz } = rest
  const byDay = days.map((d) => ({
    d,
    list: items.filter((a) => zonedParts(new Date(a.starts_at), tz).date === d),
    evs: events.filter((e) => eventMinutes(e, tz).date === d),
  }))
  return (
    <div className="flex flex-col gap-4 md:hidden">
      {items.length === 0 && <p className="m-0 text-ui text-ink-muted">No hay citas esta semana.</p>}
      {byDay
        .filter((x) => x.list.length > 0 || x.evs.length > 0)
        .map(({ d, list, evs }) => (
          <section key={d} aria-label={dayLabel(d)} className="flex flex-col gap-2">
            <h3 className="m-0 text-ui font-semibold">{dayLabel(d)}</h3>
            <ul className="m-0 flex list-none flex-col gap-2 p-0">
              <Entries items={list} events={evs} {...rest} />
            </ul>
          </section>
        ))}
    </div>
  )
}

function EventButton({ e, tz, selected, onSelect }: { e: AgendaEvent; tz: string; selected: boolean; onSelect: (id: string) => void }) {
  return (
    <button
      type="button"
      onClick={() => onSelect(e.id)}
      aria-current={selected ? 'true' : undefined}
      className={cn('flex w-full items-center gap-3 rounded-md border-l-4 border-dashed px-3 py-2.5 text-left', EVENT_BLOCK)}
    >
      <span className="w-12 shrink-0 text-ui font-semibold">{zonedParts(new Date(e.starts_at), tz).time}</span>
      <span className="flex min-w-0 grow flex-col">
        <span className="truncate text-ui font-semibold text-ink">{eventTitle(e)}</span>
        <span className="truncate text-caption text-ink-muted">{eventWho(e)}</span>
      </span>
      <span className="shrink-0 text-caption text-ink-muted">Evento</span>
    </button>
  )
}

function ItemButton({ a, tz, selected, onSelect }: { a: AgendaItem; tz: string; selected: boolean; onSelect: (id: string) => void }) {
  return (
    <button
      type="button"
      onClick={() => onSelect(a.id)}
      aria-current={selected ? 'true' : undefined}
      className={cn('flex w-full items-center gap-3 rounded-md border-l-4 px-3 py-2.5 text-left', STATUS[a.status].block)}
    >
      <span className="w-12 shrink-0 text-ui font-semibold">{zonedParts(new Date(a.starts_at), tz).time}</span>
      <span className="flex min-w-0 grow flex-col">
        <span className="truncate text-ui font-semibold text-ink">{a.patient_name}</span>
        <span className="truncate text-caption text-ink-muted">
          {a.doctor_name} · {a.chair_name}
        </span>
        {a.has_alerts && <span className="text-caption font-semibold text-error">Alertas médicas</span>}
      </span>
      <span className="shrink-0 text-caption text-ink-muted">{STATUS[a.status].label}</span>
    </button>
  )
}
