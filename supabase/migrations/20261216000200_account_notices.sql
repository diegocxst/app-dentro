-- =============================================================================
-- 0052 · Avisos de cuenta y de la plataforma (M15-B1)
--
-- Reglas (aprobadas por Diego el 2026-12-16, ver docs/decisiones.md):
--   * Dos campanas sin mezclar.
--   * Clínica (tabla `notifications`, solo la gerencia: dueña o dueño y administración):
--       trial_ending   la prueba termina en 7, 3 o 1 día (uno por umbral; si la cuenta
--                      no entró a tiempo, solo el umbral más cercano).
--       trial_expired  la prueba terminó (la clínica queda en solo lectura).
--       plan_changed   la plataforma cambió el plan o los extras.
--       account_active la plataforma activó la cuenta (quitó la prueba o la reactivó).
--     Los de prueba se crean al leer y guardan la fecha de fin (`ref_date`) y el umbral
--     (`notice_days`): si la plataforma cambia la fecha o activa la cuenta, dejan de verse.
--     Los de plan y cuenta los crea un trigger en `tenants`. Sin texto propio ni montos.
--   * Plataforma (tabla `platform_notifications`, una fila por superadmin; funciona sin
--     clínica propia):
--       tenant_new            una clínica se registró (trigger al crearla).
--       tenant_trial_ending   a una clínica le quedan 3 días de prueba.
--       tenant_trial_expired  a una clínica se le terminó la prueba.
--       space_db / space_storage  la base o los documentos pasaron del 80 % del plan
--                      gratis de Supabase (500 MB y 1 GB). Se revisa la primera vez que un
--                      superadmin abre la app cada día; vuelve a avisar solo si baja del
--                      80 % y vuelve a subir.
--     Solo conteos y nombres de clínicas, nunca datos clínicos.
--   * Cada aviso sale una sola vez. Abierto al tocarlo; campana: no abiertos y abiertos
--     hasta 48 h; página: hasta 15 días y los no abiertos de cualquier fecha.
-- Rollback: supabase/rollback/20261216000200_account_notices.down.sql
-- =============================================================================

-- ------------------------------------------------------------ clínica ---------
alter table public.notifications add column notice_days smallint;
alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check
  check (kind in ('task_assigned', 'task_due', 'task_overdue', 'task_closed', 'task_reminder', 'quote_no_reply', 'event',
                  'trial_ending', 'trial_expired', 'plan_changed', 'account_active'));
alter table public.notifications add constraint notifications_trial_check
  check (kind not in ('trial_ending', 'trial_expired') or ref_date is not null);
alter table public.notifications add constraint notifications_notice_days_check
  check ((kind = 'trial_ending') = (notice_days is not null) and (notice_days is null or notice_days in (1, 3, 7)));
create unique index notifications_trial_once_idx on public.notifications (recipient, kind, ref_date, notice_days) nulls not distinct
  where kind in ('trial_ending', 'trial_expired');

-- Avisos de prueba de la gerencia (se llama desde ensure_due_notifications).
create or replace function private.ensure_trial_notifications(p_tenant uuid, p_member uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_t public.tenants;
  v_end date;
  v_left interval;
  v_days smallint;
begin
  if not exists (select 1 from public.memberships m where m.id = p_member and m.tenant_id = p_tenant
                   and m.status = 'active' and m.role in ('owner', 'admin')) then
    return;
  end if;
  select * into v_t from public.tenants where id = p_tenant;
  if v_t.trial_ends_at is null or v_t.status <> 'active' then
    return;
  end if;
  v_end := (v_t.trial_ends_at at time zone private.tenant_tz(p_tenant))::date;
  v_left := v_t.trial_ends_at - now();
  if v_left <= interval '0' then
    insert into public.notifications (tenant_id, recipient, kind, ref_date)
    values (p_tenant, p_member, 'trial_expired', v_end)
    on conflict do nothing;
    return;
  end if;
  v_days := case when v_left <= interval '1 day' then 1 when v_left <= interval '3 days' then 3
                 when v_left <= interval '7 days' then 7 end;
  if v_days is not null then
    insert into public.notifications (tenant_id, recipient, kind, ref_date, notice_days)
    values (p_tenant, p_member, 'trial_ending', v_end, v_days)
    on conflict do nothing;
  end if;
end;
$$;
revoke all on function private.ensure_trial_notifications(uuid, uuid) from public, anon, authenticated;

-- Igual que en 0043, más los avisos de prueba.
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
end;
$$;
revoke all on function private.ensure_due_notifications(uuid, uuid) from public, anon, authenticated;

-- Igual que en 0044, más: los avisos de cuenta solo para la gerencia, y los de prueba
-- solo mientras la fecha de fin siga siendo la misma y la clínica siga en prueba.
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
revoke all on function private.can_see_notification(public.notifications) from public, anon, authenticated;

-- Avisa a la gerencia cuando la plataforma cambia el plan o activa la cuenta.
create or replace function private.notify_account_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_kind text;
begin
  if (old.trial_ends_at is not null and new.trial_ends_at is null and new.status = 'active')
     or (old.status <> 'active' and new.status = 'active') then
    v_kind := 'account_active';
  elsif new.kind is distinct from old.kind or new.extra_doctors <> old.extra_doctors
        or new.extra_branches <> old.extra_branches then
    v_kind := 'plan_changed';
  end if;
  if v_kind is not null then
    insert into public.notifications (tenant_id, recipient, kind)
    select new.id, m.id, v_kind from public.memberships m
    where m.tenant_id = new.id and m.status = 'active' and m.role in ('owner', 'admin');
  end if;
  return new;
end;
$$;
revoke all on function private.notify_account_change() from public, anon, authenticated;

create trigger tenants_notify_account after update of kind, extra_doctors, extra_branches, trial_ends_at, status
  on public.tenants for each row execute function private.notify_account_change();

-- Igual que en 0044, con los datos de la cuenta (plan, prueba y días del aviso).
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

-- ---------------------------------------------------------- plataforma --------
create table public.platform_notifications (
  id uuid primary key default gen_random_uuid(),
  recipient uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('tenant_new', 'tenant_trial_ending', 'tenant_trial_expired', 'space_db', 'space_storage')),
  tenant_id uuid references public.tenants (id) on delete cascade,
  ref_date date,
  opened_at timestamptz,
  created_at timestamptz not null default now(),
  check ((kind like 'tenant_%') = (tenant_id is not null)),
  check (kind = 'tenant_new' or ref_date is not null)
);
create unique index platform_notifications_once_idx on public.platform_notifications (recipient, kind, tenant_id, ref_date) nulls not distinct
  where kind <> 'tenant_new';
create unique index platform_notifications_new_idx on public.platform_notifications (recipient, tenant_id) where kind = 'tenant_new';
create index platform_notifications_recipient_idx on public.platform_notifications (recipient, created_at desc);
create index platform_notifications_unread_idx on public.platform_notifications (recipient) where opened_at is null;
create index platform_notifications_tenant_idx on public.platform_notifications (tenant_id) where tenant_id is not null;

alter table public.platform_notifications enable row level security;
revoke all on public.platform_notifications from anon, authenticated;
grant select on public.platform_notifications to authenticated;
create policy platform_notifications_select on public.platform_notifications
  for select to authenticated
  using (recipient = (select auth.uid()) and (select private.is_platform_admin()));

-- Estado del espacio (para avisar solo al cruzar el 80 %) y última revisión del día.
create table private.platform_space_state (
  kind text primary key check (kind in ('space_db', 'space_storage')),
  over boolean not null default false,
  since date,
  checked_on date
);
insert into private.platform_space_state (kind) values ('space_db'), ('space_storage');

-- Una clínica nueva avisa a cada superadmin.
create or replace function private.notify_tenant_new()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.platform_notifications (recipient, kind, tenant_id)
  select pa.user_id, 'tenant_new', new.id from private.platform_admins pa
  on conflict do nothing;
  return new;
end;
$$;
revoke all on function private.notify_tenant_new() from public, anon, authenticated;

create trigger tenants_notify_platform after insert on public.tenants
  for each row execute function private.notify_tenant_new();

-- Avisos que se crean al leer: pruebas (siempre) y espacio (una vez al día).
create or replace function private.ensure_platform_notifications()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'America/Mexico_City')::date;
  v_s private.platform_space_state;
  v_bytes bigint;
  v_over boolean;
begin
  -- Clínicas activas con 3 días o menos de prueba, o ya vencidas.
  insert into public.platform_notifications (recipient, kind, tenant_id, ref_date)
  select pa.user_id,
         case when t.trial_ends_at <= now() then 'tenant_trial_expired' else 'tenant_trial_ending' end,
         t.id, (t.trial_ends_at at time zone private.tenant_tz(t.id))::date
  from public.tenants t
  cross join private.platform_admins pa
  where t.status = 'active' and t.trial_ends_at is not null and t.trial_ends_at <= now() + interval '3 days'
  on conflict do nothing;

  -- Espacio: una revisión al día (para todos los superadmin).
  for v_s in select * from private.platform_space_state for update loop
    continue when v_s.checked_on = v_today;
    if v_s.kind = 'space_db' then
      v_bytes := pg_database_size(current_database());
      v_over := v_bytes >= 0.8 * 500 * 1024 * 1024;
    else
      v_bytes := coalesce((select sum((o.metadata ->> 'size')::bigint) from storage.objects o), 0);
      v_over := v_bytes >= 0.8 * 1024 * 1024 * 1024;
    end if;
    if v_over and not v_s.over then
      insert into public.platform_notifications (recipient, kind, ref_date)
      select pa.user_id, v_s.kind, v_today from private.platform_admins pa
      on conflict do nothing;
    end if;
    update private.platform_space_state
    set over = v_over, since = case when v_over and not v_s.over then v_today when v_over then since end,
        checked_on = v_today
    where kind = v_s.kind;
  end loop;
end;
$$;
revoke all on function private.ensure_platform_notifications() from public, anon, authenticated;

-- Mis avisos de la plataforma. Los de prueba se ocultan si la fecha de la clínica cambió
-- o ya no está en prueba.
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

-- Abrir un aviso de la plataforma (p_id) o todos los míos (sin p_id).
create or replace function public.open_platform_notifications(p_id uuid default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_n integer;
begin
  perform private.require_platform_admin();
  if p_id is not null and not exists (select 1 from public.platform_notifications where id = p_id and recipient = (select auth.uid())) then
    raise exception 'Aviso no encontrado' using errcode = 'P0002';
  end if;
  update public.platform_notifications set opened_at = now()
  where recipient = (select auth.uid()) and opened_at is null and (p_id is null or id = p_id);
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

revoke all on function public.list_platform_notifications(text, integer, integer) from public, anon;
grant execute on function public.list_platform_notifications(text, integer, integer) to authenticated;
revoke all on function public.open_platform_notifications(uuid) from public, anon;
grant execute on function public.open_platform_notifications(uuid) to authenticated;
