import { useEffect, useState } from 'react'
import { fetchTeam } from '@/data/team'
import { ROLE_LABEL } from '@/lib/roles'

export type MemberOption = { id: string; name: string; role: string }

/** Todo el equipo activo (recepción incluida), para «Atendió» (M4-D). */
export function useTeamMembers(tenantId: string | undefined) {
  const [members, setMembers] = useState<MemberOption[]>([])
  useEffect(() => {
    if (!tenantId) return
    let current = true
    fetchTeam(tenantId).then(
      (team) => current && setMembers(team.map((m) => ({ id: m.id, name: m.fullName, role: ROLE_LABEL[m.role] }))),
      () => undefined,
    )
    return () => {
      current = false
    }
  }, [tenantId])
  return members
}
