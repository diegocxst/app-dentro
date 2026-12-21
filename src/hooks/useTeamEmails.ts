import { useEffect, useState } from 'react'
import { fetchTeamEmails } from '@/data/team'

/** Correos del equipo por membresía. Si no cargan, la pantalla sigue sin ellos. */
export function useTeamEmails(tenantId: string | undefined): ReadonlyMap<string, string> {
  const [loaded, setLoaded] = useState<{ tenantId: string; emails: Map<string, string> } | null>(null)
  useEffect(() => {
    if (!tenantId) return
    let current = true
    fetchTeamEmails(tenantId).then(
      (emails) => current && setLoaded({ tenantId, emails }),
      () => undefined,
    )
    return () => {
      current = false
    }
  }, [tenantId])
  return loaded && loaded.tenantId === tenantId ? loaded.emails : EMPTY
}
const EMPTY: ReadonlyMap<string, string> = new Map()
