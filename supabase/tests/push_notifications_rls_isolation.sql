-- =============================================================================
-- PRUEBAS · 20261218000100_push_notifications (notificaciones en el celular, M16-B)
-- Local: `npm run test:db`. Dev: `npx supabase db query --remote --yes -f <este archivo>`.
-- Actores: owner_a, reception_a, doctor_a, doctor2_a, owner_b y super, más la Edge
-- Function (service_role). Termina en ROLLBACK. En el proyecto real hay otros dispositivos:
-- todo se acota a los de prueba.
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
    when 'owner_a' then 'a1' when 'reception_a' then 'a2' when 'doctor_a' then 'a3' when 'doctor2_a' then 'a4'
    when 'owner_b' then 'a5' when 'super' then 'a6' end)::uuid;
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

create function pg_temp.v(k text) returns uuid language sql stable as $$ select current_setting('qa.' || k)::uuid $$;
create function pg_temp.seen(k text, p_sql text) returns int language plpgsql as $$
declare n int;
begin
  perform pg_temp.login_as(k);
  execute p_sql into n;
  perform pg_temp.logout();
  return n;
end $$;
-- Ejecuta como el actor y devuelve un jsonb (para list_tasks y task_bell).
create function pg_temp.as_json(k text, p_sql text) returns jsonb language plpgsql as $$
declare j jsonb;
begin
  perform pg_temp.login_as(k);
  execute p_sql into j;
  perform pg_temp.logout();
  return j;
end $$;
create function pg_temp.t(k text) returns public.tasks language sql stable as $$ select * from public.tasks where id = pg_temp.v(k) $$;

-- Notificaciones de quien llama (scope 'recent' o 'all').
create function pg_temp.notes(k text, p_scope text default 'recent') returns jsonb language plpgsql as $$
declare j jsonb;
begin
  perform pg_temp.login_as(k);
  j := public.list_notifications(pg_temp.v('a'), p_scope, 100);
  perform pg_temp.logout();
  return j;
end $$;
create function pg_temp.kinds(j jsonb) returns text language sql immutable as $$
  select coalesce(string_agg(i ->> 'kind', ',' order by i ->> 'kind'), '') from jsonb_array_elements(j -> 'items') i
$$;

-- ---------------------------------------------------------------- entorno ----
select pg_temp.assert_true(
  has_function_privilege('authenticated', 'public.save_push_subscription(text,text,text)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.save_push_subscription(text,text,text)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'public.claim_push(text,timestamptz)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.claim_push(text,timestamptz)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'public.drop_push_subscriptions(uuid[])', 'EXECUTE')
  and not has_function_privilege('authenticated', 'private.act_as(uuid)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'private.run_push(timestamptz)', 'EXECUTE')
  and not has_table_privilege('authenticated', 'private.push_subscriptions', 'SELECT')
  and not has_table_privilege('authenticated', 'private.push_config', 'SELECT'),
  'los dispositivos y la clave no se leen, y enviar es solo del servidor');

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
select '00000000-0000-0000-0000-000000000000', pg_temp.uid(k), 'authenticated', 'authenticated', k || '.qa@example.test', '', now(),
  '{"provider":"email","providers":["email"]}', jsonb_build_object('full_name', 'QA ' || k), now(), now(), '', '', '', ''
from unnest(array['owner_a', 'reception_a', 'doctor_a', 'doctor2_a', 'owner_b', 'super']) as k;
insert into private.platform_admins (user_id, note) values (pg_temp.uid('super'), 'prueba recordatorios');

select pg_temp.login_as('owner_a');
select set_config('qa.a', (public.create_tenant('Clínica Push A', 'clinic', 'qa-push-a')).id::text, true);
select pg_temp.login_as('owner_b');
select set_config('qa.b', (public.create_tenant('Clínica Push B', 'clinic', 'qa-push-b')).id::text, true);
select pg_temp.logout();
insert into public.memberships (tenant_id, user_id, role) values
  (pg_temp.v('a'), pg_temp.uid('reception_a'), 'reception'),
  (pg_temp.v('a'), pg_temp.uid('doctor_a'), 'doctor'),
  (pg_temp.v('a'), pg_temp.uid('doctor2_a'), 'doctor_collab');
select set_config('qa.own', (select id::text from public.memberships where user_id = pg_temp.uid('owner_a')), true);
select set_config('qa.rec', (select id::text from public.memberships where user_id = pg_temp.uid('reception_a')), true);
select set_config('qa.d1', (select id::text from public.memberships where user_id = pg_temp.uid('doctor_a')), true);
select set_config('qa.d2', (select id::text from public.memberships where user_id = pg_temp.uid('doctor2_a')), true);
select set_config('qa.ownb', (select id::text from public.memberships where user_id = pg_temp.uid('owner_b')), true);

select pg_temp.login_as('reception_a');
select set_config('qa.p1', (public.create_patient(pg_temp.v('a'), 'Paciente Del Uno', 'papel', p_primary_doctor => pg_temp.v('d1'))).id::text, true);
select set_config('qa.p2', (public.create_patient(pg_temp.v('a'), 'Paciente Sin Tratante', 'papel')).id::text, true);
select set_config('qa.p3', (public.create_patient(pg_temp.v('a'), 'Paciente Del Dos', 'papel', p_primary_doctor => pg_temp.v('d2'))).id::text, true);
select set_config('qa.l1', (public.create_lead(pg_temp.v('a'), 'Lead De Prueba', true, p_phone_e164 => '+525511112222')).id::text, true);
select set_config('qa.q1', (public.save_quote(null, pg_temp.v('p1'), null, '[{"concept":"Limpieza","quantity":1,"unit_price":800}]'::jsonb, 'Prueba')).id::text, true);
select set_config('qa.q3', (public.save_quote(null, pg_temp.v('p3'), null, '[{"concept":"Limpieza","quantity":1,"unit_price":800}]'::jsonb, 'Prueba')).id::text, true);
select pg_temp.logout();
select set_config('qa.today', (now() at time zone 'America/Mexico_City')::date::text, true);




-- El día de prueba no depende del reloj: las horas se pasan en p_now y los avisos se fechan.
create function pg_temp.at(p_time text) returns timestamptz language sql stable as $$
  select ((current_setting('qa.today') || ' ' || p_time)::timestamp) at time zone 'America/Mexico_City' $$;
create function pg_temp.ep(k text) returns text language sql immutable as $$ select 'https://web.push.apple.com/qa-push-' || k $$;
create function pg_temp.sub_sql(k text, p_endpoint text default null) returns text language sql immutable as $$
  select format('select public.save_push_subscription(%L, %L, %L)', coalesce(p_endpoint, pg_temp.ep(k)), repeat('B', 87), repeat('a', 22)) $$;
create function pg_temp.act(k text, p_sql text) returns void language plpgsql as $$
begin
  perform pg_temp.login_as(k);
  execute p_sql;
  perform pg_temp.logout();
end $$;
create function pg_temp.bad(k text, p_sql text, p_state text, p_msg text) returns void language plpgsql as $$
begin
  perform pg_temp.login_as(k);
  perform pg_temp.expect_error(p_sql, p_state, p_msg);
  perform pg_temp.logout();
end $$;
create function pg_temp.devices(k text) returns int language sql stable as $$
  select count(*)::int from private.push_subscriptions where user_id = pg_temp.uid(k) $$;
-- Lo que se llevaría `send-push` a esa hora.
create function pg_temp.claim(p_now timestamptz) returns void language plpgsql as $$
declare j jsonb; s text := (select secret from private.push_config);
begin
  perform set_config('role', 'service_role', true);
  j := public.claim_push(s, p_now);
  perform set_config('role', 'none', true);
  perform set_config('qa.claim', j::text, true);
end $$;
create function pg_temp.got(k text) returns jsonb language sql stable as $$
  select coalesce((select p -> 'items' from jsonb_array_elements(current_setting('qa.claim')::jsonb) p
    where exists (select 1 from jsonb_array_elements(p -> 'targets') t where t ->> 'endpoint' = pg_temp.ep(k))), '[]'::jsonb) $$;
create function pg_temp.got_kinds(k text) returns text language sql stable as $$
  select coalesce(string_agg(i ->> 'kind', ',' order by i ->> 'kind'), '') from jsonb_array_elements(pg_temp.got(k)) i $$;
-- Deja a los actores sin avisos por enviar.
create function pg_temp.clean() returns void language sql as $$
  update public.notifications set pushed_at = now() where tenant_id in (pg_temp.v('a'), pg_temp.v('b')) and pushed_at is null;
  update public.platform_notifications set pushed_at = now() where recipient = pg_temp.uid('super') and pushed_at is null $$;

-- -------------------------------------------------------------- dispositivos --
select pg_temp.bad('owner_a', pg_temp.sub_sql('x', 'https://ejemplo.test/qa'), '22023', 'solo los servicios de Apple, Google, Mozilla o Microsoft');
select pg_temp.bad('owner_a', pg_temp.sub_sql('x', 'https://fcm.googleapis.com.ejemplo.test/qa'), '22023', 'ni un dominio que lo imite');
select pg_temp.bad('owner_a', pg_temp.sub_sql('x', 'http://fcm.googleapis.com/qa'), '22023', 'solo https');
select pg_temp.bad('owner_a', 'select public.save_push_subscription(null, null, null)', '22023', 'NULL no pasa');
select pg_temp.bad('owner_a', format('select public.save_push_subscription(%L, %L, %L)', pg_temp.ep('x'), 'corta', repeat('a', 22)), '22023', 'llave no válida');
select pg_temp.act('reception_a', pg_temp.sub_sql('reception_a'));
select pg_temp.act('reception_a', pg_temp.sub_sql('reception_a'));
select pg_temp.assert_true(pg_temp.devices('reception_a') = 1, 'guardar dos veces el mismo no lo duplica');
select pg_temp.assert_true(pg_temp.seen('reception_a', format('select public.has_push_subscription(%L)::int', pg_temp.ep('reception_a'))) = 1, 'la dueña del dispositivo lo ve activo');
select pg_temp.assert_true(pg_temp.seen('owner_b', format('select public.has_push_subscription(%L)::int', pg_temp.ep('reception_a'))) = 0, 'otra persona no');
select pg_temp.act('owner_b', format('select public.remove_push_subscription(%L)', pg_temp.ep('reception_a')));
select pg_temp.assert_true(pg_temp.devices('reception_a') = 1, 'nadie quita el dispositivo de otra persona');
select pg_temp.act('owner_a', pg_temp.sub_sql('compartido'));
select pg_temp.act('doctor_a', pg_temp.sub_sql('compartido'));
select pg_temp.assert_true(pg_temp.devices('owner_a') = 0 and pg_temp.devices('doctor_a') = 1, 'si entra otra persona, el dispositivo pasa a ser suyo');
select pg_temp.act('doctor_a', format('select public.remove_push_subscription(%L)', pg_temp.ep('compartido')));
select pg_temp.assert_true(pg_temp.devices('doctor_a') = 0, 'al cerrar sesión se quita');
select pg_temp.act('owner_b', pg_temp.sub_sql('n' || n)) from generate_series(1, 12) n;
select pg_temp.assert_true(pg_temp.devices('owner_b') = 10, 'hasta 10 dispositivos por persona');
delete from private.push_subscriptions where user_id = pg_temp.uid('owner_b');
select pg_temp.act(k, pg_temp.sub_sql(k)) from unnest(array['owner_a', 'doctor_a', 'doctor2_a', 'owner_b', 'super']) k;
update private.push_subscriptions set created_at = pg_temp.at('00:00') - interval '3 days' where endpoint like 'https://web.push.apple.com/qa-push-%';

-- La llave pública solo se entrega cuando todo está configurado.
update private.push_config set function_url = null, vapid_public = 'llave-qa';
select pg_temp.assert_true((pg_temp.as_json('owner_a', 'select to_jsonb(public.push_public_key())')) is null, 'sin configurar no se ofrece');
select pg_temp.bad('owner_a', $$select public.claim_push('x')$$, '42501', 'la clínica no lee la fila de envío');
select set_config('role', 'service_role', true);
select pg_temp.expect_error($$select public.claim_push('clave equivocada')$$, '42501', 'sin la clave no se entrega nada');
select pg_temp.expect_error($$select public.claim_push(null)$$, '42501', 'NULL no es la clave');
select set_config('role', 'none', true);

-- ------------------------------------------------------- qué sale y a quién ----
select pg_temp.clean();
select pg_temp.act('reception_a', format($$select public.create_task(%L, 'Llamar a la paciente', %L, '10:00', p_assigned_to => %L, p_patient => %L)$$,
  pg_temp.v('a'), current_setting('qa.today')::date + 1, pg_temp.v('d1'), pg_temp.v('p1')));
update public.notifications set created_at = pg_temp.at('12:00') where tenant_id = pg_temp.v('a') and kind = 'task_assigned';
select pg_temp.claim(pg_temp.at('12:01'));
select pg_temp.assert_true(pg_temp.got_kinds('doctor_a') = 'task_assigned', 'le llega a quien le asignaron la tarea');
select pg_temp.assert_true(pg_temp.got('doctor_a') -> 0 ->> 'task_title' = 'Llamar a la paciente' and pg_temp.got('doctor_a') -> 0 ->> 'patient_name' = 'Paciente Del Uno'
  and pg_temp.got('doctor_a') -> 0 ->> 'tenant_id' = pg_temp.v('a')::text, 'con título, paciente y clínica');
select pg_temp.assert_true(pg_temp.got_kinds('reception_a') || pg_temp.got_kinds('owner_a') || pg_temp.got_kinds('doctor2_a') || pg_temp.got_kinds('owner_b') || pg_temp.got_kinds('super') = '', 'y a nadie más');
select pg_temp.assert_true(nullif(current_setting('request.jwt.claims', true), '') is null, 'no deja puesta la identidad de nadie');
select pg_temp.claim(pg_temp.at('12:02'));
select pg_temp.assert_true(pg_temp.got_kinds('doctor_a') = '', 'una sola vez');

-- Si ya no puede verlo, no sale (la tarea pasó a otra persona y el paciente no es suyo).
create function pg_temp.again(p_at timestamptz) returns void language sql as $$
  update public.notifications set created_at = p_at where tenant_id = pg_temp.v('a') and kind = 'task_assigned' $$;
select pg_temp.again(pg_temp.at('12:30'));
update public.notifications set recipient = pg_temp.v('d2') where tenant_id = pg_temp.v('a') and kind = 'task_assigned';
select pg_temp.claim(pg_temp.at('12:31'));
select pg_temp.assert_true(pg_temp.got_kinds('doctor2_a') = '', 'no sale lo que la persona no puede ver');
update public.notifications set recipient = pg_temp.v('d1') where tenant_id = pg_temp.v('a') and kind = 'task_assigned';

-- Vuelve a salir si sube de nuevo; no si ya la abrió, es vieja, es anterior a activarlas o dejó la clínica.
select pg_temp.again(pg_temp.at('13:00'));
select pg_temp.claim(pg_temp.at('13:01'));
select pg_temp.assert_true(pg_temp.got_kinds('doctor_a') = 'task_assigned', 'si sube de nuevo en la campana, vuelve a salir');
select pg_temp.again(pg_temp.at('13:10'));
update public.notifications set opened_at = now() where tenant_id = pg_temp.v('a') and kind = 'task_assigned';
select pg_temp.claim(pg_temp.at('13:11'));
select pg_temp.assert_true(pg_temp.got_kinds('doctor_a') = '', 'la ya abierta no sale');
update public.notifications set opened_at = null where tenant_id = pg_temp.v('a') and kind = 'task_assigned';
select pg_temp.again(pg_temp.at('07:30'));
select pg_temp.claim(pg_temp.at('19:31'));
select pg_temp.assert_true(pg_temp.got_kinds('doctor_a') = '', 'con más de 12 horas ya no sale');
select pg_temp.again(pg_temp.at('14:00'));
update private.push_subscriptions set created_at = pg_temp.at('14:30') where user_id = pg_temp.uid('doctor_a');
select pg_temp.claim(pg_temp.at('14:31'));
select pg_temp.assert_true(pg_temp.got_kinds('doctor_a') = '', 'lo anterior a activarlas no sale');
update private.push_subscriptions set created_at = pg_temp.at('00:00') - interval '3 days' where user_id = pg_temp.uid('doctor_a');
update public.memberships set status = 'revoked' where id = pg_temp.v('d1');
select pg_temp.claim(pg_temp.at('14:32'));
select pg_temp.assert_true(pg_temp.got_kinds('doctor_a') = '', 'sin membresía activa no sale');
update public.memberships set status = 'active' where id = pg_temp.v('d1');

-- --------------------------------------------------------------------- noche --
select pg_temp.clean();
select pg_temp.act('reception_a', format($$select public.create_task(%L, 'Con hora', %L, '22:00', p_assigned_to => %L)$$, pg_temp.v('a'), current_setting('qa.today')::date + 1, pg_temp.v('d1')));
select pg_temp.act('reception_a', format($$select public.create_task(%L, 'Sin hora', %L, p_assigned_to => %L)$$, pg_temp.v('a'), current_setting('qa.today')::date + 1, pg_temp.v('d1')));
select pg_temp.clean();
insert into public.notifications (tenant_id, recipient, kind, task_id, ref_date, created_at)
  select t.tenant_id, t.assigned_to, k, t.id, t.due_date, pg_temp.at('22:00') from public.tasks t
  cross join unnest(array['task_due', 'task_overdue', 'task_reminder']) k
  where t.tenant_id = pg_temp.v('a') and (t.title = 'Con hora' or (t.title = 'Sin hora' and k = 'task_due'));
select pg_temp.claim(pg_temp.at('22:01'));
select pg_temp.assert_true(pg_temp.got_kinds('doctor_a') = 'task_due,task_reminder'
  and (select bool_and(i ->> 'task_title' = 'Con hora') from jsonb_array_elements(pg_temp.got('doctor_a')) i), 'de noche solo lo que tiene hora elegida');
select pg_temp.claim(pg_temp.at('06:59') + interval '1 day');
select pg_temp.assert_true(pg_temp.got_kinds('doctor_a') = '', 'a las 6:59 sigue esperando');
select pg_temp.claim(pg_temp.at('07:00') + interval '1 day');
select pg_temp.assert_true(pg_temp.got_kinds('doctor_a') = 'task_due,task_overdue', 'a las 7:00 sale lo que esperó');
select pg_temp.assert_true(not private.is_push_night(pg_temp.at('20:59'), 'America/Mexico_City') and private.is_push_night(pg_temp.at('21:00'), 'America/Mexico_City'), 'la noche empieza a las 21:00');

-- ---------------------------------------------------------------- plataforma --
insert into public.platform_notifications (recipient, kind, tenant_id, created_at) values (pg_temp.uid('owner_a'), 'tenant_new', pg_temp.v('b'), pg_temp.at('15:00'));
update public.platform_notifications set created_at = pg_temp.at('15:00'), pushed_at = null where recipient = pg_temp.uid('super') and kind = 'tenant_new' and tenant_id = pg_temp.v('a');
select pg_temp.claim(pg_temp.at('15:01'));
select pg_temp.assert_true(pg_temp.got_kinds('super') = 'tenant_new' and pg_temp.got('super') -> 0 ->> 'tenant_name' = 'Clínica Push A', 'el superadmin recibe los de dentro - Admin');
select pg_temp.assert_true(pg_temp.got_kinds('owner_a') = '', 'quien no es superadmin no, aunque tuviera la fila');

-- --------------------------------------------- el proceso de cada minuto -------
select pg_temp.act('reception_a', format($$select public.create_task(%L, 'Ya es la hora', (%L::timestamptz at time zone 'America/Mexico_City')::date, date_trunc('minute', %L::timestamptz at time zone 'America/Mexico_City')::time, p_assigned_to => %L)$$,
  pg_temp.v('a'), now() - interval '1 minute', now() - interval '1 minute', pg_temp.v('own')));
update public.tasks set schedule_set_at = now() - interval '1 hour' where tenant_id = pg_temp.v('a') and title = 'Ya es la hora';
select pg_temp.assert_true(private.run_push() >= 1, 'hay avisos por enviar');
select pg_temp.assert_true((select count(*) = 1 from public.notifications n join public.tasks t on t.id = n.task_id where t.tenant_id = pg_temp.v('a') and t.title = 'Ya es la hora' and n.kind = 'task_due' and n.recipient = pg_temp.v('own')),
  'crea el aviso de la hora sin que nadie abra la app');
select pg_temp.assert_true(nullif(current_setting('request.jwt.claims', true), '') is null, 'el proceso no deja puesta la identidad de nadie');

-- Un dispositivo que ya no existe se quita.
select set_config('qa.sub', (select id::text from private.push_subscriptions where user_id = pg_temp.uid('doctor_a')), true);
select set_config('role', 'service_role', true);
select public.drop_push_subscriptions(array[pg_temp.v('sub')]);
select set_config('role', 'none', true);
select pg_temp.assert_true(pg_temp.devices('doctor_a') = 0 and pg_temp.devices('reception_a') = 1, 'solo se quita el que falló');

select 'notificaciones en el celular: todas las pruebas pasaron' as resultado;

rollback;
