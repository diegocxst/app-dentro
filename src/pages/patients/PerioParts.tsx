/**
 * Periodonto simplificado (M7-B · HC-C2b, decisiones del 2026-12-08): sondaje máximo, sangrado
 * y movilidad por pieza. Se captura en el panel de la pieza o en la tabla rápida; cada
 * captura es una versión nueva (nunca se sobrescribe).
 */
import { useState } from 'react'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { Checkbox } from '@/components/ui/Checkbox'
import { Select } from '@/components/ui/Select'
import { recordPerio } from '@/data/odontogram'
import { cn } from '@/lib/cn'
import { rpcErrorMessage } from '@/lib/errors'
import { MOBILITY_LABELS, PROBING_MAX_MM, perioFlag, perioText, toothName, type PerioEntry, type PerioEvent, type PerioInput } from '@/lib/odontogram'

const dateTimeFmt = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })
const PROBING_OPTIONS = Array.from({ length: PROBING_MAX_MM + 1 }, (_, i) => ({ value: String(i), label: `${i} mm` }))
const MOBILITY_OPTIONS = MOBILITY_LABELS.map((l, i) => ({ value: String(i), label: l }))

/** Sección «Periodonto» del panel de la pieza: lo vigente, capturar (si puede) y su historial. */
export function PerioToothSection({
  patientId,
  tooth,
  current,
  history,
  editable,
  onSaved,
}: {
  patientId: string
  tooth: number
  current: PerioEntry | undefined
  history: PerioEvent[]
  editable: boolean
  onSaved: () => void
}) {
  const [probing, setProbing] = useState(current ? String(current.probing_max_mm) : '')
  const [bleeding, setBleeding] = useState(current?.bleeding ?? false)
  const [mobility, setMobility] = useState(String(current?.mobility ?? 0))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const save = async () => {
    if (probing === '') return setError('Elige el sondaje máximo.')
    setBusy(true)
    setError(null)
    try {
      await recordPerio(patientId, [{ tooth, probing_max_mm: Number(probing), bleeding, mobility: Number(mobility) }])
      onSaved()
    } catch (e) {
      setError(rpcErrorMessage(e as { code?: string }, { invalid: 'Revisa el periodonto.' }))
      setBusy(false)
    }
  }
  return (
    <section aria-label={`Periodonto de la pieza ${tooth}`} className="flex flex-col gap-2 border-t border-border pt-2">
      <span className="text-caption font-semibold text-ink-muted">Periodonto (simplificado)</span>
      {current ? (
        <span className={cn('text-ui', perioFlag(current) ? 'font-semibold text-error' : 'text-ink')}>
          {perioText(current)}
          <span className="font-normal text-ink-muted">
            {' '}
            · {dateTimeFmt.format(new Date(current.recorded_at))}
            {current.recorded_by ? ` · ${current.recorded_by}` : ''}
          </span>
        </span>
      ) : (
        <span className="text-caption text-ink-muted">Sin capturar.</span>
      )}
      {editable && (
        <>
          <div className="grid grid-cols-2 gap-2">
            <Select label="Sondaje máx." placeholder="Elige" options={PROBING_OPTIONS} value={probing} onChange={(e) => setProbing(e.target.value)} />
            <Select label="Movilidad" options={MOBILITY_OPTIONS} value={mobility} onChange={(e) => setMobility(e.target.value)} />
          </div>
          <Checkbox label="Sangrado al sondaje" checked={bleeding} onChange={(e) => setBleeding(e.target.checked)} />
          {error && <Alert tone="error">{error}</Alert>}
          <Button variant="secondary" size="sm" className="self-start" loading={busy} onClick={() => void save()}>
            Guardar periodonto
          </Button>
        </>
      )}
      {history.length > 1 && (
        <ul aria-label={`Capturas del periodonto de la pieza ${tooth}`} className="m-0 flex list-none flex-col gap-0.5 p-0">
          {history.slice(0, 10).map((h) => (
            <li key={h.id} className="text-caption">
              {perioText(h)}
              <span className="text-ink-muted">
                {' '}
                · {dateTimeFmt.format(new Date(h.recorded_at))}
                {h.recorded_by ? ` · ${h.recorded_by}` : ''}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

type Row = { probing: string; bleeding: boolean; mobility: string }
const rowOf = (e: PerioEntry | undefined): Row => (e ? { probing: String(e.probing_max_mm), bleeding: e.bleeding, mobility: String(e.mobility) } : { probing: '', bleeding: false, mobility: '0' })
const sameRow = (a: Row, b: Row) => a.probing === b.probing && a.bleeding === b.bleeding && a.mobility === b.mobility

/**
 * Tabla rápida: todas las piezas de la dentición a la vista para capturar la boca completa y
 * guardar una sola vez. Solo se mandan las piezas que cambiaron (cada una, una versión nueva).
 */
export function PerioTable({ patientId, teeth, perio, onSaved }: { patientId: string; teeth: number[]; perio: PerioEntry[]; onSaved: () => void }) {
  const byTooth = new Map(perio.map((e) => [e.tooth, e]))
  const [open, setOpen] = useState(false)
  const [rows, setRows] = useState<Record<number, Row>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const rowFor = (t: number) => rows[t] ?? rowOf(byTooth.get(t))
  const set = (t: number, patch: Partial<Row>) => setRows((r) => ({ ...r, [t]: { ...rowFor(t), ...patch } }))
  const changed: PerioInput[] = teeth.flatMap((t) => {
    const r = rows[t]
    if (!r || r.probing === '' || sameRow(r, rowOf(byTooth.get(t)))) return []
    return [{ tooth: t, probing_max_mm: Number(r.probing), bleeding: r.bleeding, mobility: Number(r.mobility) }]
  })
  const incomplete = teeth.some((t) => {
    const r = rows[t]
    return r && r.probing === '' && (r.bleeding || r.mobility !== '0')
  })
  const save = async () => {
    setError(null)
    if (incomplete) return setError('Elige el sondaje máximo de cada pieza que capturaste.')
    if (changed.length === 0) return setError('No hay cambios que guardar.')
    setBusy(true)
    try {
      await recordPerio(patientId, changed)
      setRows({})
      onSaved()
    } catch (e) {
      setError(rpcErrorMessage(e as { code?: string }, { invalid: 'Revisa el periodonto.' }))
    } finally {
      setBusy(false)
    }
  }
  const cell = 'h-9 rounded-sm border border-border bg-surface-raised px-2 text-ui text-ink'
  return (
    <Card as="section" aria-labelledby="perio-tabla" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="perio-tabla" className="m-0 text-subtitle">
          Periodonto
        </h2>
        <Button variant="secondary" size="sm" aria-expanded={open} onClick={() => setOpen((x) => !x)}>
          {open ? 'Cerrar la tabla' : 'Capturar boca completa'}
        </Button>
      </div>
      {open && (
        <>
          <p className="m-0 text-caption text-ink-muted">Llena las piezas que revisaste y guarda una vez. Cada captura queda con fecha y nombre; lo anterior no se borra.</p>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[420px] border-collapse text-ui">
              <thead>
                <tr className="text-left text-caption text-ink-muted">
                  <th className="py-1 pr-2 font-semibold">Pieza</th>
                  <th className="py-1 pr-2 font-semibold">Sondaje máx.</th>
                  <th className="py-1 pr-2 font-semibold">Sangrado</th>
                  <th className="py-1 pr-2 font-semibold">Movilidad</th>
                </tr>
              </thead>
              <tbody>
                {teeth.map((t) => {
                  const r = rowFor(t)
                  return (
                    <tr key={t} className={cn('border-t border-border', rows[t] && !sameRow(r, rowOf(byTooth.get(t))) && 'bg-lavender/40')}>
                      <th scope="row" className="py-1 pr-2 text-left font-semibold" title={toothName(t)}>
                        {t}
                      </th>
                      <td className="py-1 pr-2">
                        <select aria-label={`Sondaje de la pieza ${t}`} className={cell} value={r.probing} onChange={(e) => set(t, { probing: e.target.value })}>
                          <option value="">—</option>
                          {PROBING_OPTIONS.map((o) => (
                            <option key={o.value} value={o.value}>
                              {o.label}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-1 pr-2">
                        <input type="checkbox" aria-label={`Sangrado de la pieza ${t}`} className="size-5 accent-violet" checked={r.bleeding} onChange={(e) => set(t, { bleeding: e.target.checked })} />
                      </td>
                      <td className="py-1 pr-2">
                        <select aria-label={`Movilidad de la pieza ${t}`} className={cell} value={r.mobility} onChange={(e) => set(t, { mobility: e.target.value })}>
                          {MOBILITY_OPTIONS.map((o) => (
                            <option key={o.value} value={o.value}>
                              {o.label}
                            </option>
                          ))}
                        </select>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          {error && <Alert tone="error">{error}</Alert>}
          <Button className="self-start" loading={busy} onClick={() => void save()}>
            {changed.length ? `Guardar periodonto (${changed.length} ${changed.length === 1 ? 'pieza' : 'piezas'})` : 'Guardar periodonto'}
          </Button>
        </>
      )}
    </Card>
  )
}
