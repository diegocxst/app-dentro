import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { AnnouncementForm } from '@/components/announcements/AnnouncementForm'
import { LoadError } from '@/components/feedback/LoadError'
import { Card } from '@/components/ui/Card'
import { Skeleton } from '@/components/ui/Skeleton'
import { createAnnouncement, getAnnouncement, saveAnnouncementImage, updateAnnouncement } from '@/data/announcements'
import { announcementErrorMessage, announcementHref, ANNOUNCEMENTS_PATH, emptyDraft, type AnnouncementDraft } from '@/lib/announcements'
import { PageHeader } from '@/pages/PageHeader'
import { useWorkspace } from '@/workspace/workspace-context'

/** Nuevo anuncio o editar uno propio (M15-B3, gerencia). */
export function AnnouncementFormPage() {
  const { id } = useParams()
  const { active } = useWorkspace()
  const tenantId = active?.tenant_id
  const navigate = useNavigate()
  const [attempt, setAttempt] = useState(0)
  const key = `${tenantId}|${id}|${attempt}`
  const [state, setState] = useState<{ key: string; draft: AnnouncementDraft | null; failed: boolean; locked?: boolean }>({ key: '', draft: null, failed: false })

  useEffect(() => {
    if (!tenantId || !id) return
    let current = true
    getAnnouncement(tenantId, id).then(
      (a) => current && setState({ key, failed: false, locked: !a.can_edit, draft: { title: a.title, body: a.body, link: a.link_url ?? '', endsOn: a.ends_on ?? '', currentImage: a.image_path ?? null, imageAlt: a.image_alt ?? '' } }),
      () => current && setState({ key, draft: null, failed: true }),
    )
    return () => {
      current = false
    }
  }, [key, tenantId, id])

  const submit = async (d: AnnouncementDraft) => {
    if (!tenantId) return 'Elige una clínica.'
    try {
      const content = { title: d.title, body: d.body, link: d.link, endsOn: d.endsOn }
      const target = id ?? (await createAnnouncement(tenantId, content))
      if (id) await updateAnnouncement(id, content)
      const imageOk = await saveAnnouncementImage({ id: target, from_platform: false, tenant_id: tenantId }, d)
      void navigate(announcementHref(target), { state: { [id ? 'updated' : 'created']: true, imageFailed: !imageOk } })
      return null
    } catch (err) {
      return announcementErrorMessage(err as { code?: string; message?: string })
    }
  }

  const cancel = (
    <Link to={id ? announcementHref(id) : ANNOUNCEMENTS_PATH} className="inline-flex min-h-11 items-center px-2 text-ui font-semibold text-violet">
      Cancelar
    </Link>
  )
  const loaded = !id || state.key === key
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
      <PageHeader
        eyebrow="Anuncios"
        title={id ? 'Editar anuncio' : 'Nuevo anuncio'}
        {...(id ? {} : { description: 'Lo verá todo tu equipo: en «Anuncios», en la campana y en Inicio hasta que lo lea.' })}
      />
      {id && state.failed && loaded ? (
        <LoadError title="No pudimos abrir el anuncio" onRetry={() => setAttempt((n) => n + 1)} />
      ) : id && (!loaded || !state.draft) ? (
        <Skeleton className="h-80" />
      ) : state.locked ? (
        <p className="m-0 text-ui text-ink-muted">Solo quien publicó este anuncio puede editarlo.</p>
      ) : (
        <Card>
          <AnnouncementForm key={key} initial={state.draft ?? emptyDraft} submitLabel={id ? 'Guardar cambios' : 'Publicar'} onSubmit={submit} onCancel={cancel} />
        </Card>
      )}
    </div>
  )
}
