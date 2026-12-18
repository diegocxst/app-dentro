import { Button } from '@/components/ui/Button'
import { useInstall } from '@/hooks/useInstall'
import { currentDevice, hideBanner } from '@/lib/install'
import { InstallButton } from './InstallButton'

/** Aviso en Inicio para todo el equipo (M16-A): solo en celular o tableta y si aún no la instala. */
export function InstallBanner() {
  const { state, hidden } = useInstall()
  if (hidden || state === 'running' || state === 'installed' || currentDevice() === 'desktop') return null
  return (
    <section aria-label="Instala dentro en tu celular" className="flex flex-wrap items-center gap-4 rounded-lg border border-border bg-surface-raised p-4">
      <img src="/brand/app-192.png" alt="" width={48} height={48} className="size-12 shrink-0" />
      <div className="flex min-w-0 flex-[1_1_180px] flex-col gap-0.5">
        <h2 className="m-0 font-sans text-ui font-semibold">Instala dentro en tu celular</h2>
        <span className="text-caption text-ink-muted">Ábrela con un toque, como tus demás apps.</span>
      </div>
      <div className="flex gap-2">
        <InstallButton />
        <Button size="sm" variant="ghost" onClick={hideBanner}>
          Ahora no
        </Button>
      </div>
    </section>
  )
}
