-- =============================================================================
-- 0028 · Odontograma: hallazgos y plan (E3 · M7-B · HC-C1)
--
-- Reglas (aprobadas por Diego el 2026-11-30; ver docs/odontograma.md y docs/decisiones.md):
--   * REGISTRO DE EVENTOS: una marca nunca se sobrescribe ni se borra. Se agrega otra o se
--     ANULA con motivo (void_odontogram_entry). Lo vigente es, por pieza y capa, la última
--     marca activa de cada superficie y de la pieza completa; «sano» (hallazgo de pieza
--     completa) deja atrás los hallazgos anteriores de esa pieza.
--   * Piezas FDI válidas (permanentes 11–48 y temporales 51–85). Superficies: O u I al
--     centro (I en incisivos y caninos, x1–x3; O en premolares y molares), M, D, V y P
--     (superiores) o L (inferiores). Catálogo fijo (O1), 12 condiciones: caries, fractura,
--     resina, amalgama, sellador (por superficie); ausente, extracción, endodoncia, corona,
--     implante, prótesis y sano (pieza completa). «Sano» solo como hallazgo.
--   * Capas: hallazgo (finding) o plan. treatment_id solo en el plan (precio del catálogo
--     M10, se usa en HC-C2). Estado: active, done (lo marca la nota de evolución en HC-D) o
--     voided.
--   * Marcan el doctor tratante, un colaborador con acceso, la dueña o el dueño y el pasante
--     (de sus pacientes). Recepción y administración solo ven (42501). Cada marca guarda
--     quién y cuándo.
--   * Anular exige motivo (22023 sin él) y solo una marca activa.
--   * Lectura SOLO por RPC (odontogram), sin acceso directo a la tabla; abrirlo queda en la
--     bitácora del paciente (history_view). Escribir, como history_update.
--   * El superadmin no ve datos clínicos. Auditoría sin pieza ni condición.
-- Rollback: supabase/rollback/20261130000300_odontogram.down.sql
-- =============================================================================

create or replace function private.valid_fdi(p_tooth smallint)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_tooth is not null and (
    (p_tooth / 10 between 1 and 4 and p_tooth % 10 between 1 and 8)
    or (p_tooth / 10 between 5 and 8 and p_tooth % 10 between 1 and 5));
$$;

-- ¿Esa superficie existe en esa pieza?
create or replace function private.valid_surface(p_tooth smallint, p_surface text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case
    when p_surface is null then true
    when p_surface in ('M', 'D', 'V') then true
    when p_surface = 'I' then p_tooth % 10 <= 3
    when p_surface = 'O' then p_tooth % 10 >= 4
    when p_surface = 'P' then (p_tooth / 10) in (1, 2, 5, 6)
    when p_surface = 'L' then (p_tooth / 10) in (3, 4, 7, 8)
    else false end;
$$;

create table public.odontogram_entries (
  id uuid primary key default gen_random_uuid(),
  -- Orden de registro sin empates (varias marcas pueden caer en el mismo instante).
  seq bigint generated always as identity,
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  patient_id uuid not null,
  tooth smallint not null check (private.valid_fdi(tooth)),
  surface text check (surface in ('O', 'I', 'M', 'D', 'V', 'L', 'P')),
  condition text not null check (condition in ('caries', 'fractura', 'resina', 'amalgama', 'sellador',
    'ausente', 'extraccion', 'endodoncia', 'corona', 'implante', 'protesis', 'sano')),
  layer text not null check (layer in ('finding', 'plan')),
  status text not null default 'active' check (status in ('active', 'done', 'voided')),
  treatment_id uuid,
  evolution_note_id uuid,
  recorded_by uuid references auth.users (id) on delete set null,
  recorded_member uuid,
  recorded_at timestamptz not null default clock_timestamp(),
  void_reason text check (char_length(void_reason) <= 300),
  voided_member uuid,
  voided_at timestamptz,
  unique (tenant_id, id),
  foreign key (tenant_id, patient_id) references public.patients (tenant_id, id) on delete cascade,
  foreign key (tenant_id, treatment_id) references public.treatments (tenant_id, id),
  foreign key (tenant_id, recorded_member) references public.memberships (tenant_id, id),
  foreign key (tenant_id, voided_member) references public.memberships (tenant_id, id),
  check (private.valid_surface(tooth, surface)),
  -- Por superficie o pieza completa según la condición.
  check ((condition in ('caries', 'fractura', 'resina', 'amalgama', 'sellador')) = (surface is not null)),
  check (condition <> 'sano' or layer = 'finding'),
  check (treatment_id is null or layer = 'plan'),
  check (status <> 'done' or layer = 'plan'),
  check ((status = 'voided') = (voided_at is not null)),
  check (status <> 'voided' or coalesce(char_length(btrim(void_reason)), 0) > 0)
);
create index odontogram_entries_patient_idx on public.odontogram_entries (tenant_id, patient_id, seq desc);

-- Sin acceso directo: se lee y se escribe solo por RPC (queda en la bitácora).
alter table public.odontogram_entries enable row level security;
revoke all on public.odontogram_entries from anon, authenticated;

-- Una marca no cambia: solo pasa de activa a anulada (o a realizada, en HC-D). No se borra.
create or replace function private.odontogram_entry_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'El odontograma no se borra: anula la marca con motivo' using errcode = '42501';
  end if;
  if old.status <> 'active' or new.status not in ('voided', 'done')
     or (new.tenant_id, new.patient_id, new.tooth, new.surface, new.condition, new.layer, new.treatment_id, new.recorded_by, new.recorded_member, new.recorded_at)
        is distinct from (old.tenant_id, old.patient_id, old.tooth, old.surface, old.condition, old.layer, old.treatment_id, old.recorded_by, old.recorded_member, old.recorded_at) then
    raise exception 'Una marca del odontograma no se modifica' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger odontogram_entries_guard
  before update or delete on public.odontogram_entries
  for each row execute function private.odontogram_entry_guard();

-- ¿Puede marcar? Doctor tratante, colaborador, la dueña y el pasante (con acceso al paciente).
create or replace function private.can_mark_odontogram(p_tenant uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.can_write(p_tenant, array['owner', 'doctor', 'doctor_collab', 'doctor_intern']::public.tenant_role[]);
$$;

-- -----------------------------------------------------------------------------
-- RPC
-- -----------------------------------------------------------------------------

-- Registrar marcas (lote de 1 a 64): [{ tooth, surface?, condition, layer, treatment_id? }].
create or replace function public.record_odontogram_entries(p_patient uuid, p_entries jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_p public.patients := private.require_patient_writer(p_patient);
  v_me public.memberships := private.my_membership(v_p.tenant_id);
  v_e jsonb;
  v_n integer := 0;
begin
  if not private.can_mark_odontogram(v_p.tenant_id) then
    raise exception 'Solo los doctores, la dueña o el pasante marcan el odontograma' using errcode = '42501';
  end if;
  if jsonb_typeof(p_entries) is distinct from 'array' or jsonb_array_length(p_entries) not between 1 and 64 then
    raise exception 'Revisa las marcas' using errcode = '22023';
  end if;
  for v_e in select value from jsonb_array_elements(p_entries) loop
    if jsonb_typeof(v_e) <> 'object' or (v_e ->> 'tooth') !~ '^[0-9]{2}$' then
      raise exception 'Revisa las marcas' using errcode = '22023';
    end if;
    if nullif(v_e ->> 'treatment_id', '') is not null and not exists (
      select 1 from public.treatments t where t.tenant_id = v_p.tenant_id and t.id = (v_e ->> 'treatment_id')::uuid
    ) then
      raise exception 'Tratamiento no encontrado' using errcode = 'P0002';
    end if;
    begin
      insert into public.odontogram_entries (tenant_id, patient_id, tooth, surface, condition, layer, treatment_id, recorded_by, recorded_member)
      values (v_p.tenant_id, v_p.id, (v_e ->> 'tooth')::smallint, nullif(v_e ->> 'surface', ''), v_e ->> 'condition', v_e ->> 'layer',
        nullif(v_e ->> 'treatment_id', '')::uuid, (select auth.uid()), v_me.id);
    exception when check_violation or not_null_violation or invalid_text_representation then
      raise exception 'Revisa las marcas' using errcode = '22023';
    end;
    v_n := v_n + 1;
  end loop;
  perform private.log_patient_access(v_p.tenant_id, v_p.id, 'history_update');
  perform private.write_audit(v_p.tenant_id, 'odontogram.updated', 'patient', v_p.id::text, jsonb_build_object('marks', v_n));
  return v_n;
end;
$$;

-- Anular una marca con motivo (queda en el historial).
create or replace function public.void_odontogram_entry(p_entry uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_e public.odontogram_entries;
  v_p public.patients;
begin
  perform private.require_uid();
  select * into v_e from public.odontogram_entries where id = p_entry;
  if v_e.id is null then
    raise exception 'Marca no encontrada' using errcode = 'P0002';
  end if;
  v_p := private.require_patient_writer(v_e.patient_id);
  if not private.can_mark_odontogram(v_p.tenant_id) then
    raise exception 'Solo los doctores, la dueña o el pasante marcan el odontograma' using errcode = '42501';
  end if;
  if coalesce(char_length(btrim(p_reason)), 0) = 0 then
    raise exception 'Escribe por qué se quita' using errcode = '22023';
  end if;
  if v_e.status <> 'active' then
    raise exception 'Esa marca ya no está vigente' using errcode = '22023';
  end if;
  update public.odontogram_entries
  set status = 'voided', void_reason = left(btrim(p_reason), 300), voided_member = (private.my_membership(v_p.tenant_id)).id, voided_at = now()
  where id = v_e.id;
  perform private.log_patient_access(v_p.tenant_id, v_p.id, 'history_update');
  perform private.write_audit(v_p.tenant_id, 'odontogram.updated', 'patient', v_p.id::text, jsonb_build_object('marks', -1));
end;
$$;

-- Leer el odontograma: lo vigente y el historial (hasta 500 eventos). Queda en la bitácora.
create or replace function public.odontogram(p_patient uuid)
returns jsonb
language plpgsql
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
  perform private.log_patient_access(v_p.tenant_id, v_p.id, 'history_view');
  return (
    with active as (
      select e.* from public.odontogram_entries e
      where e.patient_id = v_p.id and e.status = 'active'
    ),
    -- «Sano» deja atrás los hallazgos anteriores de la pieza.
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
    )
    select jsonb_build_object(
      'can_mark', private.can_mark_odontogram(v_p.tenant_id),
      'current', coalesce((select jsonb_agg(jsonb_build_object(
          'id', c.id, 'tooth', c.tooth, 'surface', c.surface, 'condition', c.condition, 'layer', c.layer,
          'treatment_id', c.treatment_id, 'recorded_at', c.recorded_at, 'recorded_by', private.member_label(c.recorded_member))
          order by c.tooth, c.layer, c.surface) from cur c where c.condition <> 'sano'), '[]'::jsonb),
      'log', coalesce((select jsonb_agg(jsonb_build_object(
          'id', l.id, 'tooth', l.tooth, 'surface', l.surface, 'condition', l.condition, 'layer', l.layer, 'status', l.status,
          'recorded_at', l.recorded_at, 'recorded_by', private.member_label(l.recorded_member),
          'voided_at', l.voided_at, 'voided_by', private.member_label(l.voided_member), 'void_reason', l.void_reason)
          order by l.seq desc)
        from (select * from public.odontogram_entries where patient_id = v_p.id order by seq desc limit 500) l), '[]'::jsonb)
    )
  );
end;
$$;

revoke all on function private.valid_fdi(smallint) from public, anon, authenticated;
revoke all on function private.valid_surface(smallint, text) from public, anon, authenticated;
revoke all on function private.odontogram_entry_guard() from public, anon, authenticated;
revoke all on function private.can_mark_odontogram(uuid) from public, anon, authenticated;
revoke all on function public.record_odontogram_entries(uuid, jsonb) from public, anon;
grant execute on function public.record_odontogram_entries(uuid, jsonb) to authenticated;
revoke all on function public.void_odontogram_entry(uuid, text) from public, anon;
grant execute on function public.void_odontogram_entry(uuid, text) to authenticated;
revoke all on function public.odontogram(uuid) from public, anon;
grant execute on function public.odontogram(uuid) to authenticated;
