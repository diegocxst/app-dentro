// Reglas puras de las firmas en pantalla (HC-B2a). Las mismas que aplica la base (0032).

export type SignerKind = 'paciente' | 'tutor'

/** Firma del consentimiento al dar de alta (solo cuando lo aceptó en digital). */
export type ConsentSignature = {
  signer: SignerKind
  /** Nombre de la madre, el padre o el tutor (solo si firma el tutor). */
  signerName: string
  /** PNG en data URL; null mientras el recuadro esté vacío. */
  png: string | null
}

export const emptyConsentSignature = (): ConsentSignature => ({ signer: 'paciente', signerName: '', png: null })

/** Un menor no firma solo: la firma siempre es de su madre, padre o tutor. */
export const effectiveConsent = (sig: ConsentSignature, minor: boolean): ConsentSignature => (minor ? { ...sig, signer: 'tutor' } : sig)

/** Cédula profesional: de 4 a 10 dígitos (opcional). */
export const LICENSE_RE = /^\d{4,10}$/

/** La base acepta firmas de hasta 200 KB. */
export const MAX_SIGNATURE_BYTES = 204800

/** Bytes aproximados de un PNG en data URL (base64). */
export function dataUrlBytes(dataUrl: string): number {
  const b64 = dataUrl.replace(/^data:image\/png;base64,/, '')
  return Math.floor((b64.length * 3) / 4)
}

/**
 * Qué le falta a la firma del consentimiento; null si está lista.
 * Un menor no firma solo: firma su madre, padre o tutor con su nombre.
 */
export function consentSignatureProblem(sig: ConsentSignature, minor: boolean): string | null {
  if (minor && sig.signer === 'paciente') return 'Es menor de edad: firma su madre, padre o tutor.'
  if (sig.signer === 'tutor' && sig.signerName.trim().length === 0) return 'Escribe el nombre de quien firma.'
  if (!sig.png) return 'Falta la firma en el recuadro.'
  if (dataUrlBytes(sig.png) > MAX_SIGNATURE_BYTES) return 'La firma es muy grande. Bórrala y fírmala de nuevo.'
  return null
}

/** Primeros caracteres de la huella SHA-256, para mostrarla. */
export const shortHash = (sha256: string) => `${sha256.slice(0, 8)}…${sha256.slice(-4)}`

/** «Paciente» o «Tutor: Nombre». */
export function signerText(kind: string, name: string) {
  return kind === 'tutor' ? `${name} (madre, padre o tutor)` : name
}

/** Línea de la cédula en el PDF: solo para el odontólogo y solo si tiene cédula. */
export function licenseLine(kind: string, license: string | null | undefined): string | null {
  return kind === 'odontologo' && license?.trim() ? `Cédula profesional: ${license.trim()}` : null
}
