-- =============================================================================
-- ROLLBACK de 20261211000400_task_reminders.sql
-- Quita el recordatorio previo y sus avisos. SOLO en desarrollo con datos ficticios y
-- con aprobación explícita de Diego. NUNCA en producción.
-- =============================================================================
begin;

drop function if exists public.set_task_reminder(uuid, integer);
drop trigger if exists tasks_clear_reminder on public.tasks;
drop function if exists private.clear_reminder_without_time();
delete from public.notifications where kind = 'task_reminder';
alter table public.notifications drop constraint if exists notifications_task_kind_check;
alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check
  check (kind in ('task_assigned', 'task_due', 'task_overdue', 'task_closed', 'quote_no_reply', 'event'));
drop index public.notifications_once_idx;
create unique index notifications_once_idx on public.notifications (recipient, kind, task_id, quote_id, ref_date) nulls not distinct
  where kind in ('task_due', 'task_overdue', 'quote_no_reply');
alter table public.tasks drop constraint if exists tasks_reminder_needs_time;
alter table public.tasks drop column if exists remind_minutes;

-- Vuelve la versión 0040 de ensure_due_notifications.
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

do $$
begin
  if to_regclass('supabase_migrations.schema_migrations') is not null then
    delete from supabase_migrations.schema_migrations where version = '20261211000400';
  end if;
end $$;

commit;
