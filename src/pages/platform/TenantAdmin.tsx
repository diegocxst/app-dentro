import { useState } from 'react'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { setTenantStatus, setTenantTrial, updateTenantPlan, type PlatformTenant } from '@/data/platform'
import type { TenantKind } from '@/lib/db'
import { rpcErrorMessage } from '@/lib/errors'
import { MIN_REASON, monthlyPrice, PLAN_LABEL, planChangeError, trialState } from '@/lib/plans'
import { money } from '@/lib/quotes'

type Notice = { tone: 'success' | 'error'; text: string } | null

/** yyyy-mm-dd de hoy + n días, en la hora local. */
function dateInDays(now: Date, days: number): string {
  const d = new Date(now)
  d.setDate(d.getDate() + days)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** Acciones de la plataforma sobre una clínica. Todas piden motivo (queda en la auditoría). */
export function TenantAdmin({ tenant: t, now, onChanged }: { tenant: PlatformTenant; now: Date; onChanged: () => void }) {
  const [reason, setReason] = useState('')
  const [notice, setNotice] = useState<Notice>(null)
  const [busy, setBusy] = useState(false)
  const trial = trialState(t.trial_ends_at, now)
  const [trialDate, setTrialDate] = useState(() => dateInDays(now, 15))
  const [kind, setKind] = useState<TenantKind>(t.kind)
  const [extraDoctors, setExtraDoctors] = useState(String(t.extra_doctors))
  const [extraBranches, setExtraBranches] = useState(String(t.extra_branches))

  const reasonOk = reason.trim().length >= MIN_REASON
  const doctors = Number(extraDoctors)
  const branches = kind === 'clinic' ? Number(extraBranches) : 0
  const planError = planChangeError(kind, doctors, branches)

  const run = async (fn: () => Promise<void>, done: string) => {
    if (!reasonOk) {
      setNotice({ tone: 'error', text: 'Escribe el motivo (al menos 5 letras).' })
      return
    }
    setBusy(true)
    setNotice(null)
    try {
      await fn()
      setNotice({ tone: 'success', text: done })
      setReason('')
      onChanged()
    } catch (e) {
      const err = e as { code?: string; message?: string }
      setNotice({ tone: 'error', text: err.code === 'DL001' ? (err.message ?? 'La clínica usa más de lo que permite ese plan.') : rpcErrorMessage(err) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-5 border-t border-border pt-4">
      <Input
        label="Motivo"
        hint="Obligatorio en cada cambio. Queda en la auditoría de la clínica."
        value={reason}
        maxLength={500}
        onChange={(e) => setReason(e.target.value)}
      />

      <section aria-label="Prueba" className="flex flex-col gap-3">
        <h3 className="m-0 text-ui font-semibold">Prueba</h3>
        <p className="m-0 text-caption text-ink-muted">
          {trial.kind === 'none'
            ? 'Activa, sin fecha de fin de prueba.'
            : trial.kind === 'expired'
              ? 'La prueba venció: la clínica está en solo lectura.'
              : `Le quedan ${trial.daysLeft} ${trial.daysLeft === 1 ? 'día' : 'días'} de prueba.`}
        </p>
        <div className="flex flex-wrap items-end gap-3">
          <div className="w-48">
            <Input label="Extender hasta" hint="La clínica ve el aviso desde 7 días antes." type="date" value={trialDate} min={dateInDays(now, 1)} max={dateInDays(now, 365)} onChange={(e) => setTrialDate(e.target.value)} />
          </div>
          <Button
            variant="secondary"
            disabled={busy || !trialDate}
            onClick={() =>
              void run(
                // Fin del día elegido, en la hora local.
                () => setTenantTrial({ tenantId: t.id, endsAt: new Date(`${trialDate}T23:59:59`).toISOString(), reason: reason.trim() }),
                'Listo: la prueba se extendió.',
              )
            }
          >
            Extender prueba
          </Button>
          {trial.kind !== 'none' && (
            <Button disabled={busy} onClick={() => void run(() => setTenantTrial({ tenantId: t.id, endsAt: null, reason: reason.trim() }), 'Listo: la clínica quedó activa.')}>
              Activar (pagó)
            </Button>
          )}
        </div>
      </section>

      <section aria-label="Plan" className="flex flex-col gap-3">
        <h3 className="m-0 text-ui font-semibold">Plan y extras</h3>
        <div className="flex flex-wrap items-end gap-3">
          <div className="w-44">
            <Select
              label="Plan"
              value={kind}
              options={(['independent', 'clinic'] as const).map((k) => ({ value: k, label: PLAN_LABEL[k] }))}
              onChange={(e) => setKind(e.target.value as TenantKind)}
            />
          </div>
          <div className="w-36">
            <Input label="Doctores extra" type="number" inputMode="numeric" min={0} max={kind === 'independent' ? 3 : 500} value={extraDoctors} onChange={(e) => setExtraDoctors(e.target.value)} />
          </div>
          {kind === 'clinic' && (
            <div className="w-36">
              <Input label="Sucursales extra" type="number" inputMode="numeric" min={0} max={100} value={extraBranches} onChange={(e) => setExtraBranches(e.target.value)} />
            </div>
          )}
          <Button
            variant="secondary"
            disabled={busy || planError !== null}
            onClick={() =>
              void run(
                () => updateTenantPlan({ tenantId: t.id, kind, extraDoctors: doctors, extraBranches: branches, reason: reason.trim() }),
                'Listo: el plan se actualizó.',
              )
            }
          >
            Guardar plan
          </Button>
        </div>
        <p className="m-0 text-caption text-ink-muted">
          {planError ?? `Precio mensual de referencia: ${money(monthlyPrice(kind, doctors, branches))} con IVA (sin promociones).`}
        </p>
      </section>

      <section aria-label="Estatus" className="flex flex-col gap-3">
        <h3 className="m-0 text-ui font-semibold">Estatus</h3>
        <div className="flex flex-wrap gap-3">
          {t.status !== 'active' && (
            <Button variant="success" disabled={busy} onClick={() => void run(() => setTenantStatus({ tenantId: t.id, status: 'active', reason: reason.trim() }), 'Listo: la clínica se reactivó.')}>
              Reactivar
            </Button>
          )}
          {t.status !== 'suspended' && (
            <Button variant="secondary" disabled={busy} onClick={() => void run(() => setTenantStatus({ tenantId: t.id, status: 'suspended', reason: reason.trim() }), 'Listo: la clínica quedó en solo lectura.')}>
              Suspender (solo lectura)
            </Button>
          )}
          {t.status !== 'cancelled' && (
            <Button variant="danger" disabled={busy} onClick={() => void run(() => setTenantStatus({ tenantId: t.id, status: 'cancelled', reason: reason.trim() }), 'Listo: la clínica quedó cancelada.')}>
              Cancelar
            </Button>
          )}
        </div>
        <p className="m-0 text-caption text-ink-muted">Cancelar deja a la clínica sin acceso a sus datos (se conservan). Nada se borra.</p>
      </section>

      {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}
    </div>
  )
}
