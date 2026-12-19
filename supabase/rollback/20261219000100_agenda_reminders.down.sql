-- =============================================================================
-- ROLLBACK · 20261219000100_agenda_reminders (0059, recordatorio en citas y eventos)
-- Quita los recordatorios elegidos y sus avisos. Las citas y los eventos se conservan.
-- =============================================================================

-- Como en 0054.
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

  perform private.ensure_trial_notifications(p_tenant, p_member);
  perform private.ensure_announcement_notifications(p_tenant, p_member);
end;
$$;

-- Como en 0054.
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

-- Como en 0054.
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
        'patient_id', coalesce(t.patient_id, q.patient_id), 'patient_name', pa.full_name,
        'lead_id', t.lead_id, 'lead_name', l.full_name,
        'event_id', p.event_id, 'event_title', e.title, 'event_starts_at', e.starts_at, 'event_all_day', e.all_day,
        'event_for_team', e.for_team, 'event_repeat', e.repeat,
        'event_branch_id', e.branch_id,
        'notice_days', p.notice_days, 'ref_date', p.ref_date,
        'plan_kind', case when p.kind in ('plan_changed', 'account_active') then tn.kind end,
        'trial_ends_at', case when p.kind in ('trial_ending', 'trial_expired') then tn.trial_ends_at end,
        'ticket_id', p.ticket_id, 'ticket_number', st.number, 'ticket_subject', st.subject, 'ticket_status', st.status,
        'announcement_id', p.announcement_id, 'announcement_title', an.title, 'announcement_from_platform', an.from_platform
      ) order by p.created_at desc, p.id)
      from page p
      left join public.tasks t on t.id = p.task_id
      left join public.quotes q on q.id = coalesce(p.quote_id, t.quote_id)
      left join public.patients pa on pa.id = coalesce(t.patient_id, q.patient_id)
      left join public.leads l on l.id = t.lead_id
      left join public.calendar_events e on e.id = p.event_id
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

-- Como en 0058.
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
    and (n.kind = 'task_reminder' or (n.kind = 'task_due' and k.due_time is not null)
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

-- Como en 0058.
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
      'notice_days', n.notice_days,
      'plan_kind', case when n.kind in ('plan_changed', 'account_active') then tn.kind end,
      'ticket_id', n.ticket_id, 'ticket_subject', st.subject,
      'announcement_id', n.announcement_id, 'announcement_title', an.title, 'announcement_from_platform', an.from_platform
    ) order by n.created_at, n.id), '[]'::jsonb) into v_items
    from public.notifications n
    left join public.tasks t on t.id = n.task_id
    left join public.quotes q on q.id = coalesce(n.quote_id, t.quote_id)
    left join public.patients pa on pa.id = coalesce(t.patient_id, q.patient_id)
    left join public.leads l on l.id = t.lead_id
    left join public.calendar_events e on e.id = n.event_id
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

drop function if exists public.set_appointment_reminder(uuid, integer);
drop function if exists public.set_event_reminder(uuid, integer, text);
drop trigger if exists appointments_reminder_changed on public.appointments;
drop trigger if exists calendar_events_reminder_changed on public.calendar_events;
drop function if exists private.appointment_reminder_changed();
drop function if exists private.event_reminder_changed();

delete from public.notifications where kind in ('appointment_reminder', 'event_reminder');
drop index if exists public.notifications_appointment_idx;
drop index if exists public.notifications_appointment_once_idx;
drop index if exists public.notifications_event_once_idx;
alter table public.notifications drop constraint if exists notifications_agenda_reminder_check;
alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check
  check (kind in ('task_assigned', 'task_due', 'task_overdue', 'task_closed', 'task_reminder', 'quote_no_reply', 'event',
                  'trial_ending', 'trial_expired', 'plan_changed', 'account_active', 'ticket_reply', 'ticket_status',
                  'announcement'));
alter table public.notifications drop column if exists appointment_id;

drop index if exists public.appointments_reminder_idx;
drop index if exists public.calendar_events_reminder_idx;
alter table public.calendar_events drop constraint if exists calendar_events_reminder_needs_time;
alter table public.calendar_events drop column if exists remind_minutes, drop column if exists remind_set_at;
alter table public.appointments drop column if exists remind_minutes, drop column if exists remind_set_at;
