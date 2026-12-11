-- =============================================================================
-- 0041 · Recordatorio previo de las tareas (E3 · M8-A, ajuste de Diego)
--
-- Reglas (2026-12-11, ver docs/decisiones.md):
--   * Una tarea con hora puede llevar un recordatorio: a la hora, 10 o 30 minutos,
--     1 o 2 horas, o 1 día antes (tasks.remind_minutes; NULL = sin recordatorio).
--   * Sin hora no hay recordatorio (la tarea ya avisa el día que toca).
--   * Al llegar el momento, a quien tiene la tarea le llega la notificación
--     'task_reminder' (una sola vez por tarea y fecha). Se crea al leer las
--     notificaciones; la campana se actualiza cada minuto mientras la app está abierta.
--   * Se elige con set_task_reminder (quien puede editar la tarea, solo pendientes).
-- Rollback: supabase/rollback/20261211000400_task_reminders.down.sql
-- =============================================================================

alter table public.tasks add column remind_minutes integer
  check (remind_minutes in (0, 10, 30, 60, 120, 1440));
alter table public.tasks add constraint tasks_reminder_needs_time check (remind_minutes is null or due_time is not null);

alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check
  check (kind in ('task_assigned', 'task_due', 'task_overdue', 'task_closed', 'task_reminder', 'quote_no_reply', 'event'));
alter table public.notifications add constraint notifications_task_kind_check check (kind <> 'task_reminder' or task_id is not null);
drop index public.notifications_once_idx;
create unique index notifications_once_idx on public.notifications (recipient, kind, task_id, quote_id, ref_date) nulls not distinct
  where kind in ('task_due', 'task_overdue', 'task_reminder', 'quote_no_reply');

-- Si se le quita la hora a la tarea, se quita su recordatorio.
create or replace function private.clear_reminder_without_time()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.due_time is null then
    new.remind_minutes := null;
  end if;
  return new;
end;
$$;
revoke all on function private.clear_reminder_without_time() from public, anon, authenticated;
create trigger tasks_clear_reminder before update of due_time on public.tasks
  for each row execute function private.clear_reminder_without_time();

create or replace function private.ensure_due_notifications(p_tenant uuid, p_member uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone private.tenant_tz(p_tenant))::date;
begin
  insert into public.notifications (tenant_id, recipient, kind, task_id, ref_date)
  select t.tenant_id, t.assigned_to, case when t.due_date = v_today then 'task_due' else 'task_overdue' end, t.id, t.due_date
  from public.tasks t
  where t.tenant_id = p_tenant and t.assigned_to = p_member and t.status = 'pendiente' and t.due_date <= v_today
  on conflict do nothing;

  -- Recordatorio previo (0041): cuando llega «hora de la tarea − minutos elegidos».
  insert into public.notifications (tenant_id, recipient, kind, task_id, ref_date)
  select t.tenant_id, t.assigned_to, 'task_reminder', t.id, t.due_date
  from public.tasks t
  where t.tenant_id = p_tenant and t.assigned_to = p_member and t.status = 'pendiente'
    and t.due_time is not null and t.remind_minutes is not null
    and ((t.due_date + t.due_time) at time zone private.tenant_tz(p_tenant)) - make_interval(mins => t.remind_minutes) <= now()
  on conflict do nothing;

  -- Presupuestos que capturé, presentados o en duda, 3 días sin seguimiento.
  insert into public.notifications (tenant_id, recipient, kind, quote_id, ref_date)
  select q.tenant_id, p_member, 'quote_no_reply', q.id, (coalesce(q.last_followup_at, q.sent_at, q.status_changed_at) at time zone private.tenant_tz(p_tenant))::date
  from public.quotes q
  join public.memberships m on m.id = p_member and m.tenant_id = q.tenant_id and m.user_id = q.created_by
  where q.tenant_id = p_tenant and q.status in ('presentado', 'en_duda') and m.role <> 'doctor_intern'
    and coalesce(q.last_followup_at, q.sent_at, q.status_changed_at) <= now() - interval '3 days'
  on conflict do nothing;
end;
$$;
revoke all on function private.ensure_due_notifications(uuid, uuid) from public, anon, authenticated;

-- Elegir (o quitar, con NULL) el recordatorio de una tarea pendiente con hora.
create or replace function public.set_task_reminder(p_task uuid, p_minutes integer default null)
returns public.tasks
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_t public.tasks := private.require_task_writer(p_task);
begin
  if v_t.status <> 'pendiente' then
    raise exception 'Solo se edita una tarea pendiente' using errcode = '22023';
  end if;
  if p_minutes is not null and p_minutes not in (0, 10, 30, 60, 120, 1440) then
    raise exception 'Ese recordatorio no es válido' using errcode = '22023';
  end if;
  if p_minutes is not null and v_t.due_time is null then
    raise exception 'Ponle hora a la tarea para recordarte antes' using errcode = '22023';
  end if;
  if p_minutes is distinct from v_t.remind_minutes then
    update public.tasks set remind_minutes = p_minutes where id = p_task returning * into v_t;
    -- Si cambió, el aviso de antes (sin abrir) se va para que pueda volver a llegar.
    delete from public.notifications where task_id = p_task and kind = 'task_reminder' and opened_at is null;
    perform private.write_audit(v_t.tenant_id, 'task.reminder', 'task', v_t.id::text, jsonb_build_object('set', p_minutes is not null));
  end if;
  return v_t;
end;
$$;
revoke all on function public.set_task_reminder(uuid, integer) from public, anon;
grant execute on function public.set_task_reminder(uuid, integer) to authenticated;
