import { DEFAULT_TZ, todayIn } from '@/lib/agenda'
import { useWorkspace } from '@/workspace/workspace-context'

/** Fecha de hoy en la zona de la sucursal activa (la de la clínica si no hay). */
export function useClinicToday(): string {
  const { branches, activeBranchId } = useWorkspace()
  const tz = branches.find((b) => b.id === activeBranchId)?.timezone ?? branches[0]?.timezone ?? DEFAULT_TZ
  return todayIn(tz)
}
