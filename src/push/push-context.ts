import { createContext, useContext } from 'react'
import type { PushState } from '@/lib/push'

export type PushValue = {
  /** `null` mientras se revisa, o si el servidor aún no puede enviar. */
  state: PushState | null
  busy: boolean
  error: string | null
  /** Toca preguntarle si las activa: abrió dentro como app y aún no contesta en este dispositivo. */
  ask: boolean
  enable: () => Promise<void>
  disable: () => Promise<void>
  /** «Ahora no»: no se vuelve a preguntar; quedan en Configuración. */
  decline: () => void
}

export const PushContext = createContext<PushValue>({ state: null, busy: false, error: null, ask: false, enable: async () => undefined, disable: async () => undefined, decline: () => undefined })
export const usePush = () => useContext(PushContext)
