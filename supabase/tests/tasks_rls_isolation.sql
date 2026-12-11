-- =============================================================================
-- PRUEBAS · 20261211000200_tasks (tareas y seguimientos, M8-A)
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

-- ---------------------------------------------------------------- entorno ----
select pg_temp.assert_true(
  not has_function_privilege('anon', 'public.create_task(uuid,text,date,time,uuid,text,uuid,uuid,uuid)', 'EXECUTE')
  and has_function_privilege('authenticated', 'public.create_task(uuid,text,date,time,uuid,text,uuid,uuid,uuid)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.task_bell(uuid)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'private.member_can_see_link(uuid,uuid,uuid,uuid,uuid)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'private.require_task_writer(uuid)', 'EXECUTE')
  and not has_table_privilege('authenticated', 'public.tasks', 'INSERT')
  and not has_table_privilege('authenticated', 'public.tasks', 'UPDATE')
  and not has_table_privilege('authenticated', 'public.tasks', 'DELETE')
  and not has_table_privilege('anon', 'public.tasks', 'SELECT')
  and (select relrowsecurity from pg_class where oid = 'public.tasks'::regclass),
  'RPC solo para authenticated, sin escritura directa y con RLS');

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
select '00000000-0000-0000-0000-000000000000', pg_temp.uid(k), 'authenticated', 'authenticated', k || '.qa@example.test', '', now(),
  '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''
from unnest(array['owner_a', 'reception_a', 'doctor_a', 'doctor2_a', 'owner_b', 'super']) as k;
insert into private.platform_admins (user_id, note) values (pg_temp.uid('super'), 'prueba tareas');

select pg_temp.login_as('owner_a');
select set_config('qa.a', (public.create_tenant('Clínica Tareas A', 'clinic', 'qa-test-a')).id::text, true);
select pg_temp.login_as('owner_b');
select set_config('qa.b', (public.create_tenant('Clínica Tareas B', 'clinic', 'qa-test-b')).id::text, true);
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

-- ------------------------------------------------------------------ crear ----
select pg_temp.login_as('reception_a');
select set_config('qa.t_self', (public.create_task(pg_temp.v('a'), 'Llamar al laboratorio', current_setting('qa.today')::date, '10:30')).id::text, true);
select set_config('qa.t_d1', (public.create_task(pg_temp.v('a'), 'Revisar radiografía', current_setting('qa.today')::date + 2,
  p_assigned_to => pg_temp.v('d1'), p_note => 'La trajo ayer', p_patient => pg_temp.v('p1'))).id::text, true);
select set_config('qa.t_lead', (public.create_task(pg_temp.v('a'), 'Llamar al lead', current_setting('qa.today')::date, p_lead => pg_temp.v('l1'))).id::text, true);
select set_config('qa.t_q', (public.create_task(pg_temp.v('a'), 'Seguimiento del presupuesto', current_setting('qa.today')::date + 3, p_quote => pg_temp.v('q1'))).id::text, true);
select pg_temp.logout();

select pg_temp.assert_true((pg_temp.t('t_self')).assigned_to = pg_temp.v('rec') and (pg_temp.t('t_self')).seen_at is not null
  and (pg_temp.t('t_self')).due_time = '10:30'::time and (pg_temp.t('t_self')).origin = 'manual',
  'sin responsable: queda para quien la crea, ya vista');
select pg_temp.assert_true((pg_temp.t('t_d1')).assigned_to = pg_temp.v('d1') and (pg_temp.t('t_d1')).seen_at is null
  and (pg_temp.t('t_d1')).note = 'La trajo ayer', 'asignada a otra persona: llega como nueva, con su nota');
select pg_temp.assert_true((pg_temp.t('t_q')).patient_id = pg_temp.v('p1') and (pg_temp.t('t_q')).quote_id = pg_temp.v('q1'),
  'la tarea del presupuesto toma a su paciente');

-- ------------------------------------------------------------- validación ----
select pg_temp.login_as('reception_a');
select pg_temp.expect_error(format($$select public.create_task(%L, '   ', current_date)$$, pg_temp.v('a')), '22023', 'título vacío');
select pg_temp.expect_error(format($$select public.create_task(%L, 'X', null)$$, pg_temp.v('a')), '22023', 'sin fecha');
select pg_temp.expect_error(format($$select public.create_task(%L, 'X', current_date, p_note => repeat('a', 1001))$$, pg_temp.v('a')), '22023', 'nota muy larga');
select pg_temp.expect_error(format($$select public.create_task(%L, 'X', current_date, p_patient => %L, p_lead => %L)$$,
  pg_temp.v('a'), pg_temp.v('p1'), pg_temp.v('l1')), '22023', 'paciente y lead a la vez');
select pg_temp.expect_error(format($$select public.create_task(%L, 'X', current_date, p_patient => %L, p_quote => %L)$$,
  pg_temp.v('a'), pg_temp.v('p2'), pg_temp.v('q1')), '22023', 'presupuesto de otro paciente');
select pg_temp.expect_error(format($$select public.create_task(%L, 'X', current_date, p_assigned_to => %L, p_patient => %L)$$,
  pg_temp.v('a'), pg_temp.v('d2'), pg_temp.v('p1')), '22023', 'no se asigna a un doctor que no ve al paciente');
select pg_temp.expect_error(format($$select public.create_task(%L, 'X', current_date, p_assigned_to => %L, p_lead => %L)$$,
  pg_temp.v('a'), pg_temp.v('d1'), pg_temp.v('l1')), '22023', 'un lead no se asigna a un doctor');
select pg_temp.expect_error(format($$select public.create_task(%L, 'X', current_date, p_assigned_to => %L)$$,
  pg_temp.v('a'), pg_temp.v('ownb')), '22023', 'responsable de otra clínica');
select pg_temp.expect_error(format($$select public.create_task(%L, 'X', current_date, p_assigned_to => %L)$$,
  pg_temp.v('a'), gen_random_uuid()), '22023', 'responsable que no existe');
select pg_temp.logout();

select pg_temp.login_as('doctor_a');
select pg_temp.expect_error(format($$select public.create_task(%L, 'X', current_date, p_lead => %L)$$, pg_temp.v('a'), pg_temp.v('l1')), 'P0002', 'el doctor no liga leads');
select pg_temp.expect_error(format($$select public.create_task(%L, 'X', current_date, p_patient => %L)$$, pg_temp.v('a'), pg_temp.v('p3')), 'P0002', 'el doctor no liga pacientes ajenos');
select set_config('qa.t_dr', (public.create_task(pg_temp.v('a'), 'Pedir material', current_setting('qa.today')::date,
  p_assigned_to => pg_temp.v('rec'), p_patient => pg_temp.v('p1'))).id::text, true);
select pg_temp.logout();

select pg_temp.login_as('owner_b');
select pg_temp.expect_error(format($$select public.create_task(%L, 'X', current_date)$$, pg_temp.v('a')), '42501', 'otra clínica no crea tareas aquí');
select pg_temp.expect_error(format($$select public.create_task(%L, 'X', current_date, p_patient => %L)$$, pg_temp.v('b'), pg_temp.v('p1')), 'P0002', 'no liga pacientes de otra clínica');
select pg_temp.expect_error(format($$select public.create_task(%L, 'X', current_date, p_quote => %L)$$, pg_temp.v('b'), pg_temp.v('q1')), 'P0002', 'no liga presupuestos de otra clínica');
select pg_temp.logout();

select pg_temp.login_as('super');
select pg_temp.expect_error(format($$select public.create_task(%L, 'X', current_date)$$, pg_temp.v('a')), '42501', 'el superadmin no crea tareas');
select pg_temp.logout();

-- ------------------------------------------------------------------ RLS ----
select pg_temp.assert_true(pg_temp.seen('owner_a', 'select count(*) from public.tasks') = 5, 'la dueña ve todas');
select pg_temp.assert_true(pg_temp.seen('reception_a', 'select count(*) from public.tasks') = 5, 'recepción ve todas');
select pg_temp.assert_true(pg_temp.seen('doctor_a', 'select count(*) from public.tasks') = 2, 'el doctor ve la asignada y la que creó');
select pg_temp.assert_true(pg_temp.seen('doctor2_a', 'select count(*) from public.tasks') = 0, 'otro doctor no ve tareas ajenas');
select pg_temp.assert_true(pg_temp.seen('owner_b', 'select count(*) from public.tasks') = 0, 'otra clínica no las ve');
select pg_temp.assert_true(pg_temp.seen('super', 'select count(*) from public.tasks') = 0, 'el superadmin no las ve');

-- Si el paciente cambia de tratante, el doctor deja de ver la tarea ligada aunque sea suya.
update public.patients set primary_doctor_id = pg_temp.v('d2') where id = pg_temp.v('p1');
select pg_temp.assert_true(pg_temp.seen('doctor_a', 'select count(*) from public.tasks') = 0, 'sin ver al paciente no ve sus tareas');
update public.patients set primary_doctor_id = pg_temp.v('d1') where id = pg_temp.v('p1');

-- ---------------------------------------------------------------- estados ----
select pg_temp.login_as('doctor2_a');
select pg_temp.expect_error(format($$select public.set_task_status(%L, 'hecha')$$, pg_temp.v('t_d1')), 'P0002', 'otro doctor no la cierra');
select pg_temp.expect_error(format($$select public.update_task(%L, 'Otro')$$, pg_temp.v('t_d1')), 'P0002', 'otro doctor no la edita');
select pg_temp.logout();

select pg_temp.login_as('doctor_a');
select public.set_task_status(pg_temp.v('t_d1'), 'hecha');
select pg_temp.assert_true((pg_temp.t('t_d1')).status = 'hecha' and (pg_temp.t('t_d1')).done_at is not null
  and (pg_temp.t('t_d1')).done_by = pg_temp.uid('doctor_a'), 'hecha con fecha y quién');
select pg_temp.expect_error(format($$select public.update_task(%L, 'Otro')$$, pg_temp.v('t_d1')), '22023', 'una tarea hecha no se edita');
select public.set_task_status(pg_temp.v('t_d1'), 'pendiente');
select pg_temp.assert_true((pg_temp.t('t_d1')).status = 'pendiente' and (pg_temp.t('t_d1')).done_at is null, 'se reabre');
select pg_temp.expect_error(format($$select public.set_task_status(%L, 'anulada', '  ')$$, pg_temp.v('t_d1')), '22023', 'anular exige motivo');
select public.set_task_status(pg_temp.v('t_d1'), 'anulada', 'Ya no hace falta');
select pg_temp.assert_true((pg_temp.t('t_d1')).status = 'anulada' and (pg_temp.t('t_d1')).status_note = 'Ya no hace falta', 'anulada con motivo');
select pg_temp.expect_error(format($$select public.set_task_status(%L, 'pendiente')$$, pg_temp.v('t_d1')), '22023', 'una anulada no se reabre');
select pg_temp.logout();

-- ------------------------------------------------------------------ editar ----
select pg_temp.login_as('reception_a');
select public.update_task(pg_temp.v('t_self'), p_due_time => '', p_note => 'Pedir coronas');
select pg_temp.assert_true((pg_temp.t('t_self')).due_time is null and (pg_temp.t('t_self')).note = 'Pedir coronas'
  and (pg_temp.t('t_self')).title = 'Llamar al laboratorio', 'quita la hora y cambia la nota sin tocar lo demás');
select pg_temp.expect_error(format($$select public.update_task(%L, p_due_time => '25:99')$$, pg_temp.v('t_self')), '22023', 'hora no válida');
select pg_temp.expect_error(format($$select public.update_task(%L, p_assigned_to => %L)$$, pg_temp.v('t_q'), pg_temp.v('d2')), '22023',
  'no se reasigna a quien no ve al paciente');
select public.update_task(pg_temp.v('t_self'), p_assigned_to => pg_temp.v('d2'));
select pg_temp.assert_true((pg_temp.t('t_self')).assigned_to = pg_temp.v('d2') and (pg_temp.t('t_self')).seen_at is null, 'reasignada: nueva para quien la recibe');
select pg_temp.logout();

-- --------------------------------------------------------------- campana ----
select pg_temp.assert_true((pg_temp.as_json('doctor2_a', format('select public.task_bell(%L)', pg_temp.v('a'))) ->> 'new')::int = 1,
  'el colaborador tiene una nueva en la campana');
select pg_temp.login_as('doctor2_a');
select set_config('qa.t_old', (public.create_task(pg_temp.v('a'), 'Vencida', current_setting('qa.today')::date - 1)).id::text, true);
select set_config('qa.t_far', (public.create_task(pg_temp.v('a'), 'Lejana', current_setting('qa.today')::date + 10)).id::text, true);
select pg_temp.logout();
select pg_temp.assert_true(
  (select (b ->> 'count')::int = 2 and b -> 'items' -> 0 ->> 'reason' = 'new' and b -> 'items' -> 1 ->> 'reason' = 'overdue'
     and not (b::text like '%Lejana%')
   from pg_temp.as_json('doctor2_a', format('select public.task_bell(%L)', pg_temp.v('a'))) b),
  'la campana trae la nueva y la vencida; no la lejana');
select pg_temp.assert_true((pg_temp.as_json('doctor2_a', format('select to_jsonb(public.mark_tasks_seen(%L))', pg_temp.v('a'))))::int = 1, 'marca vistas las nuevas');
select pg_temp.assert_true(
  (select (b ->> 'new')::int = 0 and (b ->> 'count')::int = 2 and b -> 'items' -> 0 ->> 'reason' = 'overdue' and b -> 'items' -> 1 ->> 'reason' = 'today'
   from pg_temp.as_json('doctor2_a', format('select public.task_bell(%L)', pg_temp.v('a'))) b),
  'ya vista: sigue por ser de hoy, después de la vencida');
select pg_temp.assert_true((pg_temp.as_json('owner_a', format('select public.task_bell(%L)', pg_temp.v('a'))) ->> 'count')::int = 0,
  'la campana es solo de lo asignado a ti');
select pg_temp.login_as('owner_b');
select pg_temp.expect_error(format($$select public.task_bell(%L)$$, pg_temp.v('a')), '42501', 'otra clínica no ve la campana');
select pg_temp.expect_error(format($$select public.mark_tasks_seen(%L)$$, pg_temp.v('a')), '42501', 'otra clínica no marca vistas');
select pg_temp.logout();

-- ------------------------------------------------------------------ lista ----
select pg_temp.assert_true(
  (select (j ->> 'total')::int = 3 and jsonb_array_length(j -> 'items') = 1
     and j -> 'items' -> 0 ->> 'due_date' = current_setting('qa.today')
   from pg_temp.as_json('reception_a', format($$select public.list_tasks(%L, 'mine', 'pendiente', p_limit => 1)$$, pg_temp.v('a'))) j),
  'recepción: sus pendientes, paginadas en el servidor, de la más próxima');
select pg_temp.assert_true(
  (select count(*) = 1 from jsonb_array_elements((pg_temp.as_json('reception_a', format($$select public.list_tasks(%L, 'mine')$$, pg_temp.v('a')))) -> 'items') i
   where i ->> 'lead_name' = 'Lead De Prueba'), 'con el nombre del lead');
select pg_temp.assert_true(
  (pg_temp.as_json('reception_a', format($$select public.list_tasks(%L, 'all')$$, pg_temp.v('a'))) ->> 'total')::int = 6,
  'recepción: todas las pendientes de la clínica');
select pg_temp.assert_true(
  (pg_temp.as_json('doctor_a', format($$select public.list_tasks(%L, 'all', 'anulada')$$, pg_temp.v('a'))) ->> 'total')::int = 1,
  'el doctor ve su anulada');
select pg_temp.assert_true(
  (select (j ->> 'total')::int = 1 and j -> 'items' -> 0 ->> 'patient_name' = 'Paciente Del Uno'
   from pg_temp.as_json('doctor_a', format($$select public.list_tasks(%L, 'all')$$, pg_temp.v('a'))) j),
  'el doctor: solo la que creó, con el nombre de su paciente');
select pg_temp.assert_true(
  (select (j ->> 'total')::int = 1 and j -> 'items' -> 0 ->> 'quote_folio' = '1'
   from pg_temp.as_json('owner_a', format($$select public.list_tasks(%L, 'all', p_quote => %L)$$, pg_temp.v('a'), pg_temp.v('q1'))) j),
  'por presupuesto, con su folio');
select pg_temp.assert_true(
  (pg_temp.as_json('owner_a', format($$select public.list_tasks(%L, 'all', p_until => %L)$$, pg_temp.v('a'), current_setting('qa.today'))) ->> 'total')::int = 4,
  'hasta hoy: las de hoy y la vencida');
select pg_temp.login_as('owner_b');
select pg_temp.expect_error(format($$select public.list_tasks(%L)$$, pg_temp.v('a')), '42501', 'otra clínica no lista');
select pg_temp.logout();
select pg_temp.login_as('super');
select pg_temp.expect_error(format($$select public.list_tasks(%L, 'all')$$, pg_temp.v('a')), '42501', 'el superadmin no lista');
select pg_temp.logout();

-- ---------------------------------------- presupuesto aceptado o perdido ----
select pg_temp.login_as('reception_a');
select public.set_quote_status(pg_temp.v('q1'), 'presentado');
select pg_temp.assert_true((pg_temp.t('t_q')).status = 'pendiente', 'presentado: sigue abierta');
select public.set_quote_status(pg_temp.v('q1'), 'aceptado');
select pg_temp.assert_true((pg_temp.t('t_q')).status = 'hecha' and (pg_temp.t('t_q')).status_note = 'Presupuesto aceptado'
  and (pg_temp.t('t_q')).done_at is not null, 'aceptado: la tarea se cierra sola');
select set_config('qa.t_q3', (public.create_task(pg_temp.v('a'), 'Seguimiento dos', current_setting('qa.today')::date + 3, p_quote => pg_temp.v('q3'))).id::text, true);
select public.set_quote_status(pg_temp.v('q3'), 'perdido', 'Se fue a otra clínica');
select pg_temp.assert_true((pg_temp.t('t_q3')).status = 'hecha' and (pg_temp.t('t_q3')).status_note = 'Presupuesto perdido', 'perdido: también se cierra');
select pg_temp.logout();

-- ---------------------------------------------------------------- pasante ----
update public.memberships set role = 'doctor_intern' where id = pg_temp.v('d2');
select pg_temp.login_as('reception_a');
select pg_temp.expect_error(format($$select public.create_task(%L, 'X', current_date, p_assigned_to => %L, p_quote => %L)$$,
  pg_temp.v('a'), pg_temp.v('d2'), pg_temp.v('q3')), '22023', 'un pasante no recibe tareas de presupuestos');
select public.create_task(pg_temp.v('a'), 'Revisar al paciente', current_date, p_assigned_to => pg_temp.v('d2'), p_patient => pg_temp.v('p3'));
select pg_temp.logout();
select pg_temp.login_as('doctor2_a');
select pg_temp.expect_error(format($$select public.create_task(%L, 'X', current_date, p_quote => %L)$$, pg_temp.v('a'), pg_temp.v('q3')), 'P0002',
  'el pasante no liga presupuestos');
select public.create_task(pg_temp.v('a'), 'Estudiar el caso', current_date);
select pg_temp.logout();

-- --------------------------------------------------------------- auditoría ----
select pg_temp.assert_true(
  (select count(*) > 0 and bool_and(details::text not like '%Llamar%' and details::text not like '%Paciente%' and details::text not like '%coronas%')
   from public.audit_logs where entity = 'task'),
  'la auditoría de tareas no lleva título, nota ni datos del paciente');

select 'tareas: todas las pruebas pasaron' as resultado;
rollback;
