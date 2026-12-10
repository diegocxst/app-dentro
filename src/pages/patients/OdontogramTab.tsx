import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { LoadError } from '@/components/feedback/LoadError'
import { SurfaceCircle, ToothSilhouette } from '@/components/odontogram/ToothChart'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { Skeleton } from '@/components/ui/Skeleton'
import { fetchOdontogram, recordMarks, reopenMark, voidMark, type Odontogram } from '@/data/odontogram'
import { listPatientQuotes, type Quote } from '@/data/quotes'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { seesMoney } from '@/lib/access'
import { cn } from '@/lib/cn'
import { rpcErrorMessage } from '@/lib/errors'
import {
  archesFor,
  endOfLocalDay,
  isDone,
  isTemporary,
  perioFlag,
  perioSummary,
  perioText,
  CONDITIONS,
  REOPEN_REASONS,
  LAYER_LABEL,
  SURFACE_NAMES,
  TOOLS,
  toothName,
  toothState,
  VOID_REASONS,
  type Condition,
  type Dentition,
  type Layer,
  type OdontogramMark,
  type Surface,
} from '@/lib/odontogram'
import { canAddPlan, planGroups, planPlace, todayIso } from '@/lib/odontogramPlan'
import { folioLabel } from '@/lib/quotes'
import { useWorkspace } from '@/workspace/workspace-context'
import { PerioTable, PerioToothSection } from './PerioParts'

const dateTimeFmt = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })
const dayFmt = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short', year: 'numeric' })
type Tool = Condition | 'quitar'
const DONE_HINT = 'Eso ya se realizó (lo marcó una nota firmada). Si fue un error, usa «Reabrir» en el panel de la pieza.'

/**
 * Odontograma (M7-B · HC-C1): hallazgos y plan por pieza y superficie (FDI). Marcan los
 * doctores, la dueña y el pasante; recepción y administración lo ven. En el celular también se
 * marca (cambio a O3 del 2026-12-08): se toca la pieza y se marca en el círculo grande del panel,
 * para no marcar sin querer al desplazar las arcadas. Quitar una marca la anula con motivo y
 * queda en el historial.
 */
export function OdontogramTab({ patientId, canWrite }: { patientId: string; canWrite: boolean }) {
  const [data, setData] = useState<Odontogram | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const reload = useCallback(() => setAttempt((n) => n + 1), [])
  const wide = useMediaQuery('(min-width: 768px)')
  const [dentition, setDentition] = useState<Dentition>('permanente')
  const [layer, setLayer] = useState<Layer>('finding')
  const [tool, setTool] = useState<Tool>('caries')
  const [selected, setSelected] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [voiding, setVoiding] = useState<OdontogramMark | null>(null)
  // HC-C2b: «Ver al» un día con cambios (null = hoy). Un día pasado es solo lectura.
  const [viewDay, setViewDay] = useState<string | null>(null)

  useEffect(() => {
    let current = true
    fetchOdontogram(patientId, viewDay ? endOfLocalDay(viewDay) : null).then(
      (d) => {
        if (!current) return
        setFailed(false)
        setData(d)
        // Con temporales registradas, se abre en mixta.
        if (d.current.some((m) => isTemporary(m.tooth))) setDentition((x) => (x === 'permanente' ? 'mixta' : x))
      },
      () => current && setFailed(true),
    )
    return () => {
      current = false
    }
  }, [patientId, attempt, viewDay])

  if (failed) return <LoadError title="No pudimos abrir el odontograma" onRetry={reload} />
  if (!data) return <Skeleton className="h-80 w-full" label="Abriendo el odontograma" />
  const past = viewDay !== null
  const editable = data.can_mark && canWrite && !past
  const perioByTooth = new Map(data.perio.map((e) => [e.tooth, e]))
  const summary = perioSummary(data.perio)
  const dayLabel = (d: string) => `${dayFmt.format(new Date(`${d}T12:00:00`))}${d === data.first_day ? ' · inicial' : ''}`

  const record = async (tooth: number, surface: Surface | null, condition: Condition) => {
    setBusy(true)
    setError(null)
    try {
      await recordMarks(patientId, [{ tooth, surface, condition, layer: condition === 'sano' ? 'finding' : layer }])
      reload()
    } catch (e) {
      setError(rpcErrorMessage(e as { code?: string }, { invalid: 'Esa marca no aplica a esta pieza.' }))
    } finally {
      setBusy(false)
    }
  }

  const onSurface = (tooth: number, s: Surface) => {
    setSelected(tooth)
    if (!editable || busy) return
    const st = toothState(data.current, tooth)
    setError(null)
    // HC-D2a: lo realizado (por una nota firmada) no se quita: se reabre desde el panel.
    const ask = (m: OdontogramMark) => (isDone(m) ? setError(DONE_HINT) : setVoiding(m))
    if (tool === 'quitar') {
      const m = st.surfaces[s]?.[layer] ?? st.whole[layer]
      if (m) ask(m)
      return
    }
    // Tocar otra vez con la misma herramienta quita la marca (con motivo); no se repite.
    const same = CONDITIONS[tool].kind === 'surface' ? st.surfaces[s]?.[layer] : st.whole[layer]
    if (same?.condition === tool) {
      ask(same)
      return
    }
    void record(tooth, CONDITIONS[tool].kind === 'surface' ? s : null, tool)
  }

  return (
    <div className="flex flex-col gap-4">
      {past && viewDay && (
        <Alert tone="info" title={`Así estaba el ${dayLabel(viewDay).replace(' · inicial', '')}${viewDay === data.first_day ? ' (odontograma inicial)' : ' (seguimiento)'}`}>
          <span>Solo lectura: para marcar o capturar, vuelve a hoy. </span>
          <button type="button" className="font-semibold text-violet underline" onClick={() => setViewDay(null)}>
            Volver a hoy
          </button>
        </Alert>
      )}
      {!wide && editable && <Alert tone="info">En el celular, elige la herramienta, toca la pieza y marca en el círculo grande de abajo.</Alert>}
      {data.can_mark === false && <p className="m-0 text-caption text-ink-muted">Lo marcan los doctores, la dueña o el dueño y el pasante. Tú puedes consultarlo.</p>}

      <div className="flex flex-wrap items-center gap-3">
        <div role="group" aria-label="Dentición" className="flex rounded-md border border-border bg-surface p-0.5">
          {(['permanente', 'temporal', 'mixta'] as const).map((d) => (
            <button key={d} type="button" aria-pressed={dentition === d} onClick={() => setDentition(d)}
              className={cn('min-h-9 rounded-sm px-3 text-ui', dentition === d ? 'bg-surface-raised font-semibold text-ink shadow-sm' : 'text-ink-muted')}>
              {d === 'permanente' ? 'Permanente' : d === 'temporal' ? 'Temporal' : 'Mixta'}
            </button>
          ))}
        </div>
        {data.days.length > 0 && (
          <div className="w-56">
            <Select
              label="Ver al"
              options={[{ value: '', label: 'Hoy' }, ...data.days.map((d) => ({ value: d, label: dayLabel(d) }))]}
              value={viewDay ?? ''}
              onChange={(e) => {
                setSelected(null)
                setVoiding(null)
                setViewDay(e.target.value || null)
              }}
            />
          </div>
        )}
        {editable && (
          <div role="group" aria-label="Registrar en" className="flex items-center gap-1">
            <span className="text-caption text-ink-muted">Registrar en</span>
            {(['finding', 'plan'] as const).map((l) => (
              <button key={l} type="button" aria-pressed={layer === l} onClick={() => setLayer(l)}
                className={cn('min-h-9 rounded-sm px-3 text-ui font-semibold',
                  layer === l ? (l === 'plan' ? 'border-2 border-dashed border-violet bg-lavender text-violet' : 'bg-night text-on-night') : 'border border-border bg-surface-raised text-ink-muted')}>
                {l === 'finding' ? 'Hallazgos' : 'Plan'}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1fr_320px]">
        <Card as="section" aria-label="Odontograma" className="flex min-w-0 flex-col gap-3">
          {editable && (
            <div className="flex flex-col gap-1.5">
              <span className="text-caption text-ink-muted">
                Herramienta · {layer === 'finding' ? 'registrando lo que encontraste' : 'registrando lo que vas a hacer'}. Para quitar una marca, tócala otra vez con la misma herramienta.
              </span>
              <div role="group" aria-label="Condición a marcar" className="flex flex-wrap gap-1.5">
                {[...TOOLS, 'quitar' as const].map((t) => (
                  <button key={t} type="button" aria-pressed={tool === t} onClick={() => setTool(t)}
                    className={cn('flex min-h-9 items-center gap-1.5 rounded-sm px-2.5 text-caption font-semibold', tool === t ? 'border-2 border-violet bg-lavender text-ink' : 'border border-border bg-surface-raised text-ink-muted')}>
                    <span aria-hidden="true" className="rounded-sm bg-surface px-1 text-label">{t === 'quitar' ? '–' : CONDITIONS[t].code}</span>
                    {t === 'quitar' ? 'Quitar' : CONDITIONS[t].label}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="overflow-x-auto">
            <div className="flex w-max flex-col gap-3">
              {archesFor(dentition).map((arch) => (
                <div key={arch.label} className="flex flex-col gap-1">
                  <span className="text-label tracking-[0.06em] text-ink-muted uppercase">{arch.label}</span>
                  <div className="flex">
                    {arch.teeth.map((t, i) => {
                      const st = toothState(data.current, t)
                      const whole = st.whole.finding ?? st.whole.plan
                      return (
                        // En el celular toda la pieza la selecciona (el número es el botón accesible).
                        <div key={t} className={cn('flex flex-col items-center gap-0.5 rounded-sm px-0.5 py-1', i === arch.teeth.length / 2 && 'ml-4', selected === t && 'bg-lavender ring-2 ring-violet ring-inset')}
                          style={{ flexDirection: arch.upper ? 'column' : 'column-reverse' }} {...(wide ? {} : { onClick: () => setSelected(t) })}>
                          <ToothSilhouette tooth={t} state={st} />
                          <SurfaceCircle tooth={t} state={st} size={isTemporary(t) ? 32 : 38} {...(editable && wide ? { onSurface: (s: Surface) => onSurface(t, s) } : {})} />
                          <button type="button" onClick={() => setSelected(t)} aria-label={`Ver la pieza ${t}`} className="min-h-6 text-caption font-semibold text-ink">
                            {t}
                          </button>
                          <span className={cn('min-h-4 text-[10px] font-bold', whole ? (st.whole.finding ? 'text-ink-muted' : 'text-violet') : 'text-transparent')}>
                            {whole ? CONDITIONS[whole.condition].code : '·'}
                          </span>
                          {/* Periodonto a revisar: sondaje ≥ 4 mm, sangrado o movilidad. */}
                          {(() => {
                            const pe = perioByTooth.get(t)
                            return pe && perioFlag(pe) ? (
                              <span className="flex h-2 items-center" title={`Periodonto: ${perioText(pe)}`}>
                                <span aria-hidden="true" className="size-2 rounded-full bg-error" />
                                <span className="sr-only">{`Pieza ${t}, periodonto: ${perioText(pe)}`}</span>
                              </span>
                            ) : (
                              <span aria-hidden="true" className="h-2" />
                            )
                          })()}
                        </div>
                      )
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
          <Legend />
          {summary && (
            <p className="m-0 flex items-center gap-1.5 text-caption font-semibold text-error">
              <span aria-hidden="true" className="size-2 rounded-full bg-error" />
              Periodonto: {summary}
            </p>
          )}
          {error && <Alert tone="error">{error}</Alert>}
        </Card>

        <div className="flex flex-col gap-4 self-start">
          {voiding && (
            <VoidDialog
              key={voiding.id}
              mark={voiding}
              onCancel={() => setVoiding(null)}
              onDone={() => {
                setVoiding(null)
                reload()
              }}
            />
          )}
          <ToothPanel
          key={`${selected ?? 0}-${viewDay ?? 'hoy'}-${selected !== null ? (perioByTooth.get(selected)?.recorded_at ?? '') : ''}`}
          patientId={patientId}
          onPerioSaved={reload}
          data={data}
          tooth={selected}
          editable={editable}
          busy={busy}
          compact={!wide}
          toolLabel={editable ? (tool === 'quitar' ? 'Quitar' : `${CONDITIONS[tool].label} · ${layer === 'plan' ? 'Plan' : 'Hallazgos'}`) : null}
          onSurface={(s) => selected !== null && onSurface(selected, s)}
          onHealthy={() => selected !== null && void record(selected, null, 'sano')}
          onVoid={setVoiding}
          />
        </div>
      </div>

      {editable && <PerioTable key={data.perio.map((e) => e.recorded_at).join('|')} patientId={patientId} teeth={archesFor(dentition).flatMap((a) => a.teeth)} perio={data.perio} onSaved={reload} />}
      {!past && <PlanCard patientId={patientId} current={data.current} canWrite={canWrite} />}
    </div>
  )
}

/**
 * Plan (HC-C2a): lo planeado por pieza y «Crear presupuesto con este plan», que abre un
 * presupuesto nuevo ya lleno y sin guardar. Lo que ya está en un presupuesto vigente lo dice.
 * Si el paciente tiene un presupuesto abierto (no aceptado y vigente), pregunta si lo pendiente
 * va a ese o a uno nuevo (decisión 2026-12-08).
 */
function PlanCard({ patientId, current, canWrite }: { patientId: string; current: OdontogramMark[]; canWrite: boolean }) {
  const { active } = useWorkspace()
  const navigate = useNavigate()
  // Quien hace presupuestos (el pasante no ve montos ni presupuestos).
  const canQuote = canWrite && seesMoney(active?.role)
  const pending = planGroups(current)
  const wantsOpen = canQuote && pending.length > 0
  const [open, setOpen] = useState<Quote[]>([])
  const [choosing, setChoosing] = useState(false)
  useEffect(() => {
    if (!wantsOpen) return
    let live = true
    listPatientQuotes(patientId).then(
      (list) => {
        if (!live) return
        const today = todayIso()
        setOpen(list.filter((q) => canAddPlan(q, today)))
      },
      () => undefined,
    )
    return () => {
      live = false
    }
  }, [patientId, wantsOpen])
  const planned = current.filter((m) => m.layer === 'plan' && !isDone(m))
  if (planned.length === 0) return null
  const toQuote = (quoteId: string | null) =>
    void navigate(quoteId ? `/presupuestos/${quoteId}` : `/presupuestos/nuevo?paciente=${patientId}`, { state: { plan: pending, patientId } })
  const quoted = new Map<string, { folio: number; id: string; marks: OdontogramMark[] }>()
  for (const m of planned) if (m.quote) quoted.set(m.quote.id, { ...m.quote, marks: [...(quoted.get(m.quote.id)?.marks ?? []), m] })
  return (
    <Card as="section" aria-labelledby="plan-odontograma" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="plan-odontograma" className="m-0 text-subtitle">
          Plan
        </h2>
        {wantsOpen &&
          (open.length === 0 ? (
            <Button size="sm" onClick={() => toQuote(null)}>
              Crear presupuesto con este plan
            </Button>
          ) : (
            <Button size="sm" aria-expanded={choosing} onClick={() => setChoosing((x) => !x)}>
              Pasar a presupuesto
            </Button>
          ))}
      </div>
      {wantsOpen && choosing && open.length > 0 && (
        <div role="group" aria-label="¿Dónde agregas lo pendiente del plan?" className="flex flex-col gap-2 rounded-md border-2 border-violet bg-lavender/40 p-3">
          <span className="text-ui font-semibold">¿Dónde agregas lo pendiente del plan?</span>
          <div className="flex flex-wrap gap-2">
            {open.slice(0, 3).map((q) => (
              <Button key={q.id} size="sm" variant="secondary" onClick={() => toQuote(q.id)}>
                Agregar a {folioLabel(q.folio)}
              </Button>
            ))}
            <Button size="sm" variant="ghost" onClick={() => toQuote(null)}>
              Presupuesto nuevo
            </Button>
          </div>
          <span className="text-caption text-ink-muted">Solo aparecen los presupuestos sin aceptar y vigentes.</span>
        </div>
      )}
      {pending.length > 0 ? (
        <ul aria-label="Plan sin presupuesto" className="m-0 flex list-none flex-col gap-1 p-0">
          {pending.map((g) => (
            <li key={`${g.tooth}-${g.condition}`} className="flex flex-wrap items-baseline gap-x-2 text-ui">
              <span className="font-semibold">{CONDITIONS[g.condition].label}</span>
              <span className="text-ink-muted">
                · {toothName(g.tooth)} ({planPlace(g)})
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="m-0 text-ui text-ink-muted">Todo el plan ya está en un presupuesto.</p>
      )}
      {[...quoted.values()].map((q) => (
        <p key={q.id} className="m-0 text-caption text-ink-muted">
          En presupuesto{' '}
          {canQuote ? (
            <Link to={`/presupuestos/${q.id}`} className="font-semibold text-violet">
              {folioLabel(q.folio)}
            </Link>
          ) : (
            <span className="font-semibold">{folioLabel(q.folio)}</span>
          )}
          : {q.marks.map((m) => `${CONDITIONS[m.condition].label} ${m.tooth}${m.surface ?? ''}`).join(', ')}
        </p>
      ))}
    </Card>
  )
}

function Legend() {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-caption text-ink-muted">
      <span className="flex items-center gap-1.5"><span aria-hidden="true" className="size-3 rounded-sm border border-error bg-error-soft" />Hallazgo a tratar</span>
      <span className="flex items-center gap-1.5"><span aria-hidden="true" className="size-3 rounded-sm border border-info bg-info-soft" />Trabajo existente o realizado</span>
      <span className="flex items-center gap-1.5"><span aria-hidden="true" className="size-3 rounded-sm border-2 border-dashed border-violet" />Planeado</span>
      <span>Cada marca lleva su letra: no depende solo del color.</span>
    </div>
  )
}

function ToothPanel({
  patientId,
  onPerioSaved,
  data,
  tooth,
  editable,
  busy,
  compact,
  toolLabel,
  onSurface,
  onHealthy,
  onVoid,
}: {
  patientId: string
  onPerioSaved: () => void
  data: Odontogram
  tooth: number | null
  editable: boolean
  busy: boolean
  /** Celular: al elegir una pieza, el panel (debajo de las arcadas) se lleva a la vista. */
  compact: boolean
  toolLabel: string | null
  onSurface: (s: Surface) => void
  onHealthy: () => void
  onVoid: (m: OdontogramMark) => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (compact && tooth !== null) ref.current?.scrollIntoView?.({ block: 'start', behavior: 'smooth' })
  }, [compact, tooth])
  if (tooth === null) {
    return (
      <Card as="section" aria-label="Pieza seleccionada" className="flex flex-col gap-2 self-start">
        <span className="text-label tracking-[0.06em] text-ink-muted uppercase">Pieza seleccionada</span>
        <p className="m-0 text-ui text-ink-muted">Toca el número de una pieza para ver su detalle e historial.</p>
      </Card>
    )
  }
  const st = toothState(data.current, tooth)
  const marks = data.current.filter((m) => m.tooth === tooth)
  const history = data.log.filter((e) => e.tooth === tooth).slice(0, 20)
  return (
    <div ref={ref} className="scroll-mt-24">
    <Card as="section" aria-label="Pieza seleccionada" className="flex flex-col gap-3 self-start">
      <div className="flex flex-col gap-0.5">
        <span className="text-label tracking-[0.06em] text-ink-muted uppercase">Pieza seleccionada</span>
        <h2 className="m-0 text-subtitle">
          {tooth} · {toothName(tooth)}
        </h2>
        {compact && toolLabel && <span className="text-caption font-semibold text-violet">Herramienta: {toolLabel}</span>}
      </div>
      <div className="flex items-center justify-center gap-4">
        <ToothSilhouette tooth={tooth} state={st} width={64} />
        <SurfaceCircle tooth={tooth} state={st} size={140} names {...(editable ? { onSurface } : {})} />
      </div>
      {marks.length === 0 ? (
        <p className="m-0 text-ui text-ink-muted">Sin marcas vigentes.{editable ? ' Elige una herramienta y toca una superficie.' : ''}</p>
      ) : (
        <ul aria-label={`Marcas de la pieza ${tooth}`} className="m-0 flex list-none flex-col gap-1.5 p-0">
          {marks.map((m) => (
            <li key={m.id} className="flex items-center justify-between gap-2 text-ui">
              <span className="flex min-w-0 flex-col">
                <span className="font-semibold">
                  {CONDITIONS[m.condition].label} · {m.surface ? SURFACE_NAMES[m.surface] : 'pieza completa'}
                </span>
                {/* Plan en presupuesto (violeta) y plan sin presupuesto (naranja): también lo dice el texto. */}
                {isDone(m) ? (
                  <span className="text-caption font-semibold text-ink-muted">
                    Realizado{m.done_at ? ` · ${dateTimeFmt.format(new Date(m.done_at))}` : ''}
                    {m.done_by ? ` · ${m.done_by}` : ''} · desde una nota de evolución
                  </span>
                ) : (
                  <span className={cn('text-caption', m.layer !== 'plan' ? 'text-ink-muted' : m.quote ? 'text-violet' : 'text-orange-text')}>
                    {LAYER_LABEL[m.layer]}
                    {m.layer === 'plan' ? (m.quote ? ` · En presupuesto ${folioLabel(m.quote.folio)}` : ' · Sin presupuesto') : ''} · {dateTimeFmt.format(new Date(m.recorded_at))}
                    {m.recorded_by ? ` · ${m.recorded_by}` : ''}
                  </span>
                )}
              </span>
              {editable && (
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={`${isDone(m) ? 'Reabrir' : 'Quitar'} ${CONDITIONS[m.condition].label.toLowerCase()} de la pieza ${tooth}`}
                  onClick={() => onVoid(m)}
                >
                  {isDone(m) ? 'Reabrir' : 'Quitar'}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {editable && (
        <Button variant="secondary" size="sm" className="self-start" loading={busy} onClick={onHealthy}>
          Marcar pieza como sana
        </Button>
      )}
      <PerioToothSection
        patientId={patientId}
        tooth={tooth}
        current={data.perio.find((e) => e.tooth === tooth)}
        history={data.perio_log.filter((e) => e.tooth === tooth)}
        editable={editable}
        onSaved={onPerioSaved}
      />
      <div className="flex flex-col gap-1 border-t border-border pt-2">
        <span className="text-caption font-semibold text-ink-muted">Historial de la pieza</span>
        {history.length === 0 && <span className="text-caption text-ink-muted">Sin cambios registrados.</span>}
        {history.map((e) => (
          <span key={e.id} className="text-caption">
            <span className={e.status === 'voided' ? 'text-ink-muted line-through' : undefined}>
              {e.condition === 'sano' ? 'Pieza sana' : `${CONDITIONS[e.condition].label}${e.surface ? ` ${SURFACE_NAMES[e.surface].toLowerCase()}` : ''}`} ({LAYER_LABEL[e.layer].toLowerCase()})
            </span>
            <span className="text-ink-muted">
              {' '}
              · {dateTimeFmt.format(new Date(e.recorded_at))}
              {e.recorded_by ? ` · ${e.recorded_by}` : ''}
              {e.status === 'voided' ? ` · quitada${e.void_reason ? `: ${e.void_reason}` : ''}` : ''}
              {e.done_at ? ` · realizado el ${dateTimeFmt.format(new Date(e.done_at))}${e.done_by ? ` por ${e.done_by}` : ''}` : ''}
              {e.status === 'reopened' ? ` · reabierto${e.reopened_by ? ` por ${e.reopened_by}` : ''}${e.reopen_reason ? `: ${e.reopen_reason}` : ''}` : ''}
            </span>
          </span>
        ))}
      </div>
    </Card>
    </div>
  )
}

/** Quitar una marca (anularla) o, si ya se realizó, reabrirla (HC-D2a). Las dos piden motivo. */
function VoidDialog({ mark, onCancel, onDone }: { mark: OdontogramMark; onCancel: () => void; onDone: () => void }) {
  const reopen = isDone(mark)
  const reasons: readonly string[] = reopen ? REOPEN_REASONS : VOID_REASONS
  const [reason, setReason] = useState<string>(reasons[0] ?? 'otro')
  const [other, setOther] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // Que se vea: en pantallas medianas el panel queda debajo del odontograma.
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    ref.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' })
  }, [])
  const confirm = async () => {
    const text = reason === 'otro' ? other.trim() : reason
    if (!text) return setError(reopen ? 'Escribe por qué se reabre.' : 'Escribe por qué se quita.')
    setBusy(true)
    setError(null)
    try {
      if (reopen) await reopenMark(mark.id, text)
      else await voidMark(mark.id, text)
      onDone()
    } catch (e) {
      setError(rpcErrorMessage(e as { code?: string }))
      setBusy(false)
    }
  }
  return (
    <div ref={ref} className="scroll-mt-24">
    <Card as="section" aria-label={reopen ? 'Reabrir lo realizado' : 'Quitar marca'} className="flex flex-col gap-3 border-2 border-violet">
      <h3 className="m-0 text-ui font-semibold">
        {reopen ? 'Reabrir' : 'Quitar'} {CONDITIONS[mark.condition].label.toLowerCase()} de la pieza {mark.tooth}
        {mark.surface ? ` (${SURFACE_NAMES[mark.surface].toLowerCase()})` : ''}
      </h3>
      <p className="m-0 text-caption text-ink-muted">
        {reopen
          ? 'Vuelve al plan como pendiente. Lo realizado no se borra: queda en el historial con tu nombre y el motivo, y la nota firmada no cambia.'
          : 'No se borra: queda en el historial como quitada, con el motivo.'}
      </p>
      <fieldset className="m-0 flex flex-wrap gap-4 border-0 p-0">
        <legend className="mb-1 p-0 text-ui font-medium">{reopen ? '¿Por qué se reabre?' : '¿Por qué se quita?'}</legend>
        {[...reasons, 'otro'].map((r) => (
          <label key={r} className="flex min-h-11 items-center gap-2 text-ui">
            <input type="radio" name="motivo" className="size-5 accent-violet" checked={reason === r} onChange={() => setReason(r)} />
            {r === 'otro' ? 'Otro' : r}
          </label>
        ))}
      </fieldset>
      {reason === 'otro' && <Input label="Motivo" value={other} maxLength={300} onChange={(e) => setOther(e.target.value)} />}
      {error && <Alert tone="error">{error}</Alert>}
      <div className="flex gap-2">
        <Button variant="secondary" loading={busy} onClick={() => void confirm()}>
          {reopen ? 'Reabrir' : 'Quitar marca'}
        </Button>
        <Button variant="ghost" onClick={onCancel}>
          Cancelar
        </Button>
      </div>
    </Card>
    </div>
  )
}
