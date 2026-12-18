import { Link, useNavigate, useSearchParams } from 'react-router'
import { NewPatientForm } from '@/components/patients/NewPatientForm'
import { guideDone, isGuided, nextGuidePath, nextGuideTask } from '@/lib/onboarding'
import { PageHeader } from '@/pages/PageHeader'
import { useWorkspace } from '@/workspace/workspace-context'

/** P16 · Nuevo paciente con consentimiento expreso (obligatorio). */
export function NewPatientPage() {
  const navigate = useNavigate()
  const guided = isGuided(useSearchParams()[0])
  const done = guideDone(useWorkspace().active?.tenant.onboarding_state)

  /** Abre la ficha; desde la guía, la tarea que sigue (el presupuesto, con este paciente ya elegido). */
  const afterCreate = (patientId: string) => {
    const next = guided ? nextGuideTask(done, 'first_patient') : null
    if (!next) return `/pacientes/${patientId}`
    const path = nextGuidePath(done, 'first_patient')
    return next.id === 'first_quote' ? `${path}&paciente=${patientId}` : path
  }

  return (
    <div className="mx-auto w-full max-w-3xl">
      <PageHeader
        eyebrow="Pacientes"
        title="Nuevo paciente"
        actions={
          <Link to={guided ? '/' : '/pacientes'} className="text-ui font-semibold text-violet">
            {guided ? 'Hacerlo después' : 'Cancelar'}
          </Link>
        }
      />
      <NewPatientForm onCreated={(p) => navigate(afterCreate(p.id), { replace: true })} />
    </div>
  )
}
