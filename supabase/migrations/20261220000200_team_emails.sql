-- =============================================================================
-- 0061 · Correo de cada persona en «Tu equipo» y en la ficha del doctor (pedido de Diego)
--
-- Reglas (2026-12-20, ver docs/decisiones.md):
--   * Lo ve todo el equipo activo de la clínica, igual que el teléfono.
--   * Es el correo con el que entra a la app (auth.users): solo lectura, no se copia.
--   * Solo de personas activas y con cuenta. Los doctores sin acceso no tienen correo.
--   * Otra clínica, quien ya no es del equipo y el superadmin: 42501.
-- Rollback: supabase/rollback/20261220000200_team_emails.down.sql
-- =============================================================================

create or replace function public.list_team_emails(p_tenant uuid)
returns table (membership_id uuid, email text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_uid();
  if not private.is_member(p_tenant) then
    raise exception 'Sin acceso' using errcode = '42501';
  end if;
  return query
    select m.id, u.email::text
    from public.memberships m
    join auth.users u on u.id = m.user_id
    where m.tenant_id = p_tenant and m.status = 'active' and u.email is not null
    order by m.created_at, m.id;
end;
$$;
revoke all on function public.list_team_emails(uuid) from public, anon;
grant execute on function public.list_team_emails(uuid) to authenticated;
