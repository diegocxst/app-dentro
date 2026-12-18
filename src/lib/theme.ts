// Modo nocturno (ajuste de diseño, 2026-12-17). Se guarda por dispositivo; sin elección,
// la app sigue el tema del sistema. `index.html` aplica lo guardado antes de pintar, con
// la misma clave, para que no parpadee al cargar.

export type Theme = 'light' | 'dark'

export const THEME_KEY = 'dentro.theme'

/** Lo que eligió la persona en este dispositivo; null = como el sistema. */
export function chosenTheme(): Theme | null {
  const value = document.documentElement.dataset.theme
  return value === 'light' || value === 'dark' ? value : null
}

export function setTheme(theme: Theme): void {
  document.documentElement.dataset.theme = theme
  try {
    window.localStorage.setItem(THEME_KEY, theme)
  } catch {
    // Sin almacenamiento (Safari bloqueado): vale hasta cerrar la pestaña.
  }
}
