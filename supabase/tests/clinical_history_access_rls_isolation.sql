-- =============================================================================
-- PRUEBAS · 20261130000200_clinical_history_access (agenda, versiones y ARCO, HC-A2)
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
    when 'owner_a' then 'c1' when 'reception_a' then 'c2' when 'doctor_a' then 'c3' when 'doctor2_a' then 'c4'
    when 'owner_b' then 'c5' when 'super' then 'c6' end)::uuid;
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

create function pg_temp.v(k text) returns uuid language sql stable as $$ select current_setting('hx.' || k)::uuid $$;
-- Pacientes con aviso en la agenda, vistos por un actor.
create function pg_temp.flags(k text) returns int language plpgsql as $$
declare n int;
begin
  perform pg_temp.login_as(k);
  select count(*) into n from public.appointment_alert_flags(array[pg_temp.v('p1'), pg_temp.v('p2'), pg_temp.v('p3')]);
  perform pg_temp.logout();
  return n;
end $$;
create function pg_temp.logs(p text, a text) returns int language sql stable as $$
  select count(*)::int from public.patient_access_log where patient_id = pg_temp.v(p) and action = a
$$;

-- ---------------------------------------------------------------- entorno ----
select pg_temp.assert_true(
  not has_function_privilege('anon', 'public.appointment_alert_flags(uuid[])', 'EXECUTE')
  and not has_function_privilege('anon', 'public.clinical_history_version(uuid,integer)', 'EXECUTE')
  and has_function_privilege('authenticated', 'public.clinical_history_version(uuid,integer)', 'EXECUTE')
  and not has_table_privilege('authenticated', 'public.clinical_history_versions', 'SELECT'),
  'versiones y avisos solo por RPC');

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
select '00000000-0000-0000-0000-000000000000', pg_temp.uid(k), 'authenticated', 'authenticated', k || '.hx@example.test', '', now(),
  '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''
from unnest(array['owner_a', 'reception_a', 'doctor_a', 'doctor2_a', 'owner_b', 'super']) as k;
insert into private.platform_admins (user_id, note) values (pg_temp.uid('super'), 'prueba historia HC-A2');

select pg_temp.login_as('owner_a');
select set_config('hx.a', (public.create_tenant('Clínica Alertas A', 'clinic', 'hx-test-a')).id::text, true);
select pg_temp.login_as('owner_b');
select set_config('hx.b', (public.create_tenant('Clínica Alertas B', 'clinic', 'hx-test-b')).id::text, true);
select pg_temp.logout();
insert into public.memberships (tenant_id, user_id, role) values
  (pg_temp.v('a'), pg_temp.uid('reception_a'), 'reception'),
  (pg_temp.v('a'), pg_temp.uid('doctor_a'), 'doctor'),
  (pg_temp.v('a'), pg_temp.uid('doctor2_a'), 'doctor_collab');
select set_config('hx.d1', (select id::text from public.memberships where user_id = pg_temp.uid('doctor_a')), true);
select set_config('hx.d2', (select id::text from public.memberships where user_id = pg_temp.uid('doctor2_a')), true);

select pg_temp.login_as('reception_a');
select set_config('hx.p1', (public.create_patient(pg_temp.v('a'), 'Paciente Alertas Uno', 'papel', p_birth_date => '1990-05-01', p_phone_e164 => '+525511110000', p_primary_doctor => pg_temp.v('d1'))).id::text, true);
select set_config('hx.p2', (public.create_patient(pg_temp.v('a'), 'Paciente Sin Historia', 'papel', p_primary_doctor => pg_temp.v('d1'))).id::text, true);
select set_config('hx.p3', (public.create_patient(pg_temp.v('a'), 'Paciente Del Colaborador', 'papel', p_primary_doctor => pg_temp.v('d2'))).id::text, true);
select public.set_patient_identity(pg_temp.v('p1'), p_sex => 'femenino', p_curp => 'GOML900501MDFRRS09');
-- p1: precaptura con alergia; p3: embarazo.
select public.save_clinical_history(pg_temp.v('p1'), jsonb_build_object('motivo', jsonb_build_object('texto', 'Dolor'),
  'farmacos', jsonb_build_object('anticoagulantes', false, 'anestesia', jsonb_build_object('si', false),
    'alergias', jsonb_build_array(jsonb_build_object('a_que', 'Penicilina')))));
select public.save_clinical_history(pg_temp.v('p3'), jsonb_build_object('gineco', jsonb_build_object('embarazo', true, 'semanas', 20)));
select pg_temp.login_as('doctor_a');
select public.validate_clinical_history(pg_temp.v('p1'));
select pg_temp.logout();

-- ------------------------------------------------------------ aviso agenda ----
select set_config('hx.before', pg_temp.logs('p1', 'alerts_view')::text, true);
select pg_temp.assert_true(pg_temp.flags('reception_a') = 2, 'recepción ve el aviso de los pacientes con alertas (no de los que no tienen)');
select pg_temp.assert_true(pg_temp.flags('doctor_a') = 1, 'el doctor solo ve el aviso de sus pacientes');
select pg_temp.assert_true(pg_temp.flags('owner_b') = 0, 'otra clínica no ve avisos');
select pg_temp.assert_true(pg_temp.flags('super') = 0, 'el superadmin no ve avisos');
select pg_temp.assert_true(pg_temp.logs('p1', 'alerts_view') = current_setting('hx.before')::int, 'el aviso corto no se registra');
select pg_temp.login_as('reception_a');
select pg_temp.expect_error($$select count(*) from public.appointment_alert_flags(array(select gen_random_uuid() from generate_series(1, 301)))$$,
  '22023', 'hasta 300 pacientes por consulta');
select pg_temp.assert_true((select validated from public.appointment_alert_flags(array[pg_temp.v('p1')])), 'el aviso dice si está validada');

-- ------------------------------------------------------- detalle y bitácora ----
select pg_temp.assert_true((public.patient_alerts(pg_temp.v('p1')) -> 'alerts') @> '[{"label":"Alergia: Penicilina"}]'::jsonb, 'detalle en la cita');
select pg_temp.assert_true(public.patient_alerts(pg_temp.v('p2')) -> 'alerts' = '[]'::jsonb, 'sin historia, sin alertas');
select pg_temp.logout();
select pg_temp.assert_true(pg_temp.logs('p1', 'alerts_view') = current_setting('hx.before')::int + 1, 'ver el detalle queda en la bitácora');
select pg_temp.assert_true(pg_temp.logs('p2', 'alerts_view') = 0, 'sin alertas no se registra nada');

-- ------------------------------------------------------------ versiones ----
select pg_temp.login_as('reception_a');
select pg_temp.assert_true(
  (select jsonb_array_length(h -> 'history') = 2 and (h -> 'history' -> 0 ->> 'version')::int = 2
     and h -> 'history' -> 0 ->> 'validated_by' is not null and h -> 'history' -> 1 ->> 'validated_at' is null
     and not (h -> 'history' -> 0) ? 'content'
   from (select public.clinical_history(pg_temp.v('p1')) as h) x),
  'lista de versiones, de la más nueva a la más vieja, sin contenido');
select pg_temp.logout();
select set_config('hx.views', pg_temp.logs('p1', 'history_view')::text, true);
select pg_temp.login_as('reception_a');
select pg_temp.assert_true((select (v ->> 'version')::int = 1 and v ->> 'validated_at' is null
  and v -> 'content' -> 'motivo' ->> 'texto' = 'Dolor' from (select public.clinical_history_version(pg_temp.v('p1'), 1) as v) x),
  'recepción abre una versión anterior');
select pg_temp.expect_error(format($$select public.clinical_history_version(%L, 99)$$, pg_temp.v('p1')), 'P0002', 'versión que no existe');
select pg_temp.logout();
select pg_temp.assert_true(pg_temp.logs('p1', 'history_view') = current_setting('hx.views')::int + 1, 'abrir una versión queda en la bitácora');
select pg_temp.login_as('doctor2_a');
select pg_temp.expect_error(format($$select public.clinical_history_version(%L, 1)$$, pg_temp.v('p1')), 'P0002', 'otro doctor no ve versiones ajenas');
select pg_temp.expect_error(format($$select public.patient_alerts(%L)$$, pg_temp.v('p1')), 'P0002', 'ni sus alertas');
select pg_temp.login_as('super');
select pg_temp.expect_error(format($$select public.clinical_history_version(%L, 1)$$, pg_temp.v('p1')), 'P0002', 'el superadmin no ve versiones');
select pg_temp.login_as('owner_b');
select pg_temp.expect_error(format($$select public.clinical_history_version(%L, 1)$$, pg_temp.v('p1')), 'P0002', 'otra clínica no ve versiones');
select pg_temp.logout();

-- ---------------------------------------------------------------- ARCO ----
select pg_temp.login_as('owner_a');
select pg_temp.assert_true(
  (select (e -> 'patient' ->> 'record_number')::int = 1 and e -> 'patient' ->> 'sex' = 'femenino' and e -> 'patient' ->> 'curp' = 'GOML900501MDFRRS09'
     and jsonb_array_length(e -> 'clinical_history') = 2
     and e -> 'clinical_history' -> 0 -> 'alerts' = '["Alergia: Penicilina"]'::jsonb
     and e -> 'clinical_history' -> 1 ->> 'validated_by' is not null
     and e -> 'clinical_history' -> 0 -> 'content' -> 'motivo' ->> 'texto' = 'Dolor'
   from (select public.export_patient_data(pg_temp.v('p1')) as e) x),
  'la exportación ARCO trae identificación y todas las versiones');
select pg_temp.login_as('reception_a');
select pg_temp.expect_error(format($$select public.export_patient_data(%L)$$, pg_temp.v('p1')), 'P0002', 'recepción no exporta');
select pg_temp.logout();

select 'historia HC-A2: todas las pruebas pasaron' as resultado;
rollback;
