-- =============================================================================
-- 0045 · Tareas en la agenda y «Confirmar cita» (E3 · M8-B2)
--
-- Reglas (aprobadas por Diego el 2026-12-14, ver docs/decisiones.md):
--   * Tareas con hora en la agenda: solo a quien la tiene (list_agenda_tasks devuelve
--     solo las asignadas a quien llama; pendientes y hechas, nunca anuladas).
--   * «Confirmar cita»: una tarea por cita y por día de la cita (tasks.appointment_id +
--     tasks.appointment_day, únicos), asignada a la primera persona de recepción de la
--     sucursal (la membresía activa más antigua); si no hay, a la dueña o el dueño.
--     Cualquiera de recepción la puede marcar hecha (recepción ya edita todas).
--   * Proceso diario: desde las 8:00 hora local de la sucursal, para las citas de
--     mañana que siguen «programadas» (private.run_confirm_tasks, con pg_cron cada 15
--     minutos; es idempotente). Una cita agendada (o movida) para mañana después de las
--     8:00 crea la tarea al momento (trigger).
--   * Cierre automático: al confirmar la cita (o marcar que llegó) la tarea queda hecha;
--     si se cancela, no asiste o se mueve a otro día, se anula con motivo automático; si
--     se mueve a otra hora del mismo día, sigue.
-- Valores por omisión (propuestos por Claude, 2026-12-14):
--   * La tarea es del día anterior a la cita, sin hora (no ocupa la agenda); título
--     «Confirmar cita», ligada al paciente (o lead) de la cita; origin = 'auto'.
--   * No manda «Te asignaron una tarea» (sería un aviso por cita cada mañana): aparece
--     en Seguimientos y en Mi día; «Tarea vencida» sí avisa si queda pendiente.
--   * Una anulada a mano no se vuelve a crear para el mismo día de la cita.
--   * Solo clínicas activas y sucursales activas.
-- pg_cron: si la extensión no está disponible (PG de pruebas), no se programa; la
-- función se puede llamar sola.
-- Rollback: supabase/rollback/20261214000200_agenda_tasks.down.sql
-- =============================================================================

alter table public.tasks
  add column appointment_id uuid,
  add column appointment_day date,
  add constraint tasks_appointment_fk foreign key (tenant_id, appointment_id)
    references public.appointments (tenant_id, id) on delete cascade,
  add constraint tasks_appointment_day_check check ((appointment_id is null) = (appointment_day is null));
create unique index tasks_appointment_day_uidx on public.tasks (tenant_id, appointment_id, appointment_day)
  where appointment_id is not null;
create index tasks_assigned_time_idx on public.tasks (tenant_id, assigned_to, due_date)
  where due_time is not null and status <> 'anulada';

-- -----------------------------------------------------------------------------
-- Helpers
-- -----------------------------------------------------------------------------

-- Quién recibe «Confirmar cita» en una sucursal: la recepción más antigua; si no, la dueña.
create or replace function private.confirm_assignee(p_tenant uuid, p_branch uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select m.id from public.memberships m
     where m.tenant_id = p_tenant and m.role = 'reception' and m.status = 'active'
       and private.membership_in_branch(m.id, p_branch)
     order by m.created_at, m.id limit 1),
    (select m.id from public.memberships m
     where m.tenant_id = p_tenant and m.role = 'owner' and m.status = 'active' limit 1));
$$;

-- Crea la tarea «Confirmar cita» de una cita (si no existe ya para ese día de la cita).
-- Devuelve 1 si la creó, 0 si no.
create or replace function private.create_confirm_task(p_a public.appointments, p_tz text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_day date := (p_a.starts_at at time zone p_tz)::date;
  v_to uuid := private.confirm_assignee(p_a.tenant_id, p_a.branch_id);
  v_n integer;
begin
  if v_to is null then
    return 0;
  end if;
  insert into public.tasks (tenant_id, title, due_date, assigned_to, patient_id, lead_id, origin, appointment_id, appointment_day)
  values (p_a.tenant_id, 'Confirmar cita', v_day - 1, v_to,
    p_a.patient_id, case when p_a.patient_id is null then p_a.lead_id end, 'auto', p_a.id, v_day)
  on conflict (tenant_id, appointment_id, appointment_day) where appointment_id is not null do nothing;
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

-- ¿Ya pasaron las 8:00 del día anterior a la cita (hora de la sucursal)?
create or replace function private.confirm_window_open(p_starts timestamptz, p_tz text, p_now timestamptz)
returns boolean
language sql
stable
set search_path = ''
as $$
  select (p_starts at time zone p_tz)::date = (p_now at time zone p_tz)::date + 1
    and (p_now at time zone p_tz)::time >= time '08:00';
$$;

revoke all on function private.confirm_assignee(uuid, uuid) from public, anon, authenticated;
revoke all on function private.create_confirm_task(public.appointments, text) from public, anon, authenticated;
revoke all on function private.confirm_window_open(timestamptz, text, timestamptz) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Proceso diario (pg_cron cada 15 minutos; idempotente). p_now solo para pruebas.
-- -----------------------------------------------------------------------------
create or replace function private.run_confirm_tasks(p_now timestamptz default now())
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_b record;
  v_a public.appointments;
  v_total integer := 0;
begin
  for v_b in
    select b.id, b.tenant_id, b.timezone
    from public.branches b
    join public.tenants t on t.id = b.tenant_id
    where b.is_active and t.status = 'active'
      and (p_now at time zone b.timezone)::time >= time '08:00'
  loop
    for v_a in
      select a.* from public.appointments a
      where a.tenant_id = v_b.tenant_id and a.branch_id = v_b.id and a.status = 'programada'
        and a.starts_at >= (((p_now at time zone v_b.timezone)::date + 1)::timestamp at time zone v_b.timezone)
        and a.starts_at < (((p_now at time zone v_b.timezone)::date + 2)::timestamp at time zone v_b.timezone)
    loop
      v_total := v_total + private.create_confirm_task(v_a, v_b.timezone);
    end loop;
  end loop;
  return v_total;
end;
$$;
revoke all on function private.run_confirm_tasks(timestamptz) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Triggers en las citas: crear al momento y cerrar solas.
-- -----------------------------------------------------------------------------
create or replace function private.appointment_confirm_task()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tz text;
  v_t public.tenants;
begin
  select b.timezone into v_tz from public.branches b where b.id = new.branch_id;
  v_tz := coalesce(v_tz, 'America/Mexico_City');

  if tg_op = 'UPDATE' then
    -- Confirmada o llegó: la tarea queda hecha.
    if new.status in ('confirmada', 'llego') and old.status is distinct from new.status then
      update public.tasks set status = 'hecha', status_note = null, done_at = now(), done_by = (select auth.uid())
      where tenant_id = new.tenant_id and appointment_id = new.id and status = 'pendiente';
    -- Cancelada o no asistió: se anula con motivo automático.
    elsif new.status in ('cancelada', 'no_asistio') and old.status is distinct from new.status then
      update public.tasks set status = 'anulada', done_at = null, done_by = null,
        status_note = case when new.status = 'cancelada' then 'La cita se canceló' else 'El paciente no asistió' end
      where tenant_id = new.tenant_id and appointment_id = new.id and status = 'pendiente';
    end if;
    -- Movida a otro día: se anula la del día anterior (otra hora del mismo día: sigue).
    if new.starts_at is distinct from old.starts_at then
      update public.tasks set status = 'anulada', done_at = null, done_by = null, status_note = 'La cita cambió de día'
      where tenant_id = new.tenant_id and appointment_id = new.id and status = 'pendiente'
        and appointment_day <> (new.starts_at at time zone v_tz)::date;
    end if;
  end if;

  -- Agendada (o movida) para mañana después de las 8:00: la tarea se crea al momento.
  if new.status = 'programada'
     and (tg_op = 'INSERT' or new.starts_at is distinct from old.starts_at or old.status is distinct from new.status)
     and private.confirm_window_open(new.starts_at, v_tz, now()) then
    select * into v_t from public.tenants where id = new.tenant_id;
    if v_t.status = 'active' then
      perform private.create_confirm_task(new, v_tz);
    end if;
  end if;
  return new;
end;
$$;
revoke all on function private.appointment_confirm_task() from public, anon, authenticated;

create trigger appointments_confirm_task after insert or update of status, starts_at on public.appointments
  for each row execute function private.appointment_confirm_task();

-- -----------------------------------------------------------------------------
-- Avisos: las tareas automáticas no mandan «Te asignaron una tarea».
-- (Igual que la 0040, con «origin <> 'auto'».)
-- -----------------------------------------------------------------------------
create or replace function private.notify_task_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (private.my_membership(new.tenant_id)).id;
  v_creator uuid;
begin
  -- Te la asignaron (al crearla o al reasignarla) y no fuiste tú. Las automáticas no avisan al crearse.
  if (tg_op = 'INSERT' or new.assigned_to is distinct from old.assigned_to)
     and new.status = 'pendiente' and new.assigned_to is distinct from v_actor
     and not (tg_op = 'INSERT' and new.origin = 'auto') then
    insert into public.notifications (tenant_id, recipient, kind, task_id, actor)
    values (new.tenant_id, new.assigned_to, 'task_assigned', new.id, v_actor);
  end if;

  -- Terminaron o anularon tu encargo: avisa a quien la creó, si no fue quien la cerró.
  if tg_op = 'UPDATE' and old.status = 'pendiente' and new.status in ('hecha', 'anulada') and new.created_by is not null then
    select m.id into v_creator from public.memberships m
    where m.tenant_id = new.tenant_id and m.user_id = new.created_by and m.status = 'active';
    if v_creator is not null and v_creator is distinct from v_actor and v_creator <> new.assigned_to then
      insert into public.notifications (tenant_id, recipient, kind, task_id, actor)
      values (new.tenant_id, v_creator, 'task_closed', new.id, v_actor);
    end if;
  end if;
  return new;
end;
$$;
revoke all on function private.notify_task_change() from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- RPC
-- -----------------------------------------------------------------------------

-- Mis tareas con hora entre dos fechas (incluidas), para la agenda. Máx. 62 días.
create or replace function public.list_agenda_tasks(p_tenant uuid, p_from date, p_to date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me public.memberships;
begin
  perform private.require_uid();
  v_me := private.my_membership(p_tenant);
  if v_me.id is null or not private.is_member(p_tenant) then
    raise exception 'Sin acceso' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 62 then
    raise exception 'Rango de fechas inválido' using errcode = '22023';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', t.id, 'title', t.title, 'due_date', t.due_date, 'due_time', to_char(t.due_time, 'HH24:MI'),
      'status', t.status, 'patient_id', t.patient_id, 'patient_name', pa.full_name,
      'lead_id', t.lead_id, 'lead_name', l.full_name
    ) order by t.due_date, t.due_time, t.id)
    from public.tasks t
    left join public.patients pa on pa.id = t.patient_id
    left join public.leads l on l.id = t.lead_id
    where t.tenant_id = p_tenant and t.assigned_to = v_me.id
      and t.due_time is not null and t.status in ('pendiente', 'hecha')
      and t.due_date between p_from and p_to
      and private.can_see_task(t.tenant_id, t.assigned_to, t.created_by, t.patient_id, t.lead_id)
  ), '[]'::jsonb);
end;
$$;

-- Igual que la 0039, con los datos de la cita de «Confirmar cita».
create or replace function public.list_tasks(
  p_tenant uuid,
  p_scope text default 'mine',
  p_status public.task_status default 'pendiente',
  p_until date default null,
  p_patient uuid default null,
  p_quote uuid default null,
  p_limit integer default 50,
  p_offset integer default 0
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me public.memberships;
  v_limit integer := least(greatest(coalesce(p_limit, 50), 1), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_out jsonb;
begin
  perform private.require_uid();
  v_me := private.my_membership(p_tenant);
  if v_me.id is null or not private.is_member(p_tenant) then
    raise exception 'Sin acceso' using errcode = '42501';
  end if;
  if p_scope not in ('mine', 'all') then
    raise exception 'Filtro no válido' using errcode = '22023';
  end if;

  with visible as (
    select t.* from public.tasks t
    where t.tenant_id = p_tenant
      and t.status = coalesce(p_status, 'pendiente')
      and (p_scope = 'all' or t.assigned_to = v_me.id)
      and (p_until is null or t.due_date <= p_until)
      and (p_patient is null or t.patient_id = p_patient)
      and (p_quote is null or t.quote_id = p_quote)
      and private.can_see_task(t.tenant_id, t.assigned_to, t.created_by, t.patient_id, t.lead_id)
  ), page as (
    select v.* from visible v
    order by
      case when coalesce(p_status, 'pendiente') = 'pendiente' then v.due_date end asc,
      case when coalesce(p_status, 'pendiente') = 'pendiente' then v.due_time end asc nulls last,
      v.updated_at desc, v.id
    limit v_limit offset v_offset
  )
  select jsonb_build_object(
    'total', (select count(*) from visible),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id, 'title', p.title, 'note', p.note, 'due_date', p.due_date, 'due_time', to_char(p.due_time, 'HH24:MI'),
        'assigned_to', p.assigned_to, 'status', p.status, 'status_note', p.status_note, 'origin', p.origin,
        'done_at', p.done_at, 'created_at', p.created_at,
        'mine', p.assigned_to = v_me.id,
        'is_new', p.assigned_to = v_me.id and p.seen_at is null,
        'created_by_me', p.created_by = (select auth.uid()),
        'patient_id', p.patient_id, 'patient_name', pa.full_name,
        'lead_id', p.lead_id, 'lead_name', l.full_name,
        'quote_id', p.quote_id, 'quote_folio', q.folio,
        -- Cita de «Confirmar cita» (solo si quien lista puede verla).
        'appointment_id', case when ap.id is not null and private.can_see_appointment(ap.tenant_id, ap.branch_id, ap.doctor_id) then ap.id end,
        'appointment_starts_at', case when ap.id is not null and private.can_see_appointment(ap.tenant_id, ap.branch_id, ap.doctor_id) then ap.starts_at end,
        'appointment_date', case when ap.id is not null and private.can_see_appointment(ap.tenant_id, ap.branch_id, ap.doctor_id)
          then to_char(ap.starts_at at time zone ab.timezone, 'YYYY-MM-DD') end,
        'appointment_time', case when ap.id is not null and private.can_see_appointment(ap.tenant_id, ap.branch_id, ap.doctor_id)
          then to_char(ap.starts_at at time zone ab.timezone, 'HH24:MI') end,
        'appointment_status', case when ap.id is not null and private.can_see_appointment(ap.tenant_id, ap.branch_id, ap.doctor_id) then ap.status end,
        'appointment_doctor', case when ap.id is not null and private.can_see_appointment(ap.tenant_id, ap.branch_id, ap.doctor_id)
          then coalesce(nullif(btrim(dm.display_name), ''), dpr.full_name, '') end
      ) order by
        case when coalesce(p_status, 'pendiente') = 'pendiente' then p.due_date end asc,
        case when coalesce(p_status, 'pendiente') = 'pendiente' then p.due_time end asc nulls last,
        p.updated_at desc, p.id)
      from page p
      left join public.patients pa on pa.id = p.patient_id
      left join public.leads l on l.id = p.lead_id
      left join public.quotes q on q.id = p.quote_id
      left join public.appointments ap on ap.tenant_id = p.tenant_id and ap.id = p.appointment_id
      left join public.branches ab on ab.id = ap.branch_id
      left join public.memberships dm on dm.id = ap.doctor_id
      left join public.profiles dpr on dpr.id = dm.user_id
    ), '[]'::jsonb)
  ) into v_out;
  return v_out;
end;
$$;

revoke all on function public.list_agenda_tasks(uuid, date, date) from public, anon;
grant execute on function public.list_agenda_tasks(uuid, date, date) to authenticated;
revoke all on function public.list_tasks(uuid, text, public.task_status, date, uuid, uuid, integer, integer) from public, anon;
grant execute on function public.list_tasks(uuid, text, public.task_status, date, uuid, uuid, integer, integer) to authenticated;

-- -----------------------------------------------------------------------------
-- pg_cron (en Supabase). En el PG de pruebas no existe: se omite.
-- -----------------------------------------------------------------------------
do $do$
begin
  if exists (select 1 from pg_catalog.pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron with schema pg_catalog;
    perform cron.schedule('dentro-confirmar-citas', '*/15 * * * *', 'select private.run_confirm_tasks()');
  else
    raise notice 'pg_cron no está disponible: «Confirmar cita» no se programa (solo pruebas locales)';
  end if;
end
$do$;
