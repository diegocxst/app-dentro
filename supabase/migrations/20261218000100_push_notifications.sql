-- =============================================================================
-- 0058 · Notificaciones en el celular (M16-B)
--
-- Reglas (aprobadas por Diego el 2026-12-17 y 2026-12-18, ver docs/decisiones.md):
--   * Llegan los mismos avisos de las dos campanas, también con el celular bloqueado.
--     Cada persona las activa en su celular (una fila por dispositivo).
--   * Con el título y el nombre del paciente. El texto lo arma la Edge Function
--     `send-push`; viaja cifrado para ese celular y aquí no se guarda copia.
--   * De 21:00 a 7:00 (hora de la clínica; dentro - Admin, Ciudad de México) solo salen
--     los recordatorios y las tareas con hora a su hora. Lo demás sale a las 7:00.
--   * No se envía: lo ya abierto, lo anterior a activarlas, lo que la persona ya no puede
--     ver, ni lo que lleva más de 12 horas. Cada aviso sale una vez; si un ticket o una
--     conversación sube de nuevo en la campana, vuelve a salir.
--   * `private.run_push` (pg_cron, cada minuto) crea los avisos por hora de quien tiene
--     notificaciones activas y, solo si hay algo por enviar, llama a `send-push` (pg_net).
--     La función entrega la clave de `private.push_config` para poder leer.
--   * La dirección de un dispositivo solo puede ser de Apple, Google, Mozilla o Microsoft:
--     el servidor le manda solicitudes.
-- Sin `function_url` ni `vapid_public` no se envía nada y la app no ofrece activarlas.
-- Es compatible con la versión publicada: solo agrega.
-- Rollback: supabase/rollback/20261218000100_push_notifications.down.sql
-- =============================================================================

create table private.push_config (
  id boolean primary key default true check (id),
  function_url text,
  vapid_public text,
  secret text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')
);
insert into private.push_config default values;
alter table private.push_config enable row level security;
revoke all on private.push_config from public, anon, authenticated;

create table private.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);
create index push_subscriptions_user_idx on private.push_subscriptions (user_id, created_at);
alter table private.push_subscriptions enable row level security;
revoke all on private.push_subscriptions from public, anon, authenticated;

alter table public.notifications add column pushed_at timestamptz;
alter table public.platform_notifications add column pushed_at timestamptz;
create index notifications_to_push_idx on public.notifications (created_at) where pushed_at is null and opened_at is null;
create index platform_notifications_to_push_idx on public.platform_notifications (created_at) where pushed_at is null and opened_at is null;

-- Un aviso que sube de nuevo en la campana vuelve a salir.
create or replace function private.reset_pushed()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.pushed_at := null;
  return new;
end;
$$;
revoke all on function private.reset_pushed() from public, anon, authenticated;
create trigger notifications_reset_pushed before update of created_at on public.notifications
  for each row when (new.created_at is distinct from old.created_at) execute function private.reset_pushed();
create trigger platform_notifications_reset_pushed before update of created_at on public.platform_notifications
  for each row when (new.created_at is distinct from old.created_at) execute function private.reset_pushed();

-- --------------------------------------------------------------- dispositivos --
create or replace function public.push_public_key()
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_uid();
  return (select c.vapid_public from private.push_config c where c.function_url is not null);
end;
$$;

-- Activa este dispositivo para quien llama. Si era de otra persona, pasa a ser suyo.
create or replace function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_uid();
begin
  if char_length(coalesce(p_endpoint, '')) > 1000 or coalesce(p_endpoint, '') !~
       '^https://(fcm\.googleapis\.com|jmt[0-9]+\.google\.com|updates\.push\.services\.mozilla\.com|([a-z0-9-]+\.)+push\.apple\.com|([a-z0-9-]+\.)+notify\.windows\.com)/[^[:space:]]+$'
     or coalesce(p_p256dh, '') !~ '^[A-Za-z0-9_-]{87}$' or coalesce(p_auth, '') !~ '^[A-Za-z0-9_-]{22}$' then
    raise exception 'Dispositivo no válido' using errcode = '22023';
  end if;
  insert into private.push_subscriptions as s (user_id, endpoint, p256dh, auth)
  values (v_uid, p_endpoint, p_p256dh, p_auth)
  on conflict (endpoint) do update
    set p256dh = excluded.p256dh, auth = excluded.auth, user_id = excluded.user_id,
        created_at = case when s.user_id = excluded.user_id then s.created_at else now() end;
  -- Hasta 10 dispositivos por persona: se quedan los más recientes.
  delete from private.push_subscriptions d
  where d.user_id = v_uid and d.endpoint <> p_endpoint and d.id in (
    select x.id from private.push_subscriptions x where x.user_id = v_uid and x.endpoint <> p_endpoint
    order by x.created_at desc, x.id offset 9);
end;
$$;

create or replace function public.remove_push_subscription(p_endpoint text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from private.push_subscriptions where endpoint = p_endpoint and user_id = private.require_uid();
end;
$$;

-- ¿Este dispositivo está activo para quien llama?
create or replace function public.has_push_subscription(p_endpoint text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  return exists (select 1 from private.push_subscriptions where endpoint = p_endpoint and user_id = private.require_uid());
end;
$$;

-- --------------------------------------------------------------------- envío --
create or replace function private.is_push_night(p_now timestamptz, p_tz text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select (p_now at time zone p_tz)::time >= time '21:00' or (p_now at time zone p_tz)::time < time '07:00';
$$;
revoke all on function private.is_push_night(timestamptz, text) from public, anon, authenticated;

-- Actúa como una persona dentro de esta transacción (los helpers de permisos usan auth.uid()).
create or replace function private.act_as(p_user uuid)
returns void
language sql
set search_path = ''
as $$
  select set_config('request.jwt.claim.sub', '', true),
         set_config('request.jwt.claims', case when p_user is null then '' else json_build_object('sub', p_user, 'role', 'authenticated')::text end, true);
$$;
revoke all on function private.act_as(uuid) from public, anon, authenticated;

-- Avisos por enviar, sin revisar todavía si la persona aún puede verlos.
create or replace function private.push_pending(p_now timestamptz)
returns table (source text, id uuid, user_id uuid, created_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  with people as (
    select s.user_id, min(s.created_at) as since from private.push_subscriptions s group by s.user_id
  )
  select 'clinic', n.id, p.user_id, n.created_at
  from people p
  join public.memberships m on m.user_id = p.user_id and m.status = 'active'
  join public.tenants t on t.id = m.tenant_id and t.status <> 'cancelled'
  join public.notifications n on n.tenant_id = m.tenant_id and n.recipient = m.id
  left join public.tasks k on k.id = n.task_id
  where n.pushed_at is null and n.opened_at is null
    and n.created_at >= p.since and n.created_at > p_now - interval '12 hours'
    and (n.kind = 'task_reminder' or (n.kind = 'task_due' and k.due_time is not null)
         or not private.is_push_night(p_now, private.tenant_tz(m.tenant_id)))
  union all
  select 'platform', n.id, p.user_id, n.created_at
  from people p
  join private.platform_admins a on a.user_id = p.user_id
  join public.platform_notifications n on n.recipient = p.user_id
  where n.pushed_at is null and n.opened_at is null
    and n.created_at >= p.since and n.created_at > p_now - interval '12 hours'
    and not private.is_push_night(p_now, 'America/Mexico_City');
$$;
revoke all on function private.push_pending(timestamptz) from public, anon, authenticated;

-- Proceso de cada minuto. Devuelve cuántos avisos hay por enviar. p_now solo para pruebas.
create or replace function private.run_push(p_now timestamptz default now())
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_m record;
  v_n integer;
  v_c private.push_config;
begin
  if not exists (select 1 from private.push_subscriptions) then
    return 0;
  end if;
  for v_m in
    select m.tenant_id, m.id, m.user_id from public.memberships m
    join public.tenants t on t.id = m.tenant_id and t.status <> 'cancelled'
    where m.status = 'active' and m.user_id in (select s.user_id from private.push_subscriptions s)
  loop
    -- Un error con una persona no detiene a las demás.
    begin
      perform private.act_as(v_m.user_id);
      perform private.ensure_due_notifications(v_m.tenant_id, v_m.id);
    exception when others then
      raise warning 'run_push: % en la membresía %', sqlstate, v_m.id;
    end;
  end loop;
  perform private.act_as(null);
  if exists (select 1 from private.platform_admins a join private.push_subscriptions s on s.user_id = a.user_id) then
    perform private.ensure_platform_notifications();
  end if;

  select count(*) into v_n from private.push_pending(p_now);
  select * into v_c from private.push_config;
  if v_n > 0 and v_c.function_url is not null and v_c.vapid_public is not null
     and exists (select 1 from pg_catalog.pg_extension where extname = 'pg_net') then
    execute 'select net.http_post(url := $1, body := ''{}''::jsonb, headers := $2)'
      using v_c.function_url, jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', v_c.secret);
  end if;
  return v_n;
end;
$$;
revoke all on function private.run_push(timestamptz) from public, anon, authenticated;

-- Los avisos por enviar, por persona, con sus dispositivos. Quedan marcados como enviados
-- (nunca se repiten, aunque falle el envío). Solo para `send-push`.
create or replace function public.claim_push(p_secret text, p_now timestamptz default now())
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_u uuid;
  v_ids uuid[];
  v_items jsonb;
  v_out jsonb := '[]'::jsonb;
begin
  if not exists (select 1 from private.push_config c where c.secret = p_secret) then
    raise exception 'Sin acceso' using errcode = '42501';
  end if;
  for v_u in select distinct p.user_id from private.push_pending(p_now) p limit 200 loop
    perform private.act_as(v_u);

    with taken as (
      update public.notifications n set pushed_at = now()
      where n.pushed_at is null and n.id in (select p.id from private.push_pending(p_now) p where p.source = 'clinic' and p.user_id = v_u)
      returning n.id
    )
    select coalesce(array_agg(id), '{}') into v_ids from taken;

    select coalesce(jsonb_agg(jsonb_build_object(
      'source', 'clinic', 'id', n.id, 'tenant_id', n.tenant_id, 'kind', n.kind, 'created_at', n.created_at,
      'actor_name', coalesce(nullif(btrim(am.display_name), ''), nullif(btrim(ap.full_name), '')),
      'task_id', n.task_id, 'task_title', t.title, 'task_status', t.status, 'due_time', to_char(t.due_time, 'HH24:MI'),
      'quote_id', n.quote_id, 'quote_folio', q.folio,
      'patient_name', pa.full_name, 'lead_name', l.full_name,
      'event_id', n.event_id, 'event_title', e.title, 'event_starts_at', e.starts_at, 'event_all_day', e.all_day, 'event_for_team', e.for_team,
      'notice_days', n.notice_days,
      'plan_kind', case when n.kind in ('plan_changed', 'account_active') then tn.kind end,
      'ticket_id', n.ticket_id, 'ticket_subject', st.subject,
      'announcement_id', n.announcement_id, 'announcement_title', an.title, 'announcement_from_platform', an.from_platform
    ) order by n.created_at, n.id), '[]'::jsonb) into v_items
    from public.notifications n
    left join public.tasks t on t.id = n.task_id
    left join public.quotes q on q.id = coalesce(n.quote_id, t.quote_id)
    left join public.patients pa on pa.id = coalesce(t.patient_id, q.patient_id)
    left join public.leads l on l.id = t.lead_id
    left join public.calendar_events e on e.id = n.event_id
    left join public.memberships am on am.id = n.actor
    left join public.profiles ap on ap.id = am.user_id
    left join public.tenants tn on tn.id = n.tenant_id
    left join public.support_tickets st on st.id = n.ticket_id
    left join public.announcements an on an.id = n.announcement_id
    where n.id = any (v_ids) and private.can_see_notification(n);

    with taken as (
      update public.platform_notifications n set pushed_at = now()
      where n.pushed_at is null and n.id in (select p.id from private.push_pending(p_now) p where p.source = 'platform' and p.user_id = v_u)
      returning n.id
    )
    select coalesce(array_agg(id), '{}') into v_ids from taken;

    select v_items || coalesce(jsonb_agg(jsonb_build_object(
      'source', 'platform', 'id', n.id, 'kind', n.kind, 'created_at', n.created_at,
      'tenant_name', tn.display_name, 'ticket_id', n.ticket_id, 'ticket_subject', st.subject, 'ticket_kind', st.kind,
      'visitor_chat_id', n.visitor_chat_id, 'visitor_name', vc.name
    ) order by n.created_at, n.id), '[]'::jsonb) into v_items
    from public.platform_notifications n
    left join public.tenants tn on tn.id = n.tenant_id
    left join public.support_tickets st on st.id = n.ticket_id
    left join private.visitor_chats vc on vc.id = n.visitor_chat_id
    where n.id = any (v_ids)
      and (n.kind not in ('tenant_trial_ending', 'tenant_trial_expired')
           or (tn.status = 'active' and tn.trial_ends_at is not null
               and (tn.trial_ends_at at time zone private.tenant_tz(tn.id))::date = n.ref_date));

    if jsonb_array_length(v_items) > 0 then
      v_out := v_out || jsonb_build_array(jsonb_build_object('items', v_items, 'targets', (
        select jsonb_agg(jsonb_build_object('id', s.id, 'endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth) order by s.created_at)
        from private.push_subscriptions s where s.user_id = v_u)));
    end if;
  end loop;
  perform private.act_as(null);
  return v_out;
end;
$$;

-- Quita los dispositivos que ya no existen (el servicio respondió 404 o 410).
create or replace function public.drop_push_subscriptions(p_ids uuid[])
returns void
language sql
security definer
set search_path = ''
as $$
  delete from private.push_subscriptions where id = any (p_ids);
$$;

-- --------------------------------------------------------------- privilegios --
revoke all on function public.push_public_key() from public, anon;
grant execute on function public.push_public_key() to authenticated;
revoke all on function public.save_push_subscription(text, text, text) from public, anon;
grant execute on function public.save_push_subscription(text, text, text) to authenticated;
revoke all on function public.remove_push_subscription(text) from public, anon;
grant execute on function public.remove_push_subscription(text) to authenticated;
revoke all on function public.has_push_subscription(text) from public, anon;
grant execute on function public.has_push_subscription(text) to authenticated;
revoke all on function public.claim_push(text, timestamptz) from public, anon, authenticated;
grant execute on function public.claim_push(text, timestamptz) to service_role;
revoke all on function public.drop_push_subscriptions(uuid[]) from public, anon, authenticated;
grant execute on function public.drop_push_subscriptions(uuid[]) to service_role;

-- pg_cron y pg_net (en Supabase). En el PG de pruebas no existen: se omite.
do $do$
begin
  if exists (select 1 from pg_catalog.pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_net;
  end if;
  if exists (select 1 from pg_catalog.pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron with schema pg_catalog;
    perform cron.schedule('dentro-notificaciones', '* * * * *', 'select private.run_push()');
  else
    raise notice 'pg_cron no está disponible: las notificaciones no se programan (solo pruebas locales)';
  end if;
end
$do$;
