-- Rollback de 0051 · planes, prueba y panel de la plataforma.
-- No regresa el `kind` que tenían las clínicas existentes (se pasaron a Clínica).

drop function if exists public.platform_set_trial(uuid, timestamptz, text);
drop function if exists public.platform_update_plan(uuid, public.tenant_kind, integer, integer, text);
drop function if exists public.platform_tenants(text, text, integer, integer);
drop function if exists public.platform_overview();
drop function if exists public.set_member_attends(uuid, boolean);
drop function if exists public.plan_usage(uuid);

drop trigger if exists chairs_enforce_cap on public.chairs;
drop trigger if exists branches_enforce_plan on public.branches;
drop trigger if exists invitations_enforce_plan on public.invitations;
drop trigger if exists memberships_enforce_plan on public.memberships;
drop function if exists private.enforce_chair_cap();
drop function if exists private.enforce_branch_plan();
drop function if exists private.enforce_invitation_plan();
drop function if exists private.enforce_membership_plan();
drop function if exists private.check_plan_room(uuid, text, uuid, uuid, text);
drop function if exists private.plan_full_message(public.tenant_kind, text, integer);
drop function if exists private.plan_used(uuid, text, uuid, uuid, text);
drop function if exists private.plan_limit(public.tenant_kind, integer, integer, text);
drop function if exists private.member_plan_cats(public.tenant_role, boolean);
drop function if exists private.require_platform_admin();

-- can_write como en 0001.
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
  );
$$;

drop index if exists public.tenants_created_at_idx;
alter table public.tenants drop constraint if exists tenants_extra_branches;
alter table public.tenants drop constraint if exists tenants_extra_doctors;
alter table public.tenants drop column if exists extra_branches;
alter table public.tenants drop column if exists extra_doctors;
alter table public.tenants drop column if exists trial_ends_at;
alter table public.memberships drop column if exists attends;
