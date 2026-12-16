-- =============================================================================
-- 0051 · Planes, prueba de 30 días y panel de la plataforma (M15-A)
--
-- Reglas (aprobadas por Diego el 2026-12-16; `docs/planes.md` y `docs/decisiones.md`):
--   * El plan es `tenants.kind`: 'independent' = Consultorio, 'clinic' = Clínica.
--   * Prueba: una clínica nueva tiene 30 días (`trial_ends_at`). Al vencer queda en
--     SOLO LECTURA: `private.can_write` exige clínica activa y prueba vigente (o sin
--     prueba = activada por la plataforma). Lo demás (leer, exportar) sigue igual.
--   * Límites por clínica (se revisan al dar de alta, invitar, cambiar rol o «atiende»,
--     reactivar y crear sucursal o sillón), con triggers para que ningún camino los salte:
--       Consultorio: 2 doctores + hasta 3 extra, 1 cuenta de equipo (recepción o
--                    administración), 1 sucursal.
--       Clínica:     5 doctores + extras sin tope, equipo ilimitado, 1 sucursal + extras.
--       Ambos:       hasta 3 pasantes (no cuentan como doctores), 15 sillones activos por
--                    sucursal (tope interno, no se anuncia).
--     Cuentan como doctor: doctor y colaborador (con o sin acceso), y la dueña o el dueño
--     o la administración solo si «atiende pacientes» (`memberships.attends`; la dueña o
--     el dueño empieza marcado). Las invitaciones pendientes y vigentes apartan lugar.
--     Error `DL001` con el texto para la clínica.
--   * Mientras no hay cobro (B6) la plataforma sube los extras a mano. No se puede bajar
--     de plan ni de extras si la clínica ya usa más: nadie se queda sin acceso por sorpresa.
--   * Clínicas que ya existían: plan Clínica, activas, sin prueba y con los extras que
--     necesiten para no quedar pasadas.
--   * Panel de la plataforma: solo superadmin. Ve conteos (pacientes, citas, espacio),
--     nunca datos clínicos. Cada cambio pide motivo y queda en la auditoría.
-- Rollback: supabase/rollback/20261216000100_platform_plans.down.sql
-- =============================================================================

-- -------------------------------------------------------------------- tablas --
alter table public.tenants
  add column trial_ends_at timestamptz default (now() + interval '30 days'),
  add column extra_doctors integer not null default 0,
  add column extra_branches integer not null default 0;

alter table public.memberships
  add column attends boolean not null default false;

-- Clínicas existentes: plan Clínica, sin prueba; la dueña o el dueño atiende.
update public.tenants set kind = 'clinic', trial_ends_at = null;
update public.memberships set attends = true where role = 'owner';
update public.tenants t set
  extra_doctors = greatest(0, (
    select count(*) from public.memberships m
    where m.tenant_id = t.id and m.status <> 'revoked'
      and (m.role in ('doctor', 'doctor_collab') or (m.role in ('owner', 'admin') and m.attends))
  ) - 5),
  extra_branches = greatest(0, (
    select count(*) from public.branches b where b.tenant_id = t.id and b.is_active
  ) - 1);

alter table public.tenants
  add constraint tenants_extra_doctors check (extra_doctors between 0 and 500 and (kind = 'clinic' or extra_doctors <= 3)),
  add constraint tenants_extra_branches check (extra_branches between 0 and 100 and (kind = 'clinic' or extra_branches = 0));

create index tenants_created_at_idx on public.tenants (created_at);

-- ------------------------------------------------------------------ helpers ----
-- ESCRITURA: membresía activa, rol permitido, clínica ACTIVA y prueba vigente.
create or replace function private.can_write(p_tenant uuid, p_roles public.tenant_role[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.memberships m
    join public.tenants t on t.id = m.tenant_id
    where m.tenant_id = p_tenant
      and m.user_id = (select auth.uid())
      and m.status = 'active'
      and m.role = any (p_roles)
      and t.status = 'active'
      and (t.trial_ends_at is null or t.trial_ends_at > now())
  );
$$;

create or replace function private.require_platform_admin()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_uid();
  if not private.is_platform_admin() then
    raise exception 'Solo la plataforma puede hacer esto' using errcode = '42501';
  end if;
end;
$$;

-- Categorías del plan que ocupa un miembro (un administrador que atiende ocupa dos).
create or replace function private.member_plan_cats(p_role public.tenant_role, p_attends boolean)
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array_remove(array[
    case when p_role in ('doctor', 'doctor_collab') or (p_role in ('owner', 'admin') and p_attends) then 'doctors' end,
    case when p_role in ('admin', 'reception') then 'staff' end,
    case when p_role = 'doctor_intern' then 'interns' end
  ], null);
$$;

-- Límite de una categoría (NULL = sin tope).
create or replace function private.plan_limit(p_kind public.tenant_kind, p_extra_doctors integer, p_extra_branches integer, p_cat text)
returns integer
language sql
immutable
set search_path = ''
as $$
  select case p_cat
    when 'doctors'  then case when p_kind = 'independent' then 2 else 5 end + p_extra_doctors
    when 'staff'    then case when p_kind = 'independent' then 1 end
    when 'interns'  then 3
    when 'branches' then case when p_kind = 'independent' then 1 else 1 + p_extra_branches end
  end;
$$;

-- Lugares ocupados de una categoría: miembros no archivados + invitaciones pendientes
-- y vigentes que no son de un doctor ya registrado. Se puede excluir un miembro, una
-- invitación y las invitaciones de un correo (la que se está aceptando).
create or replace function private.plan_used(
  p_tenant uuid,
  p_cat text,
  p_skip_membership uuid default null,
  p_skip_invitation uuid default null,
  p_skip_email text default null
)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select case when p_cat = 'branches' then
    (select count(*)::int from public.branches b where b.tenant_id = p_tenant and b.is_active)
  else
    (select count(*)::int from public.memberships m
      where m.tenant_id = p_tenant and m.status <> 'revoked'
        and m.id is distinct from p_skip_membership
        and p_cat = any (private.member_plan_cats(m.role, m.attends)))
    + (select count(*)::int from public.invitations i
      where i.tenant_id = p_tenant and i.status = 'pending' and i.expires_at > now()
        and i.membership_id is null
        and i.id is distinct from p_skip_invitation
        and (p_skip_email is null or lower(i.email) <> lower(p_skip_email))
        and p_cat = any (private.member_plan_cats(i.role, false)))
  end;
$$;

-- Texto para la clínica cuando ya no hay lugar.
create or replace function private.plan_full_message(p_kind public.tenant_kind, p_cat text, p_limit integer)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_cat = 'doctors' and p_kind = 'independent' and p_limit >= 5 then
      'Tu plan Consultorio llega hasta 5 doctores. Cambia al plan Clínica para agregar más.'
    when p_cat = 'doctors' then
      format('Ya tienes tus %s doctores. Agrega otro por $99 al mes.', p_limit)
    when p_cat = 'staff' then
      'Tu plan Consultorio incluye 1 cuenta de recepción o administración. Cambia al plan Clínica para tener más.'
    when p_cat = 'interns' then
      'Puedes tener hasta 3 pasantes.'
    when p_cat = 'branches' and p_kind = 'independent' then
      'Tu plan Consultorio incluye 1 sucursal. Cambia al plan Clínica para agregar más.'
    when p_limit = 1 then
      'Tu plan incluye 1 sucursal. Agrega otra por $199 al mes.'
    else
      format('Ya tienes tus %s sucursales. Agrega otra por $199 al mes.', p_limit)
  end;
$$;

-- ¿Cabe uno más? Bloquea la fila de la clínica para que dos altas a la vez no se pasen.
create or replace function private.check_plan_room(
  p_tenant uuid,
  p_cat text,
  p_skip_membership uuid default null,
  p_skip_invitation uuid default null,
  p_skip_email text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_t public.tenants;
  v_limit integer;
begin
  select * into v_t from public.tenants where id = p_tenant for update;
  v_limit := private.plan_limit(v_t.kind, v_t.extra_doctors, v_t.extra_branches, p_cat);
  if v_limit is not null
     and private.plan_used(p_tenant, p_cat, p_skip_membership, p_skip_invitation, p_skip_email) >= v_limit then
    raise exception '%', private.plan_full_message(v_t.kind, p_cat, v_limit) using errcode = 'DL001';
  end if;
end;
$$;

-- ----------------------------------------------------------------- triggers ---
create or replace function private.enforce_membership_plan()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old text[] := '{}';
  v_cat text;
  v_email text;
begin
  if tg_op = 'INSERT' and new.role = 'owner' then
    new.attends := true;  -- la dueña o el dueño empieza como «atiende pacientes»
  end if;
  if new.status = 'revoked' then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.status <> 'revoked' then
    v_old := private.member_plan_cats(old.role, old.attends);
  end if;
  if new.user_id is not null then
    select email into v_email from auth.users where id = new.user_id;
  end if;
  foreach v_cat in array private.member_plan_cats(new.role, new.attends) loop
    if not (v_cat = any (v_old)) then
      perform private.check_plan_room(new.tenant_id, v_cat, new.id, null, v_email);
    end if;
  end loop;
  return new;
end;
$$;

create trigger memberships_enforce_plan
  before insert or update of role, status, attends on public.memberships
  for each row execute function private.enforce_membership_plan();

create or replace function private.enforce_invitation_plan()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old text[] := '{}';
  v_cat text;
begin
  if new.status <> 'pending' or new.membership_id is not null then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.status = 'pending' and old.membership_id is null and old.expires_at > now() then
    v_old := private.member_plan_cats(old.role, false);
  end if;
  foreach v_cat in array private.member_plan_cats(new.role, false) loop
    if not (v_cat = any (v_old)) then
      perform private.check_plan_room(new.tenant_id, v_cat, null, new.id, null);
    end if;
  end loop;
  return new;
end;
$$;

create trigger invitations_enforce_plan
  before insert or update of role, status, membership_id, expires_at on public.invitations
  for each row execute function private.enforce_invitation_plan();

create or replace function private.enforce_branch_plan()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.is_active and (tg_op = 'INSERT' or not old.is_active) then
    perform private.check_plan_room(new.tenant_id, 'branches');
  end if;
  return new;
end;
$$;

create trigger branches_enforce_plan
  before insert or update of is_active on public.branches
  for each row execute function private.enforce_branch_plan();

create or replace function private.enforce_chair_cap()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.is_active and (tg_op = 'INSERT' or not old.is_active or new.branch_id <> old.branch_id) then
    if (select count(*) from public.chairs c
        where c.tenant_id = new.tenant_id and c.branch_id = new.branch_id and c.is_active and c.id <> new.id) >= 15 then
      raise exception 'Llegaste al máximo de 15 sillones en esta sucursal.' using errcode = 'DL001';
    end if;
  end if;
  return new;
end;
$$;

create trigger chairs_enforce_cap
  before insert or update of is_active, branch_id on public.chairs
  for each row execute function private.enforce_chair_cap();

-- ------------------------------------------------------------- RPC clínica ----
-- Uso del plan de una clínica (lo ve su equipo y la plataforma).
create or replace function public.plan_usage(p_tenant uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_t public.tenants;
begin
  perform private.require_uid();
  if not (private.is_member(p_tenant) or private.is_platform_admin()) then
    raise exception 'Clínica no encontrada' using errcode = 'P0002';
  end if;
  select * into v_t from public.tenants where id = p_tenant;
  return jsonb_build_object(
    'kind', v_t.kind,
    'trial_ends_at', v_t.trial_ends_at,
    'extra_doctors', v_t.extra_doctors,
    'extra_branches', v_t.extra_branches,
    'doctors', jsonb_build_object('used', private.plan_used(p_tenant, 'doctors'), 'limit', private.plan_limit(v_t.kind, v_t.extra_doctors, v_t.extra_branches, 'doctors')),
    'staff', jsonb_build_object('used', private.plan_used(p_tenant, 'staff'), 'limit', private.plan_limit(v_t.kind, v_t.extra_doctors, v_t.extra_branches, 'staff')),
    'interns', jsonb_build_object('used', private.plan_used(p_tenant, 'interns'), 'limit', private.plan_limit(v_t.kind, v_t.extra_doctors, v_t.extra_branches, 'interns')),
    'branches', jsonb_build_object('used', private.plan_used(p_tenant, 'branches'), 'limit', private.plan_limit(v_t.kind, v_t.extra_doctors, v_t.extra_branches, 'branches'))
  );
end;
$$;

-- «Atiendo pacientes»: solo para la dueña o el dueño y la administración; lo cambia la gerencia.
create or replace function public.set_member_attends(p_membership uuid, p_attends boolean)
returns public.memberships
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_m public.memberships;
begin
  select * into v_m from public.memberships where id = p_membership;
  if v_m.id is null then
    raise exception 'Membresía no encontrada' using errcode = 'P0002';
  end if;
  perform private.require_manager(v_m.tenant_id);
  if v_m.role not in ('owner', 'admin') then
    raise exception 'Solo la dueña, el dueño o la administración eligen si atienden' using errcode = '22023';
  end if;
  if p_attends is null then
    raise exception 'Indica si atiende pacientes' using errcode = '22023';
  end if;
  update public.memberships set attends = p_attends where id = p_membership returning * into v_m;
  perform private.write_audit(v_m.tenant_id, 'membership.attends_set', 'membership', v_m.id::text,
    jsonb_build_object('attends', p_attends));
  return v_m;
end;
$$;

-- ---------------------------------------------------------- RPC plataforma ----
-- Resumen de la plataforma: tamaño de la base y de los archivos, usuarios y clínicas.
create or replace function public.platform_overview()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_platform_admin();
  return jsonb_build_object(
    'db_bytes', pg_database_size(current_database()),
    'storage_bytes', coalesce((select sum((o.metadata ->> 'size')::bigint) from storage.objects o), 0),
    'users', (select count(*) from auth.users),
    'tenants', (select count(*) from public.tenants),
    'in_trial', (select count(*) from public.tenants where status = 'active' and trial_ends_at > now()),
    'trial_expired', (select count(*) from public.tenants where status = 'active' and trial_ends_at <= now()),
    'active', (select count(*) from public.tenants where status = 'active' and trial_ends_at is null),
    'suspended', (select count(*) from public.tenants where status = 'suspended'),
    'cancelled', (select count(*) from public.tenants where status = 'cancelled'),
    'weeks', (
      select coalesce(jsonb_agg(jsonb_build_object('week', w.week, 'tenants', w.n) order by w.week), '[]'::jsonb)
      from (
        select gs::date as week,
               (select count(*) from public.tenants t
                 where t.created_at >= gs and t.created_at < gs + interval '7 days') as n
        from generate_series(date_trunc('week', now()) - interval '7 weeks', date_trunc('week', now()), interval '1 week') gs
      ) w
    )
  );
end;
$$;

-- Clínicas con su plan, uso y estatus. Paginado y con búsqueda (nombre, dirección o correo).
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

-- Cambiar plan y extras (con motivo). No deja bajar si la clínica ya usa más.
create or replace function public.platform_update_plan(
  p_tenant uuid,
  p_kind public.tenant_kind,
  p_extra_doctors integer,
  p_extra_branches integer,
  p_reason text
)
returns public.tenants
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_t public.tenants;
  v_old public.tenants;
  v_cat text;
  v_used integer;
  v_limit integer;
begin
  perform private.require_platform_admin();
  if char_length(btrim(coalesce(p_reason, ''))) < 5 then
    raise exception 'Indica el motivo del cambio' using errcode = '22023';
  end if;
  if p_kind is null or p_extra_doctors is null or p_extra_branches is null
     or p_extra_doctors < 0 or p_extra_branches < 0 then
    raise exception 'Revisa el plan y los extras' using errcode = '22023';
  end if;
  if p_kind = 'independent' and p_extra_doctors > 3 then
    raise exception 'El plan Consultorio admite hasta 3 doctores extra' using errcode = '22023';
  end if;
  if p_kind = 'independent' and p_extra_branches > 0 then
    raise exception 'El plan Consultorio no admite sucursales extra' using errcode = '22023';
  end if;

  select * into v_old from public.tenants where id = p_tenant for update;
  if v_old.id is null then
    raise exception 'Clínica no encontrada' using errcode = 'P0002';
  end if;

  foreach v_cat in array array['doctors', 'staff', 'interns', 'branches'] loop
    v_limit := private.plan_limit(p_kind, p_extra_doctors, p_extra_branches, v_cat);
    v_used := private.plan_used(p_tenant, v_cat);
    if v_limit is not null and v_used > v_limit then
      raise exception '%', format('La clínica usa %s %s y el plan quedaría en %s. Primero que archive o quite lo que sobra.',
        v_used,
        case v_cat when 'doctors' then 'doctores' when 'staff' then 'cuentas de equipo'
                   when 'interns' then 'pasantes' else 'sucursales' end,
        v_limit) using errcode = 'DL001';
    end if;
  end loop;

  update public.tenants set kind = p_kind, extra_doctors = p_extra_doctors, extra_branches = p_extra_branches
  where id = p_tenant returning * into v_t;

  perform private.write_audit(p_tenant, 'tenant.plan_changed', 'tenant', p_tenant::text, jsonb_build_object(
    'old_kind', v_old.kind, 'new_kind', p_kind,
    'old_extra_doctors', v_old.extra_doctors, 'new_extra_doctors', p_extra_doctors,
    'old_extra_branches', v_old.extra_branches, 'new_extra_branches', p_extra_branches,
    'reason', left(btrim(p_reason), 500)));
  return v_t;
end;
$$;

-- Prueba: extenderla a una fecha o activarla (NULL = activa, sin prueba). Con motivo.
create or replace function public.platform_set_trial(p_tenant uuid, p_ends_at timestamptz, p_reason text)
returns public.tenants
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_t public.tenants;
  v_old timestamptz;
begin
  perform private.require_platform_admin();
  if char_length(btrim(coalesce(p_reason, ''))) < 5 then
    raise exception 'Indica el motivo del cambio' using errcode = '22023';
  end if;
  if p_ends_at is not null and (p_ends_at <= now() or p_ends_at > now() + interval '1 year') then
    raise exception 'La prueba debe terminar en el futuro y en menos de un año' using errcode = '22023';
  end if;
  select trial_ends_at into v_old from public.tenants where id = p_tenant for update;
  if not found then
    raise exception 'Clínica no encontrada' using errcode = 'P0002';
  end if;
  update public.tenants set trial_ends_at = p_ends_at where id = p_tenant returning * into v_t;
  perform private.write_audit(p_tenant, 'tenant.trial_changed', 'tenant', p_tenant::text, jsonb_build_object(
    'old_ends_at', v_old, 'new_ends_at', p_ends_at, 'reason', left(btrim(p_reason), 500)));
  return v_t;
end;
$$;

-- --------------------------------------------------------------- privilegios --
revoke all on function private.require_platform_admin() from public, anon, authenticated;
revoke all on function private.member_plan_cats(public.tenant_role, boolean) from public, anon, authenticated;
revoke all on function private.plan_limit(public.tenant_kind, integer, integer, text) from public, anon, authenticated;
revoke all on function private.plan_used(uuid, text, uuid, uuid, text) from public, anon, authenticated;
revoke all on function private.plan_full_message(public.tenant_kind, text, integer) from public, anon, authenticated;
revoke all on function private.check_plan_room(uuid, text, uuid, uuid, text) from public, anon, authenticated;
revoke all on function private.enforce_membership_plan() from public, anon, authenticated;
revoke all on function private.enforce_invitation_plan() from public, anon, authenticated;
revoke all on function private.enforce_branch_plan() from public, anon, authenticated;
revoke all on function private.enforce_chair_cap() from public, anon, authenticated;

revoke all on function public.plan_usage(uuid) from public, anon;
grant execute on function public.plan_usage(uuid) to authenticated;
revoke all on function public.set_member_attends(uuid, boolean) from public, anon;
grant execute on function public.set_member_attends(uuid, boolean) to authenticated;
revoke all on function public.platform_overview() from public, anon;
grant execute on function public.platform_overview() to authenticated;
revoke all on function public.platform_tenants(text, text, integer, integer) from public, anon;
grant execute on function public.platform_tenants(text, text, integer, integer) to authenticated;
revoke all on function public.platform_update_plan(uuid, public.tenant_kind, integer, integer, text) from public, anon;
grant execute on function public.platform_update_plan(uuid, public.tenant_kind, integer, integer, text) to authenticated;
revoke all on function public.platform_set_trial(uuid, timestamptz, text) from public, anon;
grant execute on function public.platform_set_trial(uuid, timestamptz, text) to authenticated;
