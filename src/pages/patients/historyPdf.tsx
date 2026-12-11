/* eslint-disable react-refresh/only-export-components -- módulo de PDF (no es UI de la app; no usa recarga en caliente) */
// PDF de la historia clínica con la identidad de la clínica (HC-B2b). Se carga solo al usarlo.
import { Document, Image, Page, StyleSheet, Text, View, pdf } from '@react-pdf/renderer'
import type { HistoryPrint, PrintNote, PrintSignature } from '@/data/historyPrint'
import { summarizeExam } from '@/lib/clinicalExam'
import { summarizeNote } from '@/lib/evolutionNotes'
import { MARITAL_OPTIONS, recordLabel, SEX_OPTIONS, summarizeHistory } from '@/lib/clinicalHistory'
import { CONDITIONS, LAYER_LABEL, MOBILITY_LABELS, SURFACE_NAMES } from '@/lib/odontogram'
import { formatPhone } from '@/lib/phone'
import { licenseLine, shortHash } from '@/lib/signatures'
import { base, C, ClinicBand, day, type ClinicPdf } from '@/pages/pdf/pdfBase'

export type HistoryPdfData = { clinic: ClinicPdf; data: HistoryPrint }

/** Helvetica (WinAnsi) no trae algunos signos: se cambian por equivalentes. */
export const pdfText = (v: string) => v.replace(/−/g, '-').replace(/≥/g, '>=').replace(/≤/g, '<=').replace(/₂/g, '2').replace(/[^\n\u0020-\u00FF…«»“”‘’–—•€]/g, '')

const dateTime = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit' })
const dt = (v: string) => dateTime.format(new Date(v))

const s = StyleSheet.create({
  ...base,
  title: { fontSize: 16, lineHeight: 1.3, fontFamily: 'Helvetica-Bold', marginTop: 2, marginBottom: 2 },
  section: { marginTop: 14 },
  h2: { fontSize: 11, fontFamily: 'Helvetica-Bold', marginBottom: 4, paddingBottom: 3, borderBottomWidth: 1, borderBottomColor: C.border },
  field: { flexDirection: 'row', paddingVertical: 1 },
  key: { width: 120, color: C.muted },
  val: { flex: 1 },
  line: { paddingVertical: 1 },
  alert: { marginTop: 4, padding: 6, borderRadius: 4, backgroundColor: '#FDECEC', color: '#A3262A', fontFamily: 'Helvetica-Bold' },
  warn: { marginTop: 6, padding: 6, borderRadius: 4, backgroundColor: '#FFF4E0', color: '#8A5300' },
  thead: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: C.border, paddingBottom: 3, color: C.muted, fontSize: 9 },
  tr: { flexDirection: 'row', paddingVertical: 3, borderBottomWidth: 1, borderBottomColor: C.soft },
  statement: { marginTop: 4, padding: 8, borderRadius: 4, backgroundColor: C.soft },
  signRow: { flexDirection: 'row', gap: 24, marginTop: 10 },
  signBox: { flex: 1 },
  signImage: { height: 60, objectFit: 'contain', marginBottom: 2 },
  signBlank: { height: 60 },
  signLine: { borderTopWidth: 1, borderTopColor: C.ink, paddingTop: 3 },
  note: { marginTop: 8, paddingTop: 6, borderTopWidth: 1, borderTopColor: C.soft },
  addendum: { marginTop: 3, paddingLeft: 8, borderLeftWidth: 2, borderLeftColor: C.border },
})

function Field({ k, v }: { k: string; v: string | null | undefined }) {
  if (!v) return null
  return (
    <View style={s.field}>
      <Text style={s.key}>{k}</Text>
      <Text style={s.val}>{pdfText(v)}</Text>
    </View>
  )
}

function Lines({ sections }: { sections: { title: string; lines: string[] }[] }) {
  return (
    <>
      {sections.map((sec) => (
        <Text key={sec.title} style={s.line}>
          <Text style={s.muted}>{sec.title}: </Text>
          {pdfText(sec.lines.join(' · '))}
        </Text>
      ))}
    </>
  )
}

/** Un espacio de firma: con la firma guardada o en blanco para firmar a mano. */
function SignBox({ label, sig, name }: { label: string; sig: PrintSignature | null; name: string }) {
  return (
    <View style={s.signBox} wrap={false}>
      {sig ? <Image src={`data:image/png;base64,${sig.png}`} style={s.signImage} /> : <View style={s.signBlank} />}
      <View style={s.signLine}>
        <Text style={s.bold}>{label}</Text>
        <Text>{pdfText(sig ? sig.signer_name : name)}</Text>
        {sig ? (
          <>
            {licenseLine(sig.signer_kind, sig.signer_license) && <Text>{licenseLine(sig.signer_kind, sig.signer_license)}</Text>}
            <Text style={s.muted}>
              {dt(sig.signed_at)} · huella {shortHash(sig.sha256)}
            </Text>
          </>
        ) : (
          <Text style={s.muted}>Fecha: ____________________</Text>
        )}
      </View>
    </View>
  )
}

const dateOnly = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'long', year: 'numeric' })
/** Fecha local de un momento (no la fecha UTC). */
const dayOnly = (v: string) => dateOnly.format(new Date(v))

/** Una nota firmada: contenido, quién la firmó (con cédula), huella y adendas. */
function NoteBlock({ n }: { n: PrintNote }) {
  return (
    <View style={s.note}>
      <View wrap={false}>
        <Text style={s.bold}>
          {dt(n.attended_at)} · {pdfText(n.author ?? n.signer_name)}
        </Text>
        <Text style={s.muted}>{n.appointment_starts_at ? `Cita del ${dt(n.appointment_starts_at)}` : 'Sin cita'}</Text>
      </View>
      {/* Cada línea ya usa «·» por dentro (tratamiento · pieza): se separan con «;». */}
      {summarizeNote(n.content, n.treatment_name, n.plan_done, dt).map((sec) => (
        <Text key={sec.title} style={s.line}>
          <Text style={s.muted}>{sec.title}: </Text>
          {pdfText(sec.lines.join('; '))}
        </Text>
      ))}
      <Text style={s.muted}>
        Firmada por {pdfText(n.signer_name)}
        {n.signer_license ? ` · Céd. Prof. ${n.signer_license}` : ''} el {dt(n.signed_at)} · huella {shortHash(n.content_sha256)}
      </Text>
      {n.addenda.map((a, i) => (
        <View key={i} style={s.addendum} wrap={false}>
          <Text style={s.muted}>
            Adenda · {dt(a.created_at)}
            {a.author ? ` · ${pdfText(a.author)}` : ''}
          </Text>
          <Text>{pdfText(a.body)}</Text>
        </View>
      ))}
    </View>
  )
}

function HistoryDocument({ clinic, data }: HistoryPdfData) {
  const p = data.patient
  const sig = data.signature
  const signed = sig && !sig.has_changes ? sig : null
  const patientLabel = data.is_minor ? 'Firma de la madre, padre o tutor' : 'Firma del paciente'
  const patientName = data.is_minor ? (p.guardian_name ?? 'Nombre: ______________________') : p.full_name
  const docName = (id: string) => data.exam?.documents.find((d) => d.id === id)?.name
  // Lo realizado (0037) es trabajo existente: va con los hallazgos, con su fecha y doctor.
  const isDone = (c: HistoryPrint['chart'][number]) => c.status === 'done'
  const findings = data.chart.filter((c) => c.layer === 'finding' || isDone(c))
  const plan = data.chart.filter((c) => c.layer === 'plan' && !isDone(c))
  const notes = data.notes ?? []
  return (
    <Document title={`Historia clínica · ${p.full_name}`} author={clinic.name} creator="dentro" language="es-MX">
      <Page size="LETTER" style={s.page}>
        <ClinicBand clinic={clinic} />
        <View style={s.body}>
          <Text style={s.title}>Historia clínica</Text>
          <Text style={s.muted}>
            {pdfText(p.full_name)}
            {p.record_number ? ` · ${recordLabel(p.record_number)}` : ''} · impresa el {dt(data.generated_at)}
          </Text>

          <View style={s.section}>
            <Text style={s.h2}>Identificación</Text>
            <Field k="Nombre" v={p.full_name} />
            <Field k="Fecha de nacimiento" v={p.birth_date ? day(p.birth_date) : null} />
            <Field k="Sexo" v={SEX_OPTIONS.find((o) => o.value === p.sex)?.label ?? p.sex} />
            <Field k="CURP" v={p.curp} />
            <Field k="Teléfono" v={p.phone_e164 ? formatPhone(p.phone_e164) : null} />
            <Field k="Correo" v={p.email} />
            <Field k="Domicilio" v={p.address} />
            <Field k="Ocupación" v={p.occupation} />
            <Field k="Estado civil" v={MARITAL_OPTIONS.find((o) => o.value === p.marital_status)?.label ?? p.marital_status} />
            <Field k="Emergencias" v={p.emergency_name ? `${p.emergency_name}${p.emergency_phone ? ` · ${formatPhone(p.emergency_phone)}` : ''}` : null} />
            <Field
              k="Tutor"
              v={p.guardian_name ? `${p.guardian_name}${p.guardian_relationship ? ` (${p.guardian_relationship})` : ''}${p.guardian_phone ? ` · ${formatPhone(p.guardian_phone)}` : ''}` : null}
            />
            <Field k="Doctor tratante" v={p.primary_doctor} />
          </View>

          <View style={s.section}>
            <Text style={s.h2}>Antecedentes</Text>
            {data.history ? (
              <>
                <Text style={s.muted}>
                  Versión {data.history.version} · capturó {pdfText(data.history.captured_by ?? 'el equipo')} el {dt(data.history.created_at)}
                  {data.history.validated_at ? ` · validó ${pdfText(data.history.validated_by ?? 'un doctor')} el ${dt(data.history.validated_at)}` : ' · SIN VALIDAR'}
                </Text>
                {data.history.alerts.length > 0 && <Text style={s.alert}>Alertas médicas: {pdfText(data.history.alerts.join(' · '))}</Text>}
                <Lines sections={summarizeHistory(data.history.content)} />
              </>
            ) : (
              <Text style={s.muted}>Sin antecedentes capturados.</Text>
            )}
          </View>

          <View style={s.section}>
            <Text style={s.h2}>Exploración y diagnóstico</Text>
            {data.exam ? (
              <>
                <Text style={s.muted}>
                  Versión {data.exam.version} · capturó {pdfText(data.exam.captured_by ?? 'el equipo')} el {dt(data.exam.created_at)}
                </Text>
                <Lines sections={summarizeExam(data.exam.content, docName)} />
              </>
            ) : (
              <Text style={s.muted}>Sin exploración capturada.</Text>
            )}
          </View>

          <View style={s.section}>
            <Text style={s.h2}>Odontograma</Text>
            {data.chart.length === 0 ? (
              <Text style={s.muted}>Sin hallazgos ni plan marcados.</Text>
            ) : (
              <>
                <View style={s.thead} fixed={false}>
                  <Text style={{ width: 40 }}>Pieza</Text>
                  <Text style={{ width: 60 }}>Tipo</Text>
                  <Text style={{ width: 90 }}>Qué</Text>
                  <Text style={{ width: 80 }}>Superficie</Text>
                  <Text style={{ flex: 1 }}>Tratamiento</Text>
                </View>
                {[...findings, ...plan].map((c, i) => (
                  <View key={i} style={s.tr} wrap={false}>
                    <Text style={{ width: 40 }}>{c.tooth}</Text>
                    <Text style={{ width: 60 }}>{isDone(c) ? 'Realizado' : LAYER_LABEL[c.layer]}</Text>
                    <Text style={{ width: 90 }}>{CONDITIONS[c.condition]?.label ?? c.condition}</Text>
                    <Text style={{ width: 80 }}>{c.surface ? SURFACE_NAMES[c.surface] : 'Pieza completa'}</Text>
                    <Text style={{ flex: 1 }}>
                      {c.treatment ? pdfText(c.treatment) : isDone(c) ? '' : '—'}
                      {isDone(c) && c.done_at ? `${c.treatment ? ' · ' : ''}el ${dayOnly(c.done_at)}${c.done_by ? ` (${pdfText(c.done_by)})` : ''}` : ''}
                    </Text>
                  </View>
                ))}
              </>
            )}
          </View>

          <View style={s.section}>
            <Text style={s.h2}>Periodonto</Text>
            {data.perio.length === 0 ? (
              <Text style={s.muted}>Sin capturas del periodonto.</Text>
            ) : (
              <>
                <View style={s.thead}>
                  <Text style={{ width: 40 }}>Pieza</Text>
                  <Text style={{ width: 100 }}>Sondaje máximo</Text>
                  <Text style={{ width: 70 }}>Sangrado</Text>
                  <Text style={{ width: 70 }}>Movilidad</Text>
                  <Text style={{ flex: 1 }}>Capturado</Text>
                </View>
                {data.perio.map((e) => (
                  <View key={e.tooth} style={s.tr} wrap={false}>
                    <Text style={{ width: 40 }}>{e.tooth}</Text>
                    <Text style={{ width: 100 }}>{e.probing_max_mm} mm</Text>
                    <Text style={{ width: 70 }}>{e.bleeding ? 'Sí' : 'No'}</Text>
                    <Text style={{ width: 70 }}>{MOBILITY_LABELS[e.mobility] ?? e.mobility}</Text>
                    <Text style={{ flex: 1 }}>{day(e.recorded_at)}</Text>
                  </View>
                ))}
              </>
            )}
          </View>

          <View style={s.section} wrap={false}>
            <Text style={s.h2}>Declaración y firmas</Text>
            <Text style={s.statement}>{pdfText(data.statement.text)}</Text>
            {sig?.has_changes && (
              <Text style={s.warn}>Hay cambios desde la firma del {dt(sig.signed_at)}: esta impresión es lo vigente y se firma de nuevo.</Text>
            )}
            <View style={s.signRow}>
              <SignBox label={patientLabel} sig={signed?.patient ?? null} name={patientName} />
              <SignBox label="Firma del odontólogo" sig={signed?.doctor ?? null} name="Nombre y cédula profesional: ______________" />
            </View>
          </View>

          <View style={s.section}>
            <Text style={s.h2}>Notas de evolución</Text>
            {data.notes_included === false ? (
              <Text style={s.warn}>Las notas de evolución no se incluyen: no tienes permiso para verlas.</Text>
            ) : notes.length === 0 ? (
              <Text style={s.muted}>Sin notas de evolución firmadas.</Text>
            ) : (
              notes.map((n) => <NoteBlock key={n.id} n={n} />)
            )}
          </View>
        </View>

        <Text
          style={s.footer}
          fixed
          render={({ pageNumber, totalPages }) => `${pdfText(clinic.name)} · Historia clínica de ${pdfText(p.full_name)} · confidencial · página ${pageNumber} de ${totalPages}`}
        />
      </Page>
    </Document>
  )
}

export async function renderHistoryPdf(d: HistoryPdfData): Promise<Blob> {
  return pdf(<HistoryDocument {...d} />).toBlob()
}
