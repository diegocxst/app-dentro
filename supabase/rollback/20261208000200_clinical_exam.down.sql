-- Rollback de 0031 · Exploración y diagnóstico (HC-B1).
-- Restaura export_patient_data de la 0027 y quita la exploración.
-- ⚠️ Borra todas las versiones de la exploración: solo para pruebas locales o antes de usarla.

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
revoke all on function public.export_patient_data(uuid) from public, anon;
grant execute on function public.export_patient_data(uuid) to authenticated;

drop function if exists public.clinical_exam_version(uuid, integer);
drop function if exists public.clinical_exam(uuid);
drop function if exists public.save_clinical_exam(uuid, jsonb);
drop function if exists private.exam_documents(uuid, uuid, jsonb);
drop function if exists private.require_exam_reader(uuid);
drop function if exists private.can_see_exam(uuid);
drop function if exists private.valid_exam_content(jsonb);
drop function if exists private.exam_finding(jsonb);
drop function if exists private.exam_keys(jsonb, text[]);
drop function if exists private.exam_enum(jsonb, text[]);
drop function if exists private.exam_text(jsonb, integer);
drop function if exists private.exam_num(jsonb, numeric, numeric);
drop table if exists public.clinical_exam_versions;
drop function if exists private.exam_is_immutable();
