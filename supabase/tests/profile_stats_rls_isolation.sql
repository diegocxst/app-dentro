-- =============================================================================
-- PRUEBAS · 20261229000100_profile_stats (E6-A2: redes, dirección y estadísticas)
-- Local: `npm run test:db`. Dev: `npx supabase db query --remote --yes -f <este archivo>`.
-- Actores: owner_a, reception_a, doctor_a, doctor2_a, owner_b y super, más el visitante
-- (service_role, como la Edge Function). Termina en ROLLBACK.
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
    when 'owner_b' then 'f5' when 'super' then 'f6' end)::uuid;
$$;

create function pg_temp.login_as(k text) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid(k), 'role', 'authenticated', 'email', k || '.m13s@example.test')::text, true);
end $$;

create function pg_temp.logout() returns void language plpgsql as $$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
end $$;

create function pg_temp.v(k text) returns uuid language sql stable as $$ select current_setting('m13s.' || k)::uuid $$;

create function pg_temp.bad(k text, p_sql text, p_state text, p_msg text) returns void language plpgsql as $$
begin
  perform pg_temp.login_as(k);
  perform pg_temp.expect_error(p_sql, p_state, p_msg);
  perform pg_temp.logout();
end $$;

create function pg_temp.as_json(k text, p_sql text) returns jsonb language plpgsql as $$
declare j jsonb;
begin
  perform pg_temp.login_as(k);
  execute p_sql into j;
  perform pg_temp.logout();
  return j;
end $$;

-- El visitante habla por la Edge Function (service_role).
create function pg_temp.as_visitor(p_sql text) returns jsonb language plpgsql as $$
declare j jsonb;
begin
  perform set_config('role', 'service_role', true);
  execute p_sql into j;
  perform set_config('role', 'none', true);
  return j;
end $$;

create function pg_temp.bad_visitor(p_sql text, p_state text, p_msg text) returns void language plpgsql as $$
begin
  perform set_config('role', 'service_role', true);
  perform pg_temp.expect_error(p_sql, p_state, p_msg);
  perform set_config('role', 'none', true);
end $$;

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
select '00000000-0000-0000-0000-000000000000', pg_temp.uid(k), 'authenticated', 'authenticated', k || '.m13s@example.test', '', now(),
  '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''
from unnest(array['owner_a', 'reception_a', 'doctor_a', 'doctor2_a', 'owner_b', 'super']) as k;
insert into private.platform_admins (user_id, note) values (pg_temp.uid('super'), 'prueba M13 estadísticas');

select pg_temp.login_as('owner_a');
select set_config('m13s.a', (public.create_tenant('Clínica Perfil A', 'clinic', 'm13s-test-a')).id::text, true);
select pg_temp.login_as('owner_b');
select set_config('m13s.b', (public.create_tenant('Consultorio Perfil B', 'independent', 'm13s-test-b')).id::text, true);
select pg_temp.logout();
insert into public.memberships (tenant_id, user_id, role) values
  (pg_temp.v('a'), pg_temp.uid('reception_a'), 'reception'),
  (pg_temp.v('a'), pg_temp.uid('doctor_a'), 'doctor'),
  (pg_temp.v('a'), pg_temp.uid('doctor2_a'), 'doctor');


create function pg_temp.save_sql(p_social jsonb, p_branch uuid default null) returns text language sql as $$
  select format('select public.save_public_profile(%L, %L, true, true, %L, %L, %L, %L)', pg_temp.v('a'), 'Hola', '{}', '{}', p_social, p_branch);
$$;
create function pg_temp.track(p_kind text, p_visitor text, p_source text default 'directo', p_network text default null, p_slug text default 'm13s-test-a') returns void language plpgsql as $$
begin
  perform set_config('role', 'service_role', true);
  perform public.public_profile_track(p_slug, p_kind, p_source, p_network, ('00000000-0000-4000-9000-0000000000' || p_visitor)::uuid);
  perform set_config('role', 'none', true);
end $$;
create function pg_temp.events_a() returns bigint language sql as $$ select count(*) from private.public_profile_events where tenant_id = pg_temp.v('a') $$;
create function pg_temp.stats(p_days integer default 7) returns jsonb language sql as $$
  select pg_temp.as_json('owner_a', format('select public.public_profile_stats(%L, %s)', pg_temp.v('a'), p_days));
$$;
create function pg_temp.header() returns text language sql as $$
  select pg_temp.as_visitor($q$select public.public_profile_read('m13s-test-a')$q$) -> 'profile' -> 'header_branch' ->> 'address';
$$;

-- ---------------------------------------------------------------- permisos ----
select pg_temp.assert_true(not has_function_privilege('anon', f, 'EXECUTE') and not has_function_privilege('authenticated', f, 'EXECUTE') and has_function_privilege('service_role', f, 'EXECUTE'),
  'medir es solo para la Edge Function') from (values ('public.public_profile_track(text,text,text,text,uuid)')) x(f);
select pg_temp.assert_true(not has_function_privilege('anon', f, 'EXECUTE') and has_function_privilege('authenticated', f, 'EXECUTE'), f || ' solo con sesión')
  from unnest(array['public.public_profile_stats(uuid,integer)', 'public.save_public_profile(uuid,text,boolean,boolean,uuid[],uuid[],jsonb,uuid)']) f;
select pg_temp.assert_true(not has_table_privilege('authenticated', 'private.public_profile_events', 'SELECT') and not has_table_privilege('anon', 'private.public_profile_events', 'SELECT'), 'los registros no se leen desde la app');
select pg_temp.bad(k, format('select public.public_profile_stats(%L, 7)', pg_temp.v('a')), '42501', k || ' no ve las estadísticas'),
       pg_temp.bad(k, pg_temp.save_sql('{}'), '42501', k || ' no guarda redes')
from unnest(array['reception_a', 'doctor_a', 'doctor2_a', 'owner_b', 'super']) k;
select pg_temp.bad('owner_a', format('select public.public_profile_stats(%L, %L)', pg_temp.v('a'), d), '22023', 'periodo fuera de la lista') from unnest(array[null, 0, 8, 3650]::integer[]) d;

-- ------------------------------------------------------------------- redes ----
select pg_temp.bad('owner_a', pg_temp.save_sql(j::jsonb), '22023', 'red no válida: ' || coalesce(j, 'null')) from unnest(array[
  null, '[]', '"x"', '{"instagram": "http://instagram.com/a"}', '{"instagram": "https://otro.test/instagram.com/a"}', '{"instagram": "https://instagram.com.otro.test/a"}',
  '{"instagram": "https://instagram.com/"}', '{"instagram": 5}', '{"instagram": null}', '{"mastodon": "https://a.test/b"}', '{"sitio": "javascript:alert(1)"}',
  '{"sitio": "https://a.test/\"onclick"}', '{"sitio": "https://a.test/<b>"}', '{"sitio": "https://sinpunto"}']) j;
select pg_temp.bad('owner_a', pg_temp.save_sql(jsonb_build_object('sitio', 'https://a.test/' || repeat('x', 200))), '22023', 'enlace muy largo');
select pg_temp.assert_true((select j -> 'social' ->> 'instagram' = 'https://www.instagram.com/ficticia' and j -> 'view' -> 'social' ->> 'sitio' = 'https://ficticia.test/inicio?a=1'
  from pg_temp.as_json('owner_a', pg_temp.save_sql('{"instagram": "https://www.instagram.com/ficticia", "facebook": "https://facebook.com/ficticia", "tiktok": "https://www.tiktok.com/@ficticia", "youtube": "https://youtu.be/abc", "linkedin": "https://mx.linkedin.com/company/ficticia", "x": "https://x.com/ficticia", "sitio": "https://ficticia.test/inicio?a=1"}')) j), 'se guardan las siete redes');

-- --------------------------------------------- dirección en el encabezado ----
update public.tenants set extra_branches = 5 where id = pg_temp.v('a');
delete from public.branches where tenant_id in (pg_temp.v('a'), pg_temp.v('b'));
insert into public.branches (tenant_id, name, address) values (pg_temp.v('a'), 'A sin dirección', ' '), (pg_temp.v('a'), 'Centro', ' Calle Centro 1 '), (pg_temp.v('a'), 'Norte', 'Calle Norte 2'), (pg_temp.v('b'), 'De B', 'Calle B');
select set_config('m13s.norte', (select id::text from public.branches where tenant_id = pg_temp.v('a') and name = 'Norte'), true),
       set_config('m13s.vacia', (select id::text from public.branches where tenant_id = pg_temp.v('a') and name = 'A sin dirección'), true),
       set_config('m13s.deb', (select id::text from public.branches where tenant_id = pg_temp.v('b')), true);
select pg_temp.as_json('owner_a', format('select public.set_public_profile_published(%L, true)', pg_temp.v('a')));
select pg_temp.assert_true(pg_temp.header() = 'Calle Centro 1', 'sin elegir sale la primera con dirección');
select pg_temp.bad('owner_a', pg_temp.save_sql('{}', pg_temp.v('deb')), '22023', 'sucursal de otra clínica');
select pg_temp.as_json('owner_a', pg_temp.save_sql('{}', pg_temp.v('norte')));
select pg_temp.assert_true(pg_temp.header() = 'Calle Norte 2', 'sale la elegida');
update public.branches set is_active = false where id = pg_temp.v('norte');
select pg_temp.assert_true(pg_temp.header() = 'Calle Centro 1', 'si se desactiva, sale otra');
select pg_temp.bad('owner_a', pg_temp.save_sql('{}', pg_temp.v('norte')), '22023', 'una inactiva no se elige');
select pg_temp.as_json('owner_a', pg_temp.save_sql('{}', pg_temp.v('vacia')));
select pg_temp.assert_true(pg_temp.header() = 'Calle Centro 1', 'si no tiene dirección, sale otra');
delete from public.branches where id = pg_temp.v('vacia');
select pg_temp.assert_true((select header_branch_id is null and tenant_id is not null from public.public_profiles where tenant_id = pg_temp.v('a')), 'al borrar la sucursal solo se quita la elección');

-- ---------------------------------------------------------------- medición ----
select pg_temp.track('visit', '01', 'instagram'), pg_temp.track('visit', '01', 'instagram'), pg_temp.track('visit', '02', 'inventado');
select pg_temp.assert_true(pg_temp.events_a() = 2, 'la misma visita en 30 minutos cuenta una vez');
select pg_temp.track('whatsapp', '01'), pg_temp.track('whatsapp', '01'), pg_temp.track('map', '01'), pg_temp.track('share', '02'), pg_temp.track('social', '02', 'directo', 'instagram');
select pg_temp.assert_true(pg_temp.events_a() = 7, 'los clics cuentan cada vez');
select pg_temp.track('borrar', '03'), pg_temp.track(null, '03'), pg_temp.track('social', '03'), pg_temp.track('social', '03', 'directo', 'mastodon'),
       pg_temp.track('visit', '03', 'directo', null, 'm13s-test-b'), pg_temp.track('visit', '03', 'directo', null, 'no-existe');
select pg_temp.assert_true(pg_temp.events_a() = 7 and not exists (select 1 from private.public_profile_events where tenant_id = pg_temp.v('b')), 'lo que no cuadra o está apagado se ignora');

insert into public.leads (tenant_id, full_name, phone_e164, source, created_by, notice_version) values
  (pg_temp.v('a'), 'Ana Ficticia', '+525500000001', 'perfil', null, 'prueba'), (pg_temp.v('a'), 'Capturado A Mano', '+525500000002', 'perfil', pg_temp.uid('owner_a'), 'prueba'), (pg_temp.v('b'), 'De B', '+525500000003', 'perfil', null, 'prueba');
select pg_temp.assert_true(pg_temp.stats() -> 'current' = '{"visits": 2, "visitors": 2, "whatsapp": 2, "map": 1, "social": 1, "share": 1, "leads": 1}'::jsonb, 'totales del periodo, solo de la clínica');
select pg_temp.assert_true((select j -> 'sources' = '{"instagram": 1, "otro": 1}'::jsonb and j -> 'networks' = '{"instagram": 1}'::jsonb and jsonb_array_length(j -> 'days') = 7
    and j -> 'days' -> 6 ->> 'visits' = '2' and j -> 'days' -> 6 ->> 'contact' = '3' and j -> 'days' -> 0 ->> 'visits' = '0' and j -> 'previous' = 'null'::jsonb
    and j -> 'days' -> 6 ->> 'day' = j ->> 'to' and j -> 'days' -> 0 ->> 'day' = j ->> 'from'
  from pg_temp.stats() j), 'por origen, por red y por día; sin comparar lo que no se medía');
select pg_temp.assert_true(jsonb_array_length(pg_temp.stats(30) -> 'days') = 30 and jsonb_array_length(pg_temp.stats(90) -> 'days') = 90, 'periodos de 30 y 90 días');
insert into private.public_profile_events (tenant_id, created_at, kind, source, visitor) values
  (pg_temp.v('a'), now() - interval '9 days', 'visit', 'google', gen_random_uuid()), (pg_temp.v('a'), now() - interval '20 days', 'visit', 'google', gen_random_uuid());
select pg_temp.assert_true((select j -> 'previous' ->> 'visits' = '1' and j -> 'current' ->> 'visits' = '2' from pg_temp.stats() j), 'compara con los 7 días anteriores');

-- Topes y borrado.
insert into private.public_profile_events (tenant_id, created_at, kind, source, visitor) values (pg_temp.v('a'), now() - interval '401 days', 'visit', 'google', gen_random_uuid());
insert into private.public_profile_events (tenant_id, kind, source, visitor) select pg_temp.v('a'), 'map', 'directo', '00000000-0000-4000-9000-000000000009' from generate_series(1, 120);
select set_config('m13s.n', pg_temp.events_a()::text, true);
select pg_temp.track('map', '09');
select pg_temp.assert_true(pg_temp.events_a() = current_setting('m13s.n')::bigint, 'tope por visitante');
select pg_temp.track('map', '10');
select pg_temp.assert_true(pg_temp.events_a() = current_setting('m13s.n')::bigint and not exists (select 1 from private.public_profile_events where tenant_id = pg_temp.v('a') and created_at < now() - interval '400 days'), 'entra uno y se borra lo de hace más de 400 días');
insert into private.public_profile_events (tenant_id, kind, source, visitor) select pg_temp.v('a'), 'map', 'directo', gen_random_uuid() from generate_series(1, 3000);
select set_config('m13s.n', pg_temp.events_a()::text, true);
select pg_temp.track('map', '11');
select pg_temp.assert_true(pg_temp.events_a() = current_setting('m13s.n')::bigint, 'tope por clínica');

-- En solo lectura la gerencia sigue viendo sus números, pero ya no se mide.
update public.tenants set trial_ends_at = now() - interval '1 day' where id = pg_temp.v('a');
select pg_temp.assert_true((pg_temp.stats() -> 'current' ->> 'visits')::integer = 2, 'en solo lectura se consultan');
select pg_temp.assert_true((select count(*) from public.audit_logs where tenant_id = pg_temp.v('a') and (details::text like '%ficticia%' or details::text like '%Calle%')) = 0, 'la auditoría va sin enlaces ni direcciones');

select 'estadísticas del perfil: TODO OK' as resultado;
rollback;
