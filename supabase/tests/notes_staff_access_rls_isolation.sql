-- =============================================================================
-- PRUEBAS · 20261209000200_notes_staff_access (lectura de notas para administración y recepción)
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
    when 'owner_a' then 'f1' when 'reception_a' then 'f2' when 'doctor_a' then 'f3' when 'doctor2_a' then 'f4'
    when 'owner_b' then 'f5' when 'super' then 'f6' when 'admin_a' then 'f8' end)::uuid;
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

create function pg_temp.v(k text) returns uuid language sql stable as $$ select current_setting('na.' || k)::uuid $$;

create function pg_temp.bad(k text, p_sql text, p_state text, p_msg text) returns void language plpgsql as $$
begin
  perform pg_temp.login_as(k);
  perform pg_temp.expect_error(p_sql, p_state, p_msg);
  perform pg_temp.logout();
end $$;
-- Las notas de p1 vistas por k.
create function pg_temp.list(k text) returns jsonb language plpgsql as $$
declare r jsonb;
begin
  perform pg_temp.login_as(k);
  r := public.evolution_notes(pg_temp.v('p1'));
  perform pg_temp.logout();
  return r;
end $$;
create function pg_temp.set_access(k text, p_admin boolean, p_reception boolean) returns void language plpgsql as $$
begin
  perform pg_temp.login_as(k);
  perform public.set_notes_access(pg_temp.v('a'), p_admin, p_reception);
  perform pg_temp.logout();
end $$;
create function pg_temp.set_sql(p_admin text, p_reception text) returns text language sql stable as $$
  select format('select public.set_notes_access(%L, %s, %s)', pg_temp.v('a'), p_admin, p_reception);
$$;

-- ---------------------------------------------------------------- entorno ----
select pg_temp.assert_true(
  not has_function_privilege('anon', 'public.set_notes_access(uuid,boolean,boolean)', 'EXECUTE')
  and has_function_privilege('authenticated', 'public.set_notes_access(uuid,boolean,boolean)', 'EXECUTE')
  and not has_table_privilege('authenticated', 'public.tenants', 'UPDATE'),
  'el permiso solo se cambia por RPC');

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
select '00000000-0000-0000-0000-000000000000', pg_temp.uid(k), 'authenticated', 'authenticated', k || '.na@example.test', '', now(),
  '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''
from unnest(array['owner_a', 'reception_a', 'doctor_a', 'doctor2_a', 'owner_b', 'super', 'admin_a']) as k;
insert into private.platform_admins (user_id, note) values (pg_temp.uid('super'), 'prueba permiso de notas');

select pg_temp.login_as('owner_a');
select set_config('na.a', (public.create_tenant('Clínica Permiso A', 'clinic', 'na-test-a')).id::text, true);
select pg_temp.login_as('owner_b');
select set_config('na.b', (public.create_tenant('Clínica Permiso B', 'clinic', 'na-test-b')).id::text, true);
select pg_temp.logout();
insert into public.memberships (tenant_id, user_id, role) values
  (pg_temp.v('a'), pg_temp.uid('reception_a'), 'reception'),
  (pg_temp.v('a'), pg_temp.uid('doctor_a'), 'doctor'),
  (pg_temp.v('a'), pg_temp.uid('doctor2_a'), 'doctor_collab'),
  (pg_temp.v('a'), pg_temp.uid('admin_a'), 'admin');
update public.profiles set full_name = 'Dra. Ana Prueba', professional_license = '1234567' where id = pg_temp.uid('doctor_a');
select set_config('na.d1', (select id::text from public.memberships where user_id = pg_temp.uid('doctor_a')), true);

select pg_temp.login_as('reception_a');
select set_config('na.p1', (public.create_patient(pg_temp.v('a'), 'Paciente Permiso', 'papel', p_primary_doctor => pg_temp.v('d1'))).id::text, true);
select pg_temp.login_as('doctor_a');
select set_config('na.n1', (public.save_evolution_note(pg_temp.v('p1'), '{"procedimiento":"Resina","evolucion":"Sin dolor"}'::jsonb) ->> 'id'), true);
select public.sign_evolution_note(pg_temp.v('n1'));
select set_config('na.n2', (public.save_evolution_note(pg_temp.v('p1'), '{"procedimiento":"Revisión"}'::jsonb) ->> 'id'), true);
select pg_temp.logout();

-- ------------------------------------------------------------ apagado al inicio ----
select pg_temp.assert_true((select not notes_read_admin and not notes_read_reception from public.tenants where id = pg_temp.v('a')),
  'el permiso empieza apagado');
select pg_temp.bad('admin_a', format($$select public.evolution_notes(%L)$$, pg_temp.v('p1')), '42501', 'apagado: administración no ve las notas');
select pg_temp.bad('reception_a', format($$select public.evolution_notes(%L)$$, pg_temp.v('p1')), '42501', 'apagado: recepción no ve las notas');

-- ------------------------------------------------------------- quién lo cambia ----
select pg_temp.bad('admin_a', pg_temp.set_sql('true', 'true'), '42501', 'administración no cambia el permiso');
select pg_temp.bad('reception_a', pg_temp.set_sql('true', 'true'), '42501', 'recepción no cambia el permiso');
select pg_temp.bad('doctor_a', pg_temp.set_sql('true', 'true'), '42501', 'un doctor no cambia el permiso');
select pg_temp.bad('owner_b', pg_temp.set_sql('true', 'true'), '42501', 'otra clínica no cambia el permiso');
select pg_temp.bad('super', pg_temp.set_sql('true', 'true'), '42501', 'el superadmin no cambia el permiso');
select pg_temp.bad('owner_a', pg_temp.set_sql('null', 'true'), '22023', 'el permiso es sí o no');
select pg_temp.assert_true((select not notes_read_admin and not notes_read_reception from public.tenants where id = pg_temp.v('a')),
  'nadie más lo cambió');

-- ------------------------------------------------------ solo administración ----
select pg_temp.set_access('owner_a', true, false);
select pg_temp.assert_true((select not (l ->> 'can_write')::boolean and jsonb_array_length(l -> 'notes') = 2
  from (select pg_temp.list('admin_a') as l) x), 'administración ve las notas, sin poder escribir');
select pg_temp.bad('reception_a', format($$select public.evolution_notes(%L)$$, pg_temp.v('p1')), '42501', 'recepción sigue sin verlas');

-- ----------------------------------------------------------- los dos roles ----
select pg_temp.set_access('owner_a', true, true);
select pg_temp.assert_true((select not (l ->> 'can_write')::boolean and jsonb_array_length(l -> 'notes') = 2
  from (select pg_temp.list('reception_a') as l) x), 'recepción ve las notas, sin poder escribir');

-- Solo lectura: no escriben, no firman, no descartan ni agregan adendas.
select pg_temp.bad(k, format($$select public.save_evolution_note(%L, '{}'::jsonb)$$, pg_temp.v('p1')), '42501', k || ' no escribe notas')
  from unnest(array['admin_a', 'reception_a']) k;
select pg_temp.bad(k, format($$select public.sign_evolution_note(%L)$$, pg_temp.v('n2')), '42501', k || ' no firma')
  from unnest(array['admin_a', 'reception_a']) k;
select pg_temp.bad(k, format($$select public.discard_evolution_note(%L, 'x')$$, pg_temp.v('n2')), '42501', k || ' no descarta')
  from unnest(array['admin_a', 'reception_a']) k;
select pg_temp.bad(k, format($$select public.add_evolution_addendum(%L, 'x')$$, pg_temp.v('n1')), '42501', k || ' no agrega adendas')
  from unnest(array['admin_a', 'reception_a']) k;

-- Nada cambia para el resto.
select pg_temp.bad('doctor2_a', format($$select public.evolution_notes(%L)$$, pg_temp.v('p1')), 'P0002', 'otro doctor sigue sin verlas');
select pg_temp.bad('owner_b', format($$select public.evolution_notes(%L)$$, pg_temp.v('p1')), 'P0002', 'otra clínica sigue sin verlas');
select pg_temp.bad('super', format($$select public.evolution_notes(%L)$$, pg_temp.v('p1')), 'P0002', 'el superadmin sigue sin verlas');

-- ----------------------------------------------------------------- apagar ----
select pg_temp.set_access('owner_a', false, false);
select pg_temp.bad('admin_a', format($$select public.evolution_notes(%L)$$, pg_temp.v('p1')), '42501', 'al apagarlo administración deja de verlas');
select pg_temp.bad('reception_a', format($$select public.evolution_notes(%L)$$, pg_temp.v('p1')), '42501', 'al apagarlo recepción deja de verlas');

-- ------------------------------------------------------ bitácora y auditoría ----
select pg_temp.assert_true(
  (select count(*) >= 2 from public.patient_access_log l join public.memberships m on m.user_id = l.actor_id
   where l.patient_id = pg_temp.v('p1') and l.action = 'history_view' and m.role in ('admin', 'reception')),
  'la lectura de administración y recepción queda en la bitácora');
select pg_temp.assert_true(
  (select count(*) = 3 and bool_and(details - 'admin' - 'reception' = '{}'::jsonb)
   from public.audit_logs where action = 'notes.access_set' and tenant_id = pg_temp.v('a')),
  'cada cambio del permiso queda en la auditoría, sin datos de pacientes');

select 'permiso de notas: todas las pruebas pasaron' as resultado;
rollback;
