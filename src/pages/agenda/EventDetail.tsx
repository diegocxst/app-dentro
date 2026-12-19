import { useState } from 'react'
import { Link } from 'react-router'
import { ReminderRow } from '@/components/agenda/ReminderRow'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { buttonClasses } from '@/components/ui/button-styles'
import { Card } from '@/components/ui/Card'
import { deleteEvent, type AgendaEvent } from '@/data/events'
import { dayLabel } from '@/lib/agenda'
import { eventDays, eventErrorMessage, eventKindLabel, eventTitle, eventWhen, eventWho, repeatLabel, type EventScope } from '@/lib/events'

const fullDate = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })

/** Panel del evento elegido en la agenda (M8-B1). Sin detalle, solo «Ocupado». */
export function EventDetail({ item, tz, canWrite, onChanged, onClose }: { item: AgendaEvent; tz: string; canWrite: boolean; onChanged: () => void; onClose: () => void }) {
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { first } = eventDays(item, tz)
  const editable = canWrite && item.can_edit

  const remove = async (scope: EventScope) => {
    setBusy(true)
    setError(null)
    try {
      await deleteEvent(item.id, scope)
      onChanged()
      onClose()
    } catch (e) {
      setError(eventErrorMessage(e as { code?: string; message?: string }))
      setBusy(false)
    }
  }

  return (
    <Card className="flex flex-col gap-3">
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="text-caption font-semibold text-ink-muted">{item.can_see ? eventKindLabel(item.kind) : 'Evento'}</span>
          <h2 className="m-0 text-subtitle">{eventTitle(item)}</h2>
        </div>
        <button type="button" onClick={onClose} className="min-h-11 shrink-0 text-ui font-semibold text-violet">
          Cerrar
        </button>
      </div>
      <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-ui">
        <dt className="text-ink-muted">Cuándo</dt>
        <dd className="m-0">
          {dayLabel(first)} · {eventWhen(item, tz)}
        </dd>
        <dt className="text-ink-muted">Para</dt>
        <dd className="m-0">{eventWho(item)}</dd>
        {item.series_id && (
          <>
            <dt className="text-ink-muted">Se repite</dt>
            <dd className="m-0">
              {repeatLabel(item.repeat)}
              {item.repeat_until ? ` hasta el ${fullDate.format(new Date(`${item.repeat_until}T12:00:00Z`)).replace(/\./g, '')}` : ''}
            </dd>
          </>
        )}
        {item.can_see && <ReminderRow kind="evento" id={item.id} />}
        {item.can_see && item.notes && (
          <>
            <dt className="text-ink-muted">Nota</dt>
            <dd className="m-0 whitespace-pre-line">{item.notes}</dd>
          </>
        )}
      </dl>
      {!item.can_see && <p className="m-0 text-caption text-ink-muted">El detalle lo ven quien lo creó, a quien se le apartó y la dueña o el dueño.</p>}
      {error && <Alert tone="error">{error}</Alert>}
      {editable &&
        (confirming ? (
          <div className="flex flex-col gap-2 rounded-md border border-border p-3">
            <span className="text-ui font-semibold">{item.series_id ? '¿Qué quieres quitar?' : '¿Quitar este evento?'}</span>
            <div className="flex flex-wrap gap-2">
              {item.series_id ? (
                <>
                  <Button variant="danger" size="sm" loading={busy} onClick={() => void remove('one')}>
                    Solo este
                  </Button>
                  <Button variant="danger" size="sm" loading={busy} onClick={() => void remove('series')}>
                    Toda la serie
                  </Button>
                </>
              ) : (
                <Button variant="danger" size="sm" loading={busy} onClick={() => void remove('one')}>
                  Sí, quitar
                </Button>
              )}
              <Button variant="ghost" size="sm" onClick={() => setConfirming(false)}>
                No
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            <Link to={`/agenda/evento/${item.id}/editar`} className={buttonClasses('secondary', 'sm')}>
              Editar evento
            </Link>
            <Button variant="ghost" size="sm" onClick={() => setConfirming(true)}>
              Quitar evento
            </Button>
          </div>
        ))}
    </Card>
  )
}
