-- =============================================================================
-- 0054 · Anuncios (M15-B3)
--
-- Reglas (aprobadas por Diego el 2026-12-17, ver docs/decisiones.md):
--   * En la clínica publican la dueña o el dueño y la administración, para todo su
--     equipo. Cada quien edita o archiva los suyos; la dueña o el dueño archiva cualquiera
--     de su clínica. Nadie de la clínica edita ni archiva los de la plataforma. Publicar,
--     editar y archivar piden poder escribir (una clínica en solo lectura no publica).
--   * La plataforma (superadmin, desde dentro - Admin) publica a todas las clínicas
--     (`tenant_id` NULL) o a una, y a todo el equipo (`team`) o solo a la gerencia
--     (`management`: dueña o dueño y administración). Después solo cambia el contenido.
--   * Contenido: título (3 a 120) y texto (hasta 2000); opcionales un enlace (https://…
--     o una ruta de la app «/…») y una fecha de fin (desde ese día siguiente ya no se
--     muestra). Sin imágenes.
--   * Se ven en la página «Anuncios» (todos los roles), en la campana (aviso `announcement`,
--     se crea al leer los avisos: cubre a quien entra después y a las clínicas nuevas, solo
--     para anuncios publicados después de que la persona se unió y nunca a quien lo
--     publicó) y en Inicio (los no leídos). Leído = abierto, por membresía.
--   * Nada se borra: se archiva. La gerencia ve los anuncios pasados de su clínica
--     (archivados o vencidos) con cuántas personas los leyeron.
--   * Auditoría sin contenido.
-- Rollback: supabase/rollback/20261217000100_announcements.down.sql
-- =============================================================================

-- ------------------------------------------------------------------ tablas ----
create table public.announcements (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid references public.tenants (id) on delete cascade,
  from_platform boolean not null default false,
  audience text not null default 'team' check (audience in ('team', 'management')),
  title text not null check (coalesce(char_length(btrim(title)), 0) between 3 and 120),
  body text not null check (coalesce(char_length(btrim(body)), 0) between 1 and 2000),
  link_url text check (link_url is null or (char_length(link_url) <= 500 and link_url ~ '^(https?://[^[:space:]]+|/[^[:space:]]*)$')),
  ends_on date,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz,
  archived_by uuid references auth.users (id) on delete set null,
  constraint announcements_clinic_tenant_check check (from_platform or tenant_id is not null),
  constraint announcements_clinic_audience_check check (from_platform or audience = 'team')
);
create index announcements_tenant_idx on public.announcements (tenant_id, created_at desc) where tenant_id is not null;
create index announcements_all_idx on public.announcements (created_at desc) where tenant_id is null;
create index announcements_platform_idx on public.announcements (created_at desc) where from_platform;

-- Lecturas por membresía (una persona en dos clínicas lee en cada una).
create table public.announcement_reads (
  tenant_id uuid not null,
  member_id uuid not null,
  announcement_id uuid not null references public.announcements (id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (member_id, announcement_id),
  foreign key (tenant_id, member_id) references public.memberships (tenant_id, id) on delete cascade
);
create index announcement_reads_tenant_idx on public.announcement_reads (tenant_id, announcement_id);
create index announcement_reads_announcement_idx on public.announcement_reads (announcement_id);

-- ----------------------------------------------------------------- helpers ----
-- ¿Quien llama ve este anuncio vigente dentro de esta clínica?
create or replace function private.can_see_announcement(p_a public.announcements, p_tenant uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_a.id is not null
    and private.is_member(p_tenant)
    and p_a.archived_at is null
    and (p_a.ends_on is null or p_a.ends_on >= (now() at time zone private.tenant_tz(p_tenant))::date)
    and (p_a.tenant_id = p_tenant or (p_a.tenant_id is null and p_a.from_platform))
    and (p_a.audience = 'team' or private.has_role(p_tenant, array['owner', 'admin']::public.tenant_role[]));
$$;
revoke all on function private.can_see_announcement(public.announcements, uuid) from public, anon, authenticated;

-- Valida el contenido (mensajes para la persona que escribe).
create or replace function private.check_announcement(p_title text, p_body text, p_link text, p_ends_on date, p_today date)
returns void
language plpgsql
immutable
set search_path = ''
as $$
begin
  if coalesce(char_length(btrim(p_title)), 0) not between 3 and 120 then
    raise exception 'Escribe el título (de 3 a 120 letras)' using errcode = '22023';
  end if;
  if coalesce(char_length(btrim(p_body)), 0) not between 1 and 2000 then
    raise exception 'Escribe el texto (hasta 2000 letras)' using errcode = '22023';
  end if;
  if nullif(btrim(p_link), '') is not null
     and (char_length(btrim(p_link)) > 500 or btrim(p_link) !~ '^(https?://[^[:space:]]+|/[^[:space:]]*)$') then
    raise exception 'El enlace debe empezar con https://' using errcode = '22023';
  end if;
  if p_ends_on is not null and p_ends_on < p_today then
    raise exception 'La fecha de fin no puede ser anterior a hoy' using errcode = '22023';
  end if;
end;
$$;
revoke all on function private.check_announcement(text, text, text, date, date) from public, anon, authenticated;

-- Anuncio de una clínica que la gerencia puede tocar (o error).
create or replace function private.require_clinic_announcement(p_id uuid, p_owner_any boolean)
returns public.announcements
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_a public.announcements;
begin
  perform private.require_uid();
  select * into v_a from public.announcements where id = p_id;
  if v_a.id is null or v_a.tenant_id is null or not private.is_member(v_a.tenant_id) then
    raise exception 'Anuncio no encontrado' using errcode = 'P0002';
  end if;
  if v_a.from_platform then
    raise exception 'Los anuncios de dentro no se pueden cambiar' using errcode = '42501';
  end if;
  if not private.has_role(v_a.tenant_id, array['owner', 'admin']::public.tenant_role[]) then
    raise exception 'Solo la dueña, el dueño o la administración cambian anuncios' using errcode = '42501';
  end if;
  if not private.can_write(v_a.tenant_id, array['owner', 'admin']::public.tenant_role[]) then
    raise exception 'Tu clínica está en solo lectura' using errcode = '42501';
  end if;
  if v_a.created_by is distinct from (select auth.uid())
     and not (p_owner_any and private.has_role(v_a.tenant_id, array['owner']::public.tenant_role[])) then
    raise exception 'Solo quien lo publicó puede cambiarlo' using errcode = '42501';
  end if;
  if v_a.archived_at is not null then
    raise exception 'El anuncio ya está archivado' using errcode = '22023';
  end if;
  return v_a;
end;
$$;
revoke all on function private.require_clinic_announcement(uuid, boolean) from public, anon, authenticated;

-- JSON de un anuncio para la clínica.
create or replace function private.announcement_json(p_a public.announcements, p_tenant uuid, p_member uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', p_a.id, 'title', p_a.title, 'body', p_a.body, 'link_url', p_a.link_url, 'ends_on', p_a.ends_on,
    'from_platform', p_a.from_platform, 'audience', p_a.audience,
    'created_at', p_a.created_at, 'updated_at', p_a.updated_at, 'archived_at', p_a.archived_at,
    'author_name', case when p_a.from_platform then null else (
      select coalesce(nullif(btrim(m.display_name), ''), nullif(btrim(pr.full_name), ''))
      from public.profiles pr
      left join public.memberships m on m.tenant_id = p_tenant and m.user_id = pr.id
      where pr.id = p_a.created_by) end,
    'read', exists (select 1 from public.announcement_reads r where r.member_id = p_member and r.announcement_id = p_a.id),
    'mine', p_a.created_by = (select auth.uid()),
    'can_edit', not p_a.from_platform and p_a.archived_at is null and p_a.created_by = (select auth.uid())
      and private.can_write(p_tenant, array['owner', 'admin']::public.tenant_role[]),
    'can_archive', not p_a.from_platform and p_a.archived_at is null
      and (p_a.created_by = (select auth.uid()) or private.has_role(p_tenant, array['owner']::public.tenant_role[]))
      and private.can_write(p_tenant, array['owner', 'admin']::public.tenant_role[]),
    'reads', case when not p_a.from_platform and private.has_role(p_tenant, array['owner', 'admin']::public.tenant_role[])
      then (select count(*) from public.announcement_reads r where r.tenant_id = p_tenant and r.announcement_id = p_a.id) end
  );
$$;
revoke all on function private.announcement_json(public.announcements, uuid, uuid) from public, anon, authenticated;

-- ------------------------------------------------------- RPC de la clínica ----
create or replace function public.create_announcement(p_tenant uuid, p_title text, p_body text, p_link text default null, p_ends_on date default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  perform private.require_uid();
  if not private.has_role(p_tenant, array['owner', 'admin']::public.tenant_role[]) then
    raise exception 'Solo la dueña, el dueño o la administración publican anuncios' using errcode = '42501';
  end if;
  if not private.can_write(p_tenant, array['owner', 'admin']::public.tenant_role[]) then
    raise exception 'Tu clínica está en solo lectura' using errcode = '42501';
  end if;
  perform private.check_announcement(p_title, p_body, p_link, p_ends_on, (now() at time zone private.tenant_tz(p_tenant))::date);
  insert into public.announcements (tenant_id, title, body, link_url, ends_on, created_by)
  values (p_tenant, btrim(p_title), btrim(p_body), nullif(btrim(p_link), ''), p_ends_on, (select auth.uid()))
  returning id into v_id;
  perform private.write_audit(p_tenant, 'announcement.created', 'announcement', v_id::text);
  return jsonb_build_object('id', v_id);
end;
$$;

create or replace function public.update_announcement(p_id uuid, p_title text, p_body text, p_link text default null, p_ends_on date default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_a public.announcements := private.require_clinic_announcement(p_id, false);
begin
  perform private.check_announcement(p_title, p_body, p_link, p_ends_on, (now() at time zone private.tenant_tz(v_a.tenant_id))::date);
  update public.announcements
  set title = btrim(p_title), body = btrim(p_body), link_url = nullif(btrim(p_link), ''), ends_on = p_ends_on, updated_at = now()
  where id = v_a.id;
  perform private.write_audit(v_a.tenant_id, 'announcement.updated', 'announcement', v_a.id::text);
end;
$$;

create or replace function public.archive_announcement(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_a public.announcements := private.require_clinic_announcement(p_id, true);
begin
  update public.announcements set archived_at = now(), archived_by = (select auth.uid()) where id = v_a.id;
  perform private.write_audit(v_a.tenant_id, 'announcement.archived', 'announcement', v_a.id::text);
end;
$$;

-- Anuncios de mi clínica. p_scope: 'active' (vigentes), 'unread' (vigentes sin leer) o
-- 'past' (archivados o vencidos de la clínica, solo la gerencia). Paginado.
create or replace function public.list_announcements(p_tenant uuid, p_scope text default 'active', p_limit integer default 20, p_offset integer default 0)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me public.memberships;
  v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_today date;
  v_out jsonb;
begin
  perform private.require_uid();
  v_me := private.my_membership(p_tenant);
  if v_me.id is null or not private.is_member(p_tenant) then
    raise exception 'Sin acceso' using errcode = '42501';
  end if;
  if p_scope is null or p_scope not in ('active', 'unread', 'past') then
    raise exception 'Filtro no válido' using errcode = '22023';
  end if;
  if p_scope = 'past' and not private.has_role(p_tenant, array['owner', 'admin']::public.tenant_role[]) then
    raise exception 'Sin acceso' using errcode = '42501';
  end if;
  v_today := (now() at time zone private.tenant_tz(p_tenant))::date;

  with visible as (
    select a.*, exists (select 1 from public.announcement_reads r where r.member_id = v_me.id and r.announcement_id = a.id) as is_read
    from public.announcements a
    where (a.tenant_id = p_tenant or a.tenant_id is null)
      and private.can_see_announcement(a, p_tenant)
  ), past as (
    select a.* from public.announcements a
    where a.tenant_id = p_tenant and not a.from_platform
      and (a.archived_at is not null or a.ends_on < v_today)
  ), found as (
    select v.id, v.created_at from visible v where p_scope = 'active' or (p_scope = 'unread' and not v.is_read)
    union all
    select p.id, p.created_at from past p where p_scope = 'past'
  ), page as (
    select * from found order by created_at desc, id limit v_limit offset v_offset
  )
  select jsonb_build_object(
    'total', (select count(*) from found),
    'unread', (select count(*) from visible where not is_read),
    'items', coalesce((
      select jsonb_agg(private.announcement_json(a, p_tenant, v_me.id) order by a.created_at desc, a.id)
      from page p join public.announcements a on a.id = p.id
    ), '[]'::jsonb)
  ) into v_out;
  return v_out;
end;
$$;

-- Un anuncio (vigente; la gerencia también abre los pasados de su clínica).
create or replace function public.get_announcement(p_tenant uuid, p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me public.memberships;
  v_a public.announcements;
begin
  perform private.require_uid();
  v_me := private.my_membership(p_tenant);
  if v_me.id is null or not private.is_member(p_tenant) then
    raise exception 'Sin acceso' using errcode = '42501';
  end if;
  select * into v_a from public.announcements where id = p_id;
  if v_a.id is null or not coalesce(private.can_see_announcement(v_a, p_tenant)
          or (v_a.tenant_id = p_tenant and not v_a.from_platform
              and private.has_role(p_tenant, array['owner', 'admin']::public.tenant_role[])), false) then
    raise exception 'Anuncio no encontrado' using errcode = 'P0002';
  end if;
  return private.announcement_json(v_a, p_tenant, v_me.id);
end;
$$;

-- Marcar leído (también abre su aviso en la campana). Funciona en solo lectura.
create or replace function public.read_announcement(p_tenant uuid, p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me public.memberships;
  v_a public.announcements;
begin
  perform private.require_uid();
  v_me := private.my_membership(p_tenant);
  if v_me.id is null or not private.is_member(p_tenant) then
    raise exception 'Sin acceso' using errcode = '42501';
  end if;
  select * into v_a from public.announcements where id = p_id;
  if v_a.id is null or not private.can_see_announcement(v_a, p_tenant) then
    raise exception 'Anuncio no encontrado' using errcode = 'P0002';
  end if;
  insert into public.announcement_reads (tenant_id, member_id, announcement_id)
  values (p_tenant, v_me.id, v_a.id)
  on conflict do nothing;
  update public.notifications set opened_at = now()
  where tenant_id = p_tenant and recipient = v_me.id and kind = 'announcement' and announcement_id = v_a.id and opened_at is null;
end;
$$;

-- ---------------------------------------------------- RPC de la plataforma ----
create or replace function public.platform_create_announcement(p_tenant uuid, p_audience text, p_title text, p_body text,
  p_link text default null, p_ends_on date default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  perform private.require_platform_admin();
  if p_audience is null or p_audience not in ('team', 'management') then
    raise exception 'Elige a quién va el anuncio' using errcode = '22023';
  end if;
  if p_tenant is not null and not exists (select 1 from public.tenants where id = p_tenant and status <> 'cancelled') then
    raise exception 'Clínica no encontrada' using errcode = 'P0002';
  end if;
  perform private.check_announcement(p_title, p_body, p_link, p_ends_on,
    (now() at time zone private.tenant_tz(p_tenant))::date);
  insert into public.announcements (tenant_id, from_platform, audience, title, body, link_url, ends_on, created_by)
  values (p_tenant, true, p_audience, btrim(p_title), btrim(p_body), nullif(btrim(p_link), ''), p_ends_on, (select auth.uid()))
  returning id into v_id;
  perform private.write_audit(p_tenant, 'announcement.platform_created', 'announcement', v_id::text,
    jsonb_build_object('audience', p_audience, 'all_tenants', p_tenant is null));
  return jsonb_build_object('id', v_id);
end;
$$;

create or replace function public.platform_update_announcement(p_id uuid, p_title text, p_body text, p_link text default null, p_ends_on date default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_a public.announcements;
begin
  perform private.require_platform_admin();
  select * into v_a from public.announcements where id = p_id and from_platform;
  if v_a.id is null then
    raise exception 'Anuncio no encontrado' using errcode = 'P0002';
  end if;
  if v_a.archived_at is not null then
    raise exception 'El anuncio ya está archivado' using errcode = '22023';
  end if;
  perform private.check_announcement(p_title, p_body, p_link, p_ends_on,
    (now() at time zone private.tenant_tz(v_a.tenant_id))::date);
  update public.announcements
  set title = btrim(p_title), body = btrim(p_body), link_url = nullif(btrim(p_link), ''), ends_on = p_ends_on, updated_at = now()
  where id = v_a.id;
  perform private.write_audit(v_a.tenant_id, 'announcement.platform_updated', 'announcement', v_a.id::text);
end;
$$;

create or replace function public.platform_archive_announcement(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_a public.announcements;
begin
  perform private.require_platform_admin();
  select * into v_a from public.announcements where id = p_id and from_platform;
  if v_a.id is null then
    raise exception 'Anuncio no encontrado' using errcode = 'P0002';
  end if;
  if v_a.archived_at is not null then
    raise exception 'El anuncio ya está archivado' using errcode = '22023';
  end if;
  update public.announcements set archived_at = now(), archived_by = (select auth.uid()) where id = v_a.id;
  perform private.write_audit(v_a.tenant_id, 'announcement.platform_archived', 'announcement', v_a.id::text);
end;
$$;

-- Anuncios de la plataforma (dentro - Admin). p_scope: 'active' o 'past'. Paginado.
create or replace function public.platform_announcements(p_scope text default 'active', p_limit integer default 25, p_offset integer default 0)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_limit integer := least(greatest(coalesce(p_limit, 25), 1), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_today date := (now() at time zone 'America/Mexico_City')::date;
  v_out jsonb;
begin
  perform private.require_platform_admin();
  if p_scope is null or p_scope not in ('active', 'past') then
    raise exception 'Filtro no válido' using errcode = '22023';
  end if;
  with found as (
    select a.* from public.announcements a
    where a.from_platform
      and ((p_scope = 'active') = (a.archived_at is null and (a.ends_on is null or a.ends_on >= v_today)))
  ), page as (
    select * from found order by created_at desc, id limit v_limit offset v_offset
  )
  select jsonb_build_object(
    'total', (select count(*) from found),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id, 'title', p.title, 'body', p.body, 'link_url', p.link_url, 'ends_on', p.ends_on,
        'audience', p.audience, 'tenant_id', p.tenant_id, 'tenant_name', t.display_name,
        'created_at', p.created_at, 'updated_at', p.updated_at, 'archived_at', p.archived_at,
        'reads', (select count(*) from public.announcement_reads r where r.announcement_id = p.id)
      ) order by p.created_at desc, p.id)
      from page p
      left join public.tenants t on t.id = p.tenant_id
    ), '[]'::jsonb)
  ) into v_out;
  return v_out;
end;
$$;

-- ---------------------------------------------------------------------- RLS ---
alter table public.announcements enable row level security;
alter table public.announcement_reads enable row level security;
revoke all on public.announcements, public.announcement_reads from anon, authenticated;
grant select on public.announcements, public.announcement_reads to authenticated;
-- Vigentes o pasados: los de mi clínica (los pasados, solo la gerencia), los de la
-- plataforma para mi clínica o para todas (según a quién van) y, al superadmin, los suyos.
create policy announcements_select on public.announcements
  for select to authenticated
  using (
    (from_platform and (select private.is_platform_admin()))
    or (tenant_id is not null and not from_platform and (select private.is_member(tenant_id))
        and (archived_at is null or (select private.has_role(tenant_id, array['owner', 'admin']::public.tenant_role[]))))
    or (from_platform and archived_at is null and exists (
      select 1 from public.memberships m join public.tenants t on t.id = m.tenant_id
      where m.user_id = (select auth.uid()) and m.status = 'active' and t.status <> 'cancelled'
        and (announcements.tenant_id is null or m.tenant_id = announcements.tenant_id)
        and (announcements.audience = 'team' or m.role in ('owner', 'admin'))))
  );
create policy announcement_reads_select on public.announcement_reads
  for select to authenticated
  using (exists (select 1 from public.memberships m where m.id = member_id and m.user_id = (select auth.uid())));

-- ---------------------------------------------------------- campana (0053) ----
alter table public.notifications add column announcement_id uuid references public.announcements (id) on delete cascade;
alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check
  check (kind in ('task_assigned', 'task_due', 'task_overdue', 'task_closed', 'task_reminder', 'quote_no_reply', 'event',
                  'trial_ending', 'trial_expired', 'plan_changed', 'account_active', 'ticket_reply', 'ticket_status',
                  'announcement'));
alter table public.notifications add constraint notifications_announcement_check
  check ((kind = 'announcement') = (announcement_id is not null));
create unique index notifications_announcement_once_idx on public.notifications (recipient, announcement_id) where kind = 'announcement';
create index notifications_announcement_idx on public.notifications (announcement_id) where announcement_id is not null;

-- Aviso de cada anuncio vigente sin leer, publicado después de que la persona se unió
-- y que no publicó ella misma.
create or replace function private.ensure_announcement_notifications(p_tenant uuid, p_member uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.notifications (tenant_id, recipient, kind, announcement_id)
  select p_tenant, m.id, 'announcement', a.id
  from public.memberships m
  join public.announcements a on (a.tenant_id = p_tenant or a.tenant_id is null) and a.created_at >= m.created_at
  where m.id = p_member and m.tenant_id = p_tenant and m.user_id = (select auth.uid())
    and a.created_by is distinct from m.user_id
    and private.can_see_announcement(a, p_tenant)
    and not exists (select 1 from public.announcement_reads r where r.member_id = m.id and r.announcement_id = a.id)
  on conflict do nothing;
end;
$$;
revoke all on function private.ensure_announcement_notifications(uuid, uuid) from public, anon, authenticated;

-- Igual que en 0052, más los avisos de anuncios.
create or replace function private.ensure_due_notifications(p_tenant uuid, p_member uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tz text := private.tenant_tz(p_tenant);
begin
  with mine as (
    select t.*,
      case when t.due_time is not null then (t.due_date + t.due_time) at time zone v_tz
           else (t.due_date + time '07:00') at time zone v_tz end as due_at,
      case when t.due_time is not null then ((t.due_date + t.due_time) at time zone v_tz) + interval '1 hour'
           else ((t.due_date + 1) + time '07:00') at time zone v_tz end as overdue_at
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
    and not (m.kind = 'task_due' and exists (select 1 from moments o where o.id = m.id and o.kind = 'task_overdue' and o.at <= now()))
  on conflict do nothing;

  insert into public.notifications (tenant_id, recipient, kind, quote_id, ref_date)
  select q.tenant_id, p_member, 'quote_no_reply', q.id, (coalesce(q.last_followup_at, q.sent_at, q.status_changed_at) at time zone v_tz)::date
  from public.quotes q
  join public.memberships m on m.id = p_member and m.tenant_id = q.tenant_id and m.user_id = q.created_by
  where q.tenant_id = p_tenant and q.status in ('presentado', 'en_duda') and m.role <> 'doctor_intern'
    and coalesce(q.last_followup_at, q.sent_at, q.status_changed_at) <= now() - interval '3 days'
  on conflict do nothing;

  perform private.ensure_trial_notifications(p_tenant, p_member);
  perform private.ensure_announcement_notifications(p_tenant, p_member);
end;
$$;
revoke all on function private.ensure_due_notifications(uuid, uuid) from public, anon, authenticated;

-- Igual que en 0053, más: el aviso de un anuncio solo mientras siga vigente para mí.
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
      select 1 from public.support_tickets st where st.id = p_n.ticket_id and private.can_see_ticket(st.tenant_id, st.created_by)))
    and (p_n.announcement_id is null or exists (
      select 1 from public.announcements a where a.id = p_n.announcement_id and private.can_see_announcement(a, p_n.tenant_id)));
$$;

-- Igual que en 0053, con el título del anuncio y si viene de la plataforma.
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
        'ticket_id', p.ticket_id, 'ticket_number', st.number, 'ticket_subject', st.subject, 'ticket_status', st.status,
        'announcement_id', p.announcement_id, 'announcement_title', an.title, 'announcement_from_platform', an.from_platform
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
      left join public.announcements an on an.id = p.announcement_id
    ), '[]'::jsonb)
  ) into v_out;
  return v_out;
end;
$$;

-- --------------------------------------------------------------- privilegios --
revoke all on function public.create_announcement(uuid, text, text, text, date) from public, anon;
grant execute on function public.create_announcement(uuid, text, text, text, date) to authenticated;
revoke all on function public.update_announcement(uuid, text, text, text, date) from public, anon;
grant execute on function public.update_announcement(uuid, text, text, text, date) to authenticated;
revoke all on function public.archive_announcement(uuid) from public, anon;
grant execute on function public.archive_announcement(uuid) to authenticated;
revoke all on function public.list_announcements(uuid, text, integer, integer) from public, anon;
grant execute on function public.list_announcements(uuid, text, integer, integer) to authenticated;
revoke all on function public.get_announcement(uuid, uuid) from public, anon;
grant execute on function public.get_announcement(uuid, uuid) to authenticated;
revoke all on function public.read_announcement(uuid, uuid) from public, anon;
grant execute on function public.read_announcement(uuid, uuid) to authenticated;
revoke all on function public.platform_create_announcement(uuid, text, text, text, text, date) from public, anon;
grant execute on function public.platform_create_announcement(uuid, text, text, text, text, date) to authenticated;
revoke all on function public.platform_update_announcement(uuid, text, text, text, date) from public, anon;
grant execute on function public.platform_update_announcement(uuid, text, text, text, date) to authenticated;
revoke all on function public.platform_archive_announcement(uuid) from public, anon;
grant execute on function public.platform_archive_announcement(uuid) to authenticated;
revoke all on function public.platform_announcements(text, integer, integer) from public, anon;
grant execute on function public.platform_announcements(text, integer, integer) to authenticated;
