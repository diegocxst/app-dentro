-- =============================================================================
-- PRUEBAS · 20261214000100_calendar_events (eventos en el calendario, M8-B1)
-- Local: `npm run test:db`. Dev: `npx supabase db query --remote --yes -f <este archivo>`.
-- Actores: owner_a, reception_a, doctor_a, doctor2_a, owner_b y super. Termina en ROLLBACK.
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
    when 'owner_a' then 'b1' when 'reception_a' then 'b2' when 'doctor_a' then 'b3' when 'doctor2_a' then 'b4'
    when 'owner_b' then 'b5' when 'super' then 'b6' end)::uuid;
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

create function pg_temp.v(k text) returns uuid language sql stable as $$ select current_setting('ev.' || k)::uuid $$;
-- Lunes de la semana próxima (siempre en el futuro) + días, a la hora local de la sucursal.
create function pg_temp.at(p_day int, p_hhmm text) returns timestamptz language sql stable as $$
  select ((current_date + (8 - extract(isodow from current_date)::int) + p_day)::timestamp + p_hhmm::time) at time zone 'America/Mexico_City'
$$;
create function pg_temp.day(p_day int) returns date language sql stable as $$
  select current_date + (8 - extract(isodow from current_date)::int) + p_day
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
-- Eventos de la semana próxima que ve el actor (bloques), como jsonb.
create function pg_temp.week(k text) returns jsonb language sql as $$
  select pg_temp.as_json(k, format($q$select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.list_events(%L, %L, %L) x$q$,
    pg_temp.v('branch'), pg_temp.at(0, '00:00'), pg_temp.at(7, '00:00')))
$$;
create function pg_temp.ev_in(j jsonb, p_id uuid) returns jsonb language sql immutable as $$
  select e from jsonb_array_elements(j) e where (e ->> 'id')::uuid = p_id
$$;
create function pg_temp.e(k text) returns public.calendar_events language sql stable as $$ select * from public.calendar_events where id = pg_temp.v(k) $$;
create function pg_temp.notes_of(k text, p_event uuid) returns int language sql stable as $$
  select count(*)::int from public.notifications n
  join public.memberships m on m.id = n.recipient
  where n.kind = 'event' and n.event_id = p_event and m.user_id = pg_temp.uid(k)
$$;

-- ---------------------------------------------------------------- entorno ----
select pg_temp.assert_true(
  not has_function_privilege('anon', 'public.create_event(uuid,text,timestamptz,timestamptz,boolean,public.event_kind,uuid,boolean,text,text,date)', 'EXECUTE')
  and has_function_privilege('authenticated', 'public.create_event(uuid,text,timestamptz,timestamptz,boolean,public.event_kind,uuid,boolean,text,text,date)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.list_events(uuid,timestamptz,timestamptz,uuid)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'private.check_event(uuid,uuid,uuid,boolean)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'private.can_edit_event(public.calendar_events)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'private.notify_event(public.calendar_events,uuid)', 'EXECUTE')
  and not has_table_privilege('authenticated', 'public.calendar_events', 'INSERT')
  and not has_table_privilege('authenticated', 'public.calendar_events', 'UPDATE')
  and not has_table_privilege('authenticated', 'public.calendar_events', 'DELETE')
  and not has_table_privilege('anon', 'public.calendar_events', 'SELECT')
  and (select relrowsecurity from pg_class where oid = 'public.calendar_events'::regclass),
  'RPC solo para authenticated, sin escritura directa y con RLS');

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
select '00000000-0000-0000-0000-000000000000', pg_temp.uid(k), 'authenticated', 'authenticated', k || '.ev@example.test', '', now(),
  '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''
from unnest(array['owner_a', 'reception_a', 'doctor_a', 'doctor2_a', 'owner_b', 'super']) as k;
insert into private.platform_admins (user_id, note) values (pg_temp.uid('super'), 'prueba eventos');

select pg_temp.login_as('owner_a');
select set_config('ev.a', (public.create_tenant('Clínica Eventos A', 'clinic', 'ev-test-a')).id::text, true);
select set_config('ev.branch', (select id::text from public.branches where tenant_id = pg_temp.v('a')), true);
select public.set_branch_hours(pg_temp.v('branch'),
  '{"mon":[["09:00","14:00"]],"tue":[["09:00","14:00"]],"wed":[["09:00","14:00"]],"thu":[["09:00","14:00"]],"fri":[["09:00","14:00"]],"sat":[["09:00","14:00"]]}');
select set_config('ev.c1', (public.create_chair(pg_temp.v('branch'), 'Sillón 1')).id::text, true);
select pg_temp.login_as('owner_b');
select set_config('ev.b', (public.create_tenant('Clínica Eventos B', 'clinic', 'ev-test-b')).id::text, true);
select pg_temp.logout();
insert into public.memberships (tenant_id, user_id, role) values
  (pg_temp.v('a'), pg_temp.uid('reception_a'), 'reception'),
  (pg_temp.v('a'), pg_temp.uid('doctor_a'), 'doctor'),
  (pg_temp.v('a'), pg_temp.uid('doctor2_a'), 'doctor_collab');
select set_config('ev.own', (select id::text from public.memberships where user_id = pg_temp.uid('owner_a')), true);
select set_config('ev.rec', (select id::text from public.memberships where user_id = pg_temp.uid('reception_a')), true);
select set_config('ev.d1', (select id::text from public.memberships where user_id = pg_temp.uid('doctor_a')), true);
select set_config('ev.d2', (select id::text from public.memberships where user_id = pg_temp.uid('doctor2_a')), true);

select pg_temp.login_as('reception_a');
select set_config('ev.p1', (public.create_patient(pg_temp.v('a'), 'Paciente Eventos Uno', 'papel', p_primary_doctor => pg_temp.v('d1'))).id::text, true);
-- Cita del doctor 1 el lunes de 10:00 a 11:00.
select set_config('ev.x1', (public.create_appointment(pg_temp.v('p1'), pg_temp.v('d1'), pg_temp.v('branch'), pg_temp.v('c1'),
  pg_temp.at(0, '10:00'), pg_temp.at(0, '11:00'), 'tratamiento')).id::text, true);
select pg_temp.logout();

-- ------------------------------------------------------------------ crear ----
-- Doctor 1: su evento personal, el lunes de 12:00 a 13:00. No se avisa a sí mismo.
select pg_temp.login_as('doctor_a');
select set_config('ev.e_d1', (public.create_event(pg_temp.v('branch'), 'Dentista de mi hijo', pg_temp.at(0, '12:00'), pg_temp.at(0, '13:00'),
  p_kind => 'personal', p_notes => 'Nota privada') ->> 'id'), true);
select pg_temp.expect_error(format($$select public.create_event(%L, 'X', %L, %L, p_member => %L)$$,
  pg_temp.v('branch'), pg_temp.at(1, '12:00'), pg_temp.at(1, '13:00'), pg_temp.v('d2')), '42501', 'un doctor no aparta a otra persona');
select pg_temp.expect_error(format($$select public.create_event(%L, 'X', %L, %L, p_for_team => true)$$,
  pg_temp.v('branch'), pg_temp.at(1, '12:00'), pg_temp.at(1, '13:00')), '42501', 'un doctor no crea eventos para todo el equipo');
select pg_temp.logout();
select pg_temp.assert_true((pg_temp.e('e_d1')).member_id = pg_temp.v('d1') and not (pg_temp.e('e_d1')).for_team
  and (pg_temp.e('e_d1')).kind = 'personal' and (pg_temp.e('e_d1')).series_id is null,
  'sin persona: aparta a quien lo crea');
select pg_temp.assert_true(pg_temp.notes_of('doctor_a', pg_temp.v('e_d1')) = 0, 'no se avisa a sí mismo');

-- Recepción aparta al doctor 1 (curso, martes 9 a 10): le llega el aviso.
select pg_temp.login_as('reception_a');
select set_config('ev.e_rec', (public.create_event(pg_temp.v('branch'), 'Curso de endodoncia', pg_temp.at(1, '09:00'), pg_temp.at(1, '10:00'),
  p_kind => 'curso', p_member => pg_temp.v('d1')) ->> 'id'), true);
select pg_temp.expect_error(format($$select public.create_event(%L, 'X', %L, %L, p_member => %L)$$,
  pg_temp.v('branch'), pg_temp.at(1, '09:30'), pg_temp.at(1, '10:30'), pg_temp.v('d1')), '23P01', 'dos eventos con hora de la misma persona no se enciman');
select pg_temp.expect_error(format($$select public.create_event(%L, 'X', %L, %L, p_member => %L)$$,
  pg_temp.v('branch'), pg_temp.at(1, '09:30'), pg_temp.at(1, '10:30'), pg_temp.v('own')), '22023', 'recepción solo aparta doctores (o a sí misma)');
-- Todo el día (martes) sobre el curso: se permite, no bloquea eventos con hora.
select set_config('ev.e_all', (public.create_event(pg_temp.v('branch'), 'Congreso', pg_temp.at(1, '00:00'), pg_temp.at(2, '00:00'),
  p_all_day => true, p_member => pg_temp.v('d1')) ->> 'id'), true);
select pg_temp.logout();
select pg_temp.assert_true(pg_temp.notes_of('doctor_a', pg_temp.v('e_rec')) = 1
  and (select actor = pg_temp.v('rec') from public.notifications where event_id = pg_temp.v('e_rec')),
  'al doctor apartado por recepción le llega el aviso, con quien lo creó');

-- Dueña: junta para todo el equipo el miércoles de 13 a 14. Avisa a todos menos a ella.
select pg_temp.login_as('owner_a');
select set_config('ev.e_team', (public.create_event(pg_temp.v('branch'), 'Junta mensual', pg_temp.at(2, '13:00'), pg_temp.at(2, '14:00'),
  p_kind => 'junta', p_for_team => true, p_notes => 'Traer pendientes') ->> 'id'), true);
select pg_temp.expect_error(format($$select public.create_event(%L, 'X', %L, %L, p_for_team => true, p_member => %L)$$,
  pg_temp.v('branch'), pg_temp.at(3, '13:00'), pg_temp.at(3, '14:00'), pg_temp.v('d1')), '22023', 'para todo el equipo no lleva persona');
-- Otra junta encima: los eventos de todo el equipo no se bloquean entre sí.
select public.create_event(pg_temp.v('branch'), 'Otra junta', pg_temp.at(2, '13:30'), pg_temp.at(2, '14:30'), p_for_team => true);
select pg_temp.logout();
select pg_temp.assert_true((pg_temp.e('e_team')).member_id is null and (pg_temp.e('e_team')).for_team, 'evento de todo el equipo sin persona');
select pg_temp.assert_true(pg_temp.notes_of('reception_a', pg_temp.v('e_team')) = 1 and pg_temp.notes_of('doctor_a', pg_temp.v('e_team')) = 1
  and pg_temp.notes_of('doctor2_a', pg_temp.v('e_team')) = 1 and pg_temp.notes_of('owner_a', pg_temp.v('e_team')) = 0,
  'todo el equipo recibe el aviso, menos quien lo creó');

-- ------------------------------------------------------------- validación ----
select pg_temp.login_as('doctor_a');
select pg_temp.expect_error(format($$select public.create_event(%L, '   ', %L, %L)$$, pg_temp.v('branch'), pg_temp.at(3, '12:00'), pg_temp.at(3, '13:00')),
  '22023', 'título vacío');
select pg_temp.expect_error(format($$select public.create_event(%L, 'X', %L, %L, p_notes => repeat('a', 1001))$$, pg_temp.v('branch'), pg_temp.at(3, '12:00'), pg_temp.at(3, '13:00')),
  '22023', 'nota muy larga');
select pg_temp.expect_error(format($$select public.create_event(%L, 'X', now() - interval '3 days', now() - interval '3 days' + interval '1 hour')$$, pg_temp.v('branch')),
  '22023', 'no se agendan eventos en el pasado');
select pg_temp.expect_error(format($$select public.create_event(%L, 'X', %L, %L)$$, pg_temp.v('branch'), pg_temp.at(3, '22:00'), pg_temp.at(4, '02:00')),
  '22023', 'un evento con hora no cruza de día');
select pg_temp.expect_error(format($$select public.create_event(%L, 'X', %L, %L, p_all_day => true)$$, pg_temp.v('branch'), pg_temp.at(3, '08:00'), pg_temp.at(4, '00:00')),
  '22023', 'todo el día empieza a las 00:00');
select pg_temp.expect_error(format($$select public.create_event(%L, 'X', %L, %L, p_all_day => true)$$, pg_temp.v('branch'), pg_temp.at(3, '00:00'), pg_temp.at(40, '00:00')),
  '22023', 'todo el día dura máximo 31 días');
select pg_temp.expect_error(format($$select public.create_event(%L, 'X', %L, %L, p_repeat => 'weekly', p_repeat_until => %L)$$,
  pg_temp.v('branch'), pg_temp.at(3, '16:00'), pg_temp.at(3, '17:00'), pg_temp.day(3) + 400), '22023', 'la repetición termina en un año como máximo');
select pg_temp.expect_error(format($$select public.create_event(%L, 'X', %L, %L, p_repeat => 'weekly')$$,
  pg_temp.v('branch'), pg_temp.at(3, '16:00'), pg_temp.at(3, '17:00')), '22023', 'repetir pide fecha final');
select pg_temp.expect_error(format($$select public.create_event(%L, 'X', %L, %L, p_repeat => 'monthly', p_repeat_until => %L)$$,
  pg_temp.v('branch'), pg_temp.at(3, '16:00'), pg_temp.at(3, '17:00'), pg_temp.day(30)), '22023', 'solo cada día hábil o cada semana');
select pg_temp.expect_error(format($$select public.create_event(%L, 'X', %L, %L, p_all_day => true, p_repeat => 'weekly', p_repeat_until => %L)$$,
  pg_temp.v('branch'), pg_temp.at(3, '00:00'), pg_temp.at(5, '00:00'), pg_temp.day(30)), '22023', 'un evento de varios días no se repite');
select pg_temp.expect_error(format($$select public.create_event(%L, 'X', %L, %L, p_repeat => 'weekdays', p_repeat_until => %L)$$,
  pg_temp.v('branch'), pg_temp.at(5, '16:00'), pg_temp.at(5, '17:00'), pg_temp.day(6)), '22023', 'una repetición sin días hábiles');
select pg_temp.logout();

-- ---------------------------------------------------------------- repetir ----
select pg_temp.login_as('doctor_a');
select set_config('ev.s_week', (public.create_event(pg_temp.v('branch'), 'Comida', pg_temp.at(3, '14:00'), pg_temp.at(3, '15:00'),
  p_kind => 'comida', p_repeat => 'weekly', p_repeat_until => pg_temp.day(3) + 28) ->> 'id'), true);
select set_config('ev.s_days', (public.create_event(pg_temp.v('branch'), 'Gimnasio', pg_temp.at(7, '07:00'), pg_temp.at(7, '08:00'),
  p_repeat => 'weekdays', p_repeat_until => pg_temp.day(13)) ->> 'id'), true);
select pg_temp.logout();
select pg_temp.assert_true((select count(*) = 5 from public.calendar_events where series_id = (pg_temp.e('s_week')).series_id),
  'cada semana por 4 semanas: 5 eventos de la misma serie');
select pg_temp.assert_true((select count(*) = 5 and bool_and(extract(isodow from starts_at at time zone 'America/Mexico_City') <= 5)
  and bool_and((starts_at at time zone 'America/Mexico_City')::time = '07:00')
  from public.calendar_events where series_id = (pg_temp.e('s_days')).series_id),
  'cada día hábil de lunes a domingo: 5 eventos de lunes a viernes, a la misma hora');

-- -------------------------------------------------------------- visibilidad --
-- Bloques: todo el equipo de la sucursal los ve; el detalle solo quien debe.
select pg_temp.assert_true(
  (pg_temp.ev_in(pg_temp.week('doctor2_a'), pg_temp.v('e_d1')) ->> 'can_see')::boolean = false
  and pg_temp.ev_in(pg_temp.week('doctor2_a'), pg_temp.v('e_d1')) ->> 'title' is null
  and pg_temp.ev_in(pg_temp.week('doctor2_a'), pg_temp.v('e_d1')) ->> 'notes' is null
  and pg_temp.ev_in(pg_temp.week('doctor2_a'), pg_temp.v('e_d1')) ->> 'kind' is null
  and pg_temp.ev_in(pg_temp.week('doctor2_a'), pg_temp.v('e_d1')) ->> 'member_id' = pg_temp.v('d1')::text,
  'otro doctor ve el evento personal como «Ocupado» (sin título, tipo ni nota)');
select pg_temp.assert_true(pg_temp.ev_in(pg_temp.week('reception_a'), pg_temp.v('e_d1')) ->> 'title' is null,
  'recepción no ve el detalle del evento personal de un doctor');
select pg_temp.assert_true(pg_temp.ev_in(pg_temp.week('reception_a'), pg_temp.v('e_rec')) ->> 'title' = 'Curso de endodoncia'
  and (pg_temp.ev_in(pg_temp.week('reception_a'), pg_temp.v('e_rec')) ->> 'can_edit')::boolean,
  'quien lo creó ve el detalle y puede editar');
select pg_temp.assert_true(pg_temp.ev_in(pg_temp.week('doctor_a'), pg_temp.v('e_rec')) ->> 'title' = 'Curso de endodoncia',
  'la persona apartada ve el detalle');
select pg_temp.assert_true(pg_temp.ev_in(pg_temp.week('owner_a'), pg_temp.v('e_d1')) ->> 'notes' = 'Nota privada',
  'la dueña ve el detalle de todos');
select pg_temp.assert_true(pg_temp.ev_in(pg_temp.week('doctor2_a'), pg_temp.v('e_team')) ->> 'title' = 'Junta mensual'
  and not (pg_temp.ev_in(pg_temp.week('doctor2_a'), pg_temp.v('e_team')) ->> 'can_edit')::boolean
  and (pg_temp.ev_in(pg_temp.week('reception_a'), pg_temp.v('e_team')) ->> 'can_edit')::boolean,
  'para todo el equipo: todos ven el detalle; recepción edita, un colaborador no');
select pg_temp.assert_true(
  pg_temp.seen('doctor2_a', format('select count(*) from public.calendar_events where tenant_id = %L', pg_temp.v('a'))) = 2
  and pg_temp.seen('reception_a', format('select count(*) from public.calendar_events where tenant_id = %L', pg_temp.v('a'))) = 4
  and pg_temp.seen('owner_a', format('select count(*) from public.calendar_events where tenant_id = %L', pg_temp.v('a')))
      = (select count(*) from public.calendar_events where tenant_id = pg_temp.v('a')),
  'RLS de la tabla: solo las filas con detalle visible');
select pg_temp.assert_true(pg_temp.seen('owner_b', 'select count(*) from public.calendar_events') = 0
  and pg_temp.seen('super', 'select count(*) from public.calendar_events') = 0,
  'otra clínica y el superadmin no ven eventos');
select pg_temp.login_as('owner_b');
select pg_temp.expect_error(format($$select * from public.list_events(%L, %L, %L)$$, pg_temp.v('branch'), pg_temp.at(0, '00:00'), pg_temp.at(7, '00:00')),
  'P0002', 'otra clínica no lista eventos');
select pg_temp.expect_error(format($$select public.create_event(%L, 'X', %L, %L)$$, pg_temp.v('branch'), pg_temp.at(3, '12:00'), pg_temp.at(3, '13:00')),
  '42501', 'otra clínica no crea eventos');
select pg_temp.expect_error(format($$select public.delete_event(%L)$$, pg_temp.v('e_team')), 'P0002', 'otra clínica no quita eventos');
select pg_temp.login_as('super');
select pg_temp.expect_error(format($$select * from public.list_events(%L, %L, %L)$$, pg_temp.v('branch'), pg_temp.at(0, '00:00'), pg_temp.at(7, '00:00')),
  'P0002', 'el superadmin no lista eventos');
select pg_temp.logout();
-- Rango: máximo 400 días.
select pg_temp.login_as('doctor_a');
select pg_temp.expect_error(format($$select * from public.list_events(%L, %L, %L)$$, pg_temp.v('branch'), pg_temp.at(0, '00:00'), pg_temp.at(500, '00:00')),
  '22023', 'rango de más de 400 días');
select pg_temp.logout();
-- Filtro por persona: los suyos y los de todo el equipo.
select pg_temp.assert_true(pg_temp.as_json('reception_a', format($q$select count(*) from public.list_events(%L, %L, %L, %L) x where not x.for_team$q$,
    pg_temp.v('branch'), pg_temp.at(0, '00:00'), pg_temp.at(3, '00:00'), pg_temp.v('d2')))::int = 0
  and pg_temp.as_json('reception_a', format($q$select count(*) from public.list_events(%L, %L, %L, %L) x$q$,
    pg_temp.v('branch'), pg_temp.at(0, '00:00'), pg_temp.at(3, '00:00'), pg_temp.v('d2')))::int = 2
  and pg_temp.as_json('reception_a', format($q$select count(*) from public.list_events(%L, %L, %L, %L) x$q$,
    pg_temp.v('branch'), pg_temp.at(0, '00:00'), pg_temp.at(3, '00:00'), pg_temp.v('d1')))::int = 5,
  'con persona: solo sus eventos y los de todo el equipo');

-- ----------------------------------------------------------------- editar ----
select pg_temp.login_as('doctor2_a');
select pg_temp.expect_error(format($$select public.update_event(%L, 'X', %L, %L)$$, pg_temp.v('e_d1'), pg_temp.at(0, '12:00'), pg_temp.at(0, '13:00')),
  'P0002', 'otro doctor no edita (ni ve) el evento personal');
select pg_temp.expect_error(format($$select public.update_event(%L, 'X', %L, %L, p_for_team => true)$$, pg_temp.v('e_team'), pg_temp.at(2, '13:00'), pg_temp.at(2, '14:00')),
  '42501', 'un colaborador no edita la junta de todo el equipo');
select pg_temp.expect_error(format($$select public.delete_event(%L)$$, pg_temp.v('e_team')), '42501', 'un colaborador no quita la junta');
select pg_temp.login_as('reception_a');
select pg_temp.expect_error(format($$select public.update_event(%L, 'X', %L, %L)$$, pg_temp.v('e_d1'), pg_temp.at(0, '12:00'), pg_temp.at(0, '13:00')),
  'P0002', 'recepción no edita el evento personal de un doctor');
select pg_temp.assert_true(public.update_event(pg_temp.v('e_team'), 'Junta mensual', pg_temp.at(2, '12:00'), pg_temp.at(2, '13:00'),
  p_kind => 'junta', p_for_team => true) = 1, 'recepción mueve la junta de todo el equipo');
select pg_temp.logout();
select pg_temp.assert_true((pg_temp.e('e_team')).starts_at = pg_temp.at(2, '12:00') and (pg_temp.e('e_team')).notes is null,
  'el evento se movió (y la nota vacía se quita)');
-- El doctor apartado edita el curso que le puso recepción.
select pg_temp.login_as('doctor_a');
select public.update_event(pg_temp.v('e_rec'), 'Curso de endodoncia', pg_temp.at(1, '10:00'), pg_temp.at(1, '11:00'), p_kind => 'curso');
select pg_temp.logout();
select pg_temp.assert_true((pg_temp.e('e_rec')).member_id = pg_temp.v('d1'), 'sin persona al editar: sigue siendo de quien edita');
-- Recepción pasa el curso al doctor 2: le llega el aviso a él.
select pg_temp.login_as('reception_a');
select public.update_event(pg_temp.v('e_rec'), 'Curso de endodoncia', pg_temp.at(1, '10:00'), pg_temp.at(1, '11:00'), p_kind => 'curso', p_member => pg_temp.v('d2'));
select pg_temp.logout();
select pg_temp.assert_true(pg_temp.notes_of('doctor2_a', pg_temp.v('e_rec')) = 1, 'al cambiar la persona apartada, se le avisa');
select pg_temp.assert_true(pg_temp.ev_in(pg_temp.week('doctor_a'), pg_temp.v('e_rec')) ->> 'title' is null,
  'el doctor que ya no está apartado deja de ver el detalle');

-- La dueña edita el evento personal de recepción sin cambiar a quién aparta.
select pg_temp.login_as('reception_a');
select set_config('ev.e_recself', (public.create_event(pg_temp.v('branch'), 'Banco', pg_temp.at(4, '09:00'), pg_temp.at(4, '10:00')) ->> 'id'), true);
select pg_temp.login_as('owner_a');
select public.update_event(pg_temp.v('e_recself'), 'Banco y papelería', pg_temp.at(4, '09:00'), pg_temp.at(4, '10:30'), p_member => pg_temp.v('rec'));
select pg_temp.logout();
select pg_temp.assert_true((pg_temp.e('e_recself')).member_id = pg_temp.v('rec') and (pg_temp.e('e_recself')).title = 'Banco y papelería',
  'la dueña edita el evento de recepción y sigue siendo de recepción');

-- Serie: mover toda la serie una hora (los 5) y quitar uno suelto.
select pg_temp.login_as('doctor_a');
select pg_temp.expect_error(format($$select public.update_event(%L, 'X', %L, %L, p_scope => 'series')$$, pg_temp.v('e_d1'), pg_temp.at(0, '12:00'), pg_temp.at(0, '13:00')),
  '22023', 'un evento sin serie no se edita como serie');
select pg_temp.assert_true(public.update_event(pg_temp.v('s_week'), 'Comida larga', pg_temp.at(3, '15:00'), pg_temp.at(3, '16:30'),
  p_kind => 'comida', p_scope => 'series') = 5, 'toda la serie cambia');
select pg_temp.logout();
select pg_temp.assert_true((select bool_and((starts_at at time zone 'America/Mexico_City')::time = '15:00'
    and ends_at - starts_at = interval '90 minutes' and title = 'Comida larga')
  from public.calendar_events where series_id = (pg_temp.e('s_week')).series_id),
  'cada evento de la serie se movió a las 15:00, dura 90 min y tiene el nuevo título');
select pg_temp.login_as('doctor_a');
select pg_temp.assert_true(public.update_event(pg_temp.v('s_days'), 'Gimnasio', pg_temp.at(7, '07:30'), pg_temp.at(7, '08:30')) = 1,
  'uno solo de la serie');
select pg_temp.assert_true(public.delete_event(pg_temp.v('s_days')) = 1, 'quitar uno de la serie');
select pg_temp.assert_true(public.delete_event((select id from public.calendar_events where series_id = (pg_temp.e('s_week')).series_id order by starts_at desc limit 1), 'series') = 5,
  'quitar toda la serie desde cualquiera de sus eventos');
select pg_temp.logout();
select pg_temp.assert_true((select count(*) = 4 from public.calendar_events where tenant_id = pg_temp.v('a') and series_id is not null), 'quedan 4 del gimnasio');

-- --------------------------------------------- choques con citas (avisos) ----
select pg_temp.login_as('reception_a');
select pg_temp.assert_true((select count(*) = 1 from public.event_appointment_conflicts(pg_temp.v('branch'), pg_temp.at(0, '10:30'), pg_temp.at(0, '11:30'),
  p_member => pg_temp.v('d1'))), 'evento del doctor 1 encima de su cita: 1 cita');
select pg_temp.assert_true((select patient_name = 'Paciente Eventos Uno' from public.event_appointment_conflicts(pg_temp.v('branch'), pg_temp.at(0, '10:30'), pg_temp.at(0, '11:30'),
  p_member => pg_temp.v('d1'))), 'la lista trae el nombre del paciente');
select pg_temp.assert_true((select count(*) = 0 from public.event_appointment_conflicts(pg_temp.v('branch'), pg_temp.at(0, '10:30'), pg_temp.at(0, '11:30'),
  p_member => pg_temp.v('d2'))), 'otro doctor: sin choques');
select pg_temp.assert_true((select count(*) = 1 from public.event_appointment_conflicts(pg_temp.v('branch'), pg_temp.at(0, '00:00'), pg_temp.at(1, '00:00'),
  p_all_day => true, p_for_team => true)), 'todo el día para el equipo: las citas de la sucursal ese día');
select public.create_appointment(pg_temp.v('p1'), pg_temp.v('d1'), pg_temp.v('branch'), pg_temp.v('c1'), pg_temp.at(7, '10:00'), pg_temp.at(7, '10:30'), 'tratamiento');
select pg_temp.assert_true((select count(*) = 2 from public.event_appointment_conflicts(pg_temp.v('branch'), pg_temp.at(0, '10:00'), pg_temp.at(0, '10:15'),
  p_member => pg_temp.v('d1'), p_repeat => 'weekly', p_repeat_until => pg_temp.day(21))), 'cuenta los choques de las repeticiones');
select pg_temp.logout();
select pg_temp.login_as('doctor2_a');
select pg_temp.assert_true((select count(*) = 0 from public.event_appointment_conflicts(pg_temp.v('branch'), pg_temp.at(0, '00:00'), pg_temp.at(1, '00:00'),
  p_all_day => true, p_member => pg_temp.v('d1'))), 'un colaborador no ve las citas de otro doctor');
select pg_temp.login_as('owner_b');
select pg_temp.expect_error(format($$select * from public.event_appointment_conflicts(%L, %L, %L)$$, pg_temp.v('branch'), pg_temp.at(0, '10:00'), pg_temp.at(0, '11:00')),
  'P0002', 'otra clínica no consulta choques');
select pg_temp.logout();

-- ---------------------------------------------------------- notificaciones ----
select pg_temp.assert_true((
  select (i ->> 'event_title') = 'Junta mensual' and (i ->> 'event_for_team')::boolean and (i ->> 'actor')::uuid = pg_temp.v('own')
  from jsonb_array_elements(pg_temp.as_json('doctor2_a', format('select public.list_notifications(%L)', pg_temp.v('a'))) -> 'items') i
  where i ->> 'event_id' = pg_temp.v('e_team')::text), 'la campana trae el título del evento');
select pg_temp.assert_true(not exists (
  select 1 from jsonb_array_elements(pg_temp.as_json('doctor_a', format('select public.list_notifications(%L)', pg_temp.v('a'))) -> 'items') i
  where i ->> 'event_id' = pg_temp.v('e_rec')::text), 'si ya no ve el evento, su aviso no aparece');
select pg_temp.login_as('owner_a');
select public.delete_event(pg_temp.v('e_team'));
select pg_temp.logout();
select pg_temp.assert_true((select count(*) = 0 from public.notifications where event_id = pg_temp.v('e_team')),
  'al quitar el evento se van sus avisos');
select pg_temp.assert_true((select count(*) >= 1 from public.audit_logs where tenant_id = pg_temp.v('a') and action = 'event.deleted'
  and not (details::text ilike '%junta%')), 'auditoría sin título');

-- ------------------------------------------------------- solo lectura ----
update public.tenants set status = 'suspended' where id = pg_temp.v('a');
select pg_temp.login_as('doctor_a');
select pg_temp.expect_error(format($$select public.create_event(%L, 'X', %L, %L)$$, pg_temp.v('branch'), pg_temp.at(4, '12:00'), pg_temp.at(4, '13:00')),
  '42501', 'clínica suspendida: no se crean eventos');
select pg_temp.expect_error(format($$select public.delete_event(%L)$$, pg_temp.v('e_d1')), '42501', 'clínica suspendida: no se quitan eventos');
select pg_temp.logout();

select 'eventos: todas las pruebas pasaron' as resultado;
rollback;
