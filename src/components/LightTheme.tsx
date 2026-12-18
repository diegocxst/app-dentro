import { useLayoutEffect, type ReactNode } from 'react'
import { applyStoredTheme } from '@/lib/theme'

/**
 * Muestra su contenido siempre en modo día, sin cambiar lo que eligió la persona; al salir
 * vuelve su tema. Envuelve la ruta completa para cubrir también la carga y las redirecciones.
 */
export function LightTheme({ children }: { children: ReactNode }) {
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = 'light'
    return applyStoredTheme
  }, [])
  return children
}
