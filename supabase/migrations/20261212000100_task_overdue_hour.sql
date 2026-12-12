-- =============================================================================
-- 0043 · «Tarea vencida» 1 hora después de su hora (E3 · M8-A, ajuste de Diego)
--
-- Reglas (2026-12-12, ver docs/decisiones.md):
--   * Una tarea con hora que sigue pendiente avisa «Tarea vencida» 1 hora después de
--     su hora. Sin hora, igual que antes: 7:00 (hora de la clínica) del día siguiente.
--   * Lo demás de la 0042 no cambia: nada avisa si su momento ya había pasado al
--     agendarla, y una vez vencida no se manda además «es la hora» atrasado.
--   * En el panel la tarea se marca vencida en cuanto pasa su hora (eso es interfaz).
-- Rollback: supabase/rollback/20261212000100_task_overdue_hour.down.sql
-- =============================================================================

create or replace function private.ensure_due_notifications(p_tenant uuid, p_member uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tz text := private.tenant_tz(p_tenant);
begin
  -- Momento de cada aviso de tarea (hora de la clínica). Solo avisa si ese momento llegó
  -- después de agendarla (schedule_set_at): crear o mover una tarea nunca avisa al instante.
  with mine as (
    select t.*,
      case when t.due_time is not null then (t.due_date + t.due_time) at time zone v_tz
           else (t.due_date + time '07:00') at time zone v_tz end as due_at,
      -- Vencida: con hora, 1 hora después si sigue pendiente; sin hora, 7:00 del día siguiente.
      case when t.due_time is not null then ((t.due_date + t.due_time) at time zone v_tz) + interval '1 hour'
           else ((t.due_date + 1) + time '07:00') at time zone v_tz end as overdue_at
    from public.tasks t
    where t.tenant_id = p_tenant and t.assigned_to = p_member and t.status = 'pendiente'
  ), moments as (
    select id, tenant_id, due_date, 'task_due' as kind, due_at as at, schedule_set_at from mine
    union all
    select id, tenant_id, due_date, 'task_overdue', overdue_at, schedule_set_at from mine
    union all
    select id, tenant_id, due_date, 'task_reminder', due_at - make_interval(mins => remind_minutes), schedule_set_at
    from mine where due_time is not null and remind_minutes is not null
  )
  insert into public.notifications (tenant_id, recipient, kind, task_id, ref_date)
  select m.tenant_id, p_member, m.kind, m.id, m.due_date
  from moments m
  where m.at <= now() and m.at > m.schedule_set_at
    -- Ya vencida: no se manda además «es hoy» atrasado.
    and not (m.kind = 'task_due' and exists (select 1 from moments o where o.id = m.id and o.kind = 'task_overdue' and o.at <= now()))
  on conflict do nothing;

  -- Presupuestos que capturé, presentados o en duda, 3 días sin seguimiento.
  insert into public.notifications (tenant_id, recipient, kind, quote_id, ref_date)
  select q.tenant_id, p_member, 'quote_no_reply', q.id, (coalesce(q.last_followup_at, q.sent_at, q.status_changed_at) at time zone v_tz)::date
  from public.quotes q
  join public.memberships m on m.id = p_member and m.tenant_id = q.tenant_id and m.user_id = q.created_by
  where q.tenant_id = p_tenant and q.status in ('presentado', 'en_duda') and m.role <> 'doctor_intern'
    and coalesce(q.last_followup_at, q.sent_at, q.status_changed_at) <= now() - interval '3 days'
  on conflict do nothing;
end;
$$;
revoke all on function private.ensure_due_notifications(uuid, uuid) from public, anon, authenticated;
