-- =============================================================================
-- PRUEBAS · 20261220000200_team_emails (correo del equipo)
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

create function pg_temp.rows(p_sql text) returns int language plpgsql as $$
declare n int;
begin
  execute p_sql;
  get diagnostics n = row_count;
  return n;
end $$;

create function pg_temp.uid(k text) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-0000000000' || case k
    when 'owner_a' then 'e1' when 'reception_a' then 'e2' when 'doctor_a' then 'e3' when 'doctor2_a' then 'e4'
    when 'owner_b' then 'e5' when 'super' then 'e6' when 'nuevo' then 'e7' end)::uuid;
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

create function pg_temp.v(k text) returns uuid language sql stable as $$ select current_setting('te.' || k)::uuid $$;
-- ---------------------------------------------------------------- entorno ----
select pg_temp.assert_true(has_function_privilege('authenticated', 'public.list_team_emails(uuid)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.list_team_emails(uuid)', 'EXECUTE')
  and not has_table_privilege('authenticated', 'auth.users', 'SELECT'), 'los correos solo salen por la RPC');

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
select '00000000-0000-0000-0000-000000000000', pg_temp.uid(k), 'authenticated', 'authenticated', k || '.te@example.test', '', now(),
  '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''
from unnest(array['owner_a', 'reception_a', 'doctor_a', 'doctor2_a', 'owner_b', 'super']) as k;
insert into private.platform_admins (user_id, note) values (pg_temp.uid('super'), 'prueba correos');
update public.profiles set full_name = 'Cuenta Doctor Dos' where id = pg_temp.uid('doctor2_a');

select pg_temp.login_as('owner_a');
select set_config('te.a', (public.create_tenant('Clínica Correos A', 'clinic', 'te-test-a')).id::text, true);
select pg_temp.login_as('owner_b');
select set_config('te.b', (public.create_tenant('Clínica Correos B', 'clinic', 'te-test-b')).id::text, true);
select pg_temp.logout();
insert into public.memberships (tenant_id, user_id, role) values
  (pg_temp.v('a'), pg_temp.uid('reception_a'), 'reception'),
  (pg_temp.v('a'), pg_temp.uid('doctor_a'), 'doctor_collab'),
  (pg_temp.v('a'), pg_temp.uid('doctor2_a'), 'doctor');
select set_config('te.d1', (select id::text from public.memberships where user_id = pg_temp.uid('doctor_a')), true);
select set_config('te.d2', (select id::text from public.memberships where user_id = pg_temp.uid('doctor2_a')), true);
select set_config('te.own', (select id::text from public.memberships where user_id = pg_temp.uid('owner_a')), true);
select set_config('te.ownb', (select id::text from public.memberships where user_id = pg_temp.uid('owner_b')), true);


select pg_temp.login_as('owner_a');
select set_config('te.off', (public.create_doctor(pg_temp.v('a'), 'Dra. Sin Acceso')).id::text, true);
select pg_temp.logout();

-- Los correos que ve cada quien, en orden fijo (collate "C": el orden del proyecto real es otro).
create function pg_temp.mails(k text) returns text language plpgsql as $$
declare r text;
begin
  perform pg_temp.login_as(k);
  select string_agg(split_part(e.email, '.te@', 1), ',' order by e.email collate "C") into r from public.list_team_emails(pg_temp.v('a')) e;
  perform pg_temp.logout();
  return coalesce(r, '');
end $$;

-- ------------------------------------------------------------------ lectura ----
select pg_temp.assert_true(bool_and(pg_temp.mails(k) = 'doctor2_a,doctor_a,owner_a,reception_a'), 'todo el equipo ve los cuatro correos, y solo los de su clínica')
from unnest(array['owner_a', 'reception_a', 'doctor_a', 'doctor2_a']) k;
select pg_temp.login_as('reception_a');
select pg_temp.assert_true((select email = 'doctor_a.te@example.test' from public.list_team_emails(pg_temp.v('a')) where membership_id = pg_temp.v('d1')), 'cada correo con su persona');
select pg_temp.assert_true((select count(*) = 0 from public.list_team_emails(pg_temp.v('a')) where membership_id = pg_temp.v('off')), 'un doctor sin acceso no tiene correo');
select pg_temp.login_as('owner_b');
select pg_temp.expect_error(format('select * from public.list_team_emails(%L)', pg_temp.v('a')), '42501', 'otra clínica no los ve');
select pg_temp.login_as('super');
select pg_temp.expect_error(format('select * from public.list_team_emails(%L)', pg_temp.v('a')), '42501', 'el superadmin tampoco');
select pg_temp.logout();

-- Quien sale del equipo deja de verlos y de aparecer.
update public.memberships set status = 'revoked' where id = pg_temp.v('d2');
select pg_temp.assert_true(pg_temp.mails('owner_a') = 'doctor_a,owner_a,reception_a', 'quien ya no está no aparece');
select pg_temp.login_as('doctor2_a');
select pg_temp.expect_error(format('select * from public.list_team_emails(%L)', pg_temp.v('a')), '42501', 'ni los ve');
select pg_temp.logout();

select 'correo del equipo: todas las pruebas pasaron' as resultado;

rollback;
