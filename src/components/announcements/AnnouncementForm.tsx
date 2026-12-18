import { useId, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { textareaClasses } from '@/components/support/NoPatientData'
import { AnnouncementImage } from '@/components/announcements/AnnouncementImage'
import { Button } from '@/components/ui/Button'
import { useAnnouncementImages } from '@/hooks/useAnnouncementImages'
import { useFilePreview } from '@/hooks/useFilePreview'
import { Input } from '@/components/ui/Input'
import { DEFAULT_TZ, todayIn } from '@/lib/agenda'
import { BODY_MAX, draftProblems, emptyDraft, IMAGE_ALT_MAX, IMAGE_HEIGHT, IMAGE_WIDTH, imageProblem, LINK_MAX, TITLE_MAX, type AnnouncementDraft } from '@/lib/announcements'

/**
 * Formulario de un anuncio (clínica y dentro - Admin, M15-B3): título, texto y, opcionales,
 * imagen de portada (0055), enlace y fecha de fin. `extra` va arriba (a quién va, en dentro - Admin).
 */
export function AnnouncementForm({
  initial = emptyDraft,
  submitLabel,
  onSubmit,
  onCancel,
  extra,
  label = 'Anuncio',
}: {
  initial?: AnnouncementDraft
  submitLabel: string
  /** Devuelve un mensaje de error o null si salió bien. */
  onSubmit: (d: AnnouncementDraft) => Promise<string | null>
  onCancel?: ReactNode
  extra?: ReactNode
  label?: string
}) {
  const [d, setD] = useState(initial)
  const [picked, setPicked] = useFilePreview()
  const [errors, setErrors] = useState<ReturnType<typeof draftProblems> & { form?: string }>({})
  const [imageError, setImageError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const set = (k: keyof AnnouncementDraft) => (e: { target: { value: string } }) => setD((p) => ({ ...p, [k]: e.target.value }))

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const next = draftProblems(d, todayIn(DEFAULT_TZ))
    setErrors(next)
    if (Object.keys(next).length > 0) return
    setBusy(true)
    const problem = await onSubmit({ ...d, image: picked?.file ?? null })
    if (problem) {
      setErrors({ form: problem })
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} noValidate aria-label={label} className="flex flex-col gap-4">
      {extra}
      <Input label="Título" value={d.title} maxLength={TITLE_MAX} onChange={set('title')} error={errors.title} />
      <div className="flex flex-col gap-1.5">
        <label htmlFor="anuncio-texto" className="text-ui font-medium">
          Texto
        </label>
        <textarea
          id="anuncio-texto"
          rows={5}
          maxLength={BODY_MAX}
          value={d.body}
          onChange={set('body')}
          aria-invalid={errors.body ? true : undefined}
          aria-describedby={errors.body ? 'anuncio-texto-error' : 'anuncio-texto-hint'}
          className={textareaClasses}
        />
        {errors.body ? (
          <p id="anuncio-texto-error" className="m-0 text-caption text-error">
            {errors.body}
          </p>
        ) : (
          <p id="anuncio-texto-hint" className="m-0 text-caption text-ink-muted">
            Frases cortas. No escribas datos de pacientes.
          </p>
        )}
      </div>
      <CoverField
        current={d.removeImage ? null : (d.currentImage ?? null)}
        pickedUrl={picked?.url ?? null}
        alt={d.imageAlt ?? ''}
        error={imageError}
        disabled={busy}
        onPick={(file) => {
          const bad = imageProblem(file)
          setImageError(bad)
          if (!bad) setPicked(file)
        }}
        onRemove={() => {
          setPicked(null)
          setD((p) => ({ ...p, removeImage: true, imageAlt: '' }))
        }}
        onAlt={(v) => setD((p) => ({ ...p, imageAlt: v }))}
      />
      <Input label="Enlace (opcional)" placeholder="https://" value={d.link} maxLength={LINK_MAX} onChange={set('link')} error={errors.link} inputMode="url" />
      <Input
        label="Fecha de fin (opcional)"
        type="date"
        value={d.endsOn}
        min={todayIn(DEFAULT_TZ)}
        onChange={set('endsOn')}
        error={errors.endsOn}
        hint="Desde el día siguiente ya no se muestra."
      />
      {errors.form && (
        <p role="alert" className="m-0 text-caption text-error">
          {errors.form}
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" loading={busy}>
          {submitLabel}
        </Button>
        {onCancel}
      </div>
    </form>
  )
}

/** Imagen de portada: elegir, cambiar o quitar, con su descripción opcional. */
function CoverField({
  current,
  pickedUrl,
  alt,
  error,
  disabled,
  onPick,
  onRemove,
  onAlt,
}: {
  current: string | null
  pickedUrl: string | null
  alt: string
  error: string | null
  disabled: boolean
  onPick: (file: File) => void
  onRemove: () => void
  onAlt: (v: string) => void
}) {
  const id = useId()
  const input = useRef<HTMLInputElement>(null)
  const urls = useAnnouncementImages([pickedUrl ? null : current])
  const preview = pickedUrl ?? (current ? urls[current] : undefined)
  const has = Boolean(pickedUrl || current)
  return (
    <div className="flex flex-col gap-2">
      <span className="text-ui font-medium">Imagen de portada (opcional)</span>
      {has && <AnnouncementImage url={preview} alt="Vista previa de la portada" variant="banner" />}
      <div className="flex flex-wrap items-center gap-3">
        <label htmlFor={id} className="sr-only">
          Elegir imagen de portada
        </label>
        <input
          ref={input}
          id={id}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          disabled={disabled}
          className="sr-only"
          onChange={(e) => {
            const file = e.target.files?.[0]
            if (file) onPick(file)
            e.target.value = ''
          }}
        />
        <Button variant="secondary" size="sm" disabled={disabled} onClick={() => input.current?.click()}>
          {has ? 'Cambiar imagen' : 'Elegir imagen'}
        </Button>
        {has && (
          <Button variant="ghost" size="sm" disabled={disabled} onClick={onRemove}>
            Quitar imagen
          </Button>
        )}
      </div>
      <p className="m-0 text-caption text-ink-muted">
        <strong className="font-semibold text-ink">
          Medida recomendada: {IMAGE_WIDTH} × {IMAGE_HEIGHT} px
        </strong>{' '}
        (horizontal, 16:9). PNG, JPG o WebP, hasta 5 MB. Si tiene otra proporción, recortamos las orillas y dejamos el centro.
      </p>
      {error && (
        <p role="alert" className="m-0 text-caption text-error">
          {error}
        </p>
      )}
      {has && <Input label="Describe la imagen (opcional)" value={alt} maxLength={IMAGE_ALT_MAX} onChange={(e) => onAlt(e.target.value)} hint="Ayuda a quien no puede verla. Si lo dejas vacío, usamos el título." />}
    </div>
  )
}
