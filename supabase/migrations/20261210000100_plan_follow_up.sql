-- =============================================================================
-- 0036 · Seguimiento del plan: realizado desde la nota y «Reabrir» (E3 · M7-B · HC-D2a)
--        — DATOS DE SALUD
--
-- Reglas (aprobadas por Diego el 2026-12-10; ver docs/decisiones.md):
--   * La nota de evolución lleva en su contenido («plan», hasta 64 ids sin repetir) las marcas
--     del plan del odontograma que se hicieron en esa atención. Al GUARDAR el borrador se
--     comprueba que cada una sea del paciente (P0002) y siga pendiente en el plan (22023);
--     el odontograma no cambia.
--   * Al FIRMAR la nota, esas marcas pasan a «realizado» (done) ligadas a la nota, con la
--     fecha de la firma y el doctor que firma. Si alguna ya no está pendiente, no se firma
--     (22023). La huella de la nota cubre la lista (va en el contenido).
--   * «Reabrir» (corrección de un realizado por error): lo hace quien marca el odontograma
--     (doctor tratante, colaborador con acceso, la dueña o el dueño y el pasante, de sus
--     pacientes), con motivo obligatorio (22023). Lo realizado NO se borra: queda «reabierto»
--     con quién, cuándo y por qué, y se agrega una marca pendiente igual (mismas piezas,
--     superficie y tratamiento, y en los mismos presupuestos vigentes). La nota firmada no
--     cambia. Solo se reabre lo realizado (22023).
--   * Transiciones de una marca: pendiente → anulada, pendiente → realizada (con una nota
--     FIRMADA del mismo paciente), realizada → reabierta. Nada más (42501).
--   * El odontograma muestra lo realizado como trabajo hecho desde su fecha (también en el
--     historial por fecha) y el historial dice cuándo y en qué nota se realizó o reabrió.
--   * Un presupuesto que ya tenía una marca que luego se realizó (o reabrió) se puede volver
--     a guardar con ella.
--   * Auditoría sin pieza, condición ni contenido clínico. El superadmin no ve datos clínicos.
-- Rollback: supabase/rollback/20261210000100_plan_follow_up.down.sql
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Columnas, reglas e índice
-- -----------------------------------------------------------------------------

alter table public.odontogram_entries
  add column done_at timestamptz,
  add column done_member uuid,
  add column reopen_reason text check (char_length(reopen_reason) <= 300),
  add column reopened_member uuid,
  add column reopened_at timestamptz;

-- Quita las reglas de estado de la 0028 (se reemplazan abajo).
do $$
declare
  r record;
  v_n integer := 0;
begin
  for r in
    select conname from pg_catalog.pg_constraint
    where conrelid = 'public.odontogram_entries'::regclass and contype = 'c'
      and (pg_catalog.pg_get_constraintdef(oid) like '%''active''::text, ''done''::text, ''voided''::text%'
           or pg_catalog.pg_get_constraintdef(oid) like '%(status <> ''done''::text) OR (layer = ''plan''::text)%')
  loop
    execute format('alter table public.odontogram_entries drop constraint %I', r.conname);
    v_n := v_n + 1;
  end loop;
  if v_n <> 2 then
    raise exception 'Se esperaban 2 reglas de estado del odontograma y hay %', v_n;
  end if;
end
$$;

alter table public.odontogram_entries
  add constraint odontogram_entries_status_check check (status in ('active', 'done', 'voided', 'reopened')),
  add constraint odontogram_entries_done_layer_check check (status not in ('done', 'reopened') or layer = 'plan'),
  -- Realizada (o reabierta después): con nota, fecha y doctor; pendiente o anulada, sin nada de eso.
  add constraint odontogram_entries_done_check check (
    (status in ('done', 'reopened')) = (done_at is not null)
    and (done_at is null) = (evolution_note_id is null)
    and (done_at is null) = (done_member is null)),
  add constraint odontogram_entries_reopen_check check (
    (status = 'reopened') = (reopened_at is not null)
    and (reopened_at is null) = (reopened_member is null)
    and (status <> 'reopened' or coalesce(char_length(btrim(reopen_reason)), 0) > 0)
    and (status = 'reopened' or reopen_reason is null)),
  add constraint odontogram_entries_note_fk foreign key (tenant_id, evolution_note_id) references public.evolution_notes (tenant_id, id),
  add constraint odontogram_entries_done_member_fk foreign key (tenant_id, done_member) references public.memberships (tenant_id, id),
  add constraint odontogram_entries_reopened_member_fk foreign key (tenant_id, reopened_member) references public.memberships (tenant_id, id);

create index odontogram_entries_note_idx on public.odontogram_entries (tenant_id, evolution_note_id) where evolution_note_id is not null;

-- Una marca no cambia: pendiente → anulada, pendiente → realizada (con una nota firmada del
-- mismo paciente) o realizada → reabierta. No se borra.
create or replace function private.odontogram_entry_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'El odontograma no se borra: anula la marca con motivo' using errcode = '42501';
  end if;
  if (new.tenant_id, new.patient_id, new.tooth, new.surface, new.condition, new.layer, new.treatment_id, new.recorded_by, new.recorded_member, new.recorded_at)
     is distinct from (old.tenant_id, old.patient_id, old.tooth, old.surface, old.condition, old.layer, old.treatment_id, old.recorded_by, old.recorded_member, old.recorded_at)
     or not ((old.status = 'active' and new.status in ('voided', 'done')) or (old.status = 'done' and new.status = 'reopened')) then
    raise exception 'Una marca del odontograma no se modifica' using errcode = '42501';
  end if;
  if new.status = 'done' and not exists (
    select 1 from public.evolution_notes n
    where n.tenant_id = new.tenant_id and n.id = new.evolution_note_id and n.patient_id = new.patient_id and n.status = 'signed'
  ) then
    raise exception 'Lo realizado va ligado a una nota firmada del paciente' using errcode = '42501';
  end if;
  if new.status = 'reopened' and (new.evolution_note_id, new.done_at, new.done_member)
     is distinct from (old.evolution_note_id, old.done_at, old.done_member) then
    raise exception 'Una marca del odontograma no se modifica' using errcode = '42501';
  end if;
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- Notas: contenido con «plan» y comprobación de las marcas
-- -----------------------------------------------------------------------------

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
             where k not in ('procedimiento', 'piezas', 'evolucion', 'vitales', 'diagnostico', 'pronostico', 'indicaciones', 'medicamentos', 'plan')) then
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

  -- 0036 · Plan del odontograma que esta nota marca como realizado (ids, sin repetir).
  if p ? 'plan' and jsonb_typeof(p -> 'plan') <> 'null' then
    if jsonb_typeof(p -> 'plan') <> 'array' or jsonb_array_length(p -> 'plan') > 64 then
      return false;
    end if;
    if exists (select 1 from jsonb_array_elements(p -> 'plan') x
               where jsonb_typeof(x) <> 'string' or (x #>> '{}') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') then
      return false;
    end if;
    if (select count(distinct value) from jsonb_array_elements(p -> 'plan')) <> jsonb_array_length(p -> 'plan') then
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

-- Las marcas de «plan» de la nota: del paciente (P0002) y pendientes en el plan (22023).
-- p_lock: al firmar, se bloquean para que nadie las cambie a la vez.
create or replace function private.check_note_plan(p_p public.patients, p_content jsonb, p_lock boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_e public.odontogram_entries;
begin
  for v_id in select (x #>> '{}')::uuid from jsonb_array_elements(coalesce(p_content -> 'plan', '[]'::jsonb)) x loop
    if p_lock then
      select * into v_e from public.odontogram_entries where id = v_id and tenant_id = p_p.tenant_id and patient_id = p_p.id for update;
    else
      select * into v_e from public.odontogram_entries where id = v_id and tenant_id = p_p.tenant_id and patient_id = p_p.id;
    end if;
    if v_e.id is null then
      raise exception 'Marca del plan no encontrada' using errcode = 'P0002';
    end if;
    if v_e.layer <> 'plan' or v_e.status <> 'active' then
      raise exception 'Parte del plan ya no está pendiente: actualiza la nota' using errcode = '22023';
    end if;
  end loop;
end;
$$;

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
  perform private.check_note_plan(v_p, p_content, false);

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

  -- 0036: el plan elegido pasa a «realizado» (sigue pendiente o no se firma).
  perform private.check_note_plan((select p from public.patients p where p.id = v_n.patient_id), v_n.content, true);
  update public.odontogram_entries
  set status = 'done', evolution_note_id = v_n.id, done_at = v_at, done_member = v_me.id
  where tenant_id = v_n.tenant_id and patient_id = v_n.patient_id
    and id in (select (x #>> '{}')::uuid from jsonb_array_elements(coalesce(v_n.content -> 'plan', '[]'::jsonb)) x);

  perform private.log_patient_access(v_n.tenant_id, v_n.patient_id, 'history_update');
  perform private.write_audit(v_n.tenant_id, 'evolution_note.signed', 'patient', v_n.patient_id::text, jsonb_build_object('note', v_n.id));
  return jsonb_build_object('id', v_n.id, 'signed_at', v_n.signed_at, 'content_sha256', v_n.content_sha256);
end;
$$;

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
    -- 0036: plan pendiente (lo vigente del plan del odontograma), para elegir en la nota.
    'plan_pending', coalesce((select jsonb_agg(jsonb_build_object(
        'id', c.id, 'tooth', c.tooth, 'surface', c.surface, 'condition', c.condition, 'treatment_id', c.treatment_id,
        'treatment_name', (select t.name from public.treatments t where t.tenant_id = c.tenant_id and t.id = c.treatment_id))
        order by c.tooth, c.surface nulls first)
      from (select distinct on (e.tooth, coalesce(e.surface, '-')) e.* from public.odontogram_entries e
            where e.tenant_id = v_p.tenant_id and e.patient_id = v_p.id and e.layer = 'plan' and e.status = 'active'
            order by e.tooth, coalesce(e.surface, '-'), e.seq desc) c), '[]'::jsonb),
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
        -- 0036: lo que esta nota marcó como realizado (y si se reabrió, quién, cuándo y por qué).
        'plan_done', coalesce((select jsonb_agg(jsonb_build_object(
            'id', o.id, 'tooth', o.tooth, 'surface', o.surface, 'condition', o.condition,
            'treatment_name', (select t.name from public.treatments t where t.tenant_id = o.tenant_id and t.id = o.treatment_id),
            'status', o.status, 'reopened_at', o.reopened_at, 'reopened_by', private.member_label(o.reopened_member),
            'reopen_reason', o.reopen_reason)
            order by o.tooth, o.surface nulls first)
          from public.odontogram_entries o where o.tenant_id = n.tenant_id and o.evolution_note_id = n.id), '[]'::jsonb),
        'addenda', coalesce((select jsonb_agg(jsonb_build_object(
            'id', d.id, 'body', d.body, 'author', private.member_label(d.author_member), 'created_at', d.created_at)
            order by d.created_at, d.id)
          from public.evolution_note_addenda d where d.tenant_id = n.tenant_id and d.note_id = n.id), '[]'::jsonb))
        order by n.seq desc)
      from unnest(v_rows[1:v_limit]) n), '[]'::jsonb)
  );
end;
$$;

-- -----------------------------------------------------------------------------
-- Reabrir lo realizado
-- -----------------------------------------------------------------------------

-- Regresa a pendiente una marca realizada (con motivo). Devuelve el id de la marca nueva.
create or replace function public.reopen_odontogram_entry(p_entry uuid, p_reason text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_e public.odontogram_entries;
  v_p public.patients;
  v_me public.memberships;
  v_new uuid;
begin
  perform private.require_uid();
  select * into v_e from public.odontogram_entries where id = p_entry for update;
  if v_e.id is null then
    raise exception 'Marca no encontrada' using errcode = 'P0002';
  end if;
  v_p := private.require_patient_writer(v_e.patient_id);
  if not private.can_mark_odontogram(v_p.tenant_id) then
    raise exception 'Solo los doctores, la dueña o el pasante marcan el odontograma' using errcode = '42501';
  end if;
  if coalesce(char_length(btrim(p_reason)), 0) = 0 then
    raise exception 'Escribe por qué se reabre' using errcode = '22023';
  end if;
  if v_e.status <> 'done' then
    raise exception 'Solo se reabre lo realizado' using errcode = '22023';
  end if;
  v_me := private.my_membership(v_p.tenant_id);

  update public.odontogram_entries
  set status = 'reopened', reopen_reason = left(btrim(p_reason), 300), reopened_member = v_me.id, reopened_at = clock_timestamp()
  where id = v_e.id;

  insert into public.odontogram_entries (tenant_id, patient_id, tooth, surface, condition, layer, treatment_id, recorded_by, recorded_member)
  values (v_e.tenant_id, v_e.patient_id, v_e.tooth, v_e.surface, v_e.condition, 'plan', v_e.treatment_id, (select auth.uid()), v_me.id)
  returning id into v_new;

  -- Sigue en los mismos presupuestos vigentes (así no se cobra dos veces).
  insert into public.quote_plan_entries (tenant_id, quote_id, quote_item_id, entry_id)
  select l.tenant_id, l.quote_id, l.quote_item_id, v_new
  from public.quote_plan_entries l join public.quotes q on q.id = l.quote_id
  where l.entry_id = v_e.id and q.status <> 'perdido';

  perform private.log_patient_access(v_p.tenant_id, v_p.id, 'history_update');
  perform private.write_audit(v_p.tenant_id, 'odontogram.reopened', 'patient', v_p.id::text);
  return v_new;
end;
$$;

-- -----------------------------------------------------------------------------
-- Odontograma y presupuestos
-- -----------------------------------------------------------------------------

create or replace function public.odontogram(p_patient uuid, p_at timestamptz default null, p_tz text default 'America/Mexico_City')
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_p public.patients;
  v_until timestamptz := coalesce(p_at, 'infinity'::timestamptz);
begin
  perform private.require_uid();
  select * into v_p from public.patients where id = p_patient;
  if v_p.id is null or not private.can_see_patient(v_p.tenant_id, v_p.primary_doctor_id) then
    raise exception 'Paciente no encontrado' using errcode = 'P0002';
  end if;
  if p_tz is null or not exists (select 1 from pg_catalog.pg_timezone_names where name = p_tz) then
    raise exception 'Zona horaria no válida' using errcode = '22023';
  end if;
  perform private.log_patient_access(v_p.tenant_id, v_p.id, 'history_view');
  return (
    with st as (
      -- Estado de cada marca en v_until (0036): pendiente, realizada o fuera (anulada,
      -- reabierta o registrada después).
      select e.*, case
          when e.recorded_at >= v_until then null
          when e.status = 'voided' and e.voided_at < v_until then null
          when e.status = 'reopened' and e.reopened_at < v_until then null
          when e.done_at is not null and e.done_at < v_until then 'done'
          else 'active' end as st
      from public.odontogram_entries e
      where e.patient_id = v_p.id
    ),
    active as (
      -- Lo realizado cuenta como trabajo existente (capa de hallazgos) desde su fecha.
      select s.*, case when s.st = 'done' then 'finding' else s.layer end as slot,
             case when s.st = 'done' then s.done_at else s.recorded_at end as eff
      from st s where s.st is not null
    ),
    -- «Sano» deja atrás los hallazgos anteriores de la pieza.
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
      where patient_id = v_p.id and recorded_at < v_until
      order by tooth, seq desc
    ),
    changes as (
      select recorded_at as at from public.odontogram_entries where patient_id = v_p.id
      union all
      select voided_at from public.odontogram_entries where patient_id = v_p.id and voided_at is not null
      union all
      select done_at from public.odontogram_entries where patient_id = v_p.id and done_at is not null
      union all
      select reopened_at from public.odontogram_entries where patient_id = v_p.id and reopened_at is not null
      union all
      select recorded_at from public.perio_entries where patient_id = v_p.id
    ),
    days as (
      select distinct (at at time zone p_tz)::date as day from changes
    )
    select jsonb_build_object(
      'can_mark', private.can_mark_odontogram(v_p.tenant_id),
      'as_of', p_at,
      'current', coalesce((select jsonb_agg(jsonb_build_object(
          'id', c.id, 'tooth', c.tooth, 'surface', c.surface, 'condition', c.condition, 'layer', c.layer,
          'treatment_id', c.treatment_id, 'recorded_at', c.recorded_at, 'recorded_by', private.member_label(c.recorded_member),
          'status', c.st, 'done_at', case when c.st = 'done' then c.done_at end,
          'done_by', case when c.st = 'done' then private.member_label(c.done_member) end,
          'note_id', case when c.st = 'done' then c.evolution_note_id end,
          'quote', case when p_at is null and c.st = 'active' then
                    (select jsonb_build_object('id', q.id, 'folio', q.folio)
                     from public.quote_plan_entries l join public.quotes q on q.id = l.quote_id
                     where l.entry_id = c.id and q.status <> 'perdido'
                     order by q.created_at desc limit 1) end)
          order by c.tooth, c.layer, c.surface) from cur c where c.condition <> 'sano'), '[]'::jsonb),
      'log', coalesce((select jsonb_agg(jsonb_build_object(
          'id', l.id, 'tooth', l.tooth, 'surface', l.surface, 'condition', l.condition, 'layer', l.layer, 'status', l.status,
          'recorded_at', l.recorded_at, 'recorded_by', private.member_label(l.recorded_member),
          'voided_at', l.voided_at, 'voided_by', private.member_label(l.voided_member), 'void_reason', l.void_reason,
          'done_at', l.done_at, 'done_by', private.member_label(l.done_member), 'note_id', l.evolution_note_id,
          'reopened_at', l.reopened_at, 'reopened_by', private.member_label(l.reopened_member), 'reopen_reason', l.reopen_reason)
          order by l.seq desc)
        from (select * from public.odontogram_entries where patient_id = v_p.id and recorded_at < v_until order by seq desc limit 500) l), '[]'::jsonb),
      'perio', coalesce((select jsonb_agg(jsonb_build_object(
          'tooth', x.tooth, 'probing_max_mm', x.probing_max_mm, 'bleeding', x.bleeding, 'mobility', x.mobility,
          'recorded_at', x.recorded_at, 'recorded_by', private.member_label(x.recorded_member))
          order by x.tooth) from perio x), '[]'::jsonb),
      'perio_log', coalesce((select jsonb_agg(jsonb_build_object(
          'id', x.id, 'tooth', x.tooth, 'probing_max_mm', x.probing_max_mm, 'bleeding', x.bleeding, 'mobility', x.mobility,
          'recorded_at', x.recorded_at, 'recorded_by', private.member_label(x.recorded_member))
          order by x.seq desc)
        from (select * from public.perio_entries where patient_id = v_p.id and recorded_at < v_until order by seq desc limit 500) x), '[]'::jsonb),
      -- Días con cambios, del más reciente al más antiguo (el último es el inicial).
      'days', coalesce((select jsonb_agg(to_char(d.day, 'YYYY-MM-DD') order by d.day desc)
        from (select day from days order by day desc limit 366) d), '[]'::jsonb),
      -- Día del odontograma inicial (aunque haya más de 366 días con cambios).
      'first_day', (select to_char(min(day), 'YYYY-MM-DD') from days)
    )
  );
end;
$$;

create or replace function public.save_quote(
  p_quote uuid,
  p_patient uuid,
  p_doctor uuid,
  p_items jsonb,
  p_title text default '',
  p_down_payment numeric default 0,
  p_installments integer default 0,
  p_valid_until date default null,
  p_notes text default null,
  p_attended_by uuid default null
)
returns public.quotes
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_p public.patients;
  v_me public.memberships;
  v_q public.quotes;
  v_before uuid;
  v_fixed uuid;
  v_doctor uuid;
  v_attended uuid;
  v_item jsonb;
  v_pos integer := 0;
  v_total numeric(12, 2);
  v_item_id uuid;
  v_entry uuid;
  v_seen uuid[] := '{}';
  v_e public.odontogram_entries;
  v_prev uuid[] := '{}';
begin
  perform private.require_uid();
  if p_quote is not null then
    v_q := private.require_quote_writer(p_quote);
    if v_q.status not in ('borrador', 'presentado', 'en_duda') then
      raise exception 'Un presupuesto aceptado ya no se edita' using errcode = '22023';
    end if;
    if v_q.patient_id <> p_patient then
      raise exception 'No se cambia el paciente de un presupuesto' using errcode = '22023';
    end if;
  end if;
  v_before := v_q.doctor_id;
  -- 0036: marcas que ya estaban en este presupuesto (pueden estar realizadas o reabiertas).
  if p_quote is not null then
    select coalesce(array_agg(l.entry_id), '{}') into v_prev from public.quote_plan_entries l where l.quote_id = p_quote;
  end if;

  select * into v_p from public.patients where id = p_patient;
  if v_p.id is null or not private.can_see_patient(v_p.tenant_id, v_p.primary_doctor_id) then
    raise exception 'Paciente no encontrado' using errcode = 'P0002';
  end if;
  if not private.can_write(v_p.tenant_id, array['owner', 'admin', 'reception', 'doctor', 'doctor_collab']::public.tenant_role[]) then
    raise exception 'No tienes permiso para hacer presupuestos' using errcode = '42501';
  end if;
  v_me := private.my_membership(v_p.tenant_id);

  -- Doctor: el del presupuesto (al editar) o el tratante del paciente; la gerencia puede
  -- poner a otro; un doctor queda él mismo.
  v_fixed := case when p_quote is not null then coalesce(v_q.doctor_id, v_p.primary_doctor_id) else v_p.primary_doctor_id end;
  if v_me.role in ('doctor', 'doctor_collab') then
    v_doctor := coalesce(v_fixed, v_me.id);
  elsif v_me.role in ('owner', 'admin') then
    v_doctor := coalesce(p_doctor, v_fixed);
  else
    v_doctor := coalesce(v_fixed, p_doctor);
  end if;
  if not private.valid_doctor(v_p.tenant_id, v_doctor) then
    raise exception 'El doctor no es parte del equipo' using errcode = '22023';
  end if;

  -- Atendió: quien se indique del equipo; si no, el que ya tenía o quien captura.
  v_attended := coalesce(p_attended_by, v_q.attended_by, v_me.id);
  if not private.valid_member(v_p.tenant_id, v_attended) then
    raise exception 'Quien atendió no es parte del equipo' using errcode = '22023';
  end if;

  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 50 then
    raise exception 'Agrega al menos un tratamiento' using errcode = '22023';
  end if;

  select coalesce(sum(round((i ->> 'quantity')::integer * (i ->> 'unit_price')::numeric, 2)), 0) into v_total
  from jsonb_array_elements(p_items) i;
  if v_total < 0 then
    raise exception 'El total no puede ser negativo' using errcode = '22023';
  end if;
  if coalesce(p_installments, 0) > 0 and (coalesce(p_down_payment, 0) < 0 or p_down_payment > v_total) then
    raise exception 'El anticipo no puede ser mayor al total' using errcode = '22023';
  end if;

  if p_quote is null then
    update public.tenants set quote_seq = quote_seq + 1 where id = v_p.tenant_id returning quote_seq into v_pos;
    insert into public.quotes (tenant_id, folio, patient_id, doctor_id, attended_by, title, total, down_payment, installments, valid_until, notes, created_by)
    values (v_p.tenant_id, v_pos, v_p.id, v_doctor, v_attended, btrim(coalesce(p_title, '')), v_total,
      case when coalesce(p_installments, 0) > 0 then coalesce(p_down_payment, 0) else 0 end,
      coalesce(p_installments, 0), coalesce(p_valid_until, current_date + 30), nullif(btrim(p_notes), ''), (select auth.uid()))
    returning * into v_q;
  else
    update public.quotes set
      doctor_id = v_doctor,
      attended_by = v_attended,
      title = btrim(coalesce(p_title, '')),
      total = v_total,
      down_payment = case when coalesce(p_installments, 0) > 0 then coalesce(p_down_payment, 0) else 0 end,
      installments = coalesce(p_installments, 0),
      valid_until = coalesce(p_valid_until, valid_until),
      notes = nullif(btrim(p_notes), '')
    where id = p_quote
    returning * into v_q;
    delete from public.quote_items where quote_id = v_q.id;
  end if;

  v_pos := 0;
  for v_item in select value from jsonb_array_elements(p_items) loop
    if nullif(v_item ->> 'treatment_id', '') is not null and not exists (
      select 1 from public.treatments t where t.id = (v_item ->> 'treatment_id')::uuid and t.tenant_id = v_q.tenant_id
    ) then
      raise exception 'Tratamiento no encontrado' using errcode = 'P0002';
    end if;
    insert into public.quote_items (tenant_id, quote_id, position, treatment_id, concept, note, quantity, unit_price)
    values (v_q.tenant_id, v_q.id, v_pos, nullif(v_item ->> 'treatment_id', '')::uuid, btrim(v_item ->> 'concept'),
      btrim(coalesce(v_item ->> 'note', '')), (v_item ->> 'quantity')::integer, (v_item ->> 'unit_price')::numeric)
    returning id into v_item_id;

    -- Marcas del plan de esta partida (0029): del mismo paciente, de plan, activas, sin
    -- repetirse y que no estén en otro presupuesto vigente (no perdido).
    if v_item ? 'plan_entries' and jsonb_typeof(v_item -> 'plan_entries') is distinct from 'null' then
      if jsonb_typeof(v_item -> 'plan_entries') <> 'array' or jsonb_array_length(v_item -> 'plan_entries') > 64 then
        raise exception 'Marcas del plan inválidas' using errcode = '22023';
      end if;
      for v_entry in select (x #>> '{}')::uuid from jsonb_array_elements(v_item -> 'plan_entries') x loop
        select * into v_e from public.odontogram_entries
        where id = v_entry and tenant_id = v_q.tenant_id and patient_id = v_q.patient_id
        for update;
        if v_e.id is null then
          raise exception 'Marca del plan no encontrada' using errcode = 'P0002';
        end if;
        if v_e.layer <> 'plan' or v_entry = any (v_seen)
           or (v_e.status <> 'active' and not (v_e.status in ('done', 'reopened') and v_entry = any (v_prev))) then
          raise exception 'La marca ya no está en el plan' using errcode = '22023';
        end if;
        if exists (
          select 1 from public.quote_plan_entries l join public.quotes q on q.id = l.quote_id
          where l.entry_id = v_entry and l.quote_id <> v_q.id and q.status <> 'perdido'
        ) then
          raise exception 'Parte del plan ya está en otro presupuesto' using errcode = '22023';
        end if;
        insert into public.quote_plan_entries (tenant_id, quote_id, quote_item_id, entry_id)
        values (v_q.tenant_id, v_q.id, v_item_id, v_entry);
        v_seen := v_seen || v_entry;
      end loop;
    end if;
    v_pos := v_pos + 1;
  end loop;

  -- Paciente sin tratante: el doctor del presupuesto queda como su tratante.
  if v_p.primary_doctor_id is null and v_doctor is not null then
    update public.patients set primary_doctor_id = v_doctor where id = v_p.id;
    perform private.log_patient_access(v_p.tenant_id, v_p.id, 'update');
  end if;

  -- La gerencia puso a otro doctor que no es el tratante: queda en la auditoría.
  if v_p.primary_doctor_id is not null and v_doctor is distinct from v_p.primary_doctor_id
     and (p_quote is null or v_doctor is distinct from v_before) then
    perform private.write_audit(v_q.tenant_id, 'quote.doctor_override', 'quote', v_q.id::text);
  end if;

  perform private.write_audit(v_q.tenant_id, case when p_quote is null then 'quote.created' else 'quote.updated' end, 'quote', v_q.id::text);
  return v_q;
end;
$$;

revoke all on function private.check_note_plan(public.patients, jsonb, boolean) from public, anon, authenticated;
revoke all on function public.reopen_odontogram_entry(uuid, text) from public, anon;
grant execute on function public.reopen_odontogram_entry(uuid, text) to authenticated;
