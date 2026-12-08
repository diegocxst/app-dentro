-- =============================================================================
-- PRUEBAS · 20261208000200_clinical_exam (exploración y diagnóstico, HC-B1)
-- Local: `npm run test:db`. Dev: `npx supabase db query --remote --yes -f <este archivo>`.
-- Actores: owner_a, reception_a, doctor_a, doctor2_a, owner_b y super (+ intern_a para el
-- pasante y admin_a para la administración). Termina en ROLLBACK.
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
    when 'owner_a' then 'e1' when 'reception_a' then 'e2' when 'doctor_a' then 'e3' when 'doctor2_a' then 'e4'
    when 'owner_b' then 'e5' when 'super' then 'e6' when 'intern_a' then 'e7' when 'admin_a' then 'e8' end)::uuid;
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

create function pg_temp.v(k text) returns uuid language sql stable as $$ select current_setting('ex.' || k)::uuid $$;
-- Guardar la exploración: save('doctor_a', 'p1', '{...}').
create function pg_temp.save(k text, p text, p_json text) returns int language plpgsql as $$
declare r jsonb;
begin
  perform pg_temp.login_as(k);
  r := public.save_clinical_exam(pg_temp.v(p), p_json::jsonb);
  perform pg_temp.logout();
  return (r ->> 'version')::int;
end $$;
create function pg_temp.bad(k text, p text, p_json text, p_state text, p_msg text) returns void language plpgsql as $$
begin
  perform pg_temp.login_as(k);
  perform pg_temp.expect_error(format($f$select public.save_clinical_exam(%L, %L::jsonb)$f$, pg_temp.v(p), p_json), p_state, p_msg);
  perform pg_temp.logout();
end $$;
-- Lo que ve un actor en clinical_exam.
create function pg_temp.exam(k text, p text) returns jsonb language plpgsql as $$
declare r jsonb;
begin
  perform pg_temp.login_as(k);
  r := public.clinical_exam(pg_temp.v(p));
  perform pg_temp.logout();
  return r;
end $$;
create function pg_temp.no_read(k text, p text, p_state text, p_msg text) returns void language plpgsql as $$
begin
  perform pg_temp.login_as(k);
  perform pg_temp.expect_error(format($f$select public.clinical_exam(%L)$f$, pg_temp.v(p)), p_state, p_msg);
  perform pg_temp.expect_error(format($f$select public.clinical_exam_version(%L, 1)$f$, pg_temp.v(p)), p_state, p_msg || ' (versión)');
  perform pg_temp.logout();
end $$;
-- Contenido válido con un cambio: ok('{"pronostico":{"valor":"raro"}}') mezcla en una base válida.
create function pg_temp.with(p_patch text) returns text language sql immutable as $$
  select ('{"vitales":{"pa_sis":120,"pa_dia":80,"fc":72,"spo2":98,"peso":70.5,"talla":170},
    "extraoral":{"simetria":{"estado":"normal"},"perfil":"recto","apertura_mm":45},
    "intraoral":{"encia":{"estado":"alterado","nota":"Inflamación"},"oclusion":{"angle":"I"},"placa_pct":20},
    "diagnosticos":[{"code":"K02.1","label":"Caries de la dentina","principal":true}],
    "pronostico":{"valor":"favorable"}}'::jsonb || p_patch::jsonb)::text;
$$;

-- ---------------------------------------------------------------- entorno ----
select pg_temp.assert_true(
  not has_table_privilege('authenticated', 'public.clinical_exam_versions', 'SELECT')
  and not has_table_privilege('authenticated', 'public.clinical_exam_versions', 'INSERT')
  and not has_table_privilege('authenticated', 'public.clinical_exam_versions', 'UPDATE')
  and not has_table_privilege('authenticated', 'public.clinical_exam_versions', 'DELETE')
  and not has_table_privilege('anon', 'public.clinical_exam_versions', 'SELECT')
  and (select relrowsecurity from pg_class where oid = 'public.clinical_exam_versions'::regclass)
  and has_function_privilege('authenticated', 'public.save_clinical_exam(uuid,jsonb)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.save_clinical_exam(uuid,jsonb)', 'EXECUTE')
  and has_function_privilege('authenticated', 'public.clinical_exam(uuid)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.clinical_exam(uuid)', 'EXECUTE')
  and has_function_privilege('authenticated', 'public.clinical_exam_version(uuid,integer)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.clinical_exam_version(uuid,integer)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'private.valid_exam_content(jsonb)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'private.require_exam_reader(uuid)', 'EXECUTE'),
  'la exploración solo se lee y se escribe por RPC');

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
select '00000000-0000-0000-0000-000000000000', pg_temp.uid(k), 'authenticated', 'authenticated', k || '.ex@example.test', '', now(),
  '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''
from unnest(array['owner_a', 'reception_a', 'doctor_a', 'doctor2_a', 'owner_b', 'super', 'intern_a', 'admin_a']) as k;
insert into private.platform_admins (user_id, note) values (pg_temp.uid('super'), 'prueba exploración');

select pg_temp.login_as('owner_a');
select set_config('ex.a', (public.create_tenant('Clínica Exploración A', 'clinic', 'ex-test-a')).id::text, true);
select pg_temp.login_as('owner_b');
select set_config('ex.b', (public.create_tenant('Clínica Exploración B', 'clinic', 'ex-test-b')).id::text, true);
select pg_temp.logout();
insert into public.memberships (tenant_id, user_id, role) values
  (pg_temp.v('a'), pg_temp.uid('reception_a'), 'reception'),
  (pg_temp.v('a'), pg_temp.uid('doctor_a'), 'doctor'),
  (pg_temp.v('a'), pg_temp.uid('doctor2_a'), 'doctor_collab'),
  (pg_temp.v('a'), pg_temp.uid('intern_a'), 'doctor_intern'),
  (pg_temp.v('a'), pg_temp.uid('admin_a'), 'admin');
select set_config('ex.d1', (select id::text from public.memberships where user_id = pg_temp.uid('doctor_a')), true);
select set_config('ex.in', (select id::text from public.memberships where user_id = pg_temp.uid('intern_a')), true);

select pg_temp.login_as('reception_a');
select set_config('ex.p1', (public.create_patient(pg_temp.v('a'), 'Paciente Exploración', 'papel', p_primary_doctor => pg_temp.v('d1'))).id::text, true);
select set_config('ex.p2', (public.create_patient(pg_temp.v('a'), 'Otro Paciente', 'papel', p_primary_doctor => pg_temp.v('d1'))).id::text, true);
select set_config('ex.p3', (public.create_patient(pg_temp.v('a'), 'Paciente Del Pasante', 'papel', p_primary_doctor => pg_temp.v('in'))).id::text, true);
select pg_temp.login_as('owner_b');
select set_config('ex.pb', (public.create_patient(pg_temp.v('b'), 'Paciente Clínica B', 'papel')).id::text, true);
select pg_temp.logout();

-- Archivos de Documentos (directo, como el servidor): de p1, de p2 y de la otra clínica.
insert into public.patient_documents (tenant_id, patient_id, kind, name, storage_path, mime, size_bytes) values
  (pg_temp.v('a'), pg_temp.v('p1'), 'radiografia', 'Panorámica P1', 'ex-test/p1-pano.jpg', 'image/jpeg', 1000),
  (pg_temp.v('a'), pg_temp.v('p2'), 'radiografia', 'Panorámica P2', 'ex-test/p2-pano.jpg', 'image/jpeg', 1000),
  (pg_temp.v('b'), pg_temp.v('pb'), 'radiografia', 'Panorámica B', 'ex-test/pb-pano.jpg', 'image/jpeg', 1000);
select set_config('ex.dp1', (select id::text from public.patient_documents where storage_path = 'ex-test/p1-pano.jpg'), true);
select set_config('ex.dp2', (select id::text from public.patient_documents where storage_path = 'ex-test/p2-pano.jpg'), true);
select set_config('ex.dpb', (select id::text from public.patient_documents where storage_path = 'ex-test/pb-pano.jpg'), true);

-- ------------------------------------------------------------- capturas ----
select pg_temp.assert_true((pg_temp.exam('doctor_a', 'p1') ->> 'version') is null
  and pg_temp.exam('doctor_a', 'p1') -> 'content' = '{}'::jsonb
  and jsonb_array_length(pg_temp.exam('doctor_a', 'p1') -> 'history') = 0,
  'sin exploración: vacía y sin versiones');

select pg_temp.assert_true(pg_temp.save('doctor_a', 'p1', pg_temp.with(format(
  '{"estudios":[{"tipo":"panoramica","document_id":"%s","interpretacion":"Sin lesiones apicales"}],
    "diagnosticos":[{"code":"K02.1","label":"Caries de la dentina","principal":true},{"code":null,"label":"Bruxismo","principal":false}]}',
  pg_temp.v('dp1')))) = 1, 'el doctor tratante guarda la versión 1');
select pg_temp.assert_true(
  (select r ->> 'version' = '1' and r -> 'content' -> 'vitales' ->> 'peso' = '70.5'
     and r -> 'content' -> 'estudios' -> 0 ->> 'interpretacion' = 'Sin lesiones apicales'
     and jsonb_array_length(r -> 'content' -> 'diagnosticos') = 2
     and (r ->> 'can_edit')::boolean and r ->> 'captured_by' is not null
     and r -> 'documents' -> 0 ->> 'name' = 'Panorámica P1' and jsonb_array_length(r -> 'documents') = 1
   from pg_temp.exam('doctor_a', 'p1') r),
  'la exploración guardada se lee completa, con el archivo ligado');

select pg_temp.assert_true(pg_temp.save('owner_a', 'p1', pg_temp.with('{"pronostico":{"valor":"reservado","nota":"Higiene deficiente"}}')) = 2,
  'la dueña guarda la versión 2');
select pg_temp.assert_true(
  (select r ->> 'version' = '2' and r -> 'content' -> 'pronostico' ->> 'valor' = 'reservado'
     and jsonb_array_length(r -> 'history') = 2 and (r -> 'history' -> 0 ->> 'version') = '2'
     and jsonb_array_length(r -> 'documents') = 0
   from pg_temp.exam('doctor_a', 'p1') r),
  'lo vigente es la última versión y la lista trae las dos (la más nueva primero)');
select pg_temp.assert_true(pg_temp.save('doctor_a', 'p1', '{}') = 3, 'una exploración vacía también es versión');
select pg_temp.assert_true(pg_temp.save('doctor_a', 'p1', '{"diagnosticos":[],"estudios":[],"vitales":null}') = 4,
  'listas vacías y secciones en null son válidas');
select pg_temp.assert_true(pg_temp.save('doctor_a', 'p1', '{"vitales":{"pa_sis":null,"pa_dia":null,"temp":36.5}}') = 5,
  'sin presión (null) y con temperatura');
select pg_temp.assert_true(pg_temp.save('intern_a', 'p3', pg_temp.with('{}')) = 1, 'el pasante captura la de su paciente');

-- Versión anterior.
select pg_temp.login_as('doctor_a');
select pg_temp.assert_true(
  (select r ->> 'version' = '1' and r -> 'content' -> 'pronostico' ->> 'valor' = 'favorable'
     and r -> 'documents' -> 0 ->> 'name' = 'Panorámica P1'
   from public.clinical_exam_version(pg_temp.v('p1'), 1) r),
  'una versión anterior se abre en solo lectura, con su archivo');
select pg_temp.expect_error(format($$select public.clinical_exam_version(%L, 99)$$, pg_temp.v('p1')), 'P0002', 'versión que no existe');
select pg_temp.logout();

-- ------------------------------------------------------------ datos malos ----
select pg_temp.bad('doctor_a', 'p1', '[]', '22023', 'el contenido es un objeto');
select pg_temp.bad('doctor_a', 'p1', '"texto"', '22023', 'el contenido es un objeto (texto)');
select pg_temp.bad('doctor_a', 'p1', pg_temp.with('{"plan":[]}'), '22023', 'llave desconocida');
select pg_temp.bad('doctor_a', 'p1', pg_temp.with('{"vitales":{"spo2":120}}'), '22023', 'SpO₂ imposible');
select pg_temp.bad('doctor_a', 'p1', pg_temp.with('{"vitales":{"fc":"72"}}'), '22023', 'la frecuencia es número');
select pg_temp.bad('doctor_a', 'p1', pg_temp.with('{"vitales":{"peso":0}}'), '22023', 'peso imposible');
select pg_temp.bad('doctor_a', 'p1', pg_temp.with('{"vitales":{"talla":300}}'), '22023', 'talla imposible');
select pg_temp.bad('doctor_a', 'p1', pg_temp.with('{"vitales":{"pa_sis":120}}'), '22023', 'la presión va completa');
select pg_temp.bad('doctor_a', 'p1', pg_temp.with('{"vitales":{"pa_dia":80}}'), '22023', 'la presión va completa (diastólica sola)');
select pg_temp.bad('doctor_a', 'p1', pg_temp.with('{"vitales":{"pa_sis":80,"pa_dia":80}}'), '22023', 'la sistólica es mayor');
select pg_temp.bad('doctor_a', 'p1', pg_temp.with('{"vitales":{"imc":24}}'), '22023', 'el IMC se calcula, no se guarda');
select pg_temp.bad('doctor_a', 'p1', pg_temp.with('{"extraoral":{"perfil":"raro"}}'), '22023', 'perfil fuera de la lista');
select pg_temp.bad('doctor_a', 'p1', pg_temp.with('{"extraoral":{"apertura_mm":120}}'), '22023', 'apertura imposible');
select pg_temp.bad('doctor_a', 'p1', pg_temp.with('{"extraoral":{"atm":{"estado":"malo"}}}'), '22023', 'estado fuera de la lista');
select pg_temp.bad('doctor_a', 'p1', pg_temp.with(format('{"extraoral":{"labios":{"estado":"alterado","nota":"%s"}}}', repeat('x', 301))), '22023', 'nota de más de 300');
select pg_temp.bad('doctor_a', 'p1', pg_temp.with('{"intraoral":{"placa_pct":101}}'), '22023', 'índice de placa hasta 100');
select pg_temp.bad('doctor_a', 'p1', pg_temp.with('{"intraoral":{"oclusion":{"angle":"IV"}}}'), '22023', 'clase de Angle I a III');
select pg_temp.bad('doctor_a', 'p1', pg_temp.with('{"intraoral":{"lengua":"normal"}}'), '22023', 'un punto es un objeto');
select pg_temp.bad('doctor_a', 'p1', pg_temp.with('{"estudios":[{"tipo":"resonancia"}]}'), '22023', 'tipo de estudio fuera de la lista');
select pg_temp.bad('doctor_a', 'p1', pg_temp.with('{"estudios":[{"interpretacion":"x"}]}'), '22023', 'el estudio lleva tipo');
select pg_temp.bad('doctor_a', 'p1', pg_temp.with('{"estudios":[{"tipo":"otro","document_id":"no-es-uuid"}]}'), '22023', 'archivo con id inválido');
select pg_temp.bad('doctor_a', 'p1', pg_temp.with(format('{"estudios":%s}',
  (select jsonb_agg(jsonb_build_object('tipo', 'otro')) from generate_series(1, 31)))), '22023', 'hasta 30 estudios');
select pg_temp.bad('doctor_a', 'p1', pg_temp.with('{"diagnosticos":[{"code":"K02.1","label":"  ","principal":true}]}'), '22023', 'el diagnóstico lleva texto');
select pg_temp.bad('doctor_a', 'p1', pg_temp.with('{"diagnosticos":[{"code":"k02","label":"Caries","principal":true}]}'), '22023', 'código CIE-10 con formato');
select pg_temp.bad('doctor_a', 'p1', pg_temp.with('{"diagnosticos":[{"label":"A","principal":true},{"label":"B","principal":true}]}'), '22023', 'un solo principal');
select pg_temp.bad('doctor_a', 'p1', pg_temp.with('{"diagnosticos":[{"label":"A","principal":false}]}'), '22023', 'con diagnósticos, uno es principal');
select pg_temp.bad('doctor_a', 'p1', pg_temp.with('{"diagnosticos":[{"label":"A","principal":"true"}]}'), '22023', 'principal es sí o no');
select pg_temp.bad('doctor_a', 'p1', pg_temp.with(format('{"diagnosticos":%s}',
  (select jsonb_agg(jsonb_build_object('label', 'D' || i, 'principal', i = 1)) from generate_series(1, 21) i))), '22023', 'hasta 20 diagnósticos');
select pg_temp.bad('doctor_a', 'p1', pg_temp.with('{"pronostico":{"valor":"excelente"}}'), '22023', 'pronóstico fuera de la lista');
select pg_temp.assert_true(pg_temp.save('doctor_a', 'p1', pg_temp.with(format('{"diagnosticos":%s}',
  (select jsonb_agg(jsonb_build_object('label', 'D' || i, 'principal', i = 1)) from generate_series(1, 20) i)))) = 6,
  '20 diagnósticos sí');
-- Archivos ajenos.
select pg_temp.bad('doctor_a', 'p1', pg_temp.with(format('{"estudios":[{"tipo":"panoramica","document_id":"%s"}]}', pg_temp.v('dp2'))), 'P0002', 'archivo de otro paciente');
select pg_temp.bad('doctor_a', 'p1', pg_temp.with(format('{"estudios":[{"tipo":"panoramica","document_id":"%s"}]}', pg_temp.v('dpb'))), 'P0002', 'archivo de otra clínica');
select pg_temp.bad('doctor_a', 'p1', pg_temp.with(format('{"estudios":[{"tipo":"panoramica","document_id":"%s"}]}', gen_random_uuid())), 'P0002', 'archivo que no existe');
select pg_temp.assert_true((pg_temp.exam('doctor_a', 'p1') ->> 'version') = '6', 'los intentos fallidos no crean versiones');

-- ------------------------------------------------------------- permisos ----
-- Administración: ve, no captura.
select pg_temp.assert_true(
  (select r ->> 'version' = '6' and not (r ->> 'can_edit')::boolean from pg_temp.exam('admin_a', 'p1') r),
  'la administración ve la exploración sin poder editar');
select pg_temp.bad('admin_a', 'p1', pg_temp.with('{}'), '42501', 'la administración no captura');
-- Recepción: ni ve ni captura.
select pg_temp.no_read('reception_a', 'p1', '42501', 'recepción no ve la exploración');
select pg_temp.bad('reception_a', 'p1', pg_temp.with('{}'), '42501', 'recepción no captura');
-- Pacientes ajenos.
select pg_temp.no_read('doctor2_a', 'p1', 'P0002', 'otro doctor no ve la exploración de un paciente ajeno');
select pg_temp.bad('doctor2_a', 'p1', pg_temp.with('{}'), 'P0002', 'otro doctor no captura en un paciente ajeno');
select pg_temp.no_read('intern_a', 'p1', 'P0002', 'el pasante no ve pacientes ajenos');
select pg_temp.bad('intern_a', 'p1', pg_temp.with('{}'), 'P0002', 'el pasante no captura en pacientes ajenos');
select pg_temp.no_read('owner_b', 'p1', 'P0002', 'otra clínica no ve la exploración');
select pg_temp.bad('owner_b', 'p1', pg_temp.with('{}'), 'P0002', 'otra clínica no captura');
select pg_temp.no_read('super', 'p1', 'P0002', 'el superadmin no ve datos clínicos');
select pg_temp.bad('super', 'p1', pg_temp.with('{}'), 'P0002', 'el superadmin no captura');
-- La dueña ve la del pasante; la otra clínica ve la suya.
select pg_temp.assert_true((pg_temp.exam('owner_a', 'p3') ->> 'version') = '1', 'la dueña ve la exploración del paciente del pasante');
select pg_temp.assert_true(pg_temp.save('owner_b', 'pb', pg_temp.with(format('{"estudios":[{"tipo":"panoramica","document_id":"%s"}]}', pg_temp.v('dpb')))) = 1,
  'la otra clínica captura la de su paciente con su archivo');

-- ------------------------------------------------------ sin acceso directo ----
select pg_temp.login_as('doctor_a');
select pg_temp.expect_error('select * from public.clinical_exam_versions', '42501', 'nadie lee la tabla directo');
select pg_temp.expect_error(format($$insert into public.clinical_exam_versions (tenant_id, patient_id, version, content) values (%L, %L, 99, '{}')$$,
  pg_temp.v('a'), pg_temp.v('p1')), '42501', 'nadie escribe la tabla directo');
select pg_temp.logout();
select pg_temp.expect_error(format($$update public.clinical_exam_versions set content = '{}' where patient_id = %L$$, pg_temp.v('p1')), '42501', 'una versión no se modifica');
select pg_temp.expect_error(format($$delete from public.clinical_exam_versions where patient_id = %L$$, pg_temp.v('p1')), '42501', 'una versión no se borra');

-- ------------------------------------------------------------------ ARCO ----
select pg_temp.login_as('owner_a');
select pg_temp.assert_true(
  (select jsonb_array_length(r -> 'clinical_exam') = 6 and r -> 'clinical_exam' -> 0 ->> 'version' = '1'
     and r -> 'clinical_exam' -> 0 -> 'content' -> 'pronostico' ->> 'valor' = 'favorable'
     and r -> 'clinical_exam' -> 0 ->> 'captured_by' is not null
     and r ? 'clinical_history' and r ->> 'format' = 'dentro.patient-export.v1'
   from public.export_patient_data(pg_temp.v('p1')) r),
  'la exportación ARCO trae todas las versiones de la exploración');
select pg_temp.logout();
select pg_temp.login_as('reception_a');
select pg_temp.expect_error(format($$select public.export_patient_data(%L)$$, pg_temp.v('p1')), 'P0002', 'recepción no exporta');
select pg_temp.logout();

-- ------------------------------------------------------ bitácora y auditoría ----
select pg_temp.assert_true(
  (select count(*) filter (where action = 'history_view') >= 5 and count(*) filter (where action = 'history_update') = 6
   from public.patient_access_log where patient_id = pg_temp.v('p1')),
  'abrir y guardar la exploración queda en la bitácora');
select pg_temp.assert_true(
  (select count(*) = 8 and bool_and(details - 'version' = '{}'::jsonb) from public.audit_logs
   where action = 'clinical_exam.saved' and tenant_id in (pg_temp.v('a'), pg_temp.v('b'))),
  'auditoría sin contenido clínico');

select 'exploración y diagnóstico: todas las pruebas pasaron' as resultado;
rollback;
