import { useState, type FormEvent, type ReactNode } from 'react'
import { textareaClasses } from '@/components/support/NoPatientData'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { DEFAULT_TZ, todayIn } from '@/lib/agenda'
import { BODY_MAX, draftProblems, emptyDraft, LINK_MAX, TITLE_MAX, type AnnouncementDraft } from '@/lib/announcements'

/**
 * Formulario de un anuncio (clínica y dentro - Admin, M15-B3): título, texto y, opcionales,
 * enlace y fecha de fin. `extra` va arriba (a quién va, en dentro - Admin).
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
  const [errors, setErrors] = useState<ReturnType<typeof draftProblems> & { form?: string }>({})
  const [busy, setBusy] = useState(false)
  const set = (k: keyof AnnouncementDraft) => (e: { target: { value: string } }) => setD((p) => ({ ...p, [k]: e.target.value }))

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const next = draftProblems(d, todayIn(DEFAULT_TZ))
    setErrors(next)
    if (Object.keys(next).length > 0) return
    setBusy(true)
    const problem = await onSubmit(d)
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
