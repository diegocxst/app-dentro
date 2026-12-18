import { MESSAGE_LENGTH, NAME_LENGTH } from '@/lib/visitorChat'

const FIELD = 'w-full rounded-sm border border-border-strong bg-surface-raised px-3 text-body text-ink placeholder:text-ink-muted focus:outline-2 focus:outline-violet'
const SEND = 'inline-flex min-h-11 items-center justify-center rounded-md bg-violet px-5 text-ui font-semibold text-on-violet hover:bg-night disabled:opacity-60'

/**
 * Chat para visitantes (M14-B2). Aquí solo está el HTML, oculto: `chat.ts` lo muestra y le da
 * vida. Sin JavaScript no aparece y la página funciona igual.
 */
export function ChatWidget({ privacyUrl }: { privacyUrl: string }) {
  return (
    <div data-chat hidden>
      <button type="button" data-chat-toggle aria-expanded="false" aria-controls="chat" className="fixed right-4 bottom-4 z-10 inline-flex min-h-14 items-center gap-2.5 rounded-pill bg-violet px-5 text-body font-semibold text-on-violet shadow-popover hover:bg-night sm:right-6 sm:bottom-6">
        <svg viewBox="0 0 24 24" aria-hidden="true" className="size-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 5h16v11H10l-5 4v-4H4zM8 9h8M8 12h5" /></svg>
        Escríbenos{' '}
        <span data-chat-unread hidden className="rounded-pill bg-orange-soft px-2 py-0.5 text-label font-bold text-ink" />
      </button>

      <section id="chat" data-chat-panel hidden role="dialog" aria-labelledby="chat-titulo" className="fixed inset-x-3 bottom-3 z-20 flex max-h-[min(640px,calc(100dvh-24px))] flex-col overflow-hidden rounded-xl border border-border bg-surface-raised text-ink shadow-popover sm:right-6 sm:bottom-6 sm:left-auto sm:w-[380px]">
        <header className="flex items-start gap-3 bg-violet px-5 py-4 text-on-violet">
          <div className="min-w-0 grow">
            <h2 id="chat-titulo" className="m-0 text-subtitle">Escríbenos</h2>
            <p className="m-0 text-ui">Te contestamos aquí mismo.</p>
          </div>
          <button type="button" data-chat-close aria-label="Cerrar el chat" className="-mt-1 -mr-2 flex size-11 shrink-0 items-center justify-center rounded-md hover:bg-night">
            <svg viewBox="0 0 24 24" aria-hidden="true" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </header>

        <form data-chat-start noValidate aria-label="Empezar conversación" className="flex flex-col gap-4 overflow-y-auto p-5">
          <label className="flex flex-col gap-1.5 text-ui font-medium">
            Tu nombre
            <input name="name" autoComplete="name" maxLength={NAME_LENGTH} className={`${FIELD} h-11`} />
          </label>
          <label className="flex flex-col gap-1.5 text-ui font-medium">
            Tu WhatsApp o correo
            <input name="contact" maxLength={254} className={`${FIELD} h-11`} />
          </label>
          <label className="flex flex-col gap-1.5 text-ui font-medium">
            ¿En qué te ayudamos?
            <textarea name="message" rows={4} maxLength={MESSAGE_LENGTH} className={`${FIELD} py-2.5`} />
          </label>
          <p className="m-0 text-caption text-ink-muted">
            Usamos tu nombre y tu contacto solo para responderte. No escribas datos de pacientes.{' '}
            <a href={privacyUrl} target="_blank" rel="noreferrer" className="text-violet">Aviso de privacidad</a>
          </p>
          <p data-chat-error role="alert" className="m-0 text-ui text-error empty:hidden" />
          <button type="submit" className={SEND}>Enviar mensaje</button>
        </form>

        <div data-chat-talk hidden className="flex min-h-0 flex-col">
          <ol data-chat-messages aria-label="Conversación" aria-live="polite" tabIndex={0} className="m-0 flex min-h-40 list-none flex-col gap-3 overflow-y-auto p-5" />
          <form data-chat-reply noValidate aria-label="Escribir otro mensaje" className="flex shrink-0 flex-col gap-3 border-t border-border p-4">
            <p data-chat-note className="m-0 text-caption text-ink-muted" />
            <label className="flex flex-col gap-1.5 text-ui font-medium">
              Tu mensaje
              <textarea name="message" rows={2} maxLength={MESSAGE_LENGTH} className={`${FIELD} py-2.5`} />
            </label>
            <p data-chat-error role="alert" className="m-0 text-ui text-error empty:hidden" />
            <button type="submit" className={`${SEND} self-end`}>Enviar</button>
          </form>
        </div>
      </section>
    </div>
  )
}
