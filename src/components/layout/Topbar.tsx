import { useId } from 'react'
import { Link } from 'react-router'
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
import { SearchField } from './SearchField'

/** Selector de sucursal. `compact` (celular): solo el icono, junto a la campana; al tocarlo se abre la lista. */
function BranchSelect({ compact = false }: { compact?: boolean }) {
  const { branches, activeBranchId, setActiveBranch } = useWorkspace()
  const id = useId()
  if (branches.length === 0 || !activeBranchId) return null
  return (
    <div
      className={cn(
        'relative flex h-10 shrink-0 items-center rounded-md border border-border bg-surface-raised text-ui font-medium text-ink',
        // Safari cuenta el nombre de la sucursal como ancho aunque la lista sea invisible: sin recortarlo, la página se mueve a los lados.
        compact && 'w-14 overflow-hidden focus-within:outline-2 focus-within:outline-violet',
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
    <header className="sticky top-0 z-20 border-b border-border bg-lavender lg:bg-surface-raised">
      {/* Escritorio y tablet */}
      <div className="hidden min-h-16 items-center gap-3 px-6 py-3 md:flex lg:gap-4 lg:px-8">
        {onOpenMenu && <MenuButton onClick={onOpenMenu} open={menuOpen} />}
        <HomeLogo admin={admin} width={112} />
        {admin && <Badge tone="info">dentro - Admin</Badge>}
        <div className="flex min-w-0 grow justify-end"><SearchField admin={admin} className="max-w-88 min-w-0 grow" /></div>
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
        <SearchField admin={admin} />
      </div>
    </header>
  )
}
