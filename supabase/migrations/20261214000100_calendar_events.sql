-- =============================================================================
-- 0044 · Eventos en el calendario (E3 · M8-B1)
--
-- Reglas (Diego, 2026-12-09, 2026-12-11 y 2026-12-12; valores por omisión del
-- 2026-12-14; ver docs/decisiones.md):
--   * Un evento (compromiso, junta, curso, comida, personal) aparta horario en una
--     sucursal: a UNA persona (member_id) o «para todo el equipo» (for_team, sin
--     persona). No es una cita: no lleva paciente ni sillón.
--   * Lo crea cualquier miembro que escriba en la clínica. Doctores, colaboradores y
--     pasantes solo para sí. Gerencia y recepción: para sí, para un doctor o «para todo
--     el equipo». La persona apartada debe trabajar en esa sucursal.
--   * Privacidad: todo el equipo de la sucursal ve el bloque como «Ocupado»
--     (list_events). Título, tipo y nota: quien lo creó, la persona apartada, la dueña o
--     el dueño y, si es «para todo el equipo», todos los de la sucursal. La tabla
--     solo deja leer (RLS) a quien ve el detalle.
--   * Editan y quitan: quien lo creó, la persona apartada y la dueña o el dueño; si es
--     «para todo el equipo», también administración y recepción.
--   * Con hora: dentro de un día, en minutos exactos. Dos eventos con hora de la misma
--     persona no se enciman (EXCLUDE, 23P01). «Todo el día»: de 00:00 del primer día a
--     00:00 del día siguiente al último (hora de la sucursal), máx. 31 días, y no
--     bloquea otros eventos.
--   * Repetir: 'none', 'weekdays' (lunes a viernes) o 'weekly', con fecha final de
--     máx. 1 año. Se guardan como eventos sueltos con el mismo series_id. Editar o
--     quitar: uno ('one') o toda la serie ('series' = este y los que no han pasado).
--   * Un evento no impide agendar citas (la app avisa y deja agendar) y una cita no
--     impide guardar un evento (event_appointment_conflicts lista las citas que se
--     enciman para avisar).
--   * Notificación 'event' (una por evento o serie) a la persona apartada si la apartó
--     otra persona; «para todo el equipo», a todos los de la sucursal con acceso, menos
--     quien lo creó. También al cambiar la persona apartada.
--   * Un evento no es expediente ni dinero: se elimina de verdad (auditoría sin título).
--   * Escrituras solo por RPC security definer. El superadmin no ve eventos.
-- Rollback: supabase/rollback/20261214000100_calendar_events.down.sql
-- =============================================================================

create type public.event_kind as enum ('compromiso', 'junta', 'curso', 'comida', 'personal');

create table public.calendar_events (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  branch_id uuid not null,
  member_id uuid,
  for_team boolean not null default false,
  kind public.event_kind not null default 'compromiso',
  title text not null check (coalesce(char_length(btrim(title)), 0) between 1 and 120),
  notes text check (char_length(notes) <= 1000),
  all_day boolean not null default false,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  series_id uuid,
  repeat text not null default 'none' check (repeat in ('none', 'weekdays', 'weekly')),
  repeat_until date,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, id),
  foreign key (tenant_id, branch_id) references public.branches (tenant_id, id),
  foreign key (tenant_id, member_id) references public.memberships (tenant_id, id) on delete cascade,
  constraint calendar_events_owner check (for_team = (member_id is null)),
  constraint calendar_events_times check (
    ends_at > starts_at
    and starts_at = date_trunc('minute', starts_at) and ends_at = date_trunc('minute', ends_at)
    and ends_at - starts_at <= case when all_day then interval '31 days 1 hour' else interval '24 hours' end),
  constraint calendar_events_series check ((repeat = 'none') = (series_id is null) and (repeat = 'none') = (repeat_until is null)),
  constraint calendar_events_no_member_overlap exclude using gist (
    tenant_id with =, member_id with =, tstzrange(starts_at, ends_at) with &&
  ) where (not all_day and member_id is not null)
);
create index calendar_events_branch_time_idx on public.calendar_events (tenant_id, branch_id, starts_at);
create index calendar_events_member_time_idx on public.calendar_events (tenant_id, member_id, starts_at) where member_id is not null;
create index calendar_events_series_idx on public.calendar_events (tenant_id, series_id) where series_id is not null;

create trigger calendar_events_set_updated_at before update on public.calendar_events
  for each row execute function private.set_updated_at();

-- -----------------------------------------------------------------------------
-- Helpers
-- -----------------------------------------------------------------------------

-- Mi membresía activa en la clínica (no cancelada) si trabajo en la sucursal.
create or replace function private.my_branch_membership(p_tenant uuid, p_branch uuid)
returns public.memberships
language sql
stable
security definer
set search_path = ''
as $$
  select m.* from public.memberships m
  join public.tenants t on t.id = m.tenant_id
  where m.tenant_id = p_tenant and m.user_id = (select auth.uid()) and m.status = 'active'
    and t.status <> 'cancelled' and private.membership_in_branch(m.id, p_branch);
$$;
revoke all on function private.my_branch_membership(uuid, uuid) from public, anon, authenticated;

-- ¿Quien llama ve el DETALLE del evento (título, tipo, nota)?
create or replace function private.can_see_event(p_tenant uuid, p_branch uuid, p_member uuid, p_for_team boolean, p_created_by uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.memberships m
    join public.tenants t on t.id = m.tenant_id
    where m.tenant_id = p_tenant and m.user_id = (select auth.uid()) and m.status = 'active' and t.status <> 'cancelled'
      and (
        p_created_by = m.user_id
        or m.id = p_member
        or ((m.role = 'owner' or p_for_team) and private.membership_in_branch(m.id, p_branch))
      )
  );
$$;
revoke all on function private.can_see_event(uuid, uuid, uuid, boolean, uuid) from public, anon;
grant execute on function private.can_see_event(uuid, uuid, uuid, boolean, uuid) to authenticated;

-- ¿Quien llama puede editar o quitar el evento? Exige clínica activa (can_write).
create or replace function private.can_edit_event(p_e public.calendar_events)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.can_write(p_e.tenant_id, array['owner', 'admin', 'reception', 'doctor', 'doctor_collab', 'doctor_intern']::public.tenant_role[])
    and exists (
      select 1 from public.memberships m
      where m.tenant_id = p_e.tenant_id and m.user_id = (select auth.uid()) and m.status = 'active'
        and (
          p_e.created_by = m.user_id
          or m.id = p_e.member_id
          or (m.role = 'owner' and private.membership_in_branch(m.id, p_e.branch_id))
          or (p_e.for_team and m.role in ('admin', 'reception') and private.membership_in_branch(m.id, p_e.branch_id))
        )
    );
$$;
revoke all on function private.can_edit_event(public.calendar_events) from public, anon, authenticated;

-- Valida a quién aparta y devuelve la membresía de quien llama.
create or replace function private.check_event(p_tenant uuid, p_branch uuid, p_member uuid, p_for_team boolean)
returns public.memberships
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me public.memberships := private.my_membership(p_tenant);
  v_m public.memberships;
begin
  if v_me.id is null or not private.can_write(p_tenant, array['owner', 'admin', 'reception', 'doctor', 'doctor_collab', 'doctor_intern']::public.tenant_role[]) then
    raise exception 'No tienes permiso para agendar en esta clínica' using errcode = '42501';
  end if;
  if not exists (select 1 from public.branches b where b.id = p_branch and b.tenant_id = p_tenant and b.is_active) then
    raise exception 'Sucursal no encontrada' using errcode = 'P0002';
  end if;
  if not private.membership_in_branch(v_me.id, p_branch) then
    raise exception 'Esa sucursal no está asignada a ti' using errcode = '42501';
  end if;
  if coalesce(p_for_team, false) then
    if p_member is not null then
      raise exception 'Un evento para todo el equipo no lleva persona' using errcode = '22023';
    end if;
    if v_me.role not in ('owner', 'admin', 'reception') then
      raise exception 'Solo gerencia y recepción crean eventos para todo el equipo' using errcode = '42501';
    end if;
    return v_me;
  end if;
  if p_member is null or p_member = v_me.id then
    return v_me;
  end if;
  if v_me.role not in ('owner', 'admin', 'reception') then
    raise exception 'Solo puedes apartar tu propio horario' using errcode = '42501';
  end if;
  select * into v_m from public.memberships where id = p_member and tenant_id = p_tenant and status = 'active';
  if v_m.id is null or v_m.role not in ('doctor', 'doctor_collab', 'doctor_intern') then
    raise exception 'Elige un doctor activo de la clínica' using errcode = '22023';
  end if;
  if not private.membership_in_branch(v_m.id, p_branch) then
    raise exception 'Esa sucursal no está asignada al doctor' using errcode = '42501';
  end if;
  return v_me;
end;
$$;
revoke all on function private.check_event(uuid, uuid, uuid, boolean) from public, anon, authenticated;

-- Momentos de un evento y sus repeticiones (hora de la sucursal). Valida hora, «todo el
-- día» y repetición. Devuelve (starts_at, ends_at) ordenados.
create or replace function private.event_occurrences(
  p_tz text, p_all_day boolean, p_starts_at timestamptz, p_ends_at timestamptz, p_repeat text, p_until date
)
returns table (starts_at timestamptz, ends_at timestamptz)
language plpgsql
stable
set search_path = ''
as $$
declare
  v_ls timestamp := p_starts_at at time zone p_tz;
  v_le timestamp := p_ends_at at time zone p_tz;
  v_dur interval;
  v_day date;
  v_repeat text := coalesce(p_repeat, 'none');
  v_n integer := 0;
begin
  if p_starts_at is null or p_ends_at is null or p_ends_at <= p_starts_at then
    raise exception 'Revisa la hora del evento' using errcode = '22023';
  end if;
  if p_starts_at < now() - interval '1 day' then
    raise exception 'No se agendan eventos en el pasado' using errcode = '22023';
  end if;
  if coalesce(p_all_day, false) then
    if v_ls::time <> '00:00' or v_le::time <> '00:00' or v_le::date - v_ls::date > 31 then
      raise exception 'Revisa los días del evento' using errcode = '22023';
    end if;
  elsif v_ls::date <> v_le::date and v_le <> (v_ls::date + 1)::timestamp then
    raise exception 'Un evento con hora empieza y termina el mismo día' using errcode = '22023';
  end if;
  v_dur := v_le - v_ls;

  if v_repeat = 'none' then
    if p_until is not null then
      raise exception 'Revisa la repetición' using errcode = '22023';
    end if;
    return query select p_starts_at, p_ends_at;
    return;
  end if;
  if v_repeat not in ('weekdays', 'weekly') then
    raise exception 'Revisa la repetición' using errcode = '22023';
  end if;
  if p_until is null or p_until < v_ls::date or p_until > v_ls::date + 366 then
    raise exception 'La repetición termina como máximo en un año' using errcode = '22023';
  end if;
  if (coalesce(p_all_day, false) and v_le::date - v_ls::date > 1) then
    raise exception 'Un evento de varios días no se repite' using errcode = '22023';
  end if;
  for v_day in select d::date from generate_series(v_ls::date, p_until, interval '1 day') d loop
    if (v_repeat = 'weekly' and (v_day - v_ls::date) % 7 = 0)
       or (v_repeat = 'weekdays' and extract(isodow from v_day) <= 5) then
      starts_at := (v_day + v_ls::time) at time zone p_tz;
      ends_at := ((v_day + v_ls::time) + v_dur) at time zone p_tz;
      v_n := v_n + 1;
      return next;
    end if;
  end loop;
  if v_n = 0 then
    raise exception 'La repetición no tiene días' using errcode = '22023';
  end if;
end;
$$;
revoke all on function private.event_occurrences(text, boolean, timestamptz, timestamptz, text, date) from public, anon, authenticated;

-- Avisa del evento: a la persona apartada (si no fue ella) o a todo el equipo de la sucursal.
create or replace function private.notify_event(p_e public.calendar_events, p_actor uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_e.for_team then
    insert into public.notifications (tenant_id, recipient, kind, event_id, actor)
    select p_e.tenant_id, m.id, 'event', p_e.id, p_actor
    from public.memberships m
    where m.tenant_id = p_e.tenant_id and m.status = 'active' and m.user_id is not null
      and m.id is distinct from p_actor and private.membership_in_branch(m.id, p_e.branch_id);
  elsif p_e.member_id is distinct from p_actor
        and exists (select 1 from public.memberships m where m.id = p_e.member_id and m.user_id is not null and m.status = 'active') then
    insert into public.notifications (tenant_id, recipient, kind, event_id, actor)
    values (p_e.tenant_id, p_e.member_id, 'event', p_e.id, p_actor);
  end if;
end;
$$;
revoke all on function private.notify_event(public.calendar_events, uuid) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Notificaciones: el aviso 'event' apunta al evento (se va si el evento se quita).
-- -----------------------------------------------------------------------------
alter table public.notifications add column event_id uuid;
alter table public.notifications add constraint notifications_event_fkey
  foreign key (tenant_id, event_id) references public.calendar_events (tenant_id, id) on delete cascade;
alter table public.notifications add constraint notifications_event_kind_check check (kind <> 'event' or event_id is not null);
create index notifications_event_idx on public.notifications (tenant_id, event_id) where event_id is not null;

create or replace function private.can_see_notification(p_n public.notifications)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    (p_n.task_id is null or exists (
      select 1 from public.tasks t where t.id = p_n.task_id
        and private.can_see_task(t.tenant_id, t.assigned_to, t.created_by, t.patient_id, t.lead_id)))
    and (p_n.quote_id is null or exists (
      select 1 from public.quotes q where q.id = p_n.quote_id and private.can_see_patient_id(q.patient_id))
      and not private.has_role(p_n.tenant_id, array['doctor_intern']::public.tenant_role[]))
    and (p_n.event_id is null or exists (
      select 1 from public.calendar_events e where e.id = p_n.event_id
        and private.can_see_event(e.tenant_id, e.branch_id, e.member_id, e.for_team, e.created_by)));
$$;
revoke all on function private.can_see_notification(public.notifications) from public, anon, authenticated;

-- Igual que en 0040, con los datos del evento (título, inicio, todo el día, cuántos en la serie).
create or replace function public.list_notifications(p_tenant uuid, p_scope text default 'recent', p_limit integer default 20, p_offset integer default 0)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me public.memberships;
  v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_out jsonb;
begin
  perform private.require_uid();
  v_me := private.my_membership(p_tenant);
  if v_me.id is null or not private.is_member(p_tenant) then
    raise exception 'Sin acceso' using errcode = '42501';
  end if;
  if p_scope not in ('recent', 'all') then
    raise exception 'Filtro no válido' using errcode = '22023';
  end if;
  perform private.ensure_due_notifications(p_tenant, v_me.id);

  with mine as (
    select n.* from public.notifications n
    where n.tenant_id = p_tenant and n.recipient = v_me.id
      and private.can_see_notification(n)
  ), shown as (
    select * from mine m
    where m.opened_at is null
       or (p_scope = 'recent' and m.opened_at > now() - interval '48 hours')
       or (p_scope = 'all' and m.created_at > now() - interval '15 days')
  ), page as (
    select * from shown order by created_at desc, id limit v_limit offset v_offset
  )
  select jsonb_build_object(
    'total', (select count(*) from shown),
    'unread', (select count(*) from mine where opened_at is null),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id, 'kind', p.kind, 'created_at', p.created_at, 'opened_at', p.opened_at, 'actor', p.actor,
        'actor_name', coalesce(nullif(btrim(am.display_name), ''), nullif(btrim(ap.full_name), '')),
        'task_id', p.task_id, 'task_title', t.title, 'task_status', t.status, 'due_date', t.due_date, 'due_time', to_char(t.due_time, 'HH24:MI'),
        'quote_id', coalesce(p.quote_id, t.quote_id), 'quote_folio', q.folio,
        'patient_id', coalesce(t.patient_id, q.patient_id), 'patient_name', pa.full_name,
        'lead_id', t.lead_id, 'lead_name', l.full_name,
        'event_id', p.event_id, 'event_title', e.title, 'event_starts_at', e.starts_at, 'event_all_day', e.all_day,
        'event_for_team', e.for_team, 'event_repeat', e.repeat,
        'event_branch_id', e.branch_id
      ) order by p.created_at desc, p.id)
      from page p
      left join public.tasks t on t.id = p.task_id
      left join public.quotes q on q.id = coalesce(p.quote_id, t.quote_id)
      left join public.patients pa on pa.id = coalesce(t.patient_id, q.patient_id)
      left join public.leads l on l.id = t.lead_id
      left join public.calendar_events e on e.id = p.event_id
      left join public.memberships am on am.id = p.actor
      left join public.profiles ap on ap.id = am.user_id
    ), '[]'::jsonb)
  ) into v_out;
  return v_out;
end;
$$;

-- -----------------------------------------------------------------------------
-- RPC
-- -----------------------------------------------------------------------------

-- Crea el evento (y sus repeticiones). Devuelve { id, series_id, count }.
create or replace function public.create_event(
  p_branch uuid,
  p_title text,
  p_starts_at timestamptz,
  p_ends_at timestamptz,
  p_all_day boolean default false,
  p_kind public.event_kind default 'compromiso',
  p_member uuid default null,
  p_for_team boolean default false,
  p_notes text default null,
  p_repeat text default 'none',
  p_repeat_until date default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_b public.branches;
  v_me public.memberships;
  v_member uuid;
  v_repeat text := coalesce(p_repeat, 'none');
  v_series uuid;
  v_first public.calendar_events;
  v_count integer := 0;
  v_o record;
  v_e public.calendar_events;
begin
  perform private.require_uid();
  select * into v_b from public.branches br where br.id = p_branch;
  if v_b.id is null then
    raise exception 'Sucursal no encontrada' using errcode = 'P0002';
  end if;
  v_me := private.check_event(v_b.tenant_id, p_branch, p_member, p_for_team);
  if coalesce(char_length(btrim(p_title)), 0) not between 1 and 120 then
    raise exception 'Escribe el título del evento (hasta 120 letras)' using errcode = '22023';
  end if;
  if char_length(p_notes) > 1000 then
    raise exception 'La nota es muy larga' using errcode = '22023';
  end if;
  v_member := case when coalesce(p_for_team, false) then null else coalesce(p_member, v_me.id) end;
  if v_repeat <> 'none' then
    v_series := gen_random_uuid();
  end if;

  for v_o in select * from private.event_occurrences(v_b.timezone, p_all_day, p_starts_at, p_ends_at, v_repeat, p_repeat_until) loop
    insert into public.calendar_events (tenant_id, branch_id, member_id, for_team, kind, title, notes, all_day,
      starts_at, ends_at, series_id, repeat, repeat_until, created_by)
    values (v_b.tenant_id, p_branch, v_member, coalesce(p_for_team, false), coalesce(p_kind, 'compromiso'), btrim(p_title),
      nullif(btrim(p_notes), ''), coalesce(p_all_day, false), v_o.starts_at, v_o.ends_at, v_series, v_repeat,
      case when v_repeat = 'none' then null else p_repeat_until end, (select auth.uid()))
    returning * into v_e;
    v_count := v_count + 1;
    if v_first.id is null then v_first := v_e; end if;
  end loop;

  perform private.notify_event(v_first, v_me.id);
  perform private.write_audit(v_b.tenant_id, 'event.created', 'event', v_first.id::text,
    jsonb_build_object('kind', v_first.kind, 'count', v_count, 'for_team', v_first.for_team));
  return jsonb_build_object('id', v_first.id, 'series_id', v_series, 'count', v_count);
end;
$$;

-- Edita un evento ('one') o toda la serie ('series': este y los que no han pasado). En
-- la serie, el cambio de hora o de día se aplica igual a cada uno (en hora local).
-- Devuelve cuántos cambió.
create or replace function public.update_event(
  p_event uuid,
  p_title text,
  p_starts_at timestamptz,
  p_ends_at timestamptz,
  p_all_day boolean default false,
  p_kind public.event_kind default 'compromiso',
  p_member uuid default null,
  p_for_team boolean default false,
  p_notes text default null,
  p_scope text default 'one'
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_e public.calendar_events;
  v_me public.memberships;
  v_tz text;
  v_member uuid;
  v_shift interval;
  v_len interval;
  v_n integer;
begin
  perform private.require_uid();
  select * into v_e from public.calendar_events where id = p_event;
  if v_e.id is null or not private.can_see_event(v_e.tenant_id, v_e.branch_id, v_e.member_id, v_e.for_team, v_e.created_by) then
    raise exception 'Evento no encontrado' using errcode = 'P0002';
  end if;
  if not private.can_edit_event(v_e) then
    raise exception 'No puedes editar este evento' using errcode = '42501';
  end if;
  if coalesce(p_scope, 'one') not in ('one', 'series') or (p_scope = 'series' and v_e.series_id is null) then
    raise exception 'Revisa qué eventos cambiar' using errcode = '22023';
  end if;
  -- Si sigue apartando a la misma persona, no se vuelve a validar a quién aparta
  -- (p. ej. la dueña edita el evento personal de recepción).
  v_me := private.check_event(v_e.tenant_id, v_e.branch_id,
    case when not coalesce(p_for_team, false) and p_member is not distinct from v_e.member_id then null else p_member end, p_for_team);
  if coalesce(char_length(btrim(p_title)), 0) not between 1 and 120 then
    raise exception 'Escribe el título del evento (hasta 120 letras)' using errcode = '22023';
  end if;
  if char_length(p_notes) > 1000 then
    raise exception 'La nota es muy larga' using errcode = '22023';
  end if;
  select timezone into v_tz from public.branches where id = v_e.branch_id;
  -- Valida la nueva hora como un evento suelto (todo el día, mismo día, no en el pasado).
  perform private.event_occurrences(v_tz, p_all_day, p_starts_at, p_ends_at, 'none', null);
  v_member := case when coalesce(p_for_team, false) then null else coalesce(p_member, v_me.id) end;
  v_shift := (p_starts_at at time zone v_tz) - (v_e.starts_at at time zone v_tz);
  v_len := (p_ends_at at time zone v_tz) - (p_starts_at at time zone v_tz);

  if coalesce(p_scope, 'one') = 'one' then
    update public.calendar_events set
      title = btrim(p_title), notes = nullif(btrim(p_notes), ''), kind = coalesce(p_kind, kind),
      member_id = v_member, for_team = coalesce(p_for_team, false), all_day = coalesce(p_all_day, false),
      starts_at = p_starts_at, ends_at = p_ends_at
    where id = p_event;
  else
    update public.calendar_events ce set
      title = btrim(p_title), notes = nullif(btrim(p_notes), ''), kind = coalesce(p_kind, ce.kind),
      member_id = v_member, for_team = coalesce(p_for_team, false), all_day = coalesce(p_all_day, false),
      starts_at = ((ce.starts_at at time zone v_tz) + v_shift) at time zone v_tz,
      ends_at = (((ce.starts_at at time zone v_tz) + v_shift) + v_len) at time zone v_tz
    where ce.tenant_id = v_e.tenant_id and ce.series_id = v_e.series_id
      and (ce.id = p_event or ce.ends_at > now());
  end if;
  get diagnostics v_n = row_count;

  -- Si cambió a quién aparta, avisa una vez (con este evento).
  if (v_member, coalesce(p_for_team, false)) is distinct from (v_e.member_id, v_e.for_team) then
    select * into v_e from public.calendar_events where id = p_event;
    perform private.notify_event(v_e, v_me.id);
  end if;
  perform private.write_audit(v_e.tenant_id, 'event.updated', 'event', p_event::text,
    jsonb_build_object('scope', coalesce(p_scope, 'one'), 'count', v_n));
  return v_n;
end;
$$;

-- Quita un evento ('one') o toda la serie ('series': este y los que no han pasado).
create or replace function public.delete_event(p_event uuid, p_scope text default 'one')
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_e public.calendar_events;
  v_n integer;
begin
  perform private.require_uid();
  select * into v_e from public.calendar_events where id = p_event;
  if v_e.id is null or not private.can_see_event(v_e.tenant_id, v_e.branch_id, v_e.member_id, v_e.for_team, v_e.created_by) then
    raise exception 'Evento no encontrado' using errcode = 'P0002';
  end if;
  if not private.can_edit_event(v_e) then
    raise exception 'No puedes quitar este evento' using errcode = '42501';
  end if;
  if coalesce(p_scope, 'one') not in ('one', 'series') or (p_scope = 'series' and v_e.series_id is null) then
    raise exception 'Revisa qué eventos quitar' using errcode = '22023';
  end if;
  if coalesce(p_scope, 'one') = 'one' then
    delete from public.calendar_events where id = p_event;
  else
    delete from public.calendar_events ce
    where ce.tenant_id = v_e.tenant_id and ce.series_id = v_e.series_id and (ce.id = p_event or ce.ends_at > now());
  end if;
  get diagnostics v_n = row_count;
  perform private.write_audit(v_e.tenant_id, 'event.deleted', 'event', p_event::text,
    jsonb_build_object('scope', coalesce(p_scope, 'one'), 'count', v_n));
  return v_n;
end;
$$;

-- Eventos de una sucursal en [p_from, p_to). Todo el equipo de la sucursal ve el bloque;
-- título, tipo y nota solo quien ve el detalle (can_see). p_member: solo los que apartan
-- a esa persona (los suyos y los de todo el equipo), para avisar al agendar una cita.
create or replace function public.list_events(p_branch uuid, p_from timestamptz, p_to timestamptz, p_member uuid default null)
returns table (
  id uuid, tenant_id uuid, branch_id uuid, member_id uuid, member_name text, for_team boolean, all_day boolean,
  starts_at timestamptz, ends_at timestamptz, series_id uuid, repeat text, repeat_until date,
  can_see boolean, can_edit boolean, kind public.event_kind, title text, notes text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_b public.branches;
begin
  perform private.require_uid();
  if p_from is null or p_to is null or p_to <= p_from or p_to - p_from > interval '400 days' then
    raise exception 'Rango de fechas inválido' using errcode = '22023';
  end if;
  select * into v_b from public.branches br where br.id = p_branch;
  if v_b.id is null or (private.my_branch_membership(v_b.tenant_id, p_branch)).id is null then
    raise exception 'Sucursal no encontrada' using errcode = 'P0002';
  end if;
  return query
    with ev as (
      select e.*, private.can_see_event(e.tenant_id, e.branch_id, e.member_id, e.for_team, e.created_by) as seen,
        private.can_edit_event(e) as editable
      from public.calendar_events e
      where e.tenant_id = v_b.tenant_id and e.branch_id = p_branch
        and e.starts_at < p_to and e.ends_at > p_from
        and (p_member is null or e.member_id = p_member or e.for_team)
    )
    select ev.id, ev.tenant_id, ev.branch_id, ev.member_id,
      coalesce(nullif(btrim(m.display_name), ''), pr.full_name),
      ev.for_team, ev.all_day, ev.starts_at, ev.ends_at, ev.series_id, ev.repeat, ev.repeat_until,
      ev.seen, ev.seen and ev.editable,
      case when ev.seen then ev.kind end, case when ev.seen then ev.title end, case when ev.seen then ev.notes end
    from ev
    left join public.memberships m on m.id = ev.member_id
    left join public.profiles pr on pr.id = m.user_id
    order by ev.starts_at, ev.id
    limit 1000;
end;
$$;

-- Citas que se enciman con el evento (y sus repeticiones), para avisar «Tienes N citas a
-- esa hora». De la persona apartada (en cualquier sucursal) o, si es «para todo el equipo»,
-- de la sucursal. Solo las que quien llama puede ver (sin canceladas ni «no asistió»).
create or replace function public.event_appointment_conflicts(
  p_branch uuid,
  p_starts_at timestamptz,
  p_ends_at timestamptz,
  p_all_day boolean default false,
  p_member uuid default null,
  p_for_team boolean default false,
  p_repeat text default 'none',
  p_repeat_until date default null
)
returns table (id uuid, starts_at timestamptz, ends_at timestamptz, patient_name text, doctor_name text, status public.appointment_status)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_b public.branches;
  v_me public.memberships;
  v_member uuid;
begin
  perform private.require_uid();
  select * into v_b from public.branches br where br.id = p_branch;
  if v_b.id is null then
    raise exception 'Sucursal no encontrada' using errcode = 'P0002';
  end if;
  v_me := private.my_branch_membership(v_b.tenant_id, p_branch);
  if v_me.id is null then
    raise exception 'Sucursal no encontrada' using errcode = 'P0002';
  end if;
  v_member := case when coalesce(p_for_team, false) then null else coalesce(p_member, v_me.id) end;
  return query
    select a.id, a.starts_at, a.ends_at, coalesce(p.full_name, l.full_name),
      coalesce(nullif(btrim(m.display_name), ''), pr.full_name, ''), a.status
    from public.appointments a
    left join public.patients p on p.tenant_id = a.tenant_id and p.id = a.patient_id
    left join public.leads l on l.tenant_id = a.tenant_id and l.id = a.lead_id
    join public.memberships m on m.id = a.doctor_id
    left join public.profiles pr on pr.id = m.user_id
    where a.tenant_id = v_b.tenant_id and a.status not in ('cancelada', 'no_asistio')
      and (case when v_member is null then a.branch_id = p_branch else a.doctor_id = v_member end)
      and exists (
        select 1 from private.event_occurrences(v_b.timezone, p_all_day, p_starts_at, p_ends_at, p_repeat, p_repeat_until) o
        where a.starts_at < o.ends_at and a.ends_at > o.starts_at)
      and private.can_see_appointment(a.tenant_id, a.branch_id, a.doctor_id)
    order by a.starts_at
    limit 50;
end;
$$;

revoke all on function public.create_event(uuid, text, timestamptz, timestamptz, boolean, public.event_kind, uuid, boolean, text, text, date) from public, anon;
grant execute on function public.create_event(uuid, text, timestamptz, timestamptz, boolean, public.event_kind, uuid, boolean, text, text, date) to authenticated;
revoke all on function public.update_event(uuid, text, timestamptz, timestamptz, boolean, public.event_kind, uuid, boolean, text, text) from public, anon;
grant execute on function public.update_event(uuid, text, timestamptz, timestamptz, boolean, public.event_kind, uuid, boolean, text, text) to authenticated;
revoke all on function public.delete_event(uuid, text) from public, anon;
grant execute on function public.delete_event(uuid, text) to authenticated;
revoke all on function public.list_events(uuid, timestamptz, timestamptz, uuid) from public, anon;
grant execute on function public.list_events(uuid, timestamptz, timestamptz, uuid) to authenticated;
revoke all on function public.event_appointment_conflicts(uuid, timestamptz, timestamptz, boolean, uuid, boolean, text, date) from public, anon;
grant execute on function public.event_appointment_conflicts(uuid, timestamptz, timestamptz, boolean, uuid, boolean, text, date) to authenticated;

-- -----------------------------------------------------------------------------
-- RLS: la fila (con título y nota) solo para quien ve el detalle. Escritura solo por RPC.
-- -----------------------------------------------------------------------------
alter table public.calendar_events enable row level security;
revoke all on public.calendar_events from anon, authenticated;
grant select on public.calendar_events to authenticated;

create policy calendar_events_select on public.calendar_events
  for select to authenticated
  using ((select private.can_see_event(tenant_id, branch_id, member_id, for_team, created_by)));
