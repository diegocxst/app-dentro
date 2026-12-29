-- Reversa de 20261229000100_profile_stats. Borra las redes capturadas y las estadísticas.
drop function public.public_profile_stats(uuid, integer);
drop function private.public_profile_totals(uuid, timestamptz, timestamptz);
drop function public.public_profile_track(text, text, text, text, uuid);
drop table private.public_profile_events;
drop function public.save_public_profile(uuid, text, boolean, boolean, uuid[], uuid[], jsonb, uuid);
create or replace function public.save_public_profile(
  p_tenant uuid, p_about text, p_show_prices boolean, p_show_whatsapp boolean, p_doctors uuid[], p_treatments uuid[]
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_doctors uuid[] := array(select distinct unnest(coalesce(p_doctors, '{}')));
  v_treatments uuid[] := array(select distinct unnest(coalesce(p_treatments, '{}')));
begin
  perform private.require_manager(p_tenant);
  if p_show_prices is null or p_show_whatsapp is null then
    raise exception 'Solicitud no válida' using errcode = '22023';
  end if;
  if char_length(btrim(coalesce(p_about, ''))) > 600 then
    raise exception 'La presentación admite hasta 600 letras' using errcode = '22023';
  end if;
  if (select count(*) from public.memberships m where m.tenant_id = p_tenant and m.id = any (v_doctors) and private.is_profile_doctor(m)) <> cardinality(v_doctors) then
    raise exception 'Hay un doctor que no se puede mostrar' using errcode = '22023';
  end if;
  if (select count(*) from public.treatments x where x.tenant_id = p_tenant and x.id = any (v_treatments) and x.is_active) <> cardinality(v_treatments) then
    raise exception 'Hay un tratamiento que no se puede mostrar' using errcode = '22023';
  end if;

  insert into public.public_profiles (tenant_id, about, show_prices, show_whatsapp)
  values (p_tenant, btrim(coalesce(p_about, '')), p_show_prices, p_show_whatsapp)
  on conflict (tenant_id) do update
    set about = excluded.about, show_prices = excluded.show_prices, show_whatsapp = excluded.show_whatsapp;
  delete from public.public_profile_doctors where tenant_id = p_tenant;
  insert into public.public_profile_doctors (tenant_id, membership_id) select p_tenant, unnest(v_doctors);
  delete from public.public_profile_treatments where tenant_id = p_tenant;
  insert into public.public_profile_treatments (tenant_id, treatment_id) select p_tenant, unnest(v_treatments);

  perform private.write_audit(p_tenant, 'public_profile.updated', 'public_profile', p_tenant::text,
    jsonb_build_object('doctors', cardinality(v_doctors), 'treatments', cardinality(v_treatments), 'show_prices', p_show_prices));
  return public.get_public_profile(p_tenant);
end;
$$;

revoke all on function public.save_public_profile(uuid, text, boolean, boolean, uuid[], uuid[]) from public, anon;
grant execute on function public.save_public_profile(uuid, text, boolean, boolean, uuid[], uuid[]) to authenticated;
create or replace function public.get_public_profile(p_tenant uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_out jsonb;
begin
  perform private.require_uid();
  if not private.has_role(p_tenant, array['owner', 'admin']::public.tenant_role[]) then
    raise exception 'Sin acceso' using errcode = '42501';
  end if;
  select jsonb_build_object(
    'slug', t.slug,
    'is_published', coalesce(p.is_published, false),
    'about', coalesce(p.about, ''),
    'show_prices', coalesce(p.show_prices, true),
    'show_whatsapp', coalesce(p.show_whatsapp, true),
    'doctors', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', m.id, 'name', btrim(coalesce(pr.title, '') || ' ' || coalesce(nullif(btrim(m.display_name), ''), pr.full_name)),
        'specialty', coalesce(ds.specialty, ''), 'license', pr.professional_license,
        'selected', exists (select 1 from public.public_profile_doctors d where d.tenant_id = t.id and d.membership_id = m.id)
      ) order by m.created_at, m.id)
      from public.memberships m
      left join public.profiles pr on pr.id = m.user_id
      left join public.doctor_settings ds on ds.membership_id = m.id
      where m.tenant_id = t.id and private.is_profile_doctor(m)
        and coalesce(nullif(btrim(m.display_name), ''), nullif(btrim(pr.full_name), '')) is not null
    ), '[]'::jsonb),
    'treatments', coalesce((
      select jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'category', x.category, 'price', x.price_mxn,
        'selected', exists (select 1 from public.public_profile_treatments pt where pt.tenant_id = t.id and pt.treatment_id = x.id)
      ) order by x.category, lower(x.name))
      from public.treatments x where x.tenant_id = t.id and x.is_active
    ), '[]'::jsonb),
    'view', private.public_profile_view(t.id)
  ) into v_out
  from public.tenants t
  left join public.public_profiles p on p.tenant_id = t.id
  where t.id = p_tenant;
  return v_out;
end;
$$;

create or replace function private.public_profile_view(p_tenant uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'slug', t.slug, 'name', t.display_name, 'kind', t.kind, 'city', t.city, 'brand_color', t.brand_color,
    'has_logo', t.logo_path is not null,
    'about', coalesce(p.about, ''),
    'whatsapp', case when coalesce(p.show_whatsapp, true) then t.whatsapp_e164 end,
    'doctors', coalesce((
      select jsonb_agg(jsonb_build_object(
        'name', btrim(coalesce(pr.title, '') || ' ' || coalesce(nullif(btrim(m.display_name), ''), pr.full_name, '')),
        'specialty', coalesce(ds.specialty, ''), 'license', pr.professional_license) order by m.created_at, m.id)
      from public.public_profile_doctors d
      join public.memberships m on m.id = d.membership_id and m.tenant_id = d.tenant_id
      left join public.profiles pr on pr.id = m.user_id
      left join public.doctor_settings ds on ds.membership_id = m.id
      where d.tenant_id = t.id and private.is_profile_doctor(m)
        and coalesce(nullif(btrim(m.display_name), ''), nullif(btrim(pr.full_name), '')) is not null
    ), '[]'::jsonb),
    'treatments', coalesce((
      select jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'category', x.category,
        'price', case when p.show_prices and x.price_mxn > 0 then x.price_mxn end) order by x.category, lower(x.name))
      from public.public_profile_treatments pt
      join public.treatments x on x.id = pt.treatment_id and x.tenant_id = pt.tenant_id
      where pt.tenant_id = t.id and x.is_active
    ), '[]'::jsonb),
    'branches', coalesce((
      select jsonb_agg(jsonb_build_object('name', b.name, 'address', b.address, 'hours', b.opening_hours) order by lower(b.name))
      from public.branches b where b.tenant_id = t.id and b.is_active
    ), '[]'::jsonb)
  )
  from public.tenants t
  left join public.public_profiles p on p.tenant_id = t.id
  where t.id = p_tenant;
$$;

drop function private.profile_header_branch(uuid, uuid);
alter table public.public_profiles drop constraint public_profiles_header_branch_fk, drop constraint public_profiles_social_check,
  drop column header_branch_id, drop column social;
drop function private.valid_social(jsonb);
