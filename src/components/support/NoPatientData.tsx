/** Aviso junto al formulario: en soporte no van datos de pacientes (M15-B2-A). */
export function NoPatientData() {
  return (
    <p className="m-0 rounded-md border border-warning/40 bg-warning-soft px-3 py-2 text-caption text-ink">
      No escribas ni muestres datos de pacientes (nombres, teléfonos, notas o expedientes). Si mandas capturas, tápalos antes.
    </p>
  )
}

export const textareaClasses =
  'w-full rounded-sm border border-border bg-surface-raised p-3 text-ui text-ink placeholder:text-ink-muted focus:outline-2 focus:outline-violet'
