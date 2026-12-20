-- =============================================================================
-- PRUEBAS · 20261220000100_appointment_notice (aviso de cita nueva al doctor, M8-D)
-- Local: `npm run test:db`. Dev: `npx supabase db query --remote --yes -f <este archivo>`.
-- Actores: owner_a, reception_a, doctor_a, doctor2_a, owner_b y super. Termina en ROLLBACK.
-- No depende del reloj: las citas son del lunes que viene.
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
select pg_temp.assert_true(not has_table_privilege('authenticated', 'public.notifications', 'INSERT')
  and not has_function_privilege('authenticated', 'private.notify_new_appointment()', 'EXECUTE'), 'nadie escribe avisos a mano');

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
select '00000000-0000-0000-0000-000000000000', pg_temp.uid(k), 'authenticated', 'authenticated', k || '.qa@example.test', '', now(),
  '{"provider":"email","providers":["email"]}', jsonb_build_object('full_name', 'QA ' || k), now(), now(), '', '', '', ''
from unnest(array['owner_a', 'reception_a', 'doctor_a', 'doctor2_a', 'owner_b', 'super']) as k;
insert into private.platform_admins (user_id, note) values (pg_temp.uid('super'), 'prueba cita nueva');

select pg_temp.login_as('owner_a');
select set_config('qa.a', (public.create_tenant('Clínica Cita Nueva A', 'clinic', 'qa-cita-nueva-a')).id::text, true);
select pg_temp.login_as('owner_b');
select set_config('qa.b', (public.create_tenant('Clínica Cita Nueva B', 'clinic', 'qa-cita-nueva-b')).id::text, true);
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
create function pg_temp.new_of(k text) returns int language sql as $$
  select count(*)::int from jsonb_array_elements(pg_temp.notes(k) -> 'items') i where i ->> 'kind' = 'appointment_new' $$;
-- dueña | recepción | doctor 1 | doctor 2
create function pg_temp.news() returns text language sql as $$
  select concat_ws('|', pg_temp.new_of('owner_a'), pg_temp.new_of('reception_a'), pg_temp.new_of('doctor_a'), pg_temp.new_of('doctor2_a')) $$;
create function pg_temp.first_new(k text) returns jsonb language sql as $$
  select i from jsonb_array_elements(pg_temp.notes(k) -> 'items') i where i ->> 'kind' = 'appointment_new' limit 1 $$;
-- Agenda como el actor y guarda el id.
create function pg_temp.book(k text, p_key text, p_doctor text, p_from text, p_to text) returns void language plpgsql as $$
begin
  perform pg_temp.login_as(k);
  perform set_config('qa.' || p_key, (public.create_appointment(pg_temp.v('p1'), pg_temp.v(p_doctor), pg_temp.v('branch'), pg_temp.v('c1'),
    pg_temp.mon(p_from), pg_temp.mon(p_to), 'tratamiento')).id::text, true);
  perform pg_temp.logout();
end $$;
create function pg_temp.edit(p_key text, p_doctor text, p_from text, p_to text) returns text language sql stable as $$
  select format('select public.update_appointment(%L, %L, %L, %L, %L, %L, %L)', pg_temp.v(p_key), pg_temp.v(p_doctor), pg_temp.v('branch'), pg_temp.v('c1'),
    pg_temp.mon(p_from), pg_temp.mon(p_to), 'tratamiento') $$;

select pg_temp.login_as('owner_a');
select public.set_branch_hours(pg_temp.v('branch'),
  '{"mon":[["09:00","14:00"]],"tue":[["09:00","14:00"]],"wed":[["09:00","14:00"]],"thu":[["09:00","14:00"]],"fri":[["09:00","14:00"]]}');
select set_config('qa.c1', (public.create_chair(pg_temp.v('branch'), 'Sillón 1')).id::text, true);
select pg_temp.logout();

-- ------------------------------------------------------------- cita nueva ----
select pg_temp.book('reception_a', 'x1', 'd1', '10:00', '10:30');
select pg_temp.assert_true(pg_temp.news() = '0|0|1|0', 'solo al doctor de la cita');
select pg_temp.assert_true((select i ->> 'patient_name' = 'Paciente Del Uno' and i ->> 'actor_name' = 'QA reception_a' and i ->> 'appointment_id' = pg_temp.v('x1')::text
  and (i ->> 'appointment_starts_at')::timestamptz = pg_temp.mon('10:00') and i ->> 'appointment_doctor' is null and i ->> 'branch_tz' = 'America/Mexico_City'
  from pg_temp.first_new('doctor_a') i), 'con quién la agendó, paciente y hora');
select pg_temp.assert_true((select count(*) = 0 from public.notifications where tenant_id = pg_temp.v('b') and kind = 'appointment_new'), 'a otra clínica no');
select pg_temp.bad('owner_b', format('select public.list_notifications(%L)', pg_temp.v('a')), '42501', 'otra clínica no lee los avisos');
select pg_temp.bad('super', format('select public.list_notifications(%L)', pg_temp.v('a')), '42501', 'el superadmin tampoco');

-- La que agenda el propio doctor no avisa (tampoco a la dueña que se agenda a sí misma).
select pg_temp.book('doctor_a', 'x2', 'd1', '11:00', '11:30');
select pg_temp.book('owner_a', 'x3', 'own', '12:00', '12:30');
select pg_temp.assert_true(pg_temp.news() = '0|0|1|0', 'lo que uno mismo agenda no avisa');

-- Moverla o editarla no repite el aviso.
select pg_temp.act('reception_a', pg_temp.edit('x1', 'd1', '10:30', '11:00'));
select pg_temp.assert_true((select count(*) = 1 from public.notifications where appointment_id = pg_temp.v('x1')), 'moverla no genera otro');
select pg_temp.assert_true((pg_temp.first_new('doctor_a') ->> 'appointment_starts_at')::timestamptz = pg_temp.mon('10:30'), 'el aviso dice la hora vigente');

-- Cambio de doctor: al nuevo sí, y el del anterior se quita. De regreso, vuelve a avisar.
select pg_temp.act('reception_a', pg_temp.edit('x1', 'd2', '10:30', '11:00'));
select pg_temp.assert_true(pg_temp.news() = '0|0|0|1', 'al pasarla a otro doctor le avisa a él');
select pg_temp.assert_true((select count(*) = 1 from public.notifications where appointment_id = pg_temp.v('x1')), 'el aviso del doctor anterior se quita');
select pg_temp.act('reception_a', pg_temp.edit('x1', 'd1', '10:30', '11:00'));
select pg_temp.assert_true(pg_temp.news() = '0|0|1|0', 'de regreso, vuelve a avisar');

-- Cancelada: se va.
select pg_temp.act('reception_a', format('select public.set_appointment_status(%L, %L)', pg_temp.v('x1'), 'cancelada'));
select pg_temp.assert_true(pg_temp.news() = '0|0|0|0', 'cancelada ya no se ve');

-- Valoración de un lead.
select pg_temp.login_as('reception_a');
select set_config('qa.x4', (public.create_lead_appointment(pg_temp.v('l1'), pg_temp.v('d2'), pg_temp.v('branch'), pg_temp.v('c1'), pg_temp.mon('13:00'), pg_temp.mon('13:30'))).id::text, true);
select pg_temp.logout();
select pg_temp.assert_true(pg_temp.news() = '0|0|0|1' and pg_temp.first_new('doctor2_a') ->> 'lead_name' = 'Lead De Prueba', 'la valoración de un lead también avisa');

-- Una cita que ya empezó, o con el doctor inactivo, no avisa.
update public.appointments set starts_at = pg_temp.m(-10), ends_at = pg_temp.m(20) where id = pg_temp.v('x4');
select pg_temp.login_as('reception_a');
select set_config('role', 'none', true);
update public.appointments set doctor_id = pg_temp.v('d1') where id = pg_temp.v('x4');
select pg_temp.logout();
select pg_temp.assert_true((select count(*) = 0 from public.notifications where appointment_id = pg_temp.v('x4')), 'si ya empezó, no');

-- --------------------------------------------------------------- al celular ----
select pg_temp.act('doctor_a', format('select public.save_push_subscription(%L, %L, %L)', 'https://web.push.apple.com/qa-cita-nueva', repeat('B', 87), repeat('a', 22)));
update private.push_subscriptions set created_at = now() - interval '3 days' where user_id = pg_temp.uid('doctor_a');
select pg_temp.book('reception_a', 'x5', 'd1', '09:00', '09:30');
create function pg_temp.at(p_day int, p_hhmm text) returns timestamptz language sql stable as $$ select ((current_setting('qa.today')::date + p_day)::text || ' ' || p_hhmm)::timestamp at time zone 'America/Mexico_City' $$;
update public.notifications set created_at = pg_temp.at(0, '22:00') where appointment_id = pg_temp.v('x5');
create function pg_temp.claim(p_now timestamptz) returns jsonb language plpgsql as $$
declare j jsonb; s text := (select secret from private.push_config);
begin
  perform set_config('role', 'service_role', true);
  j := public.claim_push(s, p_now);
  perform set_config('role', 'none', true);
  return coalesce((select p -> 'items' from jsonb_array_elements(j) p
    where exists (select 1 from jsonb_array_elements(p -> 'targets') t where t ->> 'endpoint' = 'https://web.push.apple.com/qa-cita-nueva')), '[]'::jsonb);
end $$;
select pg_temp.assert_true(pg_temp.claim(pg_temp.at(0, '22:01')) = '[]'::jsonb, 'de noche no suena');
select set_config('qa.claim', pg_temp.claim(pg_temp.at(1, '07:01'))::text, true);
select pg_temp.assert_true((select count(*) = 1 and bool_and(i ->> 'kind' = 'appointment_new' and i ->> 'patient_name' = 'Paciente Del Uno' and i ->> 'actor_name' = 'QA reception_a')
  from jsonb_array_elements(current_setting('qa.claim')::jsonb) i), 'llega en la mañana, con paciente y quién la agendó');

select 'aviso de cita nueva al doctor: todas las pruebas pasaron' as resultado;

rollback;
