-- =============================================================================
-- PRUEBAS · 20261216000200_account_notices (avisos de cuenta y de la plataforma, M15-B1)
-- Local: `npm run test:db`. Dev: `npx supabase db query --remote --yes -f <este archivo>`.
-- Actores: owner_a, reception_a, doctor_a, doctor2_a, owner_b y super. Termina en ROLLBACK.
-- Todo se acota a las clínicas de prueba (en remoto corren con datos reales).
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
    when 'owner_b' then 'e5' when 'super' then 'e6' end)::uuid;
$$;

create function pg_temp.login_as(k text) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid(k), 'role', 'authenticated', 'email', k || '.m15b@example.test')::text, true);
end $$;

create function pg_temp.logout() returns void language plpgsql as $$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
end $$;

create function pg_temp.v(k text) returns uuid language sql stable as $$ select current_setting('m15b.' || k)::uuid $$;

create function pg_temp.bad(k text, p_sql text, p_state text, p_msg text) returns void language plpgsql as $$
begin
  perform pg_temp.login_as(k);
  perform pg_temp.expect_error(p_sql, p_state, p_msg);
  perform pg_temp.logout();
end $$;

create function pg_temp.mine(k text, t text) returns jsonb language plpgsql as $$
declare j jsonb;
begin
  perform pg_temp.login_as(k);
  j := public.list_notifications(pg_temp.v(t), 'all', 100, 0);
  perform pg_temp.logout();
  return j;
end $$;

-- Avisos de cuenta visibles de una persona (kind:días).
create function pg_temp.acct(k text, t text) returns text language sql as $$
  select coalesce(string_agg(i ->> 'kind' || coalesce(':' || (i ->> 'notice_days'), ''), ',' order by i ->> 'created_at', i ->> 'kind', i ->> 'notice_days'), '')
  from jsonb_array_elements(pg_temp.mine(k, t) -> 'items') i
  where i ->> 'kind' in ('trial_ending', 'trial_expired', 'plan_changed', 'account_active');
$$;

create function pg_temp.plat(t text) returns text language plpgsql as $$
declare r text;
begin
  perform pg_temp.login_as('super');
  select coalesce(string_agg(i ->> 'kind', ',' order by i ->> 'created_at', i ->> 'kind'), '') into r
  from jsonb_array_elements(public.list_platform_notifications('all', 100, 0) -> 'items') i
  where i ->> 'tenant_id' = pg_temp.v(t)::text;
  perform pg_temp.logout();
  return r;
end $$;

-- ---------------------------------------------------------------- entorno ----
select pg_temp.assert_true(
  (select bool_and(not has_function_privilege('anon', f, 'EXECUTE') and has_function_privilege('authenticated', f, 'EXECUTE'))
   from unnest(array['public.list_platform_notifications(text,integer,integer,boolean)', 'public.open_platform_notifications(uuid)']) f),
  'las funciones nuevas son solo para authenticated');
select pg_temp.assert_true(
  not has_function_privilege('authenticated', 'private.ensure_platform_notifications()', 'EXECUTE')
  and not has_function_privilege('authenticated', 'private.ensure_trial_notifications(uuid,uuid)', 'EXECUTE')
  and not has_table_privilege('authenticated', 'public.platform_notifications', 'INSERT')
  and not has_table_privilege('authenticated', 'public.platform_notifications', 'UPDATE'),
  'los avisos solo se escriben desde el servidor');

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
select '00000000-0000-0000-0000-000000000000', pg_temp.uid(k), 'authenticated', 'authenticated', k || '.m15b@example.test', '', now(),
  '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''
from unnest(array['owner_a', 'reception_a', 'doctor_a', 'doctor2_a', 'owner_b', 'super']) as k;
insert into private.platform_admins (user_id, note) values (pg_temp.uid('super'), 'prueba M15-B1');

select pg_temp.login_as('owner_a');
select set_config('m15b.a', (public.create_tenant('Clínica Avisos A', 'clinic', 'm15b-test-a')).id::text, true);
select pg_temp.login_as('owner_b');
select set_config('m15b.b', (public.create_tenant('Consultorio Avisos B', 'independent', 'm15b-test-b')).id::text, true);
select pg_temp.logout();
insert into public.memberships (tenant_id, user_id, role) values
  (pg_temp.v('a'), pg_temp.uid('reception_a'), 'reception'),
  (pg_temp.v('a'), pg_temp.uid('doctor_a'), 'doctor'),
  (pg_temp.v('a'), pg_temp.uid('doctor2_a'), 'admin');

-- ------------------------------------------------------ registro nuevo -------
select pg_temp.assert_true(pg_temp.plat('a') = 'tenant_new' and pg_temp.plat('b') = 'tenant_new',
  'cada clínica nueva avisa al superadmin');
select pg_temp.bad('owner_a', $$select public.list_platform_notifications()$$, '42501', 'la dueña no lee los avisos de la plataforma');
select pg_temp.bad('reception_a', $$select public.open_platform_notifications()$$, '42501', 'recepción no abre avisos de la plataforma');
select pg_temp.login_as('owner_a');
select pg_temp.assert_true((select count(*) = 0 from public.platform_notifications), 'la tabla de la plataforma no se lee desde una clínica');
select pg_temp.logout();

-- ------------------------------------------------------ prueba por vencer ----
select pg_temp.assert_true(pg_temp.acct('owner_a', 'a') = '', 'con 30 días de prueba no hay aviso');
update public.tenants set trial_ends_at = now() + interval '6 days' where id = pg_temp.v('a');
select pg_temp.assert_true(pg_temp.acct('owner_a', 'a') = 'trial_ending:7', 'a 6 días: aviso de 7 días a la dueña');
select pg_temp.assert_true(pg_temp.acct('owner_a', 'a') = 'trial_ending:7', 'leer otra vez no lo repite');
select pg_temp.assert_true(pg_temp.acct('doctor2_a', 'a') = 'trial_ending:7', 'la administración también lo recibe');
select pg_temp.assert_true(pg_temp.acct('reception_a', 'a') = '' and pg_temp.acct('doctor_a', 'a') = '',
  'recepción y doctores no reciben avisos de cuenta');
select pg_temp.assert_true(pg_temp.plat('a') = 'tenant_new', 'a 6 días la plataforma todavía no avisa');

update public.tenants set trial_ends_at = now() + interval '2 days' where id = pg_temp.v('a');
select pg_temp.assert_true(pg_temp.acct('owner_a', 'a') = 'trial_ending:3',
  'otra fecha de fin: el aviso viejo se oculta y sale el de 3 días (solo el umbral más cercano)');
select pg_temp.assert_true(pg_temp.plat('a') = 'tenant_new,tenant_trial_ending', 'a 3 días o menos avisa a la plataforma');
-- El último día (en la base now() no avanza: se acerca la fecha y se deja el aviso de
-- 3 días con la misma fecha de fin, como pasaría con el tiempo).
update public.tenants set trial_ends_at = now() + interval '20 hours' where id = pg_temp.v('a');
update public.notifications n set ref_date = (t.trial_ends_at at time zone private.tenant_tz(t.id))::date
  from public.tenants t where t.id = n.tenant_id and n.tenant_id = pg_temp.v('a') and n.kind = 'trial_ending' and n.notice_days = 3;
select pg_temp.assert_true(pg_temp.acct('owner_a', 'a') = 'trial_ending:1,trial_ending:3',
  'el último día sale el de 1 día y el de 3 sigue (misma fecha de fin)');

-- ------------------------------------------------------------- vencida -------
update public.tenants set trial_ends_at = now() - interval '1 hour' where id = pg_temp.v('a');
select pg_temp.assert_true(pg_temp.acct('owner_a', 'a') = 'trial_expired', 'prueba vencida: aviso a la gerencia');
select pg_temp.assert_true(pg_temp.plat('a') = 'tenant_new,tenant_trial_expired', 'y a la plataforma');
select pg_temp.login_as('owner_a');
select pg_temp.assert_true(public.open_notifications(pg_temp.v('a')) >= 1, 'en solo lectura todavía se abren los avisos');
select pg_temp.logout();

-- ----------------------------------------------- la plataforma activa --------
select pg_temp.login_as('super');
select public.platform_set_trial(pg_temp.v('a'), null, 'Pagó el plan anual');
select public.platform_update_plan(pg_temp.v('b'), 'independent', 1, 0, 'Pidió un doctor extra');
select pg_temp.logout();
select pg_temp.assert_true(pg_temp.acct('owner_a', 'a') = 'account_active', 'activada: aviso de cuenta activa y se ocultan los de prueba');
select pg_temp.assert_true(pg_temp.acct('reception_a', 'a') = '', 'recepción no lo recibe');
select pg_temp.assert_true(pg_temp.plat('a') = 'tenant_new', 'la plataforma deja de ver la prueba vencida de una clínica activa');
select pg_temp.assert_true(pg_temp.acct('owner_b', 'b') = 'plan_changed', 'cambiar el plan avisa a su gerencia');
select pg_temp.assert_true(
  (select count(*) = 0 from public.notifications where tenant_id = pg_temp.v('a') and kind = 'plan_changed'),
  'el cambio de otra clínica no avisa aquí');
select pg_temp.login_as('owner_b');
select pg_temp.assert_true((select count(*) = 0 from public.notifications where tenant_id = pg_temp.v('a')), 'owner_b no lee avisos de A');
select pg_temp.logout();
select pg_temp.login_as('super');
select pg_temp.expect_error(format($$select public.list_notifications(%L)$$, pg_temp.v('a')), '42501', 'el superadmin no lee la campana de una clínica ajena');
select pg_temp.logout();

-- ---------------------------------------------------------------- abrir -----
select pg_temp.login_as('super');
select pg_temp.expect_error(format($$select public.open_platform_notifications(%L)$$, gen_random_uuid()), 'P0002', 'abrir un aviso que no existe');
select pg_temp.assert_true(public.open_platform_notifications(
  (select id from public.platform_notifications where tenant_id = pg_temp.v('b') and kind = 'tenant_new')) = 1, 'se abre un aviso');
select pg_temp.assert_true(
  (select count(*) = 1 from jsonb_array_elements(public.list_platform_notifications('recent', 100, 0) -> 'items') i
    where i ->> 'tenant_id' = pg_temp.v('b')::text and i ->> 'opened_at' is not null),
  'abierto: sigue en la campana hasta 48 h');
select pg_temp.logout();

-- ------------------------------------------------------------- espacio ------
-- Sin revisión previa (no usar current_date: va en UTC y en México puede seguir siendo «hoy»).
update private.platform_space_state set over = true, since = date '2026-01-01', checked_on = null;
select pg_temp.login_as('super');
select public.list_platform_notifications();
select pg_temp.logout();
select pg_temp.assert_true(
  (select bool_and(not over and since is null and checked_on = (now() at time zone 'America/Mexico_City')::date) from private.platform_space_state),
  'la revisión diaria baja la marca cuando el espacio está por debajo del 80 %');
update private.platform_space_state set over = true;
select pg_temp.login_as('super');
select public.list_platform_notifications();
select pg_temp.logout();
select pg_temp.assert_true((select bool_and(over) from private.platform_space_state),
  'solo se revisa una vez al día');

select 'avisos de cuenta y de la plataforma: todas las pruebas pasaron' as resultado;

rollback;
