/* eslint-disable react-refresh/only-export-components -- módulo de PDF (no es UI de la app; no usa recarga en caliente) */
// PDF legible de la exportación ARCO. Se carga solo al exportar (import dinámico).
import { Document, Font, Image, Page, StyleSheet, Text, View, pdf } from '@react-pdf/renderer'
import { ARCO_STATUS, channelLabel, rightLabel, type PatientExport } from '@/lib/arco'
import { MARITAL_OPTIONS, recordLabel, SEX_OPTIONS, summarizeHistory, type HistoryContent } from '@/lib/clinicalHistory'
import { summarizeExam, type ExamContent } from '@/lib/clinicalExam'
import { summarizeNote } from '@/lib/evolutionNotes'
import { kindLabel } from '@/lib/documents'
import { CONDITIONS, LAYER_LABEL, MOBILITY_LABELS, SURFACE_NAMES, type Condition, type Layer, type Surface } from '@/lib/odontogram'
import type { DocumentKind, PatientSource } from '@/lib/db'
import { sourceLabel } from '@/lib/patients'
import { formatPhone } from '@/lib/phone'
import { shortHash } from '@/lib/signatures'
import { pdfText } from './historyPdf'

// Sin división silábica: no partir versiones de aviso, correos ni nombres.
Font.registerHyphenationCallback((word) => [word])

// Colores del tema claro del sistema "dentro" (el PDF siempre es claro).
const C = { ink: '#1C1726', muted: '#6B6478', violet: '#6A35F0', border: '#E6E2EC', soft: '#F6F4FA' }

const s = StyleSheet.create({
  page: { paddingTop: 40, paddingHorizontal: 40, paddingBottom: 56, fontSize: 10, color: C.ink, fontFamily: 'Helvetica', lineHeight: 1.4 },
  brand: { fontSize: 9, color: C.violet, fontFamily: 'Helvetica-Bold', letterSpacing: 1 },
  title: { fontSize: 18, lineHeight: 1.25, fontFamily: 'Helvetica-Bold', marginTop: 6, marginBottom: 4 },
  muted: { color: C.muted },
  section: { marginTop: 16 },
  h2: { fontSize: 12, fontFamily: 'Helvetica-Bold', marginBottom: 6, paddingBottom: 3, borderBottomWidth: 1, borderBottomColor: C.border },
  row: { flexDirection: 'row', paddingVertical: 2 },
  key: { width: 130, color: C.muted },
  val: { flex: 1 },
  item: { paddingVertical: 4, borderBottomWidth: 1, borderBottomColor: C.soft },
  sign: { flexDirection: 'row', gap: 12, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: C.soft },
  signImage: { width: 140, height: 50, objectFit: 'contain', borderWidth: 1, borderColor: C.border, borderRadius: 4 },
  // Desde arriba: con `bottom` react-pdf lo dibuja fuera de la hoja (carta = 792 pt de alto).
  footer: { position: 'absolute', top: 756, left: 40, right: 40, fontSize: 8, lineHeight: 1, color: C.muted },
})

const STATUS: Record<string, string> = { active: 'vigente', done: 'realizado', voided: 'anulado', reopened: 'reabierto' }
const SIGNER: Record<string, string> = { paciente: 'Paciente', tutor: 'Madre, padre o tutor', odontologo: 'Odontólogo' }

const date = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'long', year: 'numeric' })
const dateTime = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })
const d = (v: string | null) => (v ? date.format(new Date(v.length === 10 ? `${v}T12:00:00` : v)) : '—')
const dt = (v: string) => dateTime.format(new Date(v))

const ACTIONS: Record<string, string> = {
  create: 'Alta',
  view: 'Consulta',
  update: 'Edición',
  archive: 'Archivo',
  unarchive: 'Reactivación',
  note: 'Nota',
  export: 'Exportación',
  upload: 'Subida',
  download: 'Descarga',
  history_view: 'Consulta de la historia clínica',
  history_update: 'Captura de la historia clínica',
  alerts_view: 'Consulta de alertas médicas',
  history_print: 'PDF de la historia clínica',
}

function Field({ k, v }: { k: string; v: string }) {
  return (
    <View style={s.row}>
      <Text style={s.key}>{k}</Text>
      <Text style={s.val}>{v}</Text>
    </View>
  )
}

function ExportDocument({ data }: { data: PatientExport }) {
  const p = data.patient
  return (
    <Document title={`Datos de ${p.full_name}`} author={data.clinic.name} creator="dentro" language="es-MX">
      <Page size="LETTER" style={s.page}>
        <Text style={s.brand}>{data.clinic.name.toUpperCase()}</Text>
        <Text style={s.title}>Datos personales de {p.full_name}</Text>
        <Text style={s.muted}>
          Generado el {dt(data.generated_at)} a solicitud del titular (derecho de acceso). Aviso de privacidad: {data.clinic.notice_version}.
        </Text>

        <View style={s.section}>
          <Text style={s.h2}>Datos de identificación y contacto</Text>
          {p.record_number ? <Field k="Expediente" v={recordLabel(p.record_number)} /> : null}
          <Field k="Nombre" v={p.full_name} />
          <Field k="Fecha de nacimiento" v={d(p.birth_date)} />
          <Field k="Teléfono" v={p.phone_e164 ? formatPhone(p.phone_e164) : '—'} />
          <Field k="Correo" v={p.email ?? '—'} />
          <Field k="Cómo llegó" v={sourceLabel(p.source as PatientSource)} />
          <Field k="Doctor tratante" v={p.primary_doctor || 'Sin asignar'} />
          <Field k="Etiquetas" v={p.tags.length ? p.tags.join(', ') : '—'} />
          {p.sex ? <Field k="Sexo" v={SEX_OPTIONS.find((o) => o.value === p.sex)?.label ?? p.sex} /> : null}
          {p.curp ? <Field k="CURP" v={p.curp} /> : null}
          {p.address ? <Field k="Domicilio" v={p.address} /> : null}
          {p.occupation ? <Field k="Ocupación" v={p.occupation} /> : null}
          {p.marital_status ? <Field k="Estado civil" v={MARITAL_OPTIONS.find((o) => o.value === p.marital_status)?.label ?? p.marital_status} /> : null}
          {p.emergency_name ? <Field k="Contacto de emergencia" v={`${p.emergency_name}${p.emergency_phone ? ` · ${formatPhone(p.emergency_phone)}` : ''}`} /> : null}
          {p.guardian_name ? <Field k="Tutor" v={`${p.guardian_name}${p.guardian_relationship ? ` (${p.guardian_relationship})` : ''}${p.guardian_phone ? ` · ${formatPhone(p.guardian_phone)}` : ''}`} /> : null}
          <Field k="Paciente desde" v={d(p.created_at)} />
          {p.archived_at && <Field k="Archivado" v={d(p.archived_at)} />}
        </View>

        {data.clinical_history && (
          <View style={s.section}>
            <Text style={s.h2}>Historia clínica ({data.clinical_history.length} {data.clinical_history.length === 1 ? 'versión' : 'versiones'})</Text>
            {data.clinical_history.length === 0 && <Text style={s.muted}>Sin antecedentes capturados.</Text>}
            {data.clinical_history.map((h) => (
              <View key={h.version} style={s.item} wrap>
                <Text style={{ fontFamily: 'Helvetica-Bold' }}>
                  Versión {h.version} · {dt(h.created_at)} · capturó {h.captured_by ?? 'el equipo'}
                  {h.validated_at ? ` · validó ${h.validated_by ?? 'un doctor'} el ${d(h.validated_at)}` : ' · sin validar'}
                </Text>
                {h.alerts.length > 0 && <Text>Alertas: {h.alerts.join(' · ')}</Text>}
                {summarizeHistory(h.content as HistoryContent).map((sec) => (
                  <Text key={sec.title}>
                    <Text style={s.muted}>{sec.title}: </Text>
                    {sec.lines.join(' · ')}
                  </Text>
                ))}
              </View>
            ))}
          </View>
        )}

        {data.clinical_exam && (
          <View style={s.section}>
            <Text style={s.h2}>Exploración y diagnóstico ({data.clinical_exam.length} {data.clinical_exam.length === 1 ? 'versión' : 'versiones'})</Text>
            {data.clinical_exam.length === 0 && <Text style={s.muted}>Sin exploración capturada.</Text>}
            {data.clinical_exam.map((e) => (
              <View key={e.version} style={s.item} wrap>
                <Text style={{ fontFamily: 'Helvetica-Bold' }}>
                  Versión {e.version} · {dt(e.created_at)} · capturó {e.captured_by ?? 'el equipo'}
                </Text>
                {summarizeExam(e.content as ExamContent).map((sec) => (
                  <Text key={sec.title}>
                    <Text style={s.muted}>{sec.title}: </Text>
                    {pdfText(sec.lines.join(' · '))}
                  </Text>
                ))}
              </View>
            ))}
          </View>
        )}

        {data.odontogram && (
          <View style={s.section}>
            <Text style={s.h2}>Odontograma ({data.odontogram.length} {data.odontogram.length === 1 ? 'marca' : 'marcas'})</Text>
            {data.odontogram.length === 0 && <Text style={s.muted}>Sin marcas.</Text>}
            {data.odontogram.map((o, i) => (
              <Text key={i} style={s.item}>
                Pieza {o.tooth} · {LAYER_LABEL[o.layer as Layer] ?? o.layer} · {CONDITIONS[o.condition as Condition]?.label ?? o.condition}
                {o.surface ? ` · ${SURFACE_NAMES[o.surface as Surface] ?? o.surface}` : ''} · {STATUS[o.status] ?? o.status} · {dt(o.recorded_at)} · {o.recorded_by ?? 'Equipo'}
                {o.voided_at ? ` · anuló ${o.voided_by ?? 'el equipo'} el ${d(o.voided_at)}: ${o.void_reason ?? ''}` : ''}
                {o.done_at ? ` · realizado el ${d(o.done_at)}${o.done_by ? ` (${o.done_by})` : ''}, en una nota de evolución` : ''}
                {o.reopened_at ? ` · reabrió ${o.reopened_by ?? 'el equipo'} el ${d(o.reopened_at)}: ${o.reopen_reason ?? ''}` : ''}
              </Text>
            ))}
          </View>
        )}

        {data.evolution_notes && (
          <View style={s.section}>
            <Text style={s.h2}>Notas de evolución ({data.evolution_notes.length} {data.evolution_notes.length === 1 ? 'firmada' : 'firmadas'})</Text>
            {data.evolution_notes.length === 0 && <Text style={s.muted}>Sin notas de evolución firmadas.</Text>}
            {data.evolution_notes.map((n) => (
              <View key={n.id} style={s.item}>
                <Text style={{ fontFamily: 'Helvetica-Bold' }}>
                  {dt(n.attended_at)} · {pdfText(n.author ?? n.signer_display ?? n.signer_name)}
                </Text>
                {summarizeNote(n.content, n.treatment_name, n.plan_done, dt).map((sec) => (
                  <Text key={sec.title}>
                    <Text style={s.muted}>{sec.title}: </Text>
                    {pdfText(sec.lines.join('; '))}
                  </Text>
                ))}
                <Text style={s.muted}>
                  Firmada por {pdfText(n.signer_display ?? n.signer_name)}
                  {n.signer_license ? ` · cédula ${n.signer_license}` : ''} el {dt(n.signed_at)} · huella {shortHash(n.content_sha256)}
                </Text>
                {n.addenda.map((a, i) => (
                  <Text key={i}>
                    <Text style={s.muted}>
                      Adenda · {dt(a.created_at)}
                      {a.author ? ` · ${pdfText(a.author)}` : ''}:{' '}
                    </Text>
                    {pdfText(a.body)}
                  </Text>
                ))}
              </View>
            ))}
          </View>
        )}

        {data.perio && (
          <View style={s.section}>
            <Text style={s.h2}>Periodonto ({data.perio.length} {data.perio.length === 1 ? 'captura' : 'capturas'})</Text>
            {data.perio.length === 0 && <Text style={s.muted}>Sin capturas.</Text>}
            {data.perio.map((x, i) => (
              <Text key={i} style={s.item}>
                Pieza {x.tooth} · sondaje máximo {x.probing_max_mm} mm · sangrado {x.bleeding ? 'sí' : 'no'} · movilidad {MOBILITY_LABELS[x.mobility] ?? x.mobility} · {dt(x.recorded_at)} ·{' '}
                {x.recorded_by ?? 'Equipo'}
              </Text>
            ))}
          </View>
        )}

        {data.signatures && (
          <View style={s.section}>
            <Text style={s.h2}>Firmas en pantalla ({data.signatures.length})</Text>
            {data.signatures.length === 0 && <Text style={s.muted}>Sin firmas en pantalla.</Text>}
            {data.signatures.map((g) => {
              const sealed = data.history_signatures?.find((h) => h.patient_signature_id === g.id || h.doctor_signature_id === g.id)
              return (
                <View key={g.id} style={s.sign} wrap={false}>
                  <Image src={`data:image/png;base64,${g.png}`} style={s.signImage} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontFamily: 'Helvetica-Bold' }}>
                      {g.purpose === 'consent' ? 'Consentimiento de datos' : 'Historia clínica'} · {SIGNER[g.signer_kind] ?? g.signer_kind}: {g.signer_name}
                      {g.signer_license ? ` · cédula ${g.signer_license}` : ''}
                    </Text>
                    <Text>{dt(g.signed_at)}</Text>
                    {sealed && (
                      <Text style={s.muted}>
                        Firmó la declaración {sealed.statement_version} sobre los antecedentes versión {sealed.history_version}
                        {sealed.exam_version ? ` y la exploración versión ${sealed.exam_version}` : ''}
                      </Text>
                    )}
                    <Text style={s.muted}>
                      Huella SHA-256 {shortHash(g.sha256)}
                      {g.device ? ` · ${pdfText(g.device)}` : ''}
                      {g.ip ? ` · IP ${g.ip}` : ''}
                    </Text>
                  </View>
                </View>
              )
            })}
          </View>
        )}

        <View style={s.section}>
          <Text style={s.h2}>Consentimientos</Text>
          {data.consents.length === 0 && <Text style={s.muted}>Sin consentimientos registrados.</Text>}
          {data.consents.map((c, i) => (
            <Text key={i} style={s.item}>
              {c.method === 'papel' ? 'Firmado en papel' : c.signature_id ? 'Firmado en pantalla' : 'Aceptado en digital'} el {d(c.recorded_at)} · aviso {c.notice_version}
            </Text>
          ))}
        </View>

        <View style={s.section}>
          <Text style={s.h2}>Notas del expediente ({data.notes.length})</Text>
          {data.notes.length === 0 && <Text style={s.muted}>Sin notas.</Text>}
          {data.notes.map((n, i) => (
            <View key={i} style={s.item} wrap={false}>
              <Text>{n.body}</Text>
              <Text style={s.muted}>
                {n.author || 'Equipo'} · {dt(n.created_at)}
              </Text>
            </View>
          ))}
        </View>

        <View style={s.section}>
          <Text style={s.h2}>Documentos ({data.documents.length})</Text>
          {data.documents.length === 0 && <Text style={s.muted}>Sin documentos.</Text>}
          {data.documents.map((x, i) => (
            <Text key={i} style={s.item}>
              {x.name} · {kindLabel(x.kind as DocumentKind)} · {d(x.created_at)}
              {x.archived_at ? ' · archivado' : ''}
            </Text>
          ))}
          {data.documents.length > 0 && <Text style={s.muted}>Los archivos se entregan por separado.</Text>}
        </View>

        <View style={s.section}>
          <Text style={s.h2}>Solicitudes de derechos ARCO ({data.arco_requests.length})</Text>
          {data.arco_requests.length === 0 && <Text style={s.muted}>Sin solicitudes.</Text>}
          {data.arco_requests.map((r, i) => (
            <View key={i} style={s.item} wrap={false}>
              <Text>
                {rightLabel(r.right)} · {channelLabel(r.channel)} · recibida el {d(r.received_on)} · {ARCO_STATUS[r.status]}
              </Text>
              {r.response && <Text style={s.muted}>Respuesta: {r.response}</Text>}
            </View>
          ))}
        </View>

        <View style={s.section}>
          <Text style={s.h2}>Quién ha consultado sus datos ({data.access_log.length})</Text>
          {data.access_log.map((a, i) => (
            <Text key={i} style={s.item}>
              {dt(a.at)} · {ACTIONS[a.action] ?? a.action} · {a.target === 'ficha' ? 'ficha' : `documento «${a.target}»`} · {a.by || 'Equipo'}
            </Text>
          ))}
        </View>

        <Text style={s.footer} fixed render={({ pageNumber, totalPages }) => `${data.clinic.name} · Documento confidencial con datos de salud · página ${pageNumber} de ${totalPages}`} />
      </Page>
    </Document>
  )
}

export async function renderExportPdf(data: PatientExport): Promise<Blob> {
  return pdf(<ExportDocument data={data} />).toBlob()
}
