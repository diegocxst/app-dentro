import { useEffect } from 'react'
import { getEvent } from '@/data/events'
import { useWorkspace } from '@/workspace/workspace-context'

/**
 * E4-B1: al abrir la agenda con `?evento=` (p. ej. desde una notificación), cambia a la
 * sucursal del evento si es otra y quien la abre tiene acceso a ella.
 */
export function useEventBranch(eventId: string | null) {
  const { branches, activeBranchId, setActiveBranch } = useWorkspace()
  const branchIds = branches.map((b) => b.id).join(',')
  useEffect(() => {
    if (!eventId || !activeBranchId) return
    let current = true
    getEvent(eventId).then(
      (e) => {
        if (!current || !e || e.branch_id === activeBranchId) return
        if (branchIds.split(',').includes(e.branch_id)) setActiveBranch(e.branch_id)
      },
      () => undefined,
    )
    return () => {
      current = false
    }
  }, [eventId, activeBranchId, branchIds, setActiveBranch])
}
