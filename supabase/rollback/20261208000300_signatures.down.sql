-- Rollback de 0032 · Firmas en pantalla y cédula profesional (HC-B2a).
-- Restaura create_patient (doctor_schedule), convert_lead (lead_conversion) y update_my_profile (profile_title) y quita las firmas.
-- ⚠️ Borra todas las firmas y las cédulas: solo para pruebas locales o antes de usarlas.

drop function public.signature_image(uuid);
drop function public.clinical_history_signatures(uuid);
drop function public.sign_clinical_history(uuid, text, text, text, integer, text, integer, text);
drop function public.convert_lead(uuid, public.consent_method, date, uuid, uuid, text, text, text);
drop function public.create_patient(uuid, text, public.consent_method, date, text, text, public.patient_source, uuid, text[], text, text, text);

create or replace function public.create_patient(
  p_tenant uuid,
  p_full_name text,
  p_consent_method public.consent_method,
  p_birth_date date default null,
  p_phone_e164 text default null,
  p_email text default null,
  p_source public.patient_source default 'manual',
  p_primary_doctor uuid default null,
  p_tags text[] default '{}'
)
returns public.patients
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me public.memberships;
  v_doctor uuid := p_primary_doctor;
  v_patient public.patients;
begin
  perform private.require_uid();
  if not private.can_write(p_tenant, array['owner', 'admin', 'reception', 'doctor', 'doctor_collab', 'doctor_intern']::public.tenant_role[]) then
    raise exception 'No tienes permiso para registrar pacientes' using errcode = '42501';
  end if;
  if p_consent_method is null then
    raise exception 'Registra el consentimiento del paciente' using errcode = '22023';
  end if;

  v_me := private.my_membership(p_tenant);
  if v_me.role in ('doctor', 'doctor_collab', 'doctor_intern') then
    v_doctor := v_me.id;
  end if;
  if not private.valid_doctor(p_tenant, v_doctor) then
    raise exception 'El doctor tratante no es parte del equipo' using errcode = '22023';
  end if;

  insert into public.patients (tenant_id, full_name, birth_date, phone_e164, email, source, primary_doctor_id, tags, created_by)
  values (
    p_tenant,
    btrim(p_full_name),
    p_birth_date,
    nullif(btrim(coalesce(p_phone_e164, '')), ''),
    nullif(lower(btrim(coalesce(p_email, ''))), ''),
    coalesce(p_source, 'manual'),
    v_doctor,
    private.clean_tags(p_tags),
    (select auth.uid())
  )
  returning * into v_patient;

  insert into public.patient_consents (tenant_id, patient_id, method, notice_version, recorded_by)
  select p_tenant, v_patient.id, p_consent_method, t.patient_notice_version, (select auth.uid())
  from public.tenants t where t.id = p_tenant;

  perform private.log_patient_access(p_tenant, v_patient.id, 'create');
  perform private.write_audit(p_tenant, 'patient.created', 'patient', v_patient.id::text,
    jsonb_build_object('source', v_patient.source));
  return v_patient;
end;
$$;

create or replace function public.convert_lead(
  p_lead uuid,
  p_consent_method public.consent_method default null,
  p_birth_date date default null,
  p_primary_doctor uuid default null,
  p_patient uuid default null
)
returns public.patients
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_l public.leads := private.require_lead_worker(p_lead);
  v_p public.patients;
begin
  if v_l.status = 'convertido' then
    raise exception 'Este lead ya es paciente' using errcode = '22023';
  end if;

  if p_patient is not null then
    select * into v_p from public.patients where id = p_patient and tenant_id = v_l.tenant_id;
    if v_p.id is null or not private.can_see_patient(v_p.tenant_id, v_p.primary_doctor_id) then
      raise exception 'Paciente no encontrado' using errcode = 'P0002';
    end if;
  else
    v_p := public.create_patient(v_l.tenant_id, v_l.full_name, p_consent_method, p_birth_date,
      v_l.phone_e164, v_l.email, v_l.source, p_primary_doctor);
  end if;

  -- Sus citas pasan a la ficha del paciente.
  update public.appointments set patient_id = v_p.id, lead_id = null
  where tenant_id = v_l.tenant_id and lead_id = v_l.id;

  update public.leads set status = 'convertido', converted_patient_id = v_p.id, lost_reason = null,
    status_changed_at = now(), first_response_at = coalesce(first_response_at, now())
  where id = v_l.id;
  perform private.log_lead(v_l.tenant_id, v_l.id, 'converted', v_l.status, 'convertido');
  perform private.write_audit(v_l.tenant_id, 'lead.converted', 'lead', v_l.id::text,
    jsonb_build_object('linked_existing', p_patient is not null));
  return v_p;
end;
$$;

revoke all on function public.create_patient(uuid, text, public.consent_method, date, text, text, public.patient_source, uuid, text[]) from public, anon;
grant execute on function public.create_patient(uuid, text, public.consent_method, date, text, text, public.patient_source, uuid, text[]) to authenticated;
revoke all on function public.convert_lead(uuid, public.consent_method, date, uuid, uuid) from public, anon;
grant execute on function public.convert_lead(uuid, public.consent_method, date, uuid, uuid) to authenticated;

drop function public.update_my_profile(text, text, text, text);
drop function if exists public.update_my_profile(text, text);
create function public.update_my_profile(
  p_full_name text default null,
  p_phone_e164 text default null,
  p_title text default null
)
returns public.profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_uid();
  v_profile public.profiles;
begin
  if p_title is not null and btrim(p_title) not in ('', 'Dr.', 'Dra.') then
    raise exception 'Título inválido' using errcode = '22023';
  end if;

  update public.profiles set
    full_name = coalesce(left(btrim(p_full_name), 120), full_name),
    phone_e164 = case when p_phone_e164 is null then phone_e164
                      else nullif(btrim(p_phone_e164), '') end,
    title = coalesce(btrim(p_title), title)
  where id = v_uid
  returning * into v_profile;

  if v_profile.id is null then
    raise exception 'Perfil no encontrado' using errcode = 'P0002';
  end if;
  return v_profile;
end;
$$;

revoke all on function public.update_my_profile(text, text, text) from public, anon;
grant execute on function public.update_my_profile(text, text, text) to authenticated;

drop table public.clinical_history_signatures;
alter table public.patient_consents drop column signature_id;
drop table public.signatures;
drop function private.signature_is_immutable();
drop function private.history_statement();
drop function private.request_meta();
drop function private.new_signature(uuid, uuid, text, text, text, uuid, text, text);
drop function private.decode_signature(text);
drop function private.patient_signer(date, text, text, text);
drop function private.chart_mark(uuid, uuid);
drop function private.signer_label(uuid, uuid);
alter table public.profiles drop column professional_license;
