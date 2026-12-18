-- Rollback de 0057 · chat para visitantes. Borra las conversaciones, sus mensajes y sus avisos.

drop function if exists public.platform_set_visitor_status(uuid, text);
drop function if exists public.platform_reply_visitor(uuid, text);
drop function if exists public.platform_visitor_chat(uuid);
drop function if exists public.platform_visitor_chats(text, text, integer, integer);
drop function if exists public.visitor_chat_read(text);
drop function if exists public.visitor_chat_send(text, text);
drop function if exists public.visitor_chat_start(text, text, text, text, text, text, text);
drop function if exists public.list_platform_notifications(text, integer, integer, boolean);
drop function if exists private.visitor_chat_view(uuid);
drop function if exists private.notify_visitor_platform(uuid, text);

-- Avisos: como en 0053.
delete from public.platform_notifications where kind in ('visitor_new', 'visitor_message');
drop index if exists public.platform_notifications_visitor_idx;
alter table public.platform_notifications drop constraint if exists platform_notifications_visitor_check;
alter table public.platform_notifications drop constraint if exists platform_notifications_ref_date_check;
alter table public.platform_notifications add constraint platform_notifications_ref_date_check
  check (kind in ('tenant_new', 'ticket_new', 'ticket_message') or ref_date is not null);
alter table public.platform_notifications drop constraint platform_notifications_kind_check;
alter table public.platform_notifications add constraint platform_notifications_kind_check
  check (kind in ('tenant_new', 'tenant_trial_ending', 'tenant_trial_expired', 'space_db', 'space_storage', 'ticket_new', 'ticket_message'));
alter table public.platform_notifications drop column if exists visitor_chat_id;

drop table if exists private.visitor_messages;
drop table if exists private.visitor_chats;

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
        'trial_ends_at', t.trial_ends_at, 'ref_date', p.ref_date,
        'ticket_id', p.ticket_id, 'ticket_number', st.number, 'ticket_subject', st.subject, 'ticket_kind', st.kind
      ) order by p.created_at desc, p.id)
      from page p
      left join public.tenants t on t.id = p.tenant_id
      left join public.support_tickets st on st.id = p.ticket_id
    ), '[]'::jsonb)
  ) into v_out;
  return v_out;
end;
$$;
revoke all on function public.list_platform_notifications(text, integer, integer) from public, anon;
grant execute on function public.list_platform_notifications(text, integer, integer) to authenticated;
