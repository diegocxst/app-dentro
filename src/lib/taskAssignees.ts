import { seesAllTasks } from './tasks'

/**
 * A quién se le puede asignar una tarea (misma regla que la base, 0039): un lead, solo
 * gerencia y recepción; un paciente, ellas y su doctor tratante; un presupuesto, sin pasantes.
 */
export function canReceive(
  member: { id: string; role: string },
  link: { patient_id: string | null; lead_id: string | null; quote_id: string | null; patient_doctor_id: string | null },
): boolean {
  if (link.lead_id && !seesAllTasks(member.role)) return false
  if (link.quote_id && member.role === 'doctor_intern') return false
  if (link.patient_id && !seesAllTasks(member.role) && link.patient_doctor_id !== member.id) return false
  return true
}
