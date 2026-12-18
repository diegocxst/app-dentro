-- =============================================================================
-- 0057 · Chat para visitantes de dentro.mx (M14-B2)
--
-- Reglas (aprobadas por Diego el 2026-12-17, ver docs/decisiones.md):
--   * Un visitante sin cuenta deja su nombre, UN contacto (WhatsApp o correo) y su mensaje.
--   * La plataforma contesta desde dentro - Admin («Mensajes de visitantes») y el visitante
--     lo ve al volver en el mismo navegador. Estatus: nuevo, contestado o cerrado.
--   * Aviso en la campana de la plataforma: conversación nueva y cada respuesta del
--     visitante (uno sin abrir por conversación y tipo).
-- Valores por omisión (Claude; Diego los confirma en la prueba guiada):
--   * Contestar pasa a «contestado»; si el visitante vuelve a escribir, regresa a «nuevo»
--     (también si estaba cerrada).
--   * Límites contra abuso: 5 conversaciones por conexión al día, 200 en total al día, 10
--     mensajes del visitante cada 10 minutos y 200 mensajes por conversación. Errores DC001.
--   * De la conexión solo se guarda una huella (no la IP) y se borra al pasar un día.
-- Seguridad:
--   * Las tablas viven en `private`: nadie las lee desde la app. `anon` y `authenticated` no
--     ejecutan las funciones del visitante; solo la Edge Function `visitor-chat`
--     (service_role). Al visitante lo identifica un token al azar de su navegador; aquí
--     solo se guarda su SHA-256.
--   * Las clínicas no ven nada de esto; solo la plataforma (superadmin).
--   * `list_platform_notifications` excluye estos avisos salvo con `p_visitors`: la versión
--     publicada de la app no los conoce y su campana fallaría.
-- Rollback: supabase/rollback/20261217000400_visitor_chat.down.sql
-- =============================================================================

-- ------------------------------------------------------------------ tablas ----
create table private.visitor_chats (
  id uuid primary key default gen_random_uuid(),
  number bigint generated always as identity unique,
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  name text not null check (coalesce(char_length(btrim(name)), 0) between 2 and 80),
  phone_e164 text check (phone_e164 ~ '^\+[1-9][0-9]{7,14}$'),
  email text check (char_length(email) <= 254 and email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'),
  status text not null default 'nuevo' check (status in ('nuevo', 'contestado', 'cerrado')),
  last_from text not null default 'visitor' check (last_from in ('visitor', 'platform')),
  privacy_version text not null check (char_length(privacy_version) between 1 and 60),
  ip_hash text check (ip_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  last_message_at timestamptz not null default now(),
  constraint visitor_chats_one_contact_check check (num_nonnulls(phone_e164, email) = 1)
);
create index visitor_chats_status_idx on private.visitor_chats (status, last_message_at desc);
create index visitor_chats_created_idx on private.visitor_chats (created_at);
create index visitor_chats_ip_idx on private.visitor_chats (ip_hash, created_at) where ip_hash is not null;

create table private.visitor_messages (
  id uuid primary key default gen_random_uuid(),
  chat_id uuid not null references private.visitor_chats (id) on delete cascade,
  author uuid references auth.users (id) on delete set null,
  from_platform boolean not null default false,
  body text not null check (coalesce(char_length(btrim(body)), 0) between 1 and 2000),
  created_at timestamptz not null default clock_timestamp()
);
create index visitor_messages_chat_idx on private.visitor_messages (chat_id, created_at);
create index visitor_messages_author_idx on private.visitor_messages (author) where author is not null;

alter table private.visitor_chats enable row level security;
alter table private.visitor_messages enable row level security;
revoke all on private.visitor_chats, private.visitor_messages from public, anon, authenticated;

-- ------------------------------------------------------------------ avisos ----
alter table public.platform_notifications add column visitor_chat_id uuid references private.visitor_chats (id) on delete cascade;
alter table public.platform_notifications drop constraint platform_notifications_kind_check;
alter table public.platform_notifications add constraint platform_notifications_kind_check
  check (kind in ('tenant_new', 'tenant_trial_ending', 'tenant_trial_expired', 'space_db', 'space_storage', 'ticket_new', 'ticket_message',
                  'visitor_new', 'visitor_message'));
alter table public.platform_notifications drop constraint platform_notifications_ref_date_check;
alter table public.platform_notifications add constraint platform_notifications_ref_date_check
  check (kind in ('tenant_new', 'ticket_new', 'ticket_message', 'visitor_new', 'visitor_message') or ref_date is not null);
alter table public.platform_notifications add constraint platform_notifications_visitor_check
  check ((kind like 'visitor_%') = (visitor_chat_id is not null));
create index platform_notifications_visitor_idx on public.platform_notifications (visitor_chat_id) where visitor_chat_id is not null;

-- A cada superadmin. Uno sin abrir por conversación y tipo: si ya hay uno, sube al principio.
create or replace function private.notify_visitor_platform(p_chat uuid, p_kind text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_u uuid;
begin
  for v_u in select pa.user_id from private.platform_admins pa loop
    update public.platform_notifications set created_at = now()
    where recipient = v_u and kind = p_kind and visitor_chat_id = p_chat and opened_at is null;
    if not found then
      insert into public.platform_notifications (recipient, kind, visitor_chat_id) values (v_u, p_kind, p_chat);
    end if;
  end loop;
end;
$$;
revoke all on function private.notify_visitor_platform(uuid, text) from public, anon, authenticated;

-- Lo que ve el visitante: estatus, su nombre y los mensajes (sin quién contestó).
create or replace function private.visitor_chat_view(p_chat uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'name', c.name, 'status', c.status,
    'messages', coalesce((
      select jsonb_agg(jsonb_build_object('id', m.id, 'body', m.body, 'from_platform', m.from_platform, 'created_at', m.created_at)
                       order by m.created_at, m.id)
      from private.visitor_messages m where m.chat_id = c.id
    ), '[]'::jsonb))
  from private.visitor_chats c where c.id = p_chat;
$$;
revoke all on function private.visitor_chat_view(uuid) from public, anon, authenticated;

-- ------------------------------------------- visitante (solo service_role) ----
-- Empieza una conversación con su primer mensaje.
create or replace function public.visitor_chat_start(p_token_hash text, p_name text, p_phone text, p_email text, p_body text, p_privacy_version text, p_ip_hash text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_phone text := nullif(btrim(coalesce(p_phone, '')), '');
  v_email text := nullif(lower(btrim(coalesce(p_email, ''))), '');
begin
  if coalesce(p_token_hash, '') !~ '^[0-9a-f]{64}$' or (p_ip_hash is not null and p_ip_hash !~ '^[0-9a-f]{64}$')
     or coalesce(char_length(p_privacy_version), 0) not between 1 and 60 then
    raise exception 'Solicitud no válida' using errcode = '22023';
  end if;
  if coalesce(char_length(btrim(p_name)), 0) not between 2 and 80 then
    raise exception 'Escribe tu nombre' using errcode = '22023';
  end if;
  if num_nonnulls(v_phone, v_email) <> 1 then
    raise exception 'Deja tu WhatsApp o tu correo' using errcode = '22023';
  end if;
  if v_phone !~ '^\+[1-9][0-9]{7,14}$' then
    raise exception 'Revisa tu WhatsApp' using errcode = '22023';
  end if;
  if char_length(v_email) > 254 or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    raise exception 'Revisa tu correo' using errcode = '22023';
  end if;
  if coalesce(char_length(btrim(p_body)), 0) not between 1 and 2000 then
    raise exception 'Escribe tu mensaje (hasta 2000 letras)' using errcode = '22023';
  end if;

  -- Los conteos van de uno en uno: dos llamadas a la vez no se saltan el límite.
  perform pg_advisory_xact_lock(hashtextextended('visitor_chat_start', 0));
  update private.visitor_chats set ip_hash = null where ip_hash is not null and created_at <= now() - interval '1 day';
  if (select count(*) from private.visitor_chats where created_at > now() - interval '1 day') >= 200
     or (p_ip_hash is not null and (select count(*) from private.visitor_chats where ip_hash = p_ip_hash) >= 5) then
    raise exception 'Demasiadas conversaciones' using errcode = 'DC001';
  end if;

  insert into private.visitor_chats (token_hash, name, phone_e164, email, privacy_version, ip_hash)
  values (p_token_hash, btrim(p_name), v_phone, v_email, p_privacy_version, p_ip_hash)
  returning id into v_id;
  insert into private.visitor_messages (chat_id, body) values (v_id, btrim(p_body));
  perform private.notify_visitor_platform(v_id, 'visitor_new');
  return private.visitor_chat_view(v_id);
end;
$$;

-- El visitante escribe otra vez: la conversación regresa a «nuevo».
create or replace function public.visitor_chat_send(p_token_hash text, p_body text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_c private.visitor_chats;
begin
  select * into v_c from private.visitor_chats where token_hash = p_token_hash for update;
  if v_c.id is null then
    raise exception 'Conversación no encontrada' using errcode = 'P0002';
  end if;
  if coalesce(char_length(btrim(p_body)), 0) not between 1 and 2000 then
    raise exception 'Escribe tu mensaje (hasta 2000 letras)' using errcode = '22023';
  end if;
  if (select count(*) from private.visitor_messages where chat_id = v_c.id and not from_platform and created_at > now() - interval '10 minutes') >= 10
     or (select count(*) from private.visitor_messages where chat_id = v_c.id) >= 200 then
    raise exception 'Demasiados mensajes' using errcode = 'DC001';
  end if;
  insert into private.visitor_messages (chat_id, body) values (v_c.id, btrim(p_body));
  update private.visitor_chats set status = 'nuevo', last_from = 'visitor', last_message_at = now() where id = v_c.id;
  perform private.notify_visitor_platform(v_c.id, 'visitor_message');
  return private.visitor_chat_view(v_c.id);
end;
$$;

-- El visitante vuelve: lee su conversación.
create or replace function public.visitor_chat_read(p_token_hash text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  select id into v_id from private.visitor_chats where token_hash = p_token_hash;
  if v_id is null then
    raise exception 'Conversación no encontrada' using errcode = 'P0002';
  end if;
  return private.visitor_chat_view(v_id);
end;
$$;

-- -------------------------------------------------- plataforma (superadmin) ----
-- Bandeja: primero las que esperan respuesta y al final las cerradas.
create or replace function public.platform_visitor_chats(p_status text default null, p_search text default null, p_limit integer default 25, p_offset integer default 0)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_limit integer := least(greatest(coalesce(p_limit, 25), 1), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_q text := nullif(btrim(coalesce(p_search, '')), '');
  v_out jsonb;
begin
  perform private.require_platform_admin();
  if p_status is not null and p_status not in ('nuevo', 'contestado', 'cerrado') then
    raise exception 'Filtro no válido' using errcode = '22023';
  end if;
  if char_length(v_q) > 120 then
    raise exception 'Búsqueda muy larga' using errcode = '22023';
  end if;
  with found as (
    select c.*, case c.status when 'nuevo' then 0 when 'contestado' then 1 else 2 end as rank
    from private.visitor_chats c
    where (p_status is null or c.status = p_status)
      and (v_q is null or c.name ilike '%' || v_q || '%' or c.email ilike '%' || v_q || '%'
           or c.phone_e164 like '%' || nullif(regexp_replace(v_q, '[^0-9]', '', 'g'), '') || '%' or c.number::text = ltrim(v_q, '#'))
  ), page as (
    select * from found order by rank, last_message_at desc, id limit v_limit offset v_offset
  )
  select jsonb_build_object(
    'total', (select count(*) from found),
    'waiting', (select count(*) from private.visitor_chats where status = 'nuevo'),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id, 'number', p.number, 'name', p.name, 'phone', p.phone_e164, 'email', p.email, 'status', p.status,
        'last_from', p.last_from, 'created_at', p.created_at, 'last_message_at', p.last_message_at,
        'preview', (select left(m.body, 140) from private.visitor_messages m where m.chat_id = p.id order by m.created_at desc, m.id desc limit 1)
      ) order by p.rank, p.last_message_at desc, p.id)
      from page p
    ), '[]'::jsonb)
  ) into v_out;
  return v_out;
end;
$$;

create or replace function public.platform_visitor_chat(p_chat uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_c private.visitor_chats;
begin
  perform private.require_platform_admin();
  select * into v_c from private.visitor_chats where id = p_chat;
  if v_c.id is null then
    raise exception 'Conversación no encontrada' using errcode = 'P0002';
  end if;
  return private.visitor_chat_view(v_c.id) || jsonb_build_object(
    'id', v_c.id, 'number', v_c.number, 'phone', v_c.phone_e164, 'email', v_c.email,
    'last_from', v_c.last_from, 'created_at', v_c.created_at, 'last_message_at', v_c.last_message_at);
end;
$$;

-- Contestar: pasa a «contestado» y marca leídos mis avisos de esta conversación.
create or replace function public.platform_reply_visitor(p_chat uuid, p_body text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  perform private.require_platform_admin();
  if coalesce(char_length(btrim(p_body)), 0) not between 1 and 2000 then
    raise exception 'Escribe tu respuesta (hasta 2000 letras)' using errcode = '22023';
  end if;
  select id into v_id from private.visitor_chats where id = p_chat for update;
  if v_id is null then
    raise exception 'Conversación no encontrada' using errcode = 'P0002';
  end if;
  insert into private.visitor_messages (chat_id, author, from_platform, body) values (v_id, (select auth.uid()), true, btrim(p_body));
  update private.visitor_chats set status = 'contestado', last_from = 'platform', last_message_at = now() where id = v_id;
  update public.platform_notifications set opened_at = now()
  where visitor_chat_id = v_id and recipient = (select auth.uid()) and opened_at is null;
  return jsonb_build_object('status', 'contestado');
end;
$$;

-- Cambiar el estatus sin escribir (p. ej. ya le contestaste por WhatsApp).
create or replace function public.platform_set_visitor_status(p_chat uuid, p_status text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_platform_admin();
  if p_status is null or p_status not in ('nuevo', 'contestado', 'cerrado') then
    raise exception 'Estatus no válido' using errcode = '22023';
  end if;
  update private.visitor_chats set status = p_status where id = p_chat;
  if not found then
    raise exception 'Conversación no encontrada' using errcode = 'P0002';
  end if;
  return jsonb_build_object('status', p_status);
end;
$$;

-- Igual que en 0053, más los avisos de visitantes (solo si la app los pide).
drop function public.list_platform_notifications(text, integer, integer);
create function public.list_platform_notifications(p_scope text default 'recent', p_limit integer default 20, p_offset integer default 0, p_visitors boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
  v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_out jsonb;
begin
  perform private.require_platform_admin();
  if p_scope not in ('recent', 'all') then
    raise exception 'Filtro no válido' using errcode = '22023';
  end if;
  perform private.ensure_platform_notifications();

  with mine as (
    select n.* from public.platform_notifications n
    left join public.tenants t on t.id = n.tenant_id
    where n.recipient = v_me
      and (p_visitors is true or n.visitor_chat_id is null)
      and (n.kind not in ('tenant_trial_ending', 'tenant_trial_expired')
           or (t.status = 'active' and t.trial_ends_at is not null
               and (t.trial_ends_at at time zone private.tenant_tz(t.id))::date = n.ref_date))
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
        'id', p.id, 'kind', p.kind, 'created_at', p.created_at, 'opened_at', p.opened_at,
        'tenant_id', p.tenant_id, 'tenant_name', t.display_name, 'tenant_kind', t.kind,
        'trial_ends_at', t.trial_ends_at, 'ref_date', p.ref_date,
        'ticket_id', p.ticket_id, 'ticket_number', st.number, 'ticket_subject', st.subject, 'ticket_kind', st.kind,
        'visitor_chat_id', p.visitor_chat_id, 'visitor_number', vc.number, 'visitor_name', vc.name
      ) order by p.created_at desc, p.id)
      from page p
      left join public.tenants t on t.id = p.tenant_id
      left join public.support_tickets st on st.id = p.ticket_id
      left join private.visitor_chats vc on vc.id = p.visitor_chat_id
    ), '[]'::jsonb)
  ) into v_out;
  return v_out;
end;
$$;

-- --------------------------------------------------------------- privilegios --
revoke all on function public.list_platform_notifications(text, integer, integer, boolean) from public, anon;
grant execute on function public.list_platform_notifications(text, integer, integer, boolean) to authenticated;
revoke all on function public.visitor_chat_start(text, text, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.visitor_chat_start(text, text, text, text, text, text, text) to service_role;
revoke all on function public.visitor_chat_send(text, text) from public, anon, authenticated;
grant execute on function public.visitor_chat_send(text, text) to service_role;
revoke all on function public.visitor_chat_read(text) from public, anon, authenticated;
grant execute on function public.visitor_chat_read(text) to service_role;
revoke all on function public.platform_visitor_chats(text, text, integer, integer) from public, anon;
grant execute on function public.platform_visitor_chats(text, text, integer, integer) to authenticated;
revoke all on function public.platform_visitor_chat(uuid) from public, anon;
grant execute on function public.platform_visitor_chat(uuid) to authenticated;
revoke all on function public.platform_reply_visitor(uuid, text) from public, anon;
grant execute on function public.platform_reply_visitor(uuid, text) to authenticated;
revoke all on function public.platform_set_visitor_status(uuid, text) from public, anon;
grant execute on function public.platform_set_visitor_status(uuid, text) to authenticated;
