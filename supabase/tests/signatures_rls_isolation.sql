-- =============================================================================
-- PRUEBAS · 20261208000300_signatures (firmas en pantalla y cédula, HC-B2a)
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

create function pg_temp.v(k text) returns uuid language sql stable as $$ select current_setting('sg.' || k)::uuid $$;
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
-- Intento de firma que debe fallar; los NULL toman lo vigente.
create function pg_temp.no_sign(k text, p text, p_signer text, p_state text, p_msg text,
  p_hv int default null, p_mark text default null, p_ev int default -1, p_png text default null, p_name text default null)
returns void language plpgsql as $$
declare hv int := coalesce(p_hv, pg_temp.hv(p)); m text := coalesce(p_mark, pg_temp.mark(p));
  ev int := case when p_ev = -1 then pg_temp.ev(p) else p_ev end;
begin
  perform pg_temp.login_as(k);
  perform pg_temp.expect_error(format($f$select public.sign_clinical_history(%L, %L, %L, %L, %L, %L, %L, %L)$f$,
    pg_temp.v(p), p_signer, coalesce(p_png, pg_temp.png()), pg_temp.png(), hv, m, ev, p_name), p_state, p_msg);
  perform pg_temp.logout();
end $$;
-- Lo que ve un actor.
create function pg_temp.state(k text, p text) returns jsonb language plpgsql as $$
declare r jsonb;
begin
  perform pg_temp.login_as(k);
  r := public.clinical_history_signatures(pg_temp.v(p));
  perform pg_temp.logout();
  return r;
end $$;
create function pg_temp.no_state(k text, p text, p_state text, p_msg text) returns void language plpgsql as $$
begin
  perform pg_temp.login_as(k);
  perform pg_temp.expect_error(format($f$select public.clinical_history_signatures(%L)$f$, pg_temp.v(p)), p_state, p_msg);
  perform pg_temp.logout();
end $$;
create function pg_temp.image(k text, s uuid) returns jsonb language plpgsql as $$
declare r jsonb;
begin
  perform pg_temp.login_as(k);
  r := public.signature_image(s);
  perform pg_temp.logout();
  return r;
end $$;
create function pg_temp.no_image(k text, s uuid, p_state text, p_msg text) returns void language plpgsql as $$
begin
  perform pg_temp.login_as(k);
  perform pg_temp.expect_error(format($f$select public.signature_image(%L)$f$, s), p_state, p_msg);
  perform pg_temp.logout();
end $$;

-- ---------------------------------------------------------------- entorno ----
select pg_temp.assert_true(
  not has_table_privilege('authenticated', 'public.signatures', 'SELECT')
  and not has_table_privilege('authenticated', 'public.signatures', 'INSERT')
  and not has_table_privilege('authenticated', 'public.signatures', 'UPDATE')
  and not has_table_privilege('authenticated', 'public.signatures', 'DELETE')
  and not has_table_privilege('anon', 'public.signatures', 'SELECT')
  and not has_table_privilege('authenticated', 'public.clinical_history_signatures', 'SELECT')
  and not has_table_privilege('authenticated', 'public.clinical_history_signatures', 'INSERT')
  and not has_table_privilege('anon', 'public.clinical_history_signatures', 'SELECT')
  and (select relrowsecurity from pg_class where oid = 'public.signatures'::regclass)
  and (select relrowsecurity from pg_class where oid = 'public.clinical_history_signatures'::regclass)
  and has_function_privilege('authenticated', 'public.sign_clinical_history(uuid,text,text,text,integer,text,integer,text)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.sign_clinical_history(uuid,text,text,text,integer,text,integer,text)', 'EXECUTE')
  and has_function_privilege('authenticated', 'public.clinical_history_signatures(uuid)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.clinical_history_signatures(uuid)', 'EXECUTE')
  and has_function_privilege('authenticated', 'public.signature_image(uuid)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.signature_image(uuid)', 'EXECUTE')
  and has_function_privilege('authenticated', 'public.create_patient(uuid,text,public.consent_method,date,text,text,public.patient_source,uuid,text[],text,text,text)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.create_patient(uuid,text,public.consent_method,date,text,text,public.patient_source,uuid,text[],text,text,text)', 'EXECUTE')
  and has_function_privilege('authenticated', 'public.convert_lead(uuid,public.consent_method,date,uuid,uuid,text,text,text)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.convert_lead(uuid,public.consent_method,date,uuid,uuid,text,text,text)', 'EXECUTE')
  and has_function_privilege('authenticated', 'public.update_my_profile(text,text,text,text)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.update_my_profile(text,text,text,text)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'private.new_signature(uuid,uuid,text,text,text,uuid,text,text)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'private.chart_mark(uuid,uuid)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'private.decode_signature(text)', 'EXECUTE')
  -- Las versiones anteriores de las funciones ya no existen (no quedan dos formas de dar de alta).
  and to_regprocedure('public.create_patient(uuid,text,public.consent_method,date,text,text,public.patient_source,uuid,text[])') is null
  and to_regprocedure('public.convert_lead(uuid,public.consent_method,date,uuid,uuid)') is null
  and to_regprocedure('public.update_my_profile(text,text,text)') is null,
  'las firmas solo se leen y se escriben por RPC');

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
select '00000000-0000-0000-0000-000000000000', pg_temp.uid(k), 'authenticated', 'authenticated', k || '.sg@example.test', '', now(),
  '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''
from unnest(array['owner_a', 'reception_a', 'doctor_a', 'doctor2_a', 'owner_b', 'super', 'intern_a', 'admin_a']) as k;
insert into private.platform_admins (user_id, note) values (pg_temp.uid('super'), 'prueba firmas');

select pg_temp.login_as('owner_a');
select set_config('sg.a', (public.create_tenant('Clínica Firmas A', 'clinic', 'sg-test-a')).id::text, true);
select pg_temp.login_as('owner_b');
select set_config('sg.b', (public.create_tenant('Clínica Firmas B', 'clinic', 'sg-test-b')).id::text, true);
select pg_temp.logout();
insert into public.memberships (tenant_id, user_id, role) values
  (pg_temp.v('a'), pg_temp.uid('reception_a'), 'reception'),
  (pg_temp.v('a'), pg_temp.uid('doctor_a'), 'doctor'),
  (pg_temp.v('a'), pg_temp.uid('doctor2_a'), 'doctor_collab'),
  (pg_temp.v('a'), pg_temp.uid('intern_a'), 'doctor_intern'),
  (pg_temp.v('a'), pg_temp.uid('admin_a'), 'admin');
select set_config('sg.d1', (select id::text from public.memberships where user_id = pg_temp.uid('doctor_a')), true);
select set_config('sg.in', (select id::text from public.memberships where user_id = pg_temp.uid('intern_a')), true);

-- -------------------------------------------------------------- cédula ----
select pg_temp.login_as('doctor_a');
select public.update_my_profile(p_full_name => 'Doctora Firma', p_title => 'Dra.');
select pg_temp.expect_error($$select public.update_my_profile(p_license => 'ABC123')$$, '22023', 'la cédula son dígitos');
select pg_temp.expect_error($$select public.update_my_profile(p_license => '123')$$, '22023', 'la cédula tiene al menos 4 dígitos');
select pg_temp.assert_true((public.update_my_profile(p_license => ' 12345678 ')).professional_license = '12345678', 'guarda la cédula sin espacios');
select pg_temp.assert_true((public.update_my_profile(p_phone_e164 => '+525500000001')).professional_license = '12345678', 'NULL no cambia la cédula');
select pg_temp.assert_true((public.update_my_profile(p_license => '')).professional_license is null, 'vacía la quita (es opcional)');
select public.update_my_profile(p_license => '12345678');
select pg_temp.logout();
select pg_temp.expect_error($$update public.profiles set professional_license = '1' where id = pg_temp.uid('doctor_a')$$, '23514', 'la base rechaza una cédula inválida aunque se escriba directo');

-- ------------------------------------------- consentimiento al dar de alta ----
select pg_temp.login_as('reception_a');
select pg_temp.expect_error(format($$select public.create_patient(%L, 'Sin Firma', 'digital')$$, pg_temp.v('a')), '22023', 'digital exige la firma');
select pg_temp.expect_error(format($$select public.create_patient(%L, 'Firma Rota', 'digital', p_consent_signature => 'esto no es base64 !!')$$, pg_temp.v('a')), '22023', 'firma que no es base64');
select pg_temp.expect_error(format($$select public.create_patient(%L, 'Firma Texto', 'digital', p_consent_signature => 'aG9sYSBtdW5kbyBubyBzb3kgdW4gcG5n')$$, pg_temp.v('a')), '22023', 'firma que no es PNG');
select pg_temp.expect_error(format($$select public.create_patient(%L, 'Papel Firmado', 'papel', p_consent_signature => %L)$$, pg_temp.v('a'), pg_temp.png()), '22023', 'en papel no va firma en pantalla');
select pg_temp.expect_error(format($$select public.create_patient(%L, 'Niña Sola', 'digital', p_birth_date => %L, p_consent_signature => %L)$$,
  pg_temp.v('a'), (current_date - interval '9 years')::date, pg_temp.png()), '22023', 'una menor no firma sola');
select pg_temp.expect_error(format($$select public.create_patient(%L, 'Niña Sin Tutor', 'digital', p_birth_date => %L, p_consent_signature => %L, p_consent_signer => 'tutor')$$,
  pg_temp.v('a'), (current_date - interval '9 years')::date, pg_temp.png()), '22023', 'el tutor firma con su nombre');
select pg_temp.expect_error(format($$select public.create_patient(%L, 'Firma Otro', 'digital', p_consent_signature => %L, p_consent_signer => 'vecino')$$,
  pg_temp.v('a'), pg_temp.png()), '22023', 'firma el paciente o el tutor');
select pg_temp.assert_true((select count(*) = 0 from public.patients where tenant_id = pg_temp.v('a')), 'los intentos fallidos no dejan pacientes');

select set_config('request.headers', '{"user-agent":"Prueba/1.0 (tablet)","x-forwarded-for":"203.0.113.7, 10.0.0.1"}', true);
-- p1 adulta firma en pantalla (con el prefijo data: que manda el navegador); p2 menor firma su madre.
select set_config('sg.p1', (public.create_patient(pg_temp.v('a'), 'Paciente Firma Adulta', 'digital',
  p_birth_date => '1990-05-01', p_phone_e164 => '+525511110001', p_primary_doctor => pg_temp.v('d1'),
  p_consent_signature => 'data:image/png;base64,' || pg_temp.png())).id::text, true);
select set_config('sg.p2', (public.create_patient(pg_temp.v('a'), 'Paciente Firma Menor', 'digital',
  p_birth_date => (current_date - interval '9 years')::date, p_phone_e164 => '+525511110002', p_primary_doctor => pg_temp.v('d1'),
  p_consent_signature => pg_temp.png(), p_consent_signer => 'tutor', p_consent_signer_name => ' Madre Prueba ')).id::text, true);
select set_config('request.headers', '', true);
-- p3 sin antecedentes validados; p4 del pasante; pb de la otra clínica.
select set_config('sg.p3', (public.create_patient(pg_temp.v('a'), 'Paciente Sin Validar', 'papel',
  p_birth_date => '1985-01-01', p_phone_e164 => '+525511110003', p_primary_doctor => pg_temp.v('d1'))).id::text, true);
select set_config('sg.p4', (public.create_patient(pg_temp.v('a'), 'Paciente Del Pasante', 'papel',
  p_birth_date => '1995-01-01', p_phone_e164 => '+525511110004', p_primary_doctor => pg_temp.v('in'))).id::text, true);
select pg_temp.login_as('owner_b');
select set_config('sg.pb', (public.create_patient(pg_temp.v('b'), 'Paciente Firma B', 'papel',
  p_birth_date => '1980-01-01', p_phone_e164 => '+525511110009')).id::text, true);
select pg_temp.logout();

select pg_temp.assert_true(
  (select c.method = 'digital' and s.purpose = 'consent' and s.signer_kind = 'paciente' and s.signer_name = 'Paciente Firma Adulta'
     and s.sha256 = encode(sha256(s.image), 'hex') and s.device = 'Prueba/1.0 (tablet)' and s.ip = '203.0.113.7'
     and s.recorded_by = pg_temp.uid('reception_a') and s.signer_member is null
   from public.patient_consents c join public.signatures s on s.id = c.signature_id where c.patient_id = pg_temp.v('p1')),
  'el consentimiento digital guarda la firma con su huella, el dispositivo y la IP');
select pg_temp.assert_true(
  (select s.signer_kind = 'tutor' and s.signer_name = 'Madre Prueba'
   from public.patient_consents c join public.signatures s on s.id = c.signature_id where c.patient_id = pg_temp.v('p2')),
  'la de la menor la firma su madre, con su nombre');
select pg_temp.assert_true(
  (select signature_id is null from public.patient_consents where patient_id = pg_temp.v('p3')),
  'el consentimiento en papel no lleva firma en pantalla');
select pg_temp.assert_true(
  (select count(*) = 1 from public.audit_logs where action = 'patient.created' and tenant_id = pg_temp.v('a')
     and details = '{"source": "manual", "consent_signed": true}'::jsonb and entity_id = pg_temp.v('p1')::text),
  'la auditoría dice que se firmó, sin datos del paciente');
select set_config('sg.c1', (select signature_id::text from public.patient_consents where patient_id = pg_temp.v('p1')), true);
select set_config('sg.c2', (select signature_id::text from public.patient_consents where patient_id = pg_temp.v('p2')), true);

-- Quién ve la firma del consentimiento: quien ve al paciente (también recepción).
select pg_temp.assert_true((pg_temp.image('reception_a', pg_temp.v('c1')) ->> 'png') = pg_temp.png(), 'recepción ve la firma del consentimiento');
select pg_temp.assert_true((pg_temp.image('doctor_a', pg_temp.v('c1')) ->> 'signer_name') = 'Paciente Firma Adulta', 'el doctor tratante la ve');
select pg_temp.no_image('doctor2_a', pg_temp.v('c1'), 'P0002', 'otro doctor no ve la firma de un paciente ajeno');
select pg_temp.no_image('owner_b', pg_temp.v('c1'), 'P0002', 'otra clínica no ve la firma');
select pg_temp.no_image('super', pg_temp.v('c1'), 'P0002', 'el superadmin no ve firmas');
select pg_temp.no_image('doctor_a', gen_random_uuid(), 'P0002', 'firma que no existe');

-- -------------------------------------------- antecedentes para firmar ----
select pg_temp.login_as('reception_a');
select public.set_patient_identity(pg_temp.v('p1'), p_sex => 'femenino');
select public.set_patient_identity(pg_temp.v('p2'), p_sex => 'masculino', p_guardian_name => 'Madre Prueba',
  p_guardian_relationship => 'Madre', p_guardian_phone => '+525511112222');
select public.set_patient_identity(pg_temp.v('p3'), p_sex => 'masculino');
select public.set_patient_identity(pg_temp.v('p4'), p_sex => 'femenino');
select public.save_clinical_history(pg_temp.v('p3'), '{"motivo":{"texto":"Revisión"}}'::jsonb);
select pg_temp.logout();
select pg_temp.login_as('doctor_a');
select public.save_clinical_history(pg_temp.v(p), '{"motivo":{"texto":"Dolor"},"farmacos":{"anticoagulantes":false,"anestesia":{"si":false}}}'::jsonb, true)
from unnest(array['p1', 'p2']) p;
select pg_temp.logout();
select pg_temp.login_as('owner_a');
select public.save_clinical_history(pg_temp.v('p4'), '{"motivo":{"texto":"Limpieza"},"farmacos":{"anticoagulantes":false,"anestesia":{"si":false}}}'::jsonb, true);
select pg_temp.logout();

-- --------------------------------------------------------- estado ----
select pg_temp.assert_true(
  (select r -> 'current' ->> 'history_version' = '1' and (r -> 'current' ->> 'history_validated')::boolean
     and r -> 'current' -> 'exam_version' = 'null'::jsonb and r -> 'current' ->> 'chart_mark' = pg_temp.mark('p1')
     and (r ->> 'can_sign')::boolean and not (r ->> 'is_minor')::boolean and not (r ->> 'has_changes')::boolean
     and r ->> 'my_license' = '12345678' and r ->> 'my_label' = 'Dra. Doctora Firma'
     and r -> 'statement' ->> 'version' = 'declaracion-2026-12' and r -> 'statement' ->> 'text' like 'Declaro que la información%'
     and jsonb_array_length(r -> 'signatures') = 0
   from pg_temp.state('doctor_a', 'p1') r),
  'la doctora ve qué se firmaría, la declaración y su cédula');
select pg_temp.assert_true((pg_temp.state('doctor_a', 'p2') ->> 'is_minor')::boolean and pg_temp.state('doctor_a', 'p2') ->> 'guardian_name' = 'Madre Prueba',
  'avisa que es menor y quién es su tutor');
select pg_temp.assert_true(not (pg_temp.state('admin_a', 'p1') ->> 'can_sign')::boolean, 'la administración ve, sin firmar');

-- ---------------------------------------------------------- permisos ----
select pg_temp.no_state('reception_a', 'p1', '42501', 'recepción no ve la firma de la historia');
select pg_temp.no_sign('reception_a', 'p1', 'paciente', '42501', 'recepción no firma la historia');
select pg_temp.no_sign('admin_a', 'p1', 'paciente', '42501', 'la administración no firma la historia');
select pg_temp.no_state('doctor2_a', 'p1', 'P0002', 'otro doctor no ve la firma de un paciente ajeno');
select pg_temp.no_sign('doctor2_a', 'p1', 'paciente', 'P0002', 'otro doctor no firma en un paciente ajeno');
select pg_temp.no_sign('intern_a', 'p1', 'paciente', 'P0002', 'el pasante no firma en pacientes ajenos');
select pg_temp.no_state('owner_b', 'p1', 'P0002', 'otra clínica no ve la firma');
select pg_temp.no_sign('owner_b', 'p1', 'paciente', 'P0002', 'otra clínica no firma');
select pg_temp.no_state('super', 'p1', 'P0002', 'el superadmin no ve datos clínicos');
select pg_temp.no_sign('super', 'p1', 'paciente', 'P0002', 'el superadmin no firma');

-- --------------------------------------------------------- reglas ----
select pg_temp.no_sign('doctor_a', 'p3', 'paciente', '22023', 'sin antecedentes validados no se firma');
select pg_temp.no_sign('doctor_a', 'p1', 'paciente', '22023', 'si cambió la versión de antecedentes', p_hv => 99);
select pg_temp.no_sign('doctor_a', 'p1', 'paciente', '22023', 'si cambió el odontograma', p_mark => md5('otro'));
select pg_temp.no_sign('doctor_a', 'p1', 'paciente', '22023', 'si apareció una exploración', p_ev => 1);
select pg_temp.no_sign('doctor_a', 'p1', 'paciente', '22023', 'firma del paciente inválida', p_png => 'aG9sYQ==');
select pg_temp.no_sign('doctor_a', 'p1', 'nadie', '22023', 'firma el paciente o su tutor');
select pg_temp.no_sign('doctor_a', 'p2', 'paciente', '22023', 'el menor no firma solo');
select pg_temp.assert_true((select count(*) = 2 from public.signatures where tenant_id = pg_temp.v('a')),
  'los intentos fallidos no dejan firmas (solo las 2 del alta)');

-- ----------------------------------------------------------- firmar ----
select set_config('request.headers', '{"user-agent":"Prueba/2.0 (celular)","x-forwarded-for":"198.51.100.4"}', true);
create function pg_temp.logs(p text, a text) returns int language sql stable as $$
  select count(*)::int from public.patient_access_log where patient_id = pg_temp.v(p) and action = a
$$;
select set_config('sg.n_upd', pg_temp.logs('p1', 'history_update')::text, true);
select set_config('sg.h1', (pg_temp.sign('doctor_a', 'p1', 'paciente') ->> 'id'), true);
select pg_temp.assert_true(pg_temp.logs('p1', 'history_update') = current_setting('sg.n_upd')::int + 1, 'firmar queda en la bitácora (una vez)');
select set_config('request.headers', '', true);
select pg_temp.assert_true(
  (select h.history_version = 1 and h.exam_version is null and h.chart_mark = pg_temp.mark('p1')
     and h.statement_version = 'declaracion-2026-12' and h.signed_member = pg_temp.v('d1')
     and ps.purpose = 'history' and ps.signer_kind = 'paciente' and ps.signer_name = 'Paciente Firma Adulta'
     and ps.device = 'Prueba/2.0 (celular)' and ps.ip = '198.51.100.4'
     and ds.signer_kind = 'odontologo' and ds.signer_member = pg_temp.v('d1') and ds.signer_license = '12345678'
     and ds.signer_name = 'Dra. Doctora Firma' and ds.sha256 = encode(sha256(ds.image), 'hex')
   from public.clinical_history_signatures h
   join public.signatures ps on ps.id = h.patient_signature_id
   join public.signatures ds on ds.id = h.doctor_signature_id
   where h.id = pg_temp.v('h1')),
  'la firma sella las versiones y guarda las dos firmas con cédula, dispositivo e IP');
select pg_temp.assert_true(
  (select jsonb_array_length(r -> 'signatures') = 1 and not (r ->> 'has_changes')::boolean
     and r -> 'signatures' -> 0 ->> 'doctor_license' = '12345678' and r -> 'signatures' -> 0 ->> 'signer_kind' = 'paciente'
     and not (r -> 'signatures' -> 0 ? 'image') and not (r -> 'signatures' -> 0 ? 'png')
   from pg_temp.state('doctor_a', 'p1') r),
  'la lista muestra la firma sin las imágenes');
-- La menor: firma su tutor y, sin nombre, se toma el de la ficha.
select pg_temp.sign('doctor_a', 'p2', 'tutor');
select pg_temp.assert_true(
  (select ps.signer_kind = 'tutor' and ps.signer_name = 'Madre Prueba'
   from public.clinical_history_signatures h join public.signatures ps on ps.id = h.patient_signature_id
   where h.patient_id = pg_temp.v('p2')),
  'en la menor firma el tutor de la ficha');
-- El pasante firma la de su paciente; sin cédula queda en blanco.
select pg_temp.sign('intern_a', 'p4', 'paciente');
select pg_temp.assert_true(
  (select ds.signer_license is null and ds.signer_member = pg_temp.v('in')
   from public.clinical_history_signatures h join public.signatures ds on ds.id = h.doctor_signature_id
   where h.patient_id = pg_temp.v('p4')),
  'sin cédula la firma queda sin cédula (es opcional)');

-- ------------------------------------------- cambios después de firmar ----
select pg_temp.login_as('doctor_a');
select public.record_odontogram_entries(pg_temp.v('p1'), '[{"tooth":16,"surface":"O","condition":"caries","layer":"finding"}]'::jsonb);
select pg_temp.logout();
select pg_temp.assert_true((pg_temp.state('doctor_a', 'p1') ->> 'has_changes')::boolean, 'una marca nueva en el odontograma avisa cambios');
select pg_temp.login_as('doctor_a');
select public.save_clinical_exam(pg_temp.v('p1'), '{"pronostico":{"valor":"favorable"}}'::jsonb);
select public.record_perio_entries(pg_temp.v('p1'), '[{"tooth":16,"probing_max_mm":3,"bleeding":false,"mobility":0}]'::jsonb);
select pg_temp.logout();
select pg_temp.no_sign('doctor_a', 'p1', 'paciente', '22023', 'firmar sin la exploración nueva', p_ev => null);
select set_config('sg.h2', (pg_temp.sign('doctor_a', 'p1', 'paciente') ->> 'id'), true);
select pg_temp.assert_true(
  (select jsonb_array_length(r -> 'signatures') = 2 and not (r ->> 'has_changes')::boolean
     and r -> 'signatures' -> 0 ->> 'id' = pg_temp.v('h2')::text and r -> 'signatures' -> 0 ->> 'exam_version' = '1'
     and r -> 'signatures' -> 1 ->> 'id' = pg_temp.v('h1')::text
   from pg_temp.state('doctor_a', 'p1') r),
  'se vuelve a firmar y la firma anterior se conserva');
select pg_temp.login_as('doctor_a');
select public.save_clinical_history(pg_temp.v('p1'), '{"motivo":{"texto":"Dolor fuerte"},"farmacos":{"anticoagulantes":false,"anestesia":{"si":false}}}'::jsonb, true);
select pg_temp.logout();
select pg_temp.assert_true((pg_temp.state('owner_a', 'p1') ->> 'has_changes')::boolean, 'antecedentes nuevos avisan cambios (la dueña también lo ve)');

-- ------------------------------------------------- imagen de la historia ----
select set_config('sg.ps1', (select patient_signature_id::text from public.clinical_history_signatures where id = pg_temp.v('h1')), true);
select set_config('sg.ds1', (select doctor_signature_id::text from public.clinical_history_signatures where id = pg_temp.v('h1')), true);
select pg_temp.assert_true((pg_temp.image('doctor_a', pg_temp.v('ps1')) ->> 'png') = pg_temp.png(), 'la doctora ve la firma del paciente');
select pg_temp.assert_true((pg_temp.image('admin_a', pg_temp.v('ds1')) ->> 'signer_license') = '12345678', 'la administración ve la del odontólogo');
select pg_temp.no_image('reception_a', pg_temp.v('ps1'), '42501', 'recepción no ve las firmas de la historia');
select pg_temp.no_image('doctor2_a', pg_temp.v('ps1'), 'P0002', 'otro doctor no ve firmas de un paciente ajeno');
select pg_temp.no_image('owner_b', pg_temp.v('ds1'), 'P0002', 'otra clínica no ve firmas');
select pg_temp.no_image('super', pg_temp.v('ds1'), 'P0002', 'el superadmin no ve firmas de la historia');

-- ------------------------------------------------------ sin acceso directo ----
select pg_temp.login_as('doctor_a');
select pg_temp.expect_error('select * from public.signatures', '42501', 'nadie lee las firmas directo');
select pg_temp.expect_error('select * from public.clinical_history_signatures', '42501', 'nadie lee las firmas de la historia directo');
select pg_temp.expect_error(format($$insert into public.signatures (tenant_id, patient_id, purpose, signer_kind, signer_name, image, sha256)
  values (%L, %L, 'consent', 'paciente', 'X', '\x89504e470d0a1a0a'::bytea, 'x')$$, pg_temp.v('a'), pg_temp.v('p1')), '42501', 'nadie escribe firmas directo');
select pg_temp.logout();
select pg_temp.expect_error(format($$update public.signatures set signer_name = 'Otro' where patient_id = %L$$, pg_temp.v('p1')), '42501', 'una firma no se modifica');
select pg_temp.expect_error(format($$delete from public.signatures where patient_id = %L$$, pg_temp.v('p1')), '42501', 'una firma no se borra');
select pg_temp.expect_error(format($$delete from public.clinical_history_signatures where patient_id = %L$$, pg_temp.v('p1')), '42501', 'la firma de la historia no se borra');
select pg_temp.expect_error(format($$insert into public.signatures (tenant_id, patient_id, purpose, signer_kind, signer_name, image, sha256)
  values (%L, %L, 'consent', 'paciente', 'X', decode(%L, 'base64'), repeat('0', 64))$$, pg_temp.v('a'), pg_temp.v('p1'), pg_temp.png()), '23514', 'la huella debe ser la de la imagen');
select pg_temp.expect_error(format($$insert into public.signatures (tenant_id, patient_id, purpose, signer_kind, signer_name, image, sha256)
  values (%L, %L, 'consent', 'paciente', 'X', 'hola'::bytea, encode(sha256('hola'::bytea), 'hex'))$$, pg_temp.v('a'), pg_temp.v('p1')), '23514', 'solo imágenes PNG');
select pg_temp.expect_error(format($$insert into public.clinical_history_signatures (tenant_id, patient_id, statement_version, statement, history_version, chart_mark,
  patient_signature_id, doctor_signature_id, signed_member) values (%L, %L, 'x', 'x', 1, md5('x'), %L, %L, %L)$$,
  pg_temp.v('b'), pg_temp.v('pb'), pg_temp.v('c1'), pg_temp.v('c2'), pg_temp.v('d1')), '23503', 'FK compuesta: no se usan firmas de otra clínica');

-- ------------------------------------------------------ bitácora y auditoría ----
select set_config('sg.n_view', pg_temp.logs('p1', 'history_view')::text, true);
select pg_temp.state('admin_a', 'p1');
select pg_temp.image('admin_a', pg_temp.v('ps1'));
select pg_temp.assert_true(pg_temp.logs('p1', 'history_view') = current_setting('sg.n_view')::int + 2, 'ver el estado y la imagen de la historia queda en la bitácora');
select pg_temp.assert_true(pg_temp.logs('p1', 'view') >= 2, 'ver la firma del consentimiento queda en la bitácora');
select pg_temp.assert_true(
  (select count(*) = 4 and bool_and(details - 'history_version' - 'exam_version' = '{}'::jsonb) from public.audit_logs
   where action = 'clinical_history.signed' and tenant_id in (pg_temp.v('a'), pg_temp.v('b'))),
  'auditoría de la firma sin datos del paciente');

select 'firmas y cédula: todas las pruebas pasaron' as resultado;
rollback;
