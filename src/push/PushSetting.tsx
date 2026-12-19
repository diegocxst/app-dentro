import { Icon } from '@/components/ui/Icon'
import { Switch } from '@/components/ui/Switch'
import type { PushState } from '@/lib/push'
import { usePush } from './push-context'

const HINT: Record<PushState, string> = {
  unsupported: '',
  'needs-app': 'Primero descarga dentro como app y ábrela desde su icono.',
  blocked: 'Están bloqueadas. Permítelas en los ajustes de tu celular y vuelve a abrir dentro.',
  off: 'Recibe tus avisos aunque dentro esté cerrada.',
  on: 'Activas en este dispositivo. De 9 de la noche a 7 de la mañana solo suenan tus tareas y recordatorios con hora.',
}

/** Interruptor de notificaciones de este celular, para todos los roles (M16-B). */
export function PushSetting() {
  const { state, busy, error, enable, disable } = usePush()
  if (state === null || state === 'unsupported') return null
  return (
    <section aria-label="Notificaciones en este celular" className="flex min-h-16 items-center gap-4 rounded-lg border border-border bg-surface-raised p-4">
      <span className="flex size-11 shrink-0 items-center justify-center rounded-md bg-lavender text-violet">
        <Icon name="notificaciones" />
      </span>
      <span className="flex min-w-0 grow flex-col gap-0.5">
        <span id="push-label" className="text-ui font-semibold">
          Notificaciones en este celular
        </span>
        <span id="push-hint" className="text-caption text-ink-muted">
          {HINT[state]}
        </span>
        {error && (
          <span role="alert" className="text-caption text-danger">
            {error}
          </span>
        )}
      </span>
      {(state === 'on' || state === 'off') && (
        <Switch checked={state === 'on'} disabled={busy} onChange={(on) => void (on ? enable() : disable())} aria-labelledby="push-label" aria-describedby="push-hint" />
      )}
    </section>
  )
}
