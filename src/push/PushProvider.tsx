import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { useAuth } from '@/auth/auth-context'
import { disablePush, enablePush, fetchPushKey, syncPush } from '@/data/push'
import { OPEN_MESSAGE, pushSupport, safePath, type PushState } from '@/lib/push'
import { PushContext } from './push-context'

/** Notificaciones de este dispositivo (M16-B) y apertura de la que se toca con la app abierta. */
export function PushProvider({ children }: { children: ReactNode }) {
  const userId = useAuth().user?.id
  const navigate = useNavigate()
  const [key, setKey] = useState<string | null>(null)
  const [state, setState] = useState<PushState | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!userId || pushSupport() === 'unsupported') return
    let current = true
    const check = async () => {
      const [serverKey, on] = await Promise.all([fetchPushKey(), syncPush()])
      if (!current) return
      setKey(serverKey)
      const support = pushSupport()
      setState(serverKey === null ? null : on && support === 'off' ? 'on' : support)
    }
    // Sin conexión no se ofrecen; se revisa de nuevo al volver a abrir.
    check().catch(() => undefined)
    return () => {
      current = false
    }
  }, [userId])

  useEffect(() => {
    if (!('serviceWorker' in navigator)) return
    const onMessage = (e: MessageEvent) => {
      const data = e.data as { type?: unknown; path?: unknown } | null
      if (data?.type !== OPEN_MESSAGE || typeof data.path !== 'string' || !data.path.startsWith('/abrir?')) return
      const query = new URLSearchParams(data.path.slice('/abrir?'.length))
      query.set('ir', safePath(query.get('ir')))
      void navigate(`/abrir?${query.toString()}`)
    }
    const worker = navigator.serviceWorker
    worker.addEventListener('message', onMessage)
    return () => worker.removeEventListener('message', onMessage)
  }, [navigate])

  const run = useCallback(async (action: () => Promise<PushState>, message: string) => {
    setBusy(true)
    setError(null)
    try {
      setState(await action())
    } catch {
      setError(message)
    } finally {
      setBusy(false)
    }
  }, [])

  const value = useMemo(
    () => ({
      state,
      busy,
      error,
      enable: async () => {
        if (key) await run(() => enablePush(key), 'No pudimos activarlas. Revisa tu conexión e inténtalo de nuevo.')
      },
      disable: () =>
        run(async () => {
          // Si falla la red, este celular ya dejó de recibir: el servidor lo quita en el siguiente envío.
          await disablePush().catch(async (e: unknown) => {
            if (await syncPush().catch(() => false)) throw e
          })
          return 'off'
        }, 'No pudimos apagarlas. Inténtalo de nuevo.'),
    }),
    [state, busy, error, key, run],
  )
  return <PushContext value={value}>{children}</PushContext>
}
