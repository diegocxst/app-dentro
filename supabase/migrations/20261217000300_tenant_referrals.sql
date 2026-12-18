-- =============================================================================
-- 0056 · Referido al registrar la clínica (M14-A)
-- Reglas aprobadas por Diego (2026-12-11 y 2026-12-16):
--  · «¿Quién te recomendó?» es opcional y de texto libre (hasta 120 caracteres).
--  · El MVP solo lo guarda; el premio por referidos queda en Fase 2+ (con el cobro, B6).
--  · Solo lo ve la plataforma (dentro - Admin). Vive en `private` y no en `tenants`,
--    porque esa fila la lee todo el equipo de la clínica.
--  · No va en la auditoría: puede ser el nombre de una persona.
-- Compatible con la versión publicada: el argumento nuevo tiene valor por omisión.
-- =============================================================================

create table private.tenant_referrals (
  tenant_id uuid primary key references public.tenants (id) on delete cascade,
  referred_by text not null,
  created_at timestamptz not null default now(),
  constraint tenant_referrals_text check (char_length(btrim(referred_by)) between 1 and 120)
);
alter table private.tenant_referrals enable row level security;
revoke all on private.tenant_referrals from public, anon, authenticated;

-- Se quita la firma anterior: con las dos, la llamada sin referido sería ambigua.
drop function public.create_tenant(text, public.tenant_kind, text, text, text, text, text, text);

create or replace function public.create_tenant(
  p_display_name text,
  p_kind public.tenant_kind,
  p_slug text,
  p_owner_display_name text default '',
  p_owner_title text default '',
  p_brand_color text default null,
  p_whatsapp_e164 text default null,
  p_city text default '',
  p_referred_by text default ''
)
returns public.tenants
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_uid();
  v_owned int;
  v_tenant public.tenants;
  v_referred text := btrim(coalesce(p_referred_by, ''));
begin
  if char_length(v_referred) > 120 then
    raise exception '¿Quién te recomendó?: máximo 120 caracteres' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_uid::text, 0));

  select count(*) into v_owned
  from public.memberships m
  join public.tenants t on t.id = m.tenant_id
  where m.user_id = v_uid
    and m.role = 'owner'
    and m.status = 'active'
    and t.status <> 'cancelled';

  if v_owned >= 1 then
    raise exception 'Ya tienes una clínica registrada' using errcode = 'P0001';
  end if;

  insert into public.tenants (kind, display_name, slug, owner_display_name, owner_title, brand_color, whatsapp_e164, city, created_by)
  values (
    p_kind,
    btrim(p_display_name),
    lower(btrim(p_slug)),
    left(btrim(coalesce(p_owner_display_name, '')), 120),
    left(btrim(coalesce(p_owner_title, '')), 60),
    private.ensure_brand_color(p_brand_color),
    nullif(btrim(coalesce(p_whatsapp_e164, '')), ''),
    left(btrim(coalesce(p_city, '')), 80),
    v_uid
  )
  returning * into v_tenant;

  insert into public.memberships (tenant_id, user_id, role)
  values (v_tenant.id, v_uid, 'owner');

  insert into public.branches (tenant_id, name)
  values (v_tenant.id, 'Sucursal principal');

  if v_referred <> '' then
    insert into private.tenant_referrals (tenant_id, referred_by) values (v_tenant.id, v_referred);
  end if;

  -- Sin el referido: es el nombre de un tercero.
  perform private.write_audit(
    v_tenant.id, 'tenant.created', 'tenant', v_tenant.id::text,
    jsonb_build_object('kind', p_kind)
  );

  return v_tenant;
end;
$$;

revoke all on function public.create_tenant(text, public.tenant_kind, text, text, text, text, text, text, text) from public, anon;
grant execute on function public.create_tenant(text, public.tenant_kind, text, text, text, text, text, text, text) to authenticated;

-- Igual que en 0051, más `referred_by`.
create or replace function public.platform_tenants(
  p_search text default '',
  p_filter text default 'all',
  p_limit integer default 50,
  p_offset integer default 0
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_q text := lower(btrim(coalesce(p_search, '')));
  v_limit integer := least(greatest(coalesce(p_limit, 50), 1), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_total integer;
  v_rows jsonb;
begin
  perform private.require_platform_admin();
  if coalesce(p_filter, 'all') not in ('all', 'trial', 'expired', 'active', 'suspended', 'cancelled') then
    raise exception 'Filtro no válido' using errcode = '22023';
  end if;
  if char_length(v_q) > 120 then
    raise exception 'Búsqueda demasiado larga' using errcode = '22023';
  end if;

  with f as (
    select t.id, t.created_at
    from public.tenants t
    left join public.memberships o on o.tenant_id = t.id and o.role = 'owner' and o.status = 'active'
    left join auth.users u on u.id = o.user_id
    where (v_q = '' or lower(t.display_name) like '%' || v_q || '%' or t.slug like '%' || v_q || '%'
           or lower(coalesce(u.email, '')) like '%' || v_q || '%')
      and case coalesce(p_filter, 'all')
        when 'all' then true
        when 'trial' then t.status = 'active' and t.trial_ends_at > now()
        when 'expired' then t.status = 'active' and t.trial_ends_at <= now()
        when 'active' then t.status = 'active' and t.trial_ends_at is null
        else t.status::text = p_filter
      end
  ),
  page as (
    select * from f order by created_at desc, id limit v_limit offset v_offset
  )
  select
    (select count(*)::int from f),
    coalesce((
      select jsonb_agg(x.row order by x.created_at desc, x.id)
      from (
        select pg.created_at, pg.id, jsonb_build_object(
          'id', t.id,
          'display_name', t.display_name,
          'slug', t.slug,
          'kind', t.kind,
          'status', t.status,
          'trial_ends_at', t.trial_ends_at,
          'created_at', t.created_at,
          'extra_doctors', t.extra_doctors,
          'extra_branches', t.extra_branches,
          'owner_name', coalesce(nullif(p.full_name, ''), t.owner_display_name),
          'owner_email', u.email,
          'referred_by', (select r.referred_by from private.tenant_referrals r where r.tenant_id = t.id),
          'doctors', jsonb_build_object('used', private.plan_used(t.id, 'doctors'), 'limit', private.plan_limit(t.kind, t.extra_doctors, t.extra_branches, 'doctors')),
          'staff', jsonb_build_object('used', private.plan_used(t.id, 'staff'), 'limit', private.plan_limit(t.kind, t.extra_doctors, t.extra_branches, 'staff')),
          'interns', jsonb_build_object('used', private.plan_used(t.id, 'interns'), 'limit', 3),
          'branches', jsonb_build_object('used', private.plan_used(t.id, 'branches'), 'limit', private.plan_limit(t.kind, t.extra_doctors, t.extra_branches, 'branches')),
          'users', (select count(*) from public.memberships m where m.tenant_id = t.id and m.status = 'active' and m.user_id is not null),
          'patients', (select count(*) from public.patients pa where pa.tenant_id = t.id),
          'appointments_30d', (select count(*) from public.appointments a where a.tenant_id = t.id and a.starts_at >= now() - interval '30 days'),
          'storage_bytes', coalesce((select sum((ob.metadata ->> 'size')::bigint) from storage.objects ob
                                     where split_part(ob.name, '/', 1) = t.id::text), 0),
          'last_activity', (select max(al.created_at) from public.audit_logs al where al.tenant_id = t.id)
        ) as row
        from page pg
        join public.tenants t on t.id = pg.id
        left join public.memberships o on o.tenant_id = t.id and o.role = 'owner' and o.status = 'active'
        left join auth.users u on u.id = o.user_id
        left join public.profiles p on p.id = o.user_id
      ) x
    ), '[]'::jsonb)
  into v_total, v_rows;

  return jsonb_build_object('total', v_total, 'rows', v_rows);
end;
$$;
