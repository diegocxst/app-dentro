import { useId, useRef } from 'react'
import { createPortal } from 'react-dom'
import { Button } from '@/components/ui/Button'
import { Icon } from '@/components/ui/Icon'
import { useModalPanel } from '@/hooks/useModalPanel'
import { usePush } from './push-context'

/**
 * «Activa tus notificaciones» al entrar a dentro como app (Diego, 2026-12-19). El permiso lo da
 * cada persona en su celular: ninguna app lo puede dar sola. Se pregunta hasta que conteste.
 */
export function PushPrompt({ hold = false }: { hold?: boolean }) {
  const { ask } = usePush()
  // `hold`: hay otra ventana abierta (el recorrido); esperar su turno.
  return ask && !hold ? createPortal(<PushPanel />, document.body) : null
}

function PushPanel() {
  const { busy, error, enable, decline } = usePush()
  const panel = useRef<HTMLDivElement>(null)
  const titleId = useId()
  const hintId = useId()
  useModalPanel(panel, decline)
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center md:items-center">
      {/* Tocar fuera no cierra: sería un «Ahora no» sin querer. */}
      <div aria-hidden="true" className="absolute inset-0 bg-night/50" />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={hintId}
        className="relative flex max-h-[85dvh] w-full flex-col items-center gap-5 overflow-y-auto rounded-t-lg bg-surface-raised px-5 pt-7 pb-[max(20px,env(safe-area-inset-bottom))] text-center shadow-lg md:max-w-[440px] md:rounded-lg"
      >
        <span className="flex size-16 shrink-0 items-center justify-center rounded-lg bg-lavender text-violet">
          <Icon name="notificaciones" size={32} />
        </span>
        <div className="flex flex-col gap-2">
          <h2 id={titleId} className="m-0 text-subtitle text-ink">
            Activa tus notificaciones
          </h2>
          <p id={hintId} className="m-0 text-ui text-ink-muted">
            Te avisamos de tus tareas, eventos y anuncios aunque dentro esté cerrada. Se ven con el celular bloqueado, con el nombre del paciente.
          </p>
        </div>
        {error && (
          <p role="alert" className="m-0 text-caption text-danger">
            {error}
          </p>
        )}
        <div className="flex w-full flex-col gap-2">
          <Button loading={busy} onClick={() => void enable()}>
            Activar notificaciones
          </Button>
          <Button variant="ghost" disabled={busy} onClick={decline}>
            Ahora no
          </Button>
        </div>
      </div>
    </div>
  )
}
