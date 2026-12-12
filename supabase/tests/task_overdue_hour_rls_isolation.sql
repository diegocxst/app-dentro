-- =============================================================================
-- PRUEBAS · 20261212000100_task_overdue_hour («Tarea vencida» 1 hora después, M8-A)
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
  not has_table_privilege('authenticated', 'public.tasks', 'UPDATE')
  and not has_function_privilege('authenticated', 'private.task_schedule_changed()', 'EXECUTE')
  and not has_function_privilege('authenticated', 'private.ensure_due_notifications(uuid,uuid)', 'EXECUTE'),
  'schedule_set_at solo lo cambia el trigger');

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
select '00000000-0000-0000-0000-000000000000', pg_temp.uid(k), 'authenticated', 'authenticated', k || '.qa@example.test', '', now(),
  '{"provider":"email","providers":["email"]}', jsonb_build_object('full_name', 'QA ' || k), now(), now(), '', '', '', ''
from unnest(array['owner_a', 'reception_a', 'doctor_a', 'doctor2_a', 'owner_b', 'super']) as k;
insert into private.platform_admins (user_id, note) values (pg_temp.uid('super'), 'prueba vencidas');

select pg_temp.login_as('owner_a');
select set_config('qa.a', (public.create_tenant('Clínica Vencidas A', 'clinic', 'qa-test-a')).id::text, true);
select pg_temp.login_as('owner_b');
select set_config('qa.b', (public.create_tenant('Clínica Vencidas B', 'clinic', 'qa-test-b')).id::text, true);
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




create function pg_temp.kinds_of(k text, task text) returns text language plpgsql as $$
declare j jsonb;
begin
  j := pg_temp.notes(k);
  return coalesce((select string_agg(i ->> 'kind', ',' order by i ->> 'kind') from jsonb_array_elements(j -> 'items') i where i ->> 'task_id' = pg_temp.v(task)::text), '');
end $$;
create function pg_temp.ago(k text, i interval) returns void language sql as $$
  update public.tasks set schedule_set_at = now() - i where id = pg_temp.v(k)
$$;
-- Hace 1 minuto y dentro de 20 minutos, en fecha y hora de la clínica.
select set_config('qa.past', ((now() at time zone 'America/Mexico_City') - interval '1 minute')::text, true);
select set_config('qa.m30', ((now() at time zone 'America/Mexico_City') - interval '30 minutes')::text, true);
select set_config('qa.m90', ((now() at time zone 'America/Mexico_City') - interval '90 minutes')::text, true);
select set_config('qa.soon', ((now() at time zone 'America/Mexico_City') + interval '20 minutes')::text, true);
create function pg_temp.d(k text) returns date language sql stable as $$ select current_setting('qa.' || k)::timestamp::date $$;
create function pg_temp.h(k text) returns time language sql stable as $$ select date_trunc('minute', current_setting('qa.' || k)::timestamp)::time $$;

-- ---------------------------------------------- con hora: vencida a la hora + 1 ----
select pg_temp.login_as('doctor_a');
select set_config('qa.t30', (public.create_task(pg_temp.v('a'), 'Hace media hora', pg_temp.d('m30'), pg_temp.h('m30'))).id::text, true);
select set_config('qa.t90', (public.create_task(pg_temp.v('a'), 'Hace hora y media', pg_temp.d('m90'), pg_temp.h('m90'))).id::text, true);
select set_config('qa.t90done', (public.create_task(pg_temp.v('a'), 'Hecha a tiempo', pg_temp.d('m90'), pg_temp.h('m90'))).id::text, true);
select public.set_task_status(pg_temp.v('t90done'), 'hecha');
select set_config('qa.tday', (public.create_task(pg_temp.v('a'), 'Sin hora, de hace 2 días', current_setting('qa.today')::date - 2)).id::text, true);
select pg_temp.logout();
select pg_temp.ago('t30', interval '3 hours');
select pg_temp.ago('t90', interval '3 hours');
select pg_temp.ago('t90done', interval '3 hours');
select pg_temp.ago('tday', interval '4 days');

select pg_temp.assert_true(pg_temp.kinds_of('doctor_a', 't30') = 'task_due', 'a la media hora: solo «es la hora», aún no vencida');
select pg_temp.assert_true(pg_temp.kinds_of('doctor_a', 't90') = 'task_overdue', 'a la hora y media: «Tarea vencida» y no «es la hora» atrasado');
select pg_temp.assert_true(pg_temp.kinds_of('doctor_a', 't90done') = '', 'hecha: no avisa vencida');
select pg_temp.assert_true(pg_temp.kinds_of('doctor_a', 'tday') = 'task_overdue', 'sin hora: vencida desde las 7:00 del día siguiente');

-- Agendada hace 30 min con hora de hace 90 min: su momento ya había pasado, no avisa.
select pg_temp.login_as('doctor_a');
select set_config('qa.tlate', (public.create_task(pg_temp.v('a'), 'Capturada tarde', pg_temp.d('m90'), pg_temp.h('m90'))).id::text, true);
select pg_temp.logout();
select pg_temp.ago('tlate', interval '30 minutes');
select pg_temp.assert_true(pg_temp.kinds_of('doctor_a', 'tlate') = '', 'capturada después de su vencimiento: no avisa');

-- Solo le llega a quien la tiene; nadie de otra clínica ni el superadmin la ve.
select pg_temp.assert_true(pg_temp.kinds_of('reception_a', 't90') = '', 'otra persona no recibe la vencida');
select pg_temp.login_as('owner_b');
select pg_temp.assert_true((select count(*) = 0 from public.notifications where task_id = pg_temp.v('t90')), 'otra clínica no ve el aviso');
select pg_temp.login_as('super');
select pg_temp.assert_true((select count(*) = 0 from public.notifications where task_id = pg_temp.v('t90')), 'el superadmin no ve el aviso');
select pg_temp.logout();

-- Reagendar quita la vencida sin abrir y vuelve a contar.
select pg_temp.login_as('doctor_a');
select public.update_task(pg_temp.v('t90'), p_due_date => pg_temp.d('soon'), p_due_time => pg_temp.h('soon')::text);
select pg_temp.logout();
select pg_temp.assert_true(pg_temp.kinds_of('doctor_a', 't90') = '', 'al cambiar la fecha se quita la vencida sin abrir');

select 'vencidas: todas las pruebas pasaron' as resultado;
rollback;
