import { useEffect } from 'react'
import { getAppointment } from '@/data/agenda'
import { getEvent } from '@/data/events'
import { useWorkspace } from '@/workspace/workspace-context'

/**
 * E4-B1 y M8-C: al abrir la agenda con `?evento=` o `?cita=` (p. ej. desde una notificación),
 * cambia a su sucursal si es otra y quien la abre tiene acceso a ella.
 */
export function useOpenBranch(eventId: string | null, appointmentId: string | null) {
  const { branches, activeBranchId, setActiveBranch } = useWorkspace()
  const branchIds = branches.map((b) => b.id).join(',')
  useEffect(() => {
    // Con una sola sucursal no hay a dónde cambiar.
    if ((!eventId && !appointmentId) || !activeBranchId || !branchIds.includes(',')) return
    let current = true
    const load: Promise<{ branch_id: string } | null> = eventId ? getEvent(eventId) : getAppointment(appointmentId ?? '')
    load.then(
      (e) => {
        if (!current || !e || e.branch_id === activeBranchId) return
        if (branchIds.split(',').includes(e.branch_id)) setActiveBranch(e.branch_id)
      },
      () => undefined,
    )
    return () => {
      current = false
    }
  }, [eventId, appointmentId, activeBranchId, branchIds, setActiveBranch])
}
