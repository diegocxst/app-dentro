-- =============================================================================
-- ROLLBACK de 20261211000300_notifications.sql
-- DESTRUCTIVO: borra las notificaciones. SOLO en desarrollo con datos ficticios y con
-- aprobación explícita de Diego. NUNCA en producción.
-- =============================================================================
begin;

drop function if exists public.delete_task(uuid);
drop function if exists public.open_notifications(uuid, uuid, uuid);
drop function if exists public.list_notifications(uuid, text, integer, integer);
drop trigger if exists tasks_notify on public.tasks;
drop function if exists private.notify_task_change();
drop function if exists private.can_see_notification(public.notifications);
drop table if exists public.notifications;
drop function if exists private.ensure_due_notifications(uuid, uuid);
drop function if exists private.mark_task_seen_from(uuid, uuid);
drop function if exists private.my_membership_id(uuid);

do $$
begin
  if to_regclass('supabase_migrations.schema_migrations') is not null then
    delete from supabase_migrations.schema_migrations where version = '20261211000300';
  end if;
end $$;

commit;
