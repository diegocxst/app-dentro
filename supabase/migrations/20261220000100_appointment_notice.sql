-- =============================================================================
-- 0060 · Aviso al doctor cuando otra persona le agenda una cita (E3 · M8-D, pedido de Diego)
--
-- Reglas (2026-12-20, ver docs/decisiones.md):
--   * 'appointment_new': al doctor de la cita (o de la valoración de un lead) cuando otra
--     persona la agenda. Si la agendó él mismo, nada.
--   * También cuando otra persona le pasa una cita que era de otro doctor; el aviso del
--     doctor anterior se quita.
--   * Moverla de hora, editarla o cancelarla no genera aviso. Si se cancela o ya terminó,
--     el aviso deja de verse (private.can_see_notification, 0059).
--   * No avisa de citas que ya empezaron.
--   * Al celular, como los demás avisos: de 21:00 a 7:00 espera a la mañana (0058).
--   * Es un trigger: no cambia ninguna función que use la versión publicada.
-- Rollback: supabase/rollback/20261220000100_appointment_notice.down.sql
-- =============================================================================

alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check
  check (kind in ('task_assigned', 'task_due', 'task_overdue', 'task_closed', 'task_reminder', 'quote_no_reply', 'event',
                  'trial_ending', 'trial_expired', 'plan_changed', 'account_active', 'ticket_reply', 'ticket_status',
                  'announcement', 'appointment_reminder', 'event_reminder', 'appointment_new'));
alter table public.notifications drop constraint notifications_agenda_reminder_check;
alter table public.notifications add constraint notifications_agenda_reminder_check
  check ((kind in ('appointment_reminder', 'appointment_new')) = (appointment_id is not null) and (kind <> 'event_reminder' or event_id is not null));

create or replace function private.notify_new_appointment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    if new.doctor_id is not distinct from old.doctor_id then
      return null;
    end if;
    delete from public.notifications where tenant_id = new.tenant_id and appointment_id = new.id and kind = 'appointment_new';
  end if;
  if new.status in ('programada', 'confirmada') and new.starts_at > now() then
    -- Sin sesión (auth.uid() nulo) no hay «otra persona»: no avisa.
    insert into public.notifications (tenant_id, recipient, kind, appointment_id, actor)
    select new.tenant_id, d.id, 'appointment_new', new.id, (private.my_membership(new.tenant_id)).id
    from public.memberships d
    where d.id = new.doctor_id and d.tenant_id = new.tenant_id and d.status = 'active'
      and d.user_id <> (select auth.uid());
  end if;
  return null;
end;
$$;
revoke all on function private.notify_new_appointment() from public, anon, authenticated;
create trigger appointments_notify_new after insert or update of doctor_id on public.appointments
  for each row execute function private.notify_new_appointment();
