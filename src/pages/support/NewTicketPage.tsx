import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { FilePicker } from '@/components/support/FilePicker'
import { NoPatientData, textareaClasses } from '@/components/support/NoPatientData'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { createTicket } from '@/data/support'
import { rpcErrorMessage } from '@/lib/errors'
import { BODY_MAX, checkFiles, KIND_LABEL, kindsFor, SUBJECT_MAX, SUPPORT_PATH, SUPPORT_TICKETS_PATH, type TicketKind } from '@/lib/support'
import { PageHeader } from '@/pages/PageHeader'
import { useWorkspace } from '@/workspace/workspace-context'

/** Nuevo ticket (M15-B2-A). Los «Escríbenos» llegan aquí con el pedido ya escrito. */
export function NewTicketPage() {
  const { active } = useWorkspace()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const kinds = kindsFor(active?.role)
  const asked = params.get('tipo') as TicketKind | null
  const [kind, setKind] = useState<TicketKind | ''>(asked && kinds.includes(asked) ? asked : '')
  const [subject, setSubject] = useState(params.get('asunto')?.slice(0, SUBJECT_MAX) ?? '')
  const [body, setBody] = useState(params.get('mensaje')?.slice(0, BODY_MAX) ?? '')
  const [files, setFiles] = useState<File[]>([])
  const [errors, setErrors] = useState<{ kind?: string; subject?: string; body?: string; form?: string }>({})
  const [busy, setBusy] = useState(false)
  const planOnlyManagers = asked === 'plan' && !kinds.includes('plan')

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!active) return
    const next: typeof errors = {}
    if (!kind) next.kind = 'Elige el tipo.'
    if (subject.trim().length < 3) next.subject = 'Escribe el asunto (al menos 3 letras).'
    if (!body.trim()) next.body = 'Cuéntanos qué pasa.'
    const bad = checkFiles(files)
    if (bad) next.form = bad
    setErrors(next)
    if (Object.keys(next).length > 0 || !kind) return
    setBusy(true)
    try {
      const r = await createTicket({ tenantId: active.tenant_id, kind, subject: subject.trim(), body: body.trim(), files })
      void navigate(`${SUPPORT_PATH}/${r.id}`, { state: { created: true, filesFailed: r.filesFailed } })
    } catch (err) {
      setErrors({ form: rpcErrorMessage(err as { code?: string }, { invalid: 'Revisa el asunto y el mensaje.' }) })
      setBusy(false)
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
      <PageHeader eyebrow="Ayuda y soporte" title="Nuevo ticket" description="Te contestamos aquí y te avisamos en la campana." />
      {planOnlyManagers && (
        <p className="m-0 text-caption text-ink-muted">Los cambios de plan los pide la dueña, el dueño o la administración. Puedes abrir una duda.</p>
      )}
      <Card>
        <form onSubmit={onSubmit} noValidate aria-label="Nuevo ticket" className="flex flex-col gap-4">
        <Select
          label="Tipo"
          placeholder="Elige el tipo"
          value={kind}
          onChange={(e) => setKind(e.target.value as TicketKind)}
          options={kinds.map((k) => ({ value: k, label: KIND_LABEL[k] }))}
          error={errors.kind}
        />
        <Input label="Asunto" value={subject} maxLength={SUBJECT_MAX} onChange={(e) => setSubject(e.target.value)} error={errors.subject} />
        <div className="flex flex-col gap-1.5">
          <label htmlFor="ticket-mensaje" className="text-ui font-medium">
            Mensaje
          </label>
          <textarea
            id="ticket-mensaje"
            rows={6}
            maxLength={BODY_MAX}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Qué hiciste, qué esperabas y qué pasó."
            aria-invalid={errors.body ? true : undefined}
            aria-describedby={errors.body ? 'ticket-mensaje-error' : undefined}
            className={textareaClasses}
          />
          {errors.body && (
            <p id="ticket-mensaje-error" className="m-0 text-caption text-error">
              {errors.body}
            </p>
          )}
        </div>
        <NoPatientData />
        <FilePicker files={files} onChange={setFiles} disabled={busy} />
        {errors.form && (
          <p role="alert" className="m-0 text-caption text-error">
            {errors.form}
          </p>
        )}
        <div className="flex flex-wrap gap-3">
          <Button type="submit" loading={busy}>
            Enviar ticket
          </Button>
          <Link to={SUPPORT_TICKETS_PATH} className="inline-flex min-h-11 items-center px-2 text-ui font-semibold text-violet">
            Cancelar
          </Link>
        </div>
        </form>
      </Card>
    </div>
  )
}
