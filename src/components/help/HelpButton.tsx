import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, useLocation } from 'react-router'
import { Icon } from '@/components/ui/Icon'
import { articleForPath, articleQuestion, HELP_PATH } from '@/lib/help'
import { newTicketHref } from '@/lib/support'
import { useWorkspace } from '@/workspace/workspace-context'
import { HelpArticleBody } from './HelpArticleBody'

/**
 * «?» de la barra superior (M15-B2-B): abre el artículo de la pantalla en un panel lateral
 * (en móvil, una hoja desde abajo) sin salir de lo que estabas haciendo.
 */
export function HelpButton() {
  const { pathname } = useLocation()
  // Queda abierto solo en la ruta donde se abrió: al navegar se cierra solo.
  const [openAt, setOpenAt] = useState<string | null>(null)
  const open = openAt === pathname
  const close = useCallback(() => setOpenAt(null), [])
  return (
    <>
      <button
        type="button"
        aria-label="Ayuda de esta pantalla"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpenAt(pathname)}
        className="flex size-11 shrink-0 items-center justify-center rounded-md text-ink hover:bg-lavender"
      >
        <Icon name="ayuda" size={22} />
      </button>
      {/* En el body: la barra superior fija crea su propia capa y la barra inferior quedaría encima. */}
      {open && createPortal(<HelpPanel pathname={pathname} onClose={close} />, document.body)}
    </>
  )
}

function HelpPanel({ pathname, onClose }: { pathname: string; onClose: () => void }) {
  const { active } = useWorkspace()
  const role = active?.role
  const article = articleForPath(pathname, role)
  const panel = useRef<HTMLDivElement>(null)
  const titleId = useId()

  useEffect(() => {
    const back = document.activeElement instanceof HTMLElement ? document.activeElement : null
    panel.current?.querySelector<HTMLElement>('button')?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      // Mantener el foco dentro del panel mientras está abierto.
      if (e.key === 'Tab' && panel.current) {
        const items = [...panel.current.querySelectorAll<HTMLElement>('a[href], button')]
        const first = items[0]
        const last = items[items.length - 1]
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault()
          last?.focus()
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault()
          first?.focus()
        }
      }
    }
    document.addEventListener('keydown', onKey)
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = overflow
      back?.focus()
    }
  }, [onClose])

  return (
    <div className="fixed inset-0 z-40">
      <div aria-hidden="true" onClick={onClose} className="absolute inset-0 bg-night/50" />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="absolute inset-x-0 bottom-0 flex max-h-[85dvh] flex-col rounded-t-lg bg-surface-raised shadow-lg md:inset-y-0 md:right-0 md:left-auto md:max-h-none md:w-[420px] md:rounded-none"
      >
        <div className="flex items-start gap-3 border-b border-border px-5 pt-4 pb-3">
          <div className="flex min-w-0 grow flex-col gap-0.5">
            <span className="text-label tracking-[0.06em] text-ink-muted uppercase">Guía</span>
            <h2 id={titleId} className="m-0 text-subtitle text-ink">
              {article ? article.title : 'Ayuda'}
            </h2>
          </div>
          <button type="button" aria-label="Cerrar ayuda" onClick={onClose} className="-mr-2 flex size-11 shrink-0 items-center justify-center rounded-md text-ink hover:bg-lavender">
            <Icon name="cerrar" size={20} />
          </button>
        </div>
        <div className="grow overflow-y-auto px-5 py-5">
          {article ? (
            <HelpArticleBody article={article} role={role} onNavigate={onClose} />
          ) : (
            <p className="m-0 text-ui text-ink-muted">Esta pantalla aún no tiene artículo. Busca tu duda en la guía o escríbenos.</p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 border-t border-border px-5 pt-2 pb-[max(8px,env(safe-area-inset-bottom))]">
          <Link to={HELP_PATH} onClick={onClose} className="inline-flex min-h-11 items-center text-ui font-semibold text-violet">
            Ver toda la guía
          </Link>
          <Link to={newTicketHref(article ? articleQuestion(article) : { kind: 'duda' })} onClick={onClose} className="inline-flex min-h-11 items-center text-ui font-semibold text-violet">
            Escríbenos
          </Link>
        </div>
      </div>
    </div>
  )
}
