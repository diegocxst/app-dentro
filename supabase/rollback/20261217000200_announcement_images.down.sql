-- Rollback de 0055 · imagen de portada de los anuncios. Los archivos del bucket se borran
-- antes desde el panel o la API de Storage.

drop function if exists public.set_announcement_image(uuid, text, text);
drop policy if exists announcement_images_read on storage.objects;
drop policy if exists announcement_images_delete on storage.objects;
drop policy if exists announcement_images_insert on storage.objects;
drop function if exists private.can_write_announcement_file(text);
drop function if exists private.can_see_announcement_file(text);
drop function if exists private.can_edit_announcement(public.announcements);
drop function if exists private.announcement_image_owner(text);
drop function if exists private.is_announcement_image_path(public.announcements, text);
set local storage.allow_delete_query = 'true';
delete from storage.buckets where id = 'announcement-images';

-- Como en 0054.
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


-- Como en 0054.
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


alter table public.announcements drop constraint if exists announcements_image_needed_check;
alter table public.announcements drop column if exists image_alt;
alter table public.announcements drop column if exists image_path;
