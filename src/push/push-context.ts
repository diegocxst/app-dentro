import { createContext, useContext } from 'react'
import type { PushState } from '@/lib/push'

export type PushValue = {
  /** `null` mientras se revisa, o si el servidor aún no puede enviar. */
  state: PushState | null
  busy: boolean
  error: string | null
  enable: () => Promise<void>
  disable: () => Promise<void>
}

export const PushContext = createContext<PushValue>({ state: null, busy: false, error: null, enable: async () => undefined, disable: async () => undefined })
export const usePush = () => useContext(PushContext)
