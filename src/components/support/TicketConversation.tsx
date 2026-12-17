import { useState, type FormEvent } from 'react'
import { Alert } from '@/components/ui/Alert'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { replyTicket } from '@/data/support'
import { cn } from '@/lib/cn'
import { rpcErrorMessage } from '@/lib/errors'
import {
  BODY_MAX,
  checkFiles,
  KIND_LABEL,
  STATUS_LABEL,
  STATUS_TONE,
  ticketLabel,
  whenLabel,
  type TicketDetail,
  type TicketStatus,
} from '@/lib/support'
import { AttachmentImage } from './AttachmentImage'
import { FilePicker } from './FilePicker'
import { NoPatientData, textareaClasses } from './NoPatientData'

/**
 * Conversación de un ticket (M15-B2-A). La clínica ve «Soporte de dentro» en las respuestas
 * de la plataforma; la plataforma ve el nombre de quien escribió en la clínica.
 */
export function TicketConversation({ ticket, asPlatform = false, onChanged }: { ticket: TicketDetail; asPlatform?: boolean; onChanged: () => void }) {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={STATUS_TONE[ticket.status]}>{STATUS_LABEL[ticket.status]}</Badge>
        <Badge tone="neutral">{KIND_LABEL[ticket.kind]}</Badge>
        <span className="text-caption text-ink-muted">
          {ticketLabel(ticket.number)} · Abierto el {whenLabel(ticket.created_at)}
          {ticket.author_name ? ` por ${ticket.author_name}` : ''}
          {asPlatform ? ` · ${ticket.tenant_name}` : ''}
        </span>
      </div>
      <ol aria-label="Conversación" className="m-0 flex list-none flex-col gap-3 p-0">
        {ticket.messages.map((m) => {
          const ours = asPlatform ? m.from_platform : !m.from_platform
          const who = m.from_platform ? 'Soporte de dentro' : (m.author_name ?? 'Clínica')
          return (
            <li key={m.id} className={cn('flex', ours ? 'justify-end' : 'justify-start')}>
              <div className={cn('flex max-w-[min(36rem,92%)] flex-col gap-2 rounded-lg border p-3', ours ? 'border-violet/30 bg-lavender' : 'border-border bg-surface-raised')}>
                <span className="text-label text-ink-muted">
                  <span className="font-semibold text-ink">{who}</span> · {whenLabel(m.created_at)}
                </span>
                <p className="m-0 text-ui whitespace-pre-wrap text-ink">{m.body}</p>
                {m.attachments.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {m.attachments.map((a, i) => (
                      <AttachmentImage key={a.id} path={a.path} index={i} />
                    ))}
                  </div>
                )}
              </div>
            </li>
          )
        })}
      </ol>
      <ReplyForm ticket={ticket} asPlatform={asPlatform} onSent={onChanged} />
    </div>
  )
}

function ReplyForm({ ticket, asPlatform, onSent }: { ticket: TicketDetail; asPlatform: boolean; onSent: () => void }) {
  const [body, setBody] = useState('')
  const [files, setFiles] = useState<File[]>([])
  const [status, setStatus] = useState<TicketStatus | ''>('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setNotice(null)
    if (!body.trim()) return setError('Escribe tu mensaje.')
    const bad = checkFiles(files)
    if (bad) return setError(bad)
    setBusy(true)
    setError(null)
    try {
      const { filesFailed } = await replyTicket({ ticket, body: body.trim(), files, asPlatform, status: status || null })
      setBody('')
      setFiles([])
      setStatus('')
      if (filesFailed) setNotice('Tu mensaje se envió, pero no pudimos subir las capturas. Inténtalo en otro mensaje.')
      onSent()
    } catch (err) {
      setError(rpcErrorMessage(err as { code?: string }, { invalid: 'Revisa tu mensaje.' }))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card as="section" aria-label="Responder">
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-3">
      {!asPlatform && ticket.status === 'resuelto' && (
        <p className="m-0 text-caption text-ink-muted">Este ticket está resuelto. Si escribes, se vuelve a abrir.</p>
      )}
      <label htmlFor="ticket-respuesta" className="text-ui font-medium">
        {asPlatform ? 'Tu respuesta' : 'Responder'}
      </label>
      <textarea
        id="ticket-respuesta"
        rows={4}
        maxLength={BODY_MAX}
        value={body}
        onChange={(e) => setBody(e.target.value)}
        className={textareaClasses}
      />
      {!asPlatform && <NoPatientData />}
      <FilePicker files={files} onChange={setFiles} disabled={busy} />
      {asPlatform && (
        <div className="flex flex-col gap-1.5">
          <label htmlFor="ticket-estatus" className="text-ui font-medium">
            Estatus al enviar
          </label>
          <select
            id="ticket-estatus"
            value={status}
            onChange={(e) => setStatus(e.target.value as TicketStatus | '')}
            className="h-10 w-full max-w-60 rounded-sm border border-border bg-surface-raised px-3 text-ui text-ink"
          >
            <option value="">Sin cambio ({STATUS_LABEL[ticket.status]})</option>
            {(['abierto', 'en_proceso', 'resuelto'] as const).map((s) => (
              <option key={s} value={s}>
                {STATUS_LABEL[s]}
              </option>
            ))}
          </select>
        </div>
      )}
      {error && (
        <p role="alert" className="m-0 text-caption text-error">
          {error}
        </p>
      )}
      {notice && <Alert tone="warning">{notice}</Alert>}
      <Button type="submit" loading={busy} className="self-start">
        Enviar
      </Button>
      </form>
    </Card>
  )
}
