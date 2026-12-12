-- =============================================================================
-- 0042 · Momentos de aviso de las tareas (E3 · M8-A, ajuste de Diego)
--
-- Reglas (2026-12-11, ver docs/decisiones.md):
--   * Crear una tarea NO avisa (salvo «Te asignaron una tarea» a otra persona, que se
--     queda como está).
--   * Con hora: avisa a la hora de la tarea ('task_due') y a la hora del recordatorio
--     ('task_reminder'). Sin hora: avisa a las 7:00 (hora de la clínica) de su día.
--   * «Tarea vencida» se mantiene: a las 7:00 del día siguiente si sigue pendiente.
--   * Nada avisa si su momento ya había pasado al agendarla: tasks.schedule_set_at guarda
--     cuándo se fijaron fecha, hora o recordatorio (al crearla o al cambiarlos); al
--     cambiarlos, los avisos de horario sin abrir de esa tarea se quitan.
-- Rollback: supabase/rollback/20261211000500_task_notice_timing.down.sql
-- =============================================================================

alter table public.tasks add column schedule_set_at timestamptz not null default now();
-- Las que ya existen cuentan desde que se crearon.
update public.tasks set schedule_set_at = created_at;

create or replace function private.task_schedule_changed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.schedule_set_at := now();
  elsif new.due_date is distinct from old.due_date or new.due_time is distinct from old.due_time
     or new.remind_minutes is distinct from old.remind_minutes then
    new.schedule_set_at := now();
    delete from public.notifications
    where task_id = new.id and kind in ('task_due', 'task_overdue', 'task_reminder') and opened_at is null;
  end if;
  return new;
end;
$$;
revoke all on function private.task_schedule_changed() from public, anon, authenticated;
create trigger tasks_schedule_changed before insert or update of due_date, due_time, remind_minutes on public.tasks
  for each row execute function private.task_schedule_changed();

create or replace function private.ensure_due_notifications(p_tenant uuid, p_member uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tz text := private.tenant_tz(p_tenant);
begin
  -- Momento de cada aviso de tarea (hora de la clínica). Solo avisa si ese momento llegó
  -- después de agendarla (schedule_set_at): crear o mover una tarea nunca avisa al instante.
  with mine as (
    select t.*,
      case when t.due_time is not null then (t.due_date + t.due_time) at time zone v_tz
           else (t.due_date + time '07:00') at time zone v_tz end as due_at,
      ((t.due_date + 1) + time '07:00') at time zone v_tz as overdue_at
    from public.tasks t
    where t.tenant_id = p_tenant and t.assigned_to = p_member and t.status = 'pendiente'
  ), moments as (
    select id, tenant_id, due_date, 'task_due' as kind, due_at as at, schedule_set_at from mine
    union all
    select id, tenant_id, due_date, 'task_overdue', overdue_at, schedule_set_at from mine
    union all
    select id, tenant_id, due_date, 'task_reminder', due_at - make_interval(mins => remind_minutes), schedule_set_at
    from mine where due_time is not null and remind_minutes is not null
  )
  insert into public.notifications (tenant_id, recipient, kind, task_id, ref_date)
  select m.tenant_id, p_member, m.kind, m.id, m.due_date
  from moments m
  where m.at <= now() and m.at > m.schedule_set_at
    -- Ya vencida: no se manda además «es hoy» atrasado.
    and not (m.kind = 'task_due' and exists (select 1 from moments o where o.id = m.id and o.kind = 'task_overdue' and o.at <= now()))
  on conflict do nothing;

  -- Presupuestos que capturé, presentados o en duda, 3 días sin seguimiento.
  insert into public.notifications (tenant_id, recipient, kind, quote_id, ref_date)
  select q.tenant_id, p_member, 'quote_no_reply', q.id, (coalesce(q.last_followup_at, q.sent_at, q.status_changed_at) at time zone v_tz)::date
  from public.quotes q
  join public.memberships m on m.id = p_member and m.tenant_id = q.tenant_id and m.user_id = q.created_by
  where q.tenant_id = p_tenant and q.status in ('presentado', 'en_duda') and m.role <> 'doctor_intern'
    and coalesce(q.last_followup_at, q.sent_at, q.status_changed_at) <= now() - interval '3 days'
  on conflict do nothing;
end;
$$;
revoke all on function private.ensure_due_notifications(uuid, uuid) from public, anon, authenticated;
