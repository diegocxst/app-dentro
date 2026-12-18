import { useEffect } from 'react'
import { useAuth } from '@/auth/auth-context'
import { markAppInstalled } from '@/data/onboarding'
import { useInstall } from '@/hooks/useInstall'
import { currentDevice } from '@/lib/install'
import { InstallButton } from './InstallButton'

/**
 * Aviso arriba de Inicio, para todo el equipo (Diego, 2026-12-18): solo en celular o tableta y
 * mientras la persona no tenga la app. En iPhone, Safari no puede saber si ya está instalada:
 * la app lo anota en la cuenta la primera vez que se abre desde su icono.
 */
export function InstallBanner() {
  const { user } = useAuth()
  const { state } = useInstall()
  const phone = currentDevice() !== 'desktop'
  const noted = Boolean((user?.user_metadata as Record<string, unknown> | undefined)?.app_installed_at)
  const note = phone && state === 'running' && user !== null && !noted

  useEffect(() => {
    if (note) void markAppInstalled().catch(() => undefined)
  }, [note])

  // `ready`: el navegador la ofrece porque no está instalada, aunque antes sí lo estuviera.
  if (!phone || state === 'running' || state === 'installed' || (noted && state !== 'ready')) return null
  return (
    <section aria-label="Descarga dentro como app" className="flex items-center gap-3 rounded-lg border border-border bg-lavender p-3">
      <img src="/brand/app-192.png" alt="" width={44} height={44} className="size-11 shrink-0" />
      <div className="flex min-w-0 grow flex-col">
        <h2 className="m-0 font-sans text-ui font-semibold">Descarga dentro como app</h2>
        <span className="text-caption text-ink-muted">Ábrela con un toque.</span>
      </div>
      <InstallButton />
    </section>
  )
}
