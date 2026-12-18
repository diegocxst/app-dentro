/** Aviso interno: se abrió algún aviso, hay que volver a contar (campana, mensajes y menú). */
const listeners = new Set<() => void>()

export function onNoticesChanged(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function noticesChanged(): void {
  for (const l of listeners) l()
}
