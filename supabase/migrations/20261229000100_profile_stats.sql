-- =============================================================================
-- 0063 · E6-A2 · «Mi perfil»: redes, dirección en el encabezado y estadísticas
-- Aprobado por Diego el 2026-12-29 (docs/decisiones.md):
--   * La gerencia elige qué sucursal sale debajo del nombre. Sin elegir, o si la elegida ya no
--     está activa o no tiene dirección, sale la primera con dirección.
--   * Redes sociales de la clínica: solo enlaces https de cada red.
--   * Estadísticas completas para la gerencia en 7, 30 o 90 días: visitas, visitantes, clics
--     (WhatsApp, mapa, redes, compartir), solicitudes, evolución por día y de dónde llegan.
-- Por omisión:
--   * De quien visita no se guarda nada personal: ni IP, ni nombre, ni contacto. Solo un número al
--     azar que pone su navegador, para no contar doble. Se borra a los 400 días.
--   * La misma visita en menos de 30 minutos cuenta una vez. Topes por hora contra abuso.
--   * Las solicitudes se cuentan de Leads, no de lo que diga el navegador.
-- Compatible con la app publicada y con `public-profile` v1: solo se agregan datos a la lectura.
-- Cambia la firma de save_public_profile, que la app publicada todavía no usa.
-- =============================================================================

-- ------------------------------------------------------------------- redes ----
create or replace function private.valid_social(p_social jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case when jsonb_typeof(p_social) is distinct from 'object' then false else not exists (
    select 1 from jsonb_each(p_social) e
    where jsonb_typeof(e.value) <> 'string' or char_length(e.value #>> '{}') > 200
      or (e.value #>> '{}') !~ '^https://[^[:space:]<>"''\\]+$'
      or not coalesce((e.value #>> '{}') ~ case e.key
        when 'instagram' then '^https://(www\.)?instagram\.com/.'
        when 'facebook' then '^https://([a-z-]+\.)?(facebook|fb)\.com/.'
        when 'tiktok' then '^https://([a-z]+\.)?tiktok\.com/.'
        when 'youtube' then '^https://(([a-z]+\.)?youtube\.com|youtu\.be)/.'
        when 'linkedin' then '^https://([a-z]+\.)?linkedin\.com/.'
        when 'x' then '^https://(www\.)?(x|twitter)\.com/.'
        when 'sitio' then '^https://[^/@]+\.[^/@]+'
      end, false)
  ) end;
$$;

alter table public.public_profiles
  add column social jsonb not null default '{}'::jsonb,
  add column header_branch_id uuid,
  add constraint public_profiles_social_check check (private.valid_social(social)),
  add constraint public_profiles_header_branch_fk foreign key (tenant_id, header_branch_id)
    references public.branches (tenant_id, id) on delete set null (header_branch_id);
create index public_profiles_header_branch_idx on public.public_profiles (tenant_id, header_branch_id);

-- ------------------------------------------------------- lectura y guardado ----
create or replace function private.profile_header_branch(p_tenant uuid, p_branch uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('name', b.name, 'address', btrim(b.address))
  from public.branches b
  where b.tenant_id = p_tenant and b.is_active and btrim(b.address) <> ''
  order by (b.id = p_branch) desc nulls last, lower(b.name), b.id
  limit 1;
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
    'social', coalesce(p.social, '{}'::jsonb),
    'header_branch', private.profile_header_branch(t.id, p.header_branch_id),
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
    'social', coalesce(p.social, '{}'::jsonb),
    'header_branch_id', p.header_branch_id,
    'branches', coalesce((
      select jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name, 'address', b.address) order by lower(b.name))
      from public.branches b where b.tenant_id = t.id and b.is_active
    ), '[]'::jsonb),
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

drop function public.save_public_profile(uuid, text, boolean, boolean, uuid[], uuid[]);
create or replace function public.save_public_profile(
  p_tenant uuid, p_about text, p_show_prices boolean, p_show_whatsapp boolean, p_doctors uuid[], p_treatments uuid[],
  p_social jsonb, p_header_branch uuid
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
  if not coalesce(private.valid_social(p_social), false) then
    raise exception 'Revisa los enlaces de tus redes' using errcode = '22023';
  end if;
  if p_header_branch is not null and not exists (select 1 from public.branches b where b.tenant_id = p_tenant and b.id = p_header_branch and b.is_active) then
    raise exception 'Esa sucursal no se puede mostrar' using errcode = '22023';
  end if;

  insert into public.public_profiles (tenant_id, about, show_prices, show_whatsapp, social, header_branch_id)
  values (p_tenant, btrim(coalesce(p_about, '')), p_show_prices, p_show_whatsapp, p_social, p_header_branch)
  on conflict (tenant_id) do update
    set about = excluded.about, show_prices = excluded.show_prices, show_whatsapp = excluded.show_whatsapp,
        social = excluded.social, header_branch_id = excluded.header_branch_id;
  delete from public.public_profile_doctors where tenant_id = p_tenant;
  insert into public.public_profile_doctors (tenant_id, membership_id) select p_tenant, unnest(v_doctors);
  delete from public.public_profile_treatments where tenant_id = p_tenant;
  insert into public.public_profile_treatments (tenant_id, treatment_id) select p_tenant, unnest(v_treatments);

  perform private.write_audit(p_tenant, 'public_profile.updated', 'public_profile', p_tenant::text,
    jsonb_build_object('doctors', cardinality(v_doctors), 'treatments', cardinality(v_treatments), 'show_prices', p_show_prices,
      'social', (select count(*) from jsonb_object_keys(p_social))));
  return public.get_public_profile(p_tenant);
end;
$$;

revoke all on function private.valid_social(jsonb) from public, anon, authenticated;
revoke all on function private.profile_header_branch(uuid, uuid) from public, anon, authenticated;
revoke all on function public.save_public_profile(uuid, text, boolean, boolean, uuid[], uuid[], jsonb, uuid) from public, anon;
grant execute on function public.save_public_profile(uuid, text, boolean, boolean, uuid[], uuid[], jsonb, uuid) to authenticated;

-- ---------------------------------------------------------------- medición ----
create table private.public_profile_events (
  id bigint generated always as identity primary key,
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  created_at timestamptz not null default now(),
  kind text not null check (kind in ('visit', 'whatsapp', 'map', 'social', 'share')),
  source text not null check (source in ('whatsapp', 'facebook', 'instagram', 'google', 'directo', 'otro')),
  network text check (network in ('instagram', 'facebook', 'tiktok', 'youtube', 'linkedin', 'x', 'sitio')),
  visitor uuid not null,
  check ((kind = 'social') = (network is not null))
);
create index public_profile_events_tenant_idx on private.public_profile_events (tenant_id, created_at);
create index public_profile_events_visitor_idx on private.public_profile_events (visitor, created_at);
alter table private.public_profile_events enable row level security;
revoke all on private.public_profile_events from public, anon, authenticated;

-- Lo llama la Edge Function. Lo que no cuadra se ignora: la página nunca falla por medir.
create or replace function public.public_profile_track(p_slug text, p_kind text, p_source text, p_network text, p_visitor uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tenant uuid := private.live_profile_tenant(p_slug);
  v_network text := case when p_kind = 'social' then p_network end;
begin
  if v_tenant is null or p_visitor is null
     or coalesce(p_kind, '') not in ('visit', 'whatsapp', 'map', 'social', 'share')
     or (p_kind = 'social' and coalesce(v_network, '') not in ('instagram', 'facebook', 'tiktok', 'youtube', 'linkedin', 'x', 'sitio')) then
    return;
  end if;
  if (select count(*) from private.public_profile_events where visitor = p_visitor and created_at > now() - interval '1 hour') >= 120
     or (select count(*) from private.public_profile_events where tenant_id = v_tenant and created_at > now() - interval '1 hour') >= 3000 then
    return;
  end if;
  if p_kind = 'visit' and exists (
    select 1 from private.public_profile_events
    where visitor = p_visitor and tenant_id = v_tenant and kind = 'visit' and created_at > now() - interval '30 minutes') then
    return;
  end if;
  delete from private.public_profile_events where tenant_id = v_tenant and created_at < now() - interval '400 days';
  insert into private.public_profile_events (tenant_id, kind, source, network, visitor)
  values (v_tenant, p_kind,
    case when p_source in ('whatsapp', 'facebook', 'instagram', 'google', 'directo') then p_source else 'otro' end, v_network, p_visitor);
end;
$$;
revoke all on function public.public_profile_track(text, text, text, text, uuid) from public, anon, authenticated;
grant execute on function public.public_profile_track(text, text, text, text, uuid) to service_role;

-- ------------------------------------------------------------ estadísticas ----
create or replace function private.public_profile_totals(p_tenant uuid, p_from timestamptz, p_to timestamptz)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'visits', count(*) filter (where kind = 'visit'),
    'visitors', count(distinct visitor) filter (where kind = 'visit'),
    'whatsapp', count(*) filter (where kind = 'whatsapp'),
    'map', count(*) filter (where kind = 'map'),
    'social', count(*) filter (where kind = 'social'),
    'share', count(*) filter (where kind = 'share'),
    'leads', (select count(*) from public.leads l where l.tenant_id = p_tenant and l.source = 'perfil' and l.created_by is null
              and l.created_at >= p_from and l.created_at < p_to))
  from private.public_profile_events
  where tenant_id = p_tenant and created_at >= p_from and created_at < p_to;
$$;
revoke all on function private.public_profile_totals(uuid, timestamptz, timestamptz) from public, anon, authenticated;

create or replace function public.public_profile_stats(p_tenant uuid, p_days integer)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_tz text;
  v_today date;
  v_from date;
  v_since date;
  v_start timestamptz;
  v_end timestamptz;
  v_prev timestamptz;
begin
  perform private.require_uid();
  if not private.has_role(p_tenant, array['owner', 'admin']::public.tenant_role[]) then
    raise exception 'Sin acceso' using errcode = '42501';
  end if;
  if coalesce(p_days, 0) not in (7, 30, 90) then
    raise exception 'Periodo no válido' using errcode = '22023';
  end if;
  v_tz := coalesce((select b.timezone from public.branches b where b.tenant_id = p_tenant and b.is_active order by b.created_at, b.id limit 1), 'America/Mexico_City');
  v_today := (now() at time zone v_tz)::date;
  v_from := v_today - (p_days - 1);
  v_start := v_from::timestamp at time zone v_tz;
  v_end := (v_today + 1)::timestamp at time zone v_tz;
  v_prev := (v_from - p_days)::timestamp at time zone v_tz;
  select (min(created_at) at time zone v_tz)::date into v_since from private.public_profile_events where tenant_id = p_tenant;

  return jsonb_build_object(
    'from', v_from, 'to', v_today, 'since', v_since,
    'current', private.public_profile_totals(p_tenant, v_start, v_end),
    -- Solo se compara si el periodo anterior completo ya se medía.
    'previous', case when v_since <= v_from - p_days then private.public_profile_totals(p_tenant, v_prev, v_start) end,
    'days', (
      select jsonb_agg(jsonb_build_object('day', d.day::date, 'visits', coalesce(e.visits, 0), 'contact', coalesce(e.whatsapp, 0) + coalesce(l.leads, 0)) order by d.day)
      from generate_series(v_from::timestamp, v_today::timestamp, interval '1 day') d(day)
      left join (
        select (created_at at time zone v_tz)::date as day, count(*) filter (where kind = 'visit') as visits, count(*) filter (where kind = 'whatsapp') as whatsapp
        from private.public_profile_events where tenant_id = p_tenant and created_at >= v_start and created_at < v_end group by 1
      ) e on e.day = d.day::date
      left join (
        select (created_at at time zone v_tz)::date as day, count(*) as leads
        from public.leads where tenant_id = p_tenant and source = 'perfil' and created_by is null and created_at >= v_start and created_at < v_end group by 1
      ) l on l.day = d.day::date),
    'sources', coalesce((
      select jsonb_object_agg(s.source, s.total) from (
        select source, count(*) as total from private.public_profile_events
        where tenant_id = p_tenant and kind = 'visit' and created_at >= v_start and created_at < v_end group by source) s), '{}'::jsonb),
    'networks', coalesce((
      select jsonb_object_agg(s.network, s.total) from (
        select network, count(*) as total from private.public_profile_events
        where tenant_id = p_tenant and kind = 'social' and created_at >= v_start and created_at < v_end group by network) s), '{}'::jsonb)
  );
end;
$$;
revoke all on function public.public_profile_stats(uuid, integer) from public, anon;
grant execute on function public.public_profile_stats(uuid, integer) to authenticated;
