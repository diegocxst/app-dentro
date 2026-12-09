import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { fetchSignatureImage, type SignatureImage } from '@/data/signatures'
import { rpcErrorMessage } from '@/lib/errors'
import { shortHash } from '@/lib/signatures'

/** Muestra una firma guardada al pedirla (verla queda en la bitácora del paciente). */
export function SignatureViewer({ signatureId, label }: { signatureId: string; label: string }) {
  const [image, setImage] = useState<SignatureImage | null>(null)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const toggle = () => {
    if (open) {
      setOpen(false)
      return
    }
    if (image) {
      setOpen(true)
      return
    }
    setBusy(true)
    setError(null)
    fetchSignatureImage(signatureId)
      .then((img) => {
        setImage(img)
        setOpen(true)
      })
      .catch((e: { code?: string }) => setError(rpcErrorMessage(e)))
      .finally(() => setBusy(false))
  }

  return (
    <div className="flex flex-col gap-2">
      <div>
        <Button type="button" variant="secondary" size="sm" loading={busy} onClick={toggle} aria-expanded={open}>
          {open ? `Ocultar ${label.toLowerCase()}` : `Ver ${label.toLowerCase()}`}
        </Button>
      </div>
      {error && <p className="m-0 text-caption text-error">{error}</p>}
      {open && image && (
        <figure className="m-0 flex flex-col gap-1">
          <img
            src={`data:image/png;base64,${image.png}`}
            alt={`${label} de ${image.signer_name}`}
            className="h-28 w-full max-w-md rounded-md border border-border bg-white object-contain"
          />
          <figcaption className="text-caption text-ink-muted">
            {image.signer_name}
            {image.signer_license ? ` · Cédula ${image.signer_license}` : ''} · Huella {shortHash(image.sha256)}
          </figcaption>
        </figure>
      )}
    </div>
  )
}
