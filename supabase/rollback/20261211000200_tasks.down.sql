-- =============================================================================
-- ROLLBACK de 20261211000200_tasks.sql
-- DESTRUCTIVO: borra las tareas. SOLO en desarrollo con datos ficticios y con
-- aprobación explícita de Diego. NUNCA en producción.
-- =============================================================================
begin;

drop trigger if exists quotes_close_tasks on public.quotes;
drop function if exists private.close_quote_tasks();
drop function if exists public.mark_tasks_seen(uuid);
drop function if exists public.task_bell(uuid);
drop function if exists public.list_tasks(uuid, text, public.task_status, date, uuid, uuid, integer, integer);
drop function if exists public.set_task_status(uuid, public.task_status, text);
drop function if exists public.update_task(uuid, text, date, text, uuid, text);
drop function if exists public.create_task(uuid, text, date, time, uuid, text, uuid, uuid, uuid);
drop function if exists private.require_task_writer(uuid);
drop table if exists public.tasks;
drop function if exists private.can_see_task(uuid, uuid, uuid, uuid, uuid);
drop function if exists private.member_can_see_link(uuid, uuid, uuid, uuid, uuid);
drop type if exists public.task_status;

do $$
begin
  if to_regclass('supabase_migrations.schema_migrations') is not null then
    delete from supabase_migrations.schema_migrations where version = '20261211000200';
  end if;
end $$;

commit;
