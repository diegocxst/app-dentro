import { guidedPath, GUIDE_TASKS, type GuideTaskId } from './onboarding'

type OnboardingStep = { task: GuideTaskId; path: string; label: string; hint: string }

/** Los 5 pasos del onboarding (P04) y la tarea de la guía que cumple cada uno. */
export const ONBOARDING_STEPS: readonly OnboardingStep[] = [
  { task: 'identity', path: '/bienvenida', label: 'Identidad de tu clínica', hint: 'Nombre, logo y color de marca' },
  { task: 'branches', path: '/bienvenida/sucursales', label: 'Sucursales y unidades dentales', hint: 'Dónde y con qué atiendes' },
  { task: 'team', path: '/bienvenida/equipo', label: 'Tu equipo', hint: 'Invita doctores y recepción' },
  { task: 'treatments', path: '/bienvenida/tratamientos', label: 'Tratamientos y precios', hint: 'Catálogo para presupuestos' },
  { task: 'whatsapp', path: '/bienvenida/whatsapp', label: 'Conecta WhatsApp y Meta', hint: 'Para recibir leads' },
]

/**
 * Enlace a un paso cuando la clínica ya existe. La identidad se edita en Configuración:
 * `/bienvenida` solo sirve para crear la clínica y regresaría a Inicio.
 */
export function stepLink(step: OnboardingStep, guided: boolean): string {
  if (step.task === 'identity') return guidedPath(GUIDE_TASKS.find((t) => t.id === 'identity')!.path)
  return guided ? guidedPath(step.path) : step.path
}
