import { useCallback, useEffect, useId, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { LoadError } from '@/components/feedback/LoadError'
import { Alert } from '@/components/ui/Alert'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { Checkbox } from '@/components/ui/Checkbox'
import { EmptyState } from '@/components/ui/EmptyState'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { Skeleton } from '@/components/ui/Skeleton'
import { listAppointments, type AgendaItem } from '@/data/agenda'
import { fetchTreatments, type Treatment } from '@/data/catalog'
import {
  addEvolutionAddendum,
  discardEvolutionNote,
  fetchEvolutionNotes,
  saveEvolutionNote,
  signEvolutionNote,
  type EvolutionNote,
  type NotePlanItem,
  type NotesPage,
} from '@/data/evolutionNotes'
import { DEFAULT_TZ, dayLabel, STATUS, zonedParts } from '@/lib/agenda'
import { VITALS } from '@/lib/clinicalExam'
import { rpcErrorMessage } from '@/lib/errors'
import {
  cleanNote,
  DISCARD_REASONS,
  keepPending,
  MED_FIELDS,
  medLine,
  NOTE_LIMITS,
  noteProblem,
  parseTeeth,
  planItemLabel,
  signProblem,
  suggestedAppointment,
  type Medication,
  type NoteContent,
} from '@/lib/evolutionNotes'
import { shortHash } from '@/lib/signatures'
import { useWorkspace } from '@/workspace/workspace-context'

const dateTimeFmt = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })
const fmt = (iso: string) => dateTimeFmt.format(new Date(iso))
const textareaClasses = 'w-full rounded-sm border border-border bg-surface-raised p-3 text-ui text-ink placeholder:text-ink-muted focus:outline-2 focus:outline-violet'

/**
 * Pestaña «Notas de evolución» (M7-B · HC-D1, §3.17): una nota por atención. El borrador lo
 * edita solo su autor; «Firmar nota» la vuelve inmutable y las correcciones van como adenda.
 */
export function EvolutionNotesTab({ patientId, canWrite }: { patientId: string; canWrite: boolean }) {
  const [page, setPage] = useState<NotesPage | null>(null)
  const [failed, setFailed] = useState<'denied' | 'error' | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [more, setMore] = useState(false)
  const [editing, setEditing] = useState<EvolutionNote | 'new' | null>(null)
  const [notice, setNotice] = useState<{ text: string; nextVisit: boolean } | null>(null)
  const reload = useCallback(() => setAttempt((n) => n + 1), [])

  useEffect(() => {
    let live = true
    fetchEvolutionNotes(patientId).then(
      (p) => {
        if (!live) return
        setFailed(null)
        setPage(p)
      },
      (e: { code?: string }) => live && setFailed(e?.code === '42501' ? 'denied' : 'error'),
    )
    return () => {
      live = false
    }
  }, [patientId, attempt])

  if (failed === 'denied') return <Alert tone="info">Las notas de evolución las ven los doctores, la dueña o el dueño y el pasante. La dueña o el dueño puede darte permiso de lectura en «Tu equipo».</Alert>
  if (failed) return <LoadError title="No pudimos abrir las notas de evolución" onRetry={reload} />
  if (!page) return <Skeleton className="h-64 w-full" label="Abriendo las notas de evolución" />

  const writable = canWrite && page.can_write
  const loadMore = async () => {
    if (!page.next_before) return
    setMore(true)
    try {
      const next = await fetchEvolutionNotes(patientId, page.next_before)
      setPage({ ...next, notes: [...page.notes, ...next.notes] })
    } catch {
      setFailed('error')
    } finally {
      setMore(false)
    }
  }
  const done = (text: string, nextVisit: boolean) => {
    setEditing(null)
    setNotice({ text, nextVisit })
    reload()
  }

  return (
    <div className="flex flex-col gap-4">
      {notice && (
        <Alert tone="success">
          {notice.text}{' '}
          {notice.nextVisit && (
            <Link to={`/agenda/nueva?paciente=${patientId}`} className="font-semibold text-violet underline">
              Agendar la próxima cita
            </Link>
          )}
        </Alert>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="m-0 text-subtitle">Notas de evolución</h2>
        {writable && !editing && (
          <Button
            type="button"
            onClick={() => {
              setNotice(null)
              setEditing('new')
            }}
          >
            Nueva nota
          </Button>
        )}
      </div>
      {!writable && <p className="m-0 text-caption text-ink-muted">Solo lectura: escriben los doctores, la dueña o el dueño y el pasante.</p>}

      {editing && (
        <NoteForm
          patientId={patientId}
          note={editing === 'new' ? null : editing}
          pending={page.plan_pending}
          onCancel={() => setEditing(null)}
          onSaved={(signed) => done(signed ? 'Listo. Firmamos la nota; ya no se puede modificar.' : 'Guardamos el borrador de la nota.', signed)}
        />
      )}

      {page.notes.length === 0 && !editing ? (
        <EmptyState title="Aún no hay notas de evolución" description="Escribe una nota por cada atención: qué se hizo, cómo evoluciona y las indicaciones." />
      ) : (
        <ul className="m-0 flex list-none flex-col gap-3 p-0" aria-label="Notas de evolución">
          {page.notes.map((n) =>
            editing !== 'new' && editing?.id === n.id ? null : (
              <li key={n.id}>
                <NoteCard
                  note={n}
                  pending={page.plan_pending}
                  mine={n.author_member === page.me}
                  writable={writable && !editing}
                  onEdit={() => {
                    setNotice(null)
                    setEditing(n)
                  }}
                  onChanged={(text) => (text ? done(text, false) : reload())}
                />
              </li>
            ),
          )}
        </ul>
      )}
      {page.next_before && (
        <Button type="button" variant="secondary" loading={more} onClick={() => void loadMore()}>
          Ver notas anteriores
        </Button>
      )}
    </div>
  )
}

function NoteCard({
  note,
  pending,
  mine,
  writable,
  onEdit,
  onChanged,
}: {
  note: EvolutionNote
  pending: NotePlanItem[]
  mine: boolean
  writable: boolean
  onEdit: () => void
  onChanged: (text?: string) => void
}) {
  const [busy, setBusy] = useState(false)
  const [added, setAdded] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [discarding, setDiscarding] = useState(false)
  const [adding, setAdding] = useState(false)
  const c = note.content
  const signed = note.status === 'signed'
  const procedure = [note.treatment_name, c.procedimiento].filter(Boolean).join(' · ')

  const sign = async () => {
    const p = signProblem(c, note.treatment_id)
    if (p) return setError(p)
    setBusy(true)
    setError(null)
    try {
      await signEvolutionNote(note.id)
      onChanged('Listo. Firmamos la nota; ya no se puede modificar.')
    } catch (e) {
      setError(rpcErrorMessage(e as { code?: string }, { invalid: c.plan?.length ? PLAN_STALE : 'Revisa la nota antes de firmarla.' }))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card as="article" aria-label={`Nota del ${fmt(note.attended_at)}`} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-col">
          <span className="text-ui font-semibold text-ink">{fmt(note.attended_at)}</span>
          <span className="text-caption text-ink-muted">
            {note.author ?? 'Sin nombre'}
            {note.appointment_starts_at ? ` · Cita del ${fmt(note.appointment_starts_at)}` : ' · Sin cita'}
          </span>
        </div>
        {signed ? <Badge tone="success">Firmada</Badge> : <Badge tone="warning">Borrador</Badge>}
      </div>

      <dl className="m-0 grid gap-2 text-ui">
        <Item label="Procedimiento" value={procedure || 'Sin procedimiento'} />
        {c.piezas?.length ? <Item label="Piezas" value={c.piezas.join(', ')} /> : null}
        {c.evolucion && <Item label="Evolución clínica" value={c.evolucion} />}
        {c.vitales && Object.keys(c.vitales).length > 0 && (
          <Item
            label="Signos vitales"
            value={VITALS.filter((v) => c.vitales?.[v.key] != null)
              .map((v) => `${v.label}: ${c.vitales?.[v.key]} ${v.unit}`)
              .join(' · ')}
          />
        )}
        {!signed && c.plan?.length ? (
          <ListItem
            label="Plan que se marca como realizado al firmar"
            items={c.plan.map((id) => {
              const p = pending.find((x) => x.id === id)
              return p ? planItemLabel(p) : 'Un tratamiento que ya no está pendiente (edita la nota)'
            })}
          />
        ) : null}
        {signed && note.plan_done.length ? (
          <ListItem
            label="Plan realizado"
            items={note.plan_done.map(
              (p) =>
                planItemLabel(p) +
                (p.status === 'reopened' ? ` · Reabierto${p.reopened_by ? ` por ${p.reopened_by}` : ''}${p.reopened_at ? ` el ${fmt(p.reopened_at)}` : ''}${p.reopen_reason ? `: ${p.reopen_reason}` : ''}` : ''),
            )}
          />
        ) : null}
        {c.diagnostico && <Item label="Diagnóstico" value={c.diagnostico} />}
        {c.pronostico && <Item label="Pronóstico" value={c.pronostico} />}
        {c.indicaciones && <Item label="Indicaciones" value={c.indicaciones} />}
        {c.medicamentos?.length ? (
          <div>
            <dt className="text-caption font-semibold text-ink-muted">Medicamentos</dt>
            <dd className="m-0">
              <ul className="m-0 pl-5">
                {c.medicamentos.map((m, i) => (
                  <li key={i}>{medLine(m)}</li>
                ))}
              </ul>
            </dd>
          </div>
        ) : null}
      </dl>

      {signed && note.signed_at && (
        <p className="m-0 text-caption text-ink-muted">
          Firmó {note.signer_name}
          {note.signer_license ? ` · Cédula profesional ${note.signer_license}` : ''} · {fmt(note.signed_at)}
          {note.content_sha256 ? ` · Huella ${shortHash(note.content_sha256)}` : ''}
        </p>
      )}

      {note.addenda.length > 0 && (
        <section aria-label="Adendas" className="flex flex-col gap-2 border-l-2 border-violet pl-3">
          {note.addenda.map((a) => (
            <div key={a.id}>
              <p className="m-0 text-caption font-semibold text-ink-muted">
                Adenda · {a.author ?? 'Sin nombre'} · {fmt(a.created_at)}
              </p>
              <p className="m-0 whitespace-pre-line text-ui">{a.body}</p>
            </div>
          ))}
        </section>
      )}

      {error && <Alert tone="error">{error}</Alert>}
      {!signed && !mine && <p className="m-0 text-caption text-ink-muted">Borrador de {note.author ?? 'otra persona'}: solo su autor lo edita y lo firma.</p>}

      {writable && !signed && mine && !discarding && (
        <div className="flex flex-wrap gap-2">
          <Button type="button" loading={busy} onClick={() => void sign()}>
            Firmar nota
          </Button>
          <Button type="button" variant="secondary" onClick={onEdit}>
            Editar
          </Button>
          <Button type="button" variant="ghost" onClick={() => setDiscarding(true)}>
            Descartar
          </Button>
        </div>
      )}
      {discarding && <DiscardForm noteId={note.id} onCancel={() => setDiscarding(false)} onDone={() => onChanged('Descartamos el borrador. Queda en el historial con su motivo.')} />}

      {writable && signed && !adding && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <Button type="button" variant="secondary" onClick={() => {
              setAdded(false)
              setAdding(true)
            }}
          >
            Agregar adenda
          </Button>
          <span className="text-caption text-ink-muted">¿Un error o falta algo? Escríbelo en una adenda: queda debajo de la nota con tu nombre, fecha y hora, y la nota original no cambia.</span>
        </div>
      )}
      {adding && (
        <AddendumForm
          noteId={note.id}
          onCancel={() => setAdding(false)}
          onDone={() => {
            setAdding(false)
            setAdded(true)
            onChanged()
          }}
        />
      )}
      {added && !adding && <Alert tone="success">Guardamos la adenda. Queda debajo de la nota con tu nombre, fecha y hora.</Alert>}
    </Card>
  )
}

const PLAN_STALE = 'Parte del plan que elegiste ya no está pendiente (otra nota lo realizó o se quitó del odontograma). Edita la nota y vuelve a elegir.'

function ListItem({ label, items }: { label: string; items: string[] }) {
  return (
    <div>
      <dt className="text-caption font-semibold text-ink-muted">{label}</dt>
      <dd className="m-0">
        <ul className="m-0 pl-5">
          {items.map((x, i) => (
            <li key={i}>{x}</li>
          ))}
        </ul>
      </dd>
    </div>
  )
}

function Item({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-caption font-semibold text-ink-muted">{label}</dt>
      <dd className="m-0 whitespace-pre-line">{value}</dd>
    </div>
  )
}

function TextArea({ label, value, onChange, max, rows = 3, hint }: { label: string; value: string; onChange: (v: string) => void; max: number; rows?: number; hint?: string }) {
  const id = useId()
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-ui font-medium text-ink">
        {label}
      </label>
      <textarea id={id} rows={rows} maxLength={max} value={value} onChange={(e) => onChange(e.target.value)} className={textareaClasses} />
      {hint && <span className="text-caption text-ink-muted">{hint}</span>}
    </div>
  )
}

function DiscardForm({ noteId, onCancel, onDone }: { noteId: string; onCancel: () => void; onDone: () => void }) {
  const [reason, setReason] = useState<string>(DISCARD_REASONS[0])
  const [other, setOther] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const r = reason === 'otro' ? other.trim() : reason
    if (!r) return setError('Escribe por qué se descarta.')
    setBusy(true)
    try {
      await discardEvolutionNote(noteId, r)
      onDone()
    } catch (err) {
      setError(rpcErrorMessage(err as { code?: string }))
      setBusy(false)
    }
  }
  return (
    <form onSubmit={(e) => void submit(e)} aria-label="Descartar borrador" className="flex flex-col gap-2">
      <Select label="¿Por qué se descarta?" value={reason} onChange={(e) => setReason(e.target.value)} options={[...DISCARD_REASONS.map((r) => ({ value: r, label: r })), { value: 'otro', label: 'Otro motivo' }]} />
      {reason === 'otro' && <Input label="Motivo" value={other} maxLength={300} onChange={(e) => setOther(e.target.value)} />}
      {error && <Alert tone="error">{error}</Alert>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="danger" loading={busy}>
          Descartar borrador
        </Button>
        <Button type="button" variant="ghost" onClick={onCancel}>
          Cancelar
        </Button>
      </div>
    </form>
  )
}

function AddendumForm({ noteId, onCancel, onDone }: { noteId: string; onCancel: () => void; onDone: () => void }) {
  const [body, setBody] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!body.trim()) return setError('Escribe la adenda.')
    setBusy(true)
    try {
      await addEvolutionAddendum(noteId, body.trim())
      onDone()
    } catch (err) {
      setError(rpcErrorMessage(err as { code?: string }))
      setBusy(false)
    }
  }
  return (
    <form onSubmit={(e) => void submit(e)} aria-label="Nueva adenda" className="flex flex-col gap-2">
      <TextArea label="Adenda" value={body} onChange={setBody} max={NOTE_LIMITS.addendum} hint="Queda con tu nombre, la fecha y la hora. No se modifica." />
      {error && <Alert tone="error">{error}</Alert>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" loading={busy}>
          Guardar adenda
        </Button>
        <Button type="button" variant="ghost" onClick={onCancel}>
          Cancelar
        </Button>
      </div>
    </form>
  )
}

/** Citas del paciente del último año y el próximo mes (la base acepta hasta 400 días por consulta). */
function useNoteOptions(patientId: string) {
  const { active, branches } = useWorkspace()
  const [appointments, setAppointments] = useState<AgendaItem[]>([])
  const [treatments, setTreatments] = useState<Treatment[]>([])
  const [now] = useState(() => new Date())
  const tenantId = active?.tenant.id
  useEffect(() => {
    let live = true
    const from = new Date(now.getTime() - 365 * 86_400_000).toISOString()
    const to = new Date(now.getTime() + 30 * 86_400_000).toISOString()
    listAppointments({ from, to, patientId }).then(
      (a) => live && setAppointments(a.filter((x) => x.status !== 'cancelada').reverse()),
      () => undefined,
    )
    if (tenantId)
      fetchTreatments(tenantId).then(
        (t) => live && setTreatments(t.filter((x) => x.is_active)),
        () => undefined,
      )
    return () => {
      live = false
    }
  }, [patientId, tenantId, now])
  const tzOf = (a: AgendaItem) => branches.find((b) => b.id === a.branch_id)?.timezone ?? DEFAULT_TZ
  const today = zonedParts(now, branches[0]?.timezone ?? DEFAULT_TZ).date
  const suggested = suggestedAppointment(appointments, now, (a) => zonedParts(new Date(a.starts_at), tzOf(a)).date, today)
  const label = (a: AgendaItem) => {
    const p = zonedParts(new Date(a.starts_at), tzOf(a))
    return `${dayLabel(p.date)} · ${p.time} · ${STATUS[a.status as keyof typeof STATUS]?.label ?? a.status}`
  }
  return { appointments, treatments, suggested, label }
}

function NoteForm({
  patientId,
  note,
  pending,
  onCancel,
  onSaved,
}: {
  patientId: string
  note: EvolutionNote | null
  pending: NotePlanItem[]
  onCancel: () => void
  onSaved: (signed: boolean) => void
}) {
  const opts = useNoteOptions(patientId)
  const init = note?.content ?? {}
  // HC-D2a: lo elegido del plan que sigue pendiente (lo que ya no, se quita y se avisa).
  const [kept] = useState(() => keepPending(init.plan, pending.map((p) => p.id)))
  const [content, setContent] = useState<NoteContent>({ ...init, plan: kept.plan })
  const [teethText, setTeethText] = useState((init.piezas ?? []).join(', '))
  // Cita: la de la nota; en una nota nueva, la sugerida (en cuanto llegan las citas).
  const [appointment, setAppointment] = useState<string | null | undefined>(note ? note.appointment_id : undefined)
  const [treatment, setTreatment] = useState<string>(note?.treatment_id ?? '')
  const [showVitals, setShowVitals] = useState(Boolean(init.vitales && Object.keys(init.vitales).length))
  const [busy, setBusy] = useState<'save' | 'sign' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const appointmentValue = appointment === undefined ? (opts.suggested?.id ?? '') : (appointment ?? '')
  const set = <K extends keyof NoteContent>(k: K, v: NoteContent[K]) => setContent((c) => ({ ...c, [k]: v }))
  const meds = content.medicamentos ?? []
  const setMed = (i: number, m: Medication) => set('medicamentos', meds.map((x, j) => (j === i ? m : x)))

  const submit = async (sign: boolean) => {
    const teeth = parseTeeth(teethText)
    if (teeth.error) return setError(teeth.error)
    const clean = cleanNote({ ...content, piezas: teeth.teeth })
    const problem = noteProblem(clean) ?? (sign ? signProblem(clean, treatment || null) : null)
    if (problem) return setError(problem)
    setError(null)
    setBusy(sign ? 'sign' : 'save')
    try {
      const id = await saveEvolutionNote(patientId, clean, { noteId: note?.id ?? null, appointmentId: appointmentValue || null, treatmentId: treatment || null })
      if (sign) await signEvolutionNote(id)
      onSaved(sign)
    } catch (e) {
      setError(rpcErrorMessage(e as { code?: string }, { invalid: clean.plan?.length ? PLAN_STALE : 'Revisa la nota.' }))
      setBusy(null)
    }
  }

  return (
    <Card as="section" aria-label={note ? 'Editar nota' : 'Nueva nota'} className="flex flex-col gap-4">
      <h3 className="m-0 text-subtitle">{note ? 'Editar borrador' : 'Nueva nota'}</h3>
      <p className="m-0 text-caption text-ink-muted">La fecha, la hora y tu nombre se ponen solos. Al firmar, la nota ya no se modifica.</p>
      <div className="grid gap-3 md:grid-cols-2">
        <Select
          label="Cita"
          value={appointmentValue}
          onChange={(e) => setAppointment(e.target.value || null)}
          options={[{ value: '', label: 'Sin cita (urgencia o atención no agendada)' }, ...opts.appointments.map((a) => ({ value: a.id, label: opts.label(a) }))]}
          hint={opts.suggested && appointmentValue === opts.suggested.id ? 'Sugerimos la cita de hoy.' : undefined}
        />
        <Select
          label="Tratamiento del catálogo (opcional)"
          value={treatment}
          onChange={(e) => setTreatment(e.target.value)}
          options={[{ value: '', label: 'Sin tratamiento del catálogo' }, ...opts.treatments.map((t) => ({ value: t.id, label: t.name }))]}
        />
        <Input label="Procedimiento realizado" value={content.procedimiento ?? ''} maxLength={NOTE_LIMITS.procedure} onChange={(e) => set('procedimiento', e.target.value)} />
        <Input label="Piezas" hint="Números FDI separados por coma, por ejemplo 46, 47" value={teethText} onChange={(e) => setTeethText(e.target.value)} />
      </div>
      <TextArea label="Evolución clínica" value={content.evolucion ?? ''} onChange={(v) => set('evolucion', v)} max={NOTE_LIMITS.evolution} rows={4} />

      {(pending.length > 0 || kept.dropped > 0) && (
        <fieldset className="m-0 flex flex-col gap-1 border-0 p-0">
          <legend className="mb-1 text-ui font-medium text-ink">Plan del odontograma que hiciste en esta atención</legend>
          <span className="text-caption text-ink-muted">Lo que marques pasa a «realizado» en el odontograma cuando firmes la nota.</span>
          {kept.dropped > 0 && (
            <Alert tone="warning">
              {kept.dropped === 1 ? 'Un tratamiento que habías elegido ya no está pendiente' : `${kept.dropped} tratamientos que habías elegido ya no están pendientes`} (otra nota lo realizó o se quitó del odontograma). Lo quitamos de la nota.
            </Alert>
          )}
          {pending.map((p) => (
            <Checkbox
              key={p.id}
              label={planItemLabel(p)}
              checked={(content.plan ?? []).includes(p.id)}
              onChange={(e) => set('plan', e.target.checked ? [...(content.plan ?? []), p.id] : (content.plan ?? []).filter((x) => x !== p.id))}
            />
          ))}
        </fieldset>
      )}

      <div className="flex flex-col gap-2">
        <button type="button" aria-expanded={showVitals} className="self-start text-ui font-semibold text-violet" onClick={() => setShowVitals((s) => !s)}>
          {showVitals ? 'Ocultar signos vitales' : 'Agregar signos vitales (opcional)'}
        </button>
        {showVitals && (
          <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3">
            {VITALS.map((v) => (
              <Input
                key={v.key}
                type="number"
                inputMode="decimal"
                label={`${v.label} (${v.unit})`}
                min={v.min}
                max={v.max}
                step={v.step}
                value={content.vitales?.[v.key] ?? ''}
                onChange={(e) => set('vitales', { ...(content.vitales ?? {}), [v.key]: e.target.value === '' ? null : Number(e.target.value) })}
              />
            ))}
          </div>
        )}
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <TextArea label="Cambios en el diagnóstico (si los hay)" value={content.diagnostico ?? ''} onChange={(v) => set('diagnostico', v)} max={NOTE_LIMITS.diagnosis} rows={2} />
        <TextArea label="Cambios en el pronóstico (si los hay)" value={content.pronostico ?? ''} onChange={(v) => set('pronostico', v)} max={NOTE_LIMITS.prognosis} rows={2} />
      </div>
      <TextArea label="Indicaciones" value={content.indicaciones ?? ''} onChange={(v) => set('indicaciones', v)} max={NOTE_LIMITS.instructions} />

      <fieldset className="m-0 flex flex-col gap-3 border-0 p-0">
        <legend className="mb-2 text-ui font-medium text-ink">Medicamentos</legend>
        {meds.map((m, i) => (
          <div key={i} className="grid gap-2 rounded-sm border border-border p-3 sm:grid-cols-2 md:grid-cols-5">
            <Input label={`Medicamento ${i + 1}`} value={m.nombre} maxLength={NOTE_LIMITS.medName} onChange={(e) => setMed(i, { ...m, nombre: e.target.value })} />
            {MED_FIELDS.map((f) => (
              <Input
                key={f.key}
                label={f.label}
                placeholder={f.placeholder}
                value={m[f.key] ?? ''}
                maxLength={NOTE_LIMITS.medField}
                onChange={(e) => setMed(i, { ...m, [f.key]: e.target.value })}
              />
            ))}
            <div className="sm:col-span-2 md:col-span-5">
              <Button type="button" variant="ghost" size="sm" onClick={() => set('medicamentos', meds.filter((_, j) => j !== i))}>
                Quitar medicamento {i + 1}
              </Button>
            </div>
          </div>
        ))}
        {meds.length < NOTE_LIMITS.meds && (
          <div>
            <Button type="button" variant="secondary" size="sm" onClick={() => set('medicamentos', [...meds, { nombre: '' }])}>
              Agregar medicamento
            </Button>
          </div>
        )}
      </fieldset>

      {error && <Alert tone="error">{error}</Alert>}
      <div className="flex flex-wrap gap-2">
        <Button type="button" loading={busy === 'sign'} disabled={busy !== null} onClick={() => void submit(true)}>
          Guardar y firmar
        </Button>
        <Button type="button" variant="secondary" loading={busy === 'save'} disabled={busy !== null} onClick={() => void submit(false)}>
          Guardar borrador
        </Button>
        <Button type="button" variant="ghost" onClick={onCancel} disabled={busy !== null}>
          Cancelar
        </Button>
      </div>
    </Card>
  )
}
