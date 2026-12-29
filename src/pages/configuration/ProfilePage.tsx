import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Link } from 'react-router'
import { useAuth } from '@/auth/auth-context'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { fetchPlanUsage, setMemberAttends, type PlanUsage } from '@/data/platform'
import { updateMyProfile } from '@/data/profile'
import { rpcErrorMessage } from '@/lib/errors'
import { usageText } from '@/lib/plans'
import { formatPhone, normalizePhone } from '@/lib/phone'
import { PROFILE_TITLES, type ProfileTitle } from '@/lib/identity'
import { ROLE_LABEL } from '@/lib/roles'
import { profileSchema, type ProfileValues } from '@/lib/schemas'
import { PageHeader } from '@/pages/PageHeader'
import { useWorkspace } from '@/workspace/workspace-context'

/** Mis datos (antes «Mi perfil»; Diego, 2026-12-29): título, nombre, teléfono y cédula profesional de la persona (cuenta global, no de la clínica). */
export function ProfilePage() {
  const { user } = useAuth()
  const { state, active, refresh } = useWorkspace()
  const profile = state.status === 'ready' ? state.profile : null
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(null)
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<ProfileValues>({
    resolver: zodResolver(profileSchema),
    defaultValues: { title: (profile?.title ?? '') as ProfileTitle, fullName: profile?.full_name ?? '', phone: profile?.phone_e164 ? formatPhone(profile.phone_e164) : '', license: profile?.professional_license ?? '' },
  })

  const onSubmit = handleSubmit(async (v) => {
    setNotice(null)
    try {
      await updateMyProfile(v.fullName, normalizePhone(v.phone), v.title, v.license)
      await refresh()
      reset(v)
      setNotice({ tone: 'success', text: 'Listo. Guardamos tu perfil.' })
    } catch (e) {
      setNotice({ tone: 'error', text: rpcErrorMessage(e as { code?: string }, { invalid: 'Revisa tu teléfono y tu cédula.' }) })
    }
  })

  return (
    <div className="mx-auto w-full max-w-3xl">
      <PageHeader eyebrow="Configuración" title="Mis datos" actions={<Link to="/configuracion" className="text-ui font-semibold text-violet">Volver</Link>} />
      <Card className="flex flex-col gap-5">
        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
          {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}
          <Select
            label="Título"
            hint="Va antes de tu nombre en el menú."
            options={PROFILE_TITLES.map((t) => ({ value: t.value, label: t.label }))}
            {...register('title')}
          />
          <Input label="Nombre completo" autoComplete="name" error={errors.fullName?.message} {...register('fullName')} />
          <Input label="Teléfono" type="tel" inputMode="tel" autoComplete="tel" placeholder="55 1234 5678" hint="Opcional. Lo ve tu equipo." error={errors.phone?.message} {...register('phone')} />
          <Input
            label="Cédula profesional"
            inputMode="numeric"
            autoComplete="off"
            maxLength={10}
            hint="Opcional. Si atiendes pacientes, va junto a tu firma en la historia clínica."
            error={errors.license?.message}
            {...register('license')}
          />
          <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-ui">
            <dt className="text-ink-muted">Correo</dt>
            <dd className="m-0 break-all">{user?.email}</dd>
            {active && (
              <>
                <dt className="text-ink-muted">Rol en {active.tenant.display_name}</dt>
                <dd className="m-0">{ROLE_LABEL[active.role]}</dd>
              </>
            )}
          </dl>
          <div className="flex justify-end">
            <Button type="submit" size="lg" loading={isSubmitting} disabled={!isDirty}>
              Guardar cambios
            </Button>
          </div>
        </form>
      </Card>
      <AttendsCard />
    </div>
  )
}

/**
 * «Atiendo pacientes» (M15-A): la dueña, el dueño o la administración que atiende cuenta como
 * doctor del plan (`docs/planes.md` §4). La base revisa que haya lugar.
 */
export function AttendsCard() {
  const { active, refresh } = useWorkspace()
  const [usage, setUsage] = useState<PlanUsage | null>(null)
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const tenantId = active?.tenant_id ?? ''
  const canChoose = active?.role === 'owner' || active?.role === 'admin'

  useEffect(() => {
    if (!tenantId || !canChoose) return
    let current = true
    fetchPlanUsage(tenantId).then(
      (u) => current && setUsage(u),
      () => current && setUsage(null),
    )
    return () => {
      current = false
    }
  }, [tenantId, canChoose, attempt])

  if (!active || !canChoose) return null
  const attends = active.attends

  const toggle = async () => {
    setBusy(true)
    setNotice(null)
    try {
      await setMemberAttends(active.id, !attends)
      await refresh()
      setAttempt((n) => n + 1)
      setNotice({ tone: 'success', text: attends ? 'Listo. Ya no cuentas como doctor de tu plan.' : 'Listo. Ahora cuentas como doctor de tu plan.' })
    } catch (e) {
      setNotice({ tone: 'error', text: rpcErrorMessage(e as { code?: string; message?: string }) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card as="section" aria-label="Atiendo pacientes" className="mt-6 flex flex-col gap-3">
      <h2 className="m-0 text-subtitle">Atiendo pacientes</h2>
      <p className="m-0 text-ui text-ink-muted">
        {attends ? 'Sí atiendes: cuentas como uno de los doctores de tu plan.' : 'No atiendes: no cuentas como doctor de tu plan.'}
        {usage ? ` Tu plan usa ${usageText(usage.doctors)} doctores.` : ''}
      </p>
      {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}
      <div>
        <Button variant="secondary" disabled={busy} onClick={() => void toggle()}>
          {attends ? 'No atiendo pacientes' : 'Sí atiendo pacientes'}
        </Button>
      </div>
    </Card>
  )
}
