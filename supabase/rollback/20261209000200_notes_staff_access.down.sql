-- Rollback de 0035 · Lectura de notas para administración y recepción.
-- Vuelve a la regla de 0034: solo doctores, pasante y la dueña o el dueño ven las notas.

drop function public.set_notes_access(uuid, boolean, boolean);

create or replace function private.can_see_notes(p_tenant uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_role(p_tenant, array['owner', 'doctor', 'doctor_collab', 'doctor_intern']::public.tenant_role[]);
$$;

alter table public.tenants
  drop column notes_read_reception,
  drop column notes_read_admin;
