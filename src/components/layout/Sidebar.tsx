import { useId, useState } from 'react'
import { NavLink, useLocation } from 'react-router'
import type { Section } from '@/app/navigation'
import { GUIDE_PATH } from '@/app/navigation'
import { useAuth } from '@/auth/auth-context'
import { canSeeGuide, menuTreeFor } from '@/lib/access'
import { memberName } from '@/lib/doctors'
import { roleTag, withTitle } from '@/lib/identity'
import { Icon } from '@/components/ui/Icon'
import { useClinic } from '@/lib/clinic-context'
import { cn } from '@/lib/cn'
import { PLATFORM_ANNOUNCEMENTS_PATH } from '@/lib/announcements'
import { PLATFORM_TICKETS_PATH, SUPPORT_PATH } from '@/lib/support'
import { PLATFORM_VISITORS_PATH } from '@/lib/visitorChat'
import { useWorkspace } from '@/workspace/workspace-context'
import { ClinicAvatar } from './ClinicAvatar'
import { SignOutButton } from './SignOutButton'

/**
 * Menú lateral (fondo `night`). Réplica de `Menu.dc.html`. En móvil se abre como panel desde ☰.
 * Arriba (clínica) y abajo (guía, soporte y sesión) quedan fijos: solo se desliza la lista del centro.
 */
export function Sidebar({ label = 'Menú principal' }: { label?: string }) {
  const clinic = useClinic()
  const { user } = useAuth()
  const { state, active } = useWorkspace()
  const role = active?.role
  // Quién entra: «Dra. Ana Ruiz · Doctor/a» bajo el logo; su correo, bajo «Cerrar sesión» (Ajustes-D).
  const me = active
    ? {
        line: [
          withTitle(state.status === 'ready' ? (state.profile?.title ?? '') : '', memberName(active.display_name ?? '', state.status === 'ready' ? (state.profile?.full_name ?? '') : '')),
          roleTag(active.role, active.tenant.owner_title),
        ]
          .filter(Boolean)
          .join(' · '),
        email: user?.email ?? '',
      }
    : null
  return (
    <nav
      aria-label={label}
      data-tour="menu"
      className="sticky top-0 flex h-dvh w-62 shrink-0 flex-col overflow-y-auto bg-night night-glow px-4 pt-6 pb-[max(24px,env(safe-area-inset-bottom))] text-on-night"
    >
      <div className="flex shrink-0 flex-col gap-3 border-b border-night-border px-2 pt-1 pb-4">
        <ClinicAvatar />
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="font-display text-[17px] leading-[22px] font-bold break-words">{clinic.displayName}</span>
          <span className="text-caption text-on-night-muted">{me ? me.line : clinic.ownerLine}</span>
        </div>
      </div>

      {/* Con poca altura (celular acostado) el centro conserva un mínimo y se desliza todo el menú. */}
      <div data-testid="menu-scroll" className="-mx-4 flex min-h-40 grow basis-0 flex-col gap-6 overflow-y-auto overscroll-contain px-4 py-4 [scrollbar-color:var(--night-active)_transparent] [scrollbar-width:thin]">
      {/* M15-B1: dentro - Admin va hasta arriba; luego el separador y el menú de la clínica. */}
      {state.status === 'ready' && state.isPlatformAdmin && (
        <div role="group" aria-label="Administración de dentro" className="flex flex-col gap-1 border-b border-night-border pb-3">
          <span className="px-3 text-micro font-semibold tracking-wide text-on-night-muted uppercase">Administración</span>
          <NavLink
            to="/plataforma"
            end
            className={({ isActive }) =>
              cn(
                'flex min-h-11 items-center gap-3 rounded-nav px-3 text-ui font-medium no-underline transition-colors',
                isActive ? 'bg-night-active text-on-night' : 'text-on-night-muted hover:bg-night-raised hover:text-on-night',
              )
            }
          >
            <Icon name="admin" />
            <span className="grow">dentro - Admin</span>
          </NavLink>
          <NavLink
            to={PLATFORM_TICKETS_PATH}
            className={({ isActive }) =>
              cn(
                'flex min-h-11 items-center gap-3 rounded-nav px-3 text-ui font-medium no-underline transition-colors',
                isActive ? 'bg-night-active text-on-night' : 'text-on-night-muted hover:bg-night-raised hover:text-on-night',
              )
            }
          >
            <Icon name="ayuda" />
            <span className="grow">Tickets de soporte</span>
          </NavLink>
          <NavLink
            to={PLATFORM_VISITORS_PATH}
            className={({ isActive }) =>
              cn(
                'flex min-h-11 items-center gap-3 rounded-nav px-3 text-ui font-medium no-underline transition-colors',
                isActive ? 'bg-night-active text-on-night' : 'text-on-night-muted hover:bg-night-raised hover:text-on-night',
              )
            }
          >
            <Icon name="mensajes" />
            <span className="grow">Mensajes de visitantes</span>
          </NavLink>
          <NavLink
            to={PLATFORM_ANNOUNCEMENTS_PATH}
            className={({ isActive }) =>
              cn(
                'flex min-h-11 items-center gap-3 rounded-nav px-3 text-ui font-medium no-underline transition-colors',
                isActive ? 'bg-night-active text-on-night' : 'text-on-night-muted hover:bg-night-raised hover:text-on-night',
              )
            }
          >
            <Icon name="anuncios" />
            <span className="grow">Anuncios de dentro</span>
          </NavLink>
        </div>
      )}

      <ul className="m-0 flex list-none flex-col gap-1 p-0">
        {menuTreeFor(role).map((e) =>
          e.kind === 'section' ? (
            <li key={e.section.id}>
              <SectionLink section={e.section} />
            </li>
          ) : (
            <li key={e.id}>
              <MenuGroup label={e.label} icon={e.icon} sections={e.sections} />
            </li>
          ),
        )}
      </ul>

      </div>

      <div className="flex shrink-0 flex-col gap-3 border-t border-night-border pt-3">
      <div className="flex flex-col gap-1">
      {canSeeGuide(role) && (
      <NavLink
        to={GUIDE_PATH}
        data-tour="guia"
        className={({ isActive }) =>
          cn(
            'flex min-h-11 items-center gap-2.5 rounded-nav px-3 text-caption font-semibold text-on-night no-underline',
            isActive ? 'bg-night-active' : 'bg-night-raised hover:bg-night-active',
          )
        }
      >
        <Icon name="ayuda" size={18} className="text-turquoise" />
        <span className="grow">Guía de inicio</span>
        <span className="text-label font-normal text-on-night-muted tabular" aria-label={`${clinic.guide.done} de ${clinic.guide.total} listos`}>
          {clinic.guide.done}/{clinic.guide.total}
        </span>
      </NavLink>
      )}

      {/* M15-B2-A: Ayuda y soporte, junto a la Guía de inicio, para todos los roles. */}
      <NavLink
        to={SUPPORT_PATH}
        className={({ isActive }) =>
          cn(
            'flex min-h-11 items-center gap-2.5 rounded-nav px-3 text-caption font-semibold text-on-night no-underline',
            isActive ? 'bg-night-active' : 'hover:bg-night-raised',
          )
        }
      >
        <Icon name="ayuda" size={18} className="text-on-night-muted" />
        <span className="grow">Ayuda y soporte</span>
      </NavLink>
      </div>

      <div className="flex flex-col">
        <SignOutButton tone="night" />
        {me?.email && <span className="truncate px-3 pb-1 text-micro text-on-night-muted">{me.email}</span>}
      </div>

      <div className="flex items-center gap-2 border-t border-night-border px-2 pt-3">
        <span className="text-micro text-on-night-muted">Hecho con</span>
        <img src="/brand/dentro-horizontal-negativo.svg" alt="dentro" width={72} height={22} className="block h-auto w-18" />
      </div>
      </div>
    </nav>
  )
}

const linkClass = (isActive: boolean, growth = false) =>
  cn(
    'flex min-h-11 items-center gap-3 rounded-nav px-3 text-ui font-medium no-underline transition-colors',
    isActive ? 'bg-night-active text-on-night' : cn(growth ? 'text-on-night-growth' : 'text-on-night-muted', 'hover:bg-night-raised hover:text-on-night'),
  )

function SectionLink({ section: s, nested = false }: { section: Section; nested?: boolean }) {
  return (
    <NavLink to={s.path} end={s.path === '/'} className={({ isActive }) => cn(linkClass(isActive, s.id === 'crece'), nested && 'pl-6')}>
      <Icon name={s.icon} size={nested ? 18 : 20} />
      <span className="grow">{s.label}</span>
    </NavLink>
  )
}

const GROUP_KEY = 'dentro.menu.crm'

/** Submenú plegable (CRM, Diego 2026-12-17). Abierto de inicio; recuerda la elección en este equipo. */
function MenuGroup({ label, icon, sections }: { label: string; icon: Section['icon']; sections: Section[] }) {
  const id = useId()
  const { pathname } = useLocation()
  const [open, setOpen] = useState(() => {
    try {
      return localStorage.getItem(GROUP_KEY) !== 'closed'
    } catch {
      return true
    }
  })
  const inside = sections.some((s) => pathname === s.path || pathname.startsWith(`${s.path}/`))
  const toggle = () => {
    const next = !open
    setOpen(next)
    try {
      localStorage.setItem(GROUP_KEY, next ? 'open' : 'closed')
    } catch {
      // Sin almacenamiento (modo privado): solo se pliega en esta visita.
    }
  }
  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={toggle}
        className={cn(linkClass(inside && !open), 'w-full text-left', inside && 'text-on-night')}
      >
        <Icon name={icon} />
        <span className="grow">{label}</span>
        <Icon name="chevronDown" size={16} className={cn('transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <ul id={id} aria-label={label} className="m-0 flex list-none flex-col gap-1 p-0">
          {sections.map((s) => (
            <li key={s.id}>
              <SectionLink section={s} nested />
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
