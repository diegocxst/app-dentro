import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { LoadError } from '@/components/feedback/LoadError'
import { SignaturePad } from '@/components/signatures/SignaturePad'
import { SignatureViewer } from '@/components/signatures/SignatureViewer'
import { Alert } from '@/components/ui/Alert'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { Input } from '@/components/ui/Input'
import { Skeleton } from '@/components/ui/Skeleton'
import { useHistoryPdf } from '@/hooks/useHistoryPdf'
import { fetchSignatureState, signClinicalHistory, type HistorySignature, type SignatureState } from '@/data/signatures'
import { rpcErrorMessage } from '@/lib/errors'
import { dataUrlBytes, MAX_SIGNATURE_BYTES, shortHash, signerText, type SignerKind } from '@/lib/signatures'

const dateTimeFmt = new Intl.DateTimeFormat('es-MX', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
})

/** Qué cubre una firma: versiones de antecedentes y exploración, y el odontograma de ese momento. */
const coverage = (h: number | null, e: number | null) =>
  `Antecedentes versión ${h ?? '-'} · ${e === null ? 'sin exploración' : `exploración versión ${e}`} · odontograma y periodonto de ese momento`

/**
 * Pestaña «Declaración y firmas» (M7-B · HC-B2a, §3.18): declaración de veracidad, firma del
 * paciente (o tutor) y del odontólogo en la tablet o el celular de la clínica. Si la historia
 * cambia después de firmada, avisa y deja volver a firmar; las firmas anteriores se conservan.
 */
export function SignaturesTab({ patientId, canWrite, onGoToHistory }: { patientId: string; canWrite: boolean; onGoToHistory?: () => void }) {
  const [state, setState] = useState<SignatureState | null>(null)
  const [failed, setFailed] = useState<'denied' | 'error' | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [signing, setSigning] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const reload = useCallback(() => setAttempt((n) => n + 1), [])
  const historyPdf = useHistoryPdf(patientId)

  useEffect(() => {
    let current = true
    fetchSignatureState(patientId).then(
      (s) => {
        if (!current) return
        setFailed(null)
        setState(s)
      },
      (e: { code?: string }) => current && setFailed(e?.code === '42501' ? 'denied' : 'error'),
    )
    return () => {
      current = false
    }
  }, [patientId, attempt])

  if (failed === 'denied') return <Alert tone="info">La declaración y las firmas las ven los doctores, la dueña o el dueño y la administración.</Alert>
  if (failed) return <LoadError title="No pudimos abrir las firmas" onRetry={reload} />
  if (!state) return <Skeleton className="h-64 w-full" label="Abriendo las firmas" />

  const last = state.signatures[0]
  const canSign = canWrite && state.can_sign
  return (
    <div className="flex flex-col gap-4">
      {notice && <Alert tone="success">{notice}</Alert>}
      <Card as="section" aria-label="Estado de la firma" className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="m-0 text-subtitle">Declaración y firmas</h2>
          {!last ? <Badge tone="neutral">Sin firmar</Badge> : state.has_changes ? <Badge tone="warning">Cambios desde la firma</Badge> : <Badge tone="success">Firmada</Badge>}
        </div>
        <p className="m-0 text-ui text-ink-muted">
          {last
            ? `Última firma el ${dateTimeFmt.format(new Date(last.signed_at))}: ${signerText(last.signer_kind, last.signer_name)} y ${last.doctor_name}.`
            : 'La historia aún no tiene firmas.'}
        </p>
        {state.has_changes && <Alert tone="warning">Hay cambios desde la firma. Vuelve a firmar para que la firma cubra lo vigente; la firma anterior se conserva.</Alert>}
        {!state.current.history_validated && (
          <Alert tone="info">
            Para firmar, primero valida los antecedentes.{' '}
            {onGoToHistory && (
              <button type="button" className="font-semibold text-violet underline" onClick={onGoToHistory}>
                Ir a antecedentes
              </button>
            )}
          </Alert>
        )}
        {!state.can_sign && <p className="m-0 text-caption text-ink-muted">Solo lectura: firman los doctores, la dueña o el dueño y el pasante.</p>}
        {historyPdf.error && <Alert tone="error">{historyPdf.error}</Alert>}
        {historyPdf.notice && <Alert tone="info">{historyPdf.notice}</Alert>}
        <div className="flex flex-wrap gap-2">
          {canSign && state.current.history_validated && !signing && (
            <Button
              type="button"
              onClick={() => {
                setNotice(null)
                setSigning(true)
              }}
            >
              {last ? 'Volver a firmar' : 'Firmar la historia'}
            </Button>
          )}
          <Button type="button" variant="secondary" loading={historyPdf.busy} onClick={() => void historyPdf.download()}>
            Descargar PDF
          </Button>
        </div>
        <p className="m-0 text-caption text-ink-muted">
          El PDF lleva la historia vigente con la identidad de la clínica. {last && !state.has_changes ? 'Incluye las firmas.' : 'Deja los espacios para firmar a mano.'} Queda en la bitácora.
        </p>
      </Card>

      {signing && (
        <SignForm
          patientId={patientId}
          state={state}
          onCancel={() => setSigning(false)}
          onSigned={() => {
            setSigning(false)
            setNotice('Listo. Guardamos las firmas de la historia clínica.')
            reload()
          }}
          onStale={reload}
        />
      )}

      <Card as="section" aria-label="Firmas de la historia" className="flex flex-col gap-3">
        <h3 className="m-0 text-ui font-semibold">Firmas</h3>
        {state.signatures.length === 0 ? (
          <p className="m-0 text-ui text-ink-muted">Todavía no hay firmas.</p>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-3 p-0">
            {state.signatures.map((s, i) => (
              <SignatureItem key={s.id} s={s} latest={i === 0} />
            ))}
          </ul>
        )}
      </Card>
    </div>
  )
}

function SignatureItem({ s, latest }: { s: HistorySignature; latest: boolean }) {
  return (
    <li className="flex flex-col gap-2 rounded-md border border-border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-ui font-semibold">Firmada el {dateTimeFmt.format(new Date(s.signed_at))}</span>
        {latest && <Badge tone="neutral">Más reciente</Badge>}
      </div>
      <dl className="m-0 grid grid-cols-1 gap-x-4 gap-y-1 text-ui sm:grid-cols-[auto_1fr]">
        <dt className="text-ink-muted">{s.signer_kind === 'tutor' ? 'Madre, padre o tutor' : 'Paciente'}</dt>
        <dd className="m-0">{s.signer_name}</dd>
        <dt className="text-ink-muted">Odontólogo</dt>
        <dd className="m-0">
          {s.doctor_name} · {s.doctor_license ? `Cédula ${s.doctor_license}` : 'Sin cédula'}
        </dd>
        <dt className="text-ink-muted">Cubre</dt>
        <dd className="m-0">{coverage(s.history_version, s.exam_version)}</dd>
        <dt className="text-ink-muted">Huellas</dt>
        <dd className="m-0 font-mono text-caption">
          {shortHash(s.patient_sha256)} · {shortHash(s.doctor_sha256)}
        </dd>
      </dl>
      <div className="flex flex-wrap gap-4">
        <SignatureViewer signatureId={s.patient_signature_id} label={s.signer_kind === 'tutor' ? 'Firma del tutor' : 'Firma del paciente'} />
        <SignatureViewer signatureId={s.doctor_signature_id} label="Firma del odontólogo" />
      </div>
    </li>
  )
}

function SignForm(props: { patientId: string; state: SignatureState; onCancel: () => void; onSigned: () => void; onStale: () => void }) {
  const { state } = props
  const [signer, setSigner] = useState<SignerKind>(state.is_minor ? 'tutor' : 'paciente')
  const [signerName, setSignerName] = useState(state.guardian_name ?? '')
  const [patientPng, setPatientPng] = useState<string | null>(null)
  const [doctorPng, setDoctorPng] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const who = state.is_minor ? 'tutor' : signer

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    if (who === 'tutor' && !signerName.trim()) return setError('Escribe el nombre de quien firma.')
    if (!patientPng || !doctorPng) return setError('Faltan firmas: firma el paciente y luego el odontólogo.')
    if (dataUrlBytes(patientPng) > MAX_SIGNATURE_BYTES || dataUrlBytes(doctorPng) > MAX_SIGNATURE_BYTES) {
      return setError('Una firma es muy grande. Bórrala y fírmala de nuevo.')
    }
    setBusy(true)
    try {
      await signClinicalHistory({
        patientId: props.patientId,
        signer: who,
        signerName,
        patientPng,
        doctorPng,
        current: state.current,
      })
      props.onSigned()
    } catch (err) {
      const code = (err as { code?: string }).code
      if (code === '22023') {
        setError('La historia cambió mientras firmaban o falta un dato. Actualizamos lo vigente: revísalo y vuelvan a firmar.')
        props.onStale()
      } else {
        setError(rpcErrorMessage(err as { code?: string }))
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card as="section" aria-label="Firmar la historia clínica">
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        <h3 className="m-0 text-subtitle">Firmar la historia clínica</h3>
        <p className="m-0 text-caption text-ink-muted">Se firma: {coverage(state.current.history_version, state.current.exam_version).replace(' de ese momento', ' de hoy')}.</p>
        <blockquote className="m-0 rounded-md border-l-4 border-violet bg-surface p-3 text-ui">
          {state.statement.text}
          <span className="mt-1 block text-caption text-ink-muted">Declaración {state.statement.version}</span>
        </blockquote>

        <section aria-label="Firma del paciente" className="flex flex-col gap-3">
          {state.is_minor ? (
            <p className="m-0 text-ui">{state.patient_name} es menor de edad: firma su madre, padre o tutor.</p>
          ) : (
            <fieldset className="m-0 flex flex-wrap gap-4 border-0 p-0">
              <legend className="mb-1 p-0 text-ui font-medium">¿Quién firma?</legend>
              <label className="flex min-h-11 items-center gap-2 text-ui">
                <input type="radio" name="history-signer" checked={signer === 'paciente'} onChange={() => setSigner('paciente')} className="size-5 accent-violet" />
                {state.patient_name}
              </label>
              <label className="flex min-h-11 items-center gap-2 text-ui">
                <input type="radio" name="history-signer" checked={signer === 'tutor'} onChange={() => setSigner('tutor')} className="size-5 accent-violet" />
                Su madre, padre o tutor
              </label>
            </fieldset>
          )}
          {who === 'tutor' && <Input label="Nombre de quien firma" autoComplete="off" maxLength={160} value={signerName} onChange={(e) => setSignerName(e.target.value)} />}
          <SignaturePad
            label={who === 'tutor' ? 'Firma de la madre, padre o tutor' : 'Firma del paciente'}
            hint="Pásale el celular o la tablet para que lea la declaración y firme con el dedo."
            onChange={setPatientPng}
          />
        </section>

        <section aria-label="Firma del odontólogo" className="flex flex-col gap-3">
          <p className="m-0 text-ui">
            Firma {state.my_label ?? 'el odontólogo'} · {state.my_license ? `Cédula ${state.my_license}` : 'Sin cédula profesional'}
            {!state.my_license && (
              <span className="block text-caption text-ink-muted">
                Es opcional. Puedes agregarla en{' '}
                <Link to="/configuracion/perfil" className="font-semibold text-violet">
                  Mi perfil
                </Link>
                .
              </span>
            )}
          </p>
          <SignaturePad label="Firma del odontólogo" onChange={setDoctorPng} />
        </section>

        {error && <Alert tone="error">{error}</Alert>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="secondary" onClick={props.onCancel}>
            Cancelar
          </Button>
          <Button type="submit" loading={busy}>
            Guardar firmas
          </Button>
        </div>
      </form>
    </Card>
  )
}
