import type { SVGProps } from 'react'

/** Trazos tomados de los mockups aprobados (docs/diseno/pantallas). */
const PATHS = {
  inicio: 'M3 11l9-7 9 7M5 10v10h14V10M10 20v-5h4v5',
  agenda: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
  leads: 'M4 13l3-8h10l3 8v6H4zM4 13h5l1 2h4l1-2h5',
  pacientes: 'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 20c0-3 3-5 6-5s6 2 6 5M16 5a3 3 0 0 1 0 6M18 15c2 .5 3 2.5 3 5',
  presupuestos: 'M6 3h9l4 4v14H6zM15 3v4h4M9 12h7M9 16h7',
  cobros: 'M3 6h18v12H3zM3 10h18M7 15h3',
  seguimientos: 'M4 4h16v16H4zM8 12l3 3 5-6',
  doctores: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM5 21c0-4 3-6 7-6s7 2 7 6',
  crece: 'M3 17l6-6 4 4 8-8M15 7h6v6',
  configuracion: 'M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M14 4v4M8 10v4M16 16v4',
  mas: 'M5 12h.01M12 12h.01M19 12h.01',
  ayuda: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.5v.7M12 17h.01',
  mensajes: 'M4 5h16v11H10l-5 4v-4H4zM8 9h8M8 12h5',
  celular: 'M8 3h8a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM11 18h2',
  compartir: 'M12 15V3M8 7l4-4 4 4M7 11H5v10h14V11h-2',
  agregar: 'M6 4h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM12 8v8M8 12h8',
  menuPagina: 'M4 7h16M4 12h16M4 17h9',
  menuVertical: 'M12 5h.01M12 12h.01M12 19h.01',
  buscar: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4',
  sucursal: 'M12 21s-7-6.5-7-12a7 7 0 0 1 14 0c0 5.5-7 12-7 12zM12 6.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z',
  chevronDown: 'M6 9l6 6 6-6',
  chevronRight: 'M9 6l6 6-6 6',
  notificaciones: 'M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4',
  // Megáfono clásico con asa (Diego, 2026-12-17).
  anuncios: 'M11 6a13 13 0 0 0 8.4-2.8A1 1 0 0 1 21 4v12a1 1 0 0 1-1.6.8A13 13 0 0 0 11 14H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2zM6 14a12 12 0 0 0 2.4 7.2 2 2 0 0 0 3.2-2.4A8 8 0 0 1 10 14M8 6v8',
  // CRM: embudo de ventas (Diego, 2026-12-17).
  crm: 'M10 20a1 1 0 0 0 .55.9l2 1A1 1 0 0 0 14 21v-7a2 2 0 0 1 .52-1.34l7.22-7.99A1 1 0 0 0 21 3H3a1 1 0 0 0-.74 1.67l7.22 7.99A2 2 0 0 1 10 14z',
  mas_nuevo: 'M12 5v14M5 12h14',
  mundo: 'M3 12a9 9 0 1 0 18 0a9 9 0 0 0-18 0M3.6 9h16.8M3.6 15h16.8M11.5 3a17 17 0 0 0 0 18M12.5 3a17 17 0 0 1 0 18',
  estadisticas: 'M4 20h16M6 16v-4M11 16V8M16 16V4',
  perfil: 'M4 5h16v14H4zM9 12a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM6 16c.3-1.5 1.5-2.3 3-2.3s2.7.8 3 2.3M15 9h2.5M15 13h2.5',
  check: 'M5 12l5 5 9-10',
  menu: 'M4 7h16M4 12h16M4 17h16',
  cerrar: 'M6 6l12 12M18 6L6 18',
  admin: 'M12 3l7 3v5c0 4.5-3 8.3-7 10-4-1.7-7-5.5-7-10V6zM9 12l2 2 4-4',
  luna: 'M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5z',
  refresh: 'M20 11a8 8 0 1 0-2.34 5.66M20 4v7h-7',
  sinConexion: 'M2 8.8a15 15 0 0 1 4.2-2.6M9.9 5.2A15 15 0 0 1 22 8.8M5 12.9a10 10 0 0 1 5.2-2.7M15.6 10.6A10 10 0 0 1 19 12.9M8.5 16.4a5 5 0 0 1 7 0M12 20h.01M3 3l18 18',
} as const

export type IconName = keyof typeof PATHS

type IconProps = Omit<SVGProps<SVGSVGElement>, 'name'> & {
  name: IconName
  size?: number
  strokeWidth?: number
}

export function Icon({ name, size = 20, strokeWidth = 1.8, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      <path d={PATHS[name]} />
    </svg>
  )
}
