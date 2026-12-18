import { useEffect, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router'
import { LoadError } from '@/components/feedback/LoadError'
import { textareaClasses } from '@/components/support/NoPatientData'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { EmptyState } from '@/components/ui/EmptyState'
import { Input } from '@/components/ui/Input'
import { Skeleton } from '@/components/ui/Skeleton'
import { getVisitorChat, listVisitorChats, replyVisitor, setVisitorStatus } from '@/data/visitorChats'
import { useRecentPlatformNotices } from '@/hooks/usePlatformNotices'
import { cn } from '@/lib/cn'
import { rpcErrorMessage } from '@/lib/errors'
import { formatPhone } from '@/lib/phone'
import { whenLabel } from '@/lib/support'
import {
  contactHref,
  MESSAGE_LENGTH,
  PLATFORM_VISITORS_PATH,
  VISITOR_STATUS_LABEL,
  VISITOR_STATUS_TONE,
  type VisitorChatDetail,
  type VisitorChatPage,
  type VisitorStatus,
} from '@/lib/visitorChat'
import { PageHeader } from '../PageHeader'

const FILTERS: { value: VisitorStatus | null; label: string }[] = [
  { value: null, label: 'Todos' },
  { value: 'nuevo', label: 'Nuevos' },
  { value: 'contestado', label: 'Contestados' },
  { value: 'cerrado', label: 'Cerrados' },
]
const REFRESH_MS = 20_000

const contactText = (c: { phone: string | null; email: string | null }) => (c.phone ? formatPhone(c.phone) : (c.email ?? ''))

/** «Mensajes de visitantes» en dentro - Admin (M14-B2): lo que escriben en el chat de dentro.mx. */
export function PlatformVisitorsContent() {
  const [status, setStatus] = useState<VisitorStatus | null>(null)
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(0)
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState<{ data: VisitorChatPage | null; failed: boolean }>({ data: null, failed: false })

  useEffect(() => {
    let current = true
    listVisitorChats({ status, search: query, page }).then(
      (r) => current && setState((prev) => ({ failed: false, data: page > 0 && prev.data ? { ...r, items: [...prev.data.items, ...r.items] } : r })),
      () => current && setState({ data: null, failed: true }),
    )
    return () => {
      current = false
    }
  }, [status, query, page, attempt])

  const onSearch = (e: FormEvent) => {
    e.preventDefault()
    setQuery(search.trim())
    setPage(0)
  }
  const data = state.data
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="dentro - Admin"
        title="Mensajes de visitantes"
        description={data ? `${data.waiting === 1 ? '1 mensaje por contestar' : `${data.waiting} mensajes por contestar`}. Llegan del chat de dentro.mx.` : 'Llegan del chat de dentro.mx.'}
      />
      <form role="search" onSubmit={onSearch} className="flex flex-wrap items-end gap-3">
        <div className="min-w-60 grow">
          <Input label="Buscar mensaje" placeholder="Nombre, WhatsApp, correo o número" value={search} maxLength={120} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <Button type="submit" variant="secondary">
          Buscar
        </Button>
      </form>
      <div role="group" aria-label="Filtrar por estatus" className="flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <Button key={f.label} size="sm" variant={status === f.value ? 'soft' : 'secondary'} aria-pressed={status === f.value} onClick={() => { setStatus(f.value); setPage(0) }}>
            {f.label}
          </Button>
        ))}
      </div>
      {state.failed ? (
        <LoadError title="No pudimos cargar los mensajes" onRetry={() => setAttempt((n) => n + 1)} />
      ) : !data ? (
        <Skeleton className="h-40" />
      ) : data.items.length === 0 ? (
        <EmptyState icon="mensajes" title="Sin mensajes" description="Aquí verás lo que te escriban desde el chat de dentro.mx." />
      ) : (
        <Card className="flex flex-col gap-2 p-2 sm:p-3">
          <p className="m-0 px-3 text-caption text-ink-muted">{data.total === 1 ? '1 conversación' : `${data.total} conversaciones`}</p>
          <ul className="m-0 flex list-none flex-col divide-y divide-border p-0">
            {data.items.map((c) => (
              <li key={c.id}>
                <Link to={`${PLATFORM_VISITORS_PATH}/${c.id}`} className="flex flex-col gap-1 rounded-md px-3 py-3 no-underline hover:bg-lavender">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="text-ui font-semibold break-words text-ink">{c.name}</span>
                    <Badge tone={VISITOR_STATUS_TONE[c.status]}>{VISITOR_STATUS_LABEL[c.status]}</Badge>
                  </span>
                  {c.preview && <span className="truncate text-ui text-ink">{c.last_from === 'platform' ? `Tú: ${c.preview}` : c.preview}</span>}
                  <span className="text-caption break-words text-ink-muted">
                    #{c.number} · {contactText(c)} · {whenLabel(c.last_message_at)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          {data.items.length < data.total && (
            <Button variant="ghost" className="self-center" onClick={() => setPage((p) => p + 1)}>
              Ver más
            </Button>
          )}
        </Card>
      )}
    </div>
  )
}

/** Una conversación: contestar, cerrar o seguir por WhatsApp o correo. */
export function PlatformVisitorContent() {
  const { id = '' } = useParams()
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState<{ id: string; data: VisitorChatDetail | null; failed: boolean }>({ id: '', data: null, failed: false })
  const [body, setBody] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { data: notices, open } = useRecentPlatformNotices(`${id}|${attempt}`, 50)

  useEffect(() => {
    let current = true
    getVisitorChat(id).then(
      (data) => current && setState({ id, data, failed: false }),
      // Si falla al refrescar, se queda la conversación que ya se veía.
      () => current && setState((prev) => ({ id, data: prev.id === id ? prev.data : null, failed: true })),
    )
    return () => {
      current = false
    }
  }, [id, attempt])

  // El visitante puede seguir en la página: se buscan mensajes nuevos cada 20 s.
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') setAttempt((n) => n + 1)
    }, REFRESH_MS)
    return () => window.clearInterval(timer)
  }, [])

  // Abrir la conversación marca sus avisos como leídos.
  useEffect(() => {
    for (const n of notices?.items ?? []) if (n.visitor_chat_id === id && !n.opened_at) open(n)
  }, [notices, id, open])

  const run = async (action: () => Promise<void>) => {
    setBusy(true)
    setError(null)
    try {
      await action()
    } catch (err) {
      setError(rpcErrorMessage(err as { code?: string }, { invalid: 'Revisa tu respuesta.' }))
    } finally {
      setBusy(false)
      setAttempt((n) => n + 1)
    }
  }
  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    const text = body.trim()
    if (!text) return setError('Escribe tu respuesta.')
    void run(async () => {
      await replyVisitor(id, text)
      setBody('')
    })
  }

  const c = state.id === id ? state.data : null
  const contact = c && contactHref(c)
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <Link to={PLATFORM_VISITORS_PATH} className="self-start text-caption font-semibold text-violet">
        ← Mensajes de visitantes
      </Link>
      {!c ? (
        state.failed && state.id === id ? <LoadError title="No pudimos abrir la conversación" onRetry={() => setAttempt((n) => n + 1)} /> : <Skeleton className="h-60" />
      ) : (
        <>
          <PageHeader
            eyebrow="dentro - Admin · dentro.mx"
            title={c.name}
            actions={
              <div className="flex flex-wrap gap-2">
                {contact && (
                  <a href={contact.href} target="_blank" rel="noreferrer" className="inline-flex min-h-9 items-center rounded-md border border-border bg-surface-raised px-3 text-ui font-semibold text-ink no-underline hover:bg-lavender">
                    {contact.label}
                  </a>
                )}
                {c.status === 'nuevo' && (
                  <Button size="sm" variant="secondary" disabled={busy} onClick={() => void run(() => setVisitorStatus(id, 'contestado'))}>
                    Marcar contestado
                  </Button>
                )}
                <Button size="sm" variant="secondary" disabled={busy} onClick={() => void run(() => setVisitorStatus(id, c.status === 'cerrado' ? 'nuevo' : 'cerrado'))}>
                  {c.status === 'cerrado' ? 'Volver a abrir' : 'Cerrar conversación'}
                </Button>
              </div>
            }
          />
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={VISITOR_STATUS_TONE[c.status]}>{VISITOR_STATUS_LABEL[c.status]}</Badge>
            <span className="text-caption break-words text-ink-muted">
              #{c.number} · {contactText(c)} · Escribió el {whenLabel(c.created_at)}
            </span>
          </div>
          <ol aria-label="Conversación" className="m-0 flex list-none flex-col gap-3 p-0">
            {c.messages.map((m) => (
              <li key={m.id} className={cn('flex', m.from_platform ? 'justify-end' : 'justify-start')}>
                <div className={cn('flex max-w-[min(36rem,92%)] flex-col gap-2 rounded-lg border p-3', m.from_platform ? 'border-violet/30 bg-lavender' : 'border-border bg-surface-raised')}>
                  <span className="text-label text-ink-muted">
                    <span className="font-semibold text-ink">{m.from_platform ? 'dentro' : c.name}</span> · {whenLabel(m.created_at)}
                  </span>
                  <p className="m-0 text-ui break-words whitespace-pre-wrap text-ink">{m.body}</p>
                </div>
              </li>
            ))}
          </ol>
          <Card as="section" aria-label="Responder">
            <form onSubmit={onSubmit} noValidate className="flex flex-col gap-3">
              <label htmlFor="visitante-respuesta" className="text-ui font-medium">
                Tu respuesta
              </label>
              <textarea id="visitante-respuesta" rows={4} maxLength={MESSAGE_LENGTH} value={body} onChange={(e) => setBody(e.target.value)} className={textareaClasses} />
              <p className="m-0 text-caption text-ink-muted">La verá en dentro.mx cuando vuelva en el mismo navegador. Si ya se fue, escríbele a su contacto.</p>
              {error && (
                <p role="alert" className="m-0 text-caption text-error">
                  {error}
                </p>
              )}
              <Button type="submit" loading={busy} className="self-start">
                Enviar
              </Button>
            </form>
          </Card>
        </>
      )}
    </div>
  )
}
