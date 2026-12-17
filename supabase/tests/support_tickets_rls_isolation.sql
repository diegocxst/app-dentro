-- =============================================================================
-- PRUEBAS · 20261216000300_support_tickets (tickets de soporte, M15-B2-A)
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
    when 'owner_a' then 'd1' when 'reception_a' then 'd2' when 'doctor_a' then 'd3' when 'doctor2_a' then 'd4'
    when 'owner_b' then 'd5' when 'super' then 'd6' end)::uuid;
$$;

create function pg_temp.login_as(k text) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid(k), 'role', 'authenticated', 'email', k || '.m15t@example.test')::text, true);
end $$;

create function pg_temp.logout() returns void language plpgsql as $$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
end $$;

create function pg_temp.v(k text) returns uuid language sql stable as $$ select current_setting('m15t.' || k)::uuid $$;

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

-- Avisos de tickets de una persona en la clínica A (kind por ticket).
create function pg_temp.tnotes(k text) returns integer language sql as $$
  select count(*)::integer from public.notifications n
  join public.memberships m on m.id = n.recipient
  where n.tenant_id = pg_temp.v('a') and m.user_id = pg_temp.uid(k) and n.kind like 'ticket_%' and n.opened_at is null;
$$;

create function pg_temp.pnotes(kind text, t text) returns integer language sql as $$
  select count(*)::integer from public.platform_notifications
  where recipient = pg_temp.uid('super') and kind = $1 and ticket_id = pg_temp.v(t);
$$;

-- ---------------------------------------------------------------- entorno ----
select pg_temp.assert_true(
  (select bool_and(not has_function_privilege('anon', f, 'EXECUTE') and has_function_privilege('authenticated', f, 'EXECUTE'))
   from unnest(array[
     'public.create_support_ticket(uuid,text,text,text)', 'public.reply_support_ticket(uuid,text)',
     'public.platform_reply_ticket(uuid,text,text)', 'public.platform_set_ticket_status(uuid,text)',
     'public.attach_support_files(uuid,text[])', 'public.list_support_tickets(uuid,text,integer,integer)',
     'public.get_support_ticket(uuid)', 'public.platform_tickets(text,text,integer,integer)']) f),
  'las funciones nuevas son solo para authenticated');
select pg_temp.assert_true(
  not has_function_privilege('authenticated', 'private.require_ticket(uuid)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'private.notify_ticket_clinic(public.support_tickets,text)', 'EXECUTE')
  and not has_table_privilege('authenticated', 'public.support_tickets', 'INSERT')
  and not has_table_privilege('authenticated', 'public.support_messages', 'UPDATE'),
  'los tickets solo se escriben por RPC');

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
select '00000000-0000-0000-0000-000000000000', pg_temp.uid(k), 'authenticated', 'authenticated', k || '.m15t@example.test', '', now(),
  '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''
from unnest(array['owner_a', 'reception_a', 'doctor_a', 'doctor2_a', 'owner_b', 'super']) as k;
insert into private.platform_admins (user_id, note) values (pg_temp.uid('super'), 'prueba M15-B2');

select pg_temp.login_as('owner_a');
select set_config('m15t.a', (public.create_tenant('Clínica Soporte A', 'clinic', 'm15t-test-a')).id::text, true);
select pg_temp.login_as('owner_b');
select set_config('m15t.b', (public.create_tenant('Consultorio Soporte B', 'independent', 'm15t-test-b')).id::text, true);
select pg_temp.logout();
insert into public.memberships (tenant_id, user_id, role) values
  (pg_temp.v('a'), pg_temp.uid('reception_a'), 'reception'),
  (pg_temp.v('a'), pg_temp.uid('doctor_a'), 'doctor'),
  (pg_temp.v('a'), pg_temp.uid('doctor2_a'), 'admin');

-- ------------------------------------------------------------------ abrir ----
select set_config('m15t.t1', (pg_temp.as_json('reception_a', format(
  $$select public.create_support_ticket(%L, 'duda', 'No veo la agenda', 'Al abrir la agenda sale en blanco.')$$, pg_temp.v('a'))) ->> 'id'), true);
select set_config('m15t.m1', (select id::text from public.support_messages where ticket_id = pg_temp.v('t1')), true);
select pg_temp.bad('reception_a', format($$select public.create_support_ticket(%L, 'plan', 'Quiero más doctores', 'Necesitamos dos más.')$$, pg_temp.v('a')),
  '42501', 'recepción no pide cambios de plan');
select pg_temp.bad('reception_a', format($$select public.create_support_ticket(%L, 'duda', 'Ok', 'Hola')$$, pg_temp.v('a')),
  '22023', 'el asunto pide al menos 3 letras');
select pg_temp.bad('reception_a', format($$select public.create_support_ticket(%L, 'duda', 'Sin mensaje', '   ')$$, pg_temp.v('a')),
  '22023', 'el mensaje no va vacío');
select pg_temp.bad('owner_b', format($$select public.create_support_ticket(%L, 'duda', 'Ajeno', 'No soy de aquí')$$, pg_temp.v('a')),
  '42501', 'no se abren tickets en otra clínica');
select set_config('m15t.t2', (pg_temp.as_json('owner_a', format(
  $$select public.create_support_ticket(%L, 'plan', 'Quiero el plan Clínica', 'Somos tres doctores.')$$, pg_temp.v('a'))) ->> 'id'), true);
select pg_temp.assert_true(pg_temp.pnotes('ticket_new', 't1') = 1 and pg_temp.pnotes('ticket_new', 't2') = 1,
  'cada ticket nuevo avisa a la plataforma');
select pg_temp.assert_true(
  (select count(*) = 2 from public.audit_logs where tenant_id = pg_temp.v('a') and action = 'support.ticket_opened'
     and details ? 'kind' and not details ? 'subject'),
  'la auditoría guarda el tipo, no el contenido');

-- ------------------------------------------------------------- quién ve -------
select pg_temp.assert_true(
  (pg_temp.as_json('reception_a', format($$select public.list_support_tickets(%L)$$, pg_temp.v('a'))) ->> 'total')::int = 1
  and (pg_temp.as_json('owner_a', format($$select public.list_support_tickets(%L)$$, pg_temp.v('a'))) ->> 'total')::int = 2
  and (pg_temp.as_json('doctor2_a', format($$select public.list_support_tickets(%L)$$, pg_temp.v('a'))) ->> 'total')::int = 2
  and (pg_temp.as_json('doctor_a', format($$select public.list_support_tickets(%L)$$, pg_temp.v('a'))) ->> 'total')::int = 0,
  'cada quien ve los suyos; la gerencia, todos los de su clínica');
select pg_temp.bad('doctor_a', format($$select public.get_support_ticket(%L)$$, pg_temp.v('t1')), 'P0002', 'un doctor no abre el ticket de recepción');
select pg_temp.bad('owner_b', format($$select public.get_support_ticket(%L)$$, pg_temp.v('t1')), 'P0002', 'otra clínica no lo abre');
select pg_temp.bad('owner_b', format($$select public.list_support_tickets(%L)$$, pg_temp.v('a')), '42501', 'ni lista los de otra clínica');
select pg_temp.bad('doctor_a', format($$select public.reply_support_ticket(%L, 'Yo también')$$, pg_temp.v('t1')), 'P0002', 'ni contesta tickets ajenos');
select pg_temp.login_as('doctor_a');
select pg_temp.assert_true((select count(*) = 0 from public.support_tickets where tenant_id = pg_temp.v('a'))
  and (select count(*) = 0 from public.support_messages where tenant_id = pg_temp.v('a')), 'RLS: el doctor no lee tickets ajenos');
select pg_temp.login_as('owner_b');
select pg_temp.assert_true((select count(*) = 0 from public.support_tickets where tenant_id = pg_temp.v('a')), 'RLS: otra clínica tampoco');
select pg_temp.login_as('owner_a');
select pg_temp.assert_true((select count(*) = 2 from public.support_tickets where tenant_id = pg_temp.v('a')), 'RLS: la dueña lee los dos');
select pg_temp.logout();
select pg_temp.assert_true(
  (pg_temp.as_json('reception_a', format($$select public.get_support_ticket(%L)$$, pg_temp.v('t1'))) -> 'messages' -> 0 ->> 'body') = 'Al abrir la agenda sale en blanco.',
  'quien lo abrió ve su conversación');

-- ---------------------------------------------------------- la plataforma ----
select pg_temp.bad('owner_a', $$select public.platform_tickets()$$, '42501', 'la dueña no ve los tickets de la plataforma');
select pg_temp.bad('owner_a', format($$select public.platform_reply_ticket(%L, 'Hola')$$, pg_temp.v('t1')), '42501', 'ni contesta como plataforma');
select pg_temp.bad('owner_a', format($$select public.platform_set_ticket_status(%L, 'resuelto')$$, pg_temp.v('t1')), '42501', 'ni cambia el estatus');
select pg_temp.assert_true(
  (pg_temp.as_json('super', $$select public.platform_tickets(null, 'Clínica Soporte A')$$) ->> 'total')::int = 2,
  'la plataforma busca por clínica');
select pg_temp.bad('super', format($$select public.platform_reply_ticket(%L, 'Hola', 'cerrado')$$, pg_temp.v('t1')), '22023', 'solo estatus válidos');
select pg_temp.as_json('super', format($$select public.platform_reply_ticket(%L, 'Ya lo revisamos. Recarga la página.', 'en_proceso')$$, pg_temp.v('t1')));
select pg_temp.assert_true(
  (select status = 'en_proceso' and last_from = 'platform' from public.support_tickets where id = pg_temp.v('t1')),
  'la respuesta cambia el estatus');
select pg_temp.assert_true(pg_temp.tnotes('reception_a') = 1 and pg_temp.tnotes('owner_a') = 1
  and pg_temp.tnotes('doctor2_a') = 0 and pg_temp.tnotes('doctor_a') = 0,
  'avisa a quien lo abrió y a la dueña; a nadie más');
select pg_temp.assert_true(
  (select opened_at is not null from public.platform_notifications where recipient = pg_temp.uid('super') and kind = 'ticket_new' and ticket_id = pg_temp.v('t1')),
  'contestar abre el aviso de la plataforma');
select pg_temp.as_json('super', format($$select public.platform_set_ticket_status(%L, 'resuelto')$$, pg_temp.v('t1')));
select pg_temp.assert_true(pg_temp.tnotes('reception_a') = 2 and pg_temp.tnotes('owner_a') = 2, 'el cambio de estatus también avisa');
select pg_temp.assert_true(
  (select count(*) = 1 from public.audit_logs where tenant_id = pg_temp.v('a') and action = 'support.ticket_status'
     and details = '{"old_status": "en_proceso", "new_status": "resuelto"}'::jsonb),
  'el cambio de estatus queda en la auditoría');
select pg_temp.assert_true(
  (select count(*) = 2 from jsonb_array_elements(pg_temp.as_json('reception_a', format($$select public.list_notifications(%L, 'all')$$, pg_temp.v('a'))) -> 'items') i
    where i ->> 'ticket_id' = pg_temp.v('t1')::text and (i ->> 'ticket_number') is not null),
  'la campana de la clínica muestra los avisos con su número');

-- --------------------------------------------------- la clínica contesta -----
select pg_temp.as_json('reception_a', format($$select public.reply_support_ticket(%L, 'Sigue igual.')$$, pg_temp.v('t1')));
select pg_temp.as_json('reception_a', format($$select public.reply_support_ticket(%L, 'Te mando captura.')$$, pg_temp.v('t1')));
select pg_temp.assert_true((select status = 'abierto' from public.support_tickets where id = pg_temp.v('t1')), 'contestar un resuelto lo vuelve a abrir');
select pg_temp.assert_true(pg_temp.pnotes('ticket_message', 't1') = 1, 'un solo aviso sin abrir por ticket a la plataforma');

-- ------------------------------------------------------------- capturas ------
select set_config('m15t.path', pg_temp.v('a') || '/' || pg_temp.v('t1') || '/11111111-1111-4111-8111-111111111111.png', true);
select pg_temp.login_as('reception_a');
insert into storage.objects (bucket_id, name, owner, metadata)
values ('support-attachments', current_setting('m15t.path'), pg_temp.uid('reception_a'), '{"mimetype":"image/png","size":2048}');
select pg_temp.assert_true((select count(*) = 1 from storage.objects where bucket_id = 'support-attachments' and name = current_setting('m15t.path')),
  'quien ve el ticket lee su captura');
select pg_temp.logout();
select pg_temp.bad('doctor_a', format($$insert into storage.objects (bucket_id, name) values ('support-attachments', %L)$$,
  pg_temp.v('a') || '/' || pg_temp.v('t1') || '/22222222-2222-4222-8222-222222222222.png'), '42501', 'un doctor no sube capturas a tickets ajenos');
select pg_temp.bad('reception_a', format($$insert into storage.objects (bucket_id, name) values ('support-attachments', %L)$$,
  pg_temp.v('a') || '/' || pg_temp.v('t1') || '/captura.gif'), '42501', 'solo rutas <uuid>.<png|jpg|webp>');
select pg_temp.login_as('owner_b');
select pg_temp.assert_true((select count(*) = 0 from storage.objects where bucket_id = 'support-attachments'), 'otra clínica no lee capturas');
select pg_temp.login_as('doctor_a');
select pg_temp.assert_true((select count(*) = 0 from storage.objects where bucket_id = 'support-attachments'), 'el doctor tampoco');
select pg_temp.login_as('super');
select pg_temp.assert_true((select count(*) = 1 from storage.objects where bucket_id = 'support-attachments' and name = current_setting('m15t.path')),
  'la plataforma sí la ve');
select pg_temp.logout();

select set_config('m15t.m3', (select id::text from public.support_messages where ticket_id = pg_temp.v('t1') and body = 'Te mando captura.'), true);
select pg_temp.bad('owner_a', format($$select public.attach_support_files(%L, array[%L])$$, pg_temp.v('m3'), current_setting('m15t.path')),
  'P0002', 'solo quien escribió el mensaje adjunta');
select pg_temp.bad('reception_a', format($$select public.attach_support_files(%L, array[%L])$$, pg_temp.v('m3'),
  pg_temp.v('a') || '/' || pg_temp.v('t1') || '/33333333-3333-4333-8333-333333333333.png'), 'P0002', 'la captura debe existir');
select pg_temp.bad('reception_a', format($$select public.attach_support_files(%L, array[%L, %L, %L, %L])$$, pg_temp.v('m3'),
  'a', 'b', 'c', 'd'), '22023', 'hasta 3 capturas por mensaje');
select pg_temp.assert_true(
  (pg_temp.as_json('reception_a', format($$select to_jsonb(public.attach_support_files(%L, array[%L]))$$, pg_temp.v('m3'), current_setting('m15t.path'))))::int = 1,
  'adjunta la captura subida');
select pg_temp.assert_true(
  (select count(*) = 1 from jsonb_array_elements(pg_temp.as_json('owner_a', format($$select public.get_support_ticket(%L)$$, pg_temp.v('t1'))) -> 'messages') m,
     jsonb_array_elements(m -> 'attachments') a where a ->> 'mime' = 'image/png'),
  'la conversación trae la captura');
update public.support_messages set created_at = now() - interval '31 minutes' where id = pg_temp.v('m3');
select pg_temp.bad('reception_a', format($$select public.attach_support_files(%L, array[%L])$$, pg_temp.v('m3'), current_setting('m15t.path')),
  '22023', 'después de 30 minutos ya no se adjunta');

-- ------------------------------------------------------ solo lectura --------
update public.tenants set trial_ends_at = now() - interval '1 hour' where id = pg_temp.v('a');
select pg_temp.assert_true(
  (pg_temp.as_json('owner_a', format($$select public.create_support_ticket(%L, 'plan', 'Activar mi plan', 'Se venció la prueba.')$$, pg_temp.v('a'))) ->> 'number') is not null,
  'con la prueba vencida sí se abre un ticket');
update public.tenants set status = 'cancelled' where id = pg_temp.v('b');
select pg_temp.bad('owner_b', format($$select public.create_support_ticket(%L, 'duda', 'Cancelada', 'Hola')$$, pg_temp.v('b')),
  '42501', 'una clínica cancelada no abre tickets');

select 'tickets de soporte: todas las pruebas pasaron' as resultado;

rollback;
