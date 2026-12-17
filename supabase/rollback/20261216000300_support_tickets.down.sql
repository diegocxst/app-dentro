-- Rollback de 0053 · tickets de soporte. Borra tickets, mensajes, capturas y sus avisos.

drop function if exists public.platform_tickets(text, text, integer, integer);
drop function if exists public.get_support_ticket(uuid);
drop function if exists public.list_support_tickets(uuid, text, integer, integer);
drop function if exists public.attach_support_files(uuid, text[]);
drop function if exists public.platform_set_ticket_status(uuid, text);
drop function if exists public.platform_reply_ticket(uuid, text, text);
drop function if exists public.reply_support_ticket(uuid, text);
drop function if exists public.create_support_ticket(uuid, text, text, text);
drop function if exists private.notify_ticket_platform(public.support_tickets, text);
drop function if exists private.notify_ticket_clinic(public.support_tickets, text);
drop function if exists private.require_ticket(uuid);

-- Avisos: como en 0052.
delete from public.notifications where kind in ('ticket_reply', 'ticket_status');
drop index if exists public.notifications_ticket_idx;
alter table public.notifications drop constraint if exists notifications_ticket_kind_check;
alter table public.notifications drop constraint if exists notifications_ticket_fkey;
alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check
  check (kind in ('task_assigned', 'task_due', 'task_overdue', 'task_closed', 'task_reminder', 'quote_no_reply', 'event',
                  'trial_ending', 'trial_expired', 'plan_changed', 'account_active'));

delete from public.platform_notifications where kind in ('ticket_new', 'ticket_message');
drop index if exists public.platform_notifications_ticket_idx;
alter table public.platform_notifications drop constraint if exists platform_notifications_ticket_check;
alter table public.platform_notifications drop constraint if exists platform_notifications_tenant_check;
alter table public.platform_notifications drop constraint if exists platform_notifications_ref_date_check;
alter table public.platform_notifications add constraint platform_notifications_check check ((kind like 'tenant_%') = (tenant_id is not null));
alter table public.platform_notifications add constraint platform_notifications_check1 check (kind = 'tenant_new' or ref_date is not null);
alter table public.platform_notifications drop constraint platform_notifications_kind_check;
alter table public.platform_notifications add constraint platform_notifications_kind_check
  check (kind in ('tenant_new', 'tenant_trial_ending', 'tenant_trial_expired', 'space_db', 'space_storage'));
drop index if exists public.platform_notifications_once_idx;
create unique index platform_notifications_once_idx on public.platform_notifications (recipient, kind, tenant_id, ref_date) nulls not distinct
  where kind <> 'tenant_new';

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
        and (t.trial_ends_at at time zone private.tenant_tz(t.id))::date = p_n.ref_date));
$$;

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
        'trial_ends_at', case when p.kind in ('trial_ending', 'trial_expired') then tn.trial_ends_at end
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
    ), '[]'::jsonb)
  ) into v_out;
  return v_out;
end;
$$;

create or replace function public.list_platform_notifications(p_scope text default 'recent', p_limit integer default 20, p_offset integer default 0)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
  v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_out jsonb;
begin
  perform private.require_platform_admin();
  if p_scope not in ('recent', 'all') then
    raise exception 'Filtro no válido' using errcode = '22023';
  end if;
  perform private.ensure_platform_notifications();

  with mine as (
    select n.* from public.platform_notifications n
    left join public.tenants t on t.id = n.tenant_id
    where n.recipient = v_me
      and (n.kind not in ('tenant_trial_ending', 'tenant_trial_expired')
           or (t.status = 'active' and t.trial_ends_at is not null
               and (t.trial_ends_at at time zone private.tenant_tz(t.id))::date = n.ref_date))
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
        'id', p.id, 'kind', p.kind, 'created_at', p.created_at, 'opened_at', p.opened_at,
        'tenant_id', p.tenant_id, 'tenant_name', t.display_name, 'tenant_kind', t.kind,
        'trial_ends_at', t.trial_ends_at, 'ref_date', p.ref_date
      ) order by p.created_at desc, p.id)
      from page p
      left join public.tenants t on t.id = p.tenant_id
    ), '[]'::jsonb)
  ) into v_out;
  return v_out;
end;
$$;

alter table public.notifications drop column if exists ticket_id;
alter table public.platform_notifications drop column if exists ticket_id;

-- Capturas y tablas.
drop policy if exists support_attachments_read on storage.objects;
drop policy if exists support_attachments_insert on storage.objects;
-- Los archivos del bucket se borran antes desde el panel o la API de Storage.
set local storage.allow_delete_query = 'true';
delete from storage.buckets where id = 'support-attachments';
drop function if exists private.can_use_support_file(text);
drop function if exists private.support_path_ticket(text);
drop function if exists private.is_support_path(uuid, uuid, text);
drop table if exists public.support_attachments;
drop table if exists public.support_messages;
drop table if exists public.support_tickets;
drop function if exists private.can_see_ticket(uuid, uuid);
