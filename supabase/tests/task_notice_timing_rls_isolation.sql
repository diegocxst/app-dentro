-- =============================================================================
-- PRUEBAS · 20261211000500_task_notice_timing (momentos de aviso de las tareas, M8-A)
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
insert into private.platform_admins (user_id, note) values (pg_temp.uid('super'), 'prueba momentos');

select pg_temp.login_as('owner_a');
select set_config('qa.a', (public.create_tenant('Clínica Momentos A', 'clinic', 'qa-test-a')).id::text, true);
select pg_temp.login_as('owner_b');
select set_config('qa.b', (public.create_tenant('Clínica Momentos B', 'clinic', 'qa-test-b')).id::text, true);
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
select set_config('qa.soon', ((now() at time zone 'America/Mexico_City') + interval '20 minutes')::text, true);
create function pg_temp.d(k text) returns date language sql stable as $$ select current_setting('qa.' || k)::timestamp::date $$;
create function pg_temp.h(k text) returns time language sql stable as $$ select date_trunc('minute', current_setting('qa.' || k)::timestamp)::time $$;

-- ------------------------------------------------------ crear no avisa ----
select pg_temp.login_as('doctor_a');
select set_config('qa.t_now', (public.create_task(pg_temp.v('a'), 'Su hora ya pasó', pg_temp.d('past'), pg_temp.h('past'))).id::text, true);
select set_config('qa.t_late', (public.create_task(pg_temp.v('a'), 'De hace 3 días', current_setting('qa.today')::date - 3)).id::text, true);
select set_config('qa.t_soon', (public.create_task(pg_temp.v('a'), 'En 20 minutos', pg_temp.d('soon'), pg_temp.h('soon'))).id::text, true);
select public.set_task_reminder(pg_temp.v('t_soon'), 30);
select set_config('qa.t_future', (public.create_task(pg_temp.v('a'), 'La otra semana', current_setting('qa.today')::date + 7)).id::text, true);
select pg_temp.logout();
select pg_temp.assert_true((select schedule_set_at = now() from public.tasks where id = pg_temp.v('t_now')), 'al crearla se fija desde cuándo cuenta');
select pg_temp.assert_true(pg_temp.kinds_of('doctor_a', 't_now') = '', 'crear una tarea cuya hora ya pasó no avisa');
select pg_temp.assert_true(pg_temp.kinds_of('doctor_a', 't_late') = '', 'crear una tarea atrasada no avisa');
select pg_temp.assert_true(pg_temp.kinds_of('doctor_a', 't_soon') = '', 'el recordatorio que ya había pasado al elegirlo no avisa');
select pg_temp.assert_true((select count(*) = 0 from public.notifications where tenant_id = pg_temp.v('a')), 'crear tus tareas no deja ningún aviso');

-- ------------------------------------------------- a la hora y vencida ----
select pg_temp.ago('t_now', interval '1 day');
select pg_temp.ago('t_late', interval '4 days');
select pg_temp.ago('t_soon', interval '1 hour');
select pg_temp.ago('t_future', interval '1 day');
select pg_temp.assert_true(pg_temp.kinds_of('doctor_a', 't_now') = 'task_due', 'a la hora de la tarea: avisa');
select pg_temp.assert_true(pg_temp.kinds_of('doctor_a', 't_late') = 'task_overdue', 'vencida: avisa (sin «es hoy» atrasado)');
select pg_temp.assert_true(pg_temp.kinds_of('doctor_a', 't_soon') = 'task_reminder', 'a la hora del recordatorio: avisa; la hora aún no');
select pg_temp.assert_true(pg_temp.kinds_of('doctor_a', 't_future') = '', 'una futura no avisa');

-- ------------------------------------------- mover la tarea la reinicia ----
select pg_temp.login_as('doctor_a');
select public.update_task(pg_temp.v('t_now'), p_due_date => pg_temp.d('past'), p_due_time => to_char(pg_temp.h('past') - interval '1 minute', 'HH24:MI'));
select pg_temp.logout();
select pg_temp.assert_true(not exists (select 1 from public.notifications where task_id = pg_temp.v('t_now')), 'al moverla se quita su aviso sin abrir');
select pg_temp.assert_true(pg_temp.kinds_of('doctor_a', 't_now') = '', 'y no vuelve a avisar al instante');
select pg_temp.login_as('doctor_a');
select public.update_task(pg_temp.v('t_future'), p_title => 'La otra semana (nota)');
select pg_temp.logout();
select pg_temp.assert_true((select schedule_set_at < now() from public.tasks where id = pg_temp.v('t_future')), 'cambiar solo el título no la reinicia');

-- ------------------------------------------------------ asignar a otra ----
select pg_temp.login_as('reception_a');
select set_config('qa.t_rec', (public.create_task(pg_temp.v('a'), 'Para el doctor', pg_temp.d('past'), pg_temp.h('past'),
  p_assigned_to => pg_temp.v('d1'), p_patient => pg_temp.v('p1'))).id::text, true);
select pg_temp.logout();
select pg_temp.assert_true(pg_temp.kinds_of('doctor_a', 't_rec') = 'task_assigned', 'asignada por otra persona: solo «te asignaron»');

-- ------------------------------------------------------------- aislamiento ----
select pg_temp.assert_true(pg_temp.seen('doctor2_a', 'select count(*) from public.notifications') = 0, 'otro doctor no ve estos avisos');
select pg_temp.assert_true(pg_temp.seen('owner_a', 'select count(*) from public.notifications') = 0, 'la dueña no ve los avisos del doctor');
select pg_temp.assert_true(pg_temp.seen('owner_b', 'select count(*) from public.notifications') = 0, 'otra clínica no los ve');
select pg_temp.assert_true(pg_temp.seen('super', 'select count(*) from public.notifications') = 0, 'el superadmin no los ve');
select pg_temp.login_as('owner_b');
select pg_temp.expect_error(format($$select public.list_notifications(%L)$$, pg_temp.v('a')), '42501', 'otra clínica no lista');
select pg_temp.logout();

select 'momentos de aviso: todas las pruebas pasaron' as resultado;
rollback;
