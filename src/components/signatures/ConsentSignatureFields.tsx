import { Input } from '@/components/ui/Input'
import type { ConsentSignature } from '@/lib/signatures'
import { SignaturePad } from './SignaturePad'

type Props = {
  value: ConsentSignature
  onChange: (v: ConsentSignature) => void
  /** Si es menor de edad, firma su madre, padre o tutor. */
  minor: boolean
  noticeVersion: string
  error?: string | null | undefined
}

/** Quién firma el consentimiento y el recuadro para firmar en el celular o la tablet. */
export function ConsentSignatureFields({ value, onChange, minor, noticeVersion, error }: Props) {
  const signer = minor ? 'tutor' : value.signer
  return (
    <div className="flex flex-col gap-3 rounded-md border border-border p-3">
      {minor ? (
        <p className="m-0 text-ui">Es menor de edad: firma su madre, padre o tutor.</p>
      ) : (
        <fieldset className="m-0 flex flex-wrap gap-4 border-0 p-0">
          <legend className="mb-1 p-0 text-ui font-medium">¿Quién firma?</legend>
          <label className="flex min-h-11 items-center gap-2 text-ui">
            <input
              type="radio"
              name="consent-signer"
              checked={signer === 'paciente'}
              onChange={() => onChange({ ...value, signer: 'paciente' })}
              className="size-5 accent-violet"
            />
            El paciente
          </label>
          <label className="flex min-h-11 items-center gap-2 text-ui">
            <input type="radio" name="consent-signer" checked={signer === 'tutor'} onChange={() => onChange({ ...value, signer: 'tutor' })} className="size-5 accent-violet" />
            Su madre, padre o tutor
          </label>
        </fieldset>
      )}
      {signer === 'tutor' && (
        <Input label="Nombre de quien firma" autoComplete="off" value={value.signerName} maxLength={160} onChange={(e) => onChange({ ...value, signerName: e.target.value })} />
      )}
      <SignaturePad
        label={signer === 'tutor' ? 'Firma de la madre, padre o tutor' : 'Firma del paciente'}
        hint={`Pásale el celular o la tablet para que firme con el dedo. Acepta el aviso de privacidad (versión ${noticeVersion}).`}
        error={error ?? undefined}
        onChange={(png) => onChange({ ...value, png })}
      />
    </div>
  )
}
