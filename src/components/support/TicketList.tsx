import { Link } from 'react-router'
import { Badge } from '@/components/ui/Badge'
import { KIND_LABEL, STATUS_LABEL, STATUS_TONE, ticketLabel, whenLabel, type TicketSummary } from '@/lib/support'

/** Lista de tickets (clínica y dentro - Admin). Marca los que esperan respuesta. */
export function TicketList({ items, hrefFor, showTenant = false, waitingFrom }: { items: TicketSummary[]; hrefFor: (t: TicketSummary) => string; showTenant?: boolean; waitingFrom: 'clinic' | 'platform' }) {
  return (
    <ul className="m-0 flex list-none flex-col divide-y divide-border p-0">
      {items.map((t) => {
        const waiting = t.status !== 'resuelto' && t.last_from === waitingFrom
        return (
          <li key={t.id}>
            <Link to={hrefFor(t)} className="flex flex-col gap-1 rounded-md px-3 py-3 no-underline hover:bg-lavender">
              <span className="flex flex-wrap items-center gap-2">
                <span className="text-ui font-semibold text-ink">{t.subject}</span>
                <Badge tone={STATUS_TONE[t.status]}>{STATUS_LABEL[t.status]}</Badge>
                {waiting && <Badge tone="violet">{waitingFrom === 'platform' ? 'Nueva respuesta' : 'Por contestar'}</Badge>}
              </span>
              <span className="text-caption text-ink-muted">
                {ticketLabel(t.number)} · {KIND_LABEL[t.kind]}
                {showTenant && t.tenant_name ? ` · ${t.tenant_name}` : ''}
                {!showTenant && t.author_name && !t.mine ? ` · ${t.author_name}` : ''} · {whenLabel(t.last_message_at)}
              </span>
            </Link>
          </li>
        )
      })}
    </ul>
  )
}
