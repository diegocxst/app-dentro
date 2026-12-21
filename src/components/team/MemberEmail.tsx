/** Correo con el que entra la persona (solo lectura). Un doctor sin acceso no tiene. */
export function MemberEmail({ email, hasAccess }: { email: string | undefined; hasAccess: boolean }) {
  if (email) {
    return (
      <a href={`mailto:${email}`} className="text-caption break-all text-ink-muted">
        {email}
      </a>
    )
  }
  return hasAccess ? null : <span className="text-caption text-ink-muted">Sin correo</span>
}
