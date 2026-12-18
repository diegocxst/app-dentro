import { useCallback, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Button } from '@/components/ui/Button'
import { Icon } from '@/components/ui/Icon'
import { useInstall } from '@/hooks/useInstall'
import { useModalPanel } from '@/hooks/useModalPanel'
import { currentDevice, installSteps, isInAppBrowser, markInstalled, promptInstall } from '@/lib/install'

/**
 * Si el navegador lo permite, «Instalar» abre su confirmación; si no (iPhone, por ejemplo),
 * «Ver cómo» muestra los pasos (M16-A).
 */
export function InstallButton({ variant = 'primary' }: { variant?: 'primary' | 'secondary' }) {
  const { state } = useInstall()
  const [open, setOpen] = useState(false)
  const close = useCallback(() => setOpen(false), [])
  const install = async () => {
    if (state !== 'ready' || !(await promptInstall())) setOpen(true)
  }
  return (
    <>
      <Button size="sm" variant={variant} className="shrink-0 whitespace-nowrap" onClick={() => void install()}>
        {state === 'ready' ? 'Instalar' : 'Ver cómo'}
      </Button>
      {open && createPortal(<InstallPanel onClose={close} />, document.body)}
    </>
  )
}

function InstallPanel({ onClose }: { onClose: () => void }) {
  const panel = useRef<HTMLDivElement>(null)
  const titleId = useId()
  useModalPanel(panel, onClose)
  const device = currentDevice()
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center md:items-center">
      <div aria-hidden="true" onClick={onClose} className="absolute inset-0 bg-night/50" />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative flex max-h-[85dvh] w-full flex-col gap-5 overflow-y-auto rounded-t-lg bg-surface-raised px-5 pt-5 pb-[max(20px,env(safe-area-inset-bottom))] shadow-lg md:max-w-[440px] md:rounded-lg"
      >
        <div className="flex items-start gap-4">
          <img src="/brand/app-192.png" alt="" width={56} height={56} className="size-14 shrink-0" />
          <div className="min-w-0 grow">
            <h2 id={titleId} className="m-0 text-subtitle text-ink">
              Descarga dentro como app
            </h2>
            <p className="m-0 text-caption text-ink-muted">Queda con su icono, junto a tus demás apps.</p>
          </div>
          <button type="button" aria-label="Cerrar" onClick={onClose} className="-mt-2 -mr-2 flex size-11 shrink-0 items-center justify-center rounded-md text-ink hover:bg-lavender">
            <Icon name="cerrar" size={20} />
          </button>
        </div>
        <ol className="m-0 flex list-none flex-col gap-4 p-0">
          {installSteps(device, isInAppBrowser(navigator.userAgent)).map((s, i) => (
            <li key={s.text} className="flex items-start gap-3">
              <span aria-hidden="true" className="flex size-7 shrink-0 items-center justify-center rounded-pill bg-lavender text-caption font-bold text-violet tabular">
                {i + 1}
              </span>
              <span className="min-w-0 grow pt-0.5 text-ui text-ink">{s.text}</span>
              {s.icon && (
                <span className="flex size-10 shrink-0 items-center justify-center rounded-md border border-border text-violet">
                  <Icon name={s.icon} size={22} strokeWidth={s.icon === 'menuVertical' ? 3.5 : 1.8} />
                </span>
              )}
            </li>
          ))}
        </ol>
        {device !== 'desktop' && (
          <Button
            variant="secondary"
            onClick={() => {
              markInstalled(true)
              onClose()
            }}
          >
            Ya la instalé
          </Button>
        )}
      </div>
    </div>
  )
}
