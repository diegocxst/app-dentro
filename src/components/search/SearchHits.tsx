import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { Card } from '@/components/ui/Card'

/** Grupo de resultados de una búsqueda (clínica y dentro - Admin). */
export function SearchGroup({ title, more = false, children }: { title: string; more?: boolean; children: ReactNode }) {
  return (
    <Card as="section" aria-label={title} className="flex flex-col gap-2">
      <h2 className="m-0 text-subtitle">{title}</h2>
      <ul className="m-0 flex list-none flex-col gap-1 p-0">{children}</ul>
      {more && <p className="m-0 px-2 text-caption text-ink-muted">Hay más resultados. Escribe algo más específico para verlos.</p>}
    </Card>
  )
}

export function SearchHit({ to, title, detail, badge }: { to: string; title: string; detail: string; badge?: ReactNode }) {
  return (
    <li>
      <Link to={to} className="flex min-h-11 items-center gap-3 rounded-md px-2 py-2 hover:bg-surface-raised">
        <span className="flex min-w-0 grow flex-col">
          <span className="truncate text-ui font-semibold text-ink">{title}</span>
          {detail && <span className="truncate text-caption text-ink-muted">{detail}</span>}
        </span>
        {badge}
      </Link>
    </li>
  )
}
