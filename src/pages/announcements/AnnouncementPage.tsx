import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { AnnouncementImage } from '@/components/announcements/AnnouncementImage'
import { AnnouncementLink } from '@/components/announcements/AnnouncementLink'
import { LoadError } from '@/components/feedback/LoadError'
import { Alert } from '@/components/ui/Alert'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { buttonClasses } from '@/components/ui/button-styles'
import { Card } from '@/components/ui/Card'
import { Skeleton } from '@/components/ui/Skeleton'
import { archiveAnnouncement, getAnnouncement, readAnnouncement } from '@/data/announcements'
import { announcementErrorMessage, ANNOUNCEMENTS_PATH, endsLabel, publishedLabel, readsLabel, sourceLabel, type Announcement } from '@/lib/announcements'
import { useAnnouncementImages } from '@/hooks/useAnnouncementImages'
import { PageHeader } from '@/pages/PageHeader'
import { useWorkspace } from '@/workspace/workspace-context'

/** Un anuncio (M15-B3). Abrirlo lo marca leído y abre su aviso en la campana. */
export function AnnouncementPage() {
  const { id = '' } = useParams()
  const { active } = useWorkspace()
  const tenantId = active?.tenant_id
  const navigate = useNavigate()
  const flash = (useLocation().state as { created?: boolean; updated?: boolean; imageFailed?: boolean } | null) ?? null
  const [attempt, setAttempt] = useState(0)
  const key = `${tenantId}|${id}|${attempt}`
  const [state, setState] = useState<{ key: string; data: Announcement | null; failed: boolean; gone?: boolean }>({ key: '', data: null, failed: false })
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!tenantId) return
    let current = true
    getAnnouncement(tenantId, id).then(
      (data) => {
        if (!current) return
        setState({ key, data, failed: false })
        if (!data.read && !data.archived_at) void readAnnouncement(tenantId, id).catch(() => undefined)
      },
      (err: { code?: string }) => current && setState({ key, data: null, failed: true, gone: err?.code === 'P0002' }),
    )
    return () => {
      current = false
    }
  }, [key, tenantId, id])

  const archive = async () => {
    setBusy(true)
    setError(null)
    try {
      await archiveAnnouncement(id)
      void navigate(ANNOUNCEMENTS_PATH, { state: { archived: true } })
    } catch (err) {
      setError(announcementErrorMessage(err as { code?: string; message?: string }))
      setBusy(false)
    }
  }

  const a = state.key === key ? state.data : null
  const urls = useAnnouncementImages([a?.image_path])
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <Link to={ANNOUNCEMENTS_PATH} className="self-start text-caption font-semibold text-violet">
        ← Anuncios
      </Link>
      {state.failed && state.key === key && state.gone ? (
        <p className="m-0 text-ui text-ink-muted">Este anuncio ya no está vigente.</p>
      ) : state.failed && state.key === key ? (
        <LoadError title="No pudimos abrir el anuncio" onRetry={() => setAttempt((n) => n + 1)} />
      ) : !a ? (
        <Skeleton className="h-60" />
      ) : (
        <>
          <PageHeader
            eyebrow={sourceLabel(a)}
            title={a.title}
            actions={
              a.can_edit ? (
                <Link to={`${ANNOUNCEMENTS_PATH}/${a.id}/editar`} className={buttonClasses('secondary')}>
                  Editar
                </Link>
              ) : undefined
            }
          />
          {flash?.created && <Alert tone="success">Publicaste el anuncio. Tu equipo lo verá en la campana y en Inicio.</Alert>}
          {flash?.updated && <Alert tone="success">Guardaste los cambios.</Alert>}
          {flash?.imageFailed && <Alert tone="warning">No pudimos subir la imagen. Inténtalo de nuevo desde «Editar».</Alert>}
          {a.image_path && <AnnouncementImage url={urls[a.image_path]} alt={a.image_alt || a.title} variant="banner" />}
          <Card className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center gap-2 text-caption text-ink-muted">
              {a.from_platform && <Badge tone="info">De dentro</Badge>}
              {a.archived_at && <Badge>Archivado</Badge>}
              <span>Publicado el {publishedLabel(a.created_at)}</span>
              {a.ends_on && <span>· {endsLabel(a.ends_on)}</span>}
            </div>
            <p className="m-0 text-ui whitespace-pre-line text-ink">{a.body}</p>
            {a.link_url && <AnnouncementLink href={a.link_url} />}
            {a.reads != null && <p className="m-0 text-caption text-ink-muted">{readsLabel(a.reads)}</p>}
          </Card>
          {a.can_archive && (
            <div className="flex flex-col gap-3">
              {confirming ? (
                <div role="group" aria-label="Archivar anuncio" className="flex flex-col gap-3 rounded-lg border border-border bg-surface-raised p-4">
                  <p className="m-0 text-ui">¿Archivar este anuncio? Tu equipo ya no lo verá. Queda en «Pasados».</p>
                  <div className="flex flex-wrap gap-3">
                    <Button variant="danger" loading={busy} onClick={() => void archive()}>
                      Archivar
                    </Button>
                    <Button variant="ghost" onClick={() => setConfirming(false)} disabled={busy}>
                      Cancelar
                    </Button>
                  </div>
                </div>
              ) : (
                <Button variant="secondary" className="self-start" onClick={() => setConfirming(true)}>
                  Archivar anuncio
                </Button>
              )}
              {error && (
                <p role="alert" className="m-0 text-caption text-error">
                  {error}
                </p>
              )}
            </div>
          )}
        </>
      )}
    </div>
  )
}
