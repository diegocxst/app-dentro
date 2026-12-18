import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router'
import { LoadError } from '@/components/feedback/LoadError'
import { SearchGroup, SearchHit } from '@/components/search/SearchHits'
import { Badge } from '@/components/ui/Badge'
import { Skeleton } from '@/components/ui/Skeleton'
import { searchAll, type SearchResults } from '@/data/search'
import { canSeeSection } from '@/lib/access'
import { recordLabel } from '@/lib/clinicalHistory'
import { leadStatusLabel } from '@/lib/leads'
import { formatPhone } from '@/lib/phone'
import { folioLabel, money, quoteColumn } from '@/lib/quotes'
import { parseSearch } from '@/lib/search'
import { useWorkspace } from '@/workspace/workspace-context'
import { PageHeader } from '../PageHeader'

/** Resultados de la búsqueda de la barra superior (E4-B2): pacientes, leads y presupuestos. */
export function SearchPage() {
  const { active } = useWorkspace()
  const [params] = useSearchParams()
  const raw = params.get('q') ?? ''
  const query = parseSearch(raw)
  const tenantId = active?.tenant_id ?? ''
  const withLeads = canSeeSection(active?.role, 'leads')
  const withQuotes = canSeeSection(active?.role, 'presupuestos')
  const key = `${tenantId}|${query.text}|${withLeads}|${withQuotes}`
  const [state, setState] = useState<{ key: string; results: SearchResults | null; failed: boolean }>({ key: '', results: null, failed: false })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!tenantId || query.text.length < 2) return
    let current = true
    searchAll({ tenantId, query, withLeads, withQuotes }).then(
      (results) => current && setState({ key, results, failed: false }),
      () => current && setState({ key, results: null, failed: true }),
    )
    return () => {
      current = false
    }
    // `query` se deriva de `key`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, attempt])

  const ready = state.key === key
  const r = ready ? state.results : null
  const empty = r && r.patients.length + r.leads.length + r.quotes.length === 0

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <PageHeader eyebrow="Buscar" title={query.text ? `«${query.text}»` : 'Buscar'} />
      {query.text.length < 2 ? (
        <p className="m-0 text-ui text-ink-muted">Escribe al menos 2 letras: un nombre, un teléfono, un folio (P-0012) o un expediente (EXP-0008).</p>
      ) : ready && state.failed ? (
        <LoadError title="No pudimos buscar" onRetry={() => setAttempt((n) => n + 1)} />
      ) : !r ? (
        <Skeleton className="h-40 w-full" label="Buscando" />
      ) : empty ? (
        <p className="m-0 text-ui text-ink-muted">No encontramos nada con «{query.text}». Prueba con otro nombre, un teléfono o un folio.</p>
      ) : (
        <>
          {r.patients.length > 0 && (
            <SearchGroup title="Pacientes">
              {r.patients.map((p) => (
                <SearchHit key={p.id} to={`/pacientes/${p.id}`} title={p.full_name} detail={[recordLabel(p.record_number), p.phone_e164 ? formatPhone(p.phone_e164) : ''].filter(Boolean).join(' · ')} />
              ))}
            </SearchGroup>
          )}
          {r.quotes.length > 0 && (
            <SearchGroup title="Presupuestos">
              {r.quotes.map((q) => (
                <SearchHit
                  key={q.id}
                  to={`/presupuestos/${q.id}`}
                  title={`${folioLabel(q.folio)} · ${q.patientName}`}
                  detail={[q.title, money(q.total)].filter(Boolean).join(' · ')}
                  badge={<Badge tone={quoteColumn(q.status).tone}>{quoteColumn(q.status).label}</Badge>}
                />
              ))}
            </SearchGroup>
          )}
          {r.leads.length > 0 && (
            <SearchGroup title="Leads">
              {r.leads.map((l) => (
                <SearchHit
                  key={l.id}
                  to={`/leads/${l.id}`}
                  title={l.full_name}
                  detail={l.phone_e164 ? formatPhone(l.phone_e164) : ''}
                  badge={<Badge tone="neutral">{leadStatusLabel(l.status)}</Badge>}
                />
              ))}
            </SearchGroup>
          )}
        </>
      )}
    </div>
  )
}
