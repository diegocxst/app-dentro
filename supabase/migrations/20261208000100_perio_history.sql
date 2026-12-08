-- =============================================================================
-- 0030 · Periodonto simplificado e historial por fecha (E3 · M7-B · HC-C2b)
--
-- Reglas (aprobadas por Diego el 2026-12-08; ver docs/decisiones.md y docs/odontograma.md):
--   * PERIODONTO SIMPLIFICADO (D2): por pieza FDI, sondaje máximo (0–15 mm), movilidad
--     (0–3, se muestra 0–III) y sangrado al sondaje (sí/no). El completo de 6 puntos es Fase 2.
--   * CADA CAPTURA ES UNA VERSIÓN: perio_entries nunca se modifica ni se borra (42501). Lo
--     vigente de una pieza es su última captura. Se captura en lote (1 a 52 piezas, sin
--     repetir pieza) desde el panel de la pieza o la tabla rápida.
--   * Capturan los mismos que marcan el odontograma (doctor tratante, colaborador con
--     acceso, la dueña o el dueño y el pasante, de sus pacientes). Recepción y
--     administración solo ven (42501). Cada captura guarda quién y cuándo.
--   * HISTORIAL POR FECHA (automático): odontogram(p_patient, p_at, p_tz) devuelve el
--     odontograma y el periodonto como estaban antes de p_at (una marca quitada después de
--     p_at sí aparece) y la lista de días con cambios en la zona horaria p_tz; el más antiguo
--     es el odontograma inicial (NOM-013 9.2.2.8–9). Sin p_at, lo de hoy con los folios de
--     presupuesto (0029); con p_at no se dicen presupuestos.
--   * Lectura y escritura SOLO por RPC, sin acceso directo a la tabla; queda en la bitácora
--     del paciente (history_view / history_update). Auditoría sin pieza ni valores. El
--     superadmin no ve datos clínicos.
-- Rollback: supabase/rollback/20261208000100_perio_history.down.sql
-- =============================================================================

create table public.perio_entries (
  id uuid primary key default gen_random_uuid(),
  -- Orden de registro sin empates.
  seq bigint generated always as identity,
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  patient_id uuid not null,
  tooth smallint not null check (private.valid_fdi(tooth)),
  probing_max_mm smallint not null check (probing_max_mm between 0 and 15),
  bleeding boolean not null,
  mobility smallint not null check (mobility between 0 and 3),
  recorded_by uuid references auth.users (id) on delete set null,
  recorded_member uuid,
  recorded_at timestamptz not null default clock_timestamp(),
  unique (tenant_id, id),
  foreign key (tenant_id, patient_id) references public.patients (tenant_id, id) on delete cascade,
  foreign key (tenant_id, recorded_member) references public.memberships (tenant_id, id)
);
create index perio_entries_patient_idx on public.perio_entries (tenant_id, patient_id, seq desc);

-- Sin acceso directo: se lee y se escribe solo por RPC (queda en la bitácora).
alter table public.perio_entries enable row level security;
revoke all on public.perio_entries from public, anon, authenticated;

-- Una captura no cambia ni se borra: para corregir se captura otra vez.
create or replace function private.perio_entry_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'El periodonto no se modifica ni se borra: captura otra vez' using errcode = '42501';
end;
$$;
create trigger perio_entries_guard
  before update or delete on public.perio_entries
  for each row execute function private.perio_entry_guard();

-- -----------------------------------------------------------------------------
-- RPC
-- -----------------------------------------------------------------------------

-- Capturar el periodonto (lote de 1 a 52): [{ tooth, probing_max_mm, bleeding, mobility }].
create or replace function public.record_perio_entries(p_patient uuid, p_entries jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_p public.patients := private.require_patient_writer(p_patient);
  v_me public.memberships := private.my_membership(v_p.tenant_id);
  v_e jsonb;
  v_seen smallint[] := '{}';
  v_tooth smallint;
  v_n integer := 0;
begin
  if not private.can_mark_odontogram(v_p.tenant_id) then
    raise exception 'Solo los doctores, la dueña o el pasante capturan el periodonto' using errcode = '42501';
  end if;
  if jsonb_typeof(p_entries) is distinct from 'array' or jsonb_array_length(p_entries) not between 1 and 52 then
    raise exception 'Revisa el periodonto' using errcode = '22023';
  end if;
  for v_e in select value from jsonb_array_elements(p_entries) loop
    if jsonb_typeof(v_e) <> 'object' or (v_e ->> 'tooth') !~ '^[0-9]{2}$'
       or (v_e ->> 'probing_max_mm') !~ '^[0-9]{1,2}$' or (v_e ->> 'mobility') !~ '^[0-9]$'
       or jsonb_typeof(v_e -> 'bleeding') is distinct from 'boolean' then
      raise exception 'Revisa el periodonto' using errcode = '22023';
    end if;
    v_tooth := (v_e ->> 'tooth')::smallint;
    if v_tooth = any (v_seen) then
      raise exception 'Revisa el periodonto: una pieza va una sola vez' using errcode = '22023';
    end if;
    v_seen := v_seen || v_tooth;
    begin
      insert into public.perio_entries (tenant_id, patient_id, tooth, probing_max_mm, bleeding, mobility, recorded_by, recorded_member)
      values (v_p.tenant_id, v_p.id, v_tooth, (v_e ->> 'probing_max_mm')::smallint, (v_e ->> 'bleeding')::boolean,
        (v_e ->> 'mobility')::smallint, (select auth.uid()), v_me.id);
    exception when check_violation or not_null_violation or invalid_text_representation then
      raise exception 'Revisa el periodonto' using errcode = '22023';
    end;
    v_n := v_n + 1;
  end loop;
  perform private.log_patient_access(v_p.tenant_id, v_p.id, 'history_update');
  perform private.write_audit(v_p.tenant_id, 'perio.updated', 'patient', v_p.id::text, jsonb_build_object('teeth', v_n));
  return v_n;
end;
$$;

-- Leer el odontograma (lo vigente o como estaba antes de p_at), el periodonto, el historial
-- (hasta 500 eventos de cada uno) y los días con cambios en la zona horaria p_tz.
-- Reemplaza a odontogram(uuid) de la 0029 (misma salida y tres llaves nuevas).
drop function public.odontogram(uuid);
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
    with active as (
      -- Vigente en v_until: registrada antes y sin anular todavía en ese momento.
      select e.* from public.odontogram_entries e
      where e.patient_id = v_p.id and e.recorded_at < v_until
        and (case when p_at is null then e.status = 'active'
                  else e.status <> 'voided' or e.voided_at >= p_at end)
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
          'quote', case when p_at is null then
                    (select jsonb_build_object('id', q.id, 'folio', q.folio)
                     from public.quote_plan_entries l join public.quotes q on q.id = l.quote_id
                     where l.entry_id = c.id and q.status <> 'perdido'
                     order by q.created_at desc limit 1) end)
          order by c.tooth, c.layer, c.surface) from cur c where c.condition <> 'sano'), '[]'::jsonb),
      'log', coalesce((select jsonb_agg(jsonb_build_object(
          'id', l.id, 'tooth', l.tooth, 'surface', l.surface, 'condition', l.condition, 'layer', l.layer, 'status', l.status,
          'recorded_at', l.recorded_at, 'recorded_by', private.member_label(l.recorded_member),
          'voided_at', l.voided_at, 'voided_by', private.member_label(l.voided_member), 'void_reason', l.void_reason)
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

revoke all on function private.perio_entry_guard() from public, anon, authenticated;
revoke all on function public.record_perio_entries(uuid, jsonb) from public, anon;
grant execute on function public.record_perio_entries(uuid, jsonb) to authenticated;
revoke all on function public.odontogram(uuid, timestamptz, text) from public, anon;
grant execute on function public.odontogram(uuid, timestamptz, text) to authenticated;
