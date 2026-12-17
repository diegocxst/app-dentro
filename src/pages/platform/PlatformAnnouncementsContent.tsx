import { useEffect, useState } from 'react'
import { AnnouncementForm } from '@/components/announcements/AnnouncementForm'
import { AnnouncementImage } from '@/components/announcements/AnnouncementImage'
import { AnnouncementLink } from '@/components/announcements/AnnouncementLink'
import { LoadError } from '@/components/feedback/LoadError'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { EmptyState } from '@/components/ui/EmptyState'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { Skeleton } from '@/components/ui/Skeleton'
import { platformAnnouncements, platformArchiveAnnouncement, platformCreateAnnouncement, platformUpdateAnnouncement, saveAnnouncementImage } from '@/data/announcements'
import { useAnnouncementImages } from '@/hooks/useAnnouncementImages'
import { fetchPlatformTenants, type PlatformTenant } from '@/data/platform'
import {
  announcementErrorMessage,
  AUDIENCE_LABEL,
  endsLabel,
  publishedLabel,
  readsLabel,
  type AnnouncementAudience,
  type AnnouncementDraft,
  type PlatformAnnouncement,
  type PlatformAnnouncementPage,
} from '@/lib/announcements'
import { PageHeader } from '../PageHeader'

type Errorish = { code?: string; message?: string }

/** «Anuncios» en dentro - Admin (M15-B3): a todas las clínicas o a una, a todo el equipo o a la gerencia. */
export function PlatformAnnouncementsContent() {
  const [scope, setScope] = useState<'active' | 'past'>('active')
  const [page, setPage] = useState(0)
  const [attempt, setAttempt] = useState(0)
  const [creating, setCreating] = useState(false)
  const [flash, setFlash] = useState<string | null>(null)
  const key = `${scope}|${page}|${attempt}`
  const [state, setState] = useState<{ key: string; data: PlatformAnnouncementPage | null; failed: boolean }>({ key: '', data: null, failed: false })

  useEffect(() => {
    let current = true
    platformAnnouncements({ scope, page }).then(
      (r) => current && setState((prev) => ({ key, failed: false, data: page > 0 && prev.data ? { ...r, items: [...prev.data.items, ...r.items] } : r })),
      () => current && setState({ key, data: null, failed: true }),
    )
    return () => {
      current = false
    }
  }, [key, scope, page])

  const reload = (message: string) => {
    setFlash(message)
    setPage(0)
    setAttempt((n) => n + 1)
  }
  const data = state.key.startsWith(`${scope}|`) ? state.data : null
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="dentro - Admin"
        title="Anuncios de dentro"
        description="Avisos para las clínicas: novedades, mantenimiento o cambios. Llegan a la campana y a Inicio."
        actions={!creating ? <Button onClick={() => setCreating(true)}>Nuevo anuncio</Button> : undefined}
      />
      {flash && (
        <p role="status" className="m-0 text-ui text-success">
          {flash}
        </p>
      )}
      {creating && (
        <Card className="flex flex-col gap-4">
          <h2 className="m-0 text-subtitle">Nuevo anuncio</h2>
          <NewPlatformAnnouncement
            onDone={(imageOk) => {
              setCreating(false)
              setScope('active')
              reload(imageOk ? 'Publicaste el anuncio.' : 'Publicaste el anuncio, pero no pudimos subir la imagen. Inténtalo de nuevo desde «Editar».')
            }}
            onCancel={() => setCreating(false)}
          />
        </Card>
      )}
      <div role="group" aria-label="Mostrar" className="flex flex-wrap gap-2">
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
      {state.failed && !data ? (
        <LoadError title="No pudimos cargar los anuncios" onRetry={() => setAttempt((n) => n + 1)} />
      ) : !data ? (
        <Skeleton className="h-40" />
      ) : data.items.length === 0 ? (
        <EmptyState icon="anuncios" title={scope === 'active' ? 'Sin anuncios vigentes' : 'Sin anuncios pasados'} description="Publica un anuncio para avisar algo a las clínicas." />
      ) : (
        <ul aria-label="Anuncios" className="m-0 flex list-none flex-col gap-3 p-0">
          {data.items.map((a) => (
            <li key={a.id}>
              <PlatformAnnouncementCard a={a} onChanged={reload} />
            </li>
          ))}
          {data.items.length < data.total && (
            <Button variant="ghost" className="self-center" onClick={() => setPage((p) => p + 1)}>
              Ver más
            </Button>
          )}
        </ul>
      )}
    </div>
  )
}

function NewPlatformAnnouncement({ onDone, onCancel }: { onDone: (imageOk: boolean) => void; onCancel: () => void }) {
  const [target, setTarget] = useState<'all' | 'one'>('all')
  const [audience, setAudience] = useState<AnnouncementAudience>('team')
  const [search, setSearch] = useState('')
  const [found, setFound] = useState<PlatformTenant[] | null>(null)
  const [tenantId, setTenantId] = useState('')
  const [searching, setSearching] = useState(false)

  const find = async () => {
    setSearching(true)
    try {
      const r = await fetchPlatformTenants({ search: search.trim(), filter: 'all', page: 0 })
      setFound(r.rows)
      setTenantId(r.rows.length === 1 ? (r.rows[0]?.id ?? '') : '')
    } catch {
      setFound([])
    }
    setSearching(false)
  }

  const submit = async (d: AnnouncementDraft) => {
    if (target === 'one' && !tenantId) return 'Busca y elige la clínica.'
    try {
      const id = await platformCreateAnnouncement({ tenantId: target === 'one' ? tenantId : null, audience, title: d.title, body: d.body, link: d.link, endsOn: d.endsOn })
      onDone(await saveAnnouncementImage({ id, from_platform: true, tenant_id: null }, d))
      return null
    } catch (err) {
      return announcementErrorMessage(err as Errorish)
    }
  }

  const extra = (
    <>
      <Select
        label="Para"
        value={target}
        onChange={(e) => setTarget(e.target.value as 'all' | 'one')}
        options={[
          { value: 'all', label: 'Todas las clínicas' },
          { value: 'one', label: 'Una clínica' },
        ]}
      />
      {target === 'one' && (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-60 grow">
              <Input label="Buscar clínica" placeholder="Nombre o dirección" value={search} maxLength={120} onChange={(e) => setSearch(e.target.value)} />
            </div>
            <Button type="button" variant="secondary" loading={searching} onClick={() => void find()}>
              Buscar
            </Button>
          </div>
          {found && found.length === 0 && <p className="m-0 text-caption text-ink-muted">No encontramos clínicas con esa búsqueda.</p>}
          {found && found.length > 0 && (
            <Select
              label="Clínica"
              placeholder="Elige la clínica"
              value={tenantId}
              onChange={(e) => setTenantId(e.target.value)}
              options={found.map((t) => ({ value: t.id, label: t.display_name }))}
            />
          )}
        </div>
      )}
      <Select
        label="A quién"
        value={audience}
        onChange={(e) => setAudience(e.target.value as AnnouncementAudience)}
        options={(['team', 'management'] as const).map((v) => ({ value: v, label: AUDIENCE_LABEL[v] }))}
      />
    </>
  )
  return (
    <AnnouncementForm
      label="Nuevo anuncio de dentro"
      submitLabel="Publicar"
      onSubmit={submit}
      extra={extra}
      onCancel={
        <Button type="button" variant="ghost" onClick={onCancel}>
          Cancelar
        </Button>
      }
    />
  )
}

function PlatformAnnouncementCard({ a, onChanged }: { a: PlatformAnnouncement; onChanged: (message: string) => void }) {
  const [editing, setEditing] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const open = !a.archived_at
  const urls = useAnnouncementImages([a.image_path])

  const save = async (d: AnnouncementDraft) => {
    try {
      await platformUpdateAnnouncement(a.id, { title: d.title, body: d.body, link: d.link, endsOn: d.endsOn })
      const imageOk = await saveAnnouncementImage({ id: a.id, from_platform: true, tenant_id: null }, d)
      setEditing(false)
      onChanged(imageOk ? 'Guardaste los cambios.' : 'Guardaste los cambios, pero no pudimos subir la imagen.')
      return null
    } catch (err) {
      return announcementErrorMessage(err as Errorish)
    }
  }
  const archive = async () => {
    setBusy(true)
    setError(null)
    try {
      await platformArchiveAnnouncement(a.id)
      onChanged('Archivaste el anuncio.')
    } catch (err) {
      setError(announcementErrorMessage(err as Errorish))
      setBusy(false)
    }
  }

  return (
    <Card className="flex flex-col gap-3">
      {editing ? (
        <AnnouncementForm
          label={`Editar ${a.title}`}
          initial={{ title: a.title, body: a.body, link: a.link_url ?? '', endsOn: a.ends_on ?? '', currentImage: a.image_path ?? null, imageAlt: a.image_alt ?? '' }}
          submitLabel="Guardar cambios"
          onSubmit={save}
          onCancel={
            <Button type="button" variant="ghost" onClick={() => setEditing(false)}>
              Cancelar
            </Button>
          }
        />
      ) : (
        <>
          {a.image_path && (
            <div className="max-w-md">
              <AnnouncementImage url={urls[a.image_path]} alt={a.image_alt || a.title} variant="banner" />
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="m-0 text-ui font-semibold">{a.title}</h3>
            <Badge tone="info">{a.tenant_id ? (a.tenant_name ?? 'Una clínica') : 'Todas las clínicas'}</Badge>
            <Badge>{AUDIENCE_LABEL[a.audience]}</Badge>
            {a.archived_at && <Badge>Archivado</Badge>}
          </div>
          <p className="m-0 text-ui whitespace-pre-line text-ink">{a.body}</p>
          {a.link_url && <AnnouncementLink href={a.link_url} />}
          <p className="m-0 text-caption text-ink-muted">
            {[`Publicado el ${publishedLabel(a.created_at)}`, a.ends_on ? endsLabel(a.ends_on) : null, readsLabel(a.reads)].filter(Boolean).join(' · ')}
          </p>
          {open && !confirming && (
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" onClick={() => setEditing(true)}>
                Editar
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setConfirming(true)}>
                Archivar
              </Button>
            </div>
          )}
          {confirming && (
            <div role="group" aria-label="Archivar anuncio" className="flex flex-wrap items-center gap-3">
              <span className="text-ui">¿Archivar? Las clínicas ya no lo verán.</span>
              <Button size="sm" variant="danger" loading={busy} onClick={() => void archive()}>
                Archivar
              </Button>
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => setConfirming(false)}>
                Cancelar
              </Button>
            </div>
          )}
          {error && (
            <p role="alert" className="m-0 text-caption text-error">
              {error}
            </p>
          )}
        </>
      )}
    </Card>
  )
}
