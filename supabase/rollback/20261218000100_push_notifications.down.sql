-- =============================================================================
-- ROLLBACK · 20261218000100_push_notifications (0058, notificaciones en el celular)
-- Quita el proceso de cada minuto, los dispositivos y las marcas de envío. Los avisos de
-- las campanas se conservan. Las extensiones pg_cron y pg_net se quedan.
-- =============================================================================
do $do$
begin
  if to_regclass('cron.job') is not null then
    if exists (select 1 from cron.job where jobname = 'dentro-notificaciones') then
      perform cron.unschedule('dentro-notificaciones');
    end if;
  end if;
end
$do$;

drop function if exists public.claim_push(text, timestamptz);
drop function if exists public.drop_push_subscriptions(uuid[]);
drop function if exists public.push_public_key();
drop function if exists public.save_push_subscription(text, text, text);
drop function if exists public.remove_push_subscription(text);
drop function if exists public.has_push_subscription(text);
drop function if exists private.run_push(timestamptz);
drop function if exists private.push_pending(timestamptz);
drop function if exists private.act_as(uuid);
drop function if exists private.is_push_night(timestamptz, text);
drop trigger if exists notifications_reset_pushed on public.notifications;
drop trigger if exists platform_notifications_reset_pushed on public.platform_notifications;
drop function if exists private.reset_pushed();
drop index if exists public.notifications_to_push_idx;
drop index if exists public.platform_notifications_to_push_idx;
alter table public.notifications drop column if exists pushed_at;
alter table public.platform_notifications drop column if exists pushed_at;
drop table if exists private.push_subscriptions;
drop table if exists private.push_config;
