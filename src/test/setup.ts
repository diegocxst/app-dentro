import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach, vi } from 'vitest'
import { resetFakeSupabase } from './fakeSupabase'
import { TEST_PNG } from './signing'

// Ninguna prueba habla con Supabase: el cliente se reemplaza por uno simulado.
vi.mock('@/lib/supabase', async () => ({ supabase: (await import('./fakeSupabase')).fakeSupabase }))

// jsdom no implementa URL.createObjectURL (vista previa de archivos).
let blobs = 0
URL.createObjectURL = () => `blob:prueba/${++blobs}`
URL.revokeObjectURL = () => undefined

// jsdom no implementa canvas: el recuadro de firma usa un contexto que no dibuja y un PNG fijo.
// (Las pruebas que generan PDF de verdad corren en Node, sin DOM.)
if (typeof HTMLCanvasElement !== 'undefined') {
  const noopContext = new Proxy({}, { get: () => () => undefined, set: () => true })
  HTMLCanvasElement.prototype.getContext = (() => noopContext) as unknown as HTMLCanvasElement['getContext']
  HTMLCanvasElement.prototype.toDataURL = () => TEST_PNG
}

afterEach(() => {
  resetFakeSupabase()
  if (typeof window === 'undefined') return
  cleanup()
  window.history.replaceState(null, '', '/')
  window.localStorage.clear()
})
