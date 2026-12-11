-- =============================================================================
-- PRUEBAS · 20261210000200_notes_in_print (notas en el PDF de la historia y en ARCO, HC-D2b)
-- Local: `npm run test:db`. Dev: `npx supabase db query --remote --yes -f <este archivo>`.
-- Actores: owner_a, reception_a, doctor_a, doctor2_a, owner_b y super (+ admin_a para la
-- administración). Termina en ROLLBACK.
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
    when 'owner_b' then 'e5' when 'super' then 'e6' when 'admin_a' then 'e8' end)::uuid;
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

create function pg_temp.v(k text) returns uuid language sql stable as $$ select current_setting('np.' || k)::uuid $$;
create function pg_temp.bad(k text, p_sql text, p_state text, p_msg text) returns void language plpgsql as $$
begin
  perform pg_temp.login_as(k);
  perform pg_temp.expect_error(p_sql, p_state, p_msg);
  perform pg_temp.logout();
end $$;
create function pg_temp.save(k text, p text, p_json text) returns uuid language plpgsql as $$
declare r uuid;
begin
  perform pg_temp.login_as(k);
  r := (public.save_evolution_note(pg_temp.v(p), p_json::jsonb) ->> 'id')::uuid;
  perform pg_temp.logout();
  return r;
end $$;
create function pg_temp.sign(k text, n text) returns void language plpgsql as $$
begin
  perform pg_temp.login_as(k);
  perform public.sign_evolution_note(pg_temp.v(n));
  perform pg_temp.logout();
end $$;
create function pg_temp.print(k text, p text) returns jsonb language plpgsql as $$
declare r jsonb;
begin
  perform pg_temp.login_as(k);
  r := public.clinical_history_print(pg_temp.v(p));
  perform pg_temp.logout();
  return r;
end $$;
create function pg_temp.export(k text, p text) returns jsonb language plpgsql as $$
declare r jsonb;
begin
  perform pg_temp.login_as(k);
  r := public.export_patient_data(pg_temp.v(p));
  perform pg_temp.logout();
  return r;
end $$;
create function pg_temp.access(p_admin boolean, p_reception boolean) returns void language plpgsql as $$
begin
  perform pg_temp.login_as('owner_a');
  perform public.set_notes_access(pg_temp.v('a'), p_admin, p_reception);
  perform pg_temp.logout();
end $$;

-- ---------------------------------------------------------------- entorno ----
select pg_temp.assert_true(
  not has_function_privilege('authenticated', 'private.signed_notes(uuid,uuid)', 'EXECUTE')
  and not has_function_privilege('anon', 'private.signed_notes(uuid,uuid)', 'EXECUTE')
  and has_function_privilege('authenticated', 'public.clinical_history_print(uuid)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.clinical_history_print(uuid)', 'EXECUTE')
  and has_function_privilege('authenticated', 'public.export_patient_data(uuid)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.export_patient_data(uuid)', 'EXECUTE'),
  'las notas del PDF y de ARCO solo salen por las RPC de siempre');

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
select '00000000-0000-0000-0000-000000000000', pg_temp.uid(k), 'authenticated', 'authenticated', k || '.np@example.test', '', now(),
  '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''
from unnest(array['owner_a', 'reception_a', 'doctor_a', 'doctor2_a', 'owner_b', 'super', 'admin_a']) as k;
insert into private.platform_admins (user_id, note) values (pg_temp.uid('super'), 'prueba notas en el PDF');

select pg_temp.login_as('owner_a');
select set_config('np.a', (public.create_tenant('Clínica Notas A', 'clinic', 'np-test-a')).id::text, true);
select pg_temp.login_as('owner_b');
select set_config('np.b', (public.create_tenant('Clínica Notas B', 'clinic', 'np-test-b')).id::text, true);
select pg_temp.logout();
insert into public.memberships (tenant_id, user_id, role) values
  (pg_temp.v('a'), pg_temp.uid('reception_a'), 'reception'),
  (pg_temp.v('a'), pg_temp.uid('doctor_a'), 'doctor'),
  (pg_temp.v('a'), pg_temp.uid('doctor2_a'), 'doctor_collab'),
  (pg_temp.v('a'), pg_temp.uid('admin_a'), 'admin');
-- 0038: el título va en el perfil (no en el nombre): el PDF lo pone al frente.
update public.profiles set full_name = 'Ana Prueba', title = 'Dra.', professional_license = '1234567' where id = pg_temp.uid('doctor_a');
select set_config('np.d1', (select id::text from public.memberships where user_id = pg_temp.uid('doctor_a')), true);
insert into public.treatments (tenant_id, category, name, price_mxn) values (pg_temp.v('a'), 'restauracion', 'Resina', 1200);
select set_config('np.t', (select id::text from public.treatments where tenant_id = pg_temp.v('a')), true);

select pg_temp.login_as('reception_a');
select set_config('np.p1', (public.create_patient(pg_temp.v('a'), 'Paciente Notas', 'papel', p_primary_doctor => pg_temp.v('d1'))).id::text, true);
select set_config('np.p2', (public.create_patient(pg_temp.v('a'), 'Paciente Sin Notas', 'papel', p_primary_doctor => pg_temp.v('d1'))).id::text, true);
select pg_temp.login_as('owner_b');
select set_config('np.pb', (public.create_patient(pg_temp.v('b'), 'Paciente B', 'papel')).id::text, true);

-- Marcas: caries 46-O; plan resina 46-O (con tratamiento) y endodoncia 16.
select pg_temp.login_as('doctor_a');
select public.record_odontogram_entries(pg_temp.v('p1'), '[{"tooth":46,"surface":"O","condition":"caries","layer":"finding"}]'::jsonb);
select public.record_odontogram_entries(pg_temp.v('p1'), format('[{"tooth":46,"surface":"O","condition":"resina","layer":"plan","treatment_id":"%s"},
  {"tooth":16,"condition":"endodoncia","layer":"plan"}]', pg_temp.v('t'))::jsonb);
select pg_temp.logout();
select set_config('np.e46', (select id::text from public.odontogram_entries where patient_id = pg_temp.v('p1') and condition = 'resina'), true);
select set_config('np.e16', (select id::text from public.odontogram_entries where patient_id = pg_temp.v('p1') and condition = 'endodoncia'), true);

-- Nota 1 (firmada, resina 46 realizada, con adenda); nota 2 (firmada, endodoncia que luego se
-- reabre); un borrador vigente y uno descartado (no van).
select set_config('np.n1', pg_temp.save('doctor_a', 'p1',
  format('{"procedimiento":"Resina oclusal","evolucion":"PRIMERA-ATENCION","plan":["%s"]}', pg_temp.v('e46')))::text, true);
select pg_temp.sign('doctor_a', 'n1');
select pg_temp.login_as('doctor_a');
select public.add_evolution_addendum(pg_temp.v('n1'), 'ADENDA-UNO');
select pg_temp.logout();
select set_config('np.n2', pg_temp.save('doctor_a', 'p1',
  format('{"procedimiento":"Endodoncia","evolucion":"SEGUNDA-ATENCION","plan":["%s"]}', pg_temp.v('e16')))::text, true);
select pg_temp.sign('doctor_a', 'n2');
select pg_temp.login_as('doctor_a');
select public.reopen_odontogram_entry(pg_temp.v('e16'), 'Falta terminar el tratamiento');
select pg_temp.logout();
select set_config('np.n3', pg_temp.save('doctor_a', 'p1', '{"procedimiento":"BORRADOR-VIGENTE","evolucion":"x"}')::text, true);
select set_config('np.n4', pg_temp.save('doctor_a', 'p1', '{"procedimiento":"BORRADOR-DESCARTADO","evolucion":"x"}')::text, true);
select pg_temp.login_as('doctor_a');
select public.discard_evolution_note(pg_temp.v('n4'), 'Me equivoqué de paciente');
select pg_temp.logout();

-- ------------------------------------------------------------------ PDF ----
select pg_temp.assert_true(
  (select (r ->> 'notes_included')::boolean and jsonb_array_length(r -> 'notes') = 2
     and r -> 'notes' -> 0 ->> 'id' = pg_temp.v('n1')::text and r -> 'notes' -> 1 ->> 'id' = pg_temp.v('n2')::text
   from pg_temp.print('doctor_a', 'p1') r),
  'el PDF lleva las dos notas firmadas, de la más antigua a la más reciente');
select pg_temp.assert_true(
  (select n -> 'content' ->> 'evolucion' = 'PRIMERA-ATENCION' and n ->> 'signer_name' = 'Ana Prueba' and n ->> 'signer_display' = 'Dra. Ana Prueba' and n ->> 'author' = 'Dra. Ana Prueba'
     and n ->> 'signer_license' = '1234567' and length(n ->> 'content_sha256') = 64 and n ->> 'signed_at' is not null
     and jsonb_array_length(n -> 'addenda') = 1 and n -> 'addenda' -> 0 ->> 'body' = 'ADENDA-UNO' and n -> 'addenda' -> 0 ->> 'author' is not null
     and jsonb_array_length(n -> 'plan_done') = 1 and n -> 'plan_done' -> 0 ->> 'tooth' = '46'
     and n -> 'plan_done' -> 0 ->> 'treatment_name' = 'Resina' and n -> 'plan_done' -> 0 ->> 'status' = 'done'
   from pg_temp.print('doctor_a', 'p1') r, jsonb_array_elements(r -> 'notes') n where n ->> 'id' = pg_temp.v('n1')::text),
  'cada nota lleva su contenido, quién firmó (con cédula), la huella, sus adendas y lo que realizó');
select pg_temp.assert_true(
  (select n -> 'plan_done' -> 0 ->> 'status' = 'reopened' and n -> 'plan_done' -> 0 ->> 'reopen_reason' = 'Falta terminar el tratamiento'
     and n -> 'plan_done' -> 0 ->> 'reopened_by' is not null and n -> 'plan_done' -> 0 ->> 'reopened_at' is not null
   from pg_temp.print('doctor_a', 'p1') r, jsonb_array_elements(r -> 'notes') n where n ->> 'id' = pg_temp.v('n2')::text),
  'lo que se reabrió dice quién, cuándo y por qué');
select pg_temp.assert_true(
  (select r::text not like '%BORRADOR-VIGENTE%' and r::text not like '%BORRADOR-DESCARTADO%' from pg_temp.print('doctor_a', 'p1') r),
  'los borradores (vigentes o descartados) no van en el PDF');

-- Odontograma del PDF: la resina realizada en lugar de la caries; la endodoncia reabierta sigue en el plan.
select pg_temp.assert_true(
  (select count(*) = 1 and bool_and(c ->> 'condition' = 'resina' and c ->> 'status' = 'done' and c ->> 'treatment' = 'Resina'
       and (c ->> 'done_at')::timestamptz = (select signed_at from public.evolution_notes where id = pg_temp.v('n1'))
       and c ->> 'done_by' is not null)
   from pg_temp.print('doctor_a', 'p1') r, jsonb_array_elements(r -> 'chart') c where c ->> 'tooth' = '46'),
  'el odontograma del PDF muestra lo realizado con su fecha y doctor, en lugar de la caries');
select pg_temp.assert_true(
  (select count(*) = 1 and bool_and(c ->> 'condition' = 'endodoncia' and c ->> 'status' = 'active' and c ->> 'layer' = 'plan')
   from pg_temp.print('doctor_a', 'p1') r, jsonb_array_elements(r -> 'chart') c where c ->> 'tooth' = '16'),
  'lo reabierto vuelve al plan pendiente (una sola vez)');

-- 0038: cada nombre del equipo lleva su título (sin repetirlo); el nombre sellado no cambia.
select pg_temp.assert_true(
  (select r -> 'patient' ->> 'primary_doctor' = 'Dra. Ana Prueba'
     and (select bool_and(a ->> 'author' = 'Dra. Ana Prueba') from jsonb_array_elements(r -> 'notes' -> 0 -> 'addenda') a)
     and r -> 'notes' -> 1 -> 'plan_done' -> 0 ->> 'reopened_by' = 'Dra. Ana Prueba'
     and (select bool_and(c ->> 'done_by' = 'Dra. Ana Prueba') from jsonb_array_elements(r -> 'chart') c where c ->> 'status' = 'done')
   from pg_temp.print('doctor_a', 'p1') r),
  'en el PDF los nombres de los doctores llevan su título');
select pg_temp.assert_true(
  (select e -> 'patient' ->> 'primary_doctor' = 'Dra. Ana Prueba'
     and (select bool_and(o ->> 'recorded_by' = 'Dra. Ana Prueba') from jsonb_array_elements(e -> 'odontogram') o)
     and e -> 'evolution_notes' -> 0 ->> 'signer_display' = 'Dra. Ana Prueba'
   from pg_temp.export('owner_a', 'p1') e),
  'en ARCO también');
update public.memberships set display_name = 'Dra. Ana Prueba' where id = pg_temp.v('d1');
select pg_temp.assert_true(
  (select r -> 'notes' -> 0 ->> 'author' = 'Dra. Ana Prueba' and r -> 'notes' -> 0 ->> 'signer_display' = 'Dra. Ana Prueba'
     and r -> 'notes' -> 0 ->> 'signer_name' = 'Ana Prueba'
   from pg_temp.print('doctor_a', 'p1') r),
  'si el nombre ya trae el título, no se repite; el nombre sellado sigue igual');
update public.memberships set display_name = '' where id = pg_temp.v('d1');
update public.profiles set title = '' where id = pg_temp.uid('doctor_a');
select pg_temp.assert_true((select r -> 'notes' -> 0 ->> 'author' = 'Ana Prueba' from pg_temp.print('doctor_a', 'p1') r), 'sin título en el perfil, solo el nombre');
update public.profiles set title = 'Dra.' where id = pg_temp.uid('doctor_a');

-- Quién ve las notas en el PDF.
select pg_temp.assert_true((select (r ->> 'notes_included')::boolean and jsonb_array_length(r -> 'notes') = 2 from pg_temp.print('owner_a', 'p1') r),
  'la dueña ve las notas en el PDF');
select pg_temp.assert_true(
  (select not (r ->> 'notes_included')::boolean and r -> 'notes' = 'null'::jsonb and r::text not like '%PRIMERA-ATENCION%'
     and r::text not like '%ADENDA-UNO%' and jsonb_array_length(r -> 'chart') > 0
   from pg_temp.print('admin_a', 'p1') r),
  'administración sin el permiso: el PDF sale sin notas (y con el odontograma)');
select pg_temp.access(true, true);
select pg_temp.assert_true((select (r ->> 'notes_included')::boolean and jsonb_array_length(r -> 'notes') = 2 from pg_temp.print('admin_a', 'p1') r),
  'administración con el permiso: el PDF lleva las notas');
select pg_temp.bad('reception_a', format('select public.clinical_history_print(%L)', pg_temp.v('p1')), '42501', 'recepción no saca el PDF aunque vea las notas');
select pg_temp.access(false, false);
select pg_temp.assert_true((select (r ->> 'notes_included')::boolean and r -> 'notes' = '[]'::jsonb from pg_temp.print('doctor_a', 'p2') r),
  'sin notas firmadas, lista vacía');
select pg_temp.bad('doctor2_a', format('select public.clinical_history_print(%L)', pg_temp.v('p1')), 'P0002', 'otro doctor no ve al paciente');
select pg_temp.bad('owner_b', format('select public.clinical_history_print(%L)', pg_temp.v('p1')), 'P0002', 'otra clínica no saca el PDF');
select pg_temp.bad('super', format('select public.clinical_history_print(%L)', pg_temp.v('p1')), 'P0002', 'el superadmin no ve datos clínicos');
select pg_temp.assert_true((select r -> 'notes' = '[]'::jsonb from pg_temp.print('owner_b', 'pb') r), 'la otra clínica no ve notas ajenas');

-- Auditoría sin datos clínicos (solo si llevó notas).
select pg_temp.assert_true(
  (select count(*) >= 5 and bool_and(details - 'history_version' - 'exam_version' - 'signed' - 'notes' = '{}'::jsonb
       and details::text not like '%ATENCION%' and details::text not like '%Resina%')
     and bool_or(not (details ->> 'notes')::boolean) and bool_or((details ->> 'notes')::boolean)
   from public.audit_logs where action = 'clinical_history.printed' and tenant_id = pg_temp.v('a')),
  'la auditoría dice si llevó notas, sin su contenido');

-- --------------------------------------------------------------- ARCO ----
select pg_temp.assert_true(
  (select jsonb_array_length(e -> 'evolution_notes') = 2
     and e -> 'evolution_notes' -> 0 ->> 'id' = pg_temp.v('n1')::text
     and e -> 'evolution_notes' -> 0 -> 'addenda' -> 0 ->> 'body' = 'ADENDA-UNO'
     and e::text not like '%BORRADOR-VIGENTE%' and e::text not like '%BORRADOR-DESCARTADO%'
   from pg_temp.export('owner_a', 'p1') e),
  'ARCO lleva las notas firmadas con adendas y sin borradores');
select pg_temp.assert_true(
  (select jsonb_array_length(e -> 'evolution_notes') = 2 from pg_temp.export('admin_a', 'p1') e),
  'ARCO lleva las notas aunque la administración no tenga el permiso de verlas');
select pg_temp.assert_true(
  (select (o ->> 'done_at') is not null and o ->> 'evolution_note_id' = pg_temp.v('n1')::text and o ->> 'done_by' is not null
   from pg_temp.export('owner_a', 'p1') e, jsonb_array_elements(e -> 'odontogram') o where o ->> 'condition' = 'resina')
  and (select o ->> 'status' = 'reopened' and o ->> 'reopen_reason' = 'Falta terminar el tratamiento' and o ->> 'reopened_by' is not null
         and o ->> 'evolution_note_id' = pg_temp.v('n2')::text
       from pg_temp.export('owner_a', 'p1') e, jsonb_array_elements(e -> 'odontogram') o
       where o ->> 'condition' = 'endodoncia' and o ->> 'status' = 'reopened'),
  'ARCO dice en cada marca lo realizado y lo reabierto');
select pg_temp.assert_true((select e -> 'evolution_notes' = '[]'::jsonb from pg_temp.export('owner_b', 'pb') e), 'la otra clínica solo exporta lo suyo');
select pg_temp.bad('doctor_a', format('select public.export_patient_data(%L)', pg_temp.v('p1')), 'P0002', 'un doctor no exporta');
select pg_temp.bad('reception_a', format('select public.export_patient_data(%L)', pg_temp.v('p1')), 'P0002', 'recepción no exporta');
select pg_temp.bad('super', format('select public.export_patient_data(%L)', pg_temp.v('p1')), 'P0002', 'el superadmin no exporta');

select 'Notas en el PDF y en ARCO: todas las pruebas pasaron' as resultado;
rollback;
