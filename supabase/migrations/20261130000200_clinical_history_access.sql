-- =============================================================================
-- 0027 · Historia clínica: alertas en la agenda, versiones anteriores y ARCO (E3 · M7-B · HC-A2)
--
-- Reglas (aprobadas por Diego el 2026-11-30):
--   * Agenda: aviso corto «Alertas médicas» en la tarjeta de la cita, sin detalle y sin
--     registro (appointment_alert_flags: solo pacientes que quien consulta puede ver,
--     hasta 300 por consulta, 22023 si son más). El detalle se ve al abrir la cita.
--   * Bitácora: cada vez que se ven las alertas con detalle (patient_alerts, en la ficha o
--     en la cita) y hay alertas, queda «alerts_view» en la bitácora del paciente.
--   * Versiones anteriores: las ve quien ve la historia. clinical_history agrega la lista
--     (fecha, quién capturó y quién validó; hasta 200, sin contenido) y
--     clinical_history_version abre una en solo lectura (queda como history_view; P0002 si
--     no existe).
--   * ARCO: export_patient_data agrega la identificación completa y el n.º de expediente
--     y todas las versiones de los antecedentes con fecha, quién capturó, quién validó y sus
--     alertas. Sigue siendo solo para la dueña o la administración. Formato v1 (solo se
--     agregan campos).
--   * El superadmin no ve datos clínicos. Solo lectura: no cambia tablas ni permisos de tablas.
-- Rollback: supabase/rollback/20261130000200_clinical_history_access.down.sql
-- =============================================================================

alter table public.patient_access_log drop constraint patient_access_log_action_check;
alter table public.patient_access_log add constraint patient_access_log_action_check
  check (action in ('create', 'view', 'update', 'archive', 'unarchive', 'note', 'export', 'history_view', 'history_update', 'alerts_view'));

-- Alertas con detalle (ficha y cita): quedan en la bitácora si hay alguna.
create or replace function public.patient_alerts(p_patient uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_p public.patients;
  v_cur public.clinical_history_versions;
  v_alerts jsonb;
begin
  perform private.require_uid();
  select * into v_p from public.patients where id = p_patient;
  if v_p.id is null or not private.can_see_patient(v_p.tenant_id, v_p.primary_doctor_id) then
    raise exception 'Paciente no encontrado' using errcode = 'P0002';
  end if;
  select * into v_cur from public.clinical_history_versions where patient_id = v_p.id order by version desc limit 1;
  v_alerts := coalesce((select jsonb_agg(jsonb_build_object('kind', a.kind, 'label', a.label)) from private.history_alerts(v_cur.content) a), '[]'::jsonb);
  if jsonb_array_length(v_alerts) > 0 then
    perform private.log_patient_access(v_p.tenant_id, v_p.id, 'alerts_view');
  end if;
  return jsonb_build_object('recorded_at', v_cur.created_at, 'validated', v_cur.validated_at is not null, 'alerts', v_alerts);
end;
$$;

-- Aviso corto de la agenda: ¿tiene alertas? (sin detalle, sin registro).
create or replace function public.appointment_alert_flags(p_patients uuid[])
returns table (patient_id uuid, validated boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_uid();
  if coalesce(cardinality(p_patients), 0) > 300 then
    raise exception 'Demasiados pacientes' using errcode = '22023';
  end if;
  return query
    select p.id, cur.validated_at is not null
    from public.patients p
    cross join lateral (
      select h.content, h.validated_at from public.clinical_history_versions h
      where h.patient_id = p.id order by h.version desc limit 1) cur
    where p.id = any(coalesce(p_patients, '{}'::uuid[]))
      and private.can_see_patient(p.tenant_id, p.primary_doctor_id)
      and exists (select 1 from private.history_alerts(cur.content));
end;
$$;

-- Historia vigente + lista de versiones.
create or replace function public.clinical_history(p_patient uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_p public.patients;
  v_cur public.clinical_history_versions;
  v_count integer;
begin
  perform private.require_uid();
  select * into v_p from public.patients where id = p_patient;
  if v_p.id is null or not private.can_see_patient(v_p.tenant_id, v_p.primary_doctor_id) then
    raise exception 'Paciente no encontrado' using errcode = 'P0002';
  end if;
  select * into v_cur from public.clinical_history_versions where patient_id = v_p.id order by version desc limit 1;
  select count(*) into v_count from public.clinical_history_versions where patient_id = v_p.id;
  perform private.log_patient_access(v_p.tenant_id, v_p.id, 'history_view');
  return jsonb_build_object(
    'version', v_cur.version,
    'versions', v_count,
    'content', coalesce(v_cur.content, '{}'::jsonb),
    'captured_at', v_cur.created_at,
    'captured_by', (select private.member_label(v_cur.captured_member)),
    'validated_at', v_cur.validated_at,
    'validated_by', (select private.member_label(v_cur.validated_member)),
    'can_validate', private.can_validate_history(v_p.tenant_id),
    'alerts', coalesce((select jsonb_agg(jsonb_build_object('kind', a.kind, 'label', a.label)) from private.history_alerts(v_cur.content) a), '[]'::jsonb),
    -- HC-A2: lista de versiones (sin contenido), de la más nueva a la más vieja.
    'history', coalesce((
      select jsonb_agg(jsonb_build_object('version', h.version, 'created_at', h.created_at,
          'captured_by', private.member_label(h.captured_member),
          'validated_by', private.member_label(h.validated_member), 'validated_at', h.validated_at) order by h.version desc)
      from (select * from public.clinical_history_versions where patient_id = v_p.id order by version desc limit 200) h), '[]'::jsonb)
  );
end;
$$;

-- Una versión anterior, en solo lectura. Queda en la bitácora.
create or replace function public.clinical_history_version(p_patient uuid, p_version integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_p public.patients;
  v_h public.clinical_history_versions;
begin
  perform private.require_uid();
  select * into v_p from public.patients where id = p_patient;
  if v_p.id is null or not private.can_see_patient(v_p.tenant_id, v_p.primary_doctor_id) then
    raise exception 'Paciente no encontrado' using errcode = 'P0002';
  end if;
  select * into v_h from public.clinical_history_versions where patient_id = v_p.id and version = p_version;
  if v_h.id is null then
    raise exception 'Versión no encontrada' using errcode = 'P0002';
  end if;
  perform private.log_patient_access(v_p.tenant_id, v_p.id, 'history_view');
  return jsonb_build_object(
    'version', v_h.version, 'content', v_h.content, 'captured_at', v_h.created_at,
    'captured_by', private.member_label(v_h.captured_member),
    'validated_at', v_h.validated_at, 'validated_by', private.member_label(v_h.validated_member),
    'alerts', coalesce((select jsonb_agg(jsonb_build_object('kind', a.kind, 'label', a.label)) from private.history_alerts(v_h.content) a), '[]'::jsonb));
end;
$$;

-- Exportación ARCO con identificación e historia.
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
    'consents', coalesce((
      select jsonb_agg(jsonb_build_object('method', c.method, 'notice_version', c.notice_version, 'recorded_at', c.recorded_at)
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

revoke all on function public.appointment_alert_flags(uuid[]) from public, anon;
grant execute on function public.appointment_alert_flags(uuid[]) to authenticated;
revoke all on function public.clinical_history_version(uuid, integer) from public, anon;
grant execute on function public.clinical_history_version(uuid, integer) to authenticated;
