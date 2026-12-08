-- =============================================================================
-- 0031 · Exploración y diagnóstico de la historia clínica (E3 · M7-B · HC-B1)
--
-- Reglas (aprobadas por Diego el 2026-12-08; ver docs/decisiones.md y docs/historia-clinica.md §3.10–3.15):
--   * EXPLORACIÓN INICIAL POR VERSIONES: clinical_exam_versions guarda en jsonb (hasta 64 KB)
--     signos vitales y somatometría, exploración extraoral e intraoral, estudios
--     complementarios, diagnósticos y pronóstico. Cada guardado es una versión nueva con quién
--     y cuándo; nunca se modifica ni se borra (42501).
--   * Signos vitales: PA, FC, FR, temperatura, SpO₂, glucosa, peso y talla (el IMC se calcula
--     en la app). La base solo rechaza valores imposibles (22023); los rangos de referencia
--     (ámbar) son fijos en la app y no dan indicaciones clínicas.
--   * Exploración: cada punto «normal» / «alterado» (o sin responder) + nota; perfil, apertura
--     bucal, clase de Angle e índice de placa.
--   * Estudios: tipo + archivo de Documentos (M7) del MISMO paciente (P0002 si no) +
--     interpretación; el autor es quien guarda la versión.
--   * Diagnósticos (hasta 20): código CIE-10 opcional (lista dental en la app) + texto; si hay
--     diagnósticos, exactamente uno es el principal. Pronóstico: favorable, reservado o
--     desfavorable + nota.
--   * Capturan los mismos que marcan el odontograma (doctor tratante, colaborador, la dueña o
--     el dueño y el pasante, de sus pacientes). La administración solo ve. Recepción no ve
--     la exploración (42501). El superadmin no ve datos clínicos (P0002).
--   * Lectura y escritura SOLO por RPC, con bitácora del paciente (history_view /
--     history_update). Auditoría sin contenido clínico. La exportación ARCO agrega todas las
--     versiones de la exploración (formato v1: solo se agregan campos).
--   * El plan de tratamiento es el del odontograma (0028–0029): no se guarda aquí.
-- Rollback: supabase/rollback/20261208000200_clinical_exam.down.sql
-- =============================================================================

create table public.clinical_exam_versions (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  patient_id uuid not null,
  version integer not null check (version > 0),
  schema_version integer not null default 1 check (schema_version = 1),
  content jsonb not null,
  captured_by uuid references auth.users (id) on delete set null,
  captured_member uuid,
  created_at timestamptz not null default clock_timestamp(),
  unique (tenant_id, id),
  unique (patient_id, version),
  foreign key (tenant_id, patient_id) references public.patients (tenant_id, id) on delete cascade,
  foreign key (tenant_id, captured_member) references public.memberships (tenant_id, id)
);
create index clinical_exam_versions_patient_idx on public.clinical_exam_versions (tenant_id, patient_id, version desc);

-- Sin acceso directo: se lee y se escribe solo por RPC (queda en la bitácora).
alter table public.clinical_exam_versions enable row level security;
revoke all on public.clinical_exam_versions from public, anon, authenticated;

create or replace function private.exam_is_immutable()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'La exploración no se modifica: guarda una versión nueva' using errcode = '42501';
end;
$$;
create trigger clinical_exam_versions_immutable
  before update or delete on public.clinical_exam_versions
  for each row execute function private.exam_is_immutable();

-- -----------------------------------------------------------------------------
-- Validación del contenido
-- -----------------------------------------------------------------------------

-- Número opcional dentro de un rango (ausente o null es válido).
create or replace function private.exam_num(p jsonb, p_lo numeric, p_hi numeric)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p is null or jsonb_typeof(p) = 'null'
    or (jsonb_typeof(p) = 'number' and (p #>> '{}')::numeric between p_lo and p_hi);
$$;

-- Texto opcional de hasta p_max caracteres.
create or replace function private.exam_text(p jsonb, p_max integer)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p is null or jsonb_typeof(p) = 'null'
    or (jsonb_typeof(p) = 'string' and char_length(p #>> '{}') <= p_max);
$$;

-- Valor opcional de una lista.
create or replace function private.exam_enum(p jsonb, p_values text[])
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p is null or jsonb_typeof(p) = 'null'
    or (jsonb_typeof(p) = 'string' and (p #>> '{}') = any (p_values));
$$;

-- Solo llaves conocidas.
create or replace function private.exam_keys(p jsonb, p_keys text[])
returns boolean
language sql
immutable
set search_path = ''
as $$
  select jsonb_typeof(p) = 'object'
    and not exists (select 1 from jsonb_object_keys(p) k where k <> all (p_keys));
$$;

-- Un punto de la exploración: { estado: normal|alterado|null, nota }.
create or replace function private.exam_finding(p jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p is null or jsonb_typeof(p) = 'null'
    or (private.exam_keys(p, array['estado', 'nota'])
        and private.exam_enum(p -> 'estado', array['normal', 'alterado'])
        and private.exam_text(p -> 'nota', 300));
$$;

create or replace function private.valid_exam_content(p jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_vit jsonb := p -> 'vitales';
  v_ext jsonb := p -> 'extraoral';
  v_int jsonb := p -> 'intraoral';
  v_k text;
  v_x jsonb;
  v_principal integer := 0;
begin
  if not private.exam_keys(p, array['vitales', 'extraoral', 'intraoral', 'estudios', 'diagnosticos', 'pronostico'])
     or pg_column_size(p) > 65536 then
    return false;
  end if;

  -- Signos vitales y somatometría (solo valores posibles; los rangos de referencia van en la app).
  if v_vit is not null and jsonb_typeof(v_vit) <> 'null' then
    if not private.exam_keys(v_vit, array['pa_sis', 'pa_dia', 'fc', 'fr', 'temp', 'spo2', 'glucosa', 'peso', 'talla'])
       or not private.exam_num(v_vit -> 'pa_sis', 50, 300) or not private.exam_num(v_vit -> 'pa_dia', 20, 200)
       or not private.exam_num(v_vit -> 'fc', 20, 250) or not private.exam_num(v_vit -> 'fr', 4, 80)
       or not private.exam_num(v_vit -> 'temp', 30, 45) or not private.exam_num(v_vit -> 'spo2', 50, 100)
       or not private.exam_num(v_vit -> 'glucosa', 10, 1000) or not private.exam_num(v_vit -> 'peso', 0.5, 400)
       or not private.exam_num(v_vit -> 'talla', 30, 250) then
      return false;
    end if;
    -- La presión va completa (sistólica y diastólica) y la sistólica es mayor.
    if coalesce(jsonb_typeof(v_vit -> 'pa_sis') = 'number', false) <> coalesce(jsonb_typeof(v_vit -> 'pa_dia') = 'number', false) then
      return false;
    end if;
    if jsonb_typeof(v_vit -> 'pa_sis') = 'number' and (v_vit ->> 'pa_sis')::numeric <= (v_vit ->> 'pa_dia')::numeric then
      return false;
    end if;
  end if;

  -- Exploración extraoral.
  if v_ext is not null and jsonb_typeof(v_ext) <> 'null' then
    if not private.exam_keys(v_ext, array['simetria', 'perfil', 'ganglios', 'atm', 'apertura_mm', 'labios', 'otros'])
       or not private.exam_enum(v_ext -> 'perfil', array['recto', 'concavo', 'convexo'])
       or not private.exam_num(v_ext -> 'apertura_mm', 0, 90) then
      return false;
    end if;
    foreach v_k in array array['simetria', 'ganglios', 'atm', 'labios', 'otros'] loop
      if not private.exam_finding(v_ext -> v_k) then return false; end if;
    end loop;
  end if;

  -- Exploración intraoral.
  if v_int is not null and jsonb_typeof(v_int) <> 'null' then
    if not private.exam_keys(v_int, array['mucosa', 'lengua', 'piso', 'paladar', 'orofaringe', 'encia', 'periodonto',
         'saliva', 'oclusion', 'placa_pct', 'hallazgos'])
       or not private.exam_num(v_int -> 'placa_pct', 0, 100) then
      return false;
    end if;
    foreach v_k in array array['mucosa', 'lengua', 'piso', 'paladar', 'orofaringe', 'encia', 'periodonto', 'saliva', 'hallazgos'] loop
      if not private.exam_finding(v_int -> v_k) then return false; end if;
    end loop;
    v_x := v_int -> 'oclusion';
    if v_x is not null and jsonb_typeof(v_x) <> 'null'
       and not (private.exam_keys(v_x, array['angle', 'nota'])
                and private.exam_enum(v_x -> 'angle', array['I', 'II', 'III'])
                and private.exam_text(v_x -> 'nota', 300)) then
      return false;
    end if;
  end if;

  -- Estudios complementarios (hasta 30). Que el archivo sea del paciente se revisa al guardar.
  v_x := p -> 'estudios';
  if v_x is not null and jsonb_typeof(v_x) <> 'null' then
    if jsonb_typeof(v_x) <> 'array' or jsonb_array_length(v_x) > 30 then return false; end if;
    for v_x in select value from jsonb_array_elements(p -> 'estudios') loop
      if not private.exam_keys(v_x, array['tipo', 'document_id', 'interpretacion'])
         or (v_x ->> 'tipo') is null
         or not private.exam_enum(v_x -> 'tipo', array['periapical', 'interproximal', 'panoramica', 'tomografia', 'fotografias', 'modelos', 'otro'])
         or not private.exam_text(v_x -> 'interpretacion', 2000)
         or not (v_x -> 'document_id' is null or jsonb_typeof(v_x -> 'document_id') = 'null'
                 or (v_x ->> 'document_id') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') then
        return false;
      end if;
    end loop;
  end if;

  -- Diagnósticos (hasta 20): texto obligatorio, código CIE-10 opcional, un solo principal.
  v_x := p -> 'diagnosticos';
  if v_x is not null and jsonb_typeof(v_x) <> 'null' then
    if jsonb_typeof(v_x) <> 'array' or jsonb_array_length(v_x) > 20 then return false; end if;
    for v_x in select value from jsonb_array_elements(p -> 'diagnosticos') loop
      if not private.exam_keys(v_x, array['code', 'label', 'principal'])
         or coalesce(char_length(btrim(v_x ->> 'label')), 0) = 0 or not private.exam_text(v_x -> 'label', 200)
         or not (v_x -> 'code' is null or jsonb_typeof(v_x -> 'code') = 'null'
                 or (jsonb_typeof(v_x -> 'code') = 'string' and (v_x ->> 'code') ~ '^[A-Z][0-9]{2}(\.[0-9A-Z]{1,2})?$'))
         or jsonb_typeof(v_x -> 'principal') is distinct from 'boolean' then
        return false;
      end if;
      if (v_x ->> 'principal')::boolean then v_principal := v_principal + 1; end if;
    end loop;
    if jsonb_array_length(p -> 'diagnosticos') > 0 and v_principal <> 1 then return false; end if;
  end if;

  -- Pronóstico.
  v_x := p -> 'pronostico';
  if v_x is not null and jsonb_typeof(v_x) <> 'null'
     and not (private.exam_keys(v_x, array['valor', 'nota'])
              and private.exam_enum(v_x -> 'valor', array['favorable', 'reservado', 'desfavorable'])
              and private.exam_text(v_x -> 'nota', 500)) then
    return false;
  end if;
  return true;
end;
$$;

-- Quién ve la exploración: los que la capturan y la administración (de pacientes que ven).
create or replace function private.can_see_exam(p_tenant uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_role(p_tenant, array['owner', 'admin', 'doctor', 'doctor_collab', 'doctor_intern']::public.tenant_role[]);
$$;

-- Paciente visible y quien consulta puede ver la exploración.
create or replace function private.require_exam_reader(p_patient uuid)
returns public.patients
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_p public.patients;
begin
  perform private.require_uid();
  select * into v_p from public.patients where id = p_patient;
  if v_p.id is null or not private.can_see_patient(v_p.tenant_id, v_p.primary_doctor_id) then
    raise exception 'Paciente no encontrado' using errcode = 'P0002';
  end if;
  if not private.can_see_exam(v_p.tenant_id) then
    raise exception 'La exploración la ven los doctores, la dueña y la administración' using errcode = '42501';
  end if;
  return v_p;
end;
$$;

-- Archivos de Documentos ligados en una versión (nombre y tipo, para mostrarlos).
create or replace function private.exam_documents(p_tenant uuid, p_patient uuid, p_content jsonb)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'name', d.name, 'kind', d.kind, 'archived_at', d.archived_at) order by d.created_at), '[]'::jsonb)
  from public.patient_documents d
  where d.tenant_id = p_tenant and d.patient_id = p_patient
    and d.id::text in (
      select e ->> 'document_id' from jsonb_array_elements(
        case when jsonb_typeof(p_content -> 'estudios') = 'array' then p_content -> 'estudios' else '[]'::jsonb end) e);
$$;

-- -----------------------------------------------------------------------------
-- RPC
-- -----------------------------------------------------------------------------

-- Guardar la exploración: crea la versión siguiente.
create or replace function public.save_clinical_exam(p_patient uuid, p_content jsonb)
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
  if not private.can_mark_odontogram(v_p.tenant_id) then
    raise exception 'Solo los doctores, la dueña o el pasante capturan la exploración' using errcode = '42501';
  end if;
  if not coalesce(private.valid_exam_content(p_content), false) then
    raise exception 'Revisa la exploración' using errcode = '22023';
  end if;
  -- Cada estudio ligado debe ser un archivo de Documentos del mismo paciente.
  if exists (
    select 1 from jsonb_array_elements(case when jsonb_typeof(p_content -> 'estudios') = 'array' then p_content -> 'estudios' else '[]'::jsonb end) e
    where jsonb_typeof(e -> 'document_id') = 'string'
      and not exists (select 1 from public.patient_documents d
                      where d.tenant_id = v_p.tenant_id and d.patient_id = v_p.id and d.id = (e ->> 'document_id')::uuid)
  ) then
    raise exception 'Archivo no encontrado en los documentos del paciente' using errcode = 'P0002';
  end if;

  perform 1 from public.patients where id = v_p.id for update;
  select coalesce(max(version), 0) + 1 into v_version from public.clinical_exam_versions where patient_id = v_p.id;
  insert into public.clinical_exam_versions (tenant_id, patient_id, version, content, captured_by, captured_member)
  values (v_p.tenant_id, v_p.id, v_version, p_content, (select auth.uid()), v_me.id)
  returning id into v_id;

  perform private.log_patient_access(v_p.tenant_id, v_p.id, 'history_update');
  perform private.write_audit(v_p.tenant_id, 'clinical_exam.saved', 'patient', v_p.id::text, jsonb_build_object('version', v_version));
  return jsonb_build_object('id', v_id, 'version', v_version);
end;
$$;

-- La exploración vigente, los archivos ligados y la lista de versiones (sin contenido).
create or replace function public.clinical_exam(p_patient uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_p public.patients := private.require_exam_reader(p_patient);
  v_cur public.clinical_exam_versions;
begin
  select * into v_cur from public.clinical_exam_versions where patient_id = v_p.id order by version desc limit 1;
  perform private.log_patient_access(v_p.tenant_id, v_p.id, 'history_view');
  return jsonb_build_object(
    'version', v_cur.version,
    'content', coalesce(v_cur.content, '{}'::jsonb),
    'captured_at', v_cur.created_at,
    'captured_by', (select private.member_label(v_cur.captured_member)),
    'can_edit', private.can_mark_odontogram(v_p.tenant_id),
    'documents', private.exam_documents(v_p.tenant_id, v_p.id, v_cur.content),
    'history', coalesce((
      select jsonb_agg(jsonb_build_object('version', h.version, 'created_at', h.created_at,
          'captured_by', private.member_label(h.captured_member)) order by h.version desc)
      from (select * from public.clinical_exam_versions where patient_id = v_p.id order by version desc limit 200) h), '[]'::jsonb)
  );
end;
$$;

-- Una versión anterior, en solo lectura. Queda en la bitácora.
create or replace function public.clinical_exam_version(p_patient uuid, p_version integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_p public.patients := private.require_exam_reader(p_patient);
  v_e public.clinical_exam_versions;
begin
  select * into v_e from public.clinical_exam_versions where patient_id = v_p.id and version = p_version;
  if v_e.id is null then
    raise exception 'Versión no encontrada' using errcode = 'P0002';
  end if;
  perform private.log_patient_access(v_p.tenant_id, v_p.id, 'history_view');
  return jsonb_build_object(
    'version', v_e.version, 'content', v_e.content, 'captured_at', v_e.created_at,
    'captured_by', private.member_label(v_e.captured_member),
    'documents', private.exam_documents(v_p.tenant_id, v_p.id, v_e.content));
end;
$$;

-- Exportación ARCO: agrega todas las versiones de la exploración (formato v1, solo se agregan campos).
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

-- -----------------------------------------------------------------------------
-- Permisos de funciones
-- -----------------------------------------------------------------------------
revoke all on function private.exam_is_immutable() from public, anon, authenticated;
revoke all on function private.exam_num(jsonb, numeric, numeric) from public, anon, authenticated;
revoke all on function private.exam_text(jsonb, integer) from public, anon, authenticated;
revoke all on function private.exam_enum(jsonb, text[]) from public, anon, authenticated;
revoke all on function private.exam_keys(jsonb, text[]) from public, anon, authenticated;
revoke all on function private.exam_finding(jsonb) from public, anon, authenticated;
revoke all on function private.valid_exam_content(jsonb) from public, anon, authenticated;
revoke all on function private.can_see_exam(uuid) from public, anon, authenticated;
revoke all on function private.require_exam_reader(uuid) from public, anon, authenticated;
revoke all on function private.exam_documents(uuid, uuid, jsonb) from public, anon, authenticated;
revoke all on function public.save_clinical_exam(uuid, jsonb) from public, anon;
grant execute on function public.save_clinical_exam(uuid, jsonb) to authenticated;
revoke all on function public.clinical_exam(uuid) from public, anon;
grant execute on function public.clinical_exam(uuid) to authenticated;
revoke all on function public.clinical_exam_version(uuid, integer) from public, anon;
grant execute on function public.clinical_exam_version(uuid, integer) to authenticated;
revoke all on function public.export_patient_data(uuid) from public, anon;
grant execute on function public.export_patient_data(uuid) to authenticated;
