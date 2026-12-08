-- =============================================================================
-- PRUEBAS · 20261207000100_plan_to_quote (plan → presupuesto, HC-C2a)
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
    when 'owner_a' then 'e1' when 'reception_a' then 'e2' when 'doctor_a' then 'e3' when 'doctor2_a' then 'e4'
    when 'owner_b' then 'e5' when 'super' then 'e6' when 'intern_a' then 'e7' end)::uuid;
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


create function pg_temp.v(k text) returns uuid language sql stable as $$ select current_setting('pq.' || k)::uuid $$;
-- Guarda un presupuesto (nuevo si p_quote es NULL) con partidas que llevan marcas del plan.
create function pg_temp.save(k text, p_quote uuid, p text, p_items text) returns uuid language plpgsql as $$
declare r uuid;
begin
  perform pg_temp.login_as(k);
  r := (public.save_quote(p_quote, pg_temp.v(p), null, p_items::jsonb, 'Plan')).id;
  perform pg_temp.logout();
  return r;
end $$;
create function pg_temp.bad(k text, p_quote uuid, p text, p_items text, p_state text, p_msg text) returns void language plpgsql as $$
begin
  perform pg_temp.login_as(k);
  perform pg_temp.expect_error(format($f$select public.save_quote(%L, %L, null, %L::jsonb, 'Plan')$f$, p_quote, pg_temp.v(p), p_items), p_state, p_msg);
  perform pg_temp.logout();
end $$;
-- Partida con marcas: item('Resina · 16', 'e16o', 'e16m').
create function pg_temp.item(p_concept text, variadic p_keys text[]) returns text language sql stable as $$
  select jsonb_build_object('concept', p_concept, 'quantity', 1, 'unit_price', 1000,
    'plan_entries', (select coalesce(jsonb_agg(pg_temp.v(k)), '[]'::jsonb) from unnest(p_keys) k))::text;
$$;
-- Lo que el odontograma muestra como presupuesto de una marca del plan (vista de la doctora).
create function pg_temp.quote_of(p_key text) returns jsonb language plpgsql as $$
declare r jsonb;
begin
  perform pg_temp.login_as('doctor_a');
  select c -> 'quote' into r
  from jsonb_array_elements(public.odontogram(pg_temp.v('p1')) -> 'current') c where c ->> 'id' = pg_temp.v(p_key)::text;
  perform pg_temp.logout();
  return r;
end $$;
create function pg_temp.folio(p_key text) returns text language sql as $$ select coalesce(pg_temp.quote_of(p_key) ->> 'folio', '') $$;
create function pg_temp.folio_of(p_quote text) returns text language sql stable as $$ select folio::text from public.quotes where id = pg_temp.v(p_quote) $$;

-- ---------------------------------------------------------------- entorno ----
select pg_temp.assert_true(
  has_table_privilege('authenticated', 'public.quote_plan_entries', 'SELECT')
  and not has_table_privilege('authenticated', 'public.quote_plan_entries', 'INSERT')
  and not has_table_privilege('authenticated', 'public.quote_plan_entries', 'UPDATE')
  and not has_table_privilege('authenticated', 'public.quote_plan_entries', 'DELETE')
  and not has_table_privilege('anon', 'public.quote_plan_entries', 'SELECT')
  and (select relrowsecurity from pg_class where oid = 'public.quote_plan_entries'::regclass)
  and has_function_privilege('authenticated', 'public.save_quote(uuid,uuid,uuid,jsonb,text,numeric,integer,date,text,uuid)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.save_quote(uuid,uuid,uuid,jsonb,text,numeric,integer,date,text,uuid)', 'EXECUTE'),
  'las ligas del plan solo se escriben por save_quote');

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
select '00000000-0000-0000-0000-000000000000', pg_temp.uid(k), 'authenticated', 'authenticated', k || '.pq@example.test', '', now(),
  '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''
from unnest(array['owner_a', 'reception_a', 'doctor_a', 'doctor2_a', 'owner_b', 'super', 'intern_a']) as k;
insert into private.platform_admins (user_id, note) values (pg_temp.uid('super'), 'prueba plan a presupuesto');

select pg_temp.login_as('owner_a');
select set_config('pq.a', (public.create_tenant('Clínica Plan A', 'clinic', 'pq-test-a')).id::text, true);
select pg_temp.login_as('owner_b');
select set_config('pq.b', (public.create_tenant('Clínica Plan B', 'clinic', 'pq-test-b')).id::text, true);
select pg_temp.logout();
insert into public.memberships (tenant_id, user_id, role) values
  (pg_temp.v('a'), pg_temp.uid('reception_a'), 'reception'),
  (pg_temp.v('a'), pg_temp.uid('doctor_a'), 'doctor'),
  (pg_temp.v('a'), pg_temp.uid('doctor2_a'), 'doctor_collab'),
  (pg_temp.v('a'), pg_temp.uid('intern_a'), 'doctor_intern');
select set_config('pq.d1', (select id::text from public.memberships where user_id = pg_temp.uid('doctor_a')), true);
select set_config('pq.in', (select id::text from public.memberships where user_id = pg_temp.uid('intern_a')), true);

select pg_temp.login_as('reception_a');
select set_config('pq.p1', (public.create_patient(pg_temp.v('a'), 'Paciente Plan', 'papel', p_primary_doctor => pg_temp.v('d1'))).id::text, true);
select set_config('pq.p2', (public.create_patient(pg_temp.v('a'), 'Otro Paciente Plan', 'papel', p_primary_doctor => pg_temp.v('d1'))).id::text, true);
select set_config('pq.p3', (public.create_patient(pg_temp.v('a'), 'Paciente Del Pasante', 'papel', p_primary_doctor => pg_temp.v('in'))).id::text, true);
select pg_temp.logout();
select pg_temp.login_as('owner_b');
select set_config('pq.pb', (public.create_patient(pg_temp.v('b'), 'Paciente Plan B', 'papel')).id::text, true);
select pg_temp.logout();

-- Marcas: plan en 16 (O y M), 46 y 11; un hallazgo; plan de otro paciente y de otra clínica.
select pg_temp.login_as('doctor_a');
select public.record_odontogram_entries(pg_temp.v('p1'), '[
  {"tooth":16,"surface":"O","condition":"resina","layer":"plan"},
  {"tooth":16,"surface":"M","condition":"resina","layer":"plan"},
  {"tooth":46,"condition":"endodoncia","layer":"plan"},
  {"tooth":11,"condition":"corona","layer":"plan"},
  {"tooth":36,"surface":"O","condition":"caries","layer":"finding"}]'::jsonb);
select public.record_odontogram_entries(pg_temp.v('p2'), '[{"tooth":26,"condition":"corona","layer":"plan"}]'::jsonb);
select pg_temp.login_as('intern_a');
select public.record_odontogram_entries(pg_temp.v('p3'), '[{"tooth":26,"condition":"corona","layer":"plan"}]'::jsonb);
select pg_temp.login_as('owner_b');
select public.record_odontogram_entries(pg_temp.v('pb'), '[{"tooth":26,"condition":"corona","layer":"plan"}]'::jsonb);
select pg_temp.logout();
select set_config('pq.e16o', (select id::text from public.odontogram_entries where patient_id = pg_temp.v('p1') and tooth = 16 and surface = 'O'), true);
select set_config('pq.e16m', (select id::text from public.odontogram_entries where patient_id = pg_temp.v('p1') and tooth = 16 and surface = 'M'), true);
select set_config('pq.e46', (select id::text from public.odontogram_entries where patient_id = pg_temp.v('p1') and tooth = 46), true);
select set_config('pq.e11', (select id::text from public.odontogram_entries where patient_id = pg_temp.v('p1') and tooth = 11), true);
select set_config('pq.e36', (select id::text from public.odontogram_entries where patient_id = pg_temp.v('p1') and tooth = 36), true);
select set_config('pq.ep2', (select id::text from public.odontogram_entries where patient_id = pg_temp.v('p2')), true);
select set_config('pq.ep3', (select id::text from public.odontogram_entries where patient_id = pg_temp.v('p3')), true);
select set_config('pq.epb', (select id::text from public.odontogram_entries where patient_id = pg_temp.v('pb')), true);

-- ----------------------------------------------------------- crear y ligar ----
-- Recepción crea el presupuesto desde el plan (hace presupuestos y ve el odontograma).
select set_config('pq.q1', pg_temp.save('reception_a', null, 'p1',
  '[' || pg_temp.item('Resina · 16 OM', 'e16o', 'e16m') || ',' || pg_temp.item('Endodoncia · 46', 'e46') || ']')::text, true);
select pg_temp.assert_true((select count(*) = 3 from public.quote_plan_entries where quote_id = pg_temp.v('q1')), 'las partidas quedan ligadas a sus marcas');
select pg_temp.assert_true(pg_temp.folio('e16o') = pg_temp.folio_of('q1') and pg_temp.folio('e46') = pg_temp.folio_of('q1')
  and pg_temp.folio('e11') = '', 'el odontograma dice en qué presupuesto está cada marca');
select pg_temp.assert_true((select array_agg(k order by k) = array['folio', 'id'] from jsonb_object_keys(pg_temp.quote_of('e46')) k),
  'el odontograma solo da id y folio, sin montos');
-- Partida sin marcas, como siempre.
select pg_temp.save('doctor_a', null, 'p1', '[{"concept":"Limpieza","quantity":1,"unit_price":500}]');

-- -------------------------------------------------------------- reglas ----
select pg_temp.bad('doctor_a', null, 'p1', '[' || pg_temp.item('Otra vez', 'e46') || ']', '22023', 'una marca no entra a dos presupuestos vigentes');
select pg_temp.bad('doctor_a', null, 'p1', '[' || pg_temp.item('Hallazgo', 'e36') || ']', '22023', 'un hallazgo no se presupuesta');
select pg_temp.bad('doctor_a', null, 'p1', '[' || pg_temp.item('Doble', 'e11', 'e11') || ']', '22023', 'la misma marca dos veces');
select pg_temp.bad('doctor_a', null, 'p1', '[' || pg_temp.item('Ajena', 'ep2') || ']', 'P0002', 'marca de otro paciente');
select pg_temp.bad('doctor_a', null, 'p1', '[' || pg_temp.item('Otra clínica', 'epb') || ']', 'P0002', 'marca de otra clínica');
select pg_temp.bad('doctor_a', null, 'p1', format('[{"concept":"X","quantity":1,"unit_price":1,"plan_entries":"%s"}]', pg_temp.v('e11')), '22023', 'plan_entries debe ser una lista');
select pg_temp.bad('doctor_a', null, 'p1', format('[{"concept":"X","quantity":1,"unit_price":1,"plan_entries":["%s"]}]', gen_random_uuid()), 'P0002', 'marca que no existe');
select pg_temp.bad('intern_a', null, 'p3', '[' || pg_temp.item('Pasante', 'ep3') || ']', '42501', 'el pasante no hace presupuestos (ni de su paciente)');
select pg_temp.bad('doctor2_a', null, 'p1', '[' || pg_temp.item('Otro doctor', 'e11') || ']', 'P0002', 'otro doctor no ve al paciente');
select pg_temp.bad('owner_b', null, 'p1', '[' || pg_temp.item('Otra clínica', 'e11') || ']', 'P0002', 'otra clínica no');
select pg_temp.bad('super', null, 'p1', '[' || pg_temp.item('Super', 'e11') || ']', 'P0002', 'el superadmin no');
-- Marca anulada: ya no está en el plan.
select pg_temp.login_as('doctor_a');
select public.record_odontogram_entries(pg_temp.v('p1'), '[{"tooth":21,"condition":"implante","layer":"plan"}]'::jsonb);
select pg_temp.logout();
select set_config('pq.e21', (select id::text from public.odontogram_entries where patient_id = pg_temp.v('p1') and tooth = 21), true);
select pg_temp.login_as('doctor_a');
select public.void_odontogram_entry(pg_temp.v('e21'), 'Error de captura');
select pg_temp.logout();
select pg_temp.bad('doctor_a', null, 'p1', '[' || pg_temp.item('Anulada', 'e21') || ']', '22023', 'una marca anulada no se presupuesta');
-- Solo las clínicas de prueba: en el proyecto real ya hay ligas de otras clínicas.
select pg_temp.assert_true((select count(*) = 3 from public.quote_plan_entries where tenant_id in (pg_temp.v('a'), pg_temp.v('b'))), 'los intentos fallidos no dejan ligas');

-- ------------------------------------------------------------- editar ----
-- Editar el mismo presupuesto vuelve a ligar sus marcas (no choca consigo mismo) y suelta las quitadas.
select pg_temp.save('doctor_a', pg_temp.v('q1'), 'p1', '[' || pg_temp.item('Endodoncia · 46', 'e46') || ',' || pg_temp.item('Corona · 11', 'e11') || ']');
select pg_temp.assert_true(pg_temp.folio('e16o') = '' and pg_temp.folio('e46') = pg_temp.folio_of('q1') and pg_temp.folio('e11') = pg_temp.folio_of('q1'),
  'al editar, lo quitado vuelve a estar libre y lo agregado queda ligado');

-- ------------------------------------------------- perdido y reabierto ----
select pg_temp.login_as('doctor_a');
select public.set_quote_status(pg_temp.v('q1'), 'presentado');
select public.set_quote_status(pg_temp.v('q1'), 'perdido', 'Muy caro');
select pg_temp.logout();
select pg_temp.assert_true(pg_temp.folio('e46') = '' and pg_temp.folio('e11') = '', 'un presupuesto perdido libera sus marcas');
select set_config('pq.q2', pg_temp.save('doctor_a', null, 'p1', '[' || pg_temp.item('Endodoncia · 46', 'e46') || ']')::text, true);
select pg_temp.assert_true(pg_temp.folio('e46') = pg_temp.folio_of('q2'), 'la marca liberada entra a otro presupuesto');
-- Reabrir el perdido: suelta la 46 (ya está en q2) y conserva la 11 y sus partidas.
select pg_temp.login_as('doctor_a');
select public.set_quote_status(pg_temp.v('q1'), 'presentado');
select pg_temp.logout();
select pg_temp.assert_true(
  exists (select 1 from public.quote_plan_entries where quote_id = pg_temp.v('q1') and entry_id = pg_temp.v('e11'))
  and not exists (select 1 from public.quote_plan_entries where quote_id = pg_temp.v('q1') and entry_id = pg_temp.v('e46'))
  and (select count(*) = 2 from public.quote_items where quote_id = pg_temp.v('q1'))
  and pg_temp.folio('e46') = pg_temp.folio_of('q2') and pg_temp.folio('e11') = pg_temp.folio_of('q1'),
  'al reabrir, se suelta lo que ya está en otro presupuesto y las partidas se conservan');

-- --------------------------------------------------------------- RLS ----
-- Se leen como las partidas: quien ve el presupuesto; nadie más.
create function pg_temp.links_seen(k text) returns int language plpgsql as $$
declare n int;
begin
  perform pg_temp.login_as(k);
  select count(*) into n from public.quote_plan_entries;
  perform pg_temp.logout();
  return n;
end $$;
select pg_temp.assert_true(pg_temp.links_seen('doctor_a') = 2 and pg_temp.links_seen('reception_a') = 2 and pg_temp.links_seen('owner_a') = 2,
  'la clínica ve las ligas de sus presupuestos (' || pg_temp.links_seen('doctor_a') || ')');
select pg_temp.assert_true(pg_temp.links_seen('doctor2_a') = 0, 'otro doctor no ve las ligas de pacientes ajenos');
select pg_temp.assert_true(pg_temp.links_seen('intern_a') = 0, 'el pasante no ve presupuestos ni sus ligas');
select pg_temp.assert_true(pg_temp.links_seen('owner_b') = 0 and pg_temp.links_seen('super') = 0, 'otra clínica y el superadmin no las ven');
select pg_temp.login_as('doctor_a');
select pg_temp.expect_error(format($$delete from public.quote_plan_entries where quote_id = %L$$, pg_temp.v('q1')), '42501', 'las ligas no se borran directo');
select pg_temp.logout();

select 'plan a presupuesto: todas las pruebas pasaron' as resultado;
rollback;
