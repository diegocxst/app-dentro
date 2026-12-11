-- =============================================================================
-- 0040 · Notificaciones y eliminar tareas anuladas (E3 · M8-A, ajustes de Diego)
--
-- Reglas (aprobadas por Diego el 2026-12-11, ver docs/decisiones.md):
--   * Notificaciones guardadas por persona (membresía). Sin texto propio: el título
--     se arma al leer desde la tarea o el presupuesto (así no se copian datos del
--     paciente y, si la tarea se elimina, su notificación se va con ella).
--   * Avisan: te asignan una tarea (task_assigned); tu tarea es hoy (task_due) o se
--     venció (task_overdue); la persona a quien le diste una tarea la terminó o la
--     anuló (task_closed); un presupuesto tuyo lleva 3 días sin respuesta
--     (quote_no_reply). 'event' queda para M8-B.
--   * Las de «hoy», «vencida» y «sin respuesta» se crean al leer (sin proceso
--     programado), una sola vez cada una.
--   * Se marca abierta al tocarla. Campana e Inicio (p_scope 'recent'): las no
--     abiertas siempre y las abiertas hasta 48 h después. Página (p_scope 'all'):
--     las de hasta 15 días y las no abiertas de cualquier fecha.
--   * Solo las ve su destinataria o destinatario, y solo mientras pueda ver lo
--     ligado. El superadmin no las ve.
--   * Una tarea ANULADA se puede eliminar definitivamente (excepción aprobada por
--     Diego): quien puede editarla. Auditoría sin contenido.
--   * task_bell y mark_tasks_seen (0039) quedan sin uso en la app; se quitarán en una
--     migración de limpieza.
-- Rollback: supabase/rollback/20261211000300_notifications.down.sql
-- =============================================================================

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  recipient uuid not null,
  kind text not null check (kind in ('task_assigned', 'task_due', 'task_overdue', 'task_closed', 'quote_no_reply', 'event')),
  task_id uuid,
  quote_id uuid,
  actor uuid,
  ref_date date,
  opened_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (tenant_id, recipient) references public.memberships (tenant_id, id) on delete cascade,
  foreign key (tenant_id, task_id) references public.tasks (tenant_id, id) on delete cascade,
  foreign key (tenant_id, quote_id) references public.quotes (tenant_id, id) on delete cascade,
  foreign key (tenant_id, actor) references public.memberships (tenant_id, id) on delete set null (actor),
  check (kind not like 'task_%' or task_id is not null),
  check (kind <> 'quote_no_reply' or quote_id is not null)
);
-- Una sola vez cada aviso (por persona, tipo, tarea o presupuesto y fecha de referencia).
create unique index notifications_once_idx on public.notifications (recipient, kind, task_id, quote_id, ref_date) nulls not distinct
  where kind in ('task_due', 'task_overdue', 'quote_no_reply');
create index notifications_recipient_idx on public.notifications (tenant_id, recipient, created_at desc);
create index notifications_unread_idx on public.notifications (tenant_id, recipient) where opened_at is null;
create index notifications_task_idx on public.notifications (tenant_id, task_id) where task_id is not null;
create index notifications_quote_idx on public.notifications (tenant_id, quote_id) where quote_id is not null;

-- -----------------------------------------------------------------------------
-- Avisos de las tareas (triggers): asignación y cierre.
-- -----------------------------------------------------------------------------
create or replace function private.notify_task_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (private.my_membership(new.tenant_id)).id;
  v_creator uuid;
begin
  -- Te la asignaron (al crearla o al reasignarla) y no fuiste tú.
  if (tg_op = 'INSERT' or new.assigned_to is distinct from old.assigned_to)
     and new.status = 'pendiente' and new.assigned_to is distinct from v_actor then
    insert into public.notifications (tenant_id, recipient, kind, task_id, actor)
    values (new.tenant_id, new.assigned_to, 'task_assigned', new.id, v_actor);
  end if;

  -- Terminaron o anularon tu encargo: avisa a quien la creó, si no fue quien la cerró.
  if tg_op = 'UPDATE' and old.status = 'pendiente' and new.status in ('hecha', 'anulada') and new.created_by is not null then
    select m.id into v_creator from public.memberships m
    where m.tenant_id = new.tenant_id and m.user_id = new.created_by and m.status = 'active';
    if v_creator is not null and v_creator is distinct from v_actor and v_creator <> new.assigned_to then
      insert into public.notifications (tenant_id, recipient, kind, task_id, actor)
      values (new.tenant_id, v_creator, 'task_closed', new.id, v_actor);
    end if;
  end if;
  return new;
end;
$$;
revoke all on function private.notify_task_change() from public, anon, authenticated;

create trigger tasks_notify after insert or update of assigned_to, status on public.tasks
  for each row execute function private.notify_task_change();

-- Al abrir el aviso de asignación, la tarea deja de ser «Nueva» (tasks.seen_at).
create or replace function private.mark_task_seen_from(p_task uuid, p_member uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.tasks set seen_at = now() where id = p_task and assigned_to = p_member and seen_at is null;
$$;
revoke all on function private.mark_task_seen_from(uuid, uuid) from public, anon, authenticated;

-- Crea (una sola vez) los avisos de «hoy», «vencida» y «presupuesto sin respuesta».
create or replace function private.ensure_due_notifications(p_tenant uuid, p_member uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone private.tenant_tz(p_tenant))::date;
begin
  insert into public.notifications (tenant_id, recipient, kind, task_id, ref_date)
  select t.tenant_id, t.assigned_to, case when t.due_date = v_today then 'task_due' else 'task_overdue' end, t.id, t.due_date
  from public.tasks t
  where t.tenant_id = p_tenant and t.assigned_to = p_member and t.status = 'pendiente' and t.due_date <= v_today
  on conflict do nothing;

  -- Presupuestos que capturé, presentados o en duda, 3 días sin seguimiento.
  insert into public.notifications (tenant_id, recipient, kind, quote_id, ref_date)
  select q.tenant_id, p_member, 'quote_no_reply', q.id, (coalesce(q.last_followup_at, q.sent_at, q.status_changed_at) at time zone private.tenant_tz(p_tenant))::date
  from public.quotes q
  join public.memberships m on m.id = p_member and m.tenant_id = q.tenant_id and m.user_id = q.created_by
  where q.tenant_id = p_tenant and q.status in ('presentado', 'en_duda') and m.role <> 'doctor_intern'
    and coalesce(q.last_followup_at, q.sent_at, q.status_changed_at) <= now() - interval '3 days'
  on conflict do nothing;
end;
$$;
revoke all on function private.ensure_due_notifications(uuid, uuid) from public, anon, authenticated;

-- ¿La persona que llama todavía puede ver lo ligado a la notificación?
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

-- -----------------------------------------------------------------------------
-- RPC
-- -----------------------------------------------------------------------------

-- Mis notificaciones. p_scope 'recent' (campana e Inicio) o 'all' (página, 15 días).
-- Devuelve { total, unread, items }.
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

-- Abrir una notificación (p_id), las de una tarea (p_task, al abrir la tarea) o todas
-- (sin ninguno de los dos). Devuelve cuántas se abrieron.
create or replace function public.open_notifications(p_tenant uuid, p_id uuid default null, p_task uuid default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me public.memberships;
  v_n integer;
  v_task uuid;
begin
  perform private.require_uid();
  v_me := private.my_membership(p_tenant);
  if v_me.id is null or not private.is_member(p_tenant) then
    raise exception 'Sin acceso' using errcode = '42501';
  end if;
  if p_id is not null and not exists (select 1 from public.notifications where id = p_id and tenant_id = p_tenant and recipient = v_me.id) then
    raise exception 'Notificación no encontrada' using errcode = 'P0002';
  end if;
  for v_task in
    select n.task_id from public.notifications n
    where n.tenant_id = p_tenant and n.recipient = v_me.id and n.opened_at is null and n.kind = 'task_assigned'
      and (p_id is null or n.id = p_id) and (p_task is null or n.task_id = p_task)
  loop
    perform private.mark_task_seen_from(v_task, v_me.id);
  end loop;
  update public.notifications set opened_at = now()
  where tenant_id = p_tenant and recipient = v_me.id and opened_at is null and (p_id is null or id = p_id)
    and (p_task is null or task_id = p_task);
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

-- Eliminar definitivamente una tarea ANULADA (con sus notificaciones).
create or replace function public.delete_task(p_task uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_t public.tasks := private.require_task_writer(p_task);
begin
  if v_t.status <> 'anulada' then
    raise exception 'Primero anula la tarea' using errcode = '22023';
  end if;
  delete from public.tasks where id = p_task;
  perform private.write_audit(v_t.tenant_id, 'task.deleted', 'task', v_t.id::text);
end;
$$;

revoke all on function public.list_notifications(uuid, text, integer, integer) from public, anon;
grant execute on function public.list_notifications(uuid, text, integer, integer) to authenticated;
revoke all on function public.open_notifications(uuid, uuid, uuid) from public, anon;
grant execute on function public.open_notifications(uuid, uuid, uuid) to authenticated;
revoke all on function public.delete_task(uuid) from public, anon;
grant execute on function public.delete_task(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- RLS: solo la destinataria o el destinatario. Escritura solo por RPC y triggers.
-- -----------------------------------------------------------------------------
alter table public.notifications enable row level security;
revoke all on public.notifications from anon, authenticated;
grant select on public.notifications to authenticated;

-- Id de mi membresía activa en la clínica (para la política de lectura).
create or replace function private.my_membership_id(p_tenant uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.id from public.memberships m
  join public.tenants t on t.id = m.tenant_id
  where m.tenant_id = p_tenant and m.user_id = (select auth.uid()) and m.status = 'active' and t.status <> 'cancelled';
$$;
revoke all on function private.my_membership_id(uuid) from public, anon;
grant execute on function private.my_membership_id(uuid) to authenticated;

create policy notifications_select on public.notifications
  for select to authenticated
  using (recipient = (select private.my_membership_id(tenant_id)));
