-- =============================================================================
-- PRUEBAS · 20261217000300_tenant_referrals (referido al registrar la clínica, M14-A)
-- Local: `npm run test:db`. Dev: `npx supabase db query --remote --yes -f <este archivo>`.
-- Actores: owner_a, reception_a, doctor_a, doctor2_a, owner_b y super (más recep_b sin
-- clínica). Termina en ROLLBACK. Todo se acota a las clínicas de prueba.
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
    when 'owner_b' then 'f5' when 'super' then 'f6' when 'recep_b' then 'f7' end)::uuid;
$$;

create function pg_temp.login_as(k text) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid(k), 'role', 'authenticated', 'email', k || '.m14@example.test')::text, true);
end $$;

create function pg_temp.logout() returns void language plpgsql as $$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
end $$;

create function pg_temp.v(k text) returns uuid language sql stable as $$ select current_setting('m14.' || k)::uuid $$;

create function pg_temp.bad(k text, p_sql text, p_state text, p_msg text) returns void language plpgsql as $$
begin
  perform pg_temp.login_as(k);
  perform pg_temp.expect_error(p_sql, p_state, p_msg);
  perform pg_temp.logout();
end $$;


-- ---------------------------------------------------------------- entorno ----
select pg_temp.assert_true(
  not has_function_privilege('anon', 'public.create_tenant(text, public.tenant_kind, text, text, text, text, text, text, text)', 'EXECUTE')
  and has_function_privilege('authenticated', 'public.create_tenant(text, public.tenant_kind, text, text, text, text, text, text, text)', 'EXECUTE'),
  'create_tenant es solo para authenticated');
select pg_temp.assert_true(
  (select count(*) = 1 from pg_proc where proname = 'create_tenant' and pronamespace = 'public'::regnamespace),
  'queda una sola versión de create_tenant');
select pg_temp.assert_true(
  (select relrowsecurity from pg_class where oid = 'private.tenant_referrals'::regclass)
  and not has_table_privilege('authenticated', 'private.tenant_referrals', 'SELECT')
  and not has_table_privilege('authenticated', 'private.tenant_referrals', 'INSERT')
  and not has_table_privilege('anon', 'private.tenant_referrals', 'SELECT'),
  'la tabla de referidos no se toca desde la app');

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
select '00000000-0000-0000-0000-000000000000', pg_temp.uid(k), 'authenticated', 'authenticated', k || '.m14@example.test', '', now(),
  '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''
from unnest(array['owner_a', 'reception_a', 'doctor_a', 'doctor2_a', 'owner_b', 'super', 'recep_b']) as k;
insert into private.platform_admins (user_id, note) values (pg_temp.uid('super'), 'prueba M14-A');


-- ------------------------------------------------------------------- alta ----
select pg_temp.login_as('owner_a');
select set_config('m14.a', (public.create_tenant('Clínica Referida A', 'clinic', 'm14-test-a', p_referred_by => '  Dra. Ficticia Recomienda  ')).id::text, true);
-- Como la llama la versión publicada: sin el argumento nuevo.
select pg_temp.login_as('owner_b');
select set_config('m14.b', (public.create_tenant('Consultorio B', 'independent', 'm14-test-b', '', '', null, '', '')).id::text, true);
select pg_temp.logout();
insert into public.memberships (tenant_id, user_id, role) values
  (pg_temp.v('a'), pg_temp.uid('reception_a'), 'reception'),
  (pg_temp.v('a'), pg_temp.uid('doctor_a'), 'doctor'),
  (pg_temp.v('a'), pg_temp.uid('doctor2_a'), 'doctor_collab');

select pg_temp.assert_true(
  (select referred_by = 'Dra. Ficticia Recomienda' from private.tenant_referrals where tenant_id = pg_temp.v('a')),
  'guarda el referido sin espacios de más');
select pg_temp.assert_true(
  not exists (select 1 from private.tenant_referrals where tenant_id = pg_temp.v('b')),
  'sin referido no guarda nada');
select pg_temp.assert_true(
  (select kind = 'independent' from public.tenants where id = pg_temp.v('b')),
  'respeta el plan elegido');
select pg_temp.assert_true(
  (select count(*) = 1 and bool_and(details::text not like '%Recomienda%')
   from public.audit_logs where tenant_id = pg_temp.v('a') and action = 'tenant.created'),
  'el referido no va en la auditoría');

select pg_temp.bad('recep_b', format($$select public.create_tenant('Larga', 'clinic', 'm14-test-c', p_referred_by => %L)$$, repeat('x', 121)),
  '22023', 'más de 120 caracteres no entra');
select pg_temp.login_as('recep_b');
select set_config('m14.c', (public.create_tenant('Solo espacios', 'clinic', 'm14-test-c', p_referred_by => '   ')).id::text, true);
select pg_temp.logout();
select pg_temp.assert_true(
  not exists (select 1 from private.tenant_referrals where tenant_id = pg_temp.v('c')),
  'solo espacios cuenta como vacío');

-- ---------------------------------------------------------------- lectura ----
select pg_temp.bad(k, 'select * from private.tenant_referrals', '42501', k || ' no lee los referidos')
from unnest(array['owner_a', 'reception_a', 'doctor_a', 'doctor2_a', 'owner_b', 'super']) as k;
select pg_temp.bad(k, 'select public.platform_tenants()', '42501', k || ' no entra al panel de la plataforma')
from unnest(array['owner_a', 'reception_a', 'doctor_a', 'doctor2_a', 'owner_b']) as k;

select pg_temp.login_as('super');
select pg_temp.assert_true(
  (select public.platform_tenants('m14-test-a') -> 'rows' -> 0 ->> 'referred_by' = 'Dra. Ficticia Recomienda'),
  'la plataforma ve quién recomendó');
select pg_temp.assert_true(
  (select r ? 'referred_by' and r ->> 'referred_by' is null from (select public.platform_tenants('m14-test-b') -> 'rows' -> 0 as r) x),
  'sin referido llega vacío');
select pg_temp.logout();

select 'TODO OK' as resultado;
rollback;
