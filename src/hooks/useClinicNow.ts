import { useEffect, useState } from 'react'
import { DEFAULT_TZ, zonedParts } from '@/lib/agenda'
import { useWorkspace } from '@/workspace/workspace-context'

/** Fecha («AAAA-MM-DD») y hora («HH:MM») de la clínica; se actualiza cada minuto. */
export function useClinicNow(): { today: string; now: string } {
  const { branches, activeBranchId } = useWorkspace()
  const tz = branches.find((b) => b.id === activeBranchId)?.timezone ?? branches[0]?.timezone ?? DEFAULT_TZ
  const [tick, setTick] = useState(() => Date.now())
  useEffect(() => {
    const id = window.setInterval(() => setTick(Date.now()), 60_000)
    return () => window.clearInterval(id)
  }, [])
  const { date, time } = zonedParts(new Date(tick), tz)
  return { today: date, now: time }
}
