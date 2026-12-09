-- =============================================================================
-- PRUEBAS · 20261209000100_evolution_notes (notas de evolución con adendas, HC-D1)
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

create function pg_temp.v(k text) returns uuid language sql stable as $$ select current_setting('ev.' || k)::uuid $$;

-- Guardar un borrador como k; devuelve su id.
create function pg_temp.save(k text, p text, p_json text, p_note uuid default null, p_appt uuid default null, p_treat uuid default null)
returns uuid language plpgsql as $$
declare r uuid;
begin
  perform pg_temp.login_as(k);
  r := (public.save_evolution_note(pg_temp.v(p), p_json::jsonb, p_note, p_appt, p_treat) ->> 'id')::uuid;
  perform pg_temp.logout();
  return r;
end $$;
create function pg_temp.bad(k text, p_sql text, p_state text, p_msg text) returns void language plpgsql as $$
begin
  perform pg_temp.login_as(k);
  perform pg_temp.expect_error(p_sql, p_state, p_msg);
  perform pg_temp.logout();
end $$;
create function pg_temp.bad_save(k text, p text, p_json text, p_state text, p_msg text) returns void language plpgsql as $$
begin
  perform pg_temp.bad(k, format($f$select public.save_evolution_note(%L, %L::jsonb)$f$, pg_temp.v(p), p_json), p_state, p_msg);
end $$;
-- Las notas de p1 vistas por k.
create function pg_temp.list(k text, p_limit int default 20, p_before bigint default null) returns jsonb language plpgsql as $$
declare r jsonb;
begin
  perform pg_temp.login_as(k);
  r := public.evolution_notes(pg_temp.v('p1'), p_limit, p_before);
  perform pg_temp.logout();
  return r;
end $$;

-- ---------------------------------------------------------------- entorno ----
select pg_temp.assert_true(
  not has_table_privilege('authenticated', 'public.evolution_notes', 'SELECT')
  and not has_table_privilege('authenticated', 'public.evolution_notes', 'INSERT')
  and not has_table_privilege('authenticated', 'public.evolution_note_addenda', 'SELECT')
  and not has_table_privilege('anon', 'public.evolution_notes', 'SELECT')
  and not has_function_privilege('anon', 'public.evolution_notes(uuid,integer,bigint)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.save_evolution_note(uuid,jsonb,uuid,uuid,uuid)', 'EXECUTE')
  and has_function_privilege('authenticated', 'public.sign_evolution_note(uuid)', 'EXECUTE')
  and has_function_privilege('authenticated', 'public.add_evolution_addendum(uuid,text)', 'EXECUTE'),
  'las notas solo se leen y se escriben por RPC');

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
select '00000000-0000-0000-0000-000000000000', pg_temp.uid(k), 'authenticated', 'authenticated', k || '.ev@example.test', '', now(),
  '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''
from unnest(array['owner_a', 'reception_a', 'doctor_a', 'doctor2_a', 'owner_b', 'super', 'intern_a', 'admin_a']) as k;
insert into private.platform_admins (user_id, note) values (pg_temp.uid('super'), 'prueba notas de evolución');

select pg_temp.login_as('owner_a');
select set_config('ev.a', (public.create_tenant('Clínica Notas A', 'clinic', 'ev-test-a')).id::text, true);
select pg_temp.login_as('owner_b');
select set_config('ev.b', (public.create_tenant('Clínica Notas B', 'clinic', 'ev-test-b')).id::text, true);
select pg_temp.logout();
insert into public.memberships (tenant_id, user_id, role) values
  (pg_temp.v('a'), pg_temp.uid('reception_a'), 'reception'),
  (pg_temp.v('a'), pg_temp.uid('doctor_a'), 'doctor'),
  (pg_temp.v('a'), pg_temp.uid('doctor2_a'), 'doctor_collab'),
  (pg_temp.v('a'), pg_temp.uid('intern_a'), 'doctor_intern'),
  (pg_temp.v('a'), pg_temp.uid('admin_a'), 'admin');
update public.profiles set full_name = 'Dra. Ana Prueba', professional_license = '1234567' where id = pg_temp.uid('doctor_a');
select set_config('ev.d1', (select id::text from public.memberships where user_id = pg_temp.uid('doctor_a')), true);
select set_config('ev.in', (select id::text from public.memberships where user_id = pg_temp.uid('intern_a')), true);
insert into public.treatments (tenant_id, category, name, price_mxn) values
  (pg_temp.v('a'), 'restauracion', 'Resina', 1200), (pg_temp.v('b'), 'restauracion', 'Resina B', 1200);
select set_config('ev.t', (select id::text from public.treatments where tenant_id = pg_temp.v('a')), true);
select set_config('ev.tb', (select id::text from public.treatments where tenant_id = pg_temp.v('b')), true);
select set_config('ev.branch', (select id::text from public.branches where tenant_id = pg_temp.v('a')), true);
select pg_temp.login_as('owner_a');
select set_config('ev.chair', (public.create_chair(pg_temp.v('branch'), 'Sillón 1')).id::text, true);

select pg_temp.login_as('reception_a');
select set_config('ev.p1', (public.create_patient(pg_temp.v('a'), 'Paciente Notas', 'papel', p_primary_doctor => pg_temp.v('d1'))).id::text, true);
select set_config('ev.p2', (public.create_patient(pg_temp.v('a'), 'Otro Paciente', 'papel', p_primary_doctor => pg_temp.v('d1'))).id::text, true);
select set_config('ev.p3', (public.create_patient(pg_temp.v('a'), 'Paciente Del Pasante', 'papel', p_primary_doctor => pg_temp.v('in'))).id::text, true);
select pg_temp.logout();
insert into public.appointments (tenant_id, branch_id, chair_id, doctor_id, patient_id, status, starts_at, ends_at) values
  (pg_temp.v('a'), pg_temp.v('branch'), pg_temp.v('chair'), pg_temp.v('d1'), pg_temp.v('p1'), 'llego', date_trunc('minute', now()), date_trunc('minute', now()) + interval '1 hour'),
  (pg_temp.v('a'), pg_temp.v('branch'), pg_temp.v('chair'), pg_temp.v('d1'), pg_temp.v('p2'), 'programada', date_trunc('minute', now()) + interval '2 days', date_trunc('minute', now()) + interval '2 days 1 hour');
select set_config('ev.ap1', (select id::text from public.appointments where patient_id = pg_temp.v('p1')), true);
select set_config('ev.ap2', (select id::text from public.appointments where patient_id = pg_temp.v('p2')), true);

-- -------------------------------------------------------------- borrador ----
select set_config('ev.n1', pg_temp.save('doctor_a', 'p1',
  '{"procedimiento":"Resina oclusal","piezas":[46],"evolucion":"Sin dolor","vitales":{"pa_sis":120,"pa_dia":80},
    "medicamentos":[{"nombre":"Ibuprofeno","dosis":"400 mg","via":"oral","periodicidad":"cada 8 h","duracion":"3 días"}]}',
  null, pg_temp.v('ap1'), pg_temp.v('t'))::text, true);
select pg_temp.assert_true((select status = 'draft' and appointment_id = pg_temp.v('ap1') and treatment_id = pg_temp.v('t')
  from public.evolution_notes where id = pg_temp.v('n1')), 'el doctor guarda un borrador ligado a la cita y al tratamiento');
-- Sin cita también se puede (urgencia).
select set_config('ev.n2', pg_temp.save('doctor_a', 'p1', '{"procedimiento":"Urgencia: drenaje"}')::text, true);
-- Editar el borrador (solo su autor).
select pg_temp.save('doctor_a', 'p1', '{"procedimiento":"Urgencia: drenaje","evolucion":"Mejoría"}', pg_temp.v('n2'));
select pg_temp.assert_true((select content ->> 'evolucion' = 'Mejoría' from public.evolution_notes where id = pg_temp.v('n2')), 'el autor edita su borrador');

-- Validaciones (22023) y ligas de otro paciente o clínica (P0002).
select pg_temp.bad_save('doctor_a', 'p1', '{"piezas":[19]}', '22023', 'pieza FDI inválida');
select pg_temp.bad_save('doctor_a', 'p1', '{"piezas":[46,46]}', '22023', 'piezas repetidas');
select pg_temp.bad_save('doctor_a', 'p1', '{"otra":"x"}', '22023', 'clave desconocida');
select pg_temp.bad_save('doctor_a', 'p1', '{"medicamentos":[{"dosis":"1"}]}', '22023', 'medicamento sin nombre');
select pg_temp.bad_save('doctor_a', 'p1', '{"vitales":{"pa_sis":80,"pa_dia":90}}', '22023', 'presión imposible');
select pg_temp.bad_save('doctor_a', 'p1', format('{"evolucion":"%s"}', repeat('x', 4001)), '22023', 'evolución hasta 4000');
select pg_temp.bad_save('doctor_a', 'p1', '[]', '22023', 'el contenido es un objeto');
select pg_temp.bad('doctor_a', format($$select public.save_evolution_note(%L, '{}'::jsonb, null, %L)$$, pg_temp.v('p1'), pg_temp.v('ap2')), 'P0002', 'cita de otro paciente');
select pg_temp.bad('doctor_a', format($$select public.save_evolution_note(%L, '{}'::jsonb, null, null, %L)$$, pg_temp.v('p1'), pg_temp.v('tb')), 'P0002', 'tratamiento de otra clínica');
select pg_temp.bad('doctor_a', format($$select public.save_evolution_note(%L, '{}'::jsonb, %L)$$, pg_temp.v('p2'), pg_temp.v('n1')), 'P0002', 'la nota es de otro paciente');

-- Quién escribe.
select pg_temp.bad_save('reception_a', 'p1', '{}', '42501', 'recepción no escribe notas');
select pg_temp.bad_save('admin_a', 'p1', '{}', '42501', 'la administración no escribe notas');
select set_config('ev.n3', pg_temp.save('owner_a', 'p1', '{"procedimiento":"Revisión"}')::text, true);
select pg_temp.save('intern_a', 'p3', '{"procedimiento":"Profilaxis"}');
select pg_temp.bad_save('intern_a', 'p1', '{}', 'P0002', 'el pasante solo en sus pacientes');
select pg_temp.bad_save('doctor2_a', 'p1', '{}', 'P0002', 'otro doctor no escribe en pacientes ajenos');
select pg_temp.bad_save('owner_b', 'p1', '{}', 'P0002', 'otra clínica no escribe');
select pg_temp.bad_save('super', 'p1', '{}', 'P0002', 'el superadmin no escribe');
select pg_temp.bad('owner_a', format($$select public.save_evolution_note(%L, '{}'::jsonb, %L)$$, pg_temp.v('p1'), pg_temp.v('n1')), '42501', 'solo el autor edita el borrador');

-- ---------------------------------------------------------------- firmar ----
select pg_temp.bad('owner_a', format($$select public.sign_evolution_note(%L)$$, pg_temp.v('n1')), '42501', 'solo el autor firma');
select set_config('ev.n4', pg_temp.save('doctor_a', 'p1', '{"evolucion":"Algo"}')::text, true);
select pg_temp.bad('doctor_a', format($$select public.sign_evolution_note(%L)$$, pg_temp.v('n4')), '22023', 'firmar exige procedimiento o tratamiento');
select pg_temp.bad('owner_a', format($$select public.sign_evolution_note(%L)$$, pg_temp.v('n3')), '22023', 'firmar exige evolución');
select pg_temp.login_as('doctor_a');
select public.sign_evolution_note(pg_temp.v('n1'));
select pg_temp.expect_error(format($$select public.sign_evolution_note(%L)$$, pg_temp.v('n1')), '22023', 'no se firma dos veces');
select pg_temp.expect_error(format($$select public.save_evolution_note(%L, '{}'::jsonb, %L)$$, pg_temp.v('p1'), pg_temp.v('n1')), '42501', 'firmada no se edita');
select pg_temp.expect_error(format($$select public.discard_evolution_note(%L, 'x')$$, pg_temp.v('n1')), '42501', 'firmada no se descarta');
select pg_temp.logout();
select pg_temp.assert_true((select status = 'signed' and signer_name = 'Dra. Ana Prueba' and signer_license = '1234567'
  and content_sha256 = private.note_fingerprint(content, appointment_id, treatment_id, attended_at, signer_name, signer_license, signed_at)
  from public.evolution_notes where id = pg_temp.v('n1')), 'la firma sella nombre, cédula y huella del contenido');

-- --------------------------------------------------------------- adendas ----
select pg_temp.bad('doctor_a', format($$select public.add_evolution_addendum(%L, 'x')$$, pg_temp.v('n2')), '22023', 'la adenda va sobre una nota firmada');
select pg_temp.bad('doctor_a', format($$select public.add_evolution_addendum(%L, '  ')$$, pg_temp.v('n1')), '22023', 'la adenda lleva texto');
select pg_temp.bad('reception_a', format($$select public.add_evolution_addendum(%L, 'x')$$, pg_temp.v('n1')), '42501', 'recepción no agrega adendas');
select pg_temp.bad('doctor2_a', format($$select public.add_evolution_addendum(%L, 'x')$$, pg_temp.v('n1')), 'P0002', 'otro doctor no agrega adendas');
select pg_temp.bad('owner_b', format($$select public.add_evolution_addendum(%L, 'x')$$, pg_temp.v('n1')), 'P0002', 'otra clínica no agrega adendas');
select pg_temp.login_as('owner_a');
select public.add_evolution_addendum(pg_temp.v('n1'), 'Corrección: la pieza es la 47');
select pg_temp.logout();

-- -------------------------------------------------------------- descartar ----
select pg_temp.bad('owner_a', format($$select public.discard_evolution_note(%L, 'x')$$, pg_temp.v('n4')), '42501', 'solo el autor descarta');
select pg_temp.bad('doctor_a', format($$select public.discard_evolution_note(%L, ' ')$$, pg_temp.v('n4')), '22023', 'descartar exige motivo');
select pg_temp.login_as('doctor_a');
select public.discard_evolution_note(pg_temp.v('n4'), 'Duplicada');
select pg_temp.logout();
select pg_temp.assert_true((select status = 'voided' and void_reason = 'Duplicada' from public.evolution_notes where id = pg_temp.v('n4')), 'el borrador descartado se queda con su motivo');

-- ---------------------------------------------------------------- leer ----
select pg_temp.assert_true((select (l ->> 'can_write')::boolean and jsonb_array_length(l -> 'notes') = 3
    and l -> 'next_before' = 'null'::jsonb
    and (select bool_and(n ->> 'id' <> pg_temp.v('n4')::text) from jsonb_array_elements(l -> 'notes') n)
  from (select pg_temp.list('doctor_a') as l) x), 'el doctor ve las 3 notas vigentes (no la descartada)');
select pg_temp.assert_true((select n ->> 'status' = 'signed' and n ->> 'treatment_name' = 'Resina' and n ->> 'appointment_starts_at' is not null
    and jsonb_array_length(n -> 'addenda') = 1 and n #>> '{addenda,0,body}' = 'Corrección: la pieza es la 47'
  from jsonb_array_elements(pg_temp.list('owner_a') -> 'notes') n where n ->> 'id' = pg_temp.v('n1')::text),
  'la nota firmada trae tratamiento, cita y adenda');
-- Paginación en el servidor.
select pg_temp.assert_true((select jsonb_array_length(l -> 'notes') = 2 and (l ->> 'next_before') is not null
  and jsonb_array_length(pg_temp.list('doctor_a', 2, (l ->> 'next_before')::bigint) -> 'notes') = 1
  from (select pg_temp.list('doctor_a', 2) as l) x), 'las notas se paginan en el servidor');

select pg_temp.bad('reception_a', format($$select public.evolution_notes(%L)$$, pg_temp.v('p1')), '42501', 'recepción no ve las notas');
select pg_temp.bad('admin_a', format($$select public.evolution_notes(%L)$$, pg_temp.v('p1')), '42501', 'la administración no ve las notas');
select pg_temp.bad('doctor2_a', format($$select public.evolution_notes(%L)$$, pg_temp.v('p1')), 'P0002', 'otro doctor no las ve');
select pg_temp.bad('intern_a', format($$select public.evolution_notes(%L)$$, pg_temp.v('p1')), 'P0002', 'el pasante no ve pacientes ajenos');
select pg_temp.bad('owner_b', format($$select public.evolution_notes(%L)$$, pg_temp.v('p1')), 'P0002', 'otra clínica no las ve');
select pg_temp.bad('super', format($$select public.evolution_notes(%L)$$, pg_temp.v('p1')), 'P0002', 'el superadmin no las ve');

-- -------------------------------------------------------------- defensas ----
select pg_temp.expect_error(format($$update public.evolution_notes set content = '{}' where id = %L$$, pg_temp.v('n1')), '42501', 'una nota firmada no se modifica (ni como dueño de la base)');
select pg_temp.expect_error(format($$delete from public.evolution_notes where id = %L$$, pg_temp.v('n2')), '42501', 'ni se borra');
select pg_temp.expect_error(format($$update public.evolution_note_addenda set body = 'x' where note_id = %L$$, pg_temp.v('n1')), '42501', 'una adenda no se modifica');
select pg_temp.expect_error(format($$delete from public.evolution_note_addenda where note_id = %L$$, pg_temp.v('n1')), '42501', 'ni se borra');
select pg_temp.expect_error(format($$update public.evolution_notes set status = 'signed', signed_at = now(), signer_name = 'X', content_sha256 = repeat('0', 64) where id = %L$$, pg_temp.v('n2')), '23514', 'la huella debe ser la del contenido');

-- ------------------------------------------------------ bitácora y auditoría ----
select pg_temp.assert_true(
  (select count(*) filter (where action = 'history_view') >= 3 and count(*) filter (where action = 'history_update') >= 6
   from public.patient_access_log where patient_id = pg_temp.v('p1')),
  'leer y escribir notas queda en la bitácora');
select pg_temp.assert_true(
  (select count(*) >= 6 and bool_and(details - 'note' = '{}'::jsonb) from public.audit_logs where action like 'evolution_note.%'),
  'auditoría sin contenido clínico');

select 'notas de evolución: todas las pruebas pasaron' as resultado;
rollback;
