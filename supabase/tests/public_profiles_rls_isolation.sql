-- =============================================================================
-- PRUEBAS · 20261227000100_public_profiles (perfil público, E6-A · M13)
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
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid(k), 'role', 'authenticated', 'email', k || '.m13p@example.test')::text, true);
end $$;

create function pg_temp.logout() returns void language plpgsql as $$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
end $$;

create function pg_temp.v(k text) returns uuid language sql stable as $$ select current_setting('m13p.' || k)::uuid $$;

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

create function pg_temp.submit_sql(p_slug text, p_name text, p_phone text, p_email text, p_treatment uuid default null, p_when text default 'tarde', p_ip text default null) returns text language sql as $$
  select format('select public.public_profile_submit(%L, %L, %L, %L, %L, %L, %L, %L)', p_slug, p_name, p_phone, p_email, p_treatment, p_when, 'perfil-prueba', p_ip);
$$;
create function pg_temp.leads_a() returns integer language sql as $$
  select count(*)::integer from public.leads where tenant_id = pg_temp.v('a');
$$;
create function pg_temp.save_sql(k text, p_doctors uuid[], p_treatments uuid[], p_prices boolean default false, p_wa boolean default true) returns text language sql as $$
  select format('select public.save_public_profile(%L, %L, %L, %L, %L, %L, ''{}'', null)', pg_temp.v(k), ' Sonrisas sanas ', p_prices, p_wa, p_doctors, p_treatments);
$$;

-- ---------------------------------------------------------------- permisos ----
select pg_temp.assert_true(
  (select bool_and(not has_function_privilege('anon', f, 'EXECUTE') and not has_function_privilege('authenticated', f, 'EXECUTE') and has_function_privilege('service_role', f, 'EXECUTE'))
   from unnest(array['public.public_profile_read(text)', 'public.public_profile_submit(text,text,text,text,uuid,text,text,text)']) f),
  'las funciones del visitante son solo para la Edge Function');
select pg_temp.assert_true(
  (select bool_and(not has_function_privilege('anon', f, 'EXECUTE') and has_function_privilege('authenticated', f, 'EXECUTE'))
   from unnest(array['public.get_public_profile(uuid)', 'public.save_public_profile(uuid,text,boolean,boolean,uuid[],uuid[],jsonb,uuid)',
                     'public.set_public_profile_published(uuid,boolean)', 'public.set_tenant_slug(uuid,text)']) f),
  'las de la gerencia, solo con sesión');
select pg_temp.assert_true(
  (select bool_and(not has_table_privilege('anon', t, 'SELECT') and not has_table_privilege('authenticated', t, 'INSERT')
                   and not has_table_privilege('authenticated', t, 'UPDATE') and not has_table_privilege('authenticated', t, 'DELETE'))
   from unnest(array['public.public_profiles', 'public.public_profile_doctors', 'public.public_profile_treatments']) t),
  'las tablas no se escriben desde la app');

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
select '00000000-0000-0000-0000-000000000000', pg_temp.uid(k), 'authenticated', 'authenticated', k || '.m13p@example.test', '', now(),
  '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''
from unnest(array['owner_a', 'reception_a', 'doctor_a', 'doctor2_a', 'owner_b', 'super']) as k;
insert into private.platform_admins (user_id, note) values (pg_temp.uid('super'), 'prueba M13');

select pg_temp.login_as('owner_a');
select set_config('m13p.a', (public.create_tenant('Clínica Perfil A', 'clinic', 'm13p-test-a')).id::text, true);
select pg_temp.login_as('owner_b');
select set_config('m13p.b', (public.create_tenant('Consultorio Perfil B', 'independent', 'm13p-test-b')).id::text, true);
select pg_temp.logout();
insert into public.memberships (tenant_id, user_id, role) values
  (pg_temp.v('a'), pg_temp.uid('reception_a'), 'reception'),
  (pg_temp.v('a'), pg_temp.uid('doctor_a'), 'doctor'),
  (pg_temp.v('a'), pg_temp.uid('doctor2_a'), 'doctor');

insert into public.memberships (tenant_id, user_id, role, display_name) values (pg_temp.v('a'), null, 'doctor_intern', 'Pasante Ficticio');
update public.memberships set display_name = 'Doctora Uno' where tenant_id = pg_temp.v('a') and user_id = pg_temp.uid('doctor_a');
update public.memberships set display_name = 'Doctor Dos' where tenant_id = pg_temp.v('a') and user_id = pg_temp.uid('doctor2_a');
update public.tenants set whatsapp_e164 = '+525500000099' where id = pg_temp.v('a');
insert into public.treatments (tenant_id, category, name, price_mxn) values
  (pg_temp.v('a'), 'preventiva', 'M13 Limpieza', 800), (pg_temp.v('a'), 'otros', 'M13 Oculto', 999), (pg_temp.v('b'), 'otros', 'M13 De B', 500);
select set_config('m13p.d1', (select id::text from public.memberships where tenant_id = pg_temp.v('a') and user_id = pg_temp.uid('doctor_a')), true),
       set_config('m13p.d2', (select id::text from public.memberships where tenant_id = pg_temp.v('a') and user_id = pg_temp.uid('doctor2_a')), true),
       set_config('m13p.rec', (select id::text from public.memberships where tenant_id = pg_temp.v('a') and user_id = pg_temp.uid('reception_a')), true),
       set_config('m13p.pas', (select id::text from public.memberships where tenant_id = pg_temp.v('a') and role = 'doctor_intern'), true),
       set_config('m13p.t1', (select id::text from public.treatments where tenant_id = pg_temp.v('a') and name = 'M13 Limpieza'), true),
       set_config('m13p.t2', (select id::text from public.treatments where tenant_id = pg_temp.v('a') and name = 'M13 Oculto'), true),
       set_config('m13p.tb', (select id::text from public.treatments where tenant_id = pg_temp.v('b') and name = 'M13 De B'), true);

-- ----------------------------------------------------- apagado por omisión ----
select pg_temp.assert_true((select not (j ->> 'is_published')::boolean and (j ->> 'show_prices')::boolean and j ->> 'slug' = 'm13p-test-a'
  from pg_temp.as_json('owner_a', format('select public.get_public_profile(%L)', pg_temp.v('a'))) j), 'empieza apagado y con precios');
select pg_temp.bad_visitor($$select public.public_profile_read('m13p-test-a')$$, 'P0002', 'apagado no se ve');
select pg_temp.bad_visitor(pg_temp.submit_sql('m13p-test-a', 'Ana Ficticia', '+525500000001', null), 'P0002', 'apagado no recibe datos');

-- ------------------------------------------------------------- solo gerencia ----
select pg_temp.bad(k, format('select public.get_public_profile(%L)', pg_temp.v('a')), '42501', k || ' no ve los ajustes'),
       pg_temp.bad(k, pg_temp.save_sql('a', '{}', '{}'), '42501', k || ' no guarda'),
       pg_temp.bad(k, format('select public.set_public_profile_published(%L, true)', pg_temp.v('a')), '42501', k || ' no publica'),
       pg_temp.bad(k, format('select public.set_tenant_slug(%L, %L)', pg_temp.v('a'), 'm13p-otra'), '42501', k || ' no cambia la dirección')
from unnest(array['reception_a', 'doctor_a', 'doctor2_a', 'owner_b', 'super']) k;

select pg_temp.bad('owner_a', pg_temp.save_sql('a', array[pg_temp.v('pas')], '{}'), '22023', 'un pasante no aparece');
select pg_temp.bad('owner_a', pg_temp.save_sql('a', array[pg_temp.v('rec')], '{}'), '22023', 'recepción no aparece como doctor');
select pg_temp.bad('owner_a', pg_temp.save_sql('a', '{}', array[pg_temp.v('tb')]), '22023', 'tratamiento de otra clínica');
select pg_temp.bad('owner_a', format('select public.save_public_profile(%L, %L, false, true, %L, %L, ''{}'', null)', pg_temp.v('a'), repeat('x', 601), '{}', '{}'), '22023', 'presentación muy larga');

-- ---------------------------------------------------------------- publicar ----
select pg_temp.as_json('owner_a', pg_temp.save_sql('a', array[pg_temp.v('d1')], array[pg_temp.v('t1')]));
select pg_temp.as_json('owner_a', format('select public.set_public_profile_published(%L, true)', pg_temp.v('a')));
select pg_temp.assert_true((select j -> 'profile' ->> 'about' = 'Sonrisas sanas'
    and jsonb_array_length(j -> 'profile' -> 'doctors') = 1 and j -> 'profile' -> 'doctors' -> 0 ->> 'name' = 'Doctora Uno'
    and jsonb_array_length(j -> 'profile' -> 'treatments') = 1 and j -> 'profile' -> 'treatments' -> 0 ->> 'name' = 'M13 Limpieza'
    and j -> 'profile' -> 'treatments' -> 0 ->> 'price' is null
    and j -> 'profile' ->> 'whatsapp' = '+525500000099'
    and j::text not like '%M13 Oculto%' and j::text not like '%Doctor Dos%' and j::text not like '%example.test%' and j::text not like '%800%'
  from pg_temp.as_visitor($$select public.public_profile_read('m13p-test-a')$$) j), 'el visitante ve solo lo elegido, sin precios si la gerencia los oculta');
select pg_temp.bad_visitor($$select public.public_profile_read('m13p-test-b')$$, 'P0002', 'el de B sigue apagado');
select pg_temp.as_json('owner_a', pg_temp.save_sql('a', array[pg_temp.v('d1')], array[pg_temp.v('t1')], true, false));
select pg_temp.assert_true((select (j -> 'profile' -> 'treatments' -> 0 ->> 'price')::numeric = 800 and j -> 'profile' ->> 'whatsapp' is null
  from pg_temp.as_visitor($$select public.public_profile_read('m13p-test-a')$$) j), 'con precios y sin WhatsApp cuando la gerencia lo decide');

select pg_temp.login_as('owner_b');
select pg_temp.assert_true((select count(*) from public.public_profiles where tenant_id = pg_temp.v('a')) = 0
  and (select count(*) from public.public_profile_doctors where tenant_id = pg_temp.v('a')) = 0
  and (select count(*) from public.public_profile_treatments where tenant_id = pg_temp.v('a')) = 0, 'B no lee los ajustes de A');
select pg_temp.logout();

-- ------------------------------------------------------------------- leads ----
select pg_temp.assert_true(pg_temp.as_visitor(pg_temp.submit_sql('m13p-test-a', ' Ana Ficticia ', '+525500000001', null, pg_temp.v('t1'))) = '{"ok": true}'::jsonb, 'el visitante solo recibe un «ok»');
select pg_temp.assert_true((select full_name = 'Ana Ficticia' and source = 'perfil' and status = 'nuevo' and notice_version = 'perfil-prueba'
    and interest = 'M13 Limpieza · Le acomoda por la tarde' and created_by is null
  from public.leads where tenant_id = pg_temp.v('a')), 'entra como lead nuevo del perfil público');
select pg_temp.assert_true((select count(*) from public.notifications where tenant_id = pg_temp.v('a') and kind = 'lead_new') = 2, 'avisa a la dueña y a recepción, no a los doctores');
select pg_temp.assert_true((select j -> 'items' @> '[{"kind": "lead_new", "lead_name": "Ana Ficticia"}]'
  from pg_temp.as_json('reception_a', format('select public.list_notifications(%L)', pg_temp.v('a'))) j), 'recepción lo ve en la campana');
update public.memberships set role = 'doctor' where id = pg_temp.v('rec');
select pg_temp.assert_true((select not j -> 'items' @> '[{"kind": "lead_new"}]'
  from pg_temp.as_json('reception_a', format('select public.list_notifications(%L)', pg_temp.v('a'))) j), 'si deja recepción, ya no ve el aviso');
update public.memberships set role = 'reception' where id = pg_temp.v('rec');

create function pg_temp.lead_news() returns bigint language sql as $$ select count(*) from public.notifications where tenant_id = pg_temp.v('a') and kind = 'lead_new' $$;
create function pg_temp.ana_notes() returns bigint language sql as $$
  select count(*) from public.lead_activity a join public.leads l on l.id = a.lead_id where l.tenant_id = pg_temp.v('a') and l.full_name = 'Ana Ficticia' and a.kind = 'note' and a.actor_id is null;
$$;
select pg_temp.as_visitor(pg_temp.submit_sql('m13p-test-a', 'Ana Ficticia', '+525500000001', null, pg_temp.v('t1')));
select pg_temp.assert_true(pg_temp.leads_a() = 1 and pg_temp.lead_news() = 2 and pg_temp.ana_notes() = 0, 'un doble toque no duplica ni avisa dos veces');
select pg_temp.as_visitor(pg_temp.submit_sql('m13p-test-a', ' ana ficticia', '+525500000001', null, null, 'manana')), pg_temp.as_visitor(pg_temp.submit_sql('m13p-test-a', 'Ana Ficticia', '+525500000001', null, null, 'manana'));
select pg_temp.assert_true(pg_temp.leads_a() = 1 and pg_temp.lead_news() = 4 and pg_temp.ana_notes() = 1, 'la misma persona con otra solicitud: nota en su lead y otro aviso, una sola vez');
select pg_temp.as_visitor(pg_temp.submit_sql('m13p-test-a', 'Hijo de Ana', '+525500000001', null));
select pg_temp.assert_true(pg_temp.leads_a() = 2 and pg_temp.lead_news() = 6, 'mismo teléfono con otro nombre: lead nuevo con su aviso');

select pg_temp.bad_visitor(pg_temp.submit_sql('m13p-test-a', 'X', '+525500000002', null), '22023', 'nombre muy corto');
select pg_temp.bad_visitor(pg_temp.submit_sql('m13p-test-a', null, '+525500000002', null), '22023', 'sin nombre');
select pg_temp.bad_visitor(pg_temp.submit_sql('m13p-test-a', 'Luis', null, null), '22023', 'sin contacto');
select pg_temp.bad_visitor(pg_temp.submit_sql('m13p-test-a', 'Luis', '5500000002', null), '22023', 'WhatsApp sin lada');
select pg_temp.bad_visitor(pg_temp.submit_sql('m13p-test-a', 'Luis', null, 'sin-arroba'), '22023', 'correo mal escrito');
select pg_temp.bad_visitor(pg_temp.submit_sql('m13p-test-a', 'Luis', '+525500000002', null, null, 'nunca'), '22023', 'horario fuera de la lista');
select pg_temp.bad_visitor(pg_temp.submit_sql('m13p-test-a', 'Luis', '+525500000002', null, null, null), '22023', 'sin horario');
select pg_temp.bad_visitor(pg_temp.submit_sql('m13p-test-a', 'Luis', '+525500000002', null, pg_temp.v('t2')), '22023', 'tratamiento que no se muestra');

-- ----------------------------------------------------------------- límites ----
select pg_temp.as_visitor(pg_temp.submit_sql('m13p-test-a', 'Visita ' || n, '+52550000010' || n, null, null, 'manana', repeat('a', 64))) from generate_series(1, 5) n;
select pg_temp.bad_visitor(pg_temp.submit_sql('m13p-test-a', 'Visita 6', '+525500000106', null, null, 'manana', repeat('a', 64)), 'DP001', 'el sexto de la misma conexión no pasa');
insert into private.public_lead_hits (tenant_id) select pg_temp.v('a') from generate_series(1, 50);
select pg_temp.bad_visitor(pg_temp.submit_sql('m13p-test-a', 'Visita 7', '+525500000107', null), 'DP001', 'tope diario de la clínica');
delete from private.public_lead_hits where tenant_id = pg_temp.v('a');

-- ------------------------------------------------- apagar, plan y dirección ----
select pg_temp.bad('owner_a', format('select public.set_tenant_slug(%L, %L)', pg_temp.v('a'), 'm13p-nueva'), '22023', 'publicado no cambia de dirección');
update public.tenants set trial_ends_at = now() - interval '1 day' where id = pg_temp.v('a');
select pg_temp.bad_visitor($$select public.public_profile_read('m13p-test-a')$$, 'P0002', 'en solo lectura no se ve');
select pg_temp.bad('owner_a', format('select public.set_public_profile_published(%L, false)', pg_temp.v('a')), '42501', 'en solo lectura no se cambia');
update public.tenants set trial_ends_at = null where id = pg_temp.v('a');
select pg_temp.as_json('owner_a', format('select public.set_public_profile_published(%L, false)', pg_temp.v('a')));
select pg_temp.bad_visitor($$select public.public_profile_read('m13p-test-a')$$, 'P0002', 'al apagarlo deja de verse');
select pg_temp.bad('owner_a', format('select public.set_tenant_slug(%L, %L)', pg_temp.v('a'), 'm13p-test-b'), '23505', 'dirección ocupada');
select pg_temp.bad('owner_a', format('select public.set_tenant_slug(%L, %L)', pg_temp.v('a'), 'brand'), '23514', 'dirección reservada');
select pg_temp.login_as('owner_a');
select pg_temp.assert_true(public.set_tenant_slug(pg_temp.v('a'), ' M13P-Nueva ') = 'm13p-nueva', 'apagado sí cambia de dirección');
select pg_temp.logout();
select pg_temp.assert_true((select count(*) from public.audit_logs where tenant_id = pg_temp.v('a') and (details::text like '%Ana%' or details::text like '%5500000%')) = 0, 'la auditoría va sin datos personales');

select 'perfil público: TODO OK' as resultado;
rollback;
