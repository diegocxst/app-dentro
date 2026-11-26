-- =============================================================================
-- PRUEBAS · 20261126000300_quote_doctor_attended (doctor del presupuesto y «Atendió», M4-D)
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
create function pg_temp.items() returns jsonb language sql immutable as $$
  select '[{"concept":"Limpieza","quantity":1,"unit_price":800}]'::jsonb
$$;
-- Guarda un presupuesto como el actor y devuelve su id.
create function pg_temp.save(k text, p_quote text, p_patient text, p_doctor text, p_attended text default null) returns uuid language plpgsql as $$
declare v uuid;
begin
  perform pg_temp.login_as(k);
  v := (public.save_quote(
    case when p_quote is null then null else pg_temp.v(p_quote) end, pg_temp.v(p_patient),
    case when p_doctor is null then null else pg_temp.v(p_doctor) end, pg_temp.items(), 'Prueba',
    p_attended_by => case when p_attended is null then null else pg_temp.v(p_attended) end)).id;
  perform pg_temp.logout();
  return v;
end $$;
create function pg_temp.q(k text) returns public.quotes language sql stable as $$ select * from public.quotes where id = pg_temp.v(k) $$;

-- ---------------------------------------------------------------- entorno ----
select pg_temp.assert_true(
  not has_function_privilege('anon', 'public.save_quote(uuid,uuid,uuid,jsonb,text,numeric,integer,date,text,uuid)', 'EXECUTE')
  and has_function_privilege('authenticated', 'public.save_quote(uuid,uuid,uuid,jsonb,text,numeric,integer,date,text,uuid)', 'EXECUTE')
  and not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                  where n.nspname = 'public' and p.proname = 'save_quote' and p.pronargs = 9)
  and not has_table_privilege('authenticated', 'public.quotes', 'UPDATE'),
  'save_quote nuevo, sin la versión anterior y sin escritura directa');

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
select '00000000-0000-0000-0000-000000000000', pg_temp.uid(k), 'authenticated', 'authenticated', k || '.qa@example.test', '', now(),
  '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''
from unnest(array['owner_a', 'reception_a', 'doctor_a', 'doctor2_a', 'owner_b', 'super']) as k;
insert into private.platform_admins (user_id, note) values (pg_temp.uid('super'), 'prueba doctor y atendió');

select pg_temp.login_as('owner_a');
select set_config('qa.a', (public.create_tenant('Clínica Atendió A', 'clinic', 'qa-test-a')).id::text, true);
select pg_temp.login_as('owner_b');
select set_config('qa.b', (public.create_tenant('Clínica Atendió B', 'clinic', 'qa-test-b')).id::text, true);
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
select set_config('qa.p1', (public.create_patient(pg_temp.v('a'), 'Paciente Con Tratante', 'papel', p_primary_doctor => pg_temp.v('d1'))).id::text, true);
select set_config('qa.p2', (public.create_patient(pg_temp.v('a'), 'Paciente Sin Tratante', 'papel')).id::text, true);
select pg_temp.logout();

-- ------------------------------------------------- paciente con tratante ----
select set_config('qa.q1', pg_temp.save('reception_a', null, 'p1', 'd2')::text, true);
select pg_temp.assert_true((pg_temp.q('q1')).doctor_id = pg_temp.v('d1'), 'recepción: sale a nombre del tratante aunque mande otro doctor');
select pg_temp.assert_true((pg_temp.q('q1')).attended_by = pg_temp.v('rec'), '«Atendió» por omisión: quien captura');

select set_config('qa.q2', pg_temp.save('reception_a', null, 'p1', null, 'd2')::text, true);
select pg_temp.assert_true((pg_temp.q('q2')).doctor_id = pg_temp.v('d1') and (pg_temp.q('q2')).attended_by = pg_temp.v('d2'),
  'otro doctor puede figurar como quien atendió, sin cambiar el doctor');

select set_config('qa.q3', pg_temp.save('owner_a', null, 'p1', 'd2')::text, true);
select pg_temp.assert_true((pg_temp.q('q3')).doctor_id = pg_temp.v('d2'), 'la gerencia puede poner a un especialista');
select pg_temp.assert_true((select primary_doctor_id = pg_temp.v('d1') from public.patients where id = pg_temp.v('p1')), 'el tratante no cambia');
select pg_temp.assert_true((select count(*) = 1 and bool_and(details = '{}'::jsonb) from public.audit_logs
  where action = 'quote.doctor_override' and entity_id = pg_temp.v('q3')::text), 'el cambio de doctor queda en la auditoría, sin datos');

-- Editar: recepción conserva el doctor; la gerencia lo cambia.
select pg_temp.save('reception_a', 'q3', 'p1', 'd1');
select pg_temp.assert_true((pg_temp.q('q3')).doctor_id = pg_temp.v('d2'), 'al editar, recepción no cambia el doctor');
select pg_temp.save('owner_a', 'q1', 'p1', 'd2');
select pg_temp.assert_true((pg_temp.q('q1')).doctor_id = pg_temp.v('d2'), 'al editar, la gerencia sí lo cambia');
select pg_temp.assert_true((select count(*) = 1 from public.audit_logs where action = 'quote.doctor_override' and entity_id = pg_temp.v('q1')::text),
  'también queda en la auditoría');
select pg_temp.assert_true((pg_temp.q('q1')).attended_by = pg_temp.v('rec'), 'al editar se conserva quién atendió');

-- Un doctor queda él mismo.
select set_config('qa.q4', pg_temp.save('doctor_a', null, 'p1', 'd2')::text, true);
select pg_temp.assert_true((pg_temp.q('q4')).doctor_id = pg_temp.v('d1') and (pg_temp.q('q4')).attended_by = pg_temp.v('d1'), 'el doctor hace los suyos');

-- --------------------------------------------------- paciente sin tratante ----
select set_config('qa.q5', pg_temp.save('reception_a', null, 'p2', 'd2')::text, true);
select pg_temp.assert_true((pg_temp.q('q5')).doctor_id = pg_temp.v('d2'), 'sin tratante: el doctor elegido');
select pg_temp.assert_true((select primary_doctor_id = pg_temp.v('d2') from public.patients where id = pg_temp.v('p2')), 'y queda como su tratante');
select pg_temp.assert_true((select count(*) >= 1 from public.patient_access_log where patient_id = pg_temp.v('p2') and action = 'update'), 'con registro en la bitácora');
select set_config('qa.q6', pg_temp.save('reception_a', null, 'p2', 'd1')::text, true);
select pg_temp.assert_true((pg_temp.q('q6')).doctor_id = pg_temp.v('d2'), 'los siguientes ya salen a nombre del tratante');

-- ------------------------------------------------------------- validación ----
select pg_temp.login_as('reception_a');
select pg_temp.expect_error(format($$select public.save_quote(null, %L, null, %L::jsonb, 'X', p_attended_by => %L)$$,
  pg_temp.v('p1'), pg_temp.items(), pg_temp.v('ownb')), '22023', '«Atendió» de otra clínica');
select pg_temp.expect_error(format($$select public.save_quote(null, %L, null, %L::jsonb, 'X', p_attended_by => %L)$$,
  pg_temp.v('p1'), pg_temp.items(), gen_random_uuid()), '22023', '«Atendió» que no existe');
select pg_temp.logout();
update public.memberships set status = 'revoked' where id = pg_temp.v('d2');
select pg_temp.login_as('reception_a');
select pg_temp.expect_error(format($$select public.save_quote(null, %L, null, %L::jsonb, 'X', p_attended_by => %L)$$,
  pg_temp.v('p1'), pg_temp.items(), pg_temp.v('d2')), '22023', '«Atendió» inactivo');
select pg_temp.logout();
update public.memberships set status = 'active' where id = pg_temp.v('d2');
select pg_temp.login_as('owner_b');
select pg_temp.expect_error(format($$select public.save_quote(null, %L, null, %L::jsonb, 'X')$$, pg_temp.v('p1'), pg_temp.items()), 'P0002', 'otra clínica no hace presupuestos aquí');
select pg_temp.logout();

-- ------------------------------------------------------------------ RLS ----
select pg_temp.assert_true(pg_temp.seen('doctor_a', format('select count(*) from public.quotes where patient_id = %L', pg_temp.v('p1'))) = 4, 'el tratante ve los de su paciente');
select pg_temp.assert_true(pg_temp.seen('doctor2_a', format('select count(*) from public.quotes where patient_id = %L', pg_temp.v('p1'))) = 0, 'otro doctor no ve los de un paciente ajeno');
select pg_temp.assert_true(pg_temp.seen('owner_b', 'select count(*) from public.quotes where attended_by is not null') = 0, 'otra clínica no los ve');
select pg_temp.assert_true(pg_temp.seen('super', 'select count(*) from public.quotes') = 0, 'el superadmin no los ve');

select 'doctor y atendió: todas las pruebas pasaron' as resultado;
rollback;
