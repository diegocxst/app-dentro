import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router'
import { useAuth } from '@/auth/auth-context'
import { Alert } from '@/components/ui/Alert'
import { formatPhone } from '@/lib/phone'
import { TeamTabs } from '@/pages/doctors/TeamTabs'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { Checkbox } from '@/components/ui/Checkbox'
import { Select } from '@/components/ui/Select'
import { Skeleton } from '@/components/ui/Skeleton'
import { LoadError } from '@/components/feedback/LoadError'
import { InviteForm } from '@/components/team/InviteForm'
import { MemberEmail } from '@/components/team/MemberEmail'
import { outcomeNotice, type Notice } from '@/components/team/notice'
import {
  fetchPendingInvitations,
  fetchTeam,
  inviteMember,
  revokeInvitation,
  revokeMember,
  updateMemberRole,
  type Invitation,
  type TeamMember,
} from '@/data/team'
import { setNotesAccess } from '@/data/evolutionNotes'
import { useTeamEmails } from '@/hooks/useTeamEmails'
import { OFFLINE_ROLES } from '@/lib/doctors'
import { clinicErrorMessage } from '@/lib/errors'
import { ASSIGNABLE_ROLES, isManager, ROLE_LABEL, type AssignableRole } from '@/lib/roles'
import { PageHeader } from '@/pages/PageHeader'
import { useWorkspace } from '@/workspace/workspace-context'

const dateFmt = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short' })

/** Tu equipo (E1-B5c; sección del menú desde Ajustes-D): invitar, cambiar rol y quitar. Solo propietario o administración gestionan; el resto lo ve como directorio. */
export function TeamPage() {
  const { active, branches, refresh } = useWorkspace()
  const { user } = useAuth()
  const tenantId = active?.tenant_id ?? ''
  const manager = isManager(active?.role)
  const [team, setTeam] = useState<TeamMember[] | null>(null)
  const emails = useTeamEmails(tenantId || undefined)
  const [invites, setInvites] = useState<Invitation[]>([])
  const [loadError, setLoadError] = useState(false)
  const [notice, setNotice] = useState<Notice | null>(null)
  const [version, setVersion] = useState(0)
  const reload = useCallback(() => setVersion((v) => v + 1), [])

  useEffect(() => {
    if (!tenantId) return
    let current = true
    Promise.all([fetchTeam(tenantId), manager ? fetchPendingInvitations(tenantId) : Promise.resolve([])]).then(
      ([t, i]) => {
        if (!current) return
        setTeam(t)
        setInvites(i)
        setLoadError(false)
      },
      () => current && setLoadError(true),
    )
    return () => {
      current = false
    }
  }, [tenantId, manager, version])

  const run = async (action: () => Promise<unknown>, ok: string) => {
    setNotice(null)
    try {
      await action()
      setNotice({ tone: 'success', text: ok })
      reload()
    } catch (e) {
      setNotice({ tone: 'error', text: clinicErrorMessage(e as { code?: string }) })
    }
  }

  return (
    <>
      <PageHeader title="Tu equipo" />
      <TeamTabs />
      <div className="flex flex-col gap-6">
        {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}
        {!manager && <p className="m-0 text-ui text-ink-muted">Quién trabaja en la clínica y cómo contactarle. Solo la gerencia invita y cambia el equipo.</p>}
        {loadError && <LoadError title="No pudimos cargar tu equipo" onRetry={reload} />}

        <div className="flex flex-wrap items-start gap-6">
          {manager && (
            <InviteForm
              tenantId={tenantId}
              branches={branches}
              onDone={(n) => {
                setNotice(n)
                reload()
              }}
            />
          )}

          <div className="flex min-w-0 flex-[2_1_420px] flex-col gap-6">
            <Card as="section" aria-label="Equipo" className="flex flex-col gap-1">
              <h2 className="m-0 mb-2 text-subtitle">Equipo</h2>
              {team === null && !loadError ? (
                <div className="flex flex-col gap-3" aria-hidden="true">
                  <Skeleton className="h-10 w-full" />
                  <Skeleton className="h-10 w-full" />
                </div>
              ) : (
                <ul className="m-0 flex list-none flex-col p-0">
                  {(team ?? []).map((m) => (
                    <MemberRow
                      key={m.id}
                      member={m}
                      email={emails.get(m.id)}
                      editable={manager && m.role !== 'owner' && (!m.hasAccess || m.user_id !== user?.id)}
                      canInvite={manager}
                      isMe={m.hasAccess && m.user_id === user?.id}
                      onRole={(role) => void run(() => updateMemberRole(m.id, role), `Cambiamos el rol de ${m.fullName}.`)}
                      onRevoke={() => void run(() => revokeMember(m.id), `${m.fullName} ya no es parte de tu equipo.`)}
                    />
                  ))}
                </ul>
              )}
            </Card>

            {active?.role === 'owner' && active.tenant && (
              <NotesAccessCard
                tenantId={tenantId}
                admin={active.tenant.notes_read_admin}
                reception={active.tenant.notes_read_reception}
                disabled={active.tenant.status !== 'active'}
                onSaved={refresh}
                onNotice={setNotice}
              />
            )}

            {manager && (
              <Card as="section" aria-label="Invitaciones pendientes" className="flex flex-col gap-1">
                <h2 className="m-0 mb-2 text-subtitle">Invitaciones pendientes</h2>
                {invites.length === 0 ? (
                  <p className="m-0 text-ui text-ink-muted">No hay invitaciones pendientes.</p>
                ) : (
                  <ul className="m-0 flex list-none flex-col p-0">
                    {invites.map((inv) => (
                      <li key={inv.id} className="flex flex-wrap items-center gap-3 border-t border-border py-3 first:border-t-0">
                        <div className="flex min-w-0 grow flex-col gap-0.5">
                          <span className="truncate text-ui font-semibold">{inv.email}</span>
                          <span className="text-caption text-ink-muted">
                            {ROLE_LABEL[inv.role]} · vence el {dateFmt.format(new Date(inv.expires_at))}
                          </span>
                        </div>
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() =>
                            void (async () => {
                              setNotice(null)
                              try {
                                const out = await inviteMember({ tenantId, email: inv.email, role: inv.role as AssignableRole, branchIds: inv.branch_ids, membershipId: inv.membership_id })
                                setNotice(outcomeNotice(out, inv.email))
                                reload()
                              } catch (e) {
                                setNotice({ tone: 'error', text: (e as Error).message })
                              }
                            })()
                          }
                        >
                          Reenviar
                        </Button>
                        <Button variant="ghost" size="sm" onClick={() => void run(() => revokeInvitation(inv.id), 'Cancelamos la invitación.')}>
                          Cancelar
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            )}
          </div>
        </div>
      </div>
    </>
  )
}

/** Permisos de lectura de las notas de evolución (0035). Solo la dueña o el dueño; apagados al inicio. */
function NotesAccessCard({
  tenantId,
  admin,
  reception,
  disabled,
  onSaved,
  onNotice,
}: {
  tenantId: string
  admin: boolean
  reception: boolean
  disabled: boolean
  onSaved: () => Promise<void>
  onNotice: (n: Notice | null) => void
}) {
  const [busy, setBusy] = useState(false)
  const save = async (next: { admin: boolean; reception: boolean }) => {
    onNotice(null)
    setBusy(true)
    try {
      await setNotesAccess(tenantId, next.admin, next.reception)
      await onSaved()
      onNotice({ tone: 'success', text: 'Guardamos quién puede ver las notas de evolución.' })
    } catch (e) {
      onNotice({ tone: 'error', text: clinicErrorMessage(e as { code?: string }) })
    } finally {
      setBusy(false)
    }
  }
  return (
    <Card as="section" aria-label="Permisos" className="flex flex-col gap-2">
      <h2 className="m-0 text-subtitle">Permisos</h2>
      <p className="m-0 text-ui text-ink-muted">
        Las notas de evolución las escriben y las firman los doctores, tú y el pasante. Aquí decides si administración o recepción pueden leerlas. Solo leen: no
        escriben, no firman ni agregan adendas. Cada vez que alguien las abre queda en la bitácora del paciente.
      </p>
      <Checkbox
        label="Administración puede ver las notas de evolución"
        checked={admin}
        disabled={busy || disabled}
        onChange={(e) => void save({ admin: e.target.checked, reception })}
      />
      <Checkbox
        label="Recepción puede ver las notas de evolución"
        checked={reception}
        disabled={busy || disabled}
        onChange={(e) => void save({ admin, reception: e.target.checked })}
      />
    </Card>
  )
}

function MemberRow({
  member,
  email,
  editable,
  canInvite,
  isMe,
  onRole,
  onRevoke,
}: {
  member: TeamMember
  email: string | undefined
  editable: boolean
  /** Solo la gerencia invita a un doctor sin acceso. */
  canInvite: boolean
  isMe: boolean
  onRole: (role: AssignableRole) => void
  onRevoke: () => void
}) {
  const [confirming, setConfirming] = useState(false)
  return (
    <li className="flex flex-wrap items-center gap-3 border-t border-border py-3 first:border-t-0">
      <div className="flex min-w-0 grow flex-col gap-1">
        <span className="truncate text-ui font-semibold">
          {member.fullName}
          {isMe && <span className="font-normal text-ink-muted"> (tú)</span>}
        </span>
        {!member.hasAccess && (
          <span className="text-caption text-ink-muted">
            Sin acceso a la app
            {canInvite && (
              <>
                {' · '}
                <Link to={`/doctores/${member.id}`} className="font-semibold text-violet">
                  Invitarlo
                </Link>
              </>
            )}
          </span>
        )}
        {!editable && (
          <span>
            <Badge tone={member.role === 'owner' ? 'violet' : 'neutral'}>{ROLE_LABEL[member.role]}</Badge>
          </span>
        )}
        {member.hasAccess && <MemberEmail email={email} hasAccess />}
        {(member.specialty || member.phone) && (
          <span className="text-caption text-ink-muted">
            {member.specialty}
            {member.specialty && member.phone && ' · '}
            {member.phone && (
              <a href={`tel:${member.phone}`} className="text-ink-muted">
                {formatPhone(member.phone)}
              </a>
            )}
          </span>
        )}
      </div>
      {editable && (
        <>
          <div className="w-56">
            <Select
              label={`Rol de ${member.fullName}`}
              className="text-ui"
              options={(member.hasAccess ? ASSIGNABLE_ROLES : OFFLINE_ROLES).map((r) => ({ value: r, label: ROLE_LABEL[r] }))}
              value={member.role}
              onChange={(e) => onRole(e.target.value as AssignableRole)}
            />
          </div>
          {confirming ? (
            <span className="flex items-center gap-2">
              <Button variant="danger" size="sm" onClick={onRevoke}>
                Sí, quitar
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setConfirming(false)}>
                No
              </Button>
            </span>
          ) : (
            <Button variant="ghost" size="sm" onClick={() => setConfirming(true)}>
              Quitar
            </Button>
          )}
        </>
      )}
    </li>
  )
}
