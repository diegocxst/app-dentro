-- =============================================================================
-- PRUEBAS · 20261230000200_delete_lead
-- Local: `npm run test:db`. Dev: se corre con `db query --remote`. Termina en ROLLBACK.
-- =============================================================================
begin;

create function pg_temp.assert_true(p_ok boolean, p_msg text) returns void language plpgsql as $$
begin
  if p_ok is not true then raise exception 'FALLO: %', p_msg; end if;
end $$;

create function pg_temp.expect_error(p_sql text, p_state text, p_msg text) returns void language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if sqlstate = p_state then return; end if;
    raise exception 'FALLO: % (sqlstate % en vez de %: %)', p_msg, sqlstate, p_state, sqlerrm;
  end;
  raise exception 'FALLO: % (se esperaba error %)', p_msg, p_state;
end $$;

create function pg_temp.rows(p_sql text) returns int language plpgsql as $$
declare n int;
begin
  execute p_sql;
  get diagnostics n = row_count;
  return n;
end $$;

create function pg_temp.uid(k text) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-0000000000' || case k
    when 'owner_a' then 'a1' when 'reception_a' then 'a2' when 'doctor_a' then 'a3' when 'doctor2_a' then 'a4'
    when 'owner_b' then 'a5' when 'super' then 'a6' end)::uuid;
$$;

create function pg_temp.login_as(k text) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid(k), 'role', 'authenticated')::text, true);
end $$;

create function pg_temp.logout() returns void language plpgsql as $$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
end $$;

create function pg_temp.v(k text) returns uuid language sql stable as $$ select current_setting('lc.' || k)::uuid $$;
-- Lunes de la semana próxima (siempre en el futuro) + días, a la hora local de la zona.
create function pg_temp.at(p_day int, p_hhmm text, p_tz text default 'America/Mexico_City') returns timestamptz language sql stable as $$
  select ((current_date + (8 - extract(isodow from current_date)::int) + p_day)::timestamp + p_hhmm::time) at time zone p_tz
$$;
create function pg_temp.val(p_lead text, p_doctor text, p_chair text, p_day int, p_from text, p_to text) returns uuid language sql as $$
  select (public.create_lead_appointment(pg_temp.v(p_lead), pg_temp.v(p_doctor), pg_temp.v('branch'), pg_temp.v(p_chair),
    pg_temp.at(p_day, p_from), pg_temp.at(p_day, p_to))).id
$$;

-- ---------------------------------------------------------------- entorno ----
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
select '00000000-0000-0000-0000-000000000000', pg_temp.uid(k), 'authenticated', 'authenticated', k || '.ld@example.test', '', now(),
  '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''
from unnest(array['owner_a', 'reception_a', 'doctor_a', 'doctor2_a', 'owner_b', 'super']) as k;
insert into private.platform_admins (user_id, note) values (pg_temp.uid('super'), 'prueba eliminar lead');

select pg_temp.login_as('owner_a');
select set_config('lc.a', (public.create_tenant('Clínica Eliminar A', 'clinic', 'ld-test-a')).id::text, true);
select set_config('lc.branch', (select id::text from public.branches where tenant_id = pg_temp.v('a')), true);
select public.set_branch_hours(pg_temp.v('branch'),
  '{"mon":[["09:00","14:00"]],"tue":[["09:00","14:00"]],"wed":[["09:00","14:00"]],"thu":[["09:00","14:00"]],"fri":[["09:00","14:00"]],"sat":[["09:00","14:00"]]}');
select set_config('lc.c1', (public.create_chair(pg_temp.v('branch'), 'Sillón 1')).id::text, true);
select set_config('lc.c2', (public.create_chair(pg_temp.v('branch'), 'Sillón 2')).id::text, true);
select pg_temp.login_as('owner_b');
select set_config('lc.b', (public.create_tenant('Clínica Eliminar B', 'clinic', 'ld-test-b')).id::text, true);
select pg_temp.logout();
insert into public.memberships (tenant_id, user_id, role) values
  (pg_temp.v('a'), pg_temp.uid('reception_a'), 'reception'),
  (pg_temp.v('a'), pg_temp.uid('doctor_a'), 'doctor'),
  (pg_temp.v('a'), pg_temp.uid('doctor2_a'), 'doctor');
select set_config('lc.d1', (select id::text from public.memberships where user_id = pg_temp.uid('doctor_a')), true);

select pg_temp.login_as('reception_a');
select set_config('lc.l1', (public.create_lead(pg_temp.v('a'), 'Lead Conversión Uno', true, '+525512340001', p_source => 'meta')).id::text, true);
select set_config('lc.l2', (public.create_lead(pg_temp.v('a'), 'Lead Duplicado', true, '+525512340002')).id::text, true);
select set_config('lc.l3', (public.create_lead(pg_temp.v('a'), 'Lead Perdido', true, '+525512340003')).id::text, true);
select public.set_lead_status(pg_temp.v('l3'), 'perdido', 'No contestó');
select set_config('lc.p0', (public.create_patient(pg_temp.v('a'), 'Paciente Existente', 'papel', p_phone_e164 => '+525512340002')).id::text, true);
select set_config('lc.x1', pg_temp.val('l1', 'd1', 'c1', 0, '10:00', '11:00')::text, true);
select set_config('lc.t2', (public.create_task(pg_temp.v('a'), 'Llamar al lead', current_date + 1, p_lead => pg_temp.v('l2'))).id::text, true);
select public.add_lead_note(pg_temp.v('l2'), 'Nota del lead');

-- ----------------------------------------------------------- quién puede ----
create function pg_temp.del(k text, r text default 'solicitud') returns text language sql as $$
  select format('select public.delete_lead(%L, %L)', pg_temp.v(k), r)
$$;
select pg_temp.expect_error(pg_temp.del('l2'), '42501', 'recepción no elimina');
select pg_temp.login_as('doctor_a');
select pg_temp.expect_error(pg_temp.del('l2'), 'P0002', 'un doctor no elimina ni sabe si existe');
select pg_temp.login_as('doctor2_a');
select pg_temp.expect_error(pg_temp.del('l2'), 'P0002', 'otro doctor tampoco');
select pg_temp.login_as('owner_b');
select pg_temp.expect_error(pg_temp.del('l2'), 'P0002', 'otra clínica no elimina ni sabe si existe');
select pg_temp.login_as('super');
select pg_temp.expect_error(pg_temp.del('l2'), 'P0002', 'el superadmin no elimina');
select pg_temp.logout();
select pg_temp.assert_true(not has_function_privilege('anon', 'public.delete_lead(uuid, text)', 'execute'), 'anon no la ejecuta');

-- --------------------------------------------------------------- límites ----
select pg_temp.login_as('owner_a');
select pg_temp.expect_error(pg_temp.del('l2', 'Porque Juan lo pidió'), '22023', 'el motivo sale de la lista');
select pg_temp.expect_error(format('select public.delete_lead(%L, null)', pg_temp.v('l2')), '22023', 'sin motivo no se elimina');
select pg_temp.expect_error(pg_temp.del('l1'), '22023', 'con una valoración pendiente no se elimina');
select pg_temp.logout();
update public.appointments set status = 'llego' where id = pg_temp.v('x1');
select pg_temp.login_as('owner_a');
select pg_temp.expect_error(pg_temp.del('l1'), '22023', 'si llegó a su valoración no se elimina');
select public.convert_lead(pg_temp.v('l3'), p_patient => pg_temp.v('p0')) from public.set_lead_status(pg_temp.v('l3'), 'contactado');
select pg_temp.expect_error(pg_temp.del('l3'), '22023', 'un lead que ya es paciente no se elimina');

-- -------------------------------------------------------------- eliminar ----
select public.delete_lead(pg_temp.v('l2'), 'solicitud');
select pg_temp.logout();
select pg_temp.assert_true(
  not exists (select 1 from public.leads where id = pg_temp.v('l2'))
  and not exists (select 1 from public.lead_activity where lead_id = pg_temp.v('l2'))
  and not exists (select 1 from public.tasks where id = pg_temp.v('t2')),
  'se van el lead, su historial y sus tareas');
update public.appointments set status = 'cancelada', cancel_reason = 'Ya no quiso' where id = pg_temp.v('x1');
select pg_temp.login_as('owner_a');
select public.delete_lead(pg_temp.v('l1'), 'otro');
select pg_temp.logout();
select pg_temp.assert_true(
  not exists (select 1 from public.leads where id = pg_temp.v('l1')) and not exists (select 1 from public.appointments where id = pg_temp.v('x1')),
  'con la valoración cancelada se van los dos');
select pg_temp.assert_true(
  (select count(*) = 1 from public.leads where tenant_id = pg_temp.v('a')) and exists (select 1 from public.patients where id = pg_temp.v('p0')),
  'los demás leads y el paciente siguen');
select pg_temp.assert_true(
  (select count(*) = 2 and bool_and(details - 'reason' = '{}'::jsonb and details ->> 'reason' in ('solicitud', 'otro'))
   from public.audit_logs where tenant_id = pg_temp.v('a') and action = 'lead.deleted'),
  'queda en la auditoría, sin datos de la persona');

-- Clínica suspendida: solo lectura.
select pg_temp.login_as('owner_a');
select set_config('lc.l4', (public.create_lead(pg_temp.v('a'), 'Lead Cuatro', true, '+525512340004')).id::text, true);
select pg_temp.logout();
update public.tenants set status = 'suspended' where id = pg_temp.v('a');
select pg_temp.login_as('owner_a');
select pg_temp.expect_error(pg_temp.del('l4'), '42501', 'suspendida: no se elimina');

select pg_temp.logout();
select 'eliminar lead: todas las pruebas pasaron' as resultado;

rollback;
