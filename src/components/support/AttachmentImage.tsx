import { useEffect, useState } from 'react'
import { attachmentUrl } from '@/data/support'

/** Miniatura de una captura con enlace firmado y temporal. */
export function AttachmentImage({ path, index }: { path: string; index: number }) {
  const [state, setState] = useState<{ url: string | null; failed: boolean }>({ url: null, failed: false })
  useEffect(() => {
    let current = true
    attachmentUrl(path).then(
      (url) => current && setState({ url, failed: false }),
      () => current && setState({ url: null, failed: true }),
    )
    return () => {
      current = false
    }
  }, [path])
  const label = `Captura ${index + 1}`
  if (state.failed) return <span className="text-caption text-ink-muted">{label}: no pudimos abrirla.</span>
  if (!state.url) return <span aria-label={`${label}, cargando`} className="block size-24 animate-pulse rounded-md bg-border" />
  return (
    <a href={state.url} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-md border border-border">
      <img src={state.url} alt={label} className="block size-24 object-cover" />
    </a>
  )
}
