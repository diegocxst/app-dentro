import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router'
import { LoadError } from '@/components/feedback/LoadError'
import { SearchGroup, SearchHit } from '@/components/search/SearchHits'
import { Badge } from '@/components/ui/Badge'
import { Skeleton } from '@/components/ui/Skeleton'
import { searchPlatform, type PlatformSearchResults } from '@/data/platformSearch'
import { PLATFORM_ANNOUNCEMENTS_PATH } from '@/lib/announcements'
import { formatPhone } from '@/lib/phone'
import { PLAN_LABEL } from '@/lib/plans'
import { SEARCH_MAX } from '@/lib/search'
import { PLATFORM_TICKETS_PATH, STATUS_LABEL, STATUS_TONE, ticketLabel, whenLabel } from '@/lib/support'
import { PLATFORM_VISITORS_PATH, VISITOR_STATUS_LABEL, VISITOR_STATUS_TONE } from '@/lib/visitorChat'
import { PageHeader } from '../PageHeader'

/** Resultados del buscador de dentro - Admin (`/plataforma/buscar`). Nunca datos de pacientes. */
export function PlatformSearchContent() {
  const [params] = useSearchParams()
  const text = (params.get('q') ?? '').trim().replace(/\s+/g, ' ').slice(0, SEARCH_MAX)
  // Un número de ticket o conversación puede ser de una sola cifra.
  const enough = text.length >= 2 || /^\d$/.test(text)
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState<{ text: string; results: PlatformSearchResults | null; failed: boolean }>({ text: '', results: null, failed: false })

  useEffect(() => {
    if (!enough) return
    let current = true
    searchPlatform(text).then(
      (results) => current && setState({ text, results, failed: false }),
      () => current && setState({ text, results: null, failed: true }),
    )
    return () => {
      current = false
    }
  }, [text, enough, attempt])

  const ready = state.text === text
  const r = ready ? state.results : null
  const empty = r && r.tenants.items.length + r.tickets.items.length + r.visitors.items.length + r.announcements.items.length === 0
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <PageHeader eyebrow="Buscar en dentro - Admin" title={text ? `«${text}»` : 'Buscar'} />
      {!enough ? (
        <p className="m-0 text-ui text-ink-muted">Escribe al menos 2 letras: una clínica, un correo, el asunto de un ticket, un visitante, su WhatsApp o un número (#207).</p>
      ) : ready && state.failed ? (
        <LoadError title="No pudimos buscar" onRetry={() => setAttempt((n) => n + 1)} />
      ) : !r ? (
        <Skeleton className="h-40 w-full" label="Buscando" />
      ) : empty ? (
        <p className="m-0 text-ui text-ink-muted">No encontramos nada con «{text}». Prueba con otro nombre, un correo o un número.</p>
      ) : (
        <>
          {r.tickets.items.length > 0 && (
            <SearchGroup title="Tickets de soporte" more={r.tickets.more}>
              {r.tickets.items.map((t) => (
                <SearchHit
                  key={t.id}
                  to={`${PLATFORM_TICKETS_PATH}/${t.id}`}
                  title={t.subject}
                  detail={[ticketLabel(t.number), t.tenant_name, whenLabel(t.last_message_at)].filter(Boolean).join(' · ')}
                  badge={<Badge tone={STATUS_TONE[t.status]}>{STATUS_LABEL[t.status]}</Badge>}
                />
              ))}
            </SearchGroup>
          )}
          {r.visitors.items.length > 0 && (
            <SearchGroup title="Mensajes de visitantes" more={r.visitors.more}>
              {r.visitors.items.map((v) => (
                <SearchHit
                  key={v.id}
                  to={`${PLATFORM_VISITORS_PATH}/${v.id}`}
                  title={v.name}
                  detail={[`#${v.number}`, v.phone ? formatPhone(v.phone) : v.email, whenLabel(v.last_message_at)].filter(Boolean).join(' · ')}
                  badge={<Badge tone={VISITOR_STATUS_TONE[v.status]}>{VISITOR_STATUS_LABEL[v.status]}</Badge>}
                />
              ))}
            </SearchGroup>
          )}
          {r.tenants.items.length > 0 && (
            <SearchGroup title="Clínicas" more={r.tenants.more}>
              {r.tenants.items.map((t) => (
                <SearchHit
                  key={t.id}
                  to={`/plataforma?${new URLSearchParams({ buscar: t.slug }).toString()}`}
                  title={t.display_name}
                  detail={[t.owner_name, t.owner_email].filter(Boolean).join(' · ')}
                  badge={<Badge tone="violet">{PLAN_LABEL[t.kind]}</Badge>}
                />
              ))}
            </SearchGroup>
          )}
          {r.announcements.items.length > 0 && (
            <SearchGroup title="Anuncios de dentro">
              {r.announcements.items.map((a) => (
                <SearchHit key={a.id} to={PLATFORM_ANNOUNCEMENTS_PATH} title={a.title} detail={a.tenant_name ?? 'Todas las clínicas'} />
              ))}
            </SearchGroup>
          )}
        </>
      )}
    </div>
  )
}
