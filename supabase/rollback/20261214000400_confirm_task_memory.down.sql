-- =============================================================================
-- ROLLBACK · 20261214000400_confirm_task_memory (0047, «Confirmar cita» que no regresa)
-- Vuelve a create_confirm_task de la 0045 y quita la memoria de días.
-- =============================================================================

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
  insert into public.tasks (tenant_id, title, due_date, assigned_to, patient_id, lead_id, origin, appointment_id, appointment_day)
  values (p_a.tenant_id, 'Confirmar cita', v_day - 1, v_to,
    p_a.patient_id, case when p_a.patient_id is null then p_a.lead_id end, 'auto', p_a.id, v_day)
  on conflict (tenant_id, appointment_id, appointment_day) where appointment_id is not null do nothing;
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;
revoke all on function private.create_confirm_task(public.appointments, text) from public, anon, authenticated;

drop table if exists private.confirm_task_days;
