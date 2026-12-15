-- =============================================================================
-- PRUEBAS · 20261214000400_confirm_task_memory («Confirmar cita» que no regresa, E4-B1)
-- Local: `npm run test:db`. Dev: `npx supabase db query --remote --yes -f <este archivo>`.
-- Actores: owner_a, reception_a, doctor_a, doctor2_a, owner_b y super. Termina en ROLLBACK.
-- Todo conteo se acota a las clínicas de prueba (en remoto corren con datos reales).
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

create function pg_temp.uid(k text) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-0000000000' || case k
    when 'owner_a' then 'd1' when 'reception_a' then 'd2' when 'doctor_a' then 'd3' when 'doctor2_a' then 'd4'
    when 'owner_b' then 'd5' when 'super' then 'd6' end)::uuid;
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

create function pg_temp.v(k text) returns uuid language sql stable as $$ select current_setting('cm.' || k)::uuid $$;
-- Lunes de la semana próxima + días (siempre 2 días o más en el futuro desde el miércoles).
create function pg_temp.day(p_day int) returns date language sql stable as $$
  select current_date + (8 - extract(isodow from current_date)::int) + p_day
$$;
create function pg_temp.at(p_day int, p_hhmm text) returns timestamptz language sql stable as $$
  select (pg_temp.day(p_day)::timestamp + p_hhmm::time) at time zone 'America/Mexico_City'
$$;
-- La víspera de ese día, a esa hora local (el «ahora» del proceso diario).
create function pg_temp.eve(p_day int, p_hhmm text) returns timestamptz language sql stable as $$
  select ((pg_temp.day(p_day) - 1)::timestamp + p_hhmm::time) at time zone 'America/Mexico_City'
$$;
create function pg_temp.seen(k text, p_sql text) returns int language plpgsql as $$
declare n int;
begin
  perform pg_temp.login_as(k);
  execute p_sql into n;
  perform pg_temp.logout();
  return n;
end $$;
create function pg_temp.as_json(k text, p_sql text) returns jsonb language plpgsql as $$
declare j jsonb;
begin
  perform pg_temp.login_as(k);
  execute p_sql into j;
  perform pg_temp.logout();
  return j;
end $$;
-- Tareas «Confirmar cita» de una cita (todas, sin RLS).
create function pg_temp.ct(p_appt uuid) returns setof public.tasks language sql stable as $$
  select * from public.tasks where appointment_id = p_appt order by appointment_day, created_at
$$;
create function pg_temp.n_ct(p_appt uuid) returns int language sql stable as $$
  select count(*)::int from public.tasks where appointment_id = p_appt
$$;

create function pg_temp.mem(p_appt uuid) returns int language sql stable as $$
  select count(*)::int from private.confirm_task_days where appointment_id = p_appt
$$;

-- ---------------------------------------------------------------- entorno ----
select pg_temp.assert_true(
  not has_table_privilege('authenticated', 'private.confirm_task_days', 'SELECT')
  and not has_table_privilege('authenticated', 'private.confirm_task_days', 'INSERT')
  and not has_table_privilege('authenticated', 'private.confirm_task_days', 'DELETE')
  and not has_table_privilege('anon', 'private.confirm_task_days', 'SELECT')
  and not has_function_privilege('authenticated', 'private.create_confirm_task(public.appointments,text)', 'EXECUTE')
  and (select relrowsecurity from pg_class where oid = 'private.confirm_task_days'::regclass),
  'la memoria de días no se lee ni se escribe desde la app');

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
select '00000000-0000-0000-0000-000000000000', pg_temp.uid(k), 'authenticated', 'authenticated', k || '.cm@example.test', '', now(),
  '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''
from unnest(array['owner_a', 'reception_a', 'doctor_a', 'doctor2_a', 'owner_b', 'super']) as k;
insert into private.platform_admins (user_id, note) values (pg_temp.uid('super'), 'prueba confirmar cita');

select pg_temp.login_as('owner_a');
select set_config('cm.a', (public.create_tenant('Clínica Confirmar A', 'clinic', 'cm-test-a')).id::text, true);
select set_config('cm.branch', (select id::text from public.branches where tenant_id = pg_temp.v('a')), true);
select public.set_branch_hours(pg_temp.v('branch'),
  '{"mon":[["07:00","22:00"]],"tue":[["07:00","22:00"]],"wed":[["07:00","22:00"]],"thu":[["07:00","22:00"]],"fri":[["07:00","22:00"]],"sat":[["07:00","22:00"]],"sun":[["07:00","22:00"]]}');
select set_config('cm.c1', (public.create_chair(pg_temp.v('branch'), 'Sillón 1')).id::text, true);
select pg_temp.login_as('owner_b');
select set_config('cm.b', (public.create_tenant('Clínica Confirmar B', 'clinic', 'cm-test-b')).id::text, true);
select pg_temp.logout();

insert into public.memberships (tenant_id, user_id, role) values
  (pg_temp.v('a'), pg_temp.uid('reception_a'), 'reception'),
  (pg_temp.v('a'), pg_temp.uid('doctor_a'), 'doctor'),
  (pg_temp.v('a'), pg_temp.uid('doctor2_a'), 'doctor_collab');
select set_config('cm.d1', (select id::text from public.memberships where user_id = pg_temp.uid('doctor_a')), true);

select pg_temp.login_as('reception_a');
select set_config('cm.p1', (public.create_patient(pg_temp.v('a'), 'Paciente Confirmar Uno', 'papel', p_primary_doctor => pg_temp.v('d1'))).id::text, true);
select set_config('cm.x1', (public.create_appointment(pg_temp.v('p1'), pg_temp.v('d1'), pg_temp.v('branch'), pg_temp.v('c1'),
  pg_temp.at(2, '10:00'), pg_temp.at(2, '11:00'), 'tratamiento')).id::text, true);
select set_config('cm.x2', (public.create_appointment(pg_temp.v('p1'), pg_temp.v('d1'), pg_temp.v('branch'), pg_temp.v('c1'),
  pg_temp.at(2, '12:00'), pg_temp.at(2, '13:00'), 'tratamiento')).id::text, true);
select pg_temp.logout();

-- ------------------------------------------------------------- se anota ----
select private.run_confirm_tasks(pg_temp.eve(2, '08:00'));
select pg_temp.assert_true(pg_temp.n_ct(pg_temp.v('x1')) = 1 and pg_temp.mem(pg_temp.v('x1')) = 1
  and (select appointment_day = pg_temp.day(2) from private.confirm_task_days where appointment_id = pg_temp.v('x1')),
  'al crear «Confirmar cita» la cita recuerda el día');

-- Nadie de la clínica ni de fuera lee la memoria.
select pg_temp.login_as('owner_a');
select pg_temp.expect_error('select count(*) from private.confirm_task_days', '42501', 'la dueña no lee la memoria');
select pg_temp.login_as('reception_a');
select pg_temp.expect_error('select count(*) from private.confirm_task_days', '42501', 'recepción no lee la memoria');
select pg_temp.login_as('doctor_a');
select pg_temp.expect_error('select count(*) from private.confirm_task_days', '42501', 'el doctor no lee la memoria');
select pg_temp.login_as('doctor2_a');
select pg_temp.expect_error('select count(*) from private.confirm_task_days', '42501', 'el colaborador no lee la memoria');
select pg_temp.login_as('owner_b');
select pg_temp.expect_error('select count(*) from private.confirm_task_days', '42501', 'otra clínica no lee la memoria');
select pg_temp.login_as('super');
select pg_temp.expect_error('select count(*) from private.confirm_task_days', '42501', 'el superadmin no lee la memoria');
select pg_temp.logout();

-- ------------------------------------------- anulada y eliminada: no regresa ----
select pg_temp.login_as('reception_a');
select public.set_task_status((select id from pg_temp.ct(pg_temp.v('x1'))), 'anulada', 'Ya hablé con el paciente');
select public.delete_task((select id from pg_temp.ct(pg_temp.v('x1'))));
select pg_temp.logout();
select pg_temp.assert_true(pg_temp.n_ct(pg_temp.v('x1')) = 0 and pg_temp.mem(pg_temp.v('x1')) = 1,
  'eliminar la tarea no borra la memoria');
select private.run_confirm_tasks(pg_temp.eve(2, '08:15'));
select private.run_confirm_tasks(pg_temp.eve(2, '12:00'));
select pg_temp.assert_true(pg_temp.n_ct(pg_temp.v('x1')) = 0,
  'una «Confirmar cita» anulada y eliminada no se vuelve a crear para el mismo día');

-- Moverla de hora el mismo día (dispara el trigger) tampoco la recrea.
select pg_temp.login_as('reception_a');
select public.update_appointment(pg_temp.v('x1'), pg_temp.v('d1'), pg_temp.v('branch'), pg_temp.v('c1'),
  pg_temp.at(2, '16:00'), pg_temp.at(2, '17:00'), 'tratamiento');
select pg_temp.logout();
select private.run_confirm_tasks(pg_temp.eve(2, '16:30'));
select pg_temp.assert_true(pg_temp.n_ct(pg_temp.v('x1')) = 0, 'otra hora del mismo día no la recrea');

-- ------------------------------------------------- cambia de día: sí crea ----
select pg_temp.login_as('reception_a');
select public.update_appointment(pg_temp.v('x1'), pg_temp.v('d1'), pg_temp.v('branch'), pg_temp.v('c1'),
  pg_temp.at(3, '10:00'), pg_temp.at(3, '11:00'), 'tratamiento');
select pg_temp.logout();
select private.run_confirm_tasks(pg_temp.eve(3, '08:00'));
select pg_temp.assert_true(pg_temp.n_ct(pg_temp.v('x1')) = 1 and pg_temp.mem(pg_temp.v('x1')) = 2
  and (select status = 'pendiente' and appointment_day = pg_temp.day(3) from pg_temp.ct(pg_temp.v('x1'))),
  'si la cita cambia de día, la víspera del nuevo día se crea otra');

-- De regreso al primer día: ese día ya se atendió, no se recrea.
select pg_temp.login_as('reception_a');
select public.update_appointment(pg_temp.v('x1'), pg_temp.v('d1'), pg_temp.v('branch'), pg_temp.v('c1'),
  pg_temp.at(2, '18:00'), pg_temp.at(2, '19:00'), 'tratamiento');
select pg_temp.logout();
select private.run_confirm_tasks(pg_temp.eve(2, '08:00'));
select pg_temp.assert_true(pg_temp.n_ct(pg_temp.v('x1')) = 1
  and (select status = 'anulada' and status_note = 'La cita cambió de día' from pg_temp.ct(pg_temp.v('x1'))),
  'de regreso a un día ya atendido no se recrea (la del otro día se anuló)');

-- -------------------------------------------- lo de antes sigue igual ----
select pg_temp.assert_true(pg_temp.n_ct(pg_temp.v('x2')) = 1
  and (select status = 'pendiente' from pg_temp.ct(pg_temp.v('x2'))),
  'las demás citas conservan su «Confirmar cita»');
select pg_temp.login_as('reception_a');
select public.set_appointment_status(pg_temp.v('x2'), 'confirmada');
select pg_temp.logout();
select pg_temp.assert_true((select status = 'hecha' from pg_temp.ct(pg_temp.v('x2'))), 'confirmar la cita la deja hecha');

-- Quién ve la tarea no cambia.
select pg_temp.assert_true(
  pg_temp.seen('reception_a', format($$select count(*)::int from public.tasks where appointment_id = %L$$, pg_temp.v('x2'))) = 1
  and pg_temp.seen('owner_a', format($$select count(*)::int from public.tasks where appointment_id = %L$$, pg_temp.v('x2'))) = 1
  and pg_temp.seen('doctor_a', format($$select count(*)::int from public.tasks where appointment_id = %L$$, pg_temp.v('x2'))) = 0
  and pg_temp.seen('doctor2_a', format($$select count(*)::int from public.tasks where appointment_id = %L$$, pg_temp.v('x2'))) = 0
  and pg_temp.seen('owner_b', format($$select count(*)::int from public.tasks where tenant_id = %L$$, pg_temp.v('a'))) = 0
  and pg_temp.seen('super', format($$select count(*)::int from public.tasks where tenant_id = %L$$, pg_temp.v('a'))) = 0,
  'recepción y la dueña la ven; doctores, otra clínica y el superadmin no');

-- Otra clínica no elimina tareas ajenas.
select pg_temp.login_as('owner_b');
select pg_temp.expect_error(format($$select public.delete_task(%L)$$, (select id from pg_temp.ct(pg_temp.v('x2')))), 'P0002', 'otra clínica no elimina la tarea (ni sabe que existe)');
select pg_temp.logout();

-- Borrar la cita (cascada en pruebas) borra su memoria.
delete from public.tasks where appointment_id = pg_temp.v('x2');
delete from public.appointments where id = pg_temp.v('x2');
select pg_temp.assert_true(pg_temp.mem(pg_temp.v('x2')) = 0, 'la memoria se va con la cita');

select 'confirm_task_memory: OK' as resultado;
rollback;
