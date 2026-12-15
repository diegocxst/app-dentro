-- =============================================================================
-- 0047 · «Confirmar cita» que no regresa (E4-B1 · pendientes de M8)
--
-- Regla (aprobada por Diego el 2026-12-14, ver docs/decisiones.md):
--   * La cita recuerda para qué día ya se creó su «Confirmar cita». Anulada o eliminada,
--     no se vuelve a crear para ese mismo día de la cita. Si la cita cambia de día, la
--     víspera del nuevo día sí se crea otra (igual que en la 0045).
-- Implementación:
--   * private.confirm_task_days (tenant_id, appointment_id, appointment_day): una fila
--     por cita y día ya atendido. Vive en `private` (la app no la lee ni la escribe);
--     no toca public.appointments para no mover su updated_at.
--   * private.create_confirm_task primero anota el día; si ya estaba, no crea nada.
--   * Se llena con las «Confirmar cita» que ya existen.
-- Sin cambios en permisos ni en lo que ve cada rol.
-- Rollback: supabase/rollback/20261214000400_confirm_task_memory.down.sql
-- =============================================================================

create table private.confirm_task_days (
  tenant_id uuid not null,
  appointment_id uuid not null,
  appointment_day date not null,
  created_at timestamptz not null default now(),
  primary key (tenant_id, appointment_id, appointment_day),
  foreign key (tenant_id, appointment_id) references public.appointments (tenant_id, id) on delete cascade
);
alter table private.confirm_task_days enable row level security;
revoke all on table private.confirm_task_days from public, anon, authenticated;

insert into private.confirm_task_days (tenant_id, appointment_id, appointment_day)
select distinct tenant_id, appointment_id, appointment_day
from public.tasks
where appointment_id is not null
on conflict do nothing;

-- Crea la tarea «Confirmar cita» de una cita, solo la primera vez para ese día de la cita.
-- Devuelve 1 si la creó, 0 si no.
create or replace function private.create_confirm_task(p_a public.appointments, p_tz text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_day date := (p_a.starts_at at time zone p_tz)::date;
  v_to uuid := private.confirm_assignee(p_a.tenant_id, p_a.branch_id);
  v_n integer;
begin
  if v_to is null then
    return 0;
  end if;
  -- Ya se creó alguna vez para ese día (aunque luego se anulara o eliminara): no regresa.
  insert into private.confirm_task_days (tenant_id, appointment_id, appointment_day)
  values (p_a.tenant_id, p_a.id, v_day)
  on conflict do nothing;
  get diagnostics v_n = row_count;
  if v_n = 0 then
    return 0;
  end if;
  insert into public.tasks (tenant_id, title, due_date, assigned_to, patient_id, lead_id, origin, appointment_id, appointment_day)
  values (p_a.tenant_id, 'Confirmar cita', v_day - 1, v_to,
    p_a.patient_id, case when p_a.patient_id is null then p_a.lead_id end, 'auto', p_a.id, v_day)
  on conflict (tenant_id, appointment_id, appointment_day) where appointment_id is not null do nothing;
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;
revoke all on function private.create_confirm_task(public.appointments, text) from public, anon, authenticated;
