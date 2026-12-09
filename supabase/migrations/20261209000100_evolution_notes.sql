-- =============================================================================
-- 0034 · Notas de evolución con adendas (E3 · M7-B · HC-D1) — DATOS DE SALUD
--
-- Reglas (aprobadas por Diego el 2026-12-09; ver docs/decisiones.md y docs/historia-clinica.md §3.17):
--   * UNA NOTA POR ATENCIÓN. Fecha y hora automáticas (attended_at = cuando se abre la nota).
--     Cita SUGERIDA, NO OBLIGATORIA: si va, es una cita del MISMO paciente (P0002 si no).
--   * Contenido en jsonb (hasta 32 KB, schema v1): procedimiento escrito y/o tratamiento del
--     catálogo (M10, columna aparte), piezas FDI (hasta 32), evolución clínica, signos vitales
--     opcionales (mismas claves y límites que la exploración), cambios de diagnóstico y de
--     pronóstico, indicaciones y medicamentos (hasta 20: nombre, dosis, vía, periodicidad,
--     duración). La base solo rechaza lo imposible (22023).
--   * BORRADOR: lo edita o lo descarta (con motivo) SOLO su autor. «Firmar nota» (con su
--     sesión) exige procedimiento (escrito o del catálogo) y evolución; sella nombre y cédula
--     del autor, fecha y hora, y la huella SHA-256 del contenido. Firmada NO se modifica ni se
--     borra (42501): las correcciones van como ADENDA (texto, autor, fecha y hora), que tampoco
--     se modifica. Nada se borra: el borrador descartado se queda con su motivo.
--   * Escriben como en el odontograma: doctor tratante, colaborador con acceso, pasante y la
--     dueña o el dueño (de sus pacientes); firma solo el autor. Ven las notas los mismos roles
--     (también con la clínica en solo lectura). Recepción y administración NO las ven (42501).
--     El superadmin no ve datos clínicos (P0002).
--   * Lectura y escritura SOLO por RPC, paginada en el servidor; con bitácora del paciente
--     (history_view / history_update). Auditoría sin contenido clínico.
--   * D2 (después): la nota marca como «realizado» el plan del odontograma y entra al PDF y a ARCO.
-- Rollback: supabase/rollback/20261209000100_evolution_notes.down.sql
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Validación del contenido
-- -----------------------------------------------------------------------------

-- Texto opcional (NULL o cadena de hasta p_max).
create or replace function private.note_text(p jsonb, p_max integer)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p is null or jsonb_typeof(p) = 'null' or (jsonb_typeof(p) = 'string' and char_length(p #>> '{}') <= p_max);
$$;

create or replace function private.valid_note_content(p jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_vit jsonb := p -> 'vitales';
  v_m jsonb;
  v_t jsonb;
begin
  if p is null or jsonb_typeof(p) <> 'object' or octet_length(p::text) > 32768 then
    return false;
  end if;
  if exists (select 1 from jsonb_object_keys(p) k
             where k not in ('procedimiento', 'piezas', 'evolucion', 'vitales', 'diagnostico', 'pronostico', 'indicaciones', 'medicamentos')) then
    return false;
  end if;
  if not (private.note_text(p -> 'procedimiento', 300) and private.note_text(p -> 'evolucion', 4000)
          and private.note_text(p -> 'diagnostico', 1000) and private.note_text(p -> 'pronostico', 500)
          and private.note_text(p -> 'indicaciones', 2000)) then
    return false;
  end if;

  -- Piezas FDI, sin repetir.
  if p ? 'piezas' and jsonb_typeof(p -> 'piezas') <> 'null' then
    if jsonb_typeof(p -> 'piezas') <> 'array' or jsonb_array_length(p -> 'piezas') > 32 then
      return false;
    end if;
    for v_t in select value from jsonb_array_elements(p -> 'piezas') loop
      if jsonb_typeof(v_t) <> 'number' or (v_t #>> '{}') !~ '^[0-9]{2}$' or not private.valid_fdi((v_t #>> '{}')::smallint) then
        return false;
      end if;
    end loop;
    if (select count(distinct value) from jsonb_array_elements(p -> 'piezas')) <> jsonb_array_length(p -> 'piezas') then
      return false;
    end if;
  end if;

  -- Signos vitales (opcionales): mismos límites que la exploración.
  if v_vit is not null and jsonb_typeof(v_vit) <> 'null' then
    if not private.exam_keys(v_vit, array['pa_sis', 'pa_dia', 'fc', 'fr', 'temp', 'spo2', 'glucosa', 'peso', 'talla'])
       or not private.exam_num(v_vit -> 'pa_sis', 50, 300) or not private.exam_num(v_vit -> 'pa_dia', 20, 200)
       or not private.exam_num(v_vit -> 'fc', 20, 250) or not private.exam_num(v_vit -> 'fr', 4, 80)
       or not private.exam_num(v_vit -> 'temp', 30, 45) or not private.exam_num(v_vit -> 'spo2', 50, 100)
       or not private.exam_num(v_vit -> 'glucosa', 10, 1000) or not private.exam_num(v_vit -> 'peso', 0.5, 400)
       or not private.exam_num(v_vit -> 'talla', 30, 250) then
      return false;
    end if;
    if coalesce(jsonb_typeof(v_vit -> 'pa_sis') = 'number', false) <> coalesce(jsonb_typeof(v_vit -> 'pa_dia') = 'number', false) then
      return false;
    end if;
    if jsonb_typeof(v_vit -> 'pa_sis') = 'number' and (v_vit ->> 'pa_sis')::numeric <= (v_vit ->> 'pa_dia')::numeric then
      return false;
    end if;
  end if;

  -- Medicamentos: el nombre es obligatorio en cada uno.
  if p ? 'medicamentos' and jsonb_typeof(p -> 'medicamentos') <> 'null' then
    if jsonb_typeof(p -> 'medicamentos') <> 'array' or jsonb_array_length(p -> 'medicamentos') > 20 then
      return false;
    end if;
    for v_m in select value from jsonb_array_elements(p -> 'medicamentos') loop
      if jsonb_typeof(v_m) <> 'object'
         or exists (select 1 from jsonb_object_keys(v_m) k where k not in ('nombre', 'dosis', 'via', 'periodicidad', 'duracion'))
         or jsonb_typeof(v_m -> 'nombre') is distinct from 'string'
         or coalesce(char_length(btrim(v_m ->> 'nombre')), 0) not between 1 and 120
         or not (private.note_text(v_m -> 'dosis', 60) and private.note_text(v_m -> 'via', 60)
                 and private.note_text(v_m -> 'periodicidad', 60) and private.note_text(v_m -> 'duracion', 60)) then
        return false;
      end if;
    end loop;
  end if;
  return true;
end;
$$;

-- Huella de lo que se firmó (sin depender de la zona horaria de la sesión).
create or replace function private.note_fingerprint(
  p_content jsonb, p_appointment uuid, p_treatment uuid, p_attended timestamptz,
  p_signer text, p_license text, p_signed timestamptz
)
returns text
language sql
immutable
set search_path = ''
as $$
  select encode(sha256(convert_to(jsonb_build_object(
    'content', p_content, 'appointment_id', p_appointment, 'treatment_id', p_treatment,
    'attended_at', extract(epoch from p_attended), 'signer_name', p_signer, 'signer_license', p_license,
    'signed_at', extract(epoch from p_signed))::text, 'UTF8')), 'hex');
$$;

-- -----------------------------------------------------------------------------
-- Tablas
-- -----------------------------------------------------------------------------
create table public.evolution_notes (
  id uuid primary key default gen_random_uuid(),
  -- Orden sin empates para paginar.
  seq bigint generated always as identity,
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  patient_id uuid not null,
  appointment_id uuid,
  treatment_id uuid,
  content jsonb not null default '{}'::jsonb check (private.valid_note_content(content)),
  status text not null default 'draft' check (status in ('draft', 'signed', 'voided')),
  author_member uuid not null,
  author_user uuid references auth.users (id) on delete set null,
  attended_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  signed_at timestamptz,
  signer_name text check (char_length(signer_name) between 1 and 160),
  signer_license text check (signer_license ~ '^[0-9]{4,10}$'),
  content_sha256 text,
  void_reason text check (char_length(void_reason) <= 300),
  voided_at timestamptz,
  unique (tenant_id, id),
  foreign key (tenant_id, patient_id) references public.patients (tenant_id, id) on delete cascade,
  foreign key (tenant_id, appointment_id) references public.appointments (tenant_id, id),
  foreign key (tenant_id, treatment_id) references public.treatments (tenant_id, id),
  foreign key (tenant_id, author_member) references public.memberships (tenant_id, id),
  check ((status = 'signed') = (signed_at is not null)),
  check ((status = 'signed') = (signer_name is not null)),
  check (signer_license is null or status = 'signed'),
  check ((status = 'signed') = (content_sha256 is not null)),
  -- La huella es la del contenido guardado (no la que diga la app).
  check (content_sha256 is null or content_sha256 = private.note_fingerprint(
    content, appointment_id, treatment_id, attended_at, signer_name, signer_license, signed_at)),
  check ((status = 'voided') = (voided_at is not null)),
  check (status <> 'voided' or coalesce(char_length(btrim(void_reason)), 0) > 0)
);
create index evolution_notes_patient_idx on public.evolution_notes (tenant_id, patient_id, seq desc);
create index evolution_notes_appointment_idx on public.evolution_notes (tenant_id, appointment_id) where appointment_id is not null;

create table public.evolution_note_addenda (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  note_id uuid not null,
  body text not null check (coalesce(char_length(btrim(body)), 0) between 1 and 2000),
  author_member uuid not null,
  author_user uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default clock_timestamp(),
  unique (tenant_id, id),
  foreign key (tenant_id, note_id) references public.evolution_notes (tenant_id, id) on delete cascade,
  foreign key (tenant_id, author_member) references public.memberships (tenant_id, id)
);
create index evolution_note_addenda_note_idx on public.evolution_note_addenda (tenant_id, note_id, created_at);

-- Sin acceso directo: se leen y se escriben solo por RPC (quedan en la bitácora).
alter table public.evolution_notes enable row level security;
alter table public.evolution_note_addenda enable row level security;
revoke all on public.evolution_notes from anon, authenticated;
revoke all on public.evolution_note_addenda from anon, authenticated;

-- Firmada o descartada no cambia; el borrador solo cambia su contenido, su cita y su tratamiento.
create or replace function private.evolution_note_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Una nota de evolución no se borra' using errcode = '42501';
  end if;
  if old.status <> 'draft' or new.status not in ('draft', 'signed', 'voided')
     or (new.tenant_id, new.patient_id, new.author_member, new.author_user, new.attended_at, new.seq)
        is distinct from (old.tenant_id, old.patient_id, old.author_member, old.author_user, old.attended_at, old.seq) then
    raise exception 'Una nota firmada no se modifica: agrega una adenda' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger evolution_notes_guard
  before update or delete on public.evolution_notes
  for each row execute function private.evolution_note_guard();

-- La adenda va sobre una nota firmada y no cambia.
create or replace function private.evolution_addendum_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op <> 'INSERT' then
    raise exception 'Una adenda no se modifica ni se borra' using errcode = '42501';
  end if;
  if not exists (select 1 from public.evolution_notes n
                 where n.tenant_id = new.tenant_id and n.id = new.note_id and n.status = 'signed') then
    raise exception 'La adenda va sobre una nota firmada' using errcode = '22023';
  end if;
  return new;
end;
$$;
create trigger evolution_note_addenda_guard
  before insert or update or delete on public.evolution_note_addenda
  for each row execute function private.evolution_addendum_guard();

-- -----------------------------------------------------------------------------
-- Permisos
-- -----------------------------------------------------------------------------

-- ¿Ve las notas? Los que escriben en la historia (también con la clínica en solo lectura).
create or replace function private.can_see_notes(p_tenant uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_role(p_tenant, array['owner', 'doctor', 'doctor_collab', 'doctor_intern']::public.tenant_role[]);
$$;

-- Paciente visible y quien escribe puede escribir notas.
create or replace function private.require_note_writer(p_patient uuid)
returns public.patients
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_p public.patients := private.require_patient_writer(p_patient);
begin
  if not private.can_mark_odontogram(v_p.tenant_id) then
    raise exception 'Las notas de evolución las escriben los doctores, la dueña o el pasante' using errcode = '42501';
  end if;
  return v_p;
end;
$$;

-- La nota, si quien consulta puede escribir notas de ese paciente.
create or replace function private.require_note_for_write(p_note uuid)
returns public.evolution_notes
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_n public.evolution_notes;
begin
  perform private.require_uid();
  select * into v_n from public.evolution_notes where id = p_note;
  if v_n.id is null then
    raise exception 'Nota no encontrada' using errcode = 'P0002';
  end if;
  perform private.require_note_writer(v_n.patient_id);
  return v_n;
end;
$$;

-- Cita y tratamiento ligados: de la misma clínica y la cita del mismo paciente.
create or replace function private.check_note_links(p_p public.patients, p_appointment uuid, p_treatment uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_appointment is not null and not exists (
    select 1 from public.appointments a where a.tenant_id = p_p.tenant_id and a.patient_id = p_p.id and a.id = p_appointment
  ) then
    raise exception 'Cita no encontrada' using errcode = 'P0002';
  end if;
  if p_treatment is not null and not exists (
    select 1 from public.treatments t where t.tenant_id = p_p.tenant_id and t.id = p_treatment
  ) then
    raise exception 'Tratamiento no encontrado' using errcode = 'P0002';
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- RPC
-- -----------------------------------------------------------------------------

-- Guardar el borrador: p_note NULL lo crea; si no, lo actualiza (solo su autor).
create or replace function public.save_evolution_note(
  p_patient uuid,
  p_content jsonb,
  p_note uuid default null,
  p_appointment uuid default null,
  p_treatment uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_p public.patients := private.require_note_writer(p_patient);
  v_me public.memberships := private.my_membership(v_p.tenant_id);
  v_n public.evolution_notes;
begin
  if not coalesce(private.valid_note_content(p_content), false) then
    raise exception 'Revisa la nota' using errcode = '22023';
  end if;
  perform private.check_note_links(v_p, p_appointment, p_treatment);

  if p_note is null then
    insert into public.evolution_notes (tenant_id, patient_id, appointment_id, treatment_id, content, author_member, author_user)
    values (v_p.tenant_id, v_p.id, p_appointment, p_treatment, p_content, v_me.id, (select auth.uid()))
    returning * into v_n;
  else
    select * into v_n from public.evolution_notes where id = p_note and patient_id = v_p.id for update;
    if v_n.id is null then
      raise exception 'Nota no encontrada' using errcode = 'P0002';
    end if;
    if v_n.author_member <> v_me.id then
      raise exception 'Solo quien escribió la nota la edita' using errcode = '42501';
    end if;
    if v_n.status <> 'draft' then
      raise exception 'Una nota firmada no se modifica: agrega una adenda' using errcode = '42501';
    end if;
    update public.evolution_notes
    set content = p_content, appointment_id = p_appointment, treatment_id = p_treatment, updated_at = clock_timestamp()
    where id = v_n.id
    returning * into v_n;
  end if;

  perform private.log_patient_access(v_p.tenant_id, v_p.id, 'history_update');
  perform private.write_audit(v_p.tenant_id, 'evolution_note.saved', 'patient', v_p.id::text, jsonb_build_object('note', v_n.id));
  return jsonb_build_object('id', v_n.id, 'attended_at', v_n.attended_at, 'updated_at', v_n.updated_at);
end;
$$;

-- Firmar: solo el autor; con procedimiento y evolución. Queda inmutable.
create or replace function public.sign_evolution_note(p_note uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_n public.evolution_notes := private.require_note_for_write(p_note);
  v_me public.memberships := private.my_membership(v_n.tenant_id);
  v_name text;
  v_license text;
  v_at timestamptz := clock_timestamp();
begin
  if v_n.author_member <> v_me.id then
    raise exception 'Solo quien escribió la nota la firma' using errcode = '42501';
  end if;
  if v_n.status <> 'draft' then
    raise exception 'Esa nota ya no es un borrador' using errcode = '22023';
  end if;
  if v_n.treatment_id is null and coalesce(char_length(btrim(v_n.content ->> 'procedimiento')), 0) = 0 then
    raise exception 'Escribe el procedimiento o elige un tratamiento' using errcode = '22023';
  end if;
  if coalesce(char_length(btrim(v_n.content ->> 'evolucion')), 0) = 0 then
    raise exception 'Escribe la evolución clínica' using errcode = '22023';
  end if;
  v_name := left(private.member_label(v_me.id), 160);
  select pr.professional_license into v_license from public.profiles pr where pr.id = v_me.user_id;

  update public.evolution_notes
  set status = 'signed', signed_at = v_at, signer_name = v_name, signer_license = v_license,
      content_sha256 = private.note_fingerprint(content, appointment_id, treatment_id, attended_at, v_name, v_license, v_at)
  where id = v_n.id
  returning * into v_n;

  perform private.log_patient_access(v_n.tenant_id, v_n.patient_id, 'history_update');
  perform private.write_audit(v_n.tenant_id, 'evolution_note.signed', 'patient', v_n.patient_id::text, jsonb_build_object('note', v_n.id));
  return jsonb_build_object('id', v_n.id, 'signed_at', v_n.signed_at, 'content_sha256', v_n.content_sha256);
end;
$$;

-- Descartar un borrador con motivo (solo su autor). Se queda en el historial.
create or replace function public.discard_evolution_note(p_note uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_n public.evolution_notes := private.require_note_for_write(p_note);
  v_me public.memberships := private.my_membership(v_n.tenant_id);
begin
  if v_n.author_member <> v_me.id then
    raise exception 'Solo quien escribió la nota la descarta' using errcode = '42501';
  end if;
  if v_n.status <> 'draft' then
    raise exception 'Una nota firmada no se descarta: agrega una adenda' using errcode = '42501';
  end if;
  if coalesce(char_length(btrim(p_reason)), 0) = 0 then
    raise exception 'Escribe por qué se descarta' using errcode = '22023';
  end if;
  update public.evolution_notes
  set status = 'voided', void_reason = left(btrim(p_reason), 300), voided_at = clock_timestamp()
  where id = v_n.id;
  perform private.log_patient_access(v_n.tenant_id, v_n.patient_id, 'history_update');
  perform private.write_audit(v_n.tenant_id, 'evolution_note.discarded', 'patient', v_n.patient_id::text, jsonb_build_object('note', v_n.id));
end;
$$;

-- Adenda sobre una nota firmada (cualquiera que escriba notas de ese paciente).
create or replace function public.add_evolution_addendum(p_note uuid, p_body text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_n public.evolution_notes := private.require_note_for_write(p_note);
  v_me public.memberships := private.my_membership(v_n.tenant_id);
  v_a public.evolution_note_addenda;
begin
  if v_n.status <> 'signed' then
    raise exception 'La adenda va sobre una nota firmada' using errcode = '22023';
  end if;
  if coalesce(char_length(btrim(p_body)), 0) not between 1 and 2000 then
    raise exception 'Escribe la adenda (hasta 2000 caracteres)' using errcode = '22023';
  end if;
  insert into public.evolution_note_addenda (tenant_id, note_id, body, author_member, author_user)
  values (v_n.tenant_id, v_n.id, btrim(p_body), v_me.id, (select auth.uid()))
  returning * into v_a;
  perform private.log_patient_access(v_n.tenant_id, v_n.patient_id, 'history_update');
  perform private.write_audit(v_n.tenant_id, 'evolution_note.addendum', 'patient', v_n.patient_id::text, jsonb_build_object('note', v_n.id));
  return jsonb_build_object('id', v_a.id, 'created_at', v_a.created_at);
end;
$$;

-- Notas del paciente, de la más reciente a la más vieja, de p_limit en p_limit (1–50).
-- p_before: el «next_before» de la página anterior. Los borradores descartados no se listan.
create or replace function public.evolution_notes(p_patient uuid, p_limit integer default 20, p_before bigint default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_p public.patients;
  v_me public.memberships;
  v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 50);
  v_rows public.evolution_notes[];
begin
  perform private.require_uid();
  select * into v_p from public.patients where id = p_patient;
  if v_p.id is null or not private.can_see_patient(v_p.tenant_id, v_p.primary_doctor_id) then
    raise exception 'Paciente no encontrado' using errcode = 'P0002';
  end if;
  if not private.can_see_notes(v_p.tenant_id) then
    raise exception 'Las notas de evolución las ven los doctores, la dueña y el pasante' using errcode = '42501';
  end if;
  v_me := private.my_membership(v_p.tenant_id);
  perform private.log_patient_access(v_p.tenant_id, v_p.id, 'history_view');

  select coalesce(array_agg(s.x order by (s.x).seq desc), '{}') into v_rows from (
    select e as x from public.evolution_notes e
    where e.tenant_id = v_p.tenant_id and e.patient_id = v_p.id and e.status <> 'voided'
      and (p_before is null or e.seq < p_before)
    order by e.seq desc limit v_limit + 1
  ) s;

  return jsonb_build_object(
    'can_write', private.can_mark_odontogram(v_p.tenant_id),
    'me', v_me.id,
    'next_before', case when cardinality(v_rows) > v_limit then v_rows[v_limit].seq end,
    'notes', coalesce((select jsonb_agg(jsonb_build_object(
        'id', n.id, 'seq', n.seq, 'status', n.status, 'content', n.content,
        'appointment_id', n.appointment_id,
        'appointment_starts_at', (select a.starts_at from public.appointments a where a.tenant_id = n.tenant_id and a.id = n.appointment_id),
        'treatment_id', n.treatment_id,
        'treatment_name', (select t.name from public.treatments t where t.tenant_id = n.tenant_id and t.id = n.treatment_id),
        'author_member', n.author_member, 'author', private.member_label(n.author_member),
        'attended_at', n.attended_at, 'updated_at', n.updated_at,
        'signed_at', n.signed_at, 'signer_name', n.signer_name, 'signer_license', n.signer_license,
        'content_sha256', n.content_sha256,
        'addenda', coalesce((select jsonb_agg(jsonb_build_object(
            'id', d.id, 'body', d.body, 'author', private.member_label(d.author_member), 'created_at', d.created_at)
            order by d.created_at, d.id)
          from public.evolution_note_addenda d where d.tenant_id = n.tenant_id and d.note_id = n.id), '[]'::jsonb))
        order by n.seq desc)
      from unnest(v_rows[1:v_limit]) n), '[]'::jsonb)
  );
end;
$$;

revoke all on function private.note_text(jsonb, integer) from public, anon, authenticated;
revoke all on function private.valid_note_content(jsonb) from public, anon, authenticated;
revoke all on function private.note_fingerprint(jsonb, uuid, uuid, timestamptz, text, text, timestamptz) from public, anon, authenticated;
revoke all on function private.evolution_note_guard() from public, anon, authenticated;
revoke all on function private.evolution_addendum_guard() from public, anon, authenticated;
revoke all on function private.can_see_notes(uuid) from public, anon, authenticated;
revoke all on function private.require_note_writer(uuid) from public, anon, authenticated;
revoke all on function private.require_note_for_write(uuid) from public, anon, authenticated;
revoke all on function private.check_note_links(public.patients, uuid, uuid) from public, anon, authenticated;
revoke all on function public.save_evolution_note(uuid, jsonb, uuid, uuid, uuid) from public, anon;
grant execute on function public.save_evolution_note(uuid, jsonb, uuid, uuid, uuid) to authenticated;
revoke all on function public.sign_evolution_note(uuid) from public, anon;
grant execute on function public.sign_evolution_note(uuid) to authenticated;
revoke all on function public.discard_evolution_note(uuid, text) from public, anon;
grant execute on function public.discard_evolution_note(uuid, text) to authenticated;
revoke all on function public.add_evolution_addendum(uuid, text) from public, anon;
grant execute on function public.add_evolution_addendum(uuid, text) to authenticated;
revoke all on function public.evolution_notes(uuid, integer, bigint) from public, anon;
grant execute on function public.evolution_notes(uuid, integer, bigint) to authenticated;
