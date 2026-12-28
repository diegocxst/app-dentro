-- =============================================================================
-- 0062 · Perfil público de la clínica (E6-A · M13)
--
-- Reglas (aprobadas por Diego el 2026-12-27, ver docs/decisiones.md):
--   * dentro.mx/<slug>: el visitante deja sus datos y entra como lead con origen «Perfil
--     público». Sin reservar horario en línea.
--   * La gerencia elige qué doctores y tratamientos aparecen. Precios ocultos por omisión;
--     si los enciende, van como «desde $…».
--   * Empieza apagado; la gerencia lo publica y lo apaga cuando quiera.
-- Valores por omisión (Claude; Diego los confirma en la prueba guiada):
--   * Aviso en la campana (y en el celular) a gerencia y recepción por cada lead del perfil.
--   * Solo se ve si la clínica está activa y con su prueba vigente: en solo lectura nadie
--     podría atender el lead.
--   * La dirección se cambia solo con el perfil apagado.
--   * El visitante elige tratamiento y horario de una lista: sin texto libre, para no
--     recibir datos de salud. Acepta el aviso de privacidad y se guarda su versión.
--   * Límites: 5 envíos por conexión y clínica al día, 10 por conexión y 50 por clínica
--     (error DP001). De la conexión solo se guarda una huella, que se borra al día.
--   * El mismo contacto dos veces en un día, con el lead todavía nuevo, no lo duplica.
-- Seguridad:
--   * `anon` y `authenticated` no ejecutan las funciones del visitante: solo la Edge
--     Function `public-profile` (service_role). Un perfil apagado y uno que no existe
--     responden igual.
-- Rollback: supabase/rollback/20261227000100_public_profiles.down.sql
-- =============================================================================

-- ------------------------------------------------------ direcciones reservadas ----
-- «brand» es una carpeta real de dentro.mx. Si una clínica ya usa una de estas, se detiene.
do $$
begin
  if exists (select 1 from public.tenants where slug in ('brand', 'contacto', 'planes')) then
    raise exception 'Hay una clínica con una dirección que se va a reservar';
  end if;
end $$;
create or replace function private.is_reserved_slug(p_slug text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_slug = any (array[
    'admin', 'administrador', 'agenda', 'api', 'app', 'assets', 'auth', 'ayuda',
    'blog', 'brand', 'clinica', 'clinicas', 'configuracion', 'consultorio', 'consultorios', 'contacto',
    'cuenta', 'dashboard', 'dentistas', 'dentro', 'doctores', 'guia', 'ingresar',
    'login', 'pacientes', 'perfil', 'planes', 'precios', 'privacidad', 'registro', 'soporte',
    'static', 'superadmin', 'terminos', 'www'
  ]);
$$;

-- ------------------------------------------------------------------ tablas ----
create table public.public_profiles (
  tenant_id uuid primary key references public.tenants (id) on delete cascade,
  is_published boolean not null default false,
  about text not null default '' check (char_length(about) <= 600),
  show_prices boolean not null default false,
  show_whatsapp boolean not null default true,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (not is_published or published_at is not null)
);
create trigger public_profiles_set_updated_at before update on public.public_profiles
  for each row execute function private.set_updated_at();

create table public.public_profile_doctors (
  tenant_id uuid not null references public.public_profiles (tenant_id) on delete cascade,
  membership_id uuid not null,
  primary key (tenant_id, membership_id),
  foreign key (tenant_id, membership_id) references public.memberships (tenant_id, id) on delete cascade
);
create table public.public_profile_treatments (
  tenant_id uuid not null references public.public_profiles (tenant_id) on delete cascade,
  treatment_id uuid not null,
  primary key (tenant_id, treatment_id),
  foreign key (tenant_id, treatment_id) references public.treatments (tenant_id, id) on delete cascade
);

-- Envíos del último día, solo para los límites.
create table private.public_lead_hits (
  id bigint generated always as identity primary key,
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  ip_hash text check (ip_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now()
);
create index public_lead_hits_tenant_idx on private.public_lead_hits (tenant_id, created_at);
create index public_lead_hits_ip_idx on private.public_lead_hits (ip_hash) where ip_hash is not null;

alter table public.public_profiles enable row level security;
alter table public.public_profile_doctors enable row level security;
alter table public.public_profile_treatments enable row level security;
alter table private.public_lead_hits enable row level security;
revoke all on public.public_profiles, public.public_profile_doctors, public.public_profile_treatments from public, anon, authenticated;
revoke all on private.public_lead_hits from public, anon, authenticated;
grant select on public.public_profiles, public.public_profile_doctors, public.public_profile_treatments to authenticated;
create policy public_profiles_select on public.public_profiles for select to authenticated
  using ((select private.has_role(tenant_id, array['owner', 'admin']::public.tenant_role[])));
create policy public_profile_doctors_select on public.public_profile_doctors for select to authenticated
  using ((select private.has_role(tenant_id, array['owner', 'admin']::public.tenant_role[])));
create policy public_profile_treatments_select on public.public_profile_treatments for select to authenticated
  using ((select private.has_role(tenant_id, array['owner', 'admin']::public.tenant_role[])));

-- ----------------------------------------------------------------- helpers ----
-- Quién puede aparecer: personas activas que atienden pacientes (sin pasantes).
create or replace function private.is_profile_doctor(p_m public.memberships)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_m.status = 'active' and (p_m.role in ('doctor', 'doctor_collab') or (p_m.role in ('owner', 'admin') and p_m.attends));
$$;

-- Lo que ve el visitante. Solo datos que la gerencia decidió mostrar.
create or replace function private.public_profile_view(p_tenant uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'slug', t.slug, 'name', t.display_name, 'kind', t.kind, 'city', t.city, 'brand_color', t.brand_color,
    'has_logo', t.logo_path is not null,
    'about', coalesce(p.about, ''),
    'whatsapp', case when coalesce(p.show_whatsapp, true) then t.whatsapp_e164 end,
    'doctors', coalesce((
      select jsonb_agg(jsonb_build_object(
        'name', btrim(coalesce(pr.title, '') || ' ' || coalesce(nullif(btrim(m.display_name), ''), pr.full_name, '')),
        'specialty', coalesce(ds.specialty, ''), 'license', pr.professional_license) order by m.created_at, m.id)
      from public.public_profile_doctors d
      join public.memberships m on m.id = d.membership_id and m.tenant_id = d.tenant_id
      left join public.profiles pr on pr.id = m.user_id
      left join public.doctor_settings ds on ds.membership_id = m.id
      where d.tenant_id = t.id and private.is_profile_doctor(m)
        and coalesce(nullif(btrim(m.display_name), ''), nullif(btrim(pr.full_name), '')) is not null
    ), '[]'::jsonb),
    'treatments', coalesce((
      select jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'category', x.category,
        'price', case when p.show_prices and x.price_mxn > 0 then x.price_mxn end) order by x.category, lower(x.name))
      from public.public_profile_treatments pt
      join public.treatments x on x.id = pt.treatment_id and x.tenant_id = pt.tenant_id
      where pt.tenant_id = t.id and x.is_active
    ), '[]'::jsonb),
    'branches', coalesce((
      select jsonb_agg(jsonb_build_object('name', b.name, 'address', b.address, 'hours', b.opening_hours) order by lower(b.name))
      from public.branches b where b.tenant_id = t.id and b.is_active
    ), '[]'::jsonb)
  )
  from public.tenants t
  left join public.public_profiles p on p.tenant_id = t.id
  where t.id = p_tenant;
$$;

-- La clínica de un perfil a la vista, o NULL (apagado, en solo lectura o inexistente).
create or replace function private.live_profile_tenant(p_slug text)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select t.id
  from public.tenants t
  join public.public_profiles p on p.tenant_id = t.id
  where t.slug = lower(btrim(p_slug)) and p.is_published
    and t.status = 'active' and (t.trial_ends_at is null or t.trial_ends_at > now());
$$;

revoke all on function private.is_profile_doctor(public.memberships) from public, anon, authenticated;
revoke all on function private.public_profile_view(uuid) from public, anon, authenticated;
revoke all on function private.live_profile_tenant(text) from public, anon, authenticated;

-- ---------------------------------------------------------------- gerencia ----
-- Todo lo que necesita la pantalla: ajustes, a quién y qué se puede mostrar, y la vista previa.
create or replace function public.get_public_profile(p_tenant uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_out jsonb;
begin
  perform private.require_uid();
  if not private.has_role(p_tenant, array['owner', 'admin']::public.tenant_role[]) then
    raise exception 'Sin acceso' using errcode = '42501';
  end if;
  select jsonb_build_object(
    'slug', t.slug,
    'is_published', coalesce(p.is_published, false),
    'about', coalesce(p.about, ''),
    'show_prices', coalesce(p.show_prices, false),
    'show_whatsapp', coalesce(p.show_whatsapp, true),
    'doctors', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', m.id, 'name', btrim(coalesce(pr.title, '') || ' ' || coalesce(nullif(btrim(m.display_name), ''), pr.full_name)),
        'specialty', coalesce(ds.specialty, ''), 'license', pr.professional_license,
        'selected', exists (select 1 from public.public_profile_doctors d where d.tenant_id = t.id and d.membership_id = m.id)
      ) order by m.created_at, m.id)
      from public.memberships m
      left join public.profiles pr on pr.id = m.user_id
      left join public.doctor_settings ds on ds.membership_id = m.id
      where m.tenant_id = t.id and private.is_profile_doctor(m)
        and coalesce(nullif(btrim(m.display_name), ''), nullif(btrim(pr.full_name), '')) is not null
    ), '[]'::jsonb),
    'treatments', coalesce((
      select jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'category', x.category, 'price', x.price_mxn,
        'selected', exists (select 1 from public.public_profile_treatments pt where pt.tenant_id = t.id and pt.treatment_id = x.id)
      ) order by x.category, lower(x.name))
      from public.treatments x where x.tenant_id = t.id and x.is_active
    ), '[]'::jsonb),
    'view', private.public_profile_view(t.id)
  ) into v_out
  from public.tenants t
  left join public.public_profiles p on p.tenant_id = t.id
  where t.id = p_tenant;
  return v_out;
end;
$$;

create or replace function public.save_public_profile(
  p_tenant uuid, p_about text, p_show_prices boolean, p_show_whatsapp boolean, p_doctors uuid[], p_treatments uuid[]
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_doctors uuid[] := array(select distinct unnest(coalesce(p_doctors, '{}')));
  v_treatments uuid[] := array(select distinct unnest(coalesce(p_treatments, '{}')));
begin
  perform private.require_manager(p_tenant);
  if p_show_prices is null or p_show_whatsapp is null then
    raise exception 'Solicitud no válida' using errcode = '22023';
  end if;
  if char_length(btrim(coalesce(p_about, ''))) > 600 then
    raise exception 'La presentación admite hasta 600 letras' using errcode = '22023';
  end if;
  if (select count(*) from public.memberships m where m.tenant_id = p_tenant and m.id = any (v_doctors) and private.is_profile_doctor(m)) <> cardinality(v_doctors) then
    raise exception 'Hay un doctor que no se puede mostrar' using errcode = '22023';
  end if;
  if (select count(*) from public.treatments x where x.tenant_id = p_tenant and x.id = any (v_treatments) and x.is_active) <> cardinality(v_treatments) then
    raise exception 'Hay un tratamiento que no se puede mostrar' using errcode = '22023';
  end if;

  insert into public.public_profiles (tenant_id, about, show_prices, show_whatsapp)
  values (p_tenant, btrim(coalesce(p_about, '')), p_show_prices, p_show_whatsapp)
  on conflict (tenant_id) do update
    set about = excluded.about, show_prices = excluded.show_prices, show_whatsapp = excluded.show_whatsapp;
  delete from public.public_profile_doctors where tenant_id = p_tenant;
  insert into public.public_profile_doctors (tenant_id, membership_id) select p_tenant, unnest(v_doctors);
  delete from public.public_profile_treatments where tenant_id = p_tenant;
  insert into public.public_profile_treatments (tenant_id, treatment_id) select p_tenant, unnest(v_treatments);

  perform private.write_audit(p_tenant, 'public_profile.updated', 'public_profile', p_tenant::text,
    jsonb_build_object('doctors', cardinality(v_doctors), 'treatments', cardinality(v_treatments), 'show_prices', p_show_prices));
  return public.get_public_profile(p_tenant);
end;
$$;

create or replace function public.set_public_profile_published(p_tenant uuid, p_published boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_manager(p_tenant);
  if p_published is null then
    raise exception 'Solicitud no válida' using errcode = '22023';
  end if;
  insert into public.public_profiles (tenant_id, is_published, published_at)
  values (p_tenant, p_published, case when p_published then now() end)
  on conflict (tenant_id) do update
    set is_published = excluded.is_published, published_at = coalesce(excluded.published_at, public.public_profiles.published_at);
  perform private.write_audit(p_tenant, case when p_published then 'public_profile.published' else 'public_profile.unpublished' end,
    'public_profile', p_tenant::text);
  return public.get_public_profile(p_tenant);
end;
$$;

-- Cambiar la dirección. 23505 = ya está en uso; 23514 = formato o reservada.
create or replace function public.set_tenant_slug(p_tenant uuid, p_slug text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_slug text := lower(btrim(coalesce(p_slug, '')));
begin
  perform private.require_manager(p_tenant);
  if exists (select 1 from public.public_profiles where tenant_id = p_tenant and is_published) then
    raise exception 'Apaga tu perfil para cambiar la dirección' using errcode = '22023';
  end if;
  update public.tenants set slug = v_slug where id = p_tenant and slug <> v_slug;
  if found then
    perform private.write_audit(p_tenant, 'tenant.slug_changed', 'tenant', p_tenant::text);
  end if;
  return v_slug;
end;
$$;

revoke all on function public.get_public_profile(uuid) from public, anon;
revoke all on function public.save_public_profile(uuid, text, boolean, boolean, uuid[], uuid[]) from public, anon;
revoke all on function public.set_public_profile_published(uuid, boolean) from public, anon;
revoke all on function public.set_tenant_slug(uuid, text) from public, anon;
grant execute on function public.get_public_profile(uuid) to authenticated;
grant execute on function public.save_public_profile(uuid, text, boolean, boolean, uuid[], uuid[]) to authenticated;
grant execute on function public.set_public_profile_published(uuid, boolean) to authenticated;
grant execute on function public.set_tenant_slug(uuid, text) to authenticated;

-- ------------------------------------------------------------------ avisos ----
alter table public.notifications add column lead_id uuid;
alter table public.notifications add constraint notifications_lead_fk
  foreign key (tenant_id, lead_id) references public.leads (tenant_id, id) on delete cascade;
create index notifications_lead_idx on public.notifications (lead_id) where lead_id is not null;
alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check
  check (kind in ('task_assigned', 'task_due', 'task_overdue', 'task_closed', 'task_reminder', 'quote_no_reply', 'event',
                  'trial_ending', 'trial_expired', 'plan_changed', 'account_active', 'ticket_reply', 'ticket_status',
                  'announcement', 'appointment_reminder', 'event_reminder', 'appointment_new', 'lead_new'));

alter table public.notifications add constraint notifications_lead_check check ((kind = 'lead_new') = (lead_id is not null));

-- Iguales a 0059, más el lead del aviso.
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
    and (p_n.lead_id is null or private.has_role(p_n.tenant_id, array['owner', 'admin', 'reception']::public.tenant_role[]))
    and (p_n.ticket_id is null or exists (
      select 1 from public.support_tickets st where st.id = p_n.ticket_id and private.can_see_ticket(st.tenant_id, st.created_by)))
    and (p_n.announcement_id is null or exists (
      select 1 from public.announcements a where a.id = p_n.announcement_id and private.can_see_announcement(a, p_n.tenant_id)));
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
        'patient_id', coalesce(t.patient_id, q.patient_id, c.patient_id), 'patient_name', pa.full_name,
        'lead_id', coalesce(p.lead_id, t.lead_id, c.lead_id), 'lead_name', l.full_name,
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
      left join public.leads l on l.id = coalesce(p.lead_id, t.lead_id, c.lead_id)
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
      'patient_name', pa.full_name, 'lead_id', n.lead_id, 'lead_name', l.full_name,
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
    left join public.leads l on l.id = coalesce(n.lead_id, t.lead_id, c.lead_id)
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

-- ------------------------------------------- visitante (solo service_role) ----
-- El perfil a la vista (con la ruta del logo, que la Edge Function no publica), o P0002.
create or replace function public.public_profile_read(p_slug text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_tenant uuid := private.live_profile_tenant(p_slug);
begin
  if v_tenant is null then
    raise exception 'Perfil no encontrado' using errcode = 'P0002';
  end if;
  return jsonb_build_object('profile', private.public_profile_view(v_tenant),
    'logo_path', (select logo_path from public.tenants where id = v_tenant));
end;
$$;

create or replace function public.public_profile_submit(
  p_slug text, p_name text, p_phone text, p_email text, p_treatment uuid, p_when text, p_notice_version text, p_ip_hash text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tenant uuid := private.live_profile_tenant(p_slug);
  v_phone text := nullif(btrim(coalesce(p_phone, '')), '');
  v_email text := nullif(lower(btrim(coalesce(p_email, ''))), '');
  v_when text;
  v_interest text := '';
  v_lead public.leads;
begin
  if v_tenant is null then
    raise exception 'Perfil no encontrado' using errcode = 'P0002';
  end if;
  if coalesce(char_length(p_notice_version), 0) not between 1 and 60 or (p_ip_hash is not null and p_ip_hash !~ '^[0-9a-f]{64}$') then
    raise exception 'Solicitud no válida' using errcode = '22023';
  end if;
  if coalesce(char_length(btrim(p_name)), 0) not between 2 and 120 then
    raise exception 'Escribe tu nombre' using errcode = '22023';
  end if;
  if num_nonnulls(v_phone, v_email) <> 1 then
    raise exception 'Deja tu WhatsApp o tu correo' using errcode = '22023';
  end if;
  if v_phone !~ '^\+[1-9][0-9]{7,14}$' then
    raise exception 'Revisa tu WhatsApp' using errcode = '22023';
  end if;
  if char_length(v_email) > 254 or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    raise exception 'Revisa tu correo' using errcode = '22023';
  end if;
  v_when := case p_when when 'manana' then 'por la mañana' when 'tarde' then 'por la tarde' when 'sabado' then 'en sábado' when 'cualquiera' then 'a cualquier hora' end;
  if v_when is null then
    raise exception 'Elige cuándo te acomoda' using errcode = '22023';
  end if;
  if p_treatment is not null then
    select x.name into v_interest
    from public.public_profile_treatments pt
    join public.treatments x on x.id = pt.treatment_id and x.tenant_id = pt.tenant_id
    where pt.tenant_id = v_tenant and pt.treatment_id = p_treatment and x.is_active;
    if v_interest is null then
      raise exception 'Elige un tratamiento de la lista' using errcode = '22023';
    end if;
  end if;

  -- Los conteos van de uno en uno: dos envíos a la vez no se saltan el límite.
  perform pg_advisory_xact_lock(hashtextextended('public_profile_submit', 0));
  delete from private.public_lead_hits where created_at <= now() - interval '1 day';
  if (select count(*) from private.public_lead_hits where tenant_id = v_tenant) >= 50
     or (p_ip_hash is not null and (
       (select count(*) from private.public_lead_hits where ip_hash = p_ip_hash and tenant_id = v_tenant) >= 5
       or (select count(*) from private.public_lead_hits where ip_hash = p_ip_hash) >= 10)) then
    raise exception 'Demasiados envíos' using errcode = 'DP001';
  end if;
  insert into private.public_lead_hits (tenant_id, ip_hash) values (v_tenant, p_ip_hash);

  -- El mismo contacto otra vez: la clínica ya lo tiene pendiente. Responde igual.
  if exists (select 1 from public.leads l where l.tenant_id = v_tenant and l.source = 'perfil' and l.status = 'nuevo'
             and l.created_at > now() - interval '1 day' and (l.phone_e164 = v_phone or l.email = v_email)) then
    return jsonb_build_object('ok', true);
  end if;

  insert into public.leads (tenant_id, full_name, phone_e164, email, interest, source, notice_version)
  values (v_tenant, btrim(p_name), v_phone, v_email,
          case when v_interest = '' then 'Le acomoda ' || v_when else v_interest || ' · Le acomoda ' || v_when end, 'perfil', p_notice_version)
  returning * into v_lead;
  perform private.log_lead(v_tenant, v_lead.id, 'created', null, 'nuevo');
  perform private.write_audit(v_tenant, 'lead.created', 'lead', v_lead.id::text, jsonb_build_object('source', 'perfil'));
  insert into public.notifications (tenant_id, recipient, kind, lead_id)
  select v_tenant, m.id, 'lead_new', v_lead.id
  from public.memberships m
  where m.tenant_id = v_tenant and m.status = 'active' and m.user_id is not null and m.role in ('owner', 'admin', 'reception');
  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.public_profile_read(text) from public, anon, authenticated;
revoke all on function public.public_profile_submit(text, text, text, text, uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.public_profile_read(text) to service_role;
grant execute on function public.public_profile_submit(text, text, text, text, uuid, text, text, text) to service_role;
