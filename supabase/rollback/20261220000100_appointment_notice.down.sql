-- =============================================================================
-- ROLLBACK · 20261220000100_appointment_notice (0060, aviso de cita nueva al doctor)
-- Quita esos avisos. Las citas se conservan.
-- =============================================================================
drop trigger if exists appointments_notify_new on public.appointments;
drop function if exists private.notify_new_appointment();
delete from public.notifications where kind = 'appointment_new';
alter table public.notifications drop constraint notifications_agenda_reminder_check;
alter table public.notifications add constraint notifications_agenda_reminder_check
  check ((kind = 'appointment_reminder') = (appointment_id is not null) and (kind <> 'event_reminder' or event_id is not null));
alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check
  check (kind in ('task_assigned', 'task_due', 'task_overdue', 'task_closed', 'task_reminder', 'quote_no_reply', 'event',
                  'trial_ending', 'trial_expired', 'plan_changed', 'account_active', 'ticket_reply', 'ticket_status',
                  'announcement', 'appointment_reminder', 'event_reminder'));
