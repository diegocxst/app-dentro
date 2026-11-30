-- =============================================================================
-- 0026 · Historia clínica: identificación y antecedentes (E3 · M7-B · HC-A1)
--
-- Reglas (aprobadas por Diego el 2026-11-26 y el 2026-11-30; ver docs/historia-clinica.md):
--   * Identificación en la ficha (patients): sexo (femenino, masculino, intersexual), CURP,
--     domicilio, ocupación, estado civil, contacto de emergencia y tutor. Si el paciente es
--     menor de edad, el tutor (nombre, parentesco y teléfono) es obligatorio (22023).
--     Edita quien edita al paciente (set_patient_identity).
--   * N.º de expediente automático por clínica (tenants.record_seq → EXP-0001), también para
--     los pacientes que ya existen (por orden de alta). No se edita.
--   * Antecedentes (§3.2–3.9) en VERSIONES que no se modifican ni se borran
--     (clinical_history_versions, jsonb con schema_version 1, hasta 64 KB y solo secciones
--     conocidas). Cada guardado crea una versión.
--   * Precaptura: lo que guardan recepción, administración o un pasante queda SIN VALIDAR.
--     VALIDAN el doctor tratante, un colaborador con acceso al paciente y la dueña o el
--     dueño (al guardar con p_validate o con validate_clinical_history, que crea una versión
--     nueva validada). Para validar se exige: motivo de consulta, «¿toma anticoagulantes o
--     bifosfonatos?» y «¿reacciones a anestésicos?» con respuesta, y en la ficha fecha de
--     nacimiento, sexo, teléfono y, si es menor, tutor.
--   * Alertas médicas (alergias, anticoagulantes, reacción a anestésicos, embarazo,
--     lactancia, diabetes, hipertensión, cardiopatía y coagulación) salen de la versión
--     vigente; dicen si está validada y de qué fecha es. Las ve quien ve al paciente.
--   * Leer la historia solo por RPC (clinical_history), que queda en la bitácora del paciente
--     (history_view); guardar, como history_update. La app no lee la tabla directo.
--   * El superadmin no ve datos clínicos. Auditoría sin contenido clínico.
-- Rollback: supabase/rollback/20261130000100_clinical_history.down.sql
-- =============================================================================

create type public.patient_sex as enum ('femenino', 'masculino', 'intersexual');

alter table public.tenants add column record_seq integer not null default 0 check (record_seq >= 0);

alter table public.patients
  add column record_number integer check (record_number > 0),
  add column sex public.patient_sex,
  add column curp text check (curp ~ '^[A-Z]{4}[0-9]{6}[HMX][A-Z]{5}[A-Z0-9][0-9]$'),
  add column address text check (char_length(address) <= 300),
  add column occupation text check (char_length(occupation) <= 80),
  add column marital_status text check (marital_status in ('soltero', 'casado', 'union_libre', 'divorciado', 'viudo', 'otro')),
  add column emergency_name text check (char_length(emergency_name) <= 120),
  add column emergency_phone text check (emergency_phone ~ '^\+[1-9][0-9]{7,14}$'),
  add column guardian_name text check (char_length(guardian_name) <= 120),
  add column guardian_relationship text check (char_length(guardian_relationship) <= 40),
  add column guardian_phone text check (guardian_phone ~ '^\+[1-9][0-9]{7,14}$');

-- Expediente para los que ya existen, por orden de alta.
with n as (
  select id, tenant_id, row_number() over (partition by tenant_id order by created_at, id) as rn from public.patients
)
update public.patients p set record_number = n.rn from n where n.id = p.id;
update public.tenants t set record_seq = coalesce((select max(record_number) from public.patients p where p.tenant_id = t.id), 0);
alter table public.patients alter column record_number set not null;
alter table public.patients add constraint patients_record_number_key unique (tenant_id, record_number);

create or replace function private.assign_record_number()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.tenants set record_seq = record_seq + 1 where id = new.tenant_id returning record_seq into new.record_number;
  return new;
end;
$$;

create trigger patients_record_number_before_insert
  before insert on public.patients
  for each row execute function private.assign_record_number();

-- La bitácora del paciente registra también la historia clínica.
alter table public.patient_access_log drop constraint patient_access_log_action_check;
alter table public.patient_access_log add constraint patient_access_log_action_check
  check (action in ('create', 'view', 'update', 'archive', 'unarchive', 'note', 'export', 'history_view', 'history_update'));

create table public.clinical_history_versions (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  patient_id uuid not null,
  version integer not null check (version > 0),
  schema_version integer not null default 1 check (schema_version = 1),
  content jsonb not null,
  captured_by uuid references auth.users (id) on delete set null,
  captured_member uuid,
  validated_member uuid,
  validated_at timestamptz,
  created_at timestamptz not null default now(),
  unique (tenant_id, id),
  unique (patient_id, version),
  foreign key (tenant_id, patient_id) references public.patients (tenant_id, id) on delete cascade,
  foreign key (tenant_id, captured_member) references public.memberships (tenant_id, id),
  foreign key (tenant_id, validated_member) references public.memberships (tenant_id, id),
  check ((validated_member is null) = (validated_at is null))
);
create index clinical_history_versions_patient_idx on public.clinical_history_versions (tenant_id, patient_id, version desc);

-- Sin acceso directo: se lee y se escribe solo por RPC (queda en la bitácora).
alter table public.clinical_history_versions enable row level security;
revoke all on public.clinical_history_versions from anon, authenticated;

-- Una versión nunca cambia.
create or replace function private.history_is_immutable()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'La historia clínica no se modifica: guarda una versión nueva' using errcode = '42501';
end;
$$;
create trigger clinical_history_versions_immutable
  before update or delete on public.clinical_history_versions
  for each row execute function private.history_is_immutable();

-- -----------------------------------------------------------------------------
-- Helpers
-- -----------------------------------------------------------------------------

-- Forma del contenido: objeto, hasta 64 KB, solo secciones conocidas (cada una objeto).
create or replace function private.valid_history_content(p jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select jsonb_typeof(p) = 'object'
    and octet_length(p::text) <= 65536
    and not exists (
      select 1 from jsonb_each(p) e
      where e.key not in ('motivo', 'heredofamiliares', 'patologicos', 'no_patologicos', 'farmacos', 'aparatos', 'gineco', 'odontologicos')
        or jsonb_typeof(e.value) <> 'object');
$$;

-- Alertas médicas de un contenido.
create or replace function private.history_alerts(p jsonb)
returns table (kind text, label text)
language sql
immutable
set search_path = ''
as $$
  select 'alergia', 'Alergia: ' || left(coalesce(nullif(btrim(a ->> 'a_que'), ''), 'sin especificar'), 80)
    || coalesce(' (' || nullif(btrim(a ->> 'reaccion'), '') || ')', '')
  from jsonb_array_elements(case when jsonb_typeof(p #> '{farmacos,alergias}') = 'array' then p #> '{farmacos,alergias}' else '[]'::jsonb end) a
  union all
  select 'anticoagulante', 'Toma anticoagulantes o bifosfonatos' where (p #>> '{farmacos,anticoagulantes}') = 'true'
  union all
  select 'anestesia', 'Reacción a anestésicos' || coalesce(': ' || left(nullif(btrim(p #>> '{farmacos,anestesia,cual}'), ''), 80), '')
  where (p #>> '{farmacos,anestesia,si}') = 'true'
  union all
  select 'embarazo', 'Embarazo' || coalesce(' (' || nullif(p #>> '{gineco,semanas}', '') || ' semanas)', '') where (p #>> '{gineco,embarazo}') = 'true'
  union all
  select 'lactancia', 'Lactancia' where (p #>> '{gineco,lactancia}') = 'true'
  union all
  select k, l from (values ('diabetes', 'Diabetes'), ('hipertension', 'Hipertensión'), ('cardiopatia', 'Cardiopatía'), ('coagulacion', 'Trastorno de la coagulación')) v(k, l)
  where (p #>> array['patologicos', k]) = 'true';
$$;

-- ¿Puede validar? Doctor tratante, colaborador con acceso o la dueña.
create or replace function private.can_validate_history(p_tenant uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.can_write(p_tenant, array['owner', 'doctor', 'doctor_collab']::public.tenant_role[]);
$$;

-- Lo obligatorio para validar (22023 con lo que falta).
create or replace function private.require_history_complete(p_patient public.patients, p jsonb)
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  if coalesce(char_length(btrim(p #>> '{motivo,texto}')), 0) = 0 then
    raise exception 'Falta el motivo de consulta' using errcode = '22023';
  end if;
  if (p #>> '{farmacos,anticoagulantes}') is null or (p #>> '{farmacos,anestesia,si}') is null then
    raise exception 'Responde anticoagulantes y reacciones a anestésicos' using errcode = '22023';
  end if;
  if p_patient.birth_date is null or p_patient.sex is null or p_patient.phone_e164 is null then
    raise exception 'Completa fecha de nacimiento, sexo y teléfono' using errcode = '22023';
  end if;
  if age(current_date, p_patient.birth_date) < interval '18 years'
     and (p_patient.guardian_name is null or p_patient.guardian_relationship is null or p_patient.guardian_phone is null) then
    raise exception 'Es menor de edad: faltan los datos del tutor' using errcode = '22023';
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- RPC
-- -----------------------------------------------------------------------------

-- Identificación del paciente (§3.1). Cada argumento NULL deja el valor; '' lo borra.
create or replace function public.set_patient_identity(
  p_patient uuid,
  p_sex public.patient_sex default null,
  p_curp text default null,
  p_address text default null,
  p_occupation text default null,
  p_marital_status text default null,
  p_emergency_name text default null,
  p_emergency_phone text default null,
  p_guardian_name text default null,
  p_guardian_relationship text default null,
  p_guardian_phone text default null
)
returns public.patients
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old public.patients := private.require_patient_writer(p_patient);
  v_new public.patients;
begin
  update public.patients set
    sex = coalesce(p_sex, sex),
    curp = case when p_curp is null then curp else nullif(upper(btrim(p_curp)), '') end,
    address = case when p_address is null then address else nullif(btrim(p_address), '') end,
    occupation = case when p_occupation is null then occupation else nullif(btrim(p_occupation), '') end,
    marital_status = case when p_marital_status is null then marital_status else nullif(p_marital_status, '') end,
    emergency_name = case when p_emergency_name is null then emergency_name else nullif(btrim(p_emergency_name), '') end,
    emergency_phone = case when p_emergency_phone is null then emergency_phone else nullif(btrim(p_emergency_phone), '') end,
    guardian_name = case when p_guardian_name is null then guardian_name else nullif(btrim(p_guardian_name), '') end,
    guardian_relationship = case when p_guardian_relationship is null then guardian_relationship else nullif(btrim(p_guardian_relationship), '') end,
    guardian_phone = case when p_guardian_phone is null then guardian_phone else nullif(btrim(p_guardian_phone), '') end
  where id = p_patient
  returning * into v_new;

  if v_new.birth_date is not null and age(current_date, v_new.birth_date) < interval '18 years'
     and (v_new.guardian_name is null or v_new.guardian_relationship is null or v_new.guardian_phone is null) then
    raise exception 'Es menor de edad: escribe nombre, parentesco y teléfono del tutor' using errcode = '22023';
  end if;

  perform private.log_patient_access(v_new.tenant_id, v_new.id, 'update');
  perform private.write_audit(v_new.tenant_id, 'patient.identity_updated', 'patient', v_new.id::text);
  return v_new;
end;
$$;

-- Guardar los antecedentes: siempre una versión nueva. p_validate la valida (solo quien valida).
create or replace function public.save_clinical_history(p_patient uuid, p_content jsonb, p_validate boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_p public.patients := private.require_patient_writer(p_patient);
  v_me public.memberships := private.my_membership(v_p.tenant_id);
  v_version integer;
  v_id uuid;
begin
  if not private.valid_history_content(p_content) then
    raise exception 'Revisa los antecedentes' using errcode = '22023';
  end if;
  if p_validate then
    if not private.can_validate_history(v_p.tenant_id) then
      raise exception 'Solo un doctor o la dueña validan la historia' using errcode = '42501';
    end if;
    perform private.require_history_complete(v_p, p_content);
  end if;
  perform 1 from public.patients where id = v_p.id for update;
  select coalesce(max(version), 0) + 1 into v_version from public.clinical_history_versions where patient_id = v_p.id;
  insert into public.clinical_history_versions (tenant_id, patient_id, version, content, captured_by, captured_member, validated_member, validated_at)
  values (v_p.tenant_id, v_p.id, v_version, p_content, (select auth.uid()), v_me.id,
    case when p_validate then v_me.id end, case when p_validate then now() end)
  returning id into v_id;

  perform private.log_patient_access(v_p.tenant_id, v_p.id, 'history_update');
  perform private.write_audit(v_p.tenant_id, 'clinical_history.saved', 'patient', v_p.id::text,
    jsonb_build_object('version', v_version, 'validated', p_validate));
  return jsonb_build_object('id', v_id, 'version', v_version, 'validated', p_validate);
end;
$$;

-- Validar la versión vigente (precapturada): crea una versión nueva con el mismo contenido.
create or replace function public.validate_clinical_history(p_patient uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_p public.patients := private.require_patient_writer(p_patient);
  v_cur public.clinical_history_versions;
begin
  if not private.can_validate_history(v_p.tenant_id) then
    raise exception 'Solo un doctor o la dueña validan la historia' using errcode = '42501';
  end if;
  select * into v_cur from public.clinical_history_versions where patient_id = v_p.id order by version desc limit 1;
  if v_cur.id is null then
    raise exception 'Aún no hay antecedentes' using errcode = 'P0002';
  end if;
  if v_cur.validated_at is not null then
    raise exception 'Ya está validada' using errcode = '22023';
  end if;
  return public.save_clinical_history(p_patient, v_cur.content, true);
end;
$$;

-- Leer la historia (versión vigente, quién capturó y quién validó, y alertas). Queda en la bitácora.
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
    'alerts', coalesce((select jsonb_agg(jsonb_build_object('kind', a.kind, 'label', a.label)) from private.history_alerts(v_cur.content) a), '[]'::jsonb)
  );
end;
$$;

-- Solo las alertas (barra de la ficha). Quien ve al paciente.
create or replace function public.patient_alerts(p_patient uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_p public.patients;
  v_cur public.clinical_history_versions;
begin
  perform private.require_uid();
  select * into v_p from public.patients where id = p_patient;
  if v_p.id is null or not private.can_see_patient(v_p.tenant_id, v_p.primary_doctor_id) then
    raise exception 'Paciente no encontrado' using errcode = 'P0002';
  end if;
  select * into v_cur from public.clinical_history_versions where patient_id = v_p.id order by version desc limit 1;
  return jsonb_build_object(
    'recorded_at', v_cur.created_at,
    'validated', v_cur.validated_at is not null,
    'alerts', coalesce((select jsonb_agg(jsonb_build_object('kind', a.kind, 'label', a.label)) from private.history_alerts(v_cur.content) a), '[]'::jsonb)
  );
end;
$$;

-- Nombre de un miembro del equipo (como en la clínica).
create or replace function private.member_label(p_member uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(nullif(btrim(m.display_name), ''), nullif(btrim(pr.full_name), ''), 'Sin nombre')
  from public.memberships m left join public.profiles pr on pr.id = m.user_id
  where m.id = p_member;
$$;

revoke all on function private.assign_record_number() from public, anon, authenticated;
revoke all on function private.history_is_immutable() from public, anon, authenticated;
revoke all on function private.valid_history_content(jsonb) from public, anon, authenticated;
revoke all on function private.history_alerts(jsonb) from public, anon, authenticated;
revoke all on function private.can_validate_history(uuid) from public, anon, authenticated;
revoke all on function private.require_history_complete(public.patients, jsonb) from public, anon, authenticated;
revoke all on function private.member_label(uuid) from public, anon, authenticated;
revoke all on function public.set_patient_identity(uuid, public.patient_sex, text, text, text, text, text, text, text, text, text) from public, anon;
grant execute on function public.set_patient_identity(uuid, public.patient_sex, text, text, text, text, text, text, text, text, text) to authenticated;
revoke all on function public.save_clinical_history(uuid, jsonb, boolean) from public, anon;
grant execute on function public.save_clinical_history(uuid, jsonb, boolean) to authenticated;
revoke all on function public.validate_clinical_history(uuid) from public, anon;
grant execute on function public.validate_clinical_history(uuid) to authenticated;
revoke all on function public.clinical_history(uuid) from public, anon;
grant execute on function public.clinical_history(uuid) to authenticated;
revoke all on function public.patient_alerts(uuid) from public, anon;
grant execute on function public.patient_alerts(uuid) to authenticated;
