import { useEffect, useRef } from 'react'

/**
 * Revisa en segundo plano si la clínica cambió: al entrar a otra sección (cambia la ruta)
 * y al volver a la pestaña. La primera carga ya trae los datos, así que no se repite.
 */
export function useRevalidateOnNavigate(pathname: string, revalidate: () => void) {
  const first = useRef(true)
  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    revalidate()
  }, [pathname, revalidate])

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') revalidate()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [revalidate])
}
