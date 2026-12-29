import { MENU_GROUPS, SECTIONS, type Section, type SectionId } from '@/app/navigation'
import type { TenantRole } from './db'
import { isManager } from './roles'

/**
 * Qué ve cada rol en el menú y en Configuración (Ajustes-D, decisión 2026-11-24).
 * Solo oculta pantallas: los permisos reales los aplica el servidor (RLS y RPC).
 */

/** Doctores que atienden y no gestionan la clínica (incluye al pasante). */
export const isTreating = (role: TenantRole | undefined) => role === 'doctor' || role === 'doctor_collab' || role === 'doctor_intern'

/** ¿Ve montos? Todos menos el pasante: sin presupuestos, cobros ni comisiones (M6-B2a). */
export const seesMoney = (role: TenantRole | undefined) => Boolean(role) && role !== 'doctor_intern'

export function canSeeSection(role: TenantRole | undefined, id: SectionId): boolean {
  if (!role) return false
  if (isManager(role)) return true
  if (id === 'crece' || id === 'perfil-publico' || id === 'estadisticas') return false
  if (id === 'leads') return role === 'reception'
  if (id === 'presupuestos' || id === 'cobros') return seesMoney(role)
  return true
}

/** Guía de inicio: solo quien arma la clínica. */
export const canSeeGuide = (role: TenantRole | undefined) => isManager(role)

export type ConfigArea = 'identidad' | 'sucursales' | 'tratamientos' | 'perfil'

/** Sin gerencia: solo «Mis datos» y «Tratamientos y precios» («Tu equipo» ya es sección del menú). */
export function canSeeConfig(role: TenantRole | undefined, area: ConfigArea): boolean {
  if (isManager(role)) return true
  return Boolean(role) && (area === 'tratamientos' || area === 'perfil')
}

/** Comisiones: gerencia y doctores (recepción no). */
export const canSeeCommissions = (role: TenantRole | undefined) => isManager(role) || role === 'doctor' || role === 'doctor_collab'
/** Reportes del equipo e historial de cada doctor: solo la dueña o el dueño (M6-B2b). */
export const canSeeReports = (role: TenantRole | undefined) => role === 'owner'

/** Menú lateral del rol. */
export function menuFor(role: TenantRole | undefined): Section[] {
  return SECTIONS.filter((s) => canSeeSection(role, s.id))
}

export type MenuEntry = { kind: 'section'; section: Section } | { kind: 'group'; id: string; label: string; icon: Section['icon']; sections: Section[] }

/**
 * Menú lateral con sus submenús: cada uno va donde estaría su primera sección visible para el rol
 * y lleva solo las que el rol ve, en el orden del submenú.
 */
export function menuTreeFor(role: TenantRole | undefined): MenuEntry[] {
  const visible = menuFor(role)
  const out: MenuEntry[] = []
  for (const s of visible) {
    const group = MENU_GROUPS.find((g) => g.sections.includes(s.id))
    if (!group) out.push({ kind: 'section', section: s })
    else if (!out.some((e) => e.kind === 'group' && e.id === group.id)) {
      out.push({ kind: 'group', id: group.id, label: group.label, icon: group.icon, sections: group.sections.flatMap((id) => visible.filter((x) => x.id === id)) })
    }
  }
  return out
}

/** Barra inferior en móvil: quien no ve Leads tiene Presupuestos (o Seguimientos, el pasante). */
export function mobileTabsFor(role: TenantRole | undefined): SectionId[] {
  const fourth: SectionId = canSeeSection(role, 'leads') ? 'leads' : canSeeSection(role, 'presupuestos') ? 'presupuestos' : 'seguimientos'
  return ['inicio', 'agenda', 'pacientes', fourth]
}
