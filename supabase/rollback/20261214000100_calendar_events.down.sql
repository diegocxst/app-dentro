-- =============================================================================
-- ROLLBACK · 20261214000100_calendar_events (0044, eventos en el calendario)
-- Quita eventos, su aviso en notificaciones y regresa can_see_notification y
-- list_notifications a como quedaron en 0040.
-- =============================================================================

drop function if exists public.event_appointment_conflicts(uuid, timestamptz, timestamptz, boolean, uuid, boolean, text, date);
drop function if exists public.list_events(uuid, timestamptz, timestamptz, uuid);
drop function if exists public.delete_event(uuid, text);
drop function if exists public.update_event(uuid, text, timestamptz, timestamptz, boolean, public.event_kind, uuid, boolean, text, text);
drop function if exists public.create_event(uuid, text, timestamptz, timestamptz, boolean, public.event_kind, uuid, boolean, text, text, date);

delete from public.notifications where kind = 'event';
drop index if exists public.notifications_event_idx;
alter table public.notifications drop constraint if exists notifications_event_kind_check;
alter table public.notifications drop constraint if exists notifications_event_fkey;
alter table public.notifications drop column if exists event_id;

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
      and not private.has_role(p_n.tenant_id, array['doctor_intern']::public.tenant_role[]));
$$;
revoke all on function private.can_see_notification(public.notifications) from public, anon, authenticated;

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
        'lead_id', t.lead_id, 'lead_name', l.full_name
      ) order by p.created_at desc, p.id)
      from page p
      left join public.tasks t on t.id = p.task_id
      left join public.quotes q on q.id = coalesce(p.quote_id, t.quote_id)
      left join public.patients pa on pa.id = coalesce(t.patient_id, q.patient_id)
      left join public.leads l on l.id = t.lead_id
      left join public.memberships am on am.id = p.actor
      left join public.profiles ap on ap.id = am.user_id
    ), '[]'::jsonb)
  ) into v_out;
  return v_out;
end;
$$;

drop function if exists private.notify_event(public.calendar_events, uuid);
drop function if exists private.event_occurrences(text, boolean, timestamptz, timestamptz, text, date);
drop function if exists private.check_event(uuid, uuid, uuid, boolean);
drop function if exists private.can_edit_event(public.calendar_events);
drop table if exists public.calendar_events;
drop function if exists private.can_see_event(uuid, uuid, uuid, boolean, uuid);
drop function if exists private.my_branch_membership(uuid, uuid);
drop type if exists public.event_kind;
