-- =============================================================================
-- PRUEBAS · 20261210000100_plan_follow_up (plan realizado desde la nota y «Reabrir», HC-D2a)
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
    when 'owner_a' then 'c1' when 'reception_a' then 'c2' when 'doctor_a' then 'c3' when 'doctor2_a' then 'c4'
    when 'owner_b' then 'c5' when 'super' then 'c6' when 'intern_a' then 'c7' when 'admin_a' then 'c8' end)::uuid;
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

create function pg_temp.v(k text) returns uuid language sql stable as $$ select current_setting('fu.' || k)::uuid $$;
create function pg_temp.bad(k text, p_sql text, p_state text, p_msg text) returns void language plpgsql as $$
begin
  perform pg_temp.login_as(k);
  perform pg_temp.expect_error(p_sql, p_state, p_msg);
  perform pg_temp.logout();
end $$;
create function pg_temp.save(k text, p text, p_json text, p_note uuid default null) returns uuid language plpgsql as $$
declare r uuid;
begin
  perform pg_temp.login_as(k);
  r := (public.save_evolution_note(pg_temp.v(p), p_json::jsonb, p_note) ->> 'id')::uuid;
  perform pg_temp.logout();
  return r;
end $$;
create function pg_temp.sign(k text, n text) returns void language plpgsql as $$
begin
  perform pg_temp.login_as(k);
  perform public.sign_evolution_note(pg_temp.v(n));
  perform pg_temp.logout();
end $$;
create function pg_temp.odo(k text, p text, p_at timestamptz default null) returns jsonb language plpgsql as $$
declare r jsonb;
begin
  perform pg_temp.login_as(k);
  r := public.odontogram(pg_temp.v(p), p_at);
  perform pg_temp.logout();
  return r;
end $$;
create function pg_temp.notes(k text, p text) returns jsonb language plpgsql as $$
declare r jsonb;
begin
  perform pg_temp.login_as(k);
  r := public.evolution_notes(pg_temp.v(p));
  perform pg_temp.logout();
  return r;
end $$;
create function pg_temp.st(e text) returns text language sql stable as $$
  select status from public.odontogram_entries where id = pg_temp.v(e)
$$;
create function pg_temp.reopen(k text, e text, p_reason text) returns uuid language plpgsql as $$
declare r uuid;
begin
  perform pg_temp.login_as(k);
  r := public.reopen_odontogram_entry(pg_temp.v(e), p_reason);
  perform pg_temp.logout();
  return r;
end $$;

-- ---------------------------------------------------------------- entorno ----
select pg_temp.assert_true(
  not has_table_privilege('authenticated', 'public.odontogram_entries', 'UPDATE')
  and has_function_privilege('authenticated', 'public.reopen_odontogram_entry(uuid,text)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.reopen_odontogram_entry(uuid,text)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'private.check_note_plan(public.patients,jsonb,boolean)', 'EXECUTE'),
  'lo realizado y lo reabierto solo se escriben por RPC');

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
select '00000000-0000-0000-0000-000000000000', pg_temp.uid(k), 'authenticated', 'authenticated', k || '.fu@example.test', '', now(),
  '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''
from unnest(array['owner_a', 'reception_a', 'doctor_a', 'doctor2_a', 'owner_b', 'super', 'intern_a', 'admin_a']) as k;
insert into private.platform_admins (user_id, note) values (pg_temp.uid('super'), 'prueba seguimiento del plan');

select pg_temp.login_as('owner_a');
select set_config('fu.a', (public.create_tenant('Clínica Plan A', 'clinic', 'fu-test-a')).id::text, true);
select pg_temp.login_as('owner_b');
select set_config('fu.b', (public.create_tenant('Clínica Plan B', 'clinic', 'fu-test-b')).id::text, true);
select pg_temp.logout();
insert into public.memberships (tenant_id, user_id, role) values
  (pg_temp.v('a'), pg_temp.uid('reception_a'), 'reception'),
  (pg_temp.v('a'), pg_temp.uid('doctor_a'), 'doctor'),
  (pg_temp.v('a'), pg_temp.uid('doctor2_a'), 'doctor_collab'),
  (pg_temp.v('a'), pg_temp.uid('intern_a'), 'doctor_intern'),
  (pg_temp.v('a'), pg_temp.uid('admin_a'), 'admin');
update public.profiles set full_name = 'Dra. Ana Prueba', professional_license = '1234567' where id = pg_temp.uid('doctor_a');
select set_config('fu.d1', (select id::text from public.memberships where user_id = pg_temp.uid('doctor_a')), true);
select set_config('fu.in', (select id::text from public.memberships where user_id = pg_temp.uid('intern_a')), true);
select set_config('fu.ow', (select id::text from public.memberships where user_id = pg_temp.uid('owner_a')), true);
insert into public.treatments (tenant_id, category, name, price_mxn) values (pg_temp.v('a'), 'restauracion', 'Resina', 1200);
select set_config('fu.t', (select id::text from public.treatments where tenant_id = pg_temp.v('a')), true);

select pg_temp.login_as('reception_a');
select set_config('fu.p1', (public.create_patient(pg_temp.v('a'), 'Paciente Plan', 'papel', p_primary_doctor => pg_temp.v('d1'))).id::text, true);
select set_config('fu.p2', (public.create_patient(pg_temp.v('a'), 'Otro Paciente', 'papel', p_primary_doctor => pg_temp.v('d1'))).id::text, true);
select set_config('fu.p3', (public.create_patient(pg_temp.v('a'), 'Paciente Del Pasante', 'papel', p_primary_doctor => pg_temp.v('in'))).id::text, true);

-- Marcas: hallazgo caries 46-O; plan resina 46-O (con tratamiento) y endodoncia 16; plan en p2 y p3.
select pg_temp.login_as('doctor_a');
select public.record_odontogram_entries(pg_temp.v('p1'), '[{"tooth":46,"surface":"O","condition":"caries","layer":"finding"}]'::jsonb);
select public.record_odontogram_entries(pg_temp.v('p1'), format('[{"tooth":46,"surface":"O","condition":"resina","layer":"plan","treatment_id":"%s"},
  {"tooth":16,"condition":"endodoncia","layer":"plan"}]', pg_temp.v('t'))::jsonb);
select public.record_odontogram_entries(pg_temp.v('p2'), '[{"tooth":26,"condition":"corona","layer":"plan"}]'::jsonb);
select pg_temp.login_as('intern_a');
select public.record_odontogram_entries(pg_temp.v('p3'), '[{"tooth":11,"surface":"V","condition":"resina","layer":"plan"}]'::jsonb);
select pg_temp.logout();
select set_config('fu.car', (select id::text from public.odontogram_entries where patient_id = pg_temp.v('p1') and condition = 'caries'), true);
select set_config('fu.e46', (select id::text from public.odontogram_entries where patient_id = pg_temp.v('p1') and condition = 'resina'), true);
select set_config('fu.e16', (select id::text from public.odontogram_entries where patient_id = pg_temp.v('p1') and condition = 'endodoncia'), true);
select set_config('fu.ep2', (select id::text from public.odontogram_entries where patient_id = pg_temp.v('p2')), true);
select set_config('fu.ep3', (select id::text from public.odontogram_entries where patient_id = pg_temp.v('p3')), true);

-- La resina 46 entra a un presupuesto (la dueña).
select pg_temp.login_as('owner_a');
select set_config('fu.q1', (public.save_quote(null, pg_temp.v('p1'), null,
  format('[{"concept":"Resina 46","quantity":1,"unit_price":1200,"plan_entries":["%s"]}]', pg_temp.v('e46'))::jsonb, 'Plan')).id::text, true);
select pg_temp.logout();

-- ------------------------------------------------------- borrador con plan ----
select set_config('fu.n1', pg_temp.save('doctor_a', 'p1',
  format('{"procedimiento":"Resina y endodoncia","evolucion":"Sin dolor","plan":["%s","%s"]}', pg_temp.v('e46'), pg_temp.v('e16')))::text, true);
select pg_temp.assert_true(pg_temp.st('e46') = 'active' and pg_temp.st('e16') = 'active',
  'en borrador el odontograma no cambia');
select pg_temp.assert_true(
  (select jsonb_array_length(pg_temp.notes('doctor_a', 'p1') -> 'plan_pending') = 2)
  and (select (x ->> 'treatment_name') = 'Resina' from jsonb_array_elements(pg_temp.notes('doctor_a', 'p1') -> 'plan_pending') x where x ->> 'tooth' = '46'),
  'la nota ofrece el plan pendiente con su tratamiento');

-- Validaciones: de otro paciente (P0002), un hallazgo o ids mal formados (22023).
select pg_temp.bad('doctor_a', format($$select public.save_evolution_note(%L, '{"plan":["%s"]}'::jsonb)$$, pg_temp.v('p1'), pg_temp.v('ep2')), 'P0002', 'plan de otro paciente');
select pg_temp.bad('doctor_a', format($$select public.save_evolution_note(%L, '{"plan":["%s"]}'::jsonb)$$, pg_temp.v('p1'), pg_temp.v('car')), '22023', 'un hallazgo no es plan');
select pg_temp.bad('doctor_a', format($$select public.save_evolution_note(%L, '{"plan":["%s","%s"]}'::jsonb)$$, pg_temp.v('p1'), pg_temp.v('e46'), pg_temp.v('e46')), '22023', 'plan repetido');
select pg_temp.bad('doctor_a', format($$select public.save_evolution_note(%L, '{"plan":["no-es-id"]}'::jsonb)$$, pg_temp.v('p1')), '22023', 'id mal formado');
select pg_temp.bad('doctor_a', format($$select public.save_evolution_note(%L, '{"plan":"%s"}'::jsonb)$$, pg_temp.v('p1'), pg_temp.v('e46')), '22023', 'plan no es lista');

-- Otro borrador con la endodoncia (se firmará después de n1).
select set_config('fu.n2', pg_temp.save('doctor_a', 'p1',
  format('{"procedimiento":"Endodoncia","evolucion":"Bien","plan":["%s"]}', pg_temp.v('e16')))::text, true);

-- -------------------------------------------------------------- firmar ----
select pg_temp.sign('doctor_a', 'n1');
select pg_temp.assert_true(
  (select bool_and(o.status = 'done' and o.evolution_note_id = pg_temp.v('n1') and o.done_member = pg_temp.v('d1') and o.done_at = n.signed_at)
   from public.odontogram_entries o join public.evolution_notes n on n.id = pg_temp.v('n1')
   where o.id in (pg_temp.v('e46'), pg_temp.v('e16'))),
  'al firmar, el plan elegido queda realizado con la fecha y el doctor de la nota');
select pg_temp.assert_true(pg_temp.st('car') = 'active', 'el hallazgo no cambia');
select pg_temp.bad('doctor_a', format('select public.sign_evolution_note(%L)', pg_temp.v('n2')), '22023', 'no se firma si el plan ya no está pendiente');
select pg_temp.assert_true((select status = 'draft' from public.evolution_notes where id = pg_temp.v('n2')), 'la nota que falló sigue en borrador');
select pg_temp.bad('doctor_a', format($$select public.save_evolution_note(%L, '{"plan":["%s"]}'::jsonb, %L)$$, pg_temp.v('p1'), pg_temp.v('e16'), pg_temp.v('n2')), '22023', 'tampoco se guarda con plan ya realizado');
select pg_temp.assert_true(
  (select jsonb_array_length(pg_temp.notes('doctor_a', 'p1') -> 'plan_pending') = 0)
  and (select jsonb_array_length(x -> 'plan_done') = 2 from jsonb_array_elements(pg_temp.notes('doctor_a', 'p1') -> 'notes') x where x ->> 'id' = pg_temp.v('n1')::text),
  'la nota firmada dice lo que realizó y ya no queda plan pendiente');

-- El odontograma: lo realizado ocupa el lugar del hallazgo (46-O) y sale del plan.
select pg_temp.assert_true(
  (select count(*) = 1 and bool_and(x ->> 'id' = pg_temp.v('e46')::text and x ->> 'status' = 'done' and x ->> 'note_id' = pg_temp.v('n1')::text)
   from jsonb_array_elements(pg_temp.odo('doctor_a', 'p1') -> 'current') x where x ->> 'tooth' = '46')
  and (select count(*) = 0 from jsonb_array_elements(pg_temp.odo('doctor_a', 'p1') -> 'current') x where x ->> 'status' = 'active' and x ->> 'layer' = 'plan'),
  'el odontograma muestra lo realizado en lugar de la caries');
select pg_temp.assert_true(
  (select x ->> 'done_by' is not null from jsonb_array_elements(pg_temp.odo('reception_a', 'p1') -> 'log') x where x ->> 'id' = pg_temp.v('e46')::text),
  'el historial dice quién lo realizó (recepción lo ve, como el odontograma)');
-- Antes de la firma, como estaba.
select pg_temp.assert_true(
  (select count(*) = 2 from jsonb_array_elements(pg_temp.odo('doctor_a', 'p1',
    (select signed_at from public.evolution_notes where id = pg_temp.v('n1'))) -> 'current') x
   where x ->> 'status' = 'active' and x ->> 'layer' = 'plan'),
  'el historial por fecha muestra el plan pendiente antes de la firma');

-- El presupuesto que ya tenía la resina se vuelve a guardar; uno nuevo no la toma.
select pg_temp.login_as('owner_a');
select public.save_quote(pg_temp.v('q1'), pg_temp.v('p1'), null,
  format('[{"concept":"Resina 46","quantity":1,"unit_price":1300,"plan_entries":["%s"]}]', pg_temp.v('e46'))::jsonb, 'Plan');
select pg_temp.logout();
select pg_temp.bad('owner_a', format($$select public.save_quote(null, %L, null, '[{"concept":"Resina","quantity":1,"unit_price":1,"plan_entries":["%s"]}]'::jsonb, 'Otro')$$,
  pg_temp.v('p1'), pg_temp.v('e46')), '22023', 'lo realizado no entra a un presupuesto nuevo');
select pg_temp.bad('owner_a', format($$select public.save_quote(null, %L, null, '[{"concept":"Endo","quantity":1,"unit_price":1,"plan_entries":["%s"]}]'::jsonb, 'Otro')$$,
  pg_temp.v('p1'), pg_temp.v('e16')), '22023', 'lo realizado sin presupuesto tampoco entra a uno nuevo');

-- ------------------------------------------- la tabla no se cambia a mano ----
select pg_temp.expect_error(format($$update public.odontogram_entries set status = 'active', evolution_note_id = null, done_at = null, done_member = null where id = %L$$, pg_temp.v('e46')), '42501', 'realizado no regresa a pendiente sin «Reabrir»');
select pg_temp.expect_error(format($$update public.odontogram_entries set status = 'done', evolution_note_id = %L, done_at = now(), done_member = %L where id = %L$$, pg_temp.v('n2'), pg_temp.v('d1'), pg_temp.v('ep2')), '42501', 'no se realiza con una nota de otro paciente');
select pg_temp.login_as('doctor_a');
select public.record_odontogram_entries(pg_temp.v('p1'), '[{"tooth":17,"condition":"corona","layer":"plan"}]'::jsonb);
select pg_temp.logout();
select set_config('fu.e17', (select id::text from public.odontogram_entries where patient_id = pg_temp.v('p1') and tooth = 17), true);
select pg_temp.expect_error(format($$update public.odontogram_entries set status = 'done', evolution_note_id = %L, done_at = now(), done_member = %L where id = %L$$, pg_temp.v('n2'), pg_temp.v('d1'), pg_temp.v('e17')), '42501', 'no se realiza con una nota en borrador');
select pg_temp.expect_error(format($$update public.odontogram_entries set done_at = now() where id = %L$$, pg_temp.v('e16')), '42501', 'la fecha de realizado no cambia');
select pg_temp.expect_error(format($$delete from public.odontogram_entries where id = %L$$, pg_temp.v('e16')), '42501', 'no se borra');

-- -------------------------------------------------------------- reabrir ----
select pg_temp.bad('reception_a', format('select public.reopen_odontogram_entry(%L, %L)', pg_temp.v('e46'), 'error'), '42501', 'recepción no reabre');
select pg_temp.bad('admin_a', format('select public.reopen_odontogram_entry(%L, %L)', pg_temp.v('e46'), 'error'), '42501', 'administración no reabre');
select pg_temp.bad('doctor2_a', format('select public.reopen_odontogram_entry(%L, %L)', pg_temp.v('e46'), 'error'), 'P0002', 'otro doctor no ve al paciente');
select pg_temp.bad('owner_b', format('select public.reopen_odontogram_entry(%L, %L)', pg_temp.v('e46'), 'error'), 'P0002', 'otra clínica');
select pg_temp.bad('super', format('select public.reopen_odontogram_entry(%L, %L)', pg_temp.v('e46'), 'error'), 'P0002', 'el superadmin no ve datos clínicos');
select pg_temp.bad('doctor_a', format('select public.reopen_odontogram_entry(%L, %L)', pg_temp.v('e46'), '  '), '22023', 'reabrir exige motivo');
select pg_temp.bad('doctor_a', format('select public.reopen_odontogram_entry(%L, %L)', pg_temp.v('car'), 'error'), '22023', 'solo se reabre lo realizado');
select pg_temp.bad('doctor_a', format('select public.reopen_odontogram_entry(%L, %L)', gen_random_uuid(), 'error'), 'P0002', 'marca inexistente');

select set_config('fu.sha', (select content_sha256 from public.evolution_notes where id = pg_temp.v('n1')), true);
select set_config('fu.new46', pg_temp.reopen('owner_a', 'e46', 'Se marcó por error: la resina fue en 47')::text, true);
select pg_temp.assert_true(
  (select status = 'reopened' and reopen_reason = 'Se marcó por error: la resina fue en 47' and reopened_member = pg_temp.v('ow')
     and evolution_note_id = pg_temp.v('n1') and done_at is not null from public.odontogram_entries where id = pg_temp.v('e46')),
  'lo realizado queda reabierto con quién y por qué, sin perder la nota ni la fecha');
select pg_temp.assert_true(
  (select status = 'active' and layer = 'plan' and tooth = 46 and surface = 'O' and condition = 'resina' and treatment_id = pg_temp.v('t')
     and recorded_member = pg_temp.v('ow') from public.odontogram_entries where id = pg_temp.v('new46')),
  'vuelve al plan como pendiente, igual que antes');
select pg_temp.assert_true(
  exists (select 1 from public.quote_plan_entries where entry_id = pg_temp.v('new46') and quote_id = pg_temp.v('q1')),
  'sigue en el mismo presupuesto');
select pg_temp.assert_true(
  (select status = 'signed' and content_sha256 = current_setting('fu.sha') from public.evolution_notes where id = pg_temp.v('n1')),
  'la nota firmada no cambia');
select pg_temp.assert_true(
  (select x ->> 'status' = 'reopened' and x ->> 'reopen_reason' like 'Se marcó%'
   from jsonb_array_elements(pg_temp.notes('doctor_a', 'p1') -> 'notes') n, jsonb_array_elements(n -> 'plan_done') x
   where n ->> 'id' = pg_temp.v('n1')::text and x ->> 'id' = pg_temp.v('e46')::text),
  'la nota dice que se reabrió y por qué');
select pg_temp.assert_true(
  (select count(*) = 1 and bool_and(x ->> 'status' = 'active' and x ->> 'layer' = 'plan' and x ->> 'id' = pg_temp.v('new46')::text)
   from jsonb_array_elements(pg_temp.odo('doctor_a', 'p1') -> 'current') x where x ->> 'tooth' = '46' and x ->> 'condition' = 'resina')
  and (select count(*) = 1 from jsonb_array_elements(pg_temp.odo('doctor_a', 'p1') -> 'current') x where x ->> 'id' = pg_temp.v('car')::text),
  'el odontograma vuelve a mostrar la caries y la resina pendiente');
select pg_temp.bad('doctor_a', format('select public.reopen_odontogram_entry(%L, %L)', pg_temp.v('e46'), 'otra vez'), '22023', 'no se reabre dos veces');
select pg_temp.expect_error(format($$update public.odontogram_entries set status = 'done' where id = %L$$, pg_temp.v('e46')), '42501', 'reabierto no regresa a realizado');
-- La pendiente nueva se puede realizar con otra nota.
select set_config('fu.n3', pg_temp.save('doctor_a', 'p1',
  format('{"procedimiento":"Resina","evolucion":"Bien","plan":["%s"]}', pg_temp.v('new46')))::text, true);
select pg_temp.sign('doctor_a', 'n3');
select pg_temp.assert_true(pg_temp.st('new46') = 'done', 'lo reabierto se realiza con otra nota');

-- El pasante, en sus pacientes: realiza y reabre.
select set_config('fu.n4', pg_temp.save('intern_a', 'p3',
  format('{"procedimiento":"Resina","evolucion":"Bien","plan":["%s"]}', pg_temp.v('ep3')))::text, true);
select pg_temp.sign('intern_a', 'n4');
select pg_temp.reopen('intern_a', 'ep3', 'Falta pulir');
select pg_temp.assert_true(pg_temp.st('ep3') = 'reopened', 'el pasante reabre en sus pacientes');
select pg_temp.bad('intern_a', format('select public.reopen_odontogram_entry(%L, %L)', pg_temp.v('e16'), 'error'), 'P0002', 'el pasante no reabre en pacientes ajenos');

-- ------------------------------------------------- bitácora y auditoría ----
select pg_temp.assert_true(
  (select count(*) >= 2 from public.patient_access_log where patient_id = pg_temp.v('p1') and action = 'history_update'),
  'reabrir y firmar quedan en la bitácora del paciente');
select pg_temp.assert_true(
  (select count(*) = 2 and bool_and(coalesce(details, '{}'::jsonb) = '{}'::jsonb) from public.audit_logs where tenant_id = pg_temp.v('a') and action = 'odontogram.reopened'),
  'auditoría de reabrir sin pieza ni motivo');

select 'seguimiento del plan: todas las pruebas pasaron' as resultado;
rollback;
