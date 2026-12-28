import { CRM_GROUP, SECTIONS, type Section, type SectionId } from '@/app/navigation'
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
  if (id === 'crece') return false
  if (id === 'leads') return role === 'reception'
  if (id === 'presupuestos' || id === 'cobros') return seesMoney(role)
  return true
}

/** Guía de inicio: solo quien arma la clínica. */
export const canSeeGuide = (role: TenantRole | undefined) => isManager(role)

export type ConfigArea = 'identidad' | 'sucursales' | 'tratamientos' | 'perfil' | 'publico'

/** Sin gerencia: solo «Mi perfil» y «Tratamientos y precios» («Tu equipo» ya es sección del menú). */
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
 * Menú lateral con el submenú «CRM» (Diego, 2026-12-17): va donde estaría su primera sección
 * visible para el rol y lleva solo las que el rol ve.
 */
export function menuTreeFor(role: TenantRole | undefined): MenuEntry[] {
  const crm = new Set<SectionId>(CRM_GROUP.sections)
  const visible = menuFor(role)
  // En el orden del submenú: Leads, Pacientes, Seguimientos, Cobros.
  const inGroup = CRM_GROUP.sections.flatMap((id) => visible.filter((s) => s.id === id))
  const out: MenuEntry[] = []
  for (const s of visible) {
    if (!crm.has(s.id)) out.push({ kind: 'section', section: s })
    else if (!out.some((e) => e.kind === 'group')) out.push({ kind: 'group', id: CRM_GROUP.id, label: CRM_GROUP.label, icon: CRM_GROUP.icon, sections: inGroup })
  }
  return out
}

/** Barra inferior en móvil: quien no ve Leads tiene Presupuestos (o Seguimientos, el pasante). */
export function mobileTabsFor(role: TenantRole | undefined): SectionId[] {
  const fourth: SectionId = canSeeSection(role, 'leads') ? 'leads' : canSeeSection(role, 'presupuestos') ? 'presupuestos' : 'seguimientos'
  return ['inicio', 'agenda', 'pacientes', fourth]
}
