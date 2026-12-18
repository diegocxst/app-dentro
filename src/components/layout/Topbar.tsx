import { useId, type FormEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { BrandLogo } from '@/brand/BrandLogo'
import { HelpButton } from '@/components/help/HelpButton'
import { NotificationBell } from '@/components/notifications/NotificationBell'
import { PlatformBell, PlatformMessages } from '@/components/platform/PlatformBell'
import { Badge } from '@/components/ui/Badge'
import { Icon } from '@/components/ui/Icon'
import { cn } from '@/lib/cn'
import { useWorkspace } from '@/workspace/workspace-context'
import { ClinicSwitcher } from './ClinicSwitcher'
import { NewMenu } from './NewMenu'

function SearchField({ className }: { className?: string }) {
  const id = useId()
  const navigate = useNavigate()
  const location = useLocation()
  const current = location.pathname === '/buscar' ? (new URLSearchParams(location.search).get('q') ?? '') : ''
  // E4-B2: al dar Enter abre los resultados (pacientes, leads y presupuestos).
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const q = String(new FormData(e.currentTarget).get('q') ?? '').trim()
    if (q) void navigate(`/buscar?${new URLSearchParams({ q }).toString()}`)
  }
  return (
    <form role="search" onSubmit={onSubmit} className={className} data-tour="buscar">
      <label
        htmlFor={id}
        className="flex h-10 items-center gap-2 rounded-sm border border-border bg-surface px-3 text-ink-muted focus-within:outline-2 focus-within:outline-violet"
      >
        <Icon name="buscar" size={18} />
        <span className="sr-only">Buscar</span>
        <input
          id={id}
          key={current}
          name="q"
          defaultValue={current}
          enterKeyHint="search"
          type="search"
          placeholder="Busca pacientes, leads o presupuestos"
          className="min-w-0 grow border-0 bg-transparent text-ellipsis text-ui text-ink outline-none placeholder:text-ink-muted"
        />
      </label>
    </form>
  )
}

/** Selector de sucursal. `compact` (celular): solo el icono, junto a la campana; al tocarlo se abre la lista. */
function BranchSelect({ compact = false }: { compact?: boolean }) {
  const { branches, activeBranchId, setActiveBranch } = useWorkspace()
  const id = useId()
  if (branches.length === 0 || !activeBranchId) return null
  return (
    <div
      className={cn(
        'relative flex h-10 shrink-0 items-center rounded-md border border-border bg-surface-raised text-ui font-medium text-ink',
        compact && 'w-14 focus-within:outline-2 focus-within:outline-violet',
      )}
    >
      <Icon name="sucursal" size={compact ? 20 : 18} className={cn('pointer-events-none absolute', compact ? 'left-2.5' : 'left-3 text-ink-muted')} />
      <label htmlFor={id} className="sr-only">
        Sucursal
      </label>
      <select
        id={id}
        value={activeBranchId}
        onChange={(e) => setActiveBranch(e.target.value)}
        className={cn('h-full cursor-pointer appearance-none rounded-md border-0 bg-transparent outline-none', compact ? 'w-full opacity-0' : 'max-w-56 truncate pr-9 pl-9')}
      >
        {branches.map((b) => (
          <option key={b.id} value={b.id}>
            {b.name}
          </option>
        ))}
      </select>
      <Icon name="chevronDown" size={compact ? 14 : 16} strokeWidth={2} className={cn('pointer-events-none absolute text-ink-muted', compact ? 'right-2' : 'right-3')} />
    </div>
  )
}

/** Logotipo de dentro en la barra: lleva a Inicio (o al panel, en dentro - Admin). El de la clínica va en el menú. */
function HomeLogo({ admin, width }: { admin: boolean; width: number }) {
  return (
    <Link to={admin ? '/plataforma' : '/'} aria-label={admin ? 'dentro, ir al panel' : 'dentro, ir a Inicio'} className="flex h-11 shrink-0 items-center rounded-md">
      <BrandLogo width={width} />
    </Link>
  )
}

function MenuButton({ onClick, open }: { onClick: () => void; open: boolean }) {
  return (
    <button
      type="button"
      aria-label="Abrir menú"
      aria-haspopup="dialog"
      data-tour="menu guia"
      aria-expanded={open}
      onClick={onClick}
      className="-ml-2 flex size-11 shrink-0 items-center justify-center rounded-md text-ink hover:bg-violet/10 lg:hidden"
    >
      <Icon name="menu" size={22} />
    </button>
  )
}

/**
 * Barra superior (Diego, 2026-12-18): el logotipo de dentro a la izquierda y el buscador antes de las
 * sucursales. En celular y tableta, donde está ☰, lleva un fondo lila suave.
 */
export function Topbar({ onOpenMenu, menuOpen = false, admin = false }: { onOpenMenu?: () => void; menuOpen?: boolean; admin?: boolean }) {
  return (
    <header className={cn('sticky top-0 z-20 border-b bg-lavender lg:bg-surface-raised', admin ? 'border-b-4 border-night' : 'border-border')}>
      {/* Escritorio y tablet */}
      <div className="hidden min-h-16 items-center gap-3 px-6 py-3 md:flex lg:gap-4 lg:px-8">
        {onOpenMenu && <MenuButton onClick={onOpenMenu} open={menuOpen} />}
        <HomeLogo admin={admin} width={112} />
        {admin && <Badge tone="info">dentro - Admin</Badge>}
        <div className="flex min-w-0 grow justify-end">{!admin && <SearchField className="max-w-88 min-w-0 grow" />}</div>
        {!admin && <ClinicSwitcher />}
        {!admin && <BranchSelect />}
        {!admin && <HelpButton />}
        {admin && <PlatformMessages />}
        {admin ? <PlatformBell /> : <NotificationBell />}
        {!admin && (
          <div data-tour="nuevo" className="hidden lg:block">
            <NewMenu variant="button" />
          </div>
        )}
      </div>

      {/* Móvil */}
      <div className="flex flex-col gap-3 px-4 pt-[max(12px,env(safe-area-inset-top))] pb-3 md:hidden">
        <div className="relative flex items-center gap-1 min-[360px]:gap-2">
          {onOpenMenu && <MenuButton onClick={onOpenMenu} open={menuOpen} />}
          <HomeLogo admin={admin} width={92} />
          {admin && <Badge tone="info">Admin</Badge>}
          <div className="ml-auto flex shrink-0 items-center gap-1 min-[360px]:gap-2">
            {!admin && <HelpButton />}
            {!admin && <BranchSelect compact />}
            {admin && <PlatformMessages />}
            {admin ? <PlatformBell /> : <NotificationBell />}
          </div>
        </div>
        {!admin && <SearchField />}
      </div>
    </header>
  )
}
