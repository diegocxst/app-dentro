-- =============================================================================
-- PRUEBAS · 20261217000400_visitor_chat (chat para visitantes, M14-B2)
-- Local: `npm run test:db`. Dev: `npx supabase db query --remote --yes -f <este archivo>`.
-- Actores: owner_a, reception_a, doctor_a, doctor2_a, owner_b y super, más el visitante
-- (service_role, como la Edge Function). Termina en ROLLBACK. Los conteos se acotan a las
-- conversaciones de prueba (en remoto corre con datos reales).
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
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid(k), 'role', 'authenticated', 'email', k || '.m14v@example.test')::text, true);
end $$;

create function pg_temp.logout() returns void language plpgsql as $$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
end $$;

create function pg_temp.v(k text) returns uuid language sql stable as $$ select current_setting('m14v.' || k)::uuid $$;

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

create function pg_temp.tok(n integer) returns text language sql immutable as $$ select encode(sha256(('m14v-' || n)::bytea), 'hex') $$;

create function pg_temp.start_sql(n integer, p_name text, p_phone text, p_email text, p_body text, p_ip text default null) returns text language sql as $$
  select format('select public.visitor_chat_start(%L, %L, %L, %L, %L, %L, %L)', pg_temp.tok(n), p_name, p_phone, p_email, p_body, 'borrador-prueba', p_ip);
$$;

create function pg_temp.vnotes(p_kind text) returns integer language sql as $$
  select count(*)::integer from public.platform_notifications
  where recipient = pg_temp.uid('super') and kind = p_kind and visitor_chat_id = pg_temp.v('c1') and opened_at is null;
$$;

-- ---------------------------------------------------------------- entorno ----
select pg_temp.assert_true(
  (select bool_and(not has_function_privilege('anon', f, 'EXECUTE') and not has_function_privilege('authenticated', f, 'EXECUTE')
                   and has_function_privilege('service_role', f, 'EXECUTE'))
   from unnest(array['public.visitor_chat_start(text,text,text,text,text,text,text)', 'public.visitor_chat_send(text,text)',
                     'public.visitor_chat_read(text)']) f),
  'las funciones del visitante son solo para la Edge Function');
select pg_temp.assert_true(
  (select bool_and(not has_function_privilege('anon', f, 'EXECUTE') and has_function_privilege('authenticated', f, 'EXECUTE'))
   from unnest(array['public.platform_visitor_chats(text,text,integer,integer)', 'public.platform_visitor_chat(uuid)',
                     'public.platform_reply_visitor(uuid,text)', 'public.platform_set_visitor_status(uuid,text)',
                     'public.list_platform_notifications(text,integer,integer,boolean)']) f),
  'las de la plataforma, solo para authenticated');
select pg_temp.assert_true(
  (select bool_and(not has_table_privilege(r, t, p))
   from unnest(array['anon', 'authenticated']) r, unnest(array['private.visitor_chats', 'private.visitor_messages']) t,
        unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE']) p),
  'nadie toca las tablas desde la app');

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
select '00000000-0000-0000-0000-000000000000', pg_temp.uid(k), 'authenticated', 'authenticated', k || '.m14v@example.test', '', now(),
  '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''
from unnest(array['owner_a', 'reception_a', 'doctor_a', 'doctor2_a', 'owner_b', 'super']) as k;
insert into private.platform_admins (user_id, note) values (pg_temp.uid('super'), 'prueba M14-B2');

select pg_temp.login_as('owner_a');
select set_config('m14v.a', (public.create_tenant('Clínica Visitantes A', 'clinic', 'm14v-test-a')).id::text, true);
select pg_temp.login_as('owner_b');
select set_config('m14v.b', (public.create_tenant('Consultorio Visitantes B', 'independent', 'm14v-test-b')).id::text, true);
select pg_temp.logout();
insert into public.memberships (tenant_id, user_id, role) values
  (pg_temp.v('a'), pg_temp.uid('reception_a'), 'reception'),
  (pg_temp.v('a'), pg_temp.uid('doctor_a'), 'doctor'),
  (pg_temp.v('a'), pg_temp.uid('doctor2_a'), 'doctor');
-- Las conversaciones reales no cuentan para el tope diario de la prueba (se revierte).
update private.visitor_chats set created_at = created_at - interval '2 days';

-- ---------------------------------------------------------------- empezar ----
select pg_temp.assert_true(
  (select j ->> 'status' = 'nuevo' and j ->> 'name' = 'Visitante Ficticio' and jsonb_array_length(j -> 'messages') = 1
          and j -> 'messages' -> 0 ->> 'body' = '¿Tienen plan para dos sucursales?' and not j ? 'phone' and not j ? 'id'
   from pg_temp.as_visitor(pg_temp.start_sql(1, '  Visitante Ficticio ', '+525500000001', null, ' ¿Tienen plan para dos sucursales? ', repeat('a', 64))) j),
  'el visitante empieza y ve su mensaje, sin datos internos');
select set_config('m14v.c1', (select id::text from private.visitor_chats where token_hash = pg_temp.tok(1)), true);
select pg_temp.assert_true(pg_temp.vnotes('visitor_new') = 1, 'la plataforma recibe el aviso');

select pg_temp.bad_visitor(pg_temp.start_sql(2, 'X', '+525500000001', null, 'Hola'), '22023', 'nombre muy corto');
select pg_temp.bad_visitor(pg_temp.start_sql(2, null, '+525500000001', null, 'Hola'), '22023', 'sin nombre');
select pg_temp.bad_visitor(pg_temp.start_sql(2, 'Ana', null, null, 'Hola'), '22023', 'sin contacto');
select pg_temp.bad_visitor(pg_temp.start_sql(2, 'Ana', '+525500000001', 'a@example.test', 'Hola'), '22023', 'un solo contacto');
select pg_temp.bad_visitor(pg_temp.start_sql(2, 'Ana', '5500000001', null, 'Hola'), '22023', 'WhatsApp sin lada');
select pg_temp.bad_visitor(pg_temp.start_sql(2, 'Ana', null, 'sin-arroba', 'Hola'), '22023', 'correo mal escrito');
select pg_temp.bad_visitor(pg_temp.start_sql(2, 'Ana', null, 'a@example.test', '   '), '22023', 'mensaje vacío');
select pg_temp.bad_visitor(pg_temp.start_sql(2, 'Ana', null, 'a@example.test', repeat('x', 2001)), '22023', 'mensaje muy largo');
select pg_temp.bad_visitor($$select public.visitor_chat_start('abc', 'Ana', null, 'a@example.test', 'Hola', 'v1')$$, '22023', 'el token va como huella');

-- ------------------------------------------------------------ aislamiento ----
select pg_temp.assert_true(
  pg_temp.as_visitor(format('select public.visitor_chat_read(%L)', pg_temp.tok(1))) -> 'messages' -> 0 ->> 'body' like '¿Tienen plan%',
  'con su token lee su conversación');
select pg_temp.bad_visitor(format('select public.visitor_chat_read(%L)', pg_temp.tok(99)), 'P0002', 'con otro token no lee nada');
select pg_temp.bad_visitor(format('select public.visitor_chat_send(%L, %L)', pg_temp.tok(99), 'Hola'), 'P0002', 'con otro token no escribe');
select pg_temp.bad_visitor('select public.visitor_chat_read(null)', 'P0002', 'sin token no lee nada');

select pg_temp.bad(k, 'select public.platform_visitor_chats()', '42501', k || ' no ve la bandeja'),
       pg_temp.bad(k, format('select public.platform_visitor_chat(%L)', pg_temp.v('c1')), '42501', k || ' no abre conversaciones'),
       pg_temp.bad(k, format('select public.platform_reply_visitor(%L, %L)', pg_temp.v('c1'), 'Hola'), '42501', k || ' no contesta'),
       pg_temp.bad(k, format('select public.platform_set_visitor_status(%L, %L)', pg_temp.v('c1'), 'cerrado'), '42501', k || ' no cierra'),
       pg_temp.bad(k, format('select public.visitor_chat_read(%L)', pg_temp.tok(1)), '42501', k || ' no usa las funciones del visitante'),
       pg_temp.bad(k, 'select count(*) from private.visitor_chats', '42501', k || ' no lee la tabla')
from unnest(array['owner_a', 'reception_a', 'doctor_a', 'doctor2_a', 'owner_b']) k;
select pg_temp.bad('super', 'select count(*) from private.visitor_messages', '42501', 'ni la plataforma lee la tabla directo');
select set_config('role', 'anon', true);
select pg_temp.expect_error('select public.platform_visitor_chats()', '42501', 'sin sesión no hay bandeja');
select pg_temp.expect_error(format('select public.visitor_chat_read(%L)', pg_temp.tok(1)), '42501', 'sin sesión no se llama a la base directo');
select pg_temp.logout();

-- ------------------------------------------------------------- plataforma ----
select pg_temp.assert_true(
  (select j ->> 'phone' = '+525500000001' and j ->> 'email' is null and j ->> 'status' = 'nuevo' and not j ? 'token_hash' and not j ? 'ip_hash'
   from pg_temp.as_json('super', format('select public.platform_visitor_chat(%L)', pg_temp.v('c1'))) j), 'la plataforma ve el contacto, sin token ni huella');
select pg_temp.assert_true(
  pg_temp.as_json('super', $$select public.platform_visitor_chats('nuevo', '55 0000 0001')$$) @> jsonb_build_object('items', jsonb_build_array(jsonb_build_object('id', pg_temp.v('c1')))),
  'busca por teléfono con espacios');
select pg_temp.assert_true(
  not pg_temp.as_json('super', $$select public.platform_visitor_chats(null, 'zz-nadie-zz')$$) @> jsonb_build_object('items', jsonb_build_array(jsonb_build_object('id', pg_temp.v('c1')))),
  'una búsqueda con letras no trae a todos');
select pg_temp.bad('super', $$select public.platform_visitor_chats('resuelto')$$, '22023', 'filtro no válido');

-- La app publicada no conoce estos avisos: solo salen si se piden.
select pg_temp.assert_true(
  not pg_temp.as_json('super', $$select public.list_platform_notifications('recent', 100)$$) @> '{"items":[{"kind":"visitor_new"}]}', 'sin pedirlos no salen');
select pg_temp.assert_true(
  pg_temp.as_json('super', $$select public.list_platform_notifications('recent', 100, 0, true)$$)
    @> jsonb_build_object('items', jsonb_build_array(jsonb_build_object('kind', 'visitor_new', 'visitor_chat_id', pg_temp.v('c1'), 'visitor_name', 'Visitante Ficticio'))),
  'al pedirlos sale el del visitante');

select pg_temp.bad('super', format('select public.platform_reply_visitor(%L, %L)', pg_temp.v('c1'), '  '), '22023', 'respuesta vacía');
select pg_temp.bad('super', format('select public.platform_reply_visitor(%L, %L)', gen_random_uuid(), 'Hola'), 'P0002', 'conversación inexistente');
select pg_temp.assert_true(
  pg_temp.as_json('super', format('select public.platform_reply_visitor(%L, %L)', pg_temp.v('c1'), 'Sí: cada sucursal extra cuesta $199 al mes.')) ->> 'status' = 'contestado',
  'contestar la deja contestada');
select pg_temp.assert_true(pg_temp.vnotes('visitor_new') = 0, 'contestar marca leído el aviso');
select pg_temp.assert_true(
  (select jsonb_array_length(j -> 'messages') = 2 and (j -> 'messages' -> 1 ->> 'from_platform')::boolean and not (j -> 'messages' -> 1) ? 'author' and j ->> 'status' = 'contestado'
   from pg_temp.as_visitor(format('select public.visitor_chat_read(%L)', pg_temp.tok(1))) j), 'el visitante ve la respuesta, sin saber quién la escribió');

-- Cerrar, y que el visitante la reabra al escribir.
select pg_temp.bad('super', format('select public.platform_set_visitor_status(%L, %L)', pg_temp.v('c1'), 'resuelto'), '22023', 'estatus no válido');
select pg_temp.as_json('super', format('select public.platform_set_visitor_status(%L, %L)', pg_temp.v('c1'), 'cerrado'));
select pg_temp.assert_true((select status = 'cerrado' from private.visitor_chats where id = pg_temp.v('c1')), 'la plataforma la cierra');
select pg_temp.as_visitor(format('select public.visitor_chat_send(%L, %L)', pg_temp.tok(1), 'Gracias, ¿y por doctor?'));
select pg_temp.as_visitor(format('select public.visitor_chat_send(%L, %L)', pg_temp.tok(1), 'Somos tres.'));
select pg_temp.assert_true((select status = 'nuevo' and last_from = 'visitor' from private.visitor_chats where id = pg_temp.v('c1')), 'si vuelve a escribir regresa a nuevo');
select pg_temp.assert_true(pg_temp.vnotes('visitor_message') = 1, 'un solo aviso sin abrir por conversación');

-- ---------------------------------------------------------------- límites ----
select pg_temp.bad_visitor(format('select public.visitor_chat_send(%L, %L)', pg_temp.tok(1), repeat('x', 2001)), '22023', 'mensaje muy largo');
insert into private.visitor_messages (chat_id, body) select pg_temp.v('c1'), 'relleno' from generate_series(1, 7);
select pg_temp.bad_visitor(format('select public.visitor_chat_send(%L, %L)', pg_temp.tok(1), 'uno más'), 'DC001', 'hasta 10 mensajes cada 10 minutos');
update private.visitor_messages set created_at = created_at - interval '11 minutes' where chat_id = pg_temp.v('c1');
select pg_temp.as_visitor(format('select public.visitor_chat_send(%L, %L)', pg_temp.tok(1), 'ya pasó un rato'));

select pg_temp.as_visitor(pg_temp.start_sql(n, 'Visitante ' || n, null, 'v' || n || '@example.test', 'Hola', repeat('a', 64))) from generate_series(11, 14) n;
select pg_temp.bad_visitor(pg_temp.start_sql(15, 'Visitante 15', null, 'v15@example.test', 'Hola', repeat('a', 64)), 'DC001', 'hasta 5 conversaciones por conexión al día');
select pg_temp.as_visitor(pg_temp.start_sql(16, 'Visitante 16', null, 'V16@Example.test', 'Hola', repeat('b', 64)));
select pg_temp.assert_true((select email = 'v16@example.test' from private.visitor_chats where token_hash = pg_temp.tok(16)), 'otra conexión sí puede, y el correo va en minúsculas');
update private.visitor_chats set created_at = now() - interval '25 hours' where ip_hash = repeat('a', 64);
select pg_temp.as_visitor(pg_temp.start_sql(17, 'Visitante 17', null, 'v17@example.test', 'Hola', repeat('a', 64)));
select pg_temp.assert_true((select ip_hash is null from private.visitor_chats where id = pg_temp.v('c1')), 'la huella de la conexión se borra al día');
insert into private.visitor_chats (token_hash, name, email, privacy_version)
  select pg_temp.tok(1000 + n), 'Relleno', 'r@example.test', 'v' from generate_series(1, 198) n;
select pg_temp.bad_visitor(pg_temp.start_sql(18, 'Visitante 18', null, 'v18@example.test', 'Hola', repeat('c', 64)), 'DC001', 'hasta 200 conversaciones al día');

select 'chat para visitantes: todas las pruebas pasaron' as resultado;

rollback;
