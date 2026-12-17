import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router'
import { sectionById } from '@/app/navigation'
import { AnnouncementList } from '@/components/announcements/AnnouncementList'
import { LoadError } from '@/components/feedback/LoadError'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { buttonClasses } from '@/components/ui/button-styles'
import { Card } from '@/components/ui/Card'
import { EmptyState } from '@/components/ui/EmptyState'
import { Skeleton } from '@/components/ui/Skeleton'
import { listAnnouncements } from '@/data/announcements'
import { ANNOUNCEMENTS_PATH, canPublish, type AnnouncementPage } from '@/lib/announcements'
import { PageHeader } from '@/pages/PageHeader'
import { useWorkspace } from '@/workspace/workspace-context'

/**
 * «Anuncios» (M15-B3): los vigentes de la clínica y de dentro para todos los roles. La gerencia
 * publica y ve «Pasados» (archivados o vencidos, con cuántas personas los leyeron).
 */
export function AnnouncementsPage() {
  const { active } = useWorkspace()
  const tenantId = active?.tenant_id
  const manager = canPublish(active?.role)
  const flash = (useLocation().state as { archived?: boolean } | null) ?? null
  const [scope, setScope] = useState<'active' | 'past'>('active')
  const [page, setPage] = useState(0)
  const [attempt, setAttempt] = useState(0)
  const key = `${tenantId}|${scope}|${page}|${attempt}`
  const [state, setState] = useState<{ key: string; data: AnnouncementPage | null; failed: boolean }>({ key: '', data: null, failed: false })

  useEffect(() => {
    if (!tenantId) return
    let current = true
    listAnnouncements({ tenantId, scope, page }).then(
      (r) => current && setState((prev) => ({ key, failed: false, data: page > 0 && prev.data ? { ...r, items: [...prev.data.items, ...r.items] } : r })),
      () => current && setState({ key, data: null, failed: true }),
    )
    return () => {
      current = false
    }
  }, [key, tenantId, scope, page])

  const data = state.key.startsWith(`${tenantId}|${scope}|`) ? state.data : null
  const section = sectionById('anuncios')
  const newButton = manager ? (
    <Link to={`${ANNOUNCEMENTS_PATH}/nuevo`} className={buttonClasses('primary')}>
      Nuevo anuncio
    </Link>
  ) : undefined
  return (
    <>
      <PageHeader
        title={section.label}
        description={manager ? 'Publica avisos para todo tu equipo. Aquí también llegan los anuncios de dentro.' : 'Los avisos de tu clínica y de dentro.'}
        actions={newButton}
      />
      {flash?.archived && <Alert tone="success" className="mb-4">Archivaste el anuncio. Ya no lo ve tu equipo.</Alert>}
      {manager && (
        <div role="group" aria-label="Mostrar" className="mb-4 flex flex-wrap gap-2">
          {(['active', 'past'] as const).map((s) => (
            <Button
              key={s}
              size="sm"
              variant={scope === s ? 'soft' : 'secondary'}
              aria-pressed={scope === s}
              onClick={() => {
                setScope(s)
                setPage(0)
              }}
            >
              {s === 'active' ? 'Vigentes' : 'Pasados'}
            </Button>
          ))}
        </div>
      )}
      {state.failed && !data ? (
        <LoadError title="No pudimos cargar los anuncios" onRetry={() => setAttempt((n) => n + 1)} />
      ) : !data ? (
        <Skeleton className="h-40" />
      ) : data.items.length === 0 ? (
        scope === 'past' ? (
          <EmptyState icon="anuncios" title="Sin anuncios pasados" description="Aquí quedan los anuncios archivados o con la fecha de fin ya pasada." />
        ) : (
          <EmptyState icon="anuncios" title={section.empty.title} description={section.empty.description} action={newButton} />
        )
      ) : (
        <Card className="flex flex-col gap-2 p-2 sm:p-3">
          <p className="m-0 px-3 text-caption text-ink-muted">
            {data.total === 1 ? '1 anuncio' : `${data.total} anuncios`}
            {scope === 'active' && data.unread > 0 ? ` · ${data.unread === 1 ? '1 sin leer' : `${data.unread} sin leer`}` : ''}
          </p>
          <AnnouncementList items={data.items} past={scope === 'past'} />
          {data.items.length < data.total && (
            <Button variant="ghost" className="self-center" onClick={() => setPage((p) => p + 1)}>
              Ver más
            </Button>
          )}
        </Card>
      )}
    </>
  )
}
