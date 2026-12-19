import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { useAuth } from '@/auth/auth-context'
import { disablePush, enablePush, fetchPushKey, restorePush, syncPush } from '@/data/push'
import { useInstall } from '@/hooks/useInstall'
import { OPEN_MESSAGE, pushSupport, readPushChoice, safePath, savePushChoice, type PushState } from '@/lib/push'
import { PushContext } from './push-context'

/** Notificaciones de este dispositivo (M16-B) y apertura de la que se toca con la app abierta. */
export function PushProvider({ children }: { children: ReactNode }) {
  const userId = useAuth().user?.id
  const navigate = useNavigate()
  const { state: app } = useInstall()
  const [key, setKey] = useState<string | null>(null)
  const [state, setState] = useState<PushState | null>(null)
  const [declined, setDeclined] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!userId || pushSupport() === 'unsupported') return
    let current = true
    const check = async () => {
      const [serverKey, active] = await Promise.all([fetchPushKey(), syncPush()])
      if (!current) return
      const choice = readPushChoice(userId)
      // Las tenía aquí y cerró sesión (o el celular las perdió): vuelven solas.
      const on = active || (serverKey !== null && choice === 'on' && (await restorePush(serverKey).catch(() => false)))
      if (!current) return
      if (on) savePushChoice(userId, 'on')
      setDeclined(choice === 'off')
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
      const next = await action()
      setState(next)
      return next
    } catch {
      setError(message)
      return null
    } finally {
      setBusy(false)
    }
  }, [])

  const choose = useCallback(
    (choice: 'on' | 'off') => {
      if (userId) savePushChoice(userId, choice)
      setDeclined(choice === 'off')
    },
    [userId],
  )

  const decline = useCallback(() => choose('off'), [choose])

  const value = useMemo(
    () => ({
      state,
      busy,
      error,
      ask: app === 'running' && state === 'off' && !declined,
      decline,
      enable: async () => {
        if (key && (await run(() => enablePush(key), 'No pudimos activarlas. Revisa tu conexión e inténtalo de nuevo.')) === 'on') choose('on')
      },
      disable: async () => {
        const next = await run(async () => {
          // Si falla la red, este celular ya dejó de recibir: el servidor lo quita en el siguiente envío.
          await disablePush().catch(async (e: unknown) => {
            if (await syncPush().catch(() => false)) throw e
          })
          return 'off'
        }, 'No pudimos apagarlas. Inténtalo de nuevo.')
        if (next === 'off') choose('off')
      },
    }),
    [app, state, declined, busy, error, key, run, choose, decline],
  )
  return <PushContext value={value}>{children}</PushContext>
}
