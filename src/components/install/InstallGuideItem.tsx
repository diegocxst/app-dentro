import { Icon } from '@/components/ui/Icon'
import { useInstall } from '@/hooks/useInstall'
import { cn } from '@/lib/cn'
import { markInstalled } from '@/lib/install'
import { InstallButton } from './InstallButton'

const TITLE = 'Instala dentro en tu celular'

/**
 * Paso extra de la guía de inicio (M16-A). Va por dispositivo, así que no cuenta en el
 * avance de la clínica: cada persona la instala en su celular.
 */
export function InstallGuideItem() {
  const { state } = useInstall()
  const running = state === 'running'
  const done = running || state === 'installed'
  return (
    <li className="flex flex-wrap items-center gap-3.5 border-t border-border py-3.5">
      <button
        type="button"
        disabled={running}
        aria-label={(done ? 'Marcar como pendiente: ' : 'Marcar como listo: ') + TITLE}
        aria-pressed={done}
        onClick={() => markInstalled(!done)}
        className={cn(
          'flex size-8 shrink-0 items-center justify-center rounded-pill text-white disabled:cursor-default',
          done ? 'bg-success' : 'border-2 border-border-strong bg-surface-raised',
        )}
      >
        {done && <Icon name="check" size={16} strokeWidth={3} />}
      </button>
      <div className="flex min-w-0 flex-[1_1_240px] flex-col gap-0.5">
        <span className={cn('text-[15px] font-semibold', done ? 'text-ink-muted' : 'text-ink')}>{TITLE}</span>
        <span className="text-caption text-ink-muted">Con su icono, como tus demás apps. Cada persona la instala en el suyo.</span>
      </div>
      <span className="text-label font-normal text-ink-muted">1 min</span>
      {!done && <InstallButton variant="secondary" />}
    </li>
  )
}
