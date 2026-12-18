import { useId, type FormEvent } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { Icon } from '@/components/ui/Icon'
import { PLATFORM_SEARCH_PATH, SEARCH_MAX } from '@/lib/search'

/**
 * Buscador de la barra superior: al dar Enter abre los resultados. En la clínica, pacientes, leads y
 * presupuestos (E4-B2); con `admin`, clínicas, tickets, mensajes y anuncios (Diego, 2026-12-18).
 */
export function SearchField({ className, admin = false }: { className?: string; admin?: boolean }) {
  const id = useId()
  const navigate = useNavigate()
  const location = useLocation()
  const path = admin ? PLATFORM_SEARCH_PATH : '/buscar'
  const current = location.pathname === path ? (new URLSearchParams(location.search).get('q') ?? '') : ''
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const q = String(new FormData(e.currentTarget).get('q') ?? '').trim()
    if (q) void navigate(`${path}?${new URLSearchParams({ q }).toString()}`)
  }
  return (
    <form role="search" onSubmit={onSubmit} className={className} data-tour={admin ? undefined : 'buscar'}>
      <label
        htmlFor={id}
        className="flex h-10 items-center gap-2 rounded-sm border border-border bg-surface px-3 text-ink-muted focus-within:outline-2 focus-within:outline-violet"
      >
        <Icon name="buscar" size={18} className="shrink-0" />
        <span className="sr-only">{admin ? 'Buscar en dentro - Admin' : 'Buscar'}</span>
        <input
          id={id}
          key={current}
          name="q"
          defaultValue={current}
          maxLength={admin ? SEARCH_MAX : undefined}
          enterKeyHint="search"
          type="search"
          placeholder={admin ? 'Busca clínicas, tickets o mensajes' : 'Busca pacientes, leads o presupuestos'}
          className="min-w-0 grow border-0 bg-transparent text-ellipsis text-ui text-ink outline-none placeholder:text-ink-muted"
        />
      </label>
    </form>
  )
}
