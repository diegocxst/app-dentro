import { useState } from 'react'
import { Link } from 'react-router'
import { buttonClasses } from '@/components/ui/button-styles'
import { EmptyState } from '@/components/ui/EmptyState'
import { Icon } from '@/components/ui/Icon'
import type { TenantRole } from '@/lib/db'
import { helpArticleHref, searchArticles } from '@/lib/help'
import { newTicketHref } from '@/lib/support'

/** Pestaña «Guía» de Ayuda y soporte: buscador y un artículo por pantalla. */
export function GuideTab({ role }: { role: TenantRole | undefined }) {
  const [query, setQuery] = useState('')
  const results = searchArticles(query, role)
  return (
    <div className="flex flex-col gap-4">
      <label className="flex h-11 max-w-120 items-center gap-2 rounded-sm border border-border bg-surface-raised px-3 text-ink-muted focus-within:outline-2 focus-within:outline-violet">
        <Icon name="buscar" size={18} />
        <span className="sr-only">Buscar en la guía</span>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="¿Qué quieres hacer? Por ejemplo: agendar una cita"
          className="min-w-0 grow border-0 bg-transparent text-ui text-ink outline-none placeholder:text-ink-muted"
        />
      </label>
      {results.length === 0 ? (
        <EmptyState
          icon="ayuda"
          title="No encontramos un artículo"
          description="Prueba con otras palabras o escríbenos y te ayudamos."
          action={
            <Link to={newTicketHref({ kind: 'duda', subject: query.trim().slice(0, 120) })} className={buttonClasses('primary')}>
              Escríbenos
            </Link>
          }
        />
      ) : (
        <ul aria-label="Artículos de la guía" className="m-0 grid list-none gap-3 p-0 sm:grid-cols-2 xl:grid-cols-3">
          {results.map((a) => (
            <li key={a.id}>
              <Link
                to={helpArticleHref(a.id)}
                className="flex h-full flex-col gap-1 rounded-lg border border-border bg-surface-raised p-4 text-ink no-underline hover:border-violet"
              >
                <span className="text-ui font-semibold">{a.title}</span>
                <span className="text-caption text-ink-muted">{a.summary}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
