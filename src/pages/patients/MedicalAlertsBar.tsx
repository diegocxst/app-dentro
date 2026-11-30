import { useEffect, useState } from 'react'
import { fetchPatientAlerts, type PatientAlerts } from '@/data/clinicalHistory'

const dateFmt = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short', year: 'numeric' })

/**
 * Barra de alertas médicas de la ficha (HC-A1): sale de los antecedentes vigentes. Dice si
 * aún no están validados y de qué fecha son (un embarazo registrado hace meses se nota).
 */
export function MedicalAlertsBar({ patientId, version = 0 }: { patientId: string; version?: number }) {
  const [data, setData] = useState<PatientAlerts | null>(null)
  useEffect(() => {
    let current = true
    fetchPatientAlerts(patientId).then(
      (d) => current && setData(d),
      () => undefined,
    )
    return () => {
      current = false
    }
  }, [patientId, version])
  if (!data || data.alerts.length === 0) return null
  return (
    <section aria-label="Alertas médicas" className="flex flex-col gap-2 rounded-lg border border-error bg-error-soft p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="m-0 text-ui font-semibold text-error">Alertas médicas</h2>
        <span className="text-caption text-ink-muted">
          {data.validated ? 'Validadas' : 'Sin validar'}
          {data.recorded_at ? ` · registradas el ${dateFmt.format(new Date(data.recorded_at))}` : ''}
        </span>
      </div>
      <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
        {data.alerts.map((a, i) => (
          <li key={`${a.kind}-${i}`} className="rounded-pill bg-surface-raised px-3 py-1 text-ui font-semibold text-ink">
            {a.label}
          </li>
        ))}
      </ul>
    </section>
  )
}
