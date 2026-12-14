import { useEffect, useState } from 'react'
import { Card } from '@/components/ui/Card'
import { patientActivity } from '@/data/patients'
import { ACTIVITY_MAX, ACTIVITY_PAGE, activityText, activityTone, activityWhen, nextActivityLimit, type ActivityPage, type ActivityTone } from '@/lib/activity'
import { cn } from '@/lib/cn'

const DOT: Record<ActivityTone, string> = {
  turquoise: 'bg-turquoise',
  info: 'bg-info',
  violet: 'bg-violet',
  success: 'bg-success',
  error: 'bg-error',
  neutral: 'bg-ink-muted',
}

/** E4-A · Actividad del paciente en el resumen de la ficha: lo más reciente primero. */
export function PatientActivity({ patientId }: { patientId: string }) {
  const [limit, setLimit] = useState(ACTIVITY_PAGE)
  const [data, setData] = useState<ActivityPage | null>(null)
  const [failed, setFailed] = useState(false)
  const [loading, setLoading] = useState(true)
  const [attempt, setAttempt] = useState(0)
  const [now] = useState(() => new Date())

  useEffect(() => {
    let current = true
    patientActivity(patientId, limit).then(
      (r) => {
        if (!current) return
        setFailed(false)
        setLoading(false)
        setData(r)
      },
      () => {
        if (!current) return
        setLoading(false)
        setFailed(true)
      },
    )
    return () => {
      current = false
    }
  }, [patientId, limit, attempt])

  const more = () => {
    setLoading(true)
    setLimit((n) => nextActivityLimit(n))
  }
  const retry = () => {
    setLoading(true)
    setAttempt((n) => n + 1)
  }

  return (
    <Card as="section" aria-labelledby="actividad" className="flex flex-col gap-3 lg:col-span-3">
      <h2 id="actividad" className="m-0 text-subtitle">
        Actividad
      </h2>
      {failed ? (
        <p className="m-0 text-ui text-ink-muted">
          No pudimos cargar su actividad.{' '}
          <button type="button" className="font-semibold text-violet" onClick={retry}>
            Reintentar
          </button>
        </p>
      ) : !data ? (
        <p className="m-0 text-ui text-ink-muted">Cargando actividad…</p>
      ) : data.items.length === 0 ? (
        <p className="m-0 text-ui text-ink-muted">Aún no hay actividad.</p>
      ) : (
        <>
          <ol aria-label="Actividad del paciente" className="m-0 flex list-none flex-col p-0">
            {data.items.map((i, n) => (
              <li key={`${i.kind}-${i.ref}`} className="flex gap-3.5">
                <div className="flex flex-col items-center" aria-hidden="true">
                  <span className={cn('mt-1.5 size-2.5 rounded-full', DOT[activityTone(i.kind)])} />
                  {n < data.items.length - 1 && <span className="my-1 w-0.5 grow bg-border" />}
                </div>
                <div className="flex grow flex-col gap-0.5 pb-4">
                  <span className="text-ui font-medium">{activityText(i)}</span>
                  <span className="text-caption text-ink-muted">{activityWhen(i, now)}</span>
                </div>
              </li>
            ))}
          </ol>
          {data.has_more && limit < ACTIVITY_MAX && (
            <button type="button" onClick={more} disabled={loading} className="min-h-11 self-start text-ui font-semibold text-violet disabled:text-ink-muted">
              {loading ? 'Cargando…' : 'Ver más'}
            </button>
          )}
        </>
      )}
    </Card>
  )
}
