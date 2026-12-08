-- =============================================================================
-- PRUEBAS · 20261208000100_perio_history (periodonto e historial por fecha, HC-C2b)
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
    when 'owner_a' then 'f1' when 'reception_a' then 'f2' when 'doctor_a' then 'f3' when 'doctor2_a' then 'f4'
    when 'owner_b' then 'f5' when 'super' then 'f6' when 'intern_a' then 'f7' end)::uuid;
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



create function pg_temp.v(k text) returns uuid language sql stable as $$ select current_setting('pr.' || k)::uuid $$;
-- Captura del periodonto: rec('doctor_a', 'p1', '[{"tooth":16,...}]').
create function pg_temp.rec(k text, p text, p_json text) returns int language plpgsql as $$
declare n int;
begin
  perform pg_temp.login_as(k);
  n := public.record_perio_entries(pg_temp.v(p), p_json::jsonb);
  perform pg_temp.logout();
  return n;
end $$;
create function pg_temp.bad(k text, p text, p_json text, p_state text, p_msg text) returns void language plpgsql as $$
begin
  perform pg_temp.login_as(k);
  perform pg_temp.expect_error(format($f$select public.record_perio_entries(%L, %L::jsonb)$f$, pg_temp.v(p), p_json), p_state, p_msg);
  perform pg_temp.logout();
end $$;
-- Lo que ve un actor en odontogram (con fecha y zona opcionales).
create function pg_temp.odo(k text, p text, p_at timestamptz default null, p_tz text default 'America/Mexico_City') returns jsonb language plpgsql as $$
declare r jsonb;
begin
  perform pg_temp.login_as(k);
  r := public.odontogram(pg_temp.v(p), p_at, p_tz);
  perform pg_temp.logout();
  return r;
end $$;
-- «pieza:sondaje:sangrado:movilidad» del periodonto vigente, ordenado.
create function pg_temp.perio(j jsonb) returns text language sql immutable as $$
  select coalesce(string_agg(format('%s:%s:%s:%s', x ->> 'tooth', x ->> 'probing_max_mm', x ->> 'bleeding', x ->> 'mobility'), ' ' order by (x ->> 'tooth')::int), '')
  from jsonb_array_elements(j -> 'perio') x;
$$;
-- «pieza+superficie:condición» de lo vigente, ordenado.
create function pg_temp.marks(j jsonb) returns text language sql immutable as $$
  select coalesce(string_agg(format('%s%s:%s', x ->> 'tooth', coalesce(x ->> 'surface', ''), x ->> 'condition'), ' ' order by x ->> 'tooth', x ->> 'surface'), '')
  from jsonb_array_elements(j -> 'current') x;
$$;

-- ---------------------------------------------------------------- entorno ----
select pg_temp.assert_true(
  not has_table_privilege('authenticated', 'public.perio_entries', 'SELECT')
  and not has_table_privilege('authenticated', 'public.perio_entries', 'INSERT')
  and not has_table_privilege('authenticated', 'public.perio_entries', 'UPDATE')
  and not has_table_privilege('authenticated', 'public.perio_entries', 'DELETE')
  and not has_table_privilege('anon', 'public.perio_entries', 'SELECT')
  and (select relrowsecurity from pg_class where oid = 'public.perio_entries'::regclass)
  and has_function_privilege('authenticated', 'public.record_perio_entries(uuid,jsonb)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.record_perio_entries(uuid,jsonb)', 'EXECUTE')
  and has_function_privilege('authenticated', 'public.odontogram(uuid,timestamptz,text)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.odontogram(uuid,timestamptz,text)', 'EXECUTE')
  and to_regprocedure('public.odontogram(uuid)') is null,
  'el periodonto solo se lee y se escribe por RPC');

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
select '00000000-0000-0000-0000-000000000000', pg_temp.uid(k), 'authenticated', 'authenticated', k || '.pr@example.test', '', now(),
  '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''
from unnest(array['owner_a', 'reception_a', 'doctor_a', 'doctor2_a', 'owner_b', 'super', 'intern_a']) as k;
insert into private.platform_admins (user_id, note) values (pg_temp.uid('super'), 'prueba periodonto');

select pg_temp.login_as('owner_a');
select set_config('pr.a', (public.create_tenant('Clínica Perio A', 'clinic', 'pr-test-a')).id::text, true);
select pg_temp.login_as('owner_b');
select set_config('pr.b', (public.create_tenant('Clínica Perio B', 'clinic', 'pr-test-b')).id::text, true);
select pg_temp.logout();
insert into public.memberships (tenant_id, user_id, role) values
  (pg_temp.v('a'), pg_temp.uid('reception_a'), 'reception'),
  (pg_temp.v('a'), pg_temp.uid('doctor_a'), 'doctor'),
  (pg_temp.v('a'), pg_temp.uid('doctor2_a'), 'doctor_collab'),
  (pg_temp.v('a'), pg_temp.uid('intern_a'), 'doctor_intern');
select set_config('pr.d1', (select id::text from public.memberships where user_id = pg_temp.uid('doctor_a')), true);
select set_config('pr.in', (select id::text from public.memberships where user_id = pg_temp.uid('intern_a')), true);

select pg_temp.login_as('reception_a');
select set_config('pr.p1', (public.create_patient(pg_temp.v('a'), 'Paciente Perio', 'papel', p_primary_doctor => pg_temp.v('d1'))).id::text, true);
select set_config('pr.p2', (public.create_patient(pg_temp.v('a'), 'Paciente Historial', 'papel', p_primary_doctor => pg_temp.v('d1'))).id::text, true);
select set_config('pr.p3', (public.create_patient(pg_temp.v('a'), 'Paciente Del Pasante', 'papel', p_primary_doctor => pg_temp.v('in'))).id::text, true);
select pg_temp.logout();

-- ------------------------------------------------------------- capturar ----
select pg_temp.assert_true(pg_temp.rec('doctor_a', 'p1', '[
  {"tooth":16,"probing_max_mm":3,"bleeding":false,"mobility":0},
  {"tooth":46,"probing_max_mm":5,"bleeding":true,"mobility":1}]') = 2, 'la doctora captura dos piezas');
select pg_temp.assert_true(pg_temp.rec('owner_a', 'p1', '[{"tooth":11,"probing_max_mm":2,"bleeding":false,"mobility":0}]') = 1, 'la dueña captura');
select pg_temp.assert_true(pg_temp.rec('intern_a', 'p3', '[{"tooth":55,"probing_max_mm":2,"bleeding":false,"mobility":0}]') = 1, 'el pasante captura en su paciente (temporal)');
select pg_temp.assert_true(pg_temp.perio(pg_temp.odo('doctor_a', 'p1')) = '11:2:false:0 16:3:false:0 46:5:true:1', 'lo vigente por pieza');

-- Capturar otra vez es una versión nueva: lo vigente cambia y lo anterior queda.
select pg_temp.rec('doctor_a', 'p1', '[{"tooth":16,"probing_max_mm":6,"bleeding":true,"mobility":2}]');
select pg_temp.assert_true(pg_temp.perio(pg_temp.odo('doctor_a', 'p1')) = '11:2:false:0 16:6:true:2 46:5:true:1', 'la última captura es la vigente');
select pg_temp.assert_true(
  (select count(*) = 2 from jsonb_array_elements(pg_temp.odo('doctor_a', 'p1') -> 'perio_log') x where (x ->> 'tooth')::int = 16)
  and (pg_temp.odo('doctor_a', 'p1') -> 'perio' -> 1 ->> 'recorded_by') is not null,
  'el historial conserva las dos capturas de la 16 y dice quién');

-- Datos inválidos.
select pg_temp.bad('doctor_a', 'p1', '[{"tooth":19,"probing_max_mm":3,"bleeding":false,"mobility":0}]', '22023', 'pieza FDI inválida');
select pg_temp.bad('doctor_a', 'p1', '[{"tooth":16,"probing_max_mm":16,"bleeding":false,"mobility":0}]', '22023', 'sondaje de más de 15 mm');
select pg_temp.bad('doctor_a', 'p1', '[{"tooth":16,"probing_max_mm":-1,"bleeding":false,"mobility":0}]', '22023', 'sondaje negativo');
select pg_temp.bad('doctor_a', 'p1', '[{"tooth":16,"probing_max_mm":3,"bleeding":false,"mobility":4}]', '22023', 'movilidad mayor a III');
select pg_temp.bad('doctor_a', 'p1', '[{"tooth":16,"probing_max_mm":3,"bleeding":"si","mobility":0}]', '22023', 'sangrado no es sí/no');
select pg_temp.bad('doctor_a', 'p1', '[{"tooth":16,"probing_max_mm":3,"mobility":0}]', '22023', 'falta el sangrado');
select pg_temp.bad('doctor_a', 'p1', '[{"tooth":16,"probing_max_mm":3,"bleeding":false,"mobility":0},{"tooth":16,"probing_max_mm":4,"bleeding":false,"mobility":0}]', '22023', 'una pieza va una sola vez');
select pg_temp.bad('doctor_a', 'p1', '[]', '22023', 'lote vacío');
select pg_temp.bad('doctor_a', 'p1', '"x"', '22023', 'no es una lista');
-- Las 52 piezas (32 permanentes y 20 temporales) en una captura; 53 ya no.
create function pg_temp.all_teeth(p_extra int) returns text language sql as $$
  select jsonb_agg(jsonb_build_object('tooth', t, 'probing_max_mm', 2, 'bleeding', false, 'mobility', 0))::text
  from (select t from generate_series(11, 48) t where t % 10 between 1 and 8
        union all select t from generate_series(51, 85) t where t % 10 between 1 and 5
        union all select 11 from generate_series(1, p_extra)) s;
$$;
select pg_temp.assert_true(pg_temp.rec('intern_a', 'p3', pg_temp.all_teeth(0)) = 52, 'la boca completa en una captura (tabla rápida)');
select pg_temp.bad('doctor_a', 'p1', pg_temp.all_teeth(1), '22023', 'hasta 52 piezas');

-- Permisos.
select pg_temp.bad('reception_a', 'p1', '[{"tooth":21,"probing_max_mm":3,"bleeding":false,"mobility":0}]', '42501', 'recepción no captura');
select pg_temp.bad('intern_a', 'p1', '[{"tooth":21,"probing_max_mm":3,"bleeding":false,"mobility":0}]', 'P0002', 'el pasante solo en sus pacientes');
select pg_temp.bad('doctor2_a', 'p1', '[{"tooth":21,"probing_max_mm":3,"bleeding":false,"mobility":0}]', 'P0002', 'otro doctor no captura pacientes ajenos');
select pg_temp.bad('owner_b', 'p1', '[{"tooth":21,"probing_max_mm":3,"bleeding":false,"mobility":0}]', 'P0002', 'otra clínica no captura');
select pg_temp.bad('super', 'p1', '[{"tooth":21,"probing_max_mm":3,"bleeding":false,"mobility":0}]', 'P0002', 'el superadmin no captura');
select pg_temp.assert_true((select count(*) = 4 from public.perio_entries where patient_id = pg_temp.v('p1')), 'los intentos fallidos no dejan capturas');

-- Lectura.
select pg_temp.assert_true(pg_temp.perio(pg_temp.odo('reception_a', 'p1')) = '11:2:false:0 16:6:true:2 46:5:true:1', 'recepción ve el periodonto');
select pg_temp.assert_true((pg_temp.odo('reception_a', 'p1') ->> 'can_mark')::boolean = false, 'recepción solo ve');
select pg_temp.login_as('doctor2_a');
select pg_temp.expect_error(format($$select public.odontogram(%L)$$, pg_temp.v('p1')), 'P0002', 'otro doctor no lo ve');
select pg_temp.login_as('owner_b');
select pg_temp.expect_error(format($$select public.odontogram(%L)$$, pg_temp.v('p1')), 'P0002', 'otra clínica no lo ve');
select pg_temp.login_as('super');
select pg_temp.expect_error(format($$select public.odontogram(%L)$$, pg_temp.v('p1')), 'P0002', 'el superadmin no lo ve');
select pg_temp.login_as('doctor_a');
select pg_temp.expect_error(format($$select public.odontogram(%L, null, 'Marte/Olimpo')$$, pg_temp.v('p1')), '22023', 'zona horaria inválida');
select pg_temp.expect_error(format($$select public.odontogram(%L, null, null)$$, pg_temp.v('p1')), '22023', 'zona horaria vacía');
select pg_temp.expect_error(format($$select * from public.perio_entries where patient_id = %L$$, pg_temp.v('p1')), '42501', 'sin lectura directa');
select pg_temp.expect_error(format($$insert into public.perio_entries (tenant_id, patient_id, tooth, probing_max_mm, bleeding, mobility) values (%L, %L, 21, 3, false, 0)$$, pg_temp.v('a'), pg_temp.v('p1')), '42501', 'sin escritura directa');
select pg_temp.logout();

-- No se modifica ni se borra, ni siquiera con permisos de tabla.
select pg_temp.expect_error(format($$update public.perio_entries set probing_max_mm = 1 where patient_id = %L$$, pg_temp.v('p1')), '42501', 'una captura no se modifica');
select pg_temp.expect_error(format($$delete from public.perio_entries where patient_id = %L$$, pg_temp.v('p1')), '42501', 'ni se borra');

-- -------------------------------------------------------- historial por fecha ----
-- Línea de tiempo de p2 (Ciudad de México, UTC-6), insertada con fechas fijas:
--   10 ene 23:30  caries 16 O (hallazgo) y corona 46; sondaje 16 = 3 mm
--    5 feb 10:00  se quita la caries (error de captura) y se marca resina 16 O
--    1 mar 09:00  sondaje 16 = 6 mm con sangrado
insert into public.odontogram_entries (tenant_id, patient_id, tooth, surface, condition, layer, status, recorded_member, recorded_at, void_reason, voided_member, voided_at) values
  (pg_temp.v('a'), pg_temp.v('p2'), 16, 'O', 'caries', 'finding', 'voided', pg_temp.v('d1'), '2026-01-11 05:30+00', 'Error de captura', pg_temp.v('d1'), '2026-02-05 16:00+00'),
  (pg_temp.v('a'), pg_temp.v('p2'), 46, null, 'corona', 'finding', 'active', pg_temp.v('d1'), '2026-01-11 05:31+00', null, null, null),
  (pg_temp.v('a'), pg_temp.v('p2'), 16, 'O', 'resina', 'finding', 'active', pg_temp.v('d1'), '2026-02-05 16:01+00', null, null, null);
insert into public.perio_entries (tenant_id, patient_id, tooth, probing_max_mm, bleeding, mobility, recorded_member, recorded_at) values
  (pg_temp.v('a'), pg_temp.v('p2'), 16, 3, false, 0, pg_temp.v('d1'), '2026-01-11 05:32+00'),
  (pg_temp.v('a'), pg_temp.v('p2'), 16, 6, true, 1, pg_temp.v('d1'), '2026-03-01 15:00+00');

-- Fin del 10 de enero en la Ciudad de México = 11 ene 06:00 UTC.
select pg_temp.assert_true(pg_temp.marks(pg_temp.odo('doctor_a', 'p2', '2026-01-11 06:00+00')) = '16O:caries 46:corona'
  and pg_temp.perio(pg_temp.odo('doctor_a', 'p2', '2026-01-11 06:00+00')) = '16:3:false:0',
  'el odontograma inicial: la caries que se quitó después sí aparece (' || pg_temp.marks(pg_temp.odo('doctor_a', 'p2', '2026-01-11 06:00+00')) || ')');
select pg_temp.assert_true(pg_temp.marks(pg_temp.odo('doctor_a', 'p2', '2026-02-06 06:00+00')) = '16O:resina 46:corona'
  and pg_temp.perio(pg_temp.odo('doctor_a', 'p2', '2026-02-06 06:00+00')) = '16:3:false:0',
  'al 5 de febrero: la caries ya se quitó y está la resina');
select pg_temp.assert_true(pg_temp.marks(pg_temp.odo('doctor_a', 'p2')) = '16O:resina 46:corona'
  and pg_temp.perio(pg_temp.odo('doctor_a', 'p2')) = '16:6:true:1', 'hoy: lo último');
select pg_temp.assert_true(pg_temp.marks(pg_temp.odo('doctor_a', 'p2', '2026-01-01 06:00+00')) = '' and pg_temp.perio(pg_temp.odo('doctor_a', 'p2', '2026-01-01 06:00+00')) = '',
  'antes del primer día no hay nada');
select pg_temp.assert_true(
  (select count(*) = 3 from jsonb_array_elements(pg_temp.odo('doctor_a', 'p2', '2026-02-06 06:00+00') -> 'log'))
  and jsonb_array_length(pg_temp.odo('doctor_a', 'p2', '2026-02-06 06:00+00') -> 'perio_log') = 1,
  'el historial llega hasta esa fecha');
select pg_temp.assert_true(pg_temp.odo('doctor_a', 'p2') -> 'days' = '["2026-03-01", "2026-02-05", "2026-01-10"]'::jsonb
  and pg_temp.odo('doctor_a', 'p2') ->> 'first_day' = '2026-01-10',
  'días con cambios en la Ciudad de México (' || (pg_temp.odo('doctor_a', 'p2') -> 'days')::text || ')');
select pg_temp.assert_true(pg_temp.odo('doctor_a', 'p2', null, 'UTC') -> 'days' = '["2026-03-01", "2026-02-05", "2026-01-11"]'::jsonb,
  'los días siguen la zona horaria de quien consulta');
-- Con fecha no se dicen presupuestos.
select pg_temp.login_as('doctor_a');
select public.record_odontogram_entries(pg_temp.v('p1'), '[{"tooth":26,"condition":"corona","layer":"plan"}]'::jsonb);
select pg_temp.logout();
select pg_temp.assert_true(
  (select bool_and(x ? 'quote' and x -> 'quote' = 'null'::jsonb) from jsonb_array_elements(pg_temp.odo('doctor_a', 'p1', now() + interval '1 day') -> 'current') x)
  and pg_temp.odo('doctor_a', 'p1', now() + interval '1 day') ->> 'as_of' is not null,
  'en un día pasado no se dicen presupuestos');

-- ------------------------------------------------------ bitácora y auditoría ----
select pg_temp.assert_true(
  (select count(*) filter (where action = 'history_view') >= 5 and count(*) filter (where action = 'history_update') >= 3
   from public.patient_access_log where patient_id = pg_temp.v('p1')),
  'abrir y capturar el periodonto queda en la bitácora');
select pg_temp.assert_true(
  (select count(*) = 5 and bool_and(details - 'teeth' = '{}'::jsonb) from public.audit_logs
   where action = 'perio.updated' and tenant_id in (pg_temp.v('a'), pg_temp.v('b'))),
  'auditoría sin pieza ni valores');

select 'periodonto e historial: todas las pruebas pasaron' as resultado;
rollback;
