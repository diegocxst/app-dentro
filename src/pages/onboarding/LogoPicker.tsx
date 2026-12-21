import { useCallback, useEffect, useId, useRef, useState, type DragEvent } from 'react'
import { Button } from '@/components/ui/Button'
import { cn } from '@/lib/cn'
import { LOGO_CROP_START, logoProblem, type ImageSize, type LogoBackground, type LogoCrop } from '@/lib/logo'
import { readImageSize, renderLogo } from '@/lib/logoRender'
import { LogoCropDialog } from './LogoCropDialog'

/** Imagen original con su encuadre: permite volver a ajustar sin perder lo recortado. */
type Source = { file: File; size: ImageSize; crop: LogoCrop; background: LogoBackground }

const WHITE = '#FFFFFF'

type Props = {
  file: File | null
  /** URL local para previsualizar `file`. */
  previewUrl: string | null
  /** Logo ya guardado (URL firmada), si hay. */
  currentUrl?: string | null | undefined
  /** Quitar el logo guardado (Configuración › Identidad). */
  onRemoveCurrent?: (() => void) | undefined
  onChange: (file: File | null) => void
  initials: string
  color: string
}

/** Bloque «Logo» del mockup: arrastrar o subir; si no hay, iniciales sobre el color. */
export function LogoPicker({ file, previewUrl, currentUrl = null, onRemoveCurrent, onChange, initials, color }: Props) {
  const preview = previewUrl ?? currentUrl
  const inputId = useId()
  const input = useRef<HTMLInputElement>(null)
  const [error, setError] = useState<string | null>(null)
  const [dragging, setDragging] = useState(false)
  const [preparing, setPreparing] = useState(false)

  /** Lo que se está ajustando en el recuadro. */
  const [editing, setEditing] = useState<Source | null>(null)
  /** De dónde salió `file`. Solo vale mientras `output` siga siendo el logo elegido. */
  const [applied, setApplied] = useState<(Source & { output: File; paint: string }) | null>(null)
  const closeEditor = useCallback(() => setEditing(null), [])

  const open = (read: () => Promise<File>, message: string) => {
    setError(null)
    setPreparing(true)
    read()
      .then(async (f) => setEditing({ file: f, size: await readImageSize(f), crop: LOGO_CROP_START, background: 'white' }))
      .catch(() => setError(message))
      .finally(() => setPreparing(false))
  }

  const pick = (f: File | undefined) => {
    if (!f) return
    const problem = logoProblem(f)
    if (problem) setError(problem)
    else open(() => Promise.resolve(f), 'No pudimos abrir esta imagen. Prueba con otra versión del logo.')
  }

  const adjust = () => {
    if (file && applied?.output === file) {
      setEditing(applied)
      return
    }
    if (!currentUrl) return
    open(async () => {
      const res = await fetch(currentUrl)
      if (!res.ok) throw new Error('logo')
      const blob = await res.blob()
      return new File([blob], 'Tu logo', { type: blob.type })
    }, 'No pudimos abrir tu logo. Revisa tu conexión o súbelo de nuevo.')
  }

  const apply = async (crop: LogoCrop, background: LogoBackground) => {
    if (!editing) return
    const paint = background === 'brand' ? color : WHITE
    const output = await renderLogo(editing.file, crop, paint)
    setApplied({ file: editing.file, size: editing.size, crop, background, output, paint })
    setEditing(null)
    onChange(output)
  }

  // El fondo va dentro de la imagen: si cambia el color de la marca antes de guardar, se vuelve a pintar.
  const latestChange = useRef(onChange)
  useEffect(() => {
    latestChange.current = onChange
  })
  useEffect(() => {
    if (!applied || applied.output !== file || applied.background !== 'brand' || applied.paint === color) return
    let stale = false
    renderLogo(applied.file, applied.crop, color).then(
      (output) => {
        if (stale) return
        setApplied({ ...applied, output, paint: color })
        latestChange.current(output)
      },
      () => undefined,
    )
    return () => {
      stale = true
    }
  }, [applied, file, color])

  const onDrop = (e: DragEvent) => {
    e.preventDefault()
    setDragging(false)
    pick(e.dataTransfer.files[0])
  }

  return (
    <div className="flex flex-col gap-1.5">
      <div
        onDragOver={(e) => {
          e.preventDefault()
          setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={cn(
          'flex flex-wrap items-center gap-4 rounded-md border border-dashed bg-surface-raised p-4',
          dragging ? 'border-violet bg-lavender' : 'border-border-strong',
        )}
      >
        {preview ? (
          <img src={preview} alt={file ? "Logo elegido" : "Logo actual"} className="size-16 shrink-0 rounded-lg bg-white object-contain" />
        ) : (
          <div
            role="img"
            aria-label="Logo actual"
            className="flex size-16 shrink-0 items-center justify-center rounded-lg font-display text-[22px] font-extrabold text-white"
            style={{ backgroundColor: color }}
          >
            {initials}
          </div>
        )}
        <div className="flex min-w-0 flex-[1_1_140px] flex-col gap-1">
          <span className="truncate text-ui font-semibold">{preparing ? 'Preparando tu logo…' : file ? file.name : currentUrl ? 'Tu logo' : 'Arrastra tu logo o súbelo'}</span>
          <span className="text-label font-normal text-ink-muted">PNG, JPG o WebP de hasta 20 MB. Al subirlo lo acercas y lo mueves para que llene el recuadro. Si aún no tienes, usamos tus iniciales.</span>
          {(file || currentUrl) && (
            <div className="flex flex-wrap gap-x-4">
              <button type="button" disabled={preparing} onClick={adjust} className="min-h-11 text-caption font-semibold text-violet hover:underline">
                Ajustar
              </button>
              {(file || onRemoveCurrent) && (
                <button type="button" onClick={() => (file ? onChange(null) : onRemoveCurrent?.())} className="min-h-11 text-caption font-semibold text-violet hover:underline">
                  {file && currentUrl ? 'Volver al logo actual' : 'Quitar logo'}
                </button>
              )}
            </div>
          )}
        </div>
        <input
          ref={input}
          id={inputId}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="sr-only"
          aria-label="Subir logo"
          onChange={(e) => {
            pick(e.target.files?.[0])
            e.target.value = ''
          }}
        />
        <Button variant="secondary" loading={preparing} onClick={() => input.current?.click()}>
          {file || currentUrl ? 'Cambiar' : 'Subir'}
        </Button>
      </div>
      {error && (
        <p role="alert" className="m-0 text-caption text-error">
          {error}
        </p>
      )}
      {editing && (
        <LogoCropDialog
          file={editing.file}
          size={editing.size}
          initialCrop={editing.crop}
          initialBackground={editing.background}
          brandColor={color}
          onClose={closeEditor}
          onApply={apply}
        />
      )}
    </div>
  )
}
