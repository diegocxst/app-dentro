import { Link } from 'react-router'
import { relatedFor, helpArticleHref, type HelpArticle } from '@/lib/help'
import type { TenantRole } from '@/lib/db'

/** Cuerpo de un artículo de la guía: resumen, pasos numerados, «Ten en cuenta» y relacionados. */
export function HelpArticleBody({ article, role, onNavigate }: { article: HelpArticle; role: TenantRole | undefined; onNavigate?: () => void }) {
  const related = relatedFor(article, role)
  return (
    <div className="flex flex-col gap-5">
      <p className="m-0 text-ui text-ink-muted">{article.summary}</p>
      <ol className="m-0 flex list-none flex-col gap-3 p-0">
        {article.steps.map((step, i) => (
          <li key={step} className="flex gap-3 text-ui text-ink">
            <span aria-hidden="true" className="flex size-6 shrink-0 items-center justify-center rounded-full bg-lavender text-caption font-bold text-violet">
              {i + 1}
            </span>
            <span className="pt-0.5">{step}</span>
          </li>
        ))}
      </ol>
      {article.notes && article.notes.length > 0 && (
        <section aria-label="Ten en cuenta" className="rounded-md bg-surface p-4">
          <h3 className="m-0 mb-2 font-sans text-caption font-semibold tracking-[0.06em] text-ink-muted uppercase">Ten en cuenta</h3>
          <ul className="m-0 flex flex-col gap-1.5 pl-5 text-ui text-ink">
            {article.notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        </section>
      )}
      {related.length > 0 && (
        <nav aria-label="Artículos relacionados" className="flex flex-col gap-1">
          <span className="text-caption font-semibold text-ink-muted">También te puede servir</span>
          <ul className="m-0 flex list-none flex-wrap gap-x-4 gap-y-1 p-0">
            {related.map((r) => (
              <li key={r.id}>
                <Link to={helpArticleHref(r.id)} onClick={onNavigate} className="inline-flex min-h-11 items-center text-ui font-semibold text-violet">
                  {r.title}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </div>
  )
}
