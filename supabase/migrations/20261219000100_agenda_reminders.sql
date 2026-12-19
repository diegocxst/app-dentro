-- =============================================================================
-- 0059 · Recordatorio en las citas y los eventos (E3 · M8-C, pedido de Diego)
--
-- Reglas (2026-12-19, ver docs/decisiones.md):
--   * Una cita o un evento con hora puede llevar un recordatorio: cuántos minutos antes
--     (remind_minutes, de 0 = a la hora hasta 30 días; NULL = sin recordatorio, el valor
--     por omisión). Un evento «Todo el día» no lleva.
--   * Cita ('appointment_reminder'): al doctor y a quien la agendó, una vez a cada persona
--     (si son la misma, una sola). Al paciente no le llega nada.
--   * Evento ('event_reminder'): a quien se le aparta; «para todo el equipo», a los de la
--     sucursal, también a quien lo creó.
--   * Como las tareas: no avisa si el momento ya había pasado al elegirlo (remind_set_at).
--     Si cambia la hora, la persona o el recordatorio, el aviso anterior se quita y
--     vuelve a contar.
--   * Sin aviso si la cita se canceló, el paciente llegó o no asistió, o si ya terminó.
--   * Suena también de noche: la hora la eligió una persona.
--   * Se elige con set_appointment_reminder / set_event_reminder (quien puede editar). La
--     versión publicada de la app sigue funcionando: no cambia ninguna función que ya usa.
--   * Auditoría sin datos del paciente.
-- Rollback: supabase/rollback/20261219000100_agenda_reminders.down.sql
-- =============================================================================

alter table public.appointments
  add column remind_minutes integer check (remind_minutes between 0 and 43200),
  add column remind_set_at timestamptz not null default now();
alter table public.calendar_events
  add column remind_minutes integer check (remind_minutes between 0 and 43200),
  add column remind_set_at timestamptz not null default now(),
  add constraint calendar_events_reminder_needs_time check (remind_minutes is null or not all_day);
create index appointments_reminder_idx on public.appointments (tenant_id, ends_at) where remind_minutes is not null;
create index calendar_events_reminder_idx on public.calendar_events (tenant_id, ends_at) where remind_minutes is not null;

-- --------------------------------------------------------------- notificaciones --
alter table public.notifications add column appointment_id uuid;
alter table public.notifications add constraint notifications_appointment_fkey
  foreign key (tenant_id, appointment_id) references public.appointments (tenant_id, id) on delete cascade;
alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check
  check (kind in ('task_assigned', 'task_due', 'task_overdue', 'task_closed', 'task_reminder', 'quote_no_reply', 'event',
                  'trial_ending', 'trial_expired', 'plan_changed', 'account_active', 'ticket_reply', 'ticket_status',
                  'announcement', 'appointment_reminder', 'event_reminder'));
alter table public.notifications add constraint notifications_agenda_reminder_check
  check ((kind = 'appointment_reminder') = (appointment_id is not null) and (kind <> 'event_reminder' or event_id is not null));
-- Una sola vez por persona (y por cita o evento).
create unique index notifications_appointment_once_idx on public.notifications (recipient, appointment_id) where kind = 'appointment_reminder';
create unique index notifications_event_once_idx on public.notifications (recipient, event_id) where kind = 'event_reminder';
create index notifications_appointment_idx on public.notifications (tenant_id, appointment_id) where appointment_id is not null;

-- Cambió la hora, la persona o el recordatorio: cuenta desde ahora y el aviso anterior
-- (aunque ya se haya abierto) se quita para que pueda volver a llegar.
create or replace function private.appointment_reminder_changed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (new.starts_at, new.doctor_id, new.remind_minutes) is distinct from (old.starts_at, old.doctor_id, old.remind_minutes) then
    new.remind_set_at := now();
    delete from public.notifications where tenant_id = new.tenant_id and appointment_id = new.id and kind = 'appointment_reminder';
  end if;
  return new;
end;
$$;
revoke all on function private.appointment_reminder_changed() from public, anon, authenticated;
create trigger appointments_reminder_changed before update of starts_at, doctor_id, remind_minutes on public.appointments
  for each row execute function private.appointment_reminder_changed();

create or replace function private.event_reminder_changed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Sin hora no hay recordatorio.
  if new.all_day then
    new.remind_minutes := null;
  end if;
  if (new.starts_at, new.member_id, new.for_team, new.remind_minutes) is distinct from (old.starts_at, old.member_id, old.for_team, old.remind_minutes) then
    new.remind_set_at := now();
    delete from public.notifications where tenant_id = new.tenant_id and event_id = new.id and kind = 'event_reminder';
  end if;
  return new;
end;
$$;
revoke all on function private.event_reminder_changed() from public, anon, authenticated;
create trigger calendar_events_reminder_changed before update of starts_at, all_day, member_id, for_team, remind_minutes on public.calendar_events
  for each row execute function private.event_reminder_changed();

-- -------------------------------------------------------------------------- RPC --
-- Elegir (o quitar, con NULL) el recordatorio de una cita. Las mismas personas que la pueden editar.
create or replace function public.set_appointment_reminder(p_appointment uuid, p_minutes integer default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_a public.appointments;
begin
  perform private.require_uid();
  select * into v_a from public.appointments where id = p_appointment;
  if v_a.id is null or not private.can_see_appointment(v_a.tenant_id, v_a.branch_id, v_a.doctor_id) then
    raise exception 'Cita no encontrada' using errcode = 'P0002';
  end if;
  if not private.can_write(v_a.tenant_id, array['owner', 'admin', 'reception', 'doctor', 'doctor_collab']::public.tenant_role[]) then
    raise exception 'No puedes editar esta cita' using errcode = '42501';
  end if;
  if v_a.status not in ('programada', 'confirmada') then
    raise exception 'Solo se editan citas programadas o confirmadas' using errcode = '22023';
  end if;
  if p_minutes not between 0 and 43200 then
    raise exception 'El recordatorio va de 0 minutos a 30 días antes' using errcode = '22023';
  end if;
  if p_minutes is distinct from v_a.remind_minutes then
    update public.appointments set remind_minutes = p_minutes where id = p_appointment;
    perform private.write_audit(v_a.tenant_id, 'appointment.reminder', 'appointment', v_a.id::text, jsonb_build_object('set', p_minutes is not null));
  end if;
end;
$$;

-- Lo mismo en un evento ('one') o en toda la serie ('series': este y los que no han
-- pasado). Devuelve cuántos cambió.
create or replace function public.set_event_reminder(p_event uuid, p_minutes integer default null, p_scope text default 'one')
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_e public.calendar_events;
  v_n integer;
begin
  perform private.require_uid();
  select * into v_e from public.calendar_events where id = p_event;
  if v_e.id is null or not private.can_see_event(v_e.tenant_id, v_e.branch_id, v_e.member_id, v_e.for_team, v_e.created_by) then
    raise exception 'Evento no encontrado' using errcode = 'P0002';
  end if;
  if not private.can_edit_event(v_e) then
    raise exception 'No puedes editar este evento' using errcode = '42501';
  end if;
  if coalesce(p_scope, 'one') not in ('one', 'series') or (p_scope = 'series' and v_e.series_id is null) then
    raise exception 'Revisa qué eventos cambiar' using errcode = '22023';
  end if;
  if p_minutes not between 0 and 43200 then
    raise exception 'El recordatorio va de 0 minutos a 30 días antes' using errcode = '22023';
  end if;
  if p_minutes is not null and v_e.all_day then
    raise exception 'Un evento de todo el día no lleva recordatorio' using errcode = '22023';
  end if;
  update public.calendar_events ce set remind_minutes = p_minutes
  where ce.tenant_id = v_e.tenant_id and ce.remind_minutes is distinct from p_minutes and not ce.all_day
    and (ce.id = p_event or (p_scope = 'series' and ce.series_id = v_e.series_id and ce.ends_at > now()));
  get diagnostics v_n = row_count;
  if v_n > 0 then
    perform private.write_audit(v_e.tenant_id, 'event.reminder', 'event', p_event::text,
      jsonb_build_object('set', p_minutes is not null, 'scope', coalesce(p_scope, 'one'), 'count', v_n));
  end if;
  return v_n;
end;
$$;

revoke all on function public.set_appointment_reminder(uuid, integer) from public, anon;
grant execute on function public.set_appointment_reminder(uuid, integer) to authenticated;
revoke all on function public.set_event_reminder(uuid, integer, text) from public, anon;
grant execute on function public.set_event_reminder(uuid, integer, text) to authenticated;

-- Igual que en 0054, más los recordatorios de citas y eventos.
create or replace function private.ensure_due_notifications(p_tenant uuid, p_member uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tz text := private.tenant_tz(p_tenant);
begin
  with mine as (
    select t.*,
      case when t.due_time is not null then (t.due_date + t.due_time) at time zone v_tz
           else (t.due_date + time '07:00') at time zone v_tz end as due_at,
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
    and not (m.kind = 'task_due' and exists (select 1 from moments o where o.id = m.id and o.kind = 'task_overdue' and o.at <= now()))
  on conflict do nothing;

  insert into public.notifications (tenant_id, recipient, kind, quote_id, ref_date)
  select q.tenant_id, p_member, 'quote_no_reply', q.id, (coalesce(q.last_followup_at, q.sent_at, q.status_changed_at) at time zone v_tz)::date
  from public.quotes q
  join public.memberships m on m.id = p_member and m.tenant_id = q.tenant_id and m.user_id = q.created_by
  where q.tenant_id = p_tenant and q.status in ('presentado', 'en_duda') and m.role <> 'doctor_intern'
    and coalesce(q.last_followup_at, q.sent_at, q.status_changed_at) <= now() - interval '3 days'
  on conflict do nothing;

  -- Recordatorio de la cita: al doctor y a quien la agendó.
  insert into public.notifications (tenant_id, recipient, kind, appointment_id)
  select a.tenant_id, p_member, 'appointment_reminder', a.id
  from public.appointments a
  join public.memberships m on m.id = p_member and m.tenant_id = a.tenant_id
  where a.tenant_id = p_tenant and a.remind_minutes is not null and a.status in ('programada', 'confirmada')
    and (a.doctor_id = m.id or a.created_by = m.user_id)
    and a.ends_at > now()
    and a.starts_at - make_interval(mins => a.remind_minutes) <= now()
    and a.starts_at - make_interval(mins => a.remind_minutes) > a.remind_set_at
    and private.can_see_appointment(a.tenant_id, a.branch_id, a.doctor_id)
  on conflict do nothing;

  -- Recordatorio del evento: a quien se le aparta (o a todo el equipo de la sucursal).
  insert into public.notifications (tenant_id, recipient, kind, event_id)
  select e.tenant_id, p_member, 'event_reminder', e.id
  from public.calendar_events e
  where e.tenant_id = p_tenant and e.remind_minutes is not null
    and (e.member_id = p_member or (e.for_team and private.membership_in_branch(p_member, e.branch_id)))
    and e.ends_at > now()
    and e.starts_at - make_interval(mins => e.remind_minutes) <= now()
    and e.starts_at - make_interval(mins => e.remind_minutes) > e.remind_set_at
  on conflict do nothing;

  perform private.ensure_trial_notifications(p_tenant, p_member);
  perform private.ensure_announcement_notifications(p_tenant, p_member);
end;
$$;

-- Igual que en 0054, más: el recordatorio se va cuando la cita o el evento terminó, o la
-- cita ya no está en pie.
create or replace function private.can_see_notification(p_n public.notifications)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    (p_n.task_id is null or exists (
      select 1 from public.tasks t where t.id = p_n.task_id
        and private.can_see_task(t.tenant_id, t.assigned_to, t.created_by, t.patient_id, t.lead_id)))
    and (p_n.quote_id is null or exists (
      select 1 from public.quotes q where q.id = p_n.quote_id and private.can_see_patient_id(q.patient_id))
      and not private.has_role(p_n.tenant_id, array['doctor_intern']::public.tenant_role[]))
    and (p_n.event_id is null or exists (
      select 1 from public.calendar_events e where e.id = p_n.event_id
        and private.can_see_event(e.tenant_id, e.branch_id, e.member_id, e.for_team, e.created_by)))
    and (p_n.kind <> 'event_reminder' or exists (
      select 1 from public.calendar_events e where e.id = p_n.event_id and e.ends_at > now()))
    and (p_n.appointment_id is null or exists (
      select 1 from public.appointments a where a.id = p_n.appointment_id
        and a.status in ('programada', 'confirmada') and a.ends_at > now()
        and private.can_see_appointment(a.tenant_id, a.branch_id, a.doctor_id)))
    and (p_n.kind not in ('trial_ending', 'trial_expired', 'plan_changed', 'account_active')
      or private.has_role(p_n.tenant_id, array['owner', 'admin']::public.tenant_role[]))
    and (p_n.kind not in ('trial_ending', 'trial_expired') or exists (
      select 1 from public.tenants t where t.id = p_n.tenant_id and t.trial_ends_at is not null
        and (t.trial_ends_at at time zone private.tenant_tz(t.id))::date = p_n.ref_date))
    and (p_n.ticket_id is null or exists (
      select 1 from public.support_tickets st where st.id = p_n.ticket_id and private.can_see_ticket(st.tenant_id, st.created_by)))
    and (p_n.announcement_id is null or exists (
      select 1 from public.announcements a where a.id = p_n.announcement_id and private.can_see_announcement(a, p_n.tenant_id)));
$$;

-- Igual que en 0054, con la cita (hora, con quién, paciente o lead) y la zona de la sucursal.
create or replace function public.list_notifications(p_tenant uuid, p_scope text default 'recent', p_limit integer default 20, p_offset integer default 0)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me public.memberships;
  v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_out jsonb;
begin
  perform private.require_uid();
  v_me := private.my_membership(p_tenant);
  if v_me.id is null or not private.is_member(p_tenant) then
    raise exception 'Sin acceso' using errcode = '42501';
  end if;
  if p_scope not in ('recent', 'all') then
    raise exception 'Filtro no válido' using errcode = '22023';
  end if;
  perform private.ensure_due_notifications(p_tenant, v_me.id);

  with mine as (
    select n.* from public.notifications n
    where n.tenant_id = p_tenant and n.recipient = v_me.id
      and private.can_see_notification(n)
  ), shown as (
    select * from mine m
    where m.opened_at is null
       or (p_scope = 'recent' and m.opened_at > now() - interval '48 hours')
       or (p_scope = 'all' and m.created_at > now() - interval '15 days')
  ), page as (
    select * from shown order by created_at desc, id limit v_limit offset v_offset
  )
  select jsonb_build_object(
    'total', (select count(*) from shown),
    'unread', (select count(*) from mine where opened_at is null),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id, 'kind', p.kind, 'created_at', p.created_at, 'opened_at', p.opened_at, 'actor', p.actor,
        'actor_name', coalesce(nullif(btrim(am.display_name), ''), nullif(btrim(ap.full_name), '')),
        'task_id', p.task_id, 'task_title', t.title, 'task_status', t.status, 'due_date', t.due_date, 'due_time', to_char(t.due_time, 'HH24:MI'),
        'quote_id', coalesce(p.quote_id, t.quote_id), 'quote_folio', q.folio,
        'patient_id', coalesce(t.patient_id, q.patient_id, c.patient_id), 'patient_name', pa.full_name,
        'lead_id', coalesce(t.lead_id, c.lead_id), 'lead_name', l.full_name,
        'event_id', p.event_id, 'event_title', e.title, 'event_starts_at', e.starts_at, 'event_all_day', e.all_day,
        'event_for_team', e.for_team, 'event_repeat', e.repeat,
        'event_branch_id', e.branch_id,
        'appointment_id', p.appointment_id, 'appointment_starts_at', c.starts_at,
        'appointment_doctor', case when c.doctor_id <> p.recipient then coalesce(nullif(btrim(dm.display_name), ''), nullif(btrim(dp.full_name), '')) end,
        'branch_tz', br.timezone,
        'notice_days', p.notice_days, 'ref_date', p.ref_date,
        'plan_kind', case when p.kind in ('plan_changed', 'account_active') then tn.kind end,
        'trial_ends_at', case when p.kind in ('trial_ending', 'trial_expired') then tn.trial_ends_at end,
        'ticket_id', p.ticket_id, 'ticket_number', st.number, 'ticket_subject', st.subject, 'ticket_status', st.status,
        'announcement_id', p.announcement_id, 'announcement_title', an.title, 'announcement_from_platform', an.from_platform
      ) order by p.created_at desc, p.id)
      from page p
      left join public.tasks t on t.id = p.task_id
      left join public.quotes q on q.id = coalesce(p.quote_id, t.quote_id)
      left join public.appointments c on c.id = p.appointment_id
      left join public.patients pa on pa.id = coalesce(t.patient_id, q.patient_id, c.patient_id)
      left join public.leads l on l.id = coalesce(t.lead_id, c.lead_id)
      left join public.calendar_events e on e.id = p.event_id
      left join public.memberships dm on dm.id = c.doctor_id
      left join public.profiles dp on dp.id = dm.user_id
      left join public.branches br on br.id = coalesce(c.branch_id, e.branch_id)
      left join public.memberships am on am.id = p.actor
      left join public.profiles ap on ap.id = am.user_id
      left join public.tenants tn on tn.id = p.tenant_id
      left join public.support_tickets st on st.id = p.ticket_id
      left join public.announcements an on an.id = p.announcement_id
    ), '[]'::jsonb)
  ) into v_out;
  return v_out;
end;
$$;

-- Igual que en 0058: estos recordatorios también suenan de noche.
create or replace function private.push_pending(p_now timestamptz)
returns table (source text, id uuid, user_id uuid, created_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  with people as (
    select s.user_id, min(s.created_at) as since from private.push_subscriptions s group by s.user_id
  )
  select 'clinic', n.id, p.user_id, n.created_at
  from people p
  join public.memberships m on m.user_id = p.user_id and m.status = 'active'
  join public.tenants t on t.id = m.tenant_id and t.status <> 'cancelled'
  join public.notifications n on n.tenant_id = m.tenant_id and n.recipient = m.id
  left join public.tasks k on k.id = n.task_id
  where n.pushed_at is null and n.opened_at is null
    and n.created_at >= p.since and n.created_at > p_now - interval '12 hours'
    and (n.kind in ('task_reminder', 'appointment_reminder', 'event_reminder') or (n.kind = 'task_due' and k.due_time is not null)
         or not private.is_push_night(p_now, private.tenant_tz(m.tenant_id)))
  union all
  select 'platform', n.id, p.user_id, n.created_at
  from people p
  join private.platform_admins a on a.user_id = p.user_id
  join public.platform_notifications n on n.recipient = p.user_id
  where n.pushed_at is null and n.opened_at is null
    and n.created_at >= p.since and n.created_at > p_now - interval '12 hours'
    and not private.is_push_night(p_now, 'America/Mexico_City');
$$;

-- Igual que en 0058, con la cita y la zona de la sucursal.
create or replace function public.claim_push(p_secret text, p_now timestamptz default now())
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_u uuid;
  v_ids uuid[];
  v_items jsonb;
  v_out jsonb := '[]'::jsonb;
begin
  if not exists (select 1 from private.push_config c where c.secret = p_secret) then
    raise exception 'Sin acceso' using errcode = '42501';
  end if;
  for v_u in select distinct p.user_id from private.push_pending(p_now) p limit 200 loop
    perform private.act_as(v_u);

    with taken as (
      update public.notifications n set pushed_at = now()
      where n.pushed_at is null and n.id in (select p.id from private.push_pending(p_now) p where p.source = 'clinic' and p.user_id = v_u)
      returning n.id
    )
    select coalesce(array_agg(id), '{}') into v_ids from taken;

    select coalesce(jsonb_agg(jsonb_build_object(
      'source', 'clinic', 'id', n.id, 'tenant_id', n.tenant_id, 'kind', n.kind, 'created_at', n.created_at,
      'actor_name', coalesce(nullif(btrim(am.display_name), ''), nullif(btrim(ap.full_name), '')),
      'task_id', n.task_id, 'task_title', t.title, 'task_status', t.status, 'due_time', to_char(t.due_time, 'HH24:MI'),
      'quote_id', n.quote_id, 'quote_folio', q.folio,
      'patient_name', pa.full_name, 'lead_name', l.full_name,
      'event_id', n.event_id, 'event_title', e.title, 'event_starts_at', e.starts_at, 'event_all_day', e.all_day, 'event_for_team', e.for_team,
      'appointment_id', n.appointment_id, 'appointment_starts_at', c.starts_at,
      'appointment_doctor', case when c.doctor_id <> n.recipient then coalesce(nullif(btrim(dm.display_name), ''), nullif(btrim(dp.full_name), '')) end,
      'branch_tz', br.timezone,
      'notice_days', n.notice_days,
      'plan_kind', case when n.kind in ('plan_changed', 'account_active') then tn.kind end,
      'ticket_id', n.ticket_id, 'ticket_subject', st.subject,
      'announcement_id', n.announcement_id, 'announcement_title', an.title, 'announcement_from_platform', an.from_platform
    ) order by n.created_at, n.id), '[]'::jsonb) into v_items
    from public.notifications n
    left join public.tasks t on t.id = n.task_id
    left join public.quotes q on q.id = coalesce(n.quote_id, t.quote_id)
    left join public.appointments c on c.id = n.appointment_id
    left join public.patients pa on pa.id = coalesce(t.patient_id, q.patient_id, c.patient_id)
    left join public.leads l on l.id = coalesce(t.lead_id, c.lead_id)
    left join public.calendar_events e on e.id = n.event_id
    left join public.memberships dm on dm.id = c.doctor_id
    left join public.profiles dp on dp.id = dm.user_id
    left join public.branches br on br.id = coalesce(c.branch_id, e.branch_id)
    left join public.memberships am on am.id = n.actor
    left join public.profiles ap on ap.id = am.user_id
    left join public.tenants tn on tn.id = n.tenant_id
    left join public.support_tickets st on st.id = n.ticket_id
    left join public.announcements an on an.id = n.announcement_id
    where n.id = any (v_ids) and private.can_see_notification(n);

    with taken as (
      update public.platform_notifications n set pushed_at = now()
      where n.pushed_at is null and n.id in (select p.id from private.push_pending(p_now) p where p.source = 'platform' and p.user_id = v_u)
      returning n.id
    )
    select coalesce(array_agg(id), '{}') into v_ids from taken;

    select v_items || coalesce(jsonb_agg(jsonb_build_object(
      'source', 'platform', 'id', n.id, 'kind', n.kind, 'created_at', n.created_at,
      'tenant_name', tn.display_name, 'ticket_id', n.ticket_id, 'ticket_subject', st.subject, 'ticket_kind', st.kind,
      'visitor_chat_id', n.visitor_chat_id, 'visitor_name', vc.name
    ) order by n.created_at, n.id), '[]'::jsonb) into v_items
    from public.platform_notifications n
    left join public.tenants tn on tn.id = n.tenant_id
    left join public.support_tickets st on st.id = n.ticket_id
    left join private.visitor_chats vc on vc.id = n.visitor_chat_id
    where n.id = any (v_ids)
      and (n.kind not in ('tenant_trial_ending', 'tenant_trial_expired')
           or (tn.status = 'active' and tn.trial_ends_at is not null
               and (tn.trial_ends_at at time zone private.tenant_tz(tn.id))::date = n.ref_date));

    if jsonb_array_length(v_items) > 0 then
      v_out := v_out || jsonb_build_array(jsonb_build_object('items', v_items, 'targets', (
        select jsonb_agg(jsonb_build_object('id', s.id, 'endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth) order by s.created_at)
        from private.push_subscriptions s where s.user_id = v_u)));
    end if;
  end loop;
  perform private.act_as(null);
  return v_out;
end;
$$;
