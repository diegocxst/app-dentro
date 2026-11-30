-- =============================================================================
-- PRUEBAS · 20261130000100_clinical_history (identificación y antecedentes, HC-A1)
-- Local: `npm run test:db`. Dev: `npx supabase db query --remote --yes -f <este archivo>`.
-- Actores: owner_a, reception_a, doctor_a, doctor2_a, owner_b y super (+ intern_a para el
-- pasante). Termina en ROLLBACK.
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
    when 'owner_b' then 'b5' when 'super' then 'b6' when 'intern_a' then 'b7' end)::uuid;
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

create function pg_temp.v(k text) returns uuid language sql stable as $$ select current_setting('hc.' || k)::uuid $$;
-- Antecedentes de prueba: alergia a penicilina, anticoagulantes y diabetes.
create function pg_temp.content(p_motivo text default 'Dolor en muela') returns jsonb language sql immutable as $$
  select jsonb_build_object(
    'motivo', jsonb_build_object('texto', p_motivo, 'dolor', true),
    'patologicos', jsonb_build_object('diabetes', true, 'hipertension', false),
    'farmacos', jsonb_build_object('anticoagulantes', true, 'anestesia', jsonb_build_object('si', false),
      'alergias', jsonb_build_array(jsonb_build_object('tipo', 'medicamento', 'a_que', 'Penicilina', 'reaccion', 'ronchas'))))
$$;
create function pg_temp.hist(k text, p text) returns jsonb language plpgsql as $$
declare r jsonb;
begin
  perform pg_temp.login_as(k);
  r := public.clinical_history(pg_temp.v(p));
  perform pg_temp.logout();
  return r;
end $$;

-- ---------------------------------------------------------------- entorno ----
select pg_temp.assert_true(
  not has_table_privilege('authenticated', 'public.clinical_history_versions', 'SELECT')
  and not has_table_privilege('authenticated', 'public.clinical_history_versions', 'INSERT')
  and not has_table_privilege('anon', 'public.clinical_history_versions', 'SELECT')
  and not has_function_privilege('anon', 'public.clinical_history(uuid)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.save_clinical_history(uuid,jsonb,boolean)', 'EXECUTE')
  and has_function_privilege('authenticated', 'public.save_clinical_history(uuid,jsonb,boolean)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'private.history_alerts(jsonb)', 'EXECUTE'),
  'la historia solo se lee y se escribe por RPC');

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
select '00000000-0000-0000-0000-000000000000', pg_temp.uid(k), 'authenticated', 'authenticated', k || '.hc@example.test', '', now(),
  '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''
from unnest(array['owner_a', 'reception_a', 'doctor_a', 'doctor2_a', 'owner_b', 'super', 'intern_a']) as k;
insert into private.platform_admins (user_id, note) values (pg_temp.uid('super'), 'prueba historia clínica');

select pg_temp.login_as('owner_a');
select set_config('hc.a', (public.create_tenant('Clínica Historia A', 'clinic', 'hc-test-a')).id::text, true);
select pg_temp.login_as('owner_b');
select set_config('hc.b', (public.create_tenant('Clínica Historia B', 'clinic', 'hc-test-b')).id::text, true);
select pg_temp.logout();
insert into public.memberships (tenant_id, user_id, role) values
  (pg_temp.v('a'), pg_temp.uid('reception_a'), 'reception'),
  (pg_temp.v('a'), pg_temp.uid('doctor_a'), 'doctor'),
  (pg_temp.v('a'), pg_temp.uid('doctor2_a'), 'doctor_collab'),
  (pg_temp.v('a'), pg_temp.uid('intern_a'), 'doctor_intern');
select set_config('hc.d1', (select id::text from public.memberships where user_id = pg_temp.uid('doctor_a')), true);
select set_config('hc.in', (select id::text from public.memberships where user_id = pg_temp.uid('intern_a')), true);

select pg_temp.login_as('reception_a');
select set_config('hc.p1', (public.create_patient(pg_temp.v('a'), 'Paciente Historia Adulto', 'papel', p_birth_date => '1990-05-01', p_primary_doctor => pg_temp.v('d1'))).id::text, true);
select set_config('hc.p2', (public.create_patient(pg_temp.v('a'), 'Paciente Historia Menor', 'papel', p_birth_date => (current_date - interval '9 years')::date, p_primary_doctor => pg_temp.v('d1'))).id::text, true);
select set_config('hc.p3', (public.create_patient(pg_temp.v('a'), 'Paciente Historia Pasante', 'papel', p_primary_doctor => pg_temp.v('in'))).id::text, true);
select pg_temp.login_as('owner_b');
select set_config('hc.pb', (public.create_patient(pg_temp.v('b'), 'Paciente Historia B', 'papel')).id::text, true);
select pg_temp.logout();

-- ------------------------------------------------------------- expediente ----
select pg_temp.assert_true(
  (select array_agg(record_number order by record_number) = array[1, 2, 3] from public.patients where tenant_id = pg_temp.v('a'))
  and (select record_number = 1 from public.patients where id = pg_temp.v('pb'))
  and (select record_seq = 3 from public.tenants where id = pg_temp.v('a')),
  'n.º de expediente automático y por clínica');

-- ---------------------------------------------------------- identificación ----
select pg_temp.login_as('reception_a');
select public.set_patient_identity(pg_temp.v('p1'), p_sex => 'femenino', p_curp => 'goml900501mdfrrs09', p_occupation => 'Contadora');
select pg_temp.expect_error(format($$select public.set_patient_identity(%L, p_curp => 'NO-ES-CURP')$$, pg_temp.v('p1')), '23514', 'CURP inválida');
select pg_temp.expect_error(format($$select public.set_patient_identity(%L, p_sex => 'masculino')$$, pg_temp.v('p2')), '22023', 'menor de edad sin tutor');
select public.set_patient_identity(pg_temp.v('p2'), p_sex => 'masculino', p_guardian_name => 'Madre Prueba', p_guardian_relationship => 'Madre', p_guardian_phone => '+525511112222');
select pg_temp.logout();
select pg_temp.assert_true((select sex = 'femenino' and curp = 'GOML900501MDFRRS09' from public.patients where id = pg_temp.v('p1')), 'la CURP se guarda en mayúsculas');

-- ------------------------------------------------------------- precaptura ----
select pg_temp.login_as('reception_a');
select pg_temp.expect_error(format($$select public.save_clinical_history(%L, %L::jsonb, true)$$, pg_temp.v('p1'), pg_temp.content()), '42501', 'recepción no valida');
select public.save_clinical_history(pg_temp.v('p1'), pg_temp.content());
select pg_temp.expect_error(format($$select public.save_clinical_history(%L, '{"otra":{}}'::jsonb)$$, pg_temp.v('p1')), '22023', 'sección desconocida');
select pg_temp.expect_error(format($$select public.save_clinical_history(%L, '[]'::jsonb)$$, pg_temp.v('p1')), '22023', 'el contenido es un objeto');
select pg_temp.expect_error(format($$select public.save_clinical_history(%L, %L::jsonb)$$, pg_temp.v('p1'),
  jsonb_build_object('motivo', jsonb_build_object('texto', repeat('x', 70000)))), '22023', 'hasta 64 KB');
select pg_temp.logout();

select pg_temp.assert_true(
  (select (h ->> 'version')::int = 1 and h ->> 'validated_at' is null and (h ->> 'can_validate')::boolean
     and h -> 'alerts' @> '[{"kind":"alergia","label":"Alergia: Penicilina (ronchas)"},{"kind":"anticoagulante"},{"kind":"diabetes"}]'::jsonb
     and not h -> 'alerts' @> '[{"kind":"anestesia"}]'::jsonb
   from (select pg_temp.hist('doctor_a', 'p1') as h) x),
  'el doctor ve la precaptura sin validar y sus alertas');
select pg_temp.assert_true((select not (pg_temp.hist('reception_a', 'p1') ->> 'can_validate')::boolean), 'recepción no ve «Validar»');

select pg_temp.login_as('reception_a');
select pg_temp.assert_true((select jsonb_array_length(public.patient_alerts(pg_temp.v('p1')) -> 'alerts') = 3
  and not (public.patient_alerts(pg_temp.v('p1')) ->> 'validated')::boolean), 'recepción ve las alertas con detalle (sin validar)');
select pg_temp.logout();

-- ---------------------------------------------------------------- validar ----
select pg_temp.login_as('doctor_a');
select pg_temp.expect_error(format($$select public.validate_clinical_history(%L)$$, pg_temp.v('p1')), '22023', 'sin teléfono no se valida');
select pg_temp.logout();
select pg_temp.login_as('reception_a');
select public.update_patient(pg_temp.v('p1'), p_phone_e164 => '+525533334444');
select pg_temp.logout();
select pg_temp.login_as('doctor_a');
select public.validate_clinical_history(pg_temp.v('p1'));
select pg_temp.expect_error(format($$select public.validate_clinical_history(%L)$$, pg_temp.v('p1')), '22023', 'ya validada');
select pg_temp.expect_error(format($$select public.save_clinical_history(%L, %L::jsonb, true)$$, pg_temp.v('p1'),
  jsonb_build_object('motivo', jsonb_build_object('texto', 'Revisión'), 'farmacos', jsonb_build_object('anticoagulantes', false))), '22023',
  'para validar se exige responder anestésicos');
select pg_temp.logout();
select pg_temp.assert_true(
  (select (h ->> 'version')::int = 2 and (h ->> 'versions')::int = 2 and h ->> 'validated_at' is not null
     and h ->> 'validated_by' is not null and h ->> 'captured_by' is not null from (select pg_temp.hist('owner_a', 'p1') as h) x),
  'validar crea una versión nueva, firmada por el doctor');

-- Menor: la dueña valida si está completo (con tutor).
select pg_temp.login_as('owner_a');
select public.update_patient(pg_temp.v('p2'), p_phone_e164 => '+525544445555');
select public.save_clinical_history(pg_temp.v('p2'), jsonb_build_object('motivo', jsonb_build_object('texto', 'Revisión'),
  'farmacos', jsonb_build_object('anticoagulantes', false, 'anestesia', jsonb_build_object('si', false))), true);
select pg_temp.logout();
select pg_temp.assert_true((select pg_temp.hist('doctor_a', 'p2') ->> 'validated_at' is not null), 'la dueña valida');

-- Pasante: captura, no valida.
select pg_temp.login_as('intern_a');
select pg_temp.expect_error(format($$select public.save_clinical_history(%L, %L::jsonb, true)$$, pg_temp.v('p3'), pg_temp.content()), '42501', 'el pasante no valida');
select public.save_clinical_history(pg_temp.v('p3'), jsonb_build_object('gineco', jsonb_build_object('embarazo', true, 'semanas', 12)));
select pg_temp.assert_true((select public.patient_alerts(pg_temp.v('p3')) -> 'alerts' @> '[{"kind":"embarazo","label":"Embarazo (12 semanas)"}]'::jsonb), 'alerta de embarazo con semanas');
select pg_temp.logout();

-- ------------------------------------------------------------------ RLS ----
select pg_temp.login_as('doctor2_a');
select pg_temp.expect_error(format($$select public.clinical_history(%L)$$, pg_temp.v('p1')), 'P0002', 'otro doctor no ve la historia ajena');
select pg_temp.expect_error(format($$select public.save_clinical_history(%L, '{}'::jsonb)$$, pg_temp.v('p1')), 'P0002', 'ni la escribe');
select pg_temp.expect_error(format($$select public.patient_alerts(%L)$$, pg_temp.v('p1')), 'P0002', 'ni sus alertas');
select pg_temp.login_as('owner_b');
select pg_temp.expect_error(format($$select public.clinical_history(%L)$$, pg_temp.v('p1')), 'P0002', 'otra clínica no la ve');
select pg_temp.expect_error(format($$select public.set_patient_identity(%L, p_sex => 'masculino')$$, pg_temp.v('p1')), 'P0002', 'ni edita su identificación');
select pg_temp.login_as('super');
select pg_temp.expect_error(format($$select public.clinical_history(%L)$$, pg_temp.v('p1')), 'P0002', 'el superadmin no ve datos clínicos');
select pg_temp.logout();

-- -------------------------------------------------------------- defensas ----
select pg_temp.expect_error(format($$update public.clinical_history_versions set content = '{}'::jsonb where patient_id = %L$$, pg_temp.v('p1')),
  '42501', 'una versión no se modifica (ni como dueño de la base)');
select pg_temp.expect_error(format($$delete from public.clinical_history_versions where patient_id = %L$$, pg_temp.v('p1')),
  '42501', 'ni se borra');

-- ------------------------------------------------------ bitácora y auditoría ----
select pg_temp.assert_true(
  (select count(*) filter (where action = 'history_view') >= 3 and count(*) filter (where action = 'history_update') = 2
   from public.patient_access_log where patient_id = pg_temp.v('p1')),
  'cada lectura y guardado queda en la bitácora del paciente');
select pg_temp.assert_true(
  (select count(*) >= 4 and bool_and(details - 'version' - 'validated' = '{}'::jsonb) from public.audit_logs where action = 'clinical_history.saved'),
  'auditoría sin contenido clínico');

select 'historia clínica: todas las pruebas pasaron' as resultado;
rollback;
