-- =============================================================================
-- 0035 · Lectura de notas de evolución para administración y recepción (E3 · M7-B · HC-D1)
--        — DATOS DE SALUD
--
-- Reglas (aprobadas por Diego el 2026-12-09; ver docs/decisiones.md):
--   * Dos permisos por clínica, uno por rol: «Administración puede ver las notas» y
--     «Recepción puede ver las notas». APAGADOS al inicio (clínicas nuevas y existentes).
--   * Solo la dueña o el dueño los cambia (42501 para el resto), con la clínica activa.
--     Queda en la auditoría solo qué se activó (sin datos de pacientes).
--   * Encendido = SOLO LECTURA: ven las notas y sus adendas de todos los pacientes de la
--     clínica. No escriben, no firman, no descartan ni agregan adendas (sigue 42501).
--     Cada lectura queda en la bitácora del paciente (history_view), como hoy.
--   * Nada cambia para doctores, pasante, otra clínica ni el superadmin (P0002).
-- Rollback: supabase/rollback/20261209000200_notes_staff_access.down.sql
-- =============================================================================

alter table public.tenants
  add column notes_read_admin boolean not null default false,
  add column notes_read_reception boolean not null default false;

-- ¿Ve las notas? Quienes escriben en la historia, y administración o recepción si la
-- dueña o el dueño lo activó (también con la clínica en solo lectura).
create or replace function private.can_see_notes(p_tenant uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_role(p_tenant, array['owner', 'doctor', 'doctor_collab', 'doctor_intern']::public.tenant_role[])
    or exists (
      select 1 from public.tenants t
      where t.id = p_tenant
        and ((t.notes_read_admin and private.has_role(p_tenant, array['admin']::public.tenant_role[]))
          or (t.notes_read_reception and private.has_role(p_tenant, array['reception']::public.tenant_role[])))
    );
$$;

-- Cambiar los permisos de lectura de notas. Solo la dueña o el dueño.
create or replace function public.set_notes_access(p_tenant uuid, p_admin boolean, p_reception boolean)
returns public.tenants
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_t public.tenants;
begin
  perform private.require_uid();
  if not private.can_write(p_tenant, array['owner']::public.tenant_role[]) then
    raise exception 'Solo la dueña o el dueño cambia quién ve las notas de evolución' using errcode = '42501';
  end if;
  if p_admin is null or p_reception is null then
    raise exception 'Indica si administración y recepción ven las notas' using errcode = '22023';
  end if;
  update public.tenants set notes_read_admin = p_admin, notes_read_reception = p_reception
  where id = p_tenant returning * into v_t;
  perform private.write_audit(p_tenant, 'notes.access_set', 'tenant', p_tenant::text,
    jsonb_build_object('admin', p_admin, 'reception', p_reception));
  return v_t;
end;
$$;

revoke all on function public.set_notes_access(uuid, boolean, boolean) from public, anon;
grant execute on function public.set_notes_access(uuid, boolean, boolean) to authenticated;
