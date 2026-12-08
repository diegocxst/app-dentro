-- =============================================================================
-- PRUEBAS · 20261130000300_odontogram (hallazgos y plan, HC-C1)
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
    when 'owner_a' then 'd1' when 'reception_a' then 'd2' when 'doctor_a' then 'd3' when 'doctor2_a' then 'd4'
    when 'owner_b' then 'd5' when 'super' then 'd6' when 'intern_a' then 'd7' end)::uuid;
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

create function pg_temp.v(k text) returns uuid language sql stable as $$ select current_setting('od.' || k)::uuid $$;
-- Marcas vigentes de una pieza vistas por la doctora: «capa:superficie:condición», ordenadas.
create function pg_temp.cur(p_tooth int) returns text language plpgsql as $$
declare r text;
begin
  perform pg_temp.login_as('doctor_a');
  select string_agg(x.t, ' ' order by x.t) into r from (
    select (c ->> 'layer') || ':' || coalesce(c ->> 'surface', '-') || ':' || (c ->> 'condition') as t
    from jsonb_array_elements(public.odontogram(pg_temp.v('p1')) -> 'current') c where (c ->> 'tooth')::int = p_tooth) x;
  perform pg_temp.logout();
  return coalesce(r, '');
end $$;
create function pg_temp.mark(k text, p text, p_json text) returns void language plpgsql as $$
begin
  perform pg_temp.login_as(k);
  perform public.record_odontogram_entries(pg_temp.v(p), p_json::jsonb);
  perform pg_temp.logout();
end $$;
create function pg_temp.bad(k text, p text, p_json text, p_state text, p_msg text) returns void language plpgsql as $$
begin
  perform pg_temp.login_as(k);
  perform pg_temp.expect_error(format($f$select public.record_odontogram_entries(%L, %L::jsonb)$f$, pg_temp.v(p), p_json), p_state, p_msg);
  perform pg_temp.logout();
end $$;

-- ---------------------------------------------------------------- entorno ----
select pg_temp.assert_true(
  not has_table_privilege('authenticated', 'public.odontogram_entries', 'SELECT')
  and not has_table_privilege('authenticated', 'public.odontogram_entries', 'INSERT')
  and not has_table_privilege('anon', 'public.odontogram_entries', 'SELECT')
  and not has_function_privilege('anon', 'public.odontogram(uuid,timestamptz,text)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.record_odontogram_entries(uuid,jsonb)', 'EXECUTE')
  and has_function_privilege('authenticated', 'public.void_odontogram_entry(uuid,text)', 'EXECUTE'),
  'el odontograma solo se lee y se escribe por RPC');

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
select '00000000-0000-0000-0000-000000000000', pg_temp.uid(k), 'authenticated', 'authenticated', k || '.od@example.test', '', now(),
  '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''
from unnest(array['owner_a', 'reception_a', 'doctor_a', 'doctor2_a', 'owner_b', 'super', 'intern_a']) as k;
insert into private.platform_admins (user_id, note) values (pg_temp.uid('super'), 'prueba odontograma');

select pg_temp.login_as('owner_a');
select set_config('od.a', (public.create_tenant('Clínica Odontograma A', 'clinic', 'od-test-a')).id::text, true);
select pg_temp.login_as('owner_b');
select set_config('od.b', (public.create_tenant('Clínica Odontograma B', 'clinic', 'od-test-b')).id::text, true);
select pg_temp.logout();
insert into public.memberships (tenant_id, user_id, role) values
  (pg_temp.v('a'), pg_temp.uid('reception_a'), 'reception'),
  (pg_temp.v('a'), pg_temp.uid('doctor_a'), 'doctor'),
  (pg_temp.v('a'), pg_temp.uid('doctor2_a'), 'doctor_collab'),
  (pg_temp.v('a'), pg_temp.uid('intern_a'), 'doctor_intern');
select set_config('od.d1', (select id::text from public.memberships where user_id = pg_temp.uid('doctor_a')), true);
select set_config('od.in', (select id::text from public.memberships where user_id = pg_temp.uid('intern_a')), true);
insert into public.treatments (tenant_id, category, name, price_mxn) values
  (pg_temp.v('a'), 'restauracion', 'Resina', 1200), (pg_temp.v('b'), 'restauracion', 'Resina B', 1200);
select set_config('od.t', (select id::text from public.treatments where tenant_id = pg_temp.v('a')), true);
select set_config('od.tb', (select id::text from public.treatments where tenant_id = pg_temp.v('b')), true);

select pg_temp.login_as('reception_a');
select set_config('od.p1', (public.create_patient(pg_temp.v('a'), 'Paciente Odontograma', 'papel', p_primary_doctor => pg_temp.v('d1'))).id::text, true);
select set_config('od.p3', (public.create_patient(pg_temp.v('a'), 'Paciente Del Pasante', 'papel', p_primary_doctor => pg_temp.v('in'))).id::text, true);
select pg_temp.logout();

-- ---------------------------------------------------------------- marcar ----
select pg_temp.mark('doctor_a', 'p1', format('[
  {"tooth":46,"surface":"O","condition":"caries","layer":"finding"},
  {"tooth":46,"surface":"D","condition":"caries","layer":"finding"},
  {"tooth":36,"condition":"corona","layer":"finding"},
  {"tooth":46,"condition":"endodoncia","layer":"plan"},
  {"tooth":11,"surface":"I","condition":"resina","layer":"plan","treatment_id":"%s"}]', pg_temp.v('t')));
select pg_temp.assert_true(pg_temp.cur(46) = 'finding:D:caries finding:O:caries plan:-:endodoncia', 'hallazgos y plan de la pieza 46 (' || pg_temp.cur(46) || ')');
select pg_temp.assert_true(pg_temp.cur(11) = 'plan:I:resina', 'el plan liga el tratamiento del catálogo');

-- Validaciones (22023) y catálogo de otra clínica (P0002).
select pg_temp.bad('doctor_a', 'p1', '[{"tooth":19,"condition":"ausente","layer":"finding"}]', '22023', 'pieza FDI inválida');
select pg_temp.bad('doctor_a', 'p1', '[{"tooth":46,"surface":"I","condition":"caries","layer":"finding"}]', '22023', 'incisal en un molar');
select pg_temp.bad('doctor_a', 'p1', '[{"tooth":11,"surface":"O","condition":"caries","layer":"finding"}]', '22023', 'oclusal en un incisivo');
select pg_temp.bad('doctor_a', 'p1', '[{"tooth":36,"surface":"P","condition":"caries","layer":"finding"}]', '22023', 'palatina en un inferior');
select pg_temp.bad('doctor_a', 'p1', '[{"tooth":46,"condition":"caries","layer":"finding"}]', '22023', 'caries sin superficie');
select pg_temp.bad('doctor_a', 'p1', '[{"tooth":46,"surface":"O","condition":"corona","layer":"finding"}]', '22023', 'corona es de pieza completa');
select pg_temp.bad('doctor_a', 'p1', '[{"tooth":46,"condition":"sano","layer":"plan"}]', '22023', 'sano solo como hallazgo');
select pg_temp.bad('doctor_a', 'p1', '[{"tooth":46,"condition":"otra","layer":"finding"}]', '22023', 'condición fuera del catálogo');
select pg_temp.bad('doctor_a', 'p1', '[]', '22023', 'lote vacío');
select pg_temp.bad('doctor_a', 'p1', (select jsonb_agg(jsonb_build_object('tooth', 11, 'condition', 'ausente', 'layer', 'finding'))::text from generate_series(1, 65)), '22023', 'hasta 64 marcas');
select pg_temp.bad('doctor_a', 'p1', format('[{"tooth":46,"surface":"O","condition":"caries","layer":"finding","treatment_id":"%s"}]', pg_temp.v('t')), '22023', 'tratamiento solo en el plan');
select pg_temp.bad('doctor_a', 'p1', format('[{"tooth":11,"surface":"I","condition":"resina","layer":"plan","treatment_id":"%s"}]', pg_temp.v('tb')), 'P0002', 'tratamiento de otra clínica');

-- Quién marca.
select pg_temp.bad('reception_a', 'p1', '[{"tooth":21,"condition":"ausente","layer":"finding"}]', '42501', 'recepción no marca');
select pg_temp.mark('owner_a', 'p1', '[{"tooth":21,"condition":"ausente","layer":"finding"}]');
select pg_temp.mark('intern_a', 'p3', '[{"tooth":16,"surface":"O","condition":"sellador","layer":"finding"}]');
select pg_temp.bad('intern_a', 'p1', '[{"tooth":21,"condition":"ausente","layer":"finding"}]', 'P0002', 'el pasante solo en sus pacientes');
select pg_temp.bad('doctor2_a', 'p1', '[{"tooth":21,"condition":"ausente","layer":"finding"}]', 'P0002', 'otro doctor no marca pacientes ajenos');
select pg_temp.bad('owner_b', 'p1', '[{"tooth":21,"condition":"ausente","layer":"finding"}]', 'P0002', 'otra clínica no marca');
select pg_temp.bad('super', 'p1', '[{"tooth":21,"condition":"ausente","layer":"finding"}]', 'P0002', 'el superadmin no marca');

-- ------------------------------------------------------------- lo vigente ----
select pg_temp.mark('doctor_a', 'p1', '[{"tooth":46,"surface":"O","condition":"resina","layer":"finding"}]');
select pg_temp.assert_true(pg_temp.cur(46) = 'finding:D:caries finding:O:resina plan:-:endodoncia', 'la marca nueva de una superficie reemplaza a la anterior');
select pg_temp.mark('doctor_a', 'p1', '[{"tooth":46,"condition":"sano","layer":"finding"}]');
select pg_temp.assert_true(pg_temp.cur(46) = 'plan:-:endodoncia', '«sano» deja atrás los hallazgos de la pieza, no el plan');
select pg_temp.mark('doctor_a', 'p1', '[{"tooth":46,"surface":"M","condition":"fractura","layer":"finding"}]');
select pg_temp.assert_true(pg_temp.cur(46) = 'finding:M:fractura plan:-:endodoncia', 'lo marcado después de «sano» sí cuenta');

-- ---------------------------------------------------------------- anular ----
select set_config('od.e', (select id::text from public.odontogram_entries where patient_id = pg_temp.v('p1') and tooth = 46 and layer = 'plan'), true);
select pg_temp.login_as('reception_a');
select pg_temp.expect_error(format($$select public.void_odontogram_entry(%L, 'Error de captura')$$, pg_temp.v('e')), '42501', 'recepción no anula');
select pg_temp.login_as('doctor_a');
select pg_temp.expect_error(format($$select public.void_odontogram_entry(%L, '  ')$$, pg_temp.v('e')), '22023', 'anular exige motivo');
select public.void_odontogram_entry(pg_temp.v('e'), 'Error de captura');
select pg_temp.expect_error(format($$select public.void_odontogram_entry(%L, 'Otra vez')$$, pg_temp.v('e')), '22023', 'solo se anula una marca vigente');
select pg_temp.expect_error(format($$select public.void_odontogram_entry(%L, 'X')$$, gen_random_uuid()), 'P0002', 'marca que no existe');
select pg_temp.assert_true(
  (select l ->> 'status' = 'voided' and l ->> 'void_reason' = 'Error de captura' and l ->> 'voided_by' is not null
   from jsonb_array_elements(public.odontogram(pg_temp.v('p1')) -> 'log') l where l ->> 'id' = pg_temp.v('e')::text),
  'la marca anulada queda en el historial con motivo y quién');
select pg_temp.logout();
select pg_temp.assert_true(pg_temp.cur(46) = 'finding:M:fractura', 'lo anulado deja de estar vigente');

-- ------------------------------------------------------------------ RLS ----
select pg_temp.login_as('reception_a');
select pg_temp.assert_true((select not (o ->> 'can_mark')::boolean and jsonb_array_length(o -> 'current') > 0
  from (select public.odontogram(pg_temp.v('p1')) as o) x), 'recepción lo ve, sin marcar');
select pg_temp.login_as('doctor2_a');
select pg_temp.expect_error(format($$select public.odontogram(%L)$$, pg_temp.v('p1')), 'P0002', 'otro doctor no lo ve');
select pg_temp.login_as('owner_b');
select pg_temp.expect_error(format($$select public.odontogram(%L)$$, pg_temp.v('p1')), 'P0002', 'otra clínica no lo ve');
select pg_temp.login_as('super');
select pg_temp.expect_error(format($$select public.odontogram(%L)$$, pg_temp.v('p1')), 'P0002', 'el superadmin no lo ve');
select pg_temp.logout();

-- -------------------------------------------------------------- defensas ----
select pg_temp.expect_error(format($$update public.odontogram_entries set condition = 'resina' where id = %L$$, pg_temp.v('e')), '42501', 'una marca no se modifica (ni como dueño de la base)');
select pg_temp.expect_error(format($$delete from public.odontogram_entries where patient_id = %L$$, pg_temp.v('p1')), '42501', 'ni se borra');

-- ------------------------------------------------------ bitácora y auditoría ----
select pg_temp.assert_true(
  (select count(*) filter (where action = 'history_view') >= 5 and count(*) filter (where action = 'history_update') >= 5
   from public.patient_access_log where patient_id = pg_temp.v('p1')),
  'abrir y marcar el odontograma queda en la bitácora');
select pg_temp.assert_true(
  (select count(*) >= 5 and bool_and(details - 'marks' = '{}'::jsonb) from public.audit_logs where action = 'odontogram.updated'),
  'auditoría sin pieza ni condición');

select 'odontograma: todas las pruebas pasaron' as resultado;
rollback;
