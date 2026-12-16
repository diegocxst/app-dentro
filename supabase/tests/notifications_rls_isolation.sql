-- =============================================================================
-- PRUEBAS · 20261211000300_notifications (notificaciones y eliminar tareas anuladas, M8-A)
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
  has_function_privilege('authenticated', 'public.list_notifications(uuid,text,integer,integer)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.list_notifications(uuid,text,integer,integer)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.delete_task(uuid)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'private.ensure_due_notifications(uuid,uuid)', 'EXECUTE')
  and not has_table_privilege('authenticated', 'public.notifications', 'INSERT')
  and not has_table_privilege('authenticated', 'public.notifications', 'UPDATE')
  and not has_table_privilege('authenticated', 'public.notifications', 'DELETE')
  and not has_table_privilege('anon', 'public.notifications', 'SELECT')
  and (select relrowsecurity from pg_class where oid = 'public.notifications'::regclass),
  'RPC solo para authenticated, sin escritura directa y con RLS');

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
select '00000000-0000-0000-0000-000000000000', pg_temp.uid(k), 'authenticated', 'authenticated', k || '.qa@example.test', '', now(),
  '{"provider":"email","providers":["email"]}', jsonb_build_object('full_name', 'QA ' || k), now(), now(), '', '', '', ''
from unnest(array['owner_a', 'reception_a', 'doctor_a', 'doctor2_a', 'owner_b', 'super']) as k;
insert into private.platform_admins (user_id, note) values (pg_temp.uid('super'), 'prueba notificaciones');

select pg_temp.login_as('owner_a');
select set_config('qa.a', (public.create_tenant('Clínica Avisos A', 'clinic', 'qa-test-a')).id::text, true);
select pg_temp.login_as('owner_b');
select set_config('qa.b', (public.create_tenant('Clínica Avisos B', 'clinic', 'qa-test-b')).id::text, true);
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


-- ------------------------------------------------------------- asignación ----
select pg_temp.login_as('reception_a');
select set_config('qa.t1', (public.create_task(pg_temp.v('a'), 'Revisar radiografía', current_setting('qa.today')::date + 2,
  p_assigned_to => pg_temp.v('d1'), p_patient => pg_temp.v('p1'))).id::text, true);
select set_config('qa.t_self', (public.create_task(pg_temp.v('a'), 'Mía', current_setting('qa.today')::date + 2)).id::text, true);
select pg_temp.logout();

select pg_temp.assert_true(
  (select count(*) = 1 and bool_and(kind = 'task_assigned' and actor = pg_temp.v('rec') and opened_at is null)
   from public.notifications where recipient = pg_temp.v('d1')), 'te asignaron una tarea: aviso con quién la dio');
select pg_temp.assert_true((select count(*) = 0 from public.notifications where recipient = pg_temp.v('rec')), 'la tuya no te avisa');
select pg_temp.assert_true(
  (select (j ->> 'unread')::int = 1 and pg_temp.kinds(j) = 'task_assigned' and j -> 'items' -> 0 ->> 'patient_name' = 'Paciente Del Uno'
     and j -> 'items' -> 0 ->> 'task_title' = 'Revisar radiografía'
     and j -> 'items' -> 0 ->> 'actor_name' = 'QA reception_a'
   from pg_temp.notes('doctor_a') j), 'el doctor la ve con el título y su paciente');

-- Reasignar avisa a quien la recibe.
select pg_temp.login_as('reception_a');
select public.update_task(pg_temp.v('t_self'), p_assigned_to => pg_temp.v('d2'));
select pg_temp.logout();
select pg_temp.assert_true((select count(*) = 1 from public.notifications where recipient = pg_temp.v('d2') and kind = 'task_assigned'), 'reasignada: avisa');

-- ------------------------------------------------------------------- RLS ----
select pg_temp.assert_true(pg_temp.seen('doctor_a', 'select count(*) from public.notifications') = 1, 'cada quien ve las suyas');
select pg_temp.assert_true(pg_temp.seen('owner_a', 'select count(*) from public.notifications') = 0, 'la dueña no ve las de otros');
select pg_temp.assert_true(pg_temp.seen('reception_a', 'select count(*) from public.notifications') = 0, 'recepción no ve las de otros');
select pg_temp.assert_true(pg_temp.seen('owner_b', 'select count(*) from public.notifications') = 0, 'otra clínica no las ve');
select pg_temp.assert_true(pg_temp.seen('super', 'select count(*) from public.notifications') = 0, 'el superadmin no las ve');
select pg_temp.login_as('owner_b');
select pg_temp.expect_error(format($$select public.list_notifications(%L)$$, pg_temp.v('a')), '42501', 'otra clínica no lista');
select pg_temp.logout();
select set_config('qa.n1', (select id::text from public.notifications where recipient = pg_temp.v('d1')), true);
select pg_temp.login_as('reception_a');
select pg_temp.expect_error(format($$select public.open_notifications(%L, %L)$$, pg_temp.v('a'), pg_temp.v('n1')), 'P0002', 'no abre las de otra persona');
select pg_temp.expect_error(format($$select public.list_notifications(%L, 'x')$$, pg_temp.v('a')), '22023', 'filtro no válido');
select pg_temp.logout();

-- --------------------------------------------------------- abrir y 48 h ----
select pg_temp.login_as('doctor_a');
select pg_temp.assert_true(public.open_notifications(pg_temp.v('a'), pg_temp.v('n1')) = 1, 'abre una');
select pg_temp.logout();
select pg_temp.assert_true((pg_temp.t('t1')).seen_at is not null, 'abrir el aviso quita «Nueva» de la tarea');
select pg_temp.assert_true(
  (select (j ->> 'unread')::int = 0 and (j ->> 'total')::int = 1 and j -> 'items' -> 0 ->> 'opened_at' is not null from pg_temp.notes('doctor_a') j),
  'abierta: sigue en la campana');
update public.notifications set opened_at = now() - interval '49 hours' where id = pg_temp.v('n1');
select pg_temp.assert_true((pg_temp.notes('doctor_a') ->> 'total')::int = 0, 'abierta hace más de 48 h: sale de la campana');
select pg_temp.assert_true((pg_temp.notes('doctor_a', 'all') ->> 'total')::int = 1, 'pero sigue en la página (15 días)');
update public.notifications set created_at = now() - interval '16 days' where id = pg_temp.v('n1');
select pg_temp.assert_true((pg_temp.notes('doctor_a', 'all') ->> 'total')::int = 0, 'abierta y de hace 16 días: ya no está');
update public.notifications set opened_at = null where id = pg_temp.v('n1');
select pg_temp.assert_true((select (a ->> 'total')::int = 1 and (r ->> 'total')::int = 1 from pg_temp.notes('doctor_a', 'all') a, pg_temp.notes('doctor_a') r),
  'sin abrir no desaparece, aunque sea vieja');

-- ------------------------------------------------- hoy, vencida y una sola vez ----
select pg_temp.login_as('doctor_a');
-- «Para hoy»: su hora fue hace 1 minuto (fecha y hora de la clínica); «Vencida»: hace 2 días.
select set_config('qa.past', ((now() at time zone 'America/Mexico_City') - interval '1 minute')::text, true);
select set_config('qa.t_today', (public.create_task(pg_temp.v('a'), 'Para hoy', current_setting('qa.past')::timestamp::date,
  date_trunc('minute', current_setting('qa.past')::timestamp)::time)).id::text, true);
select set_config('qa.t_late', (public.create_task(pg_temp.v('a'), 'Vencida', current_setting('qa.today')::date - 2)).id::text, true);
select pg_temp.logout();
-- Se agendaron hace días (crear una tarea no avisa al instante; ver 0042).
update public.tasks set schedule_set_at = now() - interval '3 days' where id in (pg_temp.v('t_today'), pg_temp.v('t_late'));
select pg_temp.assert_true(pg_temp.kinds(pg_temp.notes('doctor_a')) = 'task_assigned,task_due,task_overdue', 'avisa la de hoy y la vencida');
select pg_temp.notes('doctor_a');
select pg_temp.assert_true((select count(*) = 3 from public.notifications where recipient = pg_temp.v('d1')), 'leer otra vez no las repite');
select pg_temp.login_as('doctor_a');
select pg_temp.assert_true(public.open_notifications(pg_temp.v('a'), p_task => pg_temp.v('t_today')) = 1, 'abrir la tarea abre su aviso');
select pg_temp.assert_true(public.open_notifications(pg_temp.v('a')) = 2, 'abrir todas');
select pg_temp.logout();
select pg_temp.assert_true((pg_temp.notes('doctor_a') ->> 'unread')::int = 0, 'ya no hay sin abrir');

-- Si deja de ver al paciente, no ve el aviso de esa tarea.
update public.notifications set created_at = now(), opened_at = null where id = pg_temp.v('n1');
select pg_temp.assert_true(position('task_assigned' in pg_temp.kinds(pg_temp.notes('doctor_a', 'all'))) > 0, 'con acceso, el aviso está');
update public.patients set primary_doctor_id = pg_temp.v('d2') where id = pg_temp.v('p1');
select pg_temp.assert_true(position('task_assigned' in pg_temp.kinds(pg_temp.notes('doctor_a', 'all'))) = 0
  and (pg_temp.notes('doctor_a') ->> 'unread')::int = 0, 'sin acceso a lo ligado, sin aviso (ni en el conteo)');
update public.patients set primary_doctor_id = pg_temp.v('d1') where id = pg_temp.v('p1');

-- ---------------------------------------------------- terminaron tu encargo ----
select pg_temp.login_as('doctor_a');
select public.set_task_status(pg_temp.v('t1'), 'hecha');
select public.set_task_status(pg_temp.v('t_today'), 'hecha');
select pg_temp.logout();
select pg_temp.assert_true(
  (select count(*) = 1 and bool_and(kind = 'task_closed' and task_id = pg_temp.v('t1') and actor = pg_temp.v('d1')) from public.notifications where recipient = pg_temp.v('rec')),
  'quien la dio recibe «la terminó»; la propia no avisa');
select pg_temp.login_as('reception_a');
select public.set_task_status(pg_temp.v('t_self'), 'anulada', 'Ya no');
select pg_temp.logout();
select pg_temp.assert_true((select count(*) = 1 from public.notifications where recipient = pg_temp.v('rec')), 'si la anula quien la creó, no se avisa a sí misma');

-- ------------------------------------------------- presupuesto sin respuesta ----
select pg_temp.login_as('reception_a');
select public.set_quote_status(pg_temp.v('q1'), 'presentado');
select pg_temp.logout();
select pg_temp.assert_true(position('quote_no_reply' in pg_temp.kinds(pg_temp.notes('reception_a'))) = 0, 'recién presentado: no avisa');
update public.quotes set sent_at = now() - interval '4 days', status_changed_at = now() - interval '4 days' where id = pg_temp.v('q1');
select pg_temp.assert_true(
  (select position('quote_no_reply' in pg_temp.kinds(j)) > 0 and exists (select 1 from jsonb_array_elements(j -> 'items') i where i ->> 'quote_folio' = '1')
   from pg_temp.notes('reception_a') j), '3 días sin respuesta: avisa a quien lo capturó, con el folio');
select pg_temp.notes('reception_a');
select pg_temp.assert_true((select count(*) = 1 from public.notifications where tenant_id = pg_temp.v('a') and kind = 'quote_no_reply'), 'una sola vez, y solo a quien lo capturó');
select pg_temp.assert_true(position('quote_no_reply' in pg_temp.kinds(pg_temp.notes('owner_a'))) = 0, 'la dueña no lo capturó');
select pg_temp.login_as('reception_a');
select public.mark_quote_followup(pg_temp.v('q1'), 'Le escribí por WhatsApp');
select pg_temp.logout();
select pg_temp.notes('reception_a');
select pg_temp.assert_true((select count(*) = 1 from public.notifications where tenant_id = pg_temp.v('a') and kind = 'quote_no_reply'), 'con seguimiento reciente no vuelve a avisar');

-- -------------------------------------------------- eliminar tareas anuladas ----
select pg_temp.login_as('doctor_a');
select pg_temp.expect_error(format($$select public.delete_task(%L)$$, pg_temp.v('t_late')), '22023', 'una pendiente no se elimina');
select public.set_task_status(pg_temp.v('t_late'), 'anulada', 'Ya no aplica');
select pg_temp.logout();
select pg_temp.login_as('doctor2_a');
select pg_temp.expect_error(format($$select public.delete_task(%L)$$, pg_temp.v('t_late')), 'P0002', 'otro doctor no la elimina');
select pg_temp.logout();
select pg_temp.login_as('owner_b');
select pg_temp.expect_error(format($$select public.delete_task(%L)$$, pg_temp.v('t_late')), 'P0002', 'otra clínica no la elimina');
select pg_temp.logout();
select pg_temp.login_as('doctor_a');
select public.delete_task(pg_temp.v('t_late'));
select pg_temp.logout();
select pg_temp.assert_true(not exists (select 1 from public.tasks where id = pg_temp.v('t_late'))
  and not exists (select 1 from public.notifications where task_id = pg_temp.v('t_late')), 'anulada: se elimina con sus avisos');
select pg_temp.assert_true((select count(*) = 1 and bool_and(details = '{}'::jsonb) from public.audit_logs where action = 'task.deleted' and entity_id = pg_temp.v('t_late')::text),
  'queda en la auditoría, sin contenido');
select pg_temp.login_as('reception_a');
select public.delete_task(pg_temp.v('t_self'));
select pg_temp.logout();
select pg_temp.assert_true(not exists (select 1 from public.tasks where id = pg_temp.v('t_self')), 'recepción elimina una anulada de la clínica');

select 'notificaciones: todas las pruebas pasaron' as resultado;
rollback;
