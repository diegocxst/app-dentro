-- =============================================================================
-- 0055 · Anuncios con imagen de portada (M15-B3)
--
-- Reglas (aprobadas por Diego el 2026-12-17, ver docs/decisiones.md; reemplaza «sin imágenes»):
--   * Una sola imagen por anuncio, como portada, con descripción opcional (hasta 200 letras).
--   * La app la reduce antes de subir (1600 px, WebP). El bucket privado
--     `announcement-images` acepta solo WebP de hasta 1 MB.
--   * Ruta: <tenant>/<anuncio>/<uuid>.webp en los de la clínica y
--     plataforma/<anuncio>/<uuid>.webp en los de dentro.
--   * Suben y borran archivos quienes pueden editar el anuncio: en la clínica, quien lo
--     publicó (gerencia y clínica con escritura); en los de dentro, el superadmin. Leen
--     quienes ven el anuncio (y la gerencia, los pasados de su clínica). La app pide
--     enlaces firmados de corta duración.
--   * `set_announcement_image` liga, cambia o quita la imagen (NULL) y devuelve la ruta
--     anterior para que la app borre ese archivo. Al archivar, la imagen se conserva.
-- Rollback: supabase/rollback/20261217000200_announcement_images.down.sql
-- =============================================================================

alter table public.announcements
  add column image_path text unique,
  add column image_alt text check (image_alt is null or char_length(image_alt) <= 200),
  add constraint announcements_image_needed_check check (image_path is not null or image_alt is null);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('announcement-images', 'announcement-images', false, 1048576, array['image/webp']);

-- ¿La ruta es <dueño>/<anuncio>/<uuid>.webp de este anuncio?
create or replace function private.is_announcement_image_path(p_a public.announcements, p_name text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_name ~ ('^' || case when p_a.from_platform then 'plataforma' else p_a.tenant_id::text end
                   || '/' || p_a.id::text || '/[0-9a-f-]{36}\.webp$');
$$;
revoke all on function private.is_announcement_image_path(public.announcements, text) from public, anon, authenticated;

-- Anuncio de un objeto del bucket (segundo segmento) o NULL.
create or replace function private.announcement_image_owner(p_name text)
returns public.announcements
language sql
stable
security definer
set search_path = ''
as $$
  select a.* from public.announcements a
  where p_name ~ '^[^/]+/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/'
    and a.id = split_part(p_name, '/', 2)::uuid
    and private.is_announcement_image_path(a, p_name);
$$;
revoke all on function private.announcement_image_owner(text) from public, anon, authenticated;

-- ¿Quien llama puede poner o quitar la imagen de este anuncio?
create or replace function private.can_edit_announcement(p_a public.announcements)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_a.id is not null and p_a.archived_at is null and case
    when p_a.from_platform then private.is_platform_admin()
    else p_a.created_by = (select auth.uid())
         and private.can_write(p_a.tenant_id, array['owner', 'admin']::public.tenant_role[]) end;
$$;
revoke all on function private.can_edit_announcement(public.announcements) from public, anon, authenticated;

-- ¿Quien llama ve la imagen? Quien ve el anuncio en alguna de sus clínicas, la gerencia
-- (también los pasados de su clínica) o el superadmin (los de dentro).
create or replace function private.can_see_announcement_file(p_name text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_a public.announcements := private.announcement_image_owner(p_name);
begin
  if v_a.id is null then
    return false;
  end if;
  if v_a.from_platform and private.is_platform_admin() then
    return true;
  end if;
  return exists (
    select 1 from public.memberships m
    where m.user_id = (select auth.uid()) and m.status = 'active'
      and (private.can_see_announcement(v_a, m.tenant_id)
           or (v_a.tenant_id = m.tenant_id and not v_a.from_platform
               and private.has_role(m.tenant_id, array['owner', 'admin']::public.tenant_role[]))));
end;
$$;
revoke all on function private.can_see_announcement_file(text) from public, anon;
grant execute on function private.can_see_announcement_file(text) to authenticated;

create or replace function private.can_write_announcement_file(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.can_edit_announcement(private.announcement_image_owner(p_name));
$$;
revoke all on function private.can_write_announcement_file(text) from public, anon;
grant execute on function private.can_write_announcement_file(text) to authenticated;

create policy announcement_images_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'announcement-images' and (select private.can_write_announcement_file(name)));
create policy announcement_images_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'announcement-images' and (select private.can_write_announcement_file(name)));
create policy announcement_images_read on storage.objects
  for select to authenticated
  using (bucket_id = 'announcement-images' and (select private.can_see_announcement_file(name)));

-- Liga (o cambia) la imagen ya subida, o la quita con p_path NULL. Devuelve { old_path }.
create or replace function public.set_announcement_image(p_id uuid, p_path text default null, p_alt text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_a public.announcements;
  v_alt text := nullif(btrim(p_alt), '');
begin
  perform private.require_uid();
  select * into v_a from public.announcements where id = p_id for update;
  if v_a.id is null or not (
       (v_a.from_platform and private.is_platform_admin())
       or (v_a.tenant_id is not null and not v_a.from_platform and private.is_member(v_a.tenant_id))) then
    raise exception 'Anuncio no encontrado' using errcode = 'P0002';
  end if;
  if not private.can_edit_announcement(v_a) then
    if v_a.archived_at is not null then
      raise exception 'El anuncio ya está archivado' using errcode = '22023';
    end if;
    raise exception 'Solo quien lo publicó puede cambiar la imagen' using errcode = '42501';
  end if;
  if char_length(v_alt) > 200 then
    raise exception 'La descripción de la imagen va de hasta 200 letras' using errcode = '22023';
  end if;
  if p_path is not null then
    if not private.is_announcement_image_path(v_a, p_path) then
      raise exception 'La imagen no corresponde a este anuncio' using errcode = '22023';
    end if;
    if not exists (select 1 from storage.objects o where o.bucket_id = 'announcement-images' and o.name = p_path) then
      raise exception 'No encontramos la imagen subida' using errcode = 'P0002';
    end if;
  end if;
  update public.announcements
  set image_path = p_path, image_alt = case when p_path is null then null else v_alt end, updated_at = now()
  where id = v_a.id;
  perform private.write_audit(v_a.tenant_id, 'announcement.image_set', 'announcement', v_a.id::text,
    jsonb_build_object('has_image', p_path is not null));
  return jsonb_build_object('old_path', case when v_a.image_path is distinct from p_path then v_a.image_path end);
end;
$$;
revoke all on function public.set_announcement_image(uuid, text, text) from public, anon;
grant execute on function public.set_announcement_image(uuid, text, text) to authenticated;

-- Igual que en 0054, con la imagen de portada.
create or replace function private.announcement_json(p_a public.announcements, p_tenant uuid, p_member uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', p_a.id, 'title', p_a.title, 'body', p_a.body, 'link_url', p_a.link_url, 'ends_on', p_a.ends_on,
    'image_path', p_a.image_path, 'image_alt', p_a.image_alt,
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


-- Igual que en 0054, con la imagen de portada.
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
        'image_path', p.image_path, 'image_alt', p.image_alt,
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

