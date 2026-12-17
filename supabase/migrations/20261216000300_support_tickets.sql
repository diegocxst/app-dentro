-- =============================================================================
-- 0053 · Ayuda y soporte: tickets (M15-B2-A)
--
-- Reglas (aprobadas por Diego el 2026-12-16, ver docs/decisiones.md):
--   * Ticket con asunto, tipo (duda, falla o plan), conversación y estatus
--     abierto / en_proceso / resuelto. Número único en toda la plataforma (#12).
--   * Todo el equipo abre tickets de duda o falla y ve los suyos; la gerencia (dueña o
--     dueño y administración) ve todos los de su clínica y es la única que pide plan.
--   * Una clínica en solo lectura (prueba vencida o suspendida) SÍ abre y contesta
--     tickets: es como pide que la activen. Cancelada, no.
--   * La plataforma (superadmin) ve todos, contesta y cambia el estatus. Solo la
--     plataforma cambia el estatus; si la clínica contesta un ticket resuelto, se abre.
--   * Texto y capturas: PNG, JPG o WebP de hasta 5 MB, hasta 3 por mensaje, en el bucket
--     privado `support-attachments` (<tenant>/<ticket>/<uuid>.<ext>). Leen y suben solo
--     quienes ven el ticket; la app pide enlaces firmados de corta duración.
--   * Avisos: a la plataforma, ticket nuevo y cada respuesta de la clínica (uno sin abrir
--     por ticket); a la clínica, respuesta o cambio de estatus de la plataforma, para
--     quien abrió el ticket y SIEMPRE también la dueña o el dueño.
--   * Auditoría sin contenido (solo tipo y estatus).
-- Rollback: supabase/rollback/20261216000300_support_tickets.down.sql
-- =============================================================================

-- ------------------------------------------------------------------ tablas ----
create table public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  number bigint generated always as identity unique,
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  created_by uuid references auth.users (id) on delete set null,
  kind text not null check (kind in ('duda', 'falla', 'plan')),
  subject text not null check (coalesce(char_length(btrim(subject)), 0) between 3 and 120),
  status text not null default 'abierto' check (status in ('abierto', 'en_proceso', 'resuelto')),
  last_from text not null default 'clinic' check (last_from in ('clinic', 'platform')),
  created_at timestamptz not null default now(),
  last_message_at timestamptz not null default now(),
  unique (tenant_id, id)
);
create index support_tickets_tenant_idx on public.support_tickets (tenant_id, last_message_at desc);
create index support_tickets_status_idx on public.support_tickets (status, last_message_at desc);
create index support_tickets_author_idx on public.support_tickets (tenant_id, created_by);

create table public.support_messages (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  ticket_id uuid not null,
  author uuid references auth.users (id) on delete set null,
  from_platform boolean not null default false,
  body text not null check (coalesce(char_length(btrim(body)), 0) between 1 and 4000),
  created_at timestamptz not null default now(),
  unique (tenant_id, id),
  foreign key (tenant_id, ticket_id) references public.support_tickets (tenant_id, id) on delete cascade
);
create index support_messages_ticket_idx on public.support_messages (tenant_id, ticket_id, created_at);

create table public.support_attachments (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  ticket_id uuid not null,
  message_id uuid not null,
  storage_path text not null unique,
  mime text not null check (mime in ('image/png', 'image/jpeg', 'image/webp')),
  size_bytes bigint not null check (size_bytes between 1 and 5242880),
  created_at timestamptz not null default now(),
  foreign key (tenant_id, message_id) references public.support_messages (tenant_id, id) on delete cascade,
  foreign key (tenant_id, ticket_id) references public.support_tickets (tenant_id, id) on delete cascade
);
create index support_attachments_message_idx on public.support_attachments (tenant_id, message_id);
create index support_attachments_ticket_idx on public.support_attachments (tenant_id, ticket_id);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('support-attachments', 'support-attachments', false, 5242880, array['image/png', 'image/jpeg', 'image/webp']);

-- ----------------------------------------------------------------- helpers ----
-- ¿Quien llama ve el ticket? Plataforma: todos. Clínica: quien lo abrió o la gerencia.
create or replace function private.can_see_ticket(p_tenant uuid, p_created_by uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.is_platform_admin()
    or (private.is_member(p_tenant)
        and (p_created_by = (select auth.uid())
             or private.has_role(p_tenant, array['owner', 'admin']::public.tenant_role[])));
$$;
revoke all on function private.can_see_ticket(uuid, uuid) from public, anon;
grant execute on function private.can_see_ticket(uuid, uuid) to authenticated;

-- ¿La ruta es <tenant>/<ticket>/<uuid>.<ext> de este ticket?
create or replace function private.is_support_path(p_tenant uuid, p_ticket uuid, p_name text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_name ~ ('^' || p_tenant::text || '/' || p_ticket::text || '/[0-9a-f-]{36}\.(png|jpg|webp)$');
$$;
grant execute on function private.is_support_path(uuid, uuid, text) to authenticated;

-- Ticket de un objeto del bucket (segundo segmento), o NULL.
create or replace function private.support_path_ticket(p_name text)
returns uuid
language sql
immutable
set search_path = ''
as $$
  select case
    when p_name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/'
    then split_part(p_name, '/', 2)::uuid
  end;
$$;
grant execute on function private.support_path_ticket(text) to authenticated;

create or replace function private.can_use_support_file(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.support_tickets t
    where t.id = private.support_path_ticket(p_name)
      and private.is_support_path(t.tenant_id, t.id, p_name)
      and private.can_see_ticket(t.tenant_id, t.created_by)
  );
$$;
revoke all on function private.can_use_support_file(text) from public, anon;
grant execute on function private.can_use_support_file(text) to authenticated;

create policy support_attachments_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'support-attachments' and (select private.can_use_support_file(name)));
create policy support_attachments_read on storage.objects
  for select to authenticated
  using (bucket_id = 'support-attachments' and (select private.can_use_support_file(name)));

-- Ticket que quien llama ve (o error P0002).
create or replace function private.require_ticket(p_ticket uuid)
returns public.support_tickets
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_t public.support_tickets;
begin
  perform private.require_uid();
  select * into v_t from public.support_tickets where id = p_ticket;
  if v_t.id is null or not private.can_see_ticket(v_t.tenant_id, v_t.created_by) then
    raise exception 'Ticket no encontrado' using errcode = 'P0002';
  end if;
  return v_t;
end;
$$;
revoke all on function private.require_ticket(uuid) from public, anon, authenticated;

-- ------------------------------------------------------------------ avisos ----
alter table public.notifications add column ticket_id uuid;
alter table public.notifications add constraint notifications_ticket_fkey
  foreign key (tenant_id, ticket_id) references public.support_tickets (tenant_id, id) on delete cascade;
alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check
  check (kind in ('task_assigned', 'task_due', 'task_overdue', 'task_closed', 'task_reminder', 'quote_no_reply', 'event',
                  'trial_ending', 'trial_expired', 'plan_changed', 'account_active', 'ticket_reply', 'ticket_status'));
alter table public.notifications add constraint notifications_ticket_kind_check
  check (kind not like 'ticket_%' or ticket_id is not null);
create index notifications_ticket_idx on public.notifications (tenant_id, ticket_id) where ticket_id is not null;

alter table public.platform_notifications add column ticket_id uuid references public.support_tickets (id) on delete cascade;
alter table public.platform_notifications drop constraint platform_notifications_kind_check;
alter table public.platform_notifications add constraint platform_notifications_kind_check
  check (kind in ('tenant_new', 'tenant_trial_ending', 'tenant_trial_expired', 'space_db', 'space_storage', 'ticket_new', 'ticket_message'));
-- Los dos CHECK de tabla de 0052 no tenían nombre: Postgres los llamó _check y _check1.
alter table public.platform_notifications drop constraint platform_notifications_check;
alter table public.platform_notifications drop constraint platform_notifications_check1;
alter table public.platform_notifications add constraint platform_notifications_ref_date_check
  check (kind in ('tenant_new', 'ticket_new', 'ticket_message') or ref_date is not null);
alter table public.platform_notifications add constraint platform_notifications_tenant_check
  check ((kind like 'tenant_%' or kind like 'ticket_%') = (tenant_id is not null));
alter table public.platform_notifications add constraint platform_notifications_ticket_check
  check ((kind like 'ticket_%') = (ticket_id is not null));
drop index public.platform_notifications_once_idx;
create unique index platform_notifications_once_idx on public.platform_notifications (recipient, kind, tenant_id, ref_date) nulls not distinct
  where kind in ('tenant_trial_ending', 'tenant_trial_expired', 'space_db', 'space_storage');
create index platform_notifications_ticket_idx on public.platform_notifications (ticket_id) where ticket_id is not null;

-- A la clínica: quien abrió el ticket y siempre la dueña o el dueño. Uno sin abrir por
-- ticket y tipo: si ya hay uno, sube al principio.
create or replace function private.notify_ticket_clinic(p_t public.support_tickets, p_kind text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_m uuid;
begin
  for v_m in
    select m.id from public.memberships m
    where m.tenant_id = p_t.tenant_id and m.status = 'active'
      and (m.user_id = p_t.created_by or m.role = 'owner')
  loop
    update public.notifications set created_at = now()
    where recipient = v_m and kind = p_kind and ticket_id = p_t.id and opened_at is null;
    if not found then
      insert into public.notifications (tenant_id, recipient, kind, ticket_id) values (p_t.tenant_id, v_m, p_kind, p_t.id);
    end if;
  end loop;
end;
$$;
revoke all on function private.notify_ticket_clinic(public.support_tickets, text) from public, anon, authenticated;

-- A cada superadmin. Igual: uno sin abrir por ticket y tipo.
create or replace function private.notify_ticket_platform(p_t public.support_tickets, p_kind text)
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
    where recipient = v_u and kind = p_kind and ticket_id = p_t.id and opened_at is null;
    if not found then
      insert into public.platform_notifications (recipient, kind, tenant_id, ticket_id) values (v_u, p_kind, p_t.tenant_id, p_t.id);
    end if;
  end loop;
end;
$$;
revoke all on function private.notify_ticket_platform(public.support_tickets, text) from public, anon, authenticated;

-- --------------------------------------------------------------------- RPC ----
-- Abrir un ticket con su primer mensaje. Devuelve { id, number, message_id }.
create or replace function public.create_support_ticket(p_tenant uuid, p_kind text, p_subject text, p_body text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_t public.support_tickets;
  v_msg uuid;
begin
  perform private.require_uid();
  if not private.is_member(p_tenant) then
    raise exception 'Sin acceso' using errcode = '42501';
  end if;
  if p_kind is null or p_kind not in ('duda', 'falla', 'plan') then
    raise exception 'Elige el tipo de ticket' using errcode = '22023';
  end if;
  if p_kind = 'plan' and not private.has_role(p_tenant, array['owner', 'admin']::public.tenant_role[]) then
    raise exception 'Solo la dueña, el dueño o la administración piden cambios de plan' using errcode = '42501';
  end if;
  if coalesce(char_length(btrim(p_subject)), 0) not between 3 and 120 then
    raise exception 'Escribe el asunto (de 3 a 120 letras)' using errcode = '22023';
  end if;
  if coalesce(char_length(btrim(p_body)), 0) not between 1 and 4000 then
    raise exception 'Escribe tu mensaje (hasta 4000 letras)' using errcode = '22023';
  end if;

  insert into public.support_tickets (tenant_id, created_by, kind, subject)
  values (p_tenant, (select auth.uid()), p_kind, btrim(p_subject))
  returning * into v_t;
  insert into public.support_messages (tenant_id, ticket_id, author, body)
  values (p_tenant, v_t.id, (select auth.uid()), btrim(p_body))
  returning id into v_msg;

  perform private.notify_ticket_platform(v_t, 'ticket_new');
  perform private.write_audit(p_tenant, 'support.ticket_opened', 'support_ticket', v_t.id::text, jsonb_build_object('kind', p_kind));
  return jsonb_build_object('id', v_t.id, 'number', v_t.number, 'message_id', v_msg);
end;
$$;

-- La clínica contesta. Un ticket resuelto se vuelve a abrir. Devuelve { message_id, status }.
create or replace function public.reply_support_ticket(p_ticket uuid, p_body text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_t public.support_tickets;
  v_msg uuid;
begin
  perform private.require_uid();
  select * into v_t from public.support_tickets where id = p_ticket for update;
  if v_t.id is null or not private.is_member(v_t.tenant_id)
     or not (v_t.created_by = (select auth.uid()) or private.has_role(v_t.tenant_id, array['owner', 'admin']::public.tenant_role[])) then
    raise exception 'Ticket no encontrado' using errcode = 'P0002';
  end if;
  if coalesce(char_length(btrim(p_body)), 0) not between 1 and 4000 then
    raise exception 'Escribe tu mensaje (hasta 4000 letras)' using errcode = '22023';
  end if;
  insert into public.support_messages (tenant_id, ticket_id, author, body)
  values (v_t.tenant_id, v_t.id, (select auth.uid()), btrim(p_body))
  returning id into v_msg;
  update public.support_tickets
  set last_message_at = now(), last_from = 'clinic', status = case when status = 'resuelto' then 'abierto' else status end
  where id = v_t.id returning * into v_t;
  perform private.notify_ticket_platform(v_t, 'ticket_message');
  return jsonb_build_object('message_id', v_msg, 'status', v_t.status);
end;
$$;

-- La plataforma contesta (y, si quiere, cambia el estatus en el mismo paso).
create or replace function public.platform_reply_ticket(p_ticket uuid, p_body text, p_status text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_t public.support_tickets;
  v_msg uuid;
begin
  perform private.require_platform_admin();
  if p_status is not null and p_status not in ('abierto', 'en_proceso', 'resuelto') then
    raise exception 'Estatus no válido' using errcode = '22023';
  end if;
  if coalesce(char_length(btrim(p_body)), 0) not between 1 and 4000 then
    raise exception 'Escribe tu respuesta (hasta 4000 letras)' using errcode = '22023';
  end if;
  select * into v_t from public.support_tickets where id = p_ticket for update;
  if v_t.id is null then
    raise exception 'Ticket no encontrado' using errcode = 'P0002';
  end if;
  insert into public.support_messages (tenant_id, ticket_id, author, from_platform, body)
  values (v_t.tenant_id, v_t.id, (select auth.uid()), true, btrim(p_body))
  returning id into v_msg;
  update public.support_tickets
  set last_message_at = now(), last_from = 'platform', status = coalesce(p_status, status)
  where id = v_t.id returning * into v_t;
  perform private.notify_ticket_clinic(v_t, 'ticket_reply');
  update public.platform_notifications set opened_at = now()
  where ticket_id = v_t.id and recipient = (select auth.uid()) and opened_at is null;
  perform private.write_audit(v_t.tenant_id, 'support.ticket_replied', 'support_ticket', v_t.id::text, jsonb_build_object('status', v_t.status));
  return jsonb_build_object('message_id', v_msg, 'status', v_t.status);
end;
$$;

-- La plataforma cambia el estatus sin escribir.
create or replace function public.platform_set_ticket_status(p_ticket uuid, p_status text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_t public.support_tickets;
  v_old text;
begin
  perform private.require_platform_admin();
  if p_status is null or p_status not in ('abierto', 'en_proceso', 'resuelto') then
    raise exception 'Estatus no válido' using errcode = '22023';
  end if;
  select * into v_t from public.support_tickets where id = p_ticket for update;
  if v_t.id is null then
    raise exception 'Ticket no encontrado' using errcode = 'P0002';
  end if;
  v_old := v_t.status;
  if v_old = p_status then
    return jsonb_build_object('status', v_old);
  end if;
  update public.support_tickets set status = p_status where id = v_t.id returning * into v_t;
  perform private.notify_ticket_clinic(v_t, 'ticket_status');
  perform private.write_audit(v_t.tenant_id, 'support.ticket_status', 'support_ticket', v_t.id::text,
    jsonb_build_object('old_status', v_old, 'new_status', p_status));
  return jsonb_build_object('status', v_t.status);
end;
$$;

-- Liga capturas ya subidas a un mensaje propio (hasta 3 por mensaje, 30 min para hacerlo).
create or replace function public.attach_support_files(p_message uuid, p_paths text[])
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_m public.support_messages;
  v_path text;
  v_obj record;
  v_n integer := 0;
begin
  perform private.require_uid();
  select * into v_m from public.support_messages where id = p_message;
  if v_m.id is null or v_m.author is distinct from (select auth.uid()) then
    raise exception 'Mensaje no encontrado' using errcode = 'P0002';
  end if;
  if v_m.created_at < now() - interval '30 minutes' then
    raise exception 'Ya no se pueden agregar capturas a este mensaje' using errcode = '22023';
  end if;
  if coalesce(cardinality(p_paths), 0) = 0
     or cardinality(p_paths) + (select count(*) from public.support_attachments where message_id = v_m.id) > 3 then
    raise exception 'Puedes adjuntar hasta 3 capturas por mensaje' using errcode = '22023';
  end if;
  foreach v_path in array p_paths loop
    if not private.is_support_path(v_m.tenant_id, v_m.ticket_id, v_path) then
      raise exception 'La captura no corresponde a este ticket' using errcode = '22023';
    end if;
    select o.metadata into v_obj from storage.objects o where o.bucket_id = 'support-attachments' and o.name = v_path;
    if not found then
      raise exception 'No encontramos la captura subida' using errcode = 'P0002';
    end if;
    insert into public.support_attachments (tenant_id, ticket_id, message_id, storage_path, mime, size_bytes)
    values (v_m.tenant_id, v_m.ticket_id, v_m.id, v_path,
      coalesce(v_obj.metadata ->> 'mimetype', 'image/png'), coalesce((v_obj.metadata ->> 'size')::bigint, 1));
    v_n := v_n + 1;
  end loop;
  return v_n;
end;
$$;

-- Tickets de mi clínica que puedo ver (los míos; la gerencia, todos). Paginado.
create or replace function public.list_support_tickets(p_tenant uuid, p_status text default null, p_limit integer default 25, p_offset integer default 0)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_limit integer := least(greatest(coalesce(p_limit, 25), 1), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_all boolean;
  v_out jsonb;
begin
  perform private.require_uid();
  if not private.is_member(p_tenant) then
    raise exception 'Sin acceso' using errcode = '42501';
  end if;
  if p_status is not null and p_status not in ('abierto', 'en_proceso', 'resuelto') then
    raise exception 'Filtro no válido' using errcode = '22023';
  end if;
  v_all := private.has_role(p_tenant, array['owner', 'admin']::public.tenant_role[]);
  with mine as (
    select t.* from public.support_tickets t
    where t.tenant_id = p_tenant and (v_all or t.created_by = (select auth.uid()))
      and (p_status is null or t.status = p_status)
  ), page as (
    select * from mine order by last_message_at desc, id limit v_limit offset v_offset
  )
  select jsonb_build_object(
    'total', (select count(*) from mine),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id, 'number', p.number, 'kind', p.kind, 'subject', p.subject, 'status', p.status,
        'last_from', p.last_from, 'created_at', p.created_at, 'last_message_at', p.last_message_at,
        'mine', p.created_by = (select auth.uid()),
        'author_name', coalesce(nullif(btrim(m.display_name), ''), nullif(btrim(pr.full_name), ''))
      ) order by p.last_message_at desc, p.id)
      from page p
      left join public.memberships m on m.tenant_id = p.tenant_id and m.user_id = p.created_by
      left join public.profiles pr on pr.id = p.created_by
    ), '[]'::jsonb)
  ) into v_out;
  return v_out;
end;
$$;

-- Un ticket con su conversación y capturas (clínica que lo ve o plataforma).
create or replace function public.get_support_ticket(p_ticket uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_t public.support_tickets := private.require_ticket(p_ticket);
begin
  return jsonb_build_object(
    'id', v_t.id, 'number', v_t.number, 'tenant_id', v_t.tenant_id, 'kind', v_t.kind, 'subject', v_t.subject,
    'status', v_t.status, 'created_at', v_t.created_at, 'last_message_at', v_t.last_message_at,
    'mine', v_t.created_by = (select auth.uid()),
    'tenant_name', (select display_name from public.tenants where id = v_t.tenant_id),
    'author_name', (select coalesce(nullif(btrim(m.display_name), ''), nullif(btrim(pr.full_name), ''))
                    from public.profiles pr
                    left join public.memberships m on m.tenant_id = v_t.tenant_id and m.user_id = pr.id
                    where pr.id = v_t.created_by),
    'messages', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', sm.id, 'body', sm.body, 'from_platform', sm.from_platform, 'created_at', sm.created_at,
        'mine', sm.author = (select auth.uid()),
        'author_name', case when sm.from_platform then null
                            else coalesce(nullif(btrim(m.display_name), ''), nullif(btrim(pr.full_name), '')) end,
        'attachments', coalesce((
          select jsonb_agg(jsonb_build_object('id', a.id, 'path', a.storage_path, 'mime', a.mime, 'size', a.size_bytes) order by a.created_at, a.id)
          from public.support_attachments a where a.tenant_id = sm.tenant_id and a.message_id = sm.id
        ), '[]'::jsonb)
      ) order by sm.created_at, sm.id)
      from public.support_messages sm
      left join public.memberships m on m.tenant_id = sm.tenant_id and m.user_id = sm.author
      left join public.profiles pr on pr.id = sm.author
      where sm.tenant_id = v_t.tenant_id and sm.ticket_id = v_t.id
    ), '[]'::jsonb)
  );
end;
$$;

-- Tickets de todas las clínicas (dentro - Admin). Búsqueda por asunto, clínica o número.
create or replace function public.platform_tickets(p_status text default null, p_search text default null, p_limit integer default 25, p_offset integer default 0)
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
  if p_status is not null and p_status not in ('abierto', 'en_proceso', 'resuelto') then
    raise exception 'Filtro no válido' using errcode = '22023';
  end if;
  if char_length(v_q) > 120 then
    raise exception 'Búsqueda muy larga' using errcode = '22023';
  end if;
  with found as (
    select t.*, tn.display_name as tenant_name from public.support_tickets t
    join public.tenants tn on tn.id = t.tenant_id
    where (p_status is null or t.status = p_status)
      and (v_q is null or t.subject ilike '%' || v_q || '%' or tn.display_name ilike '%' || v_q || '%'
           or t.number::text = ltrim(v_q, '#'))
  ), page as (
    select * from found order by (status = 'resuelto'), last_message_at desc, id limit v_limit offset v_offset
  )
  select jsonb_build_object(
    'total', (select count(*) from found),
    'open', (select count(*) from public.support_tickets where status <> 'resuelto'),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id, 'number', p.number, 'kind', p.kind, 'subject', p.subject, 'status', p.status,
        'last_from', p.last_from, 'created_at', p.created_at, 'last_message_at', p.last_message_at,
        'tenant_id', p.tenant_id, 'tenant_name', p.tenant_name
      ) order by (p.status = 'resuelto'), p.last_message_at desc, p.id)
      from page p
    ), '[]'::jsonb)
  ) into v_out;
  return v_out;
end;
$$;

-- ---------------------------------------------------------------------- RLS ---
alter table public.support_tickets enable row level security;
alter table public.support_messages enable row level security;
alter table public.support_attachments enable row level security;
revoke all on public.support_tickets, public.support_messages, public.support_attachments from anon, authenticated;
grant select on public.support_tickets, public.support_messages, public.support_attachments to authenticated;
create policy support_tickets_select on public.support_tickets
  for select to authenticated using ((select private.can_see_ticket(tenant_id, created_by)));
create policy support_messages_select on public.support_messages
  for select to authenticated using (exists (
    select 1 from public.support_tickets t where t.id = ticket_id and (select private.can_see_ticket(t.tenant_id, t.created_by))));
create policy support_attachments_select on public.support_attachments
  for select to authenticated using (exists (
    select 1 from public.support_tickets t where t.id = ticket_id and (select private.can_see_ticket(t.tenant_id, t.created_by))));

-- ------------------------------------------------- avisos: lectura (0052) -----
create or replace function private.can_see_notification(p_n public.notifications)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    (p_n.task_id is null or exists (
      select 1 from public.tasks t where t.id = p_n.task_id
        and private.can_see_task(t.tenant_id, t.assigned_to, t.created_by, t.patient_id, t.lead_id)))
    and (p_n.quote_id is null or exists (
      select 1 from public.quotes q where q.id = p_n.quote_id and private.can_see_patient_id(q.patient_id))
      and not private.has_role(p_n.tenant_id, array['doctor_intern']::public.tenant_role[]))
    and (p_n.event_id is null or exists (
      select 1 from public.calendar_events e where e.id = p_n.event_id
        and private.can_see_event(e.tenant_id, e.branch_id, e.member_id, e.for_team, e.created_by)))
    and (p_n.kind not in ('trial_ending', 'trial_expired', 'plan_changed', 'account_active')
      or private.has_role(p_n.tenant_id, array['owner', 'admin']::public.tenant_role[]))
    and (p_n.kind not in ('trial_ending', 'trial_expired') or exists (
      select 1 from public.tenants t where t.id = p_n.tenant_id and t.trial_ends_at is not null
        and (t.trial_ends_at at time zone private.tenant_tz(t.id))::date = p_n.ref_date))
    and (p_n.ticket_id is null or exists (
      select 1 from public.support_tickets st where st.id = p_n.ticket_id and private.can_see_ticket(st.tenant_id, st.created_by)));
$$;

create or replace function public.list_notifications(p_tenant uuid, p_scope text default 'recent', p_limit integer default 20, p_offset integer default 0)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me public.memberships;
  v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_out jsonb;
begin
  perform private.require_uid();
  v_me := private.my_membership(p_tenant);
  if v_me.id is null or not private.is_member(p_tenant) then
    raise exception 'Sin acceso' using errcode = '42501';
  end if;
  if p_scope not in ('recent', 'all') then
    raise exception 'Filtro no válido' using errcode = '22023';
  end if;
  perform private.ensure_due_notifications(p_tenant, v_me.id);

  with mine as (
    select n.* from public.notifications n
    where n.tenant_id = p_tenant and n.recipient = v_me.id
      and private.can_see_notification(n)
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
        'id', p.id, 'kind', p.kind, 'created_at', p.created_at, 'opened_at', p.opened_at, 'actor', p.actor,
        'actor_name', coalesce(nullif(btrim(am.display_name), ''), nullif(btrim(ap.full_name), '')),
        'task_id', p.task_id, 'task_title', t.title, 'task_status', t.status, 'due_date', t.due_date, 'due_time', to_char(t.due_time, 'HH24:MI'),
        'quote_id', coalesce(p.quote_id, t.quote_id), 'quote_folio', q.folio,
        'patient_id', coalesce(t.patient_id, q.patient_id), 'patient_name', pa.full_name,
        'lead_id', t.lead_id, 'lead_name', l.full_name,
        'event_id', p.event_id, 'event_title', e.title, 'event_starts_at', e.starts_at, 'event_all_day', e.all_day,
        'event_for_team', e.for_team, 'event_repeat', e.repeat,
        'event_branch_id', e.branch_id,
        'notice_days', p.notice_days, 'ref_date', p.ref_date,
        'plan_kind', case when p.kind in ('plan_changed', 'account_active') then tn.kind end,
        'trial_ends_at', case when p.kind in ('trial_ending', 'trial_expired') then tn.trial_ends_at end,
        'ticket_id', p.ticket_id, 'ticket_number', st.number, 'ticket_subject', st.subject, 'ticket_status', st.status
      ) order by p.created_at desc, p.id)
      from page p
      left join public.tasks t on t.id = p.task_id
      left join public.quotes q on q.id = coalesce(p.quote_id, t.quote_id)
      left join public.patients pa on pa.id = coalesce(t.patient_id, q.patient_id)
      left join public.leads l on l.id = t.lead_id
      left join public.calendar_events e on e.id = p.event_id
      left join public.memberships am on am.id = p.actor
      left join public.profiles ap on ap.id = am.user_id
      left join public.tenants tn on tn.id = p.tenant_id
      left join public.support_tickets st on st.id = p.ticket_id
    ), '[]'::jsonb)
  ) into v_out;
  return v_out;
end;
$$;

create or replace function public.list_platform_notifications(p_scope text default 'recent', p_limit integer default 20, p_offset integer default 0)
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
        'ticket_id', p.ticket_id, 'ticket_number', st.number, 'ticket_subject', st.subject, 'ticket_kind', st.kind
      ) order by p.created_at desc, p.id)
      from page p
      left join public.tenants t on t.id = p.tenant_id
      left join public.support_tickets st on st.id = p.ticket_id
    ), '[]'::jsonb)
  ) into v_out;
  return v_out;
end;
$$;

-- --------------------------------------------------------------- privilegios --
revoke all on function public.create_support_ticket(uuid, text, text, text) from public, anon;
grant execute on function public.create_support_ticket(uuid, text, text, text) to authenticated;
revoke all on function public.reply_support_ticket(uuid, text) from public, anon;
grant execute on function public.reply_support_ticket(uuid, text) to authenticated;
revoke all on function public.platform_reply_ticket(uuid, text, text) from public, anon;
grant execute on function public.platform_reply_ticket(uuid, text, text) to authenticated;
revoke all on function public.platform_set_ticket_status(uuid, text) from public, anon;
grant execute on function public.platform_set_ticket_status(uuid, text) to authenticated;
revoke all on function public.attach_support_files(uuid, text[]) from public, anon;
grant execute on function public.attach_support_files(uuid, text[]) to authenticated;
revoke all on function public.list_support_tickets(uuid, text, integer, integer) from public, anon;
grant execute on function public.list_support_tickets(uuid, text, integer, integer) to authenticated;
revoke all on function public.get_support_ticket(uuid) from public, anon;
grant execute on function public.get_support_ticket(uuid) to authenticated;
revoke all on function public.platform_tickets(text, text, integer, integer) from public, anon;
grant execute on function public.platform_tickets(text, text, integer, integer) to authenticated;
