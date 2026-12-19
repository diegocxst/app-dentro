import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { Icon } from '@/components/ui/Icon'
import { useInstall } from '@/hooks/useInstall'
import { PUSH_LATER_KEY } from '@/lib/push'
import { usePush } from './push-context'

function readLater(): boolean {
  try {
    return window.localStorage.getItem(PUSH_LATER_KEY) !== null
  } catch {
    return false
  }
}

/** «Activa tus notificaciones» en Inicio: al abrir dentro como app, mientras no estén activas (Diego, 2026-12-18). */
export function PushCard() {
  const { state: app } = useInstall()
  const { state, busy, error, enable } = usePush()
  const [later, setLater] = useState(readLater)
  if (app !== 'running' || state !== 'off' || later) return null

  const dismiss = () => {
    try {
      window.localStorage.setItem(PUSH_LATER_KEY, '1')
    } catch {
      // Sin almacenamiento: vuelve a salir la próxima vez.
    }
    setLater(true)
  }
  return (
    <section aria-label="Activa tus notificaciones" className="flex flex-col gap-3 rounded-lg border border-border bg-lavender p-4">
      <div className="flex items-center gap-3">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-md bg-surface-raised text-violet">
          <Icon name="notificaciones" />
        </span>
        <div className="flex min-w-0 grow flex-col">
          <h2 className="m-0 font-sans text-ui font-semibold">Activa tus notificaciones</h2>
          <span className="text-caption text-ink-muted">Te avisamos de tus tareas, eventos y anuncios aunque dentro esté cerrada. Se ven con el celular bloqueado, con el nombre del paciente.</span>
        </div>
      </div>
      {error && (
        <p role="alert" className="m-0 text-caption text-danger">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button loading={busy} onClick={() => void enable()}>
          Activar
        </Button>
        <Button variant="ghost" disabled={busy} onClick={dismiss}>
          Ahora no
        </Button>
      </div>
    </section>
  )
}
