import { InstallButton } from '@/components/install/InstallButton'
import { Icon } from '@/components/ui/Icon'
import { useInstall } from '@/hooks/useInstall'

/** Instalar dentro en este dispositivo: para todos los roles (M16-A). */
export function InstallSetting() {
  const { state } = useInstall()
  return (
    <section aria-label="App en tu celular" className="flex min-h-16 items-center gap-4 rounded-lg border border-border bg-surface-raised p-4">
      <span className="flex size-11 shrink-0 items-center justify-center rounded-md bg-lavender text-violet">
        <Icon name="celular" />
      </span>
      <span className="flex min-w-0 grow flex-col gap-0.5">
        <span className="text-ui font-semibold">Instala dentro en tu celular</span>
        <span className="text-caption text-ink-muted">
          {state === 'running' ? 'Ya la estás usando como app.' : state === 'installed' ? 'Ya está instalada en este dispositivo. Ábrela desde su icono.' : 'Ábrela con un toque, como tus demás apps.'}
        </span>
      </span>
      {state !== 'running' && <InstallButton variant="secondary" />}
    </section>
  )
}
