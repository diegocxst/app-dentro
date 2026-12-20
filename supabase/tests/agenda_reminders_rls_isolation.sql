-- =============================================================================
-- PRUEBAS · 20261219000100_agenda_reminders (recordatorio en citas y eventos, M8-C)
-- Local: `npm run test:db`. Dev: `npx supabase db query --remote --yes -f <este archivo>`.
-- Actores: owner_a, reception_a, doctor_a, doctor2_a, owner_b y super. Termina en ROLLBACK.
-- No depende del reloj: las citas se mueven a «dentro de N minutos».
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

create function pg_temp.v(k text) returns uuid language sql stable as $$ select current_setting('qa.' || k)::uuid $$;
create function pg_temp.seen(k text, p_sql text) returns int language plpgsql as $$
declare n int;
begin
  perform pg_temp.login_as(k);
  execute p_sql into n;
  perform pg_temp.logout();
  return n;
end $$;
-- Ejecuta como el actor y devuelve un jsonb (para list_tasks y task_bell).
create function pg_temp.as_json(k text, p_sql text) returns jsonb language plpgsql as $$
declare j jsonb;
begin
  perform pg_temp.login_as(k);
  execute p_sql into j;
  perform pg_temp.logout();
  return j;
end $$;
create function pg_temp.t(k text) returns public.tasks language sql stable as $$ select * from public.tasks where id = pg_temp.v(k) $$;

-- Notificaciones de quien llama (scope 'recent' o 'all').
create function pg_temp.notes(k text, p_scope text default 'recent') returns jsonb language plpgsql as $$
declare j jsonb;
begin
  perform pg_temp.login_as(k);
  j := public.list_notifications(pg_temp.v('a'), p_scope, 100);
  perform pg_temp.logout();
  return j;
end $$;
create function pg_temp.kinds(j jsonb) returns text language sql immutable as $$
  select coalesce(string_agg(i ->> 'kind', ',' order by i ->> 'kind'), '') from jsonb_array_elements(j -> 'items') i
$$;

-- ---------------------------------------------------------------- entorno ----
select pg_temp.assert_true(
  has_function_privilege('authenticated', 'public.set_appointment_reminder(uuid,integer)', 'EXECUTE')
  and has_function_privilege('authenticated', 'public.set_event_reminder(uuid,integer,text)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.set_appointment_reminder(uuid,integer)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.set_event_reminder(uuid,integer,text)', 'EXECUTE')
  and not has_column_privilege('authenticated', 'public.appointments', 'remind_minutes', 'UPDATE')
  and not has_column_privilege('authenticated', 'public.calendar_events', 'remind_minutes', 'UPDATE'),
  'el recordatorio solo se cambia por RPC');

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
select '00000000-0000-0000-0000-000000000000', pg_temp.uid(k), 'authenticated', 'authenticated', k || '.qa@example.test', '', now(),
  '{"provider":"email","providers":["email"]}', jsonb_build_object('full_name', 'QA ' || k), now(), now(), '', '', '', ''
from unnest(array['owner_a', 'reception_a', 'doctor_a', 'doctor2_a', 'owner_b', 'super']) as k;
insert into private.platform_admins (user_id, note) values (pg_temp.uid('super'), 'prueba recordatorios');

select pg_temp.login_as('owner_a');
select set_config('qa.a', (public.create_tenant('Clínica Recuerda A', 'clinic', 'qa-recuerda-a')).id::text, true);
select pg_temp.login_as('owner_b');
select set_config('qa.b', (public.create_tenant('Clínica Recuerda B', 'clinic', 'qa-recuerda-b')).id::text, true);
select pg_temp.logout();
insert into public.memberships (tenant_id, user_id, role) values
  (pg_temp.v('a'), pg_temp.uid('reception_a'), 'reception'),
  (pg_temp.v('a'), pg_temp.uid('doctor_a'), 'doctor'),
  (pg_temp.v('a'), pg_temp.uid('doctor2_a'), 'doctor_collab');
select set_config('qa.own', (select id::text from public.memberships where user_id = pg_temp.uid('owner_a')), true);
select set_config('qa.rec', (select id::text from public.memberships where user_id = pg_temp.uid('reception_a')), true);
select set_config('qa.d1', (select id::text from public.memberships where user_id = pg_temp.uid('doctor_a')), true);
select set_config('qa.d2', (select id::text from public.memberships where user_id = pg_temp.uid('doctor2_a')), true);
select set_config('qa.ownb', (select id::text from public.memberships where user_id = pg_temp.uid('owner_b')), true);

select pg_temp.login_as('reception_a');
select set_config('qa.p1', (public.create_patient(pg_temp.v('a'), 'Paciente Del Uno', 'papel', p_primary_doctor => pg_temp.v('d1'))).id::text, true);
select set_config('qa.l1', (public.create_lead(pg_temp.v('a'), 'Lead De Prueba', true, p_phone_e164 => '+525511112222')).id::text, true);
select pg_temp.logout();
select set_config('qa.today', (now() at time zone 'America/Mexico_City')::date::text, true);

select set_config('qa.branch', (select id::text from public.branches where tenant_id = pg_temp.v('a')), true);
create function pg_temp.act(k text, p_sql text) returns void language plpgsql as $$
begin
  perform pg_temp.login_as(k);
  execute p_sql;
  perform pg_temp.logout();
end $$;
create function pg_temp.bad(k text, p_sql text, p_state text, p_msg text) returns void language plpgsql as $$
begin
  perform pg_temp.login_as(k);
  perform pg_temp.expect_error(p_sql, p_state, p_msg);
  perform pg_temp.logout();
end $$;
-- Dentro de p_min minutos (a minuto cerrado, como exige la base).
create function pg_temp.m(p_min int) returns timestamptz language sql stable as $$ select date_trunc('minute', now()) + make_interval(mins => p_min) $$;
-- El lunes que viene (la agenda de prueba abre de lunes a viernes).
create function pg_temp.mon(p_hhmm text) returns timestamptz language sql stable as $$
  select ((date_trunc('week', now() at time zone 'America/Mexico_City')::date + 7)::text || ' ' || p_hhmm)::timestamp at time zone 'America/Mexico_City' $$;
-- El recordatorio se eligió hace rato.
create function pg_temp.long_ago() returns void language sql as $$
  update public.appointments set remind_set_at = now() - interval '2 days' where tenant_id = pg_temp.v('a');
  update public.calendar_events set remind_set_at = now() - interval '2 days' where tenant_id = pg_temp.v('a') $$;
create function pg_temp.move_appt(k text, p_min int) returns void language sql as $$
  update public.appointments set starts_at = pg_temp.m(p_min), ends_at = pg_temp.m(p_min + 30) where id = pg_temp.v(k);
  select pg_temp.long_ago() $$;
create function pg_temp.move_event(k text, p_min int) returns void language sql as $$
  update public.calendar_events set starts_at = pg_temp.m(p_min), ends_at = pg_temp.m(p_min + 30) where id = pg_temp.v(k);
  select pg_temp.long_ago() $$;
-- Recordatorios de la agenda que ve cada quien.
create function pg_temp.rem(k text) returns text language sql as $$
  select coalesce(string_agg(i ->> 'kind', ',' order by i ->> 'kind'), '') from jsonb_array_elements(pg_temp.notes(k) -> 'items') i
  where i ->> 'kind' in ('appointment_reminder', 'event_reminder') $$;
create function pg_temp.rems() returns text language sql as $$
  select concat_ws('|', pg_temp.rem('owner_a'), pg_temp.rem('reception_a'), pg_temp.rem('doctor_a'), pg_temp.rem('doctor2_a')) $$;
create function pg_temp.first_rem(k text, p_kind text) returns jsonb language sql as $$
  select i from jsonb_array_elements(pg_temp.notes(k) -> 'items') i where i ->> 'kind' = p_kind limit 1 $$;
create function pg_temp.set_a(k text, p_min text) returns text language sql stable as $$
  select format('select public.set_appointment_reminder(%L, %s)', pg_temp.v(k), p_min) $$;
create function pg_temp.set_e(k text, p_min text, p_scope text default 'one') returns text language sql stable as $$
  select format('select public.set_event_reminder(%L, %s, %L)', pg_temp.v(k), p_min, p_scope) $$;

select pg_temp.login_as('owner_a');
select public.set_branch_hours(pg_temp.v('branch'),
  '{"mon":[["09:00","14:00"]],"tue":[["09:00","14:00"]],"wed":[["09:00","14:00"]],"thu":[["09:00","14:00"]],"fri":[["09:00","14:00"]]}');
select set_config('qa.c1', (public.create_chair(pg_temp.v('branch'), 'Sillón 1')).id::text, true);
select pg_temp.login_as('reception_a');
select set_config('qa.x1', (public.create_appointment(pg_temp.v('p1'), pg_temp.v('d1'), pg_temp.v('branch'), pg_temp.v('c1'),
  pg_temp.mon('10:00'), pg_temp.mon('10:30'), 'tratamiento')).id::text, true);
select pg_temp.login_as('doctor2_a');
select set_config('qa.e2', public.create_event(pg_temp.v('branch'), 'Comida', pg_temp.mon('13:00'), pg_temp.mon('14:00')) ->> 'id', true);
select pg_temp.logout();

-- ------------------------------------------------------------------ elegir ----
select pg_temp.assert_true((select remind_minutes is null from public.appointments where id = pg_temp.v('x1'))
  and (select remind_minutes is null from public.calendar_events where id = pg_temp.v('e2')), 'por omisión, sin recordatorio');
select pg_temp.bad('owner_b', pg_temp.set_a('x1', '30'), 'P0002', 'otra clínica no ve la cita');
select pg_temp.bad('super', pg_temp.set_a('x1', '30'), 'P0002', 'el superadmin tampoco');
select pg_temp.bad('doctor2_a', pg_temp.set_a('x1', '30'), 'P0002', 'ni otro doctor');
select pg_temp.bad('owner_b', pg_temp.set_e('e2', '30'), 'P0002', 'otra clínica no ve el evento');
select pg_temp.bad('super', pg_temp.set_e('e2', '30'), 'P0002', 'el superadmin tampoco ve el evento');
select pg_temp.bad('reception_a', pg_temp.set_e('e2', '30'), 'P0002', 'recepción no cambia el evento personal de un doctor');
select pg_temp.bad('reception_a', pg_temp.set_a('x1', '-1'), '22023', 'nada de después de la cita');
select pg_temp.bad('reception_a', pg_temp.set_a('x1', '43201'), '22023', 'hasta 30 días');
select pg_temp.bad('doctor2_a', pg_temp.set_e('e2', '43201'), '22023', 'hasta 30 días en el evento');
select pg_temp.bad('doctor2_a', pg_temp.set_e('e2', '10', 'series'), '22023', 'un evento suelto no tiene serie');
select pg_temp.act('reception_a', pg_temp.set_a('x1', '45'));
select pg_temp.assert_true((select remind_minutes = 45 from public.appointments where id = pg_temp.v('x1')), 'acepta un tiempo personalizado');
select pg_temp.assert_true((select count(*) = 1 from public.audit_logs where tenant_id = pg_temp.v('a') and action = 'appointment.reminder' and details = '{"set": true}'), 'auditoría sin datos del paciente');

-- -------------------------------------------------------------------- cita ----
select pg_temp.assert_true(pg_temp.rems() = '|||', 'antes de su momento no llega nada');
select pg_temp.move_appt('x1', 44);
select pg_temp.assert_true(pg_temp.rems() = '|appointment_reminder|appointment_reminder|', 'al doctor y a quien la agendó, a nadie más');
select pg_temp.rems();
select pg_temp.assert_true((select count(*) = 2 from public.notifications where appointment_id = pg_temp.v('x1') and kind = 'appointment_reminder'), 'una sola vez a cada quien');
select pg_temp.assert_true((select i ->> 'patient_name' = 'Paciente Del Uno' and i ->> 'appointment_id' = pg_temp.v('x1')::text and i ->> 'branch_tz' = 'America/Mexico_City'
  and i ->> 'appointment_doctor' = 'QA doctor_a' and (i ->> 'appointment_starts_at')::timestamptz = pg_temp.m(44)
  from pg_temp.first_rem('reception_a', 'appointment_reminder') i), 'con paciente, hora y doctor');
select pg_temp.assert_true(pg_temp.first_rem('doctor_a', 'appointment_reminder') ->> 'appointment_doctor' is null, 'al doctor no se le repite su nombre');

-- Cambiar la hora quita el aviso (aunque ya se haya abierto) y vuelve a contar.
update public.notifications set opened_at = now() where appointment_id = pg_temp.v('x1');
update public.appointments set starts_at = pg_temp.m(120), ends_at = pg_temp.m(150) where id = pg_temp.v('x1');
select pg_temp.assert_true((select count(*) = 0 from public.notifications where appointment_id = pg_temp.v('x1') and kind = 'appointment_reminder') and pg_temp.rems() = '|||', 'al moverla se quita');
select pg_temp.move_appt('x1', 40);
select pg_temp.assert_true(pg_temp.rem('doctor_a') = 'appointment_reminder', 'y vuelve a llegar a la nueva hora');
-- Cambiar la nota no lo toca.
update public.appointments set notes = 'Prueba' where id = pg_temp.v('x1');
select pg_temp.assert_true((select count(*) = 1 from public.notifications where appointment_id = pg_temp.v('x1') and kind = 'appointment_reminder'), 'editar otra cosa no lo quita');
-- Si el momento ya había pasado al elegirlo, no llega.
select pg_temp.act('reception_a', pg_temp.set_a('x1', '60'));
select pg_temp.assert_true(pg_temp.rems() = '|||', 'no avisa si el momento ya había pasado');
-- A la hora de la cita.
select pg_temp.act('doctor_a', pg_temp.set_a('x1', '0'));
select pg_temp.move_appt('x1', 1);
select pg_temp.assert_true(pg_temp.rems() = '|||', 'a la hora: todavía no');
select pg_temp.move_appt('x1', 0);
select pg_temp.assert_true(pg_temp.rem('doctor_a') = 'appointment_reminder', 'a la hora: ya');
-- Ya terminó.
select pg_temp.move_appt('x1', -30);
select pg_temp.assert_true(pg_temp.rems() = '|||', 'si ya terminó, no');
-- Cambio de doctor: le llega al nuevo y al anterior no.
select pg_temp.act('reception_a', pg_temp.set_a('x1', '45'));
select pg_temp.move_appt('x1', 30);
select pg_temp.rems();
update public.appointments set doctor_id = pg_temp.v('d2') where id = pg_temp.v('x1');
select pg_temp.long_ago();
select pg_temp.assert_true(pg_temp.rems() = '|appointment_reminder||appointment_reminder', 'si cambia el doctor, le llega al nuevo');
-- Cancelada: se va y no vuelve.
select pg_temp.act('reception_a', format('select public.set_appointment_status(%L, %L)', pg_temp.v('x1'), 'cancelada'));
select pg_temp.assert_true(pg_temp.rems() = '|||', 'cancelada no avisa');
select pg_temp.bad('reception_a', pg_temp.set_a('x1', '10'), '22023', 'una cita cancelada no se edita');

-- Valoración de un lead, agendada por el mismo doctor que atiende: un solo aviso.
select pg_temp.login_as('reception_a');
select set_config('qa.x2', (public.create_lead_appointment(pg_temp.v('l1'), pg_temp.v('d1'), pg_temp.v('branch'), pg_temp.v('c1'), pg_temp.mon('12:00'), pg_temp.mon('12:30'))).id::text, true);
select pg_temp.logout();
update public.appointments set created_by = pg_temp.uid('doctor_a') where id = pg_temp.v('x2');
select pg_temp.act('owner_a', pg_temp.set_a('x2', '1440'));
select pg_temp.move_appt('x2', 1439);
select pg_temp.assert_true(pg_temp.rems() = '||appointment_reminder|' and pg_temp.first_rem('doctor_a', 'appointment_reminder') ->> 'lead_name' = 'Lead De Prueba', 'si el doctor la agendó, uno solo y con el nombre del lead');
update public.appointments set status = 'cancelada' where id = pg_temp.v('x2');

-- ------------------------------------------------------------------ evento ----
select pg_temp.act('doctor2_a', pg_temp.set_e('e2', '10'));
select pg_temp.move_event('e2', 9);
select pg_temp.assert_true(pg_temp.rems() = '|||event_reminder', 'a quien se le aparta (la dueña lo ve, pero no le llega)');
select pg_temp.rems();
select pg_temp.assert_true((select count(*) = 1 from public.notifications where event_id = pg_temp.v('e2') and kind = 'event_reminder'), 'una sola vez');
select pg_temp.move_event('e2', -30);
select pg_temp.assert_true(pg_temp.rems() = '|||', 'si ya terminó, no');

-- Serie para todo el equipo: en uno o en todos.
select pg_temp.login_as('reception_a');
select set_config('qa.e3', public.create_event(pg_temp.v('branch'), 'Junta', pg_temp.mon('09:00'), pg_temp.mon('09:30'), p_for_team => true,
  p_repeat => 'weekly', p_repeat_until => (pg_temp.mon('09:00') at time zone 'America/Mexico_City')::date + 14) ->> 'id', true);
select pg_temp.logout();
select pg_temp.bad('doctor_a', pg_temp.set_e('e3', '10'), '42501', 'un doctor no cambia el del equipo');
select pg_temp.act('reception_a', pg_temp.set_e('e3', '10'));
select pg_temp.assert_true((select count(*) = 1 from public.calendar_events where tenant_id = pg_temp.v('a') and title = 'Junta' and remind_minutes = 10), 'solo este');
select pg_temp.act('reception_a', pg_temp.set_e('e3', '10', 'series'));
select pg_temp.assert_true((select count(*) = 3 from public.calendar_events where tenant_id = pg_temp.v('a') and title = 'Junta' and remind_minutes = 10), 'toda la serie');
select pg_temp.move_event('e3', 5);
select pg_temp.assert_true(pg_temp.rems() = 'event_reminder|event_reminder|event_reminder|event_reminder', 'a todo el equipo, también a quien lo creó');
select pg_temp.assert_true((select count(*) = 0 from public.notifications where tenant_id = pg_temp.v('b') and kind = 'event_reminder'), 'a otra clínica no');

-- «Todo el día» no lleva; pasar a todo el día lo quita.
update public.calendar_events set all_day = true where id = pg_temp.v('e3');
select pg_temp.assert_true((select remind_minutes is null from public.calendar_events where id = pg_temp.v('e3')) and pg_temp.rems() = '|||', 'al pasar a todo el día se quita');
select pg_temp.bad('reception_a', pg_temp.set_e('e3', '10'), '22023', 'todo el día no lleva recordatorio');

-- Clínica en solo lectura: no se cambia.
update public.tenants set status = 'suspended' where id = pg_temp.v('a');
select pg_temp.bad('doctor2_a', pg_temp.set_e('e2', '30'), '42501', 'en solo lectura no se cambia');
select pg_temp.bad('doctor_a', pg_temp.set_a('x2', '30'), '42501', 'ni el de la cita');
update public.tenants set status = 'active' where id = pg_temp.v('a');

-- --------------------------------------------------------------- al celular ----
select pg_temp.act('doctor2_a', format('select public.save_push_subscription(%L, %L, %L)', 'https://web.push.apple.com/qa-recuerda', repeat('B', 87), repeat('a', 22)));
update private.push_subscriptions set created_at = now() - interval '3 days' where user_id = pg_temp.uid('doctor2_a');
select pg_temp.act('doctor2_a', pg_temp.set_e('e2', '20'));
select pg_temp.move_event('e2', 15);
update public.appointments set status = 'programada', created_by = pg_temp.uid('reception_a'), remind_minutes = 45 where id = pg_temp.v('x1');
select pg_temp.move_appt('x1', 45);
select pg_temp.rems();
update public.notifications set pushed_at = now() where tenant_id = pg_temp.v('a') and kind not in ('appointment_reminder', 'event_reminder');
-- A las 23:00 de hoy (de noche), sin depender del reloj: los avisos se fechan a esa hora.
create function pg_temp.night() returns timestamptz language sql stable as $$ select (current_setting('qa.today') || ' 23:00')::timestamp at time zone 'America/Mexico_City' $$;
update public.notifications set created_at = pg_temp.night() where tenant_id = pg_temp.v('a') and kind in ('appointment_reminder', 'event_reminder');
create function pg_temp.claim(p_now timestamptz) returns jsonb language plpgsql as $$
declare j jsonb; s text := (select secret from private.push_config);
begin
  perform set_config('role', 'service_role', true);
  j := public.claim_push(s, p_now);
  perform set_config('role', 'none', true);
  return coalesce((select p -> 'items' from jsonb_array_elements(j) p
    where exists (select 1 from jsonb_array_elements(p -> 'targets') t where t ->> 'endpoint' = 'https://web.push.apple.com/qa-recuerda')), '[]'::jsonb);
end $$;
select set_config('qa.claim', pg_temp.claim(pg_temp.night() + interval '1 minute')::text, true);
select pg_temp.assert_true((select string_agg(i ->> 'kind', ',' order by i ->> 'kind') = 'appointment_reminder,event_reminder' from jsonb_array_elements(current_setting('qa.claim')::jsonb) i), 'suenan también de noche');
select pg_temp.assert_true((select i ->> 'patient_name' = 'Paciente Del Uno' and i ->> 'appointment_id' = pg_temp.v('x1')::text and i ->> 'branch_tz' is not null
  from jsonb_array_elements(current_setting('qa.claim')::jsonb) i where i ->> 'kind' = 'appointment_reminder'), 'al celular va con el nombre del paciente');
select pg_temp.assert_true(pg_temp.claim(pg_temp.night() + interval '2 minutes') = '[]'::jsonb, 'una sola vez');

select 'recordatorio en citas y eventos: todas las pruebas pasaron' as resultado;

rollback;
