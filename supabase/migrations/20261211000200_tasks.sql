-- =============================================================================
-- 0039 · Tareas y seguimientos (E3 · M8-A)
--
-- Reglas (aprobadas por Diego el 2026-12-11, ver docs/decisiones.md):
--   * Una tarea tiene título, fecha (obligatoria), hora (opcional), nota y una
--     persona responsable (membresía activa). Puede ir ligada a un paciente, a un
--     lead o a un presupuesto (el presupuesto fija a su paciente). Lead y paciente
--     no van juntos.
--   * La crea cualquier miembro activo que pueda escribir; puede asignarla a otra
--     persona con una nota. Quien la recibe debe poder ver lo ligado: un paciente
--     (gerencia y recepción, o su doctor tratante), un lead (solo gerencia y
--     recepción) o un presupuesto (además, sin pasantes).
--   * La ven la dueña, la administración y recepción (todas); doctores,
--     colaboradores y pasantes, solo las asignadas a ellos o creadas por ellos, y
--     si van ligadas a un paciente, solo si lo pueden ver. El superadmin no las ve.
--   * Estados: pendiente → hecha (y se puede reabrir) · pendiente → anulada (con
--     motivo). No se borran. Las edita o cierra quien la tiene asignada, quien la
--     creó o la gerencia y recepción.
--   * «Recordarme si no responde» (P20) es una tarea ligada al presupuesto. Las
--     tareas abiertas de un presupuesto se cierran solas cuando se acepta o se pierde.
--   * Campana calculada al momento (sin tabla de notificaciones): las tareas
--     pendientes asignadas a ti que te dio otra persona y no has visto, las vencidas
--     y las de hoy. Abrir la campana marca como vistas las nuevas.
--   * `origin`: 'manual' en M8-A; 'auto' para las que cree el servidor (M8-B).
--   * Auditoría sin título, nota ni datos del paciente.
-- Rollback: supabase/rollback/20261211000200_tasks.down.sql
-- =============================================================================

create type public.task_status as enum ('pendiente', 'hecha', 'anulada');

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 160),
  note text check (char_length(note) <= 1000),
  due_date date not null,
  due_time time,
  assigned_to uuid not null,
  patient_id uuid,
  lead_id uuid,
  quote_id uuid,
  status public.task_status not null default 'pendiente',
  status_note text check (char_length(status_note) <= 300),
  origin text not null default 'manual' check (origin in ('manual', 'auto')),
  seen_at timestamptz,
  done_at timestamptz,
  done_by uuid references auth.users (id) on delete set null,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, id),
  foreign key (tenant_id, assigned_to) references public.memberships (tenant_id, id),
  foreign key (tenant_id, patient_id) references public.patients (tenant_id, id) on delete cascade,
  foreign key (tenant_id, lead_id) references public.leads (tenant_id, id) on delete cascade,
  foreign key (tenant_id, quote_id) references public.quotes (tenant_id, id) on delete cascade,
  check (patient_id is null or lead_id is null),
  check (quote_id is null or patient_id is not null),
  -- coalesce: con NULL, «char_length(...) > 0» da «desconocido» y el CHECK lo dejaría pasar.
  check (status <> 'anulada' or coalesce(char_length(btrim(status_note)), 0) > 0),
  check ((status = 'hecha') = (done_at is not null))
);
create index tasks_tenant_status_due_idx on public.tasks (tenant_id, status, due_date, due_time);
create index tasks_assigned_idx on public.tasks (tenant_id, assigned_to, status, due_date);
create index tasks_patient_idx on public.tasks (tenant_id, patient_id) where patient_id is not null;
create index tasks_lead_idx on public.tasks (tenant_id, lead_id) where lead_id is not null;
create index tasks_quote_open_idx on public.tasks (tenant_id, quote_id) where quote_id is not null and status = 'pendiente';

create trigger tasks_set_updated_at before update on public.tasks
  for each row execute function private.set_updated_at();

-- -----------------------------------------------------------------------------
-- Helpers
-- -----------------------------------------------------------------------------

-- ¿Una membresía (no quien llama) puede ver lo ligado a la tarea?
create or replace function private.member_can_see_link(p_tenant uuid, p_membership uuid, p_patient uuid, p_lead uuid, p_quote uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.memberships m
    where m.id = p_membership and m.tenant_id = p_tenant and m.status = 'active'
      and (p_lead is null or m.role in ('owner', 'admin', 'reception'))
      and (p_quote is null or m.role <> 'doctor_intern')
      and (p_patient is null or m.role in ('owner', 'admin', 'reception') or exists (
        select 1 from public.patients p
        where p.id = p_patient and p.tenant_id = p_tenant and p.primary_doctor_id = m.id))
  );
$$;

-- ¿Quien llama ve esta tarea? (misma regla que la política de lectura)
create or replace function private.can_see_task(p_tenant uuid, p_assigned uuid, p_created_by uuid, p_patient uuid, p_lead uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_role(p_tenant, array['owner', 'admin', 'reception']::public.tenant_role[])
    or (
      p_lead is null
      and (p_patient is null or private.can_see_patient_id(p_patient))
      and exists (
        select 1 from public.memberships m
        join public.tenants t on t.id = m.tenant_id
        where m.tenant_id = p_tenant and m.user_id = (select auth.uid()) and m.status = 'active'
          and t.status <> 'cancelled'
          and (m.id = p_assigned or p_created_by = (select auth.uid()))
      )
    );
$$;

-- Quien puede editar o cerrar la tarea (la ve y escribe en su clínica). La devuelve.
create or replace function private.require_task_writer(p_task uuid)
returns public.tasks
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_t public.tasks;
begin
  perform private.require_uid();
  select * into v_t from public.tasks where id = p_task;
  if v_t.id is null or not private.can_see_task(v_t.tenant_id, v_t.assigned_to, v_t.created_by, v_t.patient_id, v_t.lead_id) then
    raise exception 'Tarea no encontrada' using errcode = 'P0002';
  end if;
  if not private.can_write(v_t.tenant_id, array['owner', 'admin', 'reception', 'doctor', 'doctor_collab', 'doctor_intern']::public.tenant_role[]) then
    raise exception 'Tu clínica está en solo lectura' using errcode = '42501';
  end if;
  return v_t;
end;
$$;

revoke all on function private.member_can_see_link(uuid, uuid, uuid, uuid, uuid) from public, anon, authenticated;
revoke all on function private.can_see_task(uuid, uuid, uuid, uuid, uuid) from public, anon;
grant execute on function private.can_see_task(uuid, uuid, uuid, uuid, uuid) to authenticated;
revoke all on function private.require_task_writer(uuid) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- RPC
-- -----------------------------------------------------------------------------

-- Nueva tarea. Sin responsable: quien la crea. Con presupuesto: toma a su paciente.
create or replace function public.create_task(
  p_tenant uuid,
  p_title text,
  p_due_date date,
  p_due_time time default null,
  p_assigned_to uuid default null,
  p_note text default null,
  p_patient uuid default null,
  p_lead uuid default null,
  p_quote uuid default null
)
returns public.tasks
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me public.memberships;
  v_patient uuid := p_patient;
  v_assigned uuid;
  v_t public.tasks;
  v_q public.quotes;
  v_l public.leads;
  v_p public.patients;
begin
  perform private.require_uid();
  if not private.can_write(p_tenant, array['owner', 'admin', 'reception', 'doctor', 'doctor_collab', 'doctor_intern']::public.tenant_role[]) then
    raise exception 'No tienes permiso para crear tareas' using errcode = '42501';
  end if;
  v_me := private.my_membership(p_tenant);
  if coalesce(char_length(btrim(p_title)), 0) not between 1 and 160 then
    raise exception 'Escribe la tarea (hasta 160 caracteres)' using errcode = '22023';
  end if;
  if p_due_date is null then
    raise exception 'Elige la fecha' using errcode = '22023';
  end if;
  if char_length(coalesce(p_note, '')) > 1000 then
    raise exception 'La nota es muy larga' using errcode = '22023';
  end if;
  if p_lead is not null and (p_patient is not null or p_quote is not null) then
    raise exception 'Una tarea va ligada a un lead o a un paciente, no a los dos' using errcode = '22023';
  end if;

  -- Lo ligado debe ser de esta clínica y quien crea debe poder verlo.
  if p_quote is not null then
    if v_me.role = 'doctor_intern' then
      raise exception 'Presupuesto no encontrado' using errcode = 'P0002';
    end if;
    v_q := private.require_quote_writer(p_quote);
    if v_q.tenant_id <> p_tenant then
      raise exception 'Presupuesto no encontrado' using errcode = 'P0002';
    end if;
    if v_patient is not null and v_patient <> v_q.patient_id then
      raise exception 'El presupuesto es de otro paciente' using errcode = '22023';
    end if;
    v_patient := v_q.patient_id;
  elsif v_patient is not null then
    select * into v_p from public.patients where id = v_patient;
    if v_p.id is null or v_p.tenant_id <> p_tenant or not private.can_see_patient(v_p.tenant_id, v_p.primary_doctor_id) then
      raise exception 'Paciente no encontrado' using errcode = 'P0002';
    end if;
  end if;
  if p_lead is not null then
    v_l := private.require_lead_worker(p_lead);
    if v_l.tenant_id <> p_tenant then
      raise exception 'Lead no encontrado' using errcode = 'P0002';
    end if;
  end if;

  v_assigned := coalesce(p_assigned_to, v_me.id);
  if not private.member_can_see_link(p_tenant, v_assigned, v_patient, p_lead, p_quote) then
    raise exception 'Esa persona no puede recibir esta tarea' using errcode = '22023';
  end if;

  insert into public.tasks (tenant_id, title, note, due_date, due_time, assigned_to, patient_id, lead_id, quote_id, created_by, seen_at)
  values (
    p_tenant, btrim(p_title), nullif(btrim(coalesce(p_note, '')), ''), p_due_date, p_due_time, v_assigned,
    v_patient, p_lead, p_quote, (select auth.uid()),
    -- La tuya no te llega como nueva a la campana.
    case when v_assigned = v_me.id then now() end
  )
  returning * into v_t;

  perform private.write_audit(v_t.tenant_id, 'task.created', 'task', v_t.id::text, jsonb_build_object(
    'link', case when p_quote is not null then 'quote' when v_patient is not null then 'patient' when p_lead is not null then 'lead' else 'none' end,
    'delegated', v_assigned <> v_me.id));
  return v_t;
end;
$$;

-- Editar (NULL = no cambiar; p_due_time '' quita la hora; p_note '' la borra).
-- Cambiar de responsable la vuelve «nueva» para quien la recibe.
create or replace function public.update_task(
  p_task uuid,
  p_title text default null,
  p_due_date date default null,
  p_due_time text default null,
  p_assigned_to uuid default null,
  p_note text default null
)
returns public.tasks
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_t public.tasks := private.require_task_writer(p_task);
  v_me public.memberships := private.my_membership(v_t.tenant_id);
  v_assigned uuid := coalesce(p_assigned_to, v_t.assigned_to);
  v_reassigned boolean := coalesce(p_assigned_to, v_t.assigned_to) <> v_t.assigned_to;
  v_time time;
begin
  if v_t.status <> 'pendiente' then
    raise exception 'Solo se edita una tarea pendiente' using errcode = '22023';
  end if;
  if p_title is not null and char_length(btrim(p_title)) not between 1 and 160 then
    raise exception 'Escribe la tarea (hasta 160 caracteres)' using errcode = '22023';
  end if;
  if char_length(coalesce(p_note, '')) > 1000 then
    raise exception 'La nota es muy larga' using errcode = '22023';
  end if;
  begin
    v_time := case when p_due_time is null then v_t.due_time else nullif(btrim(p_due_time), '')::time end;
  exception when others then
    raise exception 'La hora no es válida' using errcode = '22023';
  end;
  if v_reassigned
     and not private.member_can_see_link(v_t.tenant_id, v_assigned, v_t.patient_id, v_t.lead_id, v_t.quote_id) then
    raise exception 'Esa persona no puede recibir esta tarea' using errcode = '22023';
  end if;

  update public.tasks set
    title = coalesce(btrim(p_title), title),
    due_date = coalesce(p_due_date, due_date),
    due_time = v_time,
    note = case when p_note is null then note else nullif(btrim(p_note), '') end,
    assigned_to = v_assigned,
    seen_at = case when v_assigned = assigned_to then seen_at when v_assigned = v_me.id then now() end
  where id = p_task
  returning * into v_t;

  perform private.write_audit(v_t.tenant_id, 'task.updated', 'task', v_t.id::text,
    jsonb_build_object('reassigned', v_reassigned));
  return v_t;
end;
$$;

-- Marcar hecha, reabrir (hecha → pendiente) o anular con motivo.
create or replace function public.set_task_status(p_task uuid, p_status public.task_status, p_reason text default null)
returns public.tasks
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_t public.tasks := private.require_task_writer(p_task);
  v_from public.task_status := v_t.status;
begin
  if p_status = v_from then
    return v_t;
  end if;
  if not (
    (v_from = 'pendiente' and p_status in ('hecha', 'anulada'))
    or (v_from = 'hecha' and p_status = 'pendiente')
  ) then
    raise exception 'Ese cambio no es posible' using errcode = '22023';
  end if;
  if p_status = 'anulada' and coalesce(char_length(btrim(p_reason)), 0) = 0 then
    raise exception 'Escribe por qué la anulas' using errcode = '22023';
  end if;
  if char_length(coalesce(p_reason, '')) > 300 then
    raise exception 'El motivo es muy largo' using errcode = '22023';
  end if;

  update public.tasks set
    status = p_status,
    status_note = case when p_status = 'anulada' then btrim(p_reason) end,
    done_at = case when p_status = 'hecha' then now() end,
    done_by = case when p_status = 'hecha' then (select auth.uid()) end
  where id = p_task
  returning * into v_t;

  perform private.write_audit(v_t.tenant_id, 'task.status', 'task', v_t.id::text, jsonb_build_object('status', p_status));
  return v_t;
end;
$$;

-- Lista paginada en el servidor. p_scope: 'mine' (asignadas a mí) o 'all' (todas las
-- que puedo ver). p_until: hasta esa fecha (incluida). Devuelve { total, items }.
create or replace function public.list_tasks(
  p_tenant uuid,
  p_scope text default 'mine',
  p_status public.task_status default 'pendiente',
  p_until date default null,
  p_patient uuid default null,
  p_quote uuid default null,
  p_limit integer default 50,
  p_offset integer default 0
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me public.memberships;
  v_limit integer := least(greatest(coalesce(p_limit, 50), 1), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_out jsonb;
begin
  perform private.require_uid();
  v_me := private.my_membership(p_tenant);
  if v_me.id is null or not private.is_member(p_tenant) then
    raise exception 'Sin acceso' using errcode = '42501';
  end if;
  if p_scope not in ('mine', 'all') then
    raise exception 'Filtro no válido' using errcode = '22023';
  end if;

  with visible as (
    select t.* from public.tasks t
    where t.tenant_id = p_tenant
      and t.status = coalesce(p_status, 'pendiente')
      and (p_scope = 'all' or t.assigned_to = v_me.id)
      and (p_until is null or t.due_date <= p_until)
      and (p_patient is null or t.patient_id = p_patient)
      and (p_quote is null or t.quote_id = p_quote)
      and private.can_see_task(t.tenant_id, t.assigned_to, t.created_by, t.patient_id, t.lead_id)
  ), page as (
    select v.* from visible v
    order by
      case when coalesce(p_status, 'pendiente') = 'pendiente' then v.due_date end asc,
      case when coalesce(p_status, 'pendiente') = 'pendiente' then v.due_time end asc nulls last,
      v.updated_at desc, v.id
    limit v_limit offset v_offset
  )
  select jsonb_build_object(
    'total', (select count(*) from visible),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id, 'title', p.title, 'note', p.note, 'due_date', p.due_date, 'due_time', to_char(p.due_time, 'HH24:MI'),
        'assigned_to', p.assigned_to, 'status', p.status, 'status_note', p.status_note, 'origin', p.origin,
        'done_at', p.done_at, 'created_at', p.created_at,
        'mine', p.assigned_to = v_me.id,
        'is_new', p.assigned_to = v_me.id and p.seen_at is null,
        'created_by_me', p.created_by = (select auth.uid()),
        'patient_id', p.patient_id, 'patient_name', pa.full_name,
        'lead_id', p.lead_id, 'lead_name', l.full_name,
        'quote_id', p.quote_id, 'quote_folio', q.folio
      ) order by
        case when coalesce(p_status, 'pendiente') = 'pendiente' then p.due_date end asc,
        case when coalesce(p_status, 'pendiente') = 'pendiente' then p.due_time end asc nulls last,
        p.updated_at desc, p.id)
      from page p
      left join public.patients pa on pa.id = p.patient_id
      left join public.leads l on l.id = p.lead_id
      left join public.quotes q on q.id = p.quote_id
    ), '[]'::jsonb)
  ) into v_out;
  return v_out;
end;
$$;

-- Campana: mis tareas pendientes nuevas (me las dio otra persona y no las he visto),
-- vencidas o de hoy (fecha de la clínica). Devuelve { count, new, items } (máx. 20).
create or replace function public.task_bell(p_tenant uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me public.memberships;
  v_today date;
  v_out jsonb;
begin
  perform private.require_uid();
  v_me := private.my_membership(p_tenant);
  if v_me.id is null or not private.is_member(p_tenant) then
    raise exception 'Sin acceso' using errcode = '42501';
  end if;
  v_today := (now() at time zone private.tenant_tz(p_tenant))::date;

  with mine as (
    select t.*,
      case when t.seen_at is null then 'new' when t.due_date < v_today then 'overdue' else 'today' end as reason
    from public.tasks t
    where t.tenant_id = p_tenant and t.assigned_to = v_me.id and t.status = 'pendiente'
      and (t.seen_at is null or t.due_date <= v_today)
      and private.can_see_task(t.tenant_id, t.assigned_to, t.created_by, t.patient_id, t.lead_id)
  )
  select jsonb_build_object(
    'count', (select count(*) from mine),
    'new', (select count(*) from mine where reason = 'new'),
    'items', coalesce((
      select jsonb_agg(x.item order by x.rank, x.due_date, x.due_time nulls last)
      from (
        select m.due_date, m.due_time,
          case m.reason when 'new' then 0 when 'overdue' then 1 else 2 end as rank,
          jsonb_build_object(
            'id', m.id, 'title', m.title, 'due_date', m.due_date, 'due_time', to_char(m.due_time, 'HH24:MI'),
            'reason', m.reason, 'patient_id', m.patient_id, 'patient_name', pa.full_name,
            'lead_id', m.lead_id, 'lead_name', l.full_name, 'quote_id', m.quote_id, 'quote_folio', q.folio
          ) as item
        from mine m
        left join public.patients pa on pa.id = m.patient_id
        left join public.leads l on l.id = m.lead_id
        left join public.quotes q on q.id = m.quote_id
        order by case m.reason when 'new' then 0 when 'overdue' then 1 else 2 end, m.due_date, m.due_time nulls last
        limit 20
      ) x
    ), '[]'::jsonb)
  ) into v_out;
  return v_out;
end;
$$;

-- Abrir la campana: las tareas nuevas asignadas a mí pasan a vistas. Devuelve cuántas.
create or replace function public.mark_tasks_seen(p_tenant uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me public.memberships;
  v_n integer;
begin
  perform private.require_uid();
  v_me := private.my_membership(p_tenant);
  if v_me.id is null or not private.is_member(p_tenant) then
    raise exception 'Sin acceso' using errcode = '42501';
  end if;
  update public.tasks set seen_at = now()
  where tenant_id = p_tenant and assigned_to = v_me.id and seen_at is null;
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

revoke all on function public.create_task(uuid, text, date, time, uuid, text, uuid, uuid, uuid) from public, anon;
grant execute on function public.create_task(uuid, text, date, time, uuid, text, uuid, uuid, uuid) to authenticated;
revoke all on function public.update_task(uuid, text, date, text, uuid, text) from public, anon;
grant execute on function public.update_task(uuid, text, date, text, uuid, text) to authenticated;
revoke all on function public.set_task_status(uuid, public.task_status, text) from public, anon;
grant execute on function public.set_task_status(uuid, public.task_status, text) to authenticated;
revoke all on function public.list_tasks(uuid, text, public.task_status, date, uuid, uuid, integer, integer) from public, anon;
grant execute on function public.list_tasks(uuid, text, public.task_status, date, uuid, uuid, integer, integer) to authenticated;
revoke all on function public.task_bell(uuid) from public, anon;
grant execute on function public.task_bell(uuid) to authenticated;
revoke all on function public.mark_tasks_seen(uuid) from public, anon;
grant execute on function public.mark_tasks_seen(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- Las tareas abiertas de un presupuesto se cierran solas al aceptarlo o perderlo.
-- -----------------------------------------------------------------------------
create or replace function private.close_quote_tasks()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.status in ('borrador', 'presentado', 'en_duda')
     and new.status in ('aceptado', 'en_tratamiento', 'terminado', 'perdido') then
    update public.tasks set
      status = 'hecha',
      done_at = now(),
      done_by = (select auth.uid()),
      status_note = case when new.status = 'perdido' then 'Presupuesto perdido' else 'Presupuesto aceptado' end
    where tenant_id = new.tenant_id and quote_id = new.id and status = 'pendiente';
  end if;
  return new;
end;
$$;
revoke all on function private.close_quote_tasks() from public, anon, authenticated;

create trigger quotes_close_tasks after update of status on public.quotes
  for each row when (old.status is distinct from new.status)
  execute function private.close_quote_tasks();

-- -----------------------------------------------------------------------------
-- RLS: lectura según private.can_see_task. Escritura solo por RPC.
-- -----------------------------------------------------------------------------
alter table public.tasks enable row level security;
revoke all on public.tasks from anon, authenticated;
grant select on public.tasks to authenticated;

create policy tasks_select on public.tasks
  for select to authenticated
  using ((select private.can_see_task(tenant_id, assigned_to, created_by, patient_id, lead_id)));
