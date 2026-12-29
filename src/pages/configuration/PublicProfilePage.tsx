import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { Alert } from '@/components/ui/Alert'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { Checkbox } from '@/components/ui/Checkbox'
import { Field } from '@/components/ui/Field'
import { Input } from '@/components/ui/Input'
import { Spinner } from '@/components/ui/Spinner'
import { Switch } from '@/components/ui/Switch'
import { fetchPublicProfile, savePublicProfile, setClinicSlug, setProfilePublished } from '@/data/publicProfile'
import { rpcErrorMessage } from '@/lib/errors'
import { ABOUT_MAX, draftOf, previewView, profileGaps, sameDraft, type ProfileDraft, type ProfileSettings } from '@/lib/publicProfile'
import { money } from '@/lib/quotes'
import { slugProblem, SLUG_PROBLEM_MESSAGES } from '@/lib/slug'
import { TREATMENT_CATEGORIES } from '@/lib/treatments'
import { PageHeader } from '@/pages/PageHeader'
import { useWorkspace } from '@/workspace/workspace-context'
import { renderProfile } from '../../../supabase/functions/_shared/profilePage.ts'

const back = <Link to="/configuracion" className="text-ui font-semibold text-violet">Volver</Link>
/** Lo que la página toma de otras pantallas: siempre a la mano para editarlo (Diego, 2026-12-27). */
const SOURCES = [
  { text: 'Nombre, logo, color y WhatsApp', to: '/configuracion/identidad', cta: 'Editar identidad' },
  { text: 'Direcciones, teléfonos y horarios', to: '/configuracion/sucursales', cta: 'Editar sucursales' },
  { text: 'Nombres y precios de tus tratamientos', to: '/configuracion/tratamientos', cta: 'Editar tratamientos' },
]
const toggle = (list: string[], id: string, on: boolean) => (on ? [...list, id] : list.filter((x) => x !== id))

/** E6-A · M13: la gerencia arma, ve y publica la página de su clínica en dentro.mx. */
export function PublicProfilePage() {
  const { active } = useWorkspace()
  const tenantId = active?.tenant_id
  const [settings, setSettings] = useState<ProfileSettings | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (!tenantId) return
    let alive = true
    fetchPublicProfile(tenantId)
      .then((s) => alive && setSettings(s))
      .catch(() => alive && setFailed(true))
    return () => {
      alive = false
    }
  }, [tenantId])

  return (
    <>
      <PageHeader eyebrow="Configuración" title="Perfil público" actions={back} />
      {failed ? <Alert tone="error">No pudimos cargar tu perfil. Vuelve a intentarlo en unos minutos.</Alert> : settings && tenantId ? <Editor key={tenantId} tenantId={tenantId} initial={settings} /> : <Spinner />}
    </>
  )
}

function Editor({ tenantId, initial }: { tenantId: string; initial: ProfileSettings }) {
  const { active, logoUrl, refresh } = useWorkspace()
  const [saved, setSaved] = useState(initial)
  const [draft, setDraft] = useState<ProfileDraft>(() => draftOf(initial))
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(null)
  const [now] = useState(() => Date.now())

  const tenant = active?.tenant
  const whatsapp = tenant?.whatsapp_e164 ?? null
  const canEdit = tenant?.status === 'active' && (!tenant.trial_ends_at || new Date(tenant.trial_ends_at).getTime() > now)
  const dirty = !sameDraft(draft, draftOf(saved))
  const change = (patch: Partial<ProfileDraft>) => setDraft((d) => ({ ...d, ...patch }))
  const preview = useMemo(() => renderProfile(previewView(saved, draft, whatsapp), { logoUrl: logoUrl ?? null, submitUrl: null }), [saved, draft, whatsapp, logoUrl])

  async function run(action: () => Promise<ProfileSettings>, done: string) {
    setNotice(null)
    setBusy(true)
    try {
      const next = await action()
      setSaved(next)
      setDraft(draftOf(next))
      setNotice({ tone: 'success', text: done })
    } catch (e) {
      setNotice({ tone: 'error', text: rpcErrorMessage(e as { code?: string }, { invalid: 'Revisa la presentación y lo que elegiste. Si alguien cambió tu equipo o tu catálogo, recarga la página.' }) })
    } finally {
      setBusy(false)
    }
  }
  const save = () => run(() => savePublicProfile(tenantId, draft), 'Listo. Guardamos tu perfil.')
  const publish = (on: boolean) =>
    run(async () => {
      if (dirty) await savePublicProfile(tenantId, draft)
      return setProfilePublished(tenantId, on)
    }, on ? 'Tu perfil está publicado. Ya puedes compartir el enlace.' : 'Tu perfil está apagado. Nadie más lo ve.')

  const groups = TREATMENT_CATEGORIES.map((c) => ({ ...c, items: saved.treatments.filter((t) => t.category === c.id) })).filter((g) => g.items.length > 0)
  const all = saved.treatments.map((t) => t.id)
  const gaps = profileGaps(saved, draft, whatsapp, Boolean(tenant?.logo_path))

  return (
    <div className="flex flex-col gap-6">
      {!canEdit && <Alert tone="info">Tu clínica está en solo lectura: tu perfil no se muestra y no se puede cambiar.</Alert>}
      {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}

      <Card className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-4">
          <div className="flex min-w-0 flex-col gap-1">
            <span className="flex flex-wrap items-center gap-2">
              <span id="publicado" className="text-ui font-semibold">Mostrar mi perfil</span>
              <Badge tone={saved.is_published ? 'success' : 'neutral'}>{saved.is_published ? 'Publicado' : 'Apagado'}</Badge>
            </span>
            <span className="text-ui break-all text-ink-muted">dentro.mx/{saved.slug}</span>
          </div>
          <Switch checked={saved.is_published} onChange={(on) => void publish(on)} disabled={busy || !canEdit} aria-labelledby="publicado" />
        </div>
        {saved.is_published ? (
          <a href={`https://dentro.mx/${saved.slug}`} target="_blank" rel="noopener" className="text-ui font-semibold text-violet">Abrir mi perfil</a>
        ) : (
          canEdit && (
            <SlugForm
              key={saved.slug}
              slug={saved.slug}
              onSave={async (slug) => {
                await setClinicSlug(tenantId, slug)
                setSaved((s) => ({ ...s, slug }))
                await refresh()
                setNotice({ tone: 'success', text: 'Listo. Cambiamos la dirección de tu perfil.' })
              }}
            />
          )
        )}
      </Card>

      {canEdit && gaps.length > 0 && (
        <Alert tone="warning" title="A tu perfil le falta">
          <ul className="m-0 flex list-disc flex-col gap-1 pl-5">
            {gaps.map((g) => (
              <li key={g.text}>
                {g.text}
                {g.to && <> · <Link to={g.to} className="font-semibold text-violet">{g.cta}</Link></>}
              </li>
            ))}
          </ul>
        </Alert>
      )}

      <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-2">
        <fieldset disabled={!canEdit || busy} className="m-0 flex min-w-0 flex-col gap-6 border-0 p-0">
          <Field id="about" label="Presentación" hint={`${draft.about.length} de ${ABOUT_MAX} letras`}>
            <textarea
              id="about"
              rows={5}
              maxLength={ABOUT_MAX}
              value={draft.about}
              onChange={(e) => change({ about: e.target.value })}
              placeholder="Quiénes son, qué los distingue y a quién atienden."
              aria-describedby="about-hint"
              className="w-full rounded-sm border border-border-strong bg-surface-raised px-3 py-2 text-ui text-ink placeholder:text-ink-muted focus:outline-2 focus:outline-offset-0 focus:outline-violet disabled:opacity-50"
            />
          </Field>

          <section aria-labelledby="doctores" className="flex flex-col gap-2">
            <h2 id="doctores" className="m-0 text-subtitle">Doctores</h2>
            {saved.doctors.length === 0 && <p className="m-0 text-ui text-ink-muted">Aún no tienes doctores en tu equipo.</p>}
            {saved.doctors.map((d) => (
              <Checkbox key={d.id} label={[d.name, d.specialty].filter(Boolean).join(' · ')} checked={draft.doctors.includes(d.id)} onChange={(e) => change({ doctors: toggle(draft.doctors, d.id, e.target.checked) })} />
            ))}
            {saved.doctors.length > 0 && <p className="m-0 text-caption text-ink-muted">Se muestran su nombre, su especialidad y su cédula, si la escribieron en «Mi perfil».</p>}
          </section>

          <section aria-labelledby="tratamientos" className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="tratamientos" className="m-0 text-subtitle">Tratamientos</h2>
              {all.length > 1 && (
                <Button type="button" variant="ghost" onClick={() => change({ treatments: draft.treatments.length === all.length ? [] : all })}>
                  {draft.treatments.length === all.length ? 'Quitar todos' : 'Elegir todos'}
                </Button>
              )}
            </div>
            {groups.length === 0 && (
              <p className="m-0 text-ui text-ink-muted">
                Tu catálogo está vacío. <Link to="/configuracion/tratamientos" className="font-semibold text-violet">Agregar tratamientos</Link>
              </p>
            )}
            {groups.map((g) => (
              <div key={g.id} role="group" aria-label={g.label} className="flex flex-col">
                <span className="text-label text-ink-muted">{g.label}</span>
                {g.items.map((t) => (
                  <Checkbox key={t.id} label={draft.showPrices && t.price > 0 ? `${t.name} · desde ${money(t.price)}` : t.name} checked={draft.treatments.includes(t.id)} onChange={(e) => change({ treatments: toggle(draft.treatments, t.id, e.target.checked) })} />
                ))}
              </div>
            ))}
            <Checkbox label="Mostrar precios como «desde $…»" checked={draft.showPrices} onChange={(e) => change({ showPrices: e.target.checked })} />
          </section>

          <section aria-labelledby="contacto" className="flex flex-col gap-2">
            <h2 id="contacto" className="m-0 text-subtitle">Contacto</h2>
            <Checkbox label="Mostrar el botón de WhatsApp" checked={draft.showWhatsapp} onChange={(e) => change({ showWhatsapp: e.target.checked })} />
            <p className="m-0 text-caption text-ink-muted">Quien deje sus datos llega a Leads y te avisamos.</p>
          </section>

          <section aria-labelledby="datos" className="flex flex-col gap-2">
            <h2 id="datos" className="m-0 text-subtitle">Datos de tu clínica</h2>
            <p className="m-0 text-caption text-ink-muted">Se cambian una sola vez y se actualizan también en tu perfil.{dirty && ' Guarda tus cambios antes de salir de esta pantalla.'}</p>
            {SOURCES.map((s) => (
              <div key={s.to} className="flex flex-wrap items-center justify-between gap-x-4 border-b border-border py-2">
                <span className="text-ui">{s.text}</span>
                <Link to={s.to} className="inline-flex min-h-11 items-center text-ui font-semibold text-violet">{s.cta}</Link>
              </div>
            ))}
          </section>
          <Button type="button" size="lg" loading={busy} disabled={!dirty} onClick={() => void save()}>Guardar cambios</Button>
        </fieldset>

        <section aria-labelledby="vista" className="flex min-w-0 flex-col gap-2 lg:sticky lg:top-6">
          <h2 id="vista" className="m-0 text-subtitle">Vista previa</h2>
          <Preview html={preview} />
        </section>
      </div>
    </div>
  )
}

/**
 * Sin permisos: la página se ve, pero no ejecuta nada ni abre enlaces.
 * Al cambiar `srcDoc` en un marco aislado ya cargado, el navegador puede dejarlo en blanco o con lo
 * anterior: cada cambio monta un marco nuevo (`key`), tras una pausa para no recargar con cada letra.
 */
function Preview({ html }: { html: string }) {
  const [shown, setShown] = useState(html)
  useEffect(() => {
    const timer = setTimeout(() => setShown(html), 400)
    return () => clearTimeout(timer)
  }, [html])
  return <iframe key={shown} title="Vista previa de tu perfil" sandbox="" srcDoc={shown} className="h-[640px] w-full rounded-lg border border-border bg-white" />
}

function SlugForm({ slug, onSave }: { slug: string; onSave: (slug: string) => Promise<void> }) {
  const [open, setOpen] = useState(false)
  const [value, setValue] = useState(slug)
  const [error, setError] = useState<string | undefined>()
  const [busy, setBusy] = useState(false)
  if (!open) return <button type="button" onClick={() => setOpen(true)} className="min-h-11 cursor-pointer self-start border-0 bg-transparent p-0 text-ui font-semibold text-violet">Cambiar dirección</button>

  const submit = async () => {
    const next = value.trim().toLowerCase()
    const problem = slugProblem(next)
    if (problem) return setError(SLUG_PROBLEM_MESSAGES[problem])
    setBusy(true)
    try {
      await onSave(next)
    } catch (e) {
      setError(rpcErrorMessage(e as { code?: string }, { duplicate: 'Esa dirección ya la usa otra clínica. Prueba con otra.', invalid: 'Esa dirección no se puede usar. Prueba con otra.' }))
      setBusy(false)
    }
  }
  return (
    <form
      noValidate
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault()
        void submit()
      }}
    >
      <Input label="Dirección de tu perfil" hint={`dentro.mx/${value.trim().toLowerCase() || 'tu-clinica'}`} error={error} value={value} maxLength={48} autoCapitalize="none" spellCheck={false} onChange={(e) => { setValue(e.target.value); setError(undefined) }} />
      <div className="flex gap-3">
        <Button type="submit" loading={busy} disabled={value.trim().toLowerCase() === slug}>Guardar dirección</Button>
        <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancelar</Button>
      </div>
    </form>
  )
}
