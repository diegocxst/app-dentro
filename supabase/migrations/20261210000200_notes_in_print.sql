-- =============================================================================
-- 0037 · Notas de evolución en el PDF de la historia y en ARCO (E3 · M7-B · HC-D2b) — DATOS DE SALUD
--
-- Reglas (aprobadas por Diego el 2026-12-10; ver docs/decisiones.md):
--   * clinical_history_print agrega las NOTAS FIRMADAS con sus adendas y lo que cada una marcó
--     como realizado, de la más antigua a la más reciente. Solo si quien saca el PDF PUEDE VER
--     LAS NOTAS (private.can_see_notes: doctores, dueña, pasante, o administración con el
--     permiso); si no, 'notes' va vacío y 'notes_included' = false (el PDF lo avisa).
--   * El odontograma del PDF es el actual con lo realizado (0036): lo realizado cuenta como
--     trabajo existente desde su fecha, con el doctor de la nota; lo reabierto y lo anulado no van.
--   * export_patient_data (ARCO) agrega SIEMPRE las notas firmadas con adendas (derecho de
--     acceso del paciente) y, en cada marca del odontograma, su realizado y su reapertura.
--   * Los borradores (vigentes o descartados) no forman parte del expediente: no van.
--   * Sin cambios de permisos: el PDF lo sacan los mismos (no recepción, 42501; superadmin
--     P0002) y ARCO solo la dueña o el dueño y la administración. Auditoría sin datos clínicos.
-- Rollback: supabase/rollback/20261210000200_notes_in_print.down.sql
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Notas firmadas de un paciente (PDF y ARCO), de la más antigua a la más reciente.
-- -----------------------------------------------------------------------------
create or replace function private.signed_notes(p_tenant uuid, p_patient uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', n.id, 'attended_at', n.attended_at, 'content', n.content,
      'treatment_name', (select t.name from public.treatments t where t.tenant_id = n.tenant_id and t.id = n.treatment_id),
      'appointment_starts_at', (select a.starts_at from public.appointments a where a.tenant_id = n.tenant_id and a.id = n.appointment_id),
      'author', private.member_label(n.author_member),
      'signed_at', n.signed_at, 'signer_name', n.signer_name, 'signer_license', n.signer_license,
      'content_sha256', n.content_sha256,
      'plan_done', coalesce((select jsonb_agg(jsonb_build_object(
          'tooth', o.tooth, 'surface', o.surface, 'condition', o.condition,
          'treatment_name', (select t.name from public.treatments t where t.tenant_id = o.tenant_id and t.id = o.treatment_id),
          'status', o.status, 'reopened_at', o.reopened_at, 'reopened_by', private.member_label(o.reopened_member),
          'reopen_reason', o.reopen_reason)
          order by o.tooth, o.surface nulls first)
        from public.odontogram_entries o where o.tenant_id = n.tenant_id and o.evolution_note_id = n.id), '[]'::jsonb),
      'addenda', coalesce((select jsonb_agg(jsonb_build_object(
          'body', d.body, 'author', private.member_label(d.author_member), 'created_at', d.created_at)
          order by d.created_at, d.id)
        from public.evolution_note_addenda d where d.tenant_id = n.tenant_id and d.note_id = n.id), '[]'::jsonb))
      order by n.attended_at, n.seq), '[]'::jsonb)
  from public.evolution_notes n
  where n.tenant_id = p_tenant and n.patient_id = p_patient and n.status = 'signed';
$$;

-- -----------------------------------------------------------------------------
-- PDF de la historia (como en 0033, con lo realizado y las notas)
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
  -- 0037: las notas van solo si quien saca el PDF puede verlas.
  v_notes boolean := private.can_see_notes(v_p.tenant_id);
begin
  select * into v_h from public.clinical_history_versions where tenant_id = v_p.tenant_id and patient_id = v_p.id order by version desc limit 1;
  select * into v_e from public.clinical_exam_versions where tenant_id = v_p.tenant_id and patient_id = v_p.id order by version desc limit 1;
  select * into v_last from public.clinical_history_signatures where tenant_id = v_p.tenant_id and patient_id = v_p.id order by signed_at desc limit 1;
  v_changes := v_last.id is not null and (v_last.history_version is distinct from v_h.version
    or v_last.exam_version is distinct from v_e.version or v_last.chart_mark is distinct from v_mark);

  perform private.log_patient_access(v_p.tenant_id, v_p.id, 'history_print');
  perform private.write_audit(v_p.tenant_id, 'clinical_history.printed', 'patient', v_p.id::text,
    jsonb_build_object('history_version', v_h.version, 'exam_version', v_e.version, 'signed', v_last.id is not null and not v_changes, 'notes', v_notes));

  return (
    with active as (
      -- 0037: como en odontogram() (0036): lo realizado cuenta como trabajo existente
      -- (capa de hallazgos) desde su fecha; lo anulado y lo reabierto no van.
      select o.*, case when o.status = 'done' then 'finding' else o.layer end as slot,
             case when o.status = 'done' then o.done_at else o.recorded_at end as eff
      from public.odontogram_entries o
      where o.tenant_id = v_p.tenant_id and o.patient_id = v_p.id and o.status in ('active', 'done')
    ),
    -- «Sano» deja atrás los hallazgos anteriores de la pieza (como en odontogram()).
    healthy as (
      select tooth, max(eff) as eff from active where condition = 'sano' group by tooth
    ),
    live as (
      select a.* from active a left join healthy h on h.tooth = a.tooth
      where a.slot = 'plan' or h.eff is null or a.eff >= h.eff
    ),
    cur as (
      select distinct on (tooth, slot, coalesce(surface, '-')) *
      from live order by tooth, slot, coalesce(surface, '-'), eff desc, seq desc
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
          'recorded_at', c.recorded_at,
          -- 0037: lo realizado, con la fecha y el doctor de la nota que lo marcó.
          'status', c.status, 'done_at', c.done_at, 'done_by', private.member_label(c.done_member))
          order by c.tooth, c.slot, c.surface) from cur c where c.condition <> 'sano'), '[]'::jsonb),
      'perio', coalesce((select jsonb_agg(jsonb_build_object(
          'tooth', x.tooth, 'probing_max_mm', x.probing_max_mm, 'bleeding', x.bleeding, 'mobility', x.mobility, 'recorded_at', x.recorded_at)
          order by x.tooth) from perio x), '[]'::jsonb),
      -- 0037: notas firmadas con sus adendas, de la más antigua a la más reciente.
      'notes_included', v_notes,
      'notes', case when v_notes then private.signed_notes(v_p.tenant_id, v_p.id) end,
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

-- -----------------------------------------------------------------------------
-- Exportación ARCO (como en 0033, con las notas y lo realizado)
-- -----------------------------------------------------------------------------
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
          'voided_at', o.voided_at, 'voided_by', private.member_label(o.voided_member), 'void_reason', o.void_reason,
          -- 0037: realizado desde una nota (y si se reabrió, quién, cuándo y por qué).
          'done_at', o.done_at, 'done_by', private.member_label(o.done_member), 'evolution_note_id', o.evolution_note_id,
          'reopened_at', o.reopened_at, 'reopened_by', private.member_label(o.reopened_member), 'reopen_reason', o.reopen_reason)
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
    -- HC-D2b (0037): las notas de evolución firmadas con sus adendas (siempre: derecho de acceso).
    'evolution_notes', private.signed_notes(v_p.tenant_id, v_p.id),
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
revoke all on function private.signed_notes(uuid, uuid) from public, anon, authenticated;
revoke all on function public.clinical_history_print(uuid) from public, anon;
grant execute on function public.clinical_history_print(uuid) to authenticated;
revoke all on function public.export_patient_data(uuid) from public, anon;
grant execute on function public.export_patient_data(uuid) to authenticated;
