import type { IconName } from '@/components/ui/Icon'

export type SectionId =
  | 'inicio'
  | 'agenda'
  | 'leads'
  | 'pacientes'
  | 'presupuestos'
  | 'cobros'
  | 'seguimientos'
  | 'notificaciones'
  | 'anuncios'
  | 'doctores'
  | 'perfil-publico'
  | 'estadisticas'
  | 'crece'
  | 'configuracion'

export type Section = {
  id: SectionId
  label: string
  path: string
  icon: IconName
  /** Texto del estado vacío de la página. */
  empty: { title: string; description: string }
}

export const PUBLIC_PROFILE_PATH = '/mi-perfil'
export const PROFILE_STATS_PATH = '/mi-perfil/estadisticas'

/** Las secciones del menú, en el orden del mockup `Menu.dc.html` (más «Anuncios», M15-B3). */
export const SECTIONS: readonly Section[] = [
  {
    id: 'inicio',
    label: 'Inicio',
    path: '/',
    icon: 'inicio',
    empty: {
      title: 'Tu negocio, por dentro',
      description: 'Aquí verás lo cobrado, los presupuestos por cerrar, las citas de hoy y los leads nuevos en cuanto empieces a registrarlos.',
    },
  },
  {
    id: 'agenda',
    label: 'Agenda',
    path: '/agenda',
    icon: 'agenda',
    empty: {
      title: 'Tu agenda está vacía',
      description: 'Aquí verás las citas por doctor y unidad dental. Agenda tu primera cita y aparecerá en este espacio.',
    },
  },
  {
    id: 'leads',
    label: 'Leads',
    path: '/leads',
    icon: 'leads',
    empty: {
      title: 'Aún no tienes leads',
      description: 'Los interesados que lleguen por Meta, tu perfil público o que registres a mano se ordenan aquí por etapa.',
    },
  },
  {
    id: 'pacientes',
    label: 'Pacientes',
    path: '/pacientes',
    icon: 'pacientes',
    empty: {
      title: 'Aún no tienes pacientes',
      description: 'Registra a tu primer paciente o importa tu lista. Aquí tendrás su ficha, citas, presupuestos y documentos.',
    },
  },
  {
    id: 'presupuestos',
    label: 'Presupuestos',
    path: '/presupuestos',
    icon: 'presupuestos',
    empty: {
      title: 'Aún no tienes presupuestos',
      description: 'Crea un presupuesto con el PDF de tu clínica y dale seguimiento hasta que se acepte.',
    },
  },
  {
    id: 'cobros',
    label: 'Cobros',
    path: '/cobros',
    icon: 'cobros',
    empty: {
      title: 'Aún no hay cobros',
      description: 'Cuando registres un pago o envíes un link de pago, lo verás aquí. El dinero va directo a la cuenta de tu clínica.',
    },
  },
  {
    id: 'seguimientos',
    label: 'Seguimientos',
    path: '/seguimientos',
    icon: 'seguimientos',
    empty: {
      title: 'No tienes seguimientos pendientes',
      description: 'Aquí aparecerán las tareas para que ningún presupuesto se pierda y ningún paciente se olvide.',
    },
  },
  {
    id: 'notificaciones',
    label: 'Notificaciones',
    path: '/notificaciones',
    icon: 'notificaciones',
    empty: {
      title: 'No tienes notificaciones',
      description: 'Aquí verás las tareas que te asignen, las de hoy, las vencidas, tus recordatorios y los presupuestos sin respuesta.',
    },
  },
  {
    id: 'anuncios',
    label: 'Anuncios',
    path: '/anuncios',
    icon: 'anuncios',
    empty: {
      title: 'No hay anuncios',
      description: 'Aquí verás los anuncios de tu clínica y de dentro: cambios de horario, juntas, novedades.',
    },
  },
  {
    id: 'doctores',
    label: 'Tu equipo',
    path: '/equipo',
    icon: 'doctores',
    empty: {
      title: 'Aún no hay nadie en tu equipo',
      description: 'Invita a tu equipo. Cada doctor ve solo sus pacientes, su agenda y sus comisiones.',
    },
  },
  {
    id: 'perfil-publico',
    label: 'Perfil público',
    path: PUBLIC_PROFILE_PATH,
    icon: 'mundo',
    empty: { title: 'Tu perfil público', description: 'Tu página en dentro.mx, para que te encuentren y te dejen sus datos.' },
  },
  {
    id: 'estadisticas',
    label: 'Estadísticas',
    path: PROFILE_STATS_PATH,
    icon: 'estadisticas',
    empty: { title: 'Aún no hay visitas', description: 'Aquí verás cuántas personas ven tu perfil público y cuántas te contactan.' },
  },
  {
    id: 'crece',
    label: 'Crece tu clínica',
    path: '/crece',
    icon: 'crece',
    empty: {
      title: 'Crece tu clínica',
      description: 'Aquí encontrarás servicios para atraer más pacientes. Muy pronto verás el catálogo.',
    },
  },
  {
    id: 'configuracion',
    label: 'Configuración',
    path: '/configuracion',
    icon: 'configuracion',
    empty: {
      title: 'Configura tu clínica',
      description: 'Identidad, sucursales, unidades dentales, tratamientos y precios. Lo que ajustes aquí se usa en toda la app.',
    },
  },
]

type MenuGroupDef = { id: string; label: string; icon: IconName; sections: readonly SectionId[] }
/**
 * Submenús del menú lateral: «CRM» (Diego, 2026-12-17) y «Mi perfil» (Diego, 2026-12-29).
 * La barra inferior del móvil no cambia.
 */
export const MENU_GROUPS: readonly MenuGroupDef[] = [
  { id: 'crm', label: 'CRM', icon: 'crm', sections: ['leads', 'pacientes', 'seguimientos', 'cobros'] },
  { id: 'mi-perfil', label: 'Mi perfil', icon: 'perfil', sections: ['perfil-publico', 'estadisticas'] },
]

export const GUIDE_PATH = '/guia'

/** Opciones del botón "+ Nuevo" (llevan a la sección donde se creará cada cosa). */
export const NEW_ACTIONS: readonly { label: string; path: string; icon: IconName; managersOnly?: boolean; section?: SectionId }[] = [
  { label: 'Cita', path: '/agenda/nueva', icon: 'agenda' },
  { label: 'Paciente', path: '/pacientes/nuevo', icon: 'pacientes' },
  { label: 'Lead', path: '/leads/nuevo', icon: 'leads', section: 'leads' },
  { label: 'Presupuesto', path: '/presupuestos/nuevo', icon: 'presupuestos', section: 'presupuestos' },
  // Invitar a un doctor al equipo: solo la dueña y la administración.
  { label: 'Doctor', path: '/doctores/nuevo', icon: 'doctores', managersOnly: true },
]

export function sectionById(id: SectionId): Section {
  const s = SECTIONS.find((x) => x.id === id)
  if (!s) throw new Error(`Sección desconocida: ${id}`)
  return s
}
