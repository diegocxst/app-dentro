-- =============================================================================
-- PRUEBAS · 20261211000400_task_reminders (recordatorio previo de las tareas, M8-A)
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
  has_function_privilege('authenticated', 'public.set_task_reminder(uuid,integer)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.set_task_reminder(uuid,integer)', 'EXECUTE')
  and not has_table_privilege('authenticated', 'public.tasks', 'UPDATE'),
  'set_task_reminder solo para authenticated, sin escritura directa');

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
select '00000000-0000-0000-0000-000000000000', pg_temp.uid(k), 'authenticated', 'authenticated', k || '.qa@example.test', '', now(),
  '{"provider":"email","providers":["email"]}', jsonb_build_object('full_name', 'QA ' || k), now(), now(), '', '', '', ''
from unnest(array['owner_a', 'reception_a', 'doctor_a', 'doctor2_a', 'owner_b', 'super']) as k;
insert into private.platform_admins (user_id, note) values (pg_temp.uid('super'), 'prueba recordatorios');

select pg_temp.login_as('owner_a');
select set_config('qa.a', (public.create_tenant('Clínica Recordatorios A', 'clinic', 'qa-test-a')).id::text, true);
select pg_temp.login_as('owner_b');
select set_config('qa.b', (public.create_tenant('Clínica Recordatorios B', 'clinic', 'qa-test-b')).id::text, true);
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



-- Momento de la tarea: dentro de 20 minutos (hora de la clínica).
select set_config('qa.due', ((now() at time zone 'America/Mexico_City') + interval '20 minutes')::text, true);
create function pg_temp.due_date() returns date language sql stable as $$ select current_setting('qa.due')::timestamp::date $$;
create function pg_temp.due_time() returns time language sql stable as $$ select date_trunc('minute', current_setting('qa.due')::timestamp)::time $$;
-- Lo agendado «hace una hora» (crear o cambiar el recordatorio no avisa al instante; ver 0042).
create function pg_temp.backdate(k text) returns void language sql as $$
  update public.tasks set schedule_set_at = now() - interval '1 hour' where id = pg_temp.v(k)
$$;
create function pg_temp.reminders(k text) returns integer language plpgsql as $$
declare j jsonb;
begin
  j := pg_temp.notes(k);
  return (select count(*) from jsonb_array_elements(j -> 'items') i where i ->> 'kind' = 'task_reminder');
end $$;

-- ---------------------------------------------------------- validaciones ----
select pg_temp.login_as('reception_a');
select set_config('qa.t1', (public.create_task(pg_temp.v('a'), 'Llamar a la paciente', pg_temp.due_date(), pg_temp.due_time(),
  p_assigned_to => pg_temp.v('d1'), p_patient => pg_temp.v('p1'))).id::text, true);
select set_config('qa.t_notime', (public.create_task(pg_temp.v('a'), 'Sin hora', pg_temp.due_date())).id::text, true);
select pg_temp.expect_error(format($$select public.set_task_reminder(%L, 30)$$, pg_temp.v('t_notime')), '22023', 'sin hora no hay recordatorio');
select pg_temp.expect_error(format($$select public.set_task_reminder(%L, 45)$$, pg_temp.v('t1')), '22023', 'solo los tiempos de la lista');
select pg_temp.logout();
select pg_temp.login_as('doctor2_a');
select pg_temp.expect_error(format($$select public.set_task_reminder(%L, 30)$$, pg_temp.v('t1')), 'P0002', 'otro doctor no la toca');
select pg_temp.logout();
select pg_temp.login_as('owner_b');
select pg_temp.expect_error(format($$select public.set_task_reminder(%L, 30)$$, pg_temp.v('t1')), 'P0002', 'otra clínica no la toca');
select pg_temp.logout();
select pg_temp.assert_true(
  (select count(*) = 0 from public.tasks where tenant_id = pg_temp.v('a') and remind_minutes is not null), 'los intentos fallidos no cambian nada');

-- ------------------------------------------------------------- momento ----
select pg_temp.login_as('reception_a');
select public.set_task_reminder(pg_temp.v('t1'), 10);
select pg_temp.logout();
select pg_temp.backdate('t1');
select pg_temp.assert_true((pg_temp.t('t1')).remind_minutes = 10, 'se guarda el recordatorio');
select pg_temp.assert_true(pg_temp.reminders('doctor_a') = 0, '10 min antes: aún no llega (faltan 20)');
select pg_temp.login_as('reception_a');
select public.set_task_reminder(pg_temp.v('t1'), 30);
select pg_temp.logout();
select pg_temp.backdate('t1');
select pg_temp.assert_true(pg_temp.reminders('doctor_a') = 1, '30 min antes: ya llegó a quien tiene la tarea');
select pg_temp.assert_true(pg_temp.reminders('reception_a') = 0, 'a quien la creó no le llega');
select pg_temp.notes('doctor_a');
select pg_temp.assert_true((select count(*) = 1 from public.notifications where tenant_id = pg_temp.v('a') and kind = 'task_reminder'), 'una sola vez');

-- Cambiarlo quita el aviso sin abrir para que vuelva a llegar.
select pg_temp.login_as('doctor_a');
select public.set_task_reminder(pg_temp.v('t1'), 10);
select pg_temp.logout();
select pg_temp.backdate('t1');
select pg_temp.assert_true((select count(*) = 0 from public.notifications where tenant_id = pg_temp.v('a') and kind = 'task_reminder'), 'cambiarlo quita el aviso sin abrir');
select pg_temp.login_as('doctor_a');
select public.set_task_reminder(pg_temp.v('t1'), 60);
select pg_temp.logout();
select pg_temp.backdate('t1');
select pg_temp.assert_true(pg_temp.reminders('doctor_a') = 1, 'vuelve a llegar con el nuevo tiempo');

-- Si deja de ver al paciente, tampoco ve el recordatorio.
update public.patients set primary_doctor_id = pg_temp.v('d2') where id = pg_temp.v('p1');
select pg_temp.assert_true(pg_temp.reminders('doctor_a') = 0, 'sin acceso al paciente, sin recordatorio');
update public.patients set primary_doctor_id = pg_temp.v('d1') where id = pg_temp.v('p1');

-- ------------------------------------------------- quitar hora y cerrar ----
select pg_temp.login_as('reception_a');
select set_config('qa.t2', (public.create_task(pg_temp.v('a'), 'Otra', pg_temp.due_date(), pg_temp.due_time())).id::text, true);
select public.set_task_reminder(pg_temp.v('t2'), 0);
select public.update_task(pg_temp.v('t2'), p_due_time => '');
select pg_temp.logout();
select pg_temp.assert_true((pg_temp.t('t2')).remind_minutes is null, 'sin hora, se quita el recordatorio');
select pg_temp.login_as('reception_a');
select public.set_task_reminder(pg_temp.v('t1'), null);
select public.set_task_status(pg_temp.v('t2'), 'hecha');
select pg_temp.expect_error(format($$select public.set_task_reminder(%L, 30)$$, pg_temp.v('t2')), '22023', 'una hecha no se edita');
select pg_temp.logout();
select pg_temp.assert_true((pg_temp.t('t1')).remind_minutes is null, 'se quita con NULL');

select pg_temp.login_as('doctor_a');
select set_config('qa.t3', (public.create_task(pg_temp.v('a'), 'Ya hecha', pg_temp.due_date(), pg_temp.due_time())).id::text, true);
select public.set_task_reminder(pg_temp.v('t3'), 1440);
select public.set_task_status(pg_temp.v('t3'), 'hecha');
select pg_temp.logout();
select pg_temp.notes('doctor_a');
select pg_temp.assert_true(not exists (select 1 from public.notifications where task_id = pg_temp.v('t3') and kind = 'task_reminder'),
  'una tarea hecha no recuerda');
select pg_temp.assert_true((select count(*) >= 3 and bool_and(details ?| array['set'] and not details ? 'title') from public.audit_logs where tenant_id = pg_temp.v('a') and action = 'task.reminder'),
  'auditoría sin contenido');

select 'recordatorios: todas las pruebas pasaron' as resultado;
rollback;
