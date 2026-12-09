-- =============================================================================
-- 0033 · PDF de la historia clínica y exportación ARCO completa (E3 · M7-B · HC-B2b) — DATOS DE SALUD
--
-- Reglas (aprobadas por Diego el 2026-12-08; ver docs/decisiones.md):
--   * clinical_history_print(p_patient): todo lo que lleva el PDF en una sola lectura
--     (identificación, antecedentes vigentes con alertas, exploración y diagnóstico vigentes con
--     sus estudios, odontograma vigente —hallazgos y plan, sin «sano»— y periodonto vigente por
--     pieza, declaración y firmas).
--   * Se imprime LO VIGENTE. Si no hubo cambios desde la última firma, van las firmas de esa vez
--     (imagen, nombre, cédula si hay, huella, fecha y la declaración que se firmó). Si hubo
--     cambios, NO van las imágenes: el PDF avisa «Hay cambios desde la firma del …» y deja los
--     espacios en blanco para firmar a mano.
--   * Lo sacan los mismos que ven la exploración (no recepción, 42501); de sus pacientes (doctor);
--     el superadmin no (P0002). Solo se descarga (no se guarda copia): queda en la bitácora del
--     paciente como «history_print» y en la auditoría sin datos del paciente.
--   * export_patient_data (ARCO, solo la dueña o el dueño y la administración) agrega el
--     odontograma completo (con lo anulado y su motivo), todas las capturas del periodonto, las
--     firmas (quién, cuándo, dispositivo, IP, huella e imagen) y qué selló cada firma de la
--     historia; el consentimiento dice qué firma lleva.
-- Rollback: supabase/rollback/20261208000400_history_print.down.sql
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Bitácora: «history_print»
-- -----------------------------------------------------------------------------
alter table public.patient_access_log drop constraint patient_access_log_action_check;
alter table public.patient_access_log add constraint patient_access_log_action_check
  check (action in ('create', 'view', 'update', 'archive', 'unarchive', 'note', 'export', 'history_view', 'history_update', 'alerts_view', 'history_print'));

-- -----------------------------------------------------------------------------
-- Una firma para el PDF (sin la IP).
-- -----------------------------------------------------------------------------
create or replace function private.print_signature(p_tenant uuid, p_signature uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('signer_kind', s.signer_kind, 'signer_name', s.signer_name, 'signer_license', s.signer_license,
    'signed_at', s.signed_at, 'sha256', s.sha256, 'png', translate(encode(s.image, 'base64'), E'\n', ''))
  from public.signatures s where s.tenant_id = p_tenant and s.id = p_signature;
$$;

-- -----------------------------------------------------------------------------
-- RPC
-- -----------------------------------------------------------------------------
create or replace function public.clinical_history_print(p_patient uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_p public.patients := private.require_exam_reader(p_patient);
  v_h public.clinical_history_versions;
  v_e public.clinical_exam_versions;
  v_mark text := private.chart_mark(v_p.tenant_id, v_p.id);
  v_last public.clinical_history_signatures;
  v_changes boolean;
begin
  select * into v_h from public.clinical_history_versions where tenant_id = v_p.tenant_id and patient_id = v_p.id order by version desc limit 1;
  select * into v_e from public.clinical_exam_versions where tenant_id = v_p.tenant_id and patient_id = v_p.id order by version desc limit 1;
  select * into v_last from public.clinical_history_signatures where tenant_id = v_p.tenant_id and patient_id = v_p.id order by signed_at desc limit 1;
  v_changes := v_last.id is not null and (v_last.history_version is distinct from v_h.version
    or v_last.exam_version is distinct from v_e.version or v_last.chart_mark is distinct from v_mark);

  perform private.log_patient_access(v_p.tenant_id, v_p.id, 'history_print');
  perform private.write_audit(v_p.tenant_id, 'clinical_history.printed', 'patient', v_p.id::text,
    jsonb_build_object('history_version', v_h.version, 'exam_version', v_e.version, 'signed', v_last.id is not null and not v_changes));

  return (
    with active as (
      select o.* from public.odontogram_entries o
      where o.tenant_id = v_p.tenant_id and o.patient_id = v_p.id and o.status = 'active'
    ),
    -- «Sano» deja atrás los hallazgos anteriores de la pieza (como en odontogram()).
    healthy as (
      select tooth, max(seq) as seq from active where condition = 'sano' group by tooth
    ),
    live as (
      select a.* from active a left join healthy h on h.tooth = a.tooth
      where a.layer = 'plan' or h.seq is null or a.seq >= h.seq
    ),
    cur as (
      select distinct on (tooth, layer, coalesce(surface, '-')) *
      from live order by tooth, layer, coalesce(surface, '-'), seq desc
    ),
    perio as (
      select distinct on (tooth) * from public.perio_entries
      where tenant_id = v_p.tenant_id and patient_id = v_p.id
      order by tooth, seq desc
    )
    select jsonb_build_object(
      'generated_at', now(),
      'patient', jsonb_build_object(
        'full_name', v_p.full_name, 'record_number', v_p.record_number, 'birth_date', v_p.birth_date, 'sex', v_p.sex,
        'curp', v_p.curp, 'phone_e164', v_p.phone_e164, 'email', v_p.email, 'address', v_p.address,
        'occupation', v_p.occupation, 'marital_status', v_p.marital_status,
        'emergency_name', v_p.emergency_name, 'emergency_phone', v_p.emergency_phone,
        'guardian_name', v_p.guardian_name, 'guardian_relationship', v_p.guardian_relationship, 'guardian_phone', v_p.guardian_phone,
        'primary_doctor', case when v_p.primary_doctor_id is not null then private.signer_label(v_p.tenant_id, v_p.primary_doctor_id) end),
      'is_minor', v_p.birth_date is not null and age(current_date, v_p.birth_date) < interval '18 years',
      'history', case when v_h.id is not null then jsonb_build_object(
        'version', v_h.version, 'created_at', v_h.created_at, 'captured_by', private.member_label(v_h.captured_member),
        'validated_by', private.member_label(v_h.validated_member), 'validated_at', v_h.validated_at,
        'content', v_h.content,
        'alerts', coalesce((select jsonb_agg(a.label) from private.history_alerts(v_h.content) a), '[]'::jsonb)) end,
      'exam', case when v_e.id is not null then jsonb_build_object(
        'version', v_e.version, 'created_at', v_e.created_at, 'captured_by', private.member_label(v_e.captured_member),
        'content', v_e.content, 'documents', private.exam_documents(v_p.tenant_id, v_p.id, v_e.content)) end,
      'chart', coalesce((select jsonb_agg(jsonb_build_object(
          'tooth', c.tooth, 'surface', c.surface, 'condition', c.condition, 'layer', c.layer,
          'treatment', (select t.name from public.treatments t where t.tenant_id = c.tenant_id and t.id = c.treatment_id),
          'recorded_at', c.recorded_at)
          order by c.tooth, c.layer, c.surface) from cur c where c.condition <> 'sano'), '[]'::jsonb),
      'perio', coalesce((select jsonb_agg(jsonb_build_object(
          'tooth', x.tooth, 'probing_max_mm', x.probing_max_mm, 'bleeding', x.bleeding, 'mobility', x.mobility, 'recorded_at', x.recorded_at)
          order by x.tooth) from perio x), '[]'::jsonb),
      'statement', case when v_last.id is not null and not v_changes
        then jsonb_build_object('version', v_last.statement_version, 'text', v_last.statement)
        else private.history_statement() end,
      'signature', case when v_last.id is not null then jsonb_build_object(
        'signed_at', v_last.signed_at, 'has_changes', v_changes,
        'history_version', v_last.history_version, 'exam_version', v_last.exam_version,
        'patient', case when not v_changes then private.print_signature(v_p.tenant_id, v_last.patient_signature_id) end,
        'doctor', case when not v_changes then private.print_signature(v_p.tenant_id, v_last.doctor_signature_id) end) end
    )
  );
end;
$$;

-- Exportación ARCO: como en 0031 más el odontograma, el periodonto y las firmas.
create or replace function public.export_patient_data(p_patient uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_p public.patients;
  v_t public.tenants;
begin
  perform private.require_uid();
  select * into v_p from public.patients where id = p_patient;
  if v_p.id is null or not private.has_role(v_p.tenant_id, array['owner', 'admin']::public.tenant_role[]) then
    raise exception 'Paciente no encontrado' using errcode = 'P0002';
  end if;
  select * into v_t from public.tenants where id = v_p.tenant_id;

  perform private.log_patient_access(v_p.tenant_id, v_p.id, 'export');
  perform private.write_audit(v_p.tenant_id, 'patient.exported', 'patient', v_p.id::text);

  return jsonb_build_object(
    'format', 'dentro.patient-export.v1',
    'generated_at', now(),
    'clinic', jsonb_build_object('name', v_t.display_name, 'city', v_t.city, 'notice_version', v_t.patient_notice_version),
    'patient', jsonb_build_object(
      'id', v_p.id,
      'full_name', v_p.full_name,
      'birth_date', v_p.birth_date,
      'phone_e164', v_p.phone_e164,
      'email', v_p.email,
      'source', v_p.source,
      'tags', to_jsonb(v_p.tags),
      'primary_doctor', (
        select coalesce(nullif(btrim(m.display_name), ''), pr.full_name) from public.memberships m
        left join public.profiles pr on pr.id = m.user_id
        where m.id = v_p.primary_doctor_id
      ),
      'archived_at', v_p.archived_at,
      'created_at', v_p.created_at,
      'updated_at', v_p.updated_at,
      -- HC-A1/A2: identificación y expediente.
      'record_number', v_p.record_number,
      'sex', v_p.sex,
      'curp', v_p.curp,
      'address', v_p.address,
      'occupation', v_p.occupation,
      'marital_status', v_p.marital_status,
      'emergency_name', v_p.emergency_name,
      'emergency_phone', v_p.emergency_phone,
      'guardian_name', v_p.guardian_name,
      'guardian_relationship', v_p.guardian_relationship,
      'guardian_phone', v_p.guardian_phone
    ),
    -- HC-A2: todas las versiones de los antecedentes (derecho de acceso).
    'clinical_history', coalesce((
      select jsonb_agg(jsonb_build_object(
          'version', h.version, 'created_at', h.created_at,
          'captured_by', private.member_label(h.captured_member),
          'validated_by', private.member_label(h.validated_member), 'validated_at', h.validated_at,
          'content', h.content,
          'alerts', coalesce((select jsonb_agg(a.label) from private.history_alerts(h.content) a), '[]'::jsonb))
        order by h.version)
      from public.clinical_history_versions h where h.tenant_id = v_p.tenant_id and h.patient_id = v_p.id
    ), '[]'::jsonb),
    -- HC-B1: todas las versiones de la exploración y el diagnóstico.
    'clinical_exam', coalesce((
      select jsonb_agg(jsonb_build_object(
          'version', e.version, 'created_at', e.created_at,
          'captured_by', private.member_label(e.captured_member),
          'content', e.content)
        order by e.version)
      from public.clinical_exam_versions e where e.tenant_id = v_p.tenant_id and e.patient_id = v_p.id
    ), '[]'::jsonb),
    -- HC-B2b: el odontograma completo (hallazgos y plan, también lo anulado y por qué).
    'odontogram', coalesce((
      select jsonb_agg(jsonb_build_object(
          'tooth', o.tooth, 'surface', o.surface, 'condition', o.condition, 'layer', o.layer, 'status', o.status,
          'recorded_at', o.recorded_at, 'recorded_by', private.member_label(o.recorded_member),
          'voided_at', o.voided_at, 'voided_by', private.member_label(o.voided_member), 'void_reason', o.void_reason)
        order by o.seq)
      from public.odontogram_entries o where o.tenant_id = v_p.tenant_id and o.patient_id = v_p.id
    ), '[]'::jsonb),
    -- HC-B2b: todas las capturas del periodonto.
    'perio', coalesce((
      select jsonb_agg(jsonb_build_object(
          'tooth', x.tooth, 'probing_max_mm', x.probing_max_mm, 'bleeding', x.bleeding, 'mobility', x.mobility,
          'recorded_at', x.recorded_at, 'recorded_by', private.member_label(x.recorded_member))
        order by x.seq)
      from public.perio_entries x where x.tenant_id = v_p.tenant_id and x.patient_id = v_p.id
    ), '[]'::jsonb),
    -- HC-B2b: las firmas con quién firmó, cuándo, dispositivo, huella e imagen del trazo.
    'signatures', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', s.id, 'purpose', s.purpose, 'signer_kind', s.signer_kind, 'signer_name', s.signer_name,
          'signer_license', s.signer_license, 'signed_at', s.signed_at, 'device', s.device, 'ip', s.ip,
          'sha256', s.sha256, 'png', translate(encode(s.image, 'base64'), E'\n', ''))
        order by s.signed_at)
      from public.signatures s where s.tenant_id = v_p.tenant_id and s.patient_id = v_p.id
    ), '[]'::jsonb),
    -- HC-B2b: qué selló cada firma de la historia (declaración y versiones).
    'history_signatures', coalesce((
      select jsonb_agg(jsonb_build_object(
          'signed_at', h.signed_at, 'statement_version', h.statement_version, 'statement', h.statement,
          'history_version', h.history_version, 'exam_version', h.exam_version,
          'patient_signature_id', h.patient_signature_id, 'doctor_signature_id', h.doctor_signature_id)
        order by h.signed_at)
      from public.clinical_history_signatures h where h.tenant_id = v_p.tenant_id and h.patient_id = v_p.id
    ), '[]'::jsonb),
    'consents', coalesce((
      select jsonb_agg(jsonb_build_object('method', c.method, 'notice_version', c.notice_version, 'recorded_at', c.recorded_at,
          'signature_id', c.signature_id)
        order by c.recorded_at)
      from public.patient_consents c where c.tenant_id = v_p.tenant_id and c.patient_id = v_p.id
    ), '[]'::jsonb),
    'notes', coalesce((
      select jsonb_agg(jsonb_build_object('body', n.body, 'created_at', n.created_at, 'author', coalesce(pr.full_name, ''))
        order by n.created_at)
      from public.patient_notes n
      left join public.profiles pr on pr.id = n.author_id
      where n.tenant_id = v_p.tenant_id and n.patient_id = v_p.id
    ), '[]'::jsonb),
    'documents', coalesce((
      select jsonb_agg(jsonb_build_object(
          'name', d.name, 'kind', d.kind, 'mime', d.mime, 'size_bytes', d.size_bytes,
          'created_at', d.created_at, 'archived_at', d.archived_at)
        order by d.created_at)
      from public.patient_documents d where d.tenant_id = v_p.tenant_id and d.patient_id = v_p.id
    ), '[]'::jsonb),
    'access_log', coalesce((
      select jsonb_agg(x.e order by x.at)
      from (
        select l.created_at as at, jsonb_build_object('at', l.created_at, 'action', l.action, 'target', 'ficha', 'by', coalesce(pr.full_name, '')) as e
        from public.patient_access_log l
        left join public.profiles pr on pr.id = l.actor_id
        where l.tenant_id = v_p.tenant_id and l.patient_id = v_p.id
        union all
        select dl.created_at, jsonb_build_object('at', dl.created_at, 'action', dl.action, 'target', d.name, 'by', coalesce(pr.full_name, ''))
        from public.document_access_log dl
        join public.patient_documents d on d.tenant_id = dl.tenant_id and d.id = dl.document_id
        left join public.profiles pr on pr.id = dl.actor_id
        where d.tenant_id = v_p.tenant_id and d.patient_id = v_p.id
      ) x
    ), '[]'::jsonb),
    'arco_requests', coalesce((
      select jsonb_agg(jsonb_build_object(
          'right', r."right", 'channel', r.channel, 'received_on', r.received_on, 'due_on', r.due_on,
          'status', r.status, 'response', r.response, 'resolved_at', r.resolved_at)
        order by r.received_on)
      from public.arco_requests r where r.tenant_id = v_p.tenant_id and r.patient_id = v_p.id
    ), '[]'::jsonb)
  );
end;
$$;

-- -----------------------------------------------------------------------------
-- Permisos de funciones
-- -----------------------------------------------------------------------------
revoke all on function private.print_signature(uuid, uuid) from public, anon, authenticated;
revoke all on function public.clinical_history_print(uuid) from public, anon;
grant execute on function public.clinical_history_print(uuid) to authenticated;
revoke all on function public.export_patient_data(uuid) from public, anon;
grant execute on function public.export_patient_data(uuid) to authenticated;
