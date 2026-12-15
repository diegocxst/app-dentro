-- =============================================================================
-- PRUEBAS · 20261214000200_agenda_tasks (tareas en la agenda y «Confirmar cita», M8-B2)
-- Local: `npm run test:db`. Dev: `npx supabase db query --remote --yes -f <este archivo>`.
-- Actores: owner_a, reception_a, doctor_a, doctor2_a, owner_b y super (más una segunda
-- recepción sin acceso propio para la regla «la más antigua»). Termina en ROLLBACK.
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
    when 'owner_a' then 'c1' when 'reception_a' then 'c2' when 'doctor_a' then 'c3' when 'doctor2_a' then 'c4'
    when 'owner_b' then 'c5' when 'super' then 'c6' when 'reception2_a' then 'c7' end)::uuid;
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

create function pg_temp.v(k text) returns uuid language sql stable as $$ select current_setting('at.' || k)::uuid $$;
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

-- ---------------------------------------------------------------- entorno ----
select pg_temp.assert_true(
  not has_function_privilege('anon', 'public.list_agenda_tasks(uuid,date,date)', 'EXECUTE')
  and has_function_privilege('authenticated', 'public.list_agenda_tasks(uuid,date,date)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'private.run_confirm_tasks(timestamptz)', 'EXECUTE')
  and not has_function_privilege('anon', 'private.run_confirm_tasks(timestamptz)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'private.create_confirm_task(public.appointments,text)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'private.confirm_assignee(uuid,uuid)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'private.appointment_confirm_task()', 'EXECUTE')
  and not has_table_privilege('authenticated', 'public.tasks', 'INSERT')
  and not has_table_privilege('authenticated', 'public.tasks', 'UPDATE'),
  'RPC solo para authenticated; el proceso diario y sus helpers no se llaman desde la app');

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
select '00000000-0000-0000-0000-000000000000', pg_temp.uid(k), 'authenticated', 'authenticated', k || '.at@example.test', '', now(),
  '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''
from unnest(array['owner_a', 'reception_a', 'doctor_a', 'doctor2_a', 'owner_b', 'super', 'reception2_a']) as k;
insert into private.platform_admins (user_id, note) values (pg_temp.uid('super'), 'prueba tareas en la agenda');

-- Sucursal abierta todos los días de 07:00 a 22:00 (la prueba «al momento» usa mañana).
select pg_temp.login_as('owner_a');
select set_config('at.a', (public.create_tenant('Clínica Agenda A', 'clinic', 'at-test-a')).id::text, true);
select set_config('at.branch', (select id::text from public.branches where tenant_id = pg_temp.v('a')), true);
select public.set_branch_hours(pg_temp.v('branch'),
  '{"mon":[["07:00","22:00"]],"tue":[["07:00","22:00"]],"wed":[["07:00","22:00"]],"thu":[["07:00","22:00"]],"fri":[["07:00","22:00"]],"sat":[["07:00","22:00"]],"sun":[["07:00","22:00"]]}');
select set_config('at.c1', (public.create_chair(pg_temp.v('branch'), 'Sillón 1')).id::text, true);
select pg_temp.login_as('owner_b');
select set_config('at.b', (public.create_tenant('Clínica Agenda B', 'clinic', 'at-test-b')).id::text, true);
select set_config('at.branch_b', (select id::text from public.branches where tenant_id = pg_temp.v('b')), true);
select public.set_branch_hours(pg_temp.v('branch_b'),
  '{"mon":[["07:00","22:00"]],"tue":[["07:00","22:00"]],"wed":[["07:00","22:00"]],"thu":[["07:00","22:00"]],"fri":[["07:00","22:00"]],"sat":[["07:00","22:00"]],"sun":[["07:00","22:00"]]}');
select set_config('at.cb', (public.create_chair(pg_temp.v('branch_b'), 'Sillón B')).id::text, true);
select set_config('at.own_b', (select id::text from public.memberships where user_id = pg_temp.uid('owner_b')), true);
select set_config('at.pb', (public.create_patient(pg_temp.v('b'), 'Paciente Agenda B', 'papel')).id::text, true);
select set_config('at.xb', (public.create_appointment(pg_temp.v('pb'), pg_temp.v('own_b'), pg_temp.v('branch_b'), pg_temp.v('cb'),
  pg_temp.at(2, '10:00'), pg_temp.at(2, '11:00'), 'tratamiento')).id::text, true);
select pg_temp.logout();

-- La recepción 2 es más nueva: «Confirmar cita» va a la recepción 1.
insert into public.memberships (tenant_id, user_id, role) values
  (pg_temp.v('a'), pg_temp.uid('reception_a'), 'reception'),
  (pg_temp.v('a'), pg_temp.uid('doctor_a'), 'doctor'),
  (pg_temp.v('a'), pg_temp.uid('doctor2_a'), 'doctor_collab');
insert into public.memberships (tenant_id, user_id, role, created_at) values
  (pg_temp.v('a'), pg_temp.uid('reception2_a'), 'reception', now() + interval '1 minute');
select set_config('at.own', (select id::text from public.memberships where user_id = pg_temp.uid('owner_a')), true);
select set_config('at.rec', (select id::text from public.memberships where user_id = pg_temp.uid('reception_a')), true);
select set_config('at.rec2', (select id::text from public.memberships where user_id = pg_temp.uid('reception2_a')), true);
select set_config('at.d1', (select id::text from public.memberships where user_id = pg_temp.uid('doctor_a')), true);
select set_config('at.d2', (select id::text from public.memberships where user_id = pg_temp.uid('doctor2_a')), true);

select pg_temp.login_as('reception_a');
select set_config('at.p1', (public.create_patient(pg_temp.v('a'), 'Paciente Agenda Uno', 'papel', p_primary_doctor => pg_temp.v('d1'))).id::text, true);
-- Citas del doctor 1 el miércoles próximo (día 2): siempre 2 días o más en el futuro.
select set_config('at.x1', (public.create_appointment(pg_temp.v('p1'), pg_temp.v('d1'), pg_temp.v('branch'), pg_temp.v('c1'),
  pg_temp.at(2, '10:00'), pg_temp.at(2, '11:00'), 'tratamiento')).id::text, true);
select set_config('at.x2', (public.create_appointment(pg_temp.v('p1'), pg_temp.v('d1'), pg_temp.v('branch'), pg_temp.v('c1'),
  pg_temp.at(2, '12:00'), pg_temp.at(2, '13:00'), 'tratamiento')).id::text, true);
select set_config('at.x3', (public.create_appointment(pg_temp.v('p1'), pg_temp.v('d1'), pg_temp.v('branch'), pg_temp.v('c1'),
  pg_temp.at(2, '14:00'), pg_temp.at(2, '15:00'), 'tratamiento')).id::text, true);
select pg_temp.logout();

select pg_temp.assert_true(pg_temp.n_ct(pg_temp.v('x1')) = 0 and pg_temp.n_ct(pg_temp.v('xb')) = 0,
  'una cita de pasado mañana o después no crea la tarea al agendarla');

-- ------------------------------------------------------- proceso diario ----
select private.run_confirm_tasks(pg_temp.eve(2, '07:59'));
select pg_temp.assert_true(pg_temp.n_ct(pg_temp.v('x1')) = 0, 'antes de las 8:00 de la víspera no se crea');

select private.run_confirm_tasks(pg_temp.eve(2, '08:00'));
select pg_temp.assert_true(
  (select count(*) from public.tasks where tenant_id = pg_temp.v('a') and origin = 'auto') = 3
  and pg_temp.n_ct(pg_temp.v('x1')) = 1,
  'a las 8:00 de la víspera: una tarea por cita programada de mañana');
select pg_temp.assert_true(
  (select t.title = 'Confirmar cita' and t.origin = 'auto' and t.status = 'pendiente'
     and t.assigned_to = pg_temp.v('rec') and t.due_date = pg_temp.day(2) - 1 and t.due_time is null
     and t.appointment_day = pg_temp.day(2) and t.patient_id = pg_temp.v('p1') and t.created_by is null
   from pg_temp.ct(pg_temp.v('x1')) t),
  'título, víspera sin hora, ligada al paciente y a la recepción más antigua');
select pg_temp.assert_true(
  (select t.assigned_to = pg_temp.v('own_b') from pg_temp.ct(pg_temp.v('xb')) t),
  'sin recepción en la sucursal: a la dueña o el dueño');

select private.run_confirm_tasks(pg_temp.eve(2, '09:15'));
select pg_temp.assert_true(pg_temp.n_ct(pg_temp.v('x1')) = 1
  and (select count(*) from public.tasks where tenant_id = pg_temp.v('a') and origin = 'auto') = 3,
  'el proceso es idempotente');

select pg_temp.assert_true(
  not exists (select 1 from public.notifications n join public.tasks t on t.id = n.task_id
              where t.tenant_id in (pg_temp.v('a'), pg_temp.v('b')) and t.origin = 'auto'),
  'las tareas automáticas no mandan «Te asignaron una tarea»');

-- --------------------------------------------------------------- quién ve ----
select pg_temp.assert_true(
  pg_temp.seen('reception_a', format($$select count(*)::int from public.tasks where appointment_id = %L$$, pg_temp.v('x1'))) = 1
  and pg_temp.seen('reception2_a', format($$select count(*)::int from public.tasks where appointment_id = %L$$, pg_temp.v('x1'))) = 1
  and pg_temp.seen('owner_a', format($$select count(*)::int from public.tasks where appointment_id = %L$$, pg_temp.v('x1'))) = 1,
  'recepción y la dueña ven «Confirmar cita»');
select pg_temp.assert_true(
  pg_temp.seen('doctor_a', $$select count(*)::int from public.tasks where origin = 'auto'$$) = 0
  and pg_temp.seen('doctor2_a', $$select count(*)::int from public.tasks where origin = 'auto'$$) = 0
  and pg_temp.seen('owner_b', format($$select count(*)::int from public.tasks where tenant_id = %L$$, pg_temp.v('a'))) = 0
  and pg_temp.seen('super', format($$select count(*)::int from public.tasks where tenant_id = %L$$, pg_temp.v('a'))) = 0,
  'doctores, otra clínica y el superadmin no la ven');

-- list_tasks trae la cita para recepción.
select pg_temp.assert_true(
  (select (i ->> 'appointment_id')::uuid = pg_temp.v('x1')
     and (i ->> 'appointment_starts_at')::timestamptz = pg_temp.at(2, '10:00')
     and i ? 'appointment_doctor'
     and i ->> 'appointment_date' = pg_temp.day(2)::text and i ->> 'appointment_time' = '10:00'
     and i ->> 'appointment_status' = 'programada'
   from jsonb_array_elements(pg_temp.as_json('reception_a',
     format($$select public.list_tasks(%L, 'all', 'pendiente', p_patient => %L, p_limit => 100)$$, pg_temp.v('a'), pg_temp.v('p1'))) -> 'items') i
   where (i ->> 'id')::uuid = (select id from pg_temp.ct(pg_temp.v('x1')))),
  'list_tasks devuelve la cita: hora, fecha y hora locales, estado y doctor');

-- La recepción 2 la puede marcar hecha (y reabrir).
select pg_temp.login_as('reception2_a');
select public.set_task_status((select id from pg_temp.ct(pg_temp.v('x3'))), 'hecha');
select public.set_task_status((select id from pg_temp.ct(pg_temp.v('x3'))), 'pendiente');
select pg_temp.logout();
select pg_temp.assert_true((select status = 'pendiente' from pg_temp.ct(pg_temp.v('x3'))), 'cualquiera de recepción la cierra o la reabre');

-- --------------------------------------------------------- cierre solo ----
select pg_temp.login_as('reception_a');
select public.set_appointment_status(pg_temp.v('x1'), 'confirmada');
select pg_temp.logout();
select pg_temp.assert_true(
  (select t.status = 'hecha' and t.done_by = pg_temp.uid('reception_a') from pg_temp.ct(pg_temp.v('x1')) t),
  'al confirmar la cita, la tarea queda hecha por quien confirmó');

-- Otra hora del mismo día: sigue.
select pg_temp.login_as('reception_a');
select public.update_appointment(pg_temp.v('x2'), pg_temp.v('d1'), pg_temp.v('branch'), pg_temp.v('c1'),
  pg_temp.at(2, '16:00'), pg_temp.at(2, '17:00'), 'tratamiento');
select pg_temp.logout();
select pg_temp.assert_true((select status = 'pendiente' from pg_temp.ct(pg_temp.v('x2'))), 'moverla de hora el mismo día no la cierra');

-- Otro día: se anula con motivo; la víspera del nuevo día se crea otra.
select pg_temp.login_as('reception_a');
select public.update_appointment(pg_temp.v('x2'), pg_temp.v('d1'), pg_temp.v('branch'), pg_temp.v('c1'),
  pg_temp.at(3, '16:00'), pg_temp.at(3, '17:00'), 'tratamiento');
select pg_temp.logout();
select pg_temp.assert_true(
  (select t.status = 'anulada' and t.status_note = 'La cita cambió de día' from pg_temp.ct(pg_temp.v('x2')) t where t.appointment_day = pg_temp.day(2)),
  'moverla de día anula la tarea con motivo');
select private.run_confirm_tasks(pg_temp.eve(3, '08:30'));
select pg_temp.assert_true(pg_temp.n_ct(pg_temp.v('x2')) = 2
  and (select status = 'pendiente' and due_date = pg_temp.day(3) - 1 from pg_temp.ct(pg_temp.v('x2')) t where t.appointment_day = pg_temp.day(3)),
  'la víspera del nuevo día se crea su tarea');

-- Cancelada: se anula.
select pg_temp.login_as('reception_a');
select public.set_appointment_status(pg_temp.v('x2'), 'cancelada', 'El paciente avisó');
select pg_temp.logout();
select pg_temp.assert_true(
  (select t.status = 'anulada' and t.status_note = 'La cita se canceló' from pg_temp.ct(pg_temp.v('x2')) t where t.appointment_day = pg_temp.day(3)),
  'cancelar la cita anula la tarea');

-- Anulada a mano: no vuelve.
select pg_temp.login_as('reception_a');
select public.set_task_status((select id from pg_temp.ct(pg_temp.v('x3'))), 'anulada', 'Ya hablé con el paciente');
select pg_temp.logout();
select private.run_confirm_tasks(pg_temp.eve(2, '10:00'));
select pg_temp.assert_true(pg_temp.n_ct(pg_temp.v('x3')) = 1 and (select status = 'anulada' from pg_temp.ct(pg_temp.v('x3'))),
  'una anulada a mano no se vuelve a crear');

-- Clínica suspendida: el proceso no crea nada.
update public.tenants set status = 'suspended' where id = pg_temp.v('b');
delete from public.tasks where appointment_id = pg_temp.v('xb');
-- Desde la 0047 la cita recuerda el día ya creado: se olvida para probar solo la suspensión.
delete from private.confirm_task_days where appointment_id = pg_temp.v('xb');
select private.run_confirm_tasks(pg_temp.eve(2, '08:00'));
select pg_temp.assert_true(pg_temp.n_ct(pg_temp.v('xb')) = 0, 'una clínica suspendida no recibe tareas automáticas');
update public.tenants set status = 'active' where id = pg_temp.v('b');

-- Agendada para mañana: al momento si ya pasaron las 8:00 (hora de la sucursal).
select pg_temp.login_as('reception_a');
select set_config('at.x4', (public.create_appointment(pg_temp.v('p1'), pg_temp.v('d1'), pg_temp.v('branch'), pg_temp.v('c1'),
  ((((now() at time zone 'America/Mexico_City')::date + 1)::timestamp + time '21:00') at time zone 'America/Mexico_City'),
  ((((now() at time zone 'America/Mexico_City')::date + 1)::timestamp + time '21:30') at time zone 'America/Mexico_City'),
  'tratamiento')).id::text, true);
select pg_temp.logout();
select pg_temp.assert_true(
  pg_temp.n_ct(pg_temp.v('x4')) = case when (now() at time zone 'America/Mexico_City')::time >= time '08:00' then 1 else 0 end,
  'una cita para mañana agendada después de las 8:00 crea la tarea al momento (antes, la crea el proceso)');

-- ------------------------------------------------------ tareas en la agenda ----
select pg_temp.login_as('doctor_a');
select set_config('at.t_d1', (public.create_task(pg_temp.v('a'), 'Llamar al laboratorio', pg_temp.day(2), '09:30')).id::text, true);
select set_config('at.t_d1b', (public.create_task(pg_temp.v('a'), 'Sin hora', pg_temp.day(2))).id::text, true);
select set_config('at.t_d1c', (public.create_task(pg_temp.v('a'), 'Anulada', pg_temp.day(2), '11:00')).id::text, true);
select public.set_task_status(pg_temp.v('t_d1c'), 'anulada', 'Ya no');
select pg_temp.logout();
select pg_temp.login_as('reception_a');
select set_config('at.t_rd', (public.create_task(pg_temp.v('a'), 'Revisar radiografía', pg_temp.day(2), '13:00', p_assigned_to => pg_temp.v('d1'))).id::text, true);
select set_config('at.t_r', (public.create_task(pg_temp.v('a'), 'Pedir insumos', pg_temp.day(2), '10:00')).id::text, true);
select set_config('at.t_r_done', (public.create_task(pg_temp.v('a'), 'Hecha', pg_temp.day(3), '10:00')).id::text, true);
select public.set_task_status(pg_temp.v('t_r_done'), 'hecha');
select pg_temp.logout();

create function pg_temp.agenda(k text, p_from date, p_to date) returns jsonb language sql as $$
  select pg_temp.as_json(k, format($q$select public.list_agenda_tasks(%L, %L, %L)$q$, pg_temp.v('a'), p_from, p_to))
$$;
create function pg_temp.ids(j jsonb) returns uuid[] language sql immutable as $$
  select coalesce(array_agg((e ->> 'id')::uuid order by e ->> 'due_date', e ->> 'due_time'), '{}') from jsonb_array_elements(j) e
$$;

select pg_temp.assert_true(
  pg_temp.ids(pg_temp.agenda('doctor_a', pg_temp.day(0), pg_temp.day(6))) = array[pg_temp.v('t_d1'), pg_temp.v('t_rd')],
  'el doctor ve sus tareas con hora (también las que le dio otra persona), sin las sin hora ni las anuladas');
select pg_temp.assert_true(
  pg_temp.ids(pg_temp.agenda('reception_a', pg_temp.day(0), pg_temp.day(6))) = array[pg_temp.v('t_r'), pg_temp.v('t_r_done')]
  and (select e ->> 'status' from jsonb_array_elements(pg_temp.agenda('reception_a', pg_temp.day(0), pg_temp.day(6))) e
       where (e ->> 'id')::uuid = pg_temp.v('t_r_done')) = 'hecha'
  and (select e ->> 'due_time' from jsonb_array_elements(pg_temp.agenda('reception_a', pg_temp.day(0), pg_temp.day(6))) e
       where (e ->> 'id')::uuid = pg_temp.v('t_r')) = '10:00',
  'recepción ve solo las suyas (pendientes y hechas), con hora HH:MI; nunca las de otros');
select pg_temp.assert_true(
  pg_temp.ids(pg_temp.agenda('owner_a', pg_temp.day(0), pg_temp.day(6))) = '{}'
  and pg_temp.ids(pg_temp.agenda('doctor2_a', pg_temp.day(0), pg_temp.day(6))) = '{}',
  'nadie ve tareas ajenas en la agenda (ni la dueña)');
select pg_temp.assert_true(
  pg_temp.ids(pg_temp.agenda('doctor_a', pg_temp.day(3), pg_temp.day(6))) = '{}',
  'respeta el rango de fechas');

select pg_temp.login_as('doctor_a');
select pg_temp.expect_error(format($$select public.list_agenda_tasks(%L, %L, %L)$$, pg_temp.v('a'), pg_temp.day(0), pg_temp.day(63)), '22023', 'rango de más de 62 días');
select pg_temp.expect_error(format($$select public.list_agenda_tasks(%L, %L, %L)$$, pg_temp.v('a'), pg_temp.day(3), pg_temp.day(2)), '22023', 'rango al revés');
select pg_temp.login_as('owner_b');
select pg_temp.expect_error(format($$select public.list_agenda_tasks(%L, %L, %L)$$, pg_temp.v('a'), pg_temp.day(0), pg_temp.day(6)), '42501', 'otra clínica no lee la agenda de tareas');
select pg_temp.login_as('super');
select pg_temp.expect_error(format($$select public.list_agenda_tasks(%L, %L, %L)$$, pg_temp.v('a'), pg_temp.day(0), pg_temp.day(6)), '42501', 'el superadmin no lee tareas');
select pg_temp.logout();

select 'agenda_tasks: OK' as resultado;
rollback;
