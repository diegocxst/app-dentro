-- =============================================================================
-- PRUEBAS · 20261208000400_history_print (PDF de la historia y ARCO completa, HC-B2b)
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
    when 'owner_a' then '01' when 'reception_a' then '02' when 'doctor_a' then '03' when 'doctor2_a' then '04'
    when 'owner_b' then '05' when 'super' then '06' when 'intern_a' then '07' when 'admin_a' then '08' end)::uuid;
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

create function pg_temp.v(k text) returns uuid language sql stable as $$ select current_setting('hp.' || k)::uuid $$;
-- PNG de 1×1 (firma de prueba).
create function pg_temp.png() returns text language sql immutable as $$
  select 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII='::text
$$;
-- Lo vigente de un paciente (lo que la app le mostraría a quien firma).
create function pg_temp.hv(p text) returns int language sql stable as $$
  select max(version) from public.clinical_history_versions where patient_id = pg_temp.v(p)
$$;
create function pg_temp.ev(p text) returns int language sql stable as $$
  select max(version) from public.clinical_exam_versions where patient_id = pg_temp.v(p)
$$;
create function pg_temp.mark(p text) returns text language sql stable as $$
  select private.chart_mark(t.tenant_id, t.id) from public.patients t where t.id = pg_temp.v(p)
$$;
-- Firmar con lo vigente: sign('doctor_a', 'p1', 'paciente').
create function pg_temp.sign(k text, p text, p_signer text, p_name text default null) returns jsonb language plpgsql as $$
declare r jsonb; hv int := pg_temp.hv(p); ev int := pg_temp.ev(p); m text := pg_temp.mark(p);
begin
  perform pg_temp.login_as(k);
  r := public.sign_clinical_history(pg_temp.v(p), p_signer, pg_temp.png(), pg_temp.png(), hv, m, ev, p_name);
  perform pg_temp.logout();
  return r;
end $$;
create function pg_temp.print(k text, p text) returns jsonb language plpgsql as $$
declare r jsonb;
begin
  perform pg_temp.login_as(k);
  r := public.clinical_history_print(pg_temp.v(p));
  perform pg_temp.logout();
  return r;
end $$;
create function pg_temp.no_print(k text, p text, p_state text, p_msg text) returns void language plpgsql as $$
begin
  perform pg_temp.login_as(k);
  perform pg_temp.expect_error(format($f$select public.clinical_history_print(%L)$f$, pg_temp.v(p)), p_state, p_msg);
  perform pg_temp.logout();
end $$;
create function pg_temp.export(k text, p text) returns jsonb language plpgsql as $$
declare r jsonb;
begin
  perform pg_temp.login_as(k);
  r := public.export_patient_data(pg_temp.v(p));
  perform pg_temp.logout();
  return r;
end $$;
create function pg_temp.logs(p text, a text) returns int language sql stable as $$
  select count(*)::int from public.patient_access_log where patient_id = pg_temp.v(p) and action = a
$$;

-- ---------------------------------------------------------------- entorno ----
select pg_temp.assert_true(
  has_function_privilege('authenticated', 'public.clinical_history_print(uuid)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.clinical_history_print(uuid)', 'EXECUTE')
  and has_function_privilege('authenticated', 'public.export_patient_data(uuid)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.export_patient_data(uuid)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'private.print_signature(uuid,uuid)', 'EXECUTE'),
  'el PDF y la exportación solo por RPC con sesión');

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
select '00000000-0000-0000-0000-000000000000', pg_temp.uid(k), 'authenticated', 'authenticated', k || '.hp@example.test', '', now(),
  '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''
from unnest(array['owner_a', 'reception_a', 'doctor_a', 'doctor2_a', 'owner_b', 'super', 'intern_a', 'admin_a']) as k;
insert into private.platform_admins (user_id, note) values (pg_temp.uid('super'), 'prueba PDF historia');

select pg_temp.login_as('owner_a');
select set_config('hp.a', (public.create_tenant('Clínica PDF A', 'clinic', 'hp-test-a')).id::text, true);
select pg_temp.login_as('owner_b');
select set_config('hp.b', (public.create_tenant('Clínica PDF B', 'clinic', 'hp-test-b')).id::text, true);
select pg_temp.logout();
insert into public.memberships (tenant_id, user_id, role) values
  (pg_temp.v('a'), pg_temp.uid('reception_a'), 'reception'),
  (pg_temp.v('a'), pg_temp.uid('doctor_a'), 'doctor'),
  (pg_temp.v('a'), pg_temp.uid('doctor2_a'), 'doctor_collab'),
  (pg_temp.v('a'), pg_temp.uid('intern_a'), 'doctor_intern'),
  (pg_temp.v('a'), pg_temp.uid('admin_a'), 'admin');
select set_config('hp.d1', (select id::text from public.memberships where user_id = pg_temp.uid('doctor_a')), true);

select pg_temp.login_as('doctor_a');
select public.update_my_profile(p_full_name => 'Doctora Impresa', p_title => 'Dra.', p_license => '7654321');
select pg_temp.logout();

-- p1 firmó el consentimiento en pantalla; p2 sin nada capturado; pb de la otra clínica.
select pg_temp.login_as('reception_a');
select set_config('request.headers', '{"user-agent":"Prueba/1.0 (tablet)","x-forwarded-for":"203.0.113.7"}', true);
select set_config('hp.p1', (public.create_patient(pg_temp.v('a'), 'Paciente PDF Uno', 'digital',
  p_birth_date => '1990-05-01', p_phone_e164 => '+525511120001', p_primary_doctor => pg_temp.v('d1'),
  p_consent_signature => pg_temp.png())).id::text, true);
select set_config('request.headers', '', true);
select set_config('hp.p2', (public.create_patient(pg_temp.v('a'), 'Paciente PDF Vacío', 'papel',
  p_birth_date => '1985-01-01', p_phone_e164 => '+525511120002', p_primary_doctor => pg_temp.v('d1'))).id::text, true);
select public.set_patient_identity(pg_temp.v('p1'), p_sex => 'femenino', p_curp => 'MEPL900501MDFNRR09');
select pg_temp.logout();
select pg_temp.login_as('owner_b');
select set_config('hp.pb', (public.create_patient(pg_temp.v('b'), 'Paciente PDF B', 'papel',
  p_birth_date => '1980-01-01', p_phone_e164 => '+525511120009')).id::text, true);
select pg_temp.logout();

-- Antecedentes validados (con una alerta), exploración, odontograma y periodonto.
select pg_temp.login_as('doctor_a');
select public.save_clinical_history(pg_temp.v('p1'),
  '{"motivo":{"texto":"Dolor"},"farmacos":{"anticoagulantes":true,"anestesia":{"si":false}}}'::jsonb, true);
select public.save_clinical_exam(pg_temp.v('p1'), '{"pronostico":{"valor":"favorable"}}'::jsonb);
select public.record_odontogram_entries(pg_temp.v('p1'), '[
  {"tooth":16,"surface":"O","condition":"caries","layer":"finding"},
  {"tooth":26,"condition":"corona","layer":"plan"},
  {"tooth":11,"condition":"sano","layer":"finding"},
  {"tooth":36,"condition":"ausente","layer":"finding"}]'::jsonb);
select pg_temp.logout();
select set_config('hp.e36', (select id::text from public.odontogram_entries where patient_id = pg_temp.v('p1') and tooth = 36), true);
select pg_temp.login_as('doctor_a');
select public.void_odontogram_entry(pg_temp.v('e36'), 'Error de captura');
select public.record_perio_entries(pg_temp.v('p1'), '[{"tooth":16,"probing_max_mm":3,"bleeding":false,"mobility":0}]'::jsonb);
select public.record_perio_entries(pg_temp.v('p1'), '[{"tooth":16,"probing_max_mm":5,"bleeding":true,"mobility":1}]'::jsonb);
select pg_temp.logout();

-- ---------------------------------------------------------- sin firma ----
select pg_temp.assert_true(
  (select r -> 'patient' ->> 'full_name' = 'Paciente PDF Uno' and r -> 'patient' ->> 'sex' = 'femenino'
     and r -> 'patient' ->> 'curp' = 'MEPL900501MDFNRR09' and r -> 'patient' ->> 'primary_doctor' = 'Dra. Doctora Impresa'
     and not (r ->> 'is_minor')::boolean
     and (r -> 'history' ->> 'version')::int = 1 and r -> 'history' ->> 'validated_at' is not null
     and r -> 'history' -> 'content' -> 'motivo' ->> 'texto' = 'Dolor'
     and jsonb_array_length(r -> 'history' -> 'alerts') = 1
     and (r -> 'exam' ->> 'version')::int = 1 and r -> 'exam' -> 'content' -> 'pronostico' ->> 'valor' = 'favorable'
     and r -> 'statement' ->> 'version' = 'declaracion-2026-12'
     and r -> 'signature' = 'null'::jsonb
   from pg_temp.print('doctor_a', 'p1') r),
  'el PDF trae identificación, antecedentes con alertas, exploración y la declaración vigente');
select pg_temp.assert_true(
  (select jsonb_array_length(r -> 'chart') = 2
     and (select bool_and(c ->> 'condition' in ('caries', 'corona')) from jsonb_array_elements(r -> 'chart') c)
     and jsonb_array_length(r -> 'perio') = 1
     and (r -> 'perio' -> 0 ->> 'probing_max_mm')::int = 5 and (r -> 'perio' -> 0 ->> 'bleeding')::boolean
   from pg_temp.print('doctor_a', 'p1') r),
  'odontograma vigente sin «sano» ni lo anulado, y el periodonto con la última captura por pieza');
select pg_temp.assert_true(
  (select r -> 'history' = 'null'::jsonb and r -> 'exam' = 'null'::jsonb and r -> 'chart' = '[]'::jsonb
     and r -> 'perio' = '[]'::jsonb and r -> 'signature' = 'null'::jsonb
   from pg_temp.print('doctor_a', 'p2') r),
  'sin nada capturado el PDF sale vacío, sin error');

-- ---------------------------------------------------------- permisos ----
select pg_temp.assert_true(pg_temp.print('admin_a', 'p1') ->> 'generated_at' is not null, 'la administración lo saca');
select pg_temp.assert_true(pg_temp.print('owner_a', 'p1') ->> 'generated_at' is not null, 'la dueña lo saca');
select pg_temp.no_print('reception_a', 'p1', '42501', 'recepción no saca el PDF de la historia');
select pg_temp.no_print('doctor2_a', 'p1', 'P0002', 'otro doctor no lo saca de un paciente ajeno');
select pg_temp.no_print('intern_a', 'p1', 'P0002', 'el pasante no lo saca de pacientes ajenos');
select pg_temp.no_print('owner_b', 'p1', 'P0002', 'otra clínica no lo saca');
select pg_temp.no_print('super', 'p1', 'P0002', 'el superadmin no ve datos clínicos');
select pg_temp.login_as('doctor_a');
select pg_temp.expect_error(format($$select public.clinical_history_print(%L)$$, gen_random_uuid()), 'P0002', 'paciente que no existe');
select pg_temp.logout();

-- ---------------------------------------------------------- con firma ----
select pg_temp.sign('doctor_a', 'p1', 'paciente');
select pg_temp.assert_true(
  (select not (r -> 'signature' ->> 'has_changes')::boolean
     and r -> 'signature' -> 'patient' ->> 'png' = pg_temp.png()
     and r -> 'signature' -> 'patient' ->> 'signer_name' = 'Paciente PDF Uno'
     and r -> 'signature' -> 'patient' ->> 'signer_kind' = 'paciente'
     and r -> 'signature' -> 'doctor' ->> 'signer_name' = 'Dra. Doctora Impresa'
     and r -> 'signature' -> 'doctor' ->> 'signer_license' = '7654321'
     and length(r -> 'signature' -> 'doctor' ->> 'sha256') = 64
     and not (r -> 'signature' -> 'patient' ? 'ip')
     and r -> 'statement' ->> 'text' like 'Declaro que la información%'
   from pg_temp.print('doctor_a', 'p1') r),
  'sin cambios desde la firma, el PDF lleva las dos firmas con nombre, cédula y huella (sin la IP)');

-- Un cambio después de firmar: el PDF avisa y no lleva las imágenes.
select pg_temp.login_as('doctor_a');
select public.record_odontogram_entries(pg_temp.v('p1'), '[{"tooth":21,"surface":"M","condition":"resina","layer":"finding"}]'::jsonb);
select pg_temp.logout();
select pg_temp.assert_true(
  (select (r -> 'signature' ->> 'has_changes')::boolean and r -> 'signature' ->> 'signed_at' is not null
     and r -> 'signature' -> 'patient' = 'null'::jsonb and r -> 'signature' -> 'doctor' = 'null'::jsonb
     and jsonb_array_length(r -> 'chart') = 3
   from pg_temp.print('doctor_a', 'p1') r),
  'con cambios desde la firma, avisa con la fecha y deja los espacios en blanco');

-- ------------------------------------------------------ bitácora y auditoría ----
select set_config('hp.n_print', pg_temp.logs('p1', 'history_print')::text, true);
select set_config('hp.n_view', pg_temp.logs('p1', 'history_view')::text, true);
select pg_temp.print('doctor_a', 'p1');
select pg_temp.assert_true(pg_temp.logs('p1', 'history_print') = current_setting('hp.n_print')::int + 1, 'sacar el PDF queda en la bitácora (una vez)');
select pg_temp.assert_true(pg_temp.logs('p1', 'history_view') = current_setting('hp.n_view')::int, 'y no como consulta aparte');
select pg_temp.assert_true(
  (select count(*) >= 5 and bool_and(details - 'history_version' - 'exam_version' - 'signed' - 'notes' = '{}'::jsonb and entity = 'patient')
     and bool_or(entity_id = pg_temp.v('p1')::text and (details ->> 'signed')::boolean)
   from public.audit_logs where action = 'clinical_history.printed' and tenant_id = pg_temp.v('a')),
  'auditoría del PDF sin datos del paciente');

-- --------------------------------------------------------------- ARCO ----
select pg_temp.assert_true(
  (select jsonb_array_length(e -> 'odontogram') = 5
     and (select count(*) = 1 from jsonb_array_elements(e -> 'odontogram') o
          where o ->> 'status' = 'voided' and o ->> 'void_reason' = 'Error de captura' and o ->> 'voided_by' = 'Dra. Doctora Impresa')
     and jsonb_array_length(e -> 'perio') = 2
     and jsonb_array_length(e -> 'signatures') = 3
     and (select bool_and(s ->> 'png' = pg_temp.png() and length(s ->> 'sha256') = 64) from jsonb_array_elements(e -> 'signatures') s)
     and (select count(*) = 1 from jsonb_array_elements(e -> 'signatures') s
          where s ->> 'purpose' = 'consent' and s ->> 'device' = 'Prueba/1.0 (tablet)' and s ->> 'ip' = '203.0.113.7')
     and jsonb_array_length(e -> 'history_signatures') = 1
     and e -> 'history_signatures' -> 0 ->> 'statement' like 'Declaro%'
     and (e -> 'history_signatures' -> 0 ->> 'history_version')::int = 1
     and e -> 'consents' -> 0 ->> 'signature_id' is not null
     and jsonb_array_length(e -> 'clinical_history') = 1 and jsonb_array_length(e -> 'clinical_exam') = 1
   from pg_temp.export('owner_a', 'p1') e),
  'ARCO agrega el odontograma completo (con lo anulado), el periodonto, las firmas con imagen y lo que selló cada una');
select pg_temp.assert_true(
  (select e -> 'odontogram' = '[]'::jsonb and e -> 'perio' = '[]'::jsonb and e -> 'signatures' = '[]'::jsonb
     and e -> 'history_signatures' = '[]'::jsonb and e -> 'consents' -> 0 -> 'signature_id' = 'null'::jsonb
   from pg_temp.export('admin_a', 'p2') e),
  'sin firmas ni odontograma, listas vacías');
select pg_temp.assert_true(pg_temp.export('owner_b', 'pb') -> 'signatures' = '[]'::jsonb, 'la otra clínica solo exporta lo suyo');
select pg_temp.login_as('doctor_a');
select pg_temp.expect_error(format($$select public.export_patient_data(%L)$$, pg_temp.v('p1')), 'P0002', 'un doctor no exporta');
select pg_temp.login_as('reception_a');
select pg_temp.expect_error(format($$select public.export_patient_data(%L)$$, pg_temp.v('p1')), 'P0002', 'recepción no exporta');
select pg_temp.login_as('owner_b');
select pg_temp.expect_error(format($$select public.export_patient_data(%L)$$, pg_temp.v('p1')), 'P0002', 'otra clínica no exporta');
select pg_temp.login_as('super');
select pg_temp.expect_error(format($$select public.export_patient_data(%L)$$, pg_temp.v('p1')), 'P0002', 'el superadmin no exporta');
select pg_temp.logout();

select 'PDF de la historia y ARCO: todas las pruebas pasaron' as resultado;
rollback;
