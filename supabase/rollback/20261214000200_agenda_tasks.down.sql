-- =============================================================================
-- ROLLBACK · 20261214000200_agenda_tasks (0045, tareas en la agenda y «Confirmar cita»)
-- Quita el proceso de pg_cron, los triggers y las tareas automáticas de las citas, y
-- regresa notify_task_change (0040) y list_tasks (0039) a como estaban.
-- La extensión pg_cron se queda (puede tener otros trabajos).
-- =============================================================================

do $do$
begin
  -- Anidado: cron.job solo se resuelve si existe (en el PG de pruebas no).
  if to_regclass('cron.job') is not null then
    if exists (select 1 from cron.job where jobname = 'dentro-confirmar-citas') then
      perform cron.unschedule('dentro-confirmar-citas');
    end if;
  end if;
end
$do$;

drop trigger if exists appointments_confirm_task on public.appointments;
drop function if exists private.appointment_confirm_task();
drop function if exists private.run_confirm_tasks(timestamptz);
drop function if exists private.confirm_window_open(timestamptz, text, timestamptz);
drop function if exists private.create_confirm_task(public.appointments, text);
drop function if exists private.confirm_assignee(uuid, uuid);
drop function if exists public.list_agenda_tasks(uuid, date, date);

-- Las tareas de «Confirmar cita» dependen de la cita: se quitan con sus avisos.
delete from public.notifications where task_id in (select id from public.tasks where appointment_id is not null);
delete from public.tasks where appointment_id is not null;
drop index if exists public.tasks_assigned_time_idx;
drop index if exists public.tasks_appointment_day_uidx;
alter table public.tasks drop constraint if exists tasks_appointment_day_check;
alter table public.tasks drop constraint if exists tasks_appointment_fk;
alter table public.tasks drop column if exists appointment_day;
alter table public.tasks drop column if exists appointment_id;

-- notify_task_change como en la 0040.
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
  -- Te la asignaron (al crearla o al reasignarla) y no fuiste tú.
  if (tg_op = 'INSERT' or new.assigned_to is distinct from old.assigned_to)
     and new.status = 'pendiente' and new.assigned_to is distinct from v_actor then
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

-- list_tasks como en la 0039.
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
        'quote_id', p.quote_id, 'quote_folio', q.folio
      ) order by
        case when coalesce(p_status, 'pendiente') = 'pendiente' then p.due_date end asc,
        case when coalesce(p_status, 'pendiente') = 'pendiente' then p.due_time end asc nulls last,
        p.updated_at desc, p.id)
      from page p
      left join public.patients pa on pa.id = p.patient_id
      left join public.leads l on l.id = p.lead_id
      left join public.quotes q on q.id = p.quote_id
    ), '[]'::jsonb)
  ) into v_out;
  return v_out;
end;
$$;
