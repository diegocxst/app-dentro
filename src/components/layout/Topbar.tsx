import { useId, type FormEvent } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { HelpButton } from '@/components/help/HelpButton'
import { NotificationBell } from '@/components/notifications/NotificationBell'
import { PlatformBell } from '@/components/platform/PlatformBell'
import { Badge } from '@/components/ui/Badge'
import { Icon } from '@/components/ui/Icon'
import { cn } from '@/lib/cn'
import { useClinic } from '@/lib/clinic-context'
import { useWorkspace } from '@/workspace/workspace-context'
import { ClinicSwitcher } from './ClinicSwitcher'
import { ClinicAvatar } from './ClinicAvatar'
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

function BranchSelect() {
  const { branches, activeBranchId, setActiveBranch } = useWorkspace()
  const id = useId()
  if (branches.length === 0 || !activeBranchId) return null
  return (
    <div className="relative flex h-10 shrink-0 items-center rounded-md border border-border bg-surface-raised text-ui font-medium text-ink">
      <Icon name="sucursal" size={18} className="pointer-events-none absolute left-3 text-ink-muted" />
      <label htmlFor={id} className="sr-only">
        Sucursal
      </label>
      <select
        id={id}
        value={activeBranchId}
        onChange={(e) => setActiveBranch(e.target.value)}
        className="h-full max-w-56 cursor-pointer appearance-none truncate rounded-md border-0 bg-transparent pr-9 pl-9 outline-none"
      >
        {branches.map((b) => (
          <option key={b.id} value={b.id}>
            {b.name}
          </option>
        ))}
      </select>
      <Icon name="chevronDown" size={16} strokeWidth={2} className="pointer-events-none absolute right-3 text-ink-muted" />
    </div>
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
      className="-ml-2 flex size-11 shrink-0 items-center justify-center rounded-md text-ink hover:bg-lavender lg:hidden"
    >
      <Icon name="menu" size={22} />
    </button>
  )
}

/** Barra superior. Réplica de `Barra.dc.html` (escritorio) y del encabezado de `Movil-MiDia.dc.html` (móvil). */
export function Topbar({ onOpenMenu, menuOpen = false, admin = false }: { onOpenMenu?: () => void; menuOpen?: boolean; admin?: boolean }) {
  const clinic = useClinic()
  const { branches, activeBranchId } = useWorkspace()
  const branchName = branches.find((b) => b.id === activeBranchId)?.name
  return (
    <header className={cn('sticky top-0 z-20 border-b bg-surface-raised', admin ? 'border-b-4 border-night' : 'border-border')}>
      {/* Escritorio y tablet */}
      <div className="hidden min-h-16 items-center gap-3 px-6 py-3 md:flex lg:gap-4 lg:px-8">
        <div className="flex shrink-0 items-center gap-3 lg:hidden">
          {onOpenMenu && <MenuButton onClick={onOpenMenu} open={menuOpen} />}
          <ClinicAvatar size="md" />
          <span className="font-display text-ui font-bold">{clinic.displayName}</span>
        </div>
        {admin ? (
          <Badge tone="info">dentro - Admin</Badge>
        ) : (
          <SearchField className="max-w-120 min-w-0 flex-[1_1_200px]" />
        )}
        <div className="grow" />
        {!admin && <ClinicSwitcher />}
        {!admin && <BranchSelect />}
        {!admin && <HelpButton />}
        {admin ? <PlatformBell /> : <NotificationBell />}
        {!admin && (
          <div data-tour="nuevo" className="hidden lg:block">
            <NewMenu variant="button" />
          </div>
        )}
      </div>

      {/* Móvil */}
      <div className="flex flex-col gap-3 px-4 pt-[max(12px,env(safe-area-inset-top))] pb-3 md:hidden">
        <div className="flex items-center gap-3">
          {onOpenMenu && <MenuButton onClick={onOpenMenu} open={menuOpen} />}
          <ClinicAvatar size="md" />
          <div className="flex min-w-0 grow flex-col">
            <span className="truncate font-display text-ui font-bold">{admin ? 'dentro - Admin' : clinic.displayName}</span>
            <span className="truncate text-label font-normal text-ink-muted">{admin ? 'Panel de la plataforma' : branchName}</span>
          </div>
          {!admin && <HelpButton />}
          {admin ? <PlatformBell /> : <NotificationBell />}
        </div>
        {!admin && <SearchField />}
      </div>
    </header>
  )
}
