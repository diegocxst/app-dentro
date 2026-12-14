-- =============================================================================
-- PRUEBAS · 20261214000300_patient_activity (Actividad del paciente, E4-A)
-- Local: `npm run test:db`. Dev: `npx supabase db query --remote --yes -f <este archivo>`.
-- Actores: owner_a, reception_a, doctor_a, doctor2_a, owner_b y super (más un pasante
-- para la regla de montos). Termina en ROLLBACK.
-- Todo se acota a los pacientes de prueba (en remoto corren con datos reales).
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
    when 'owner_b' then 'd5' when 'super' then 'd6' when 'intern_a' then 'd7' end)::uuid;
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

create function pg_temp.v(k text) returns uuid language sql stable as $$ select current_setting('pa.' || k)::uuid $$;

-- La Actividad de un paciente vista por k (respuesta completa).
create function pg_temp.act(k text, p text, p_limit int default 200) returns jsonb language plpgsql as $$
declare j jsonb;
begin
  perform pg_temp.login_as(k);
  j := public.patient_activity(pg_temp.v(p), p_limit);
  perform pg_temp.logout();
  return j;
end $$;
-- Las clases de movimiento que ve k, sin repetir y ordenadas.
create function pg_temp.kinds(k text, p text) returns text[] language sql as $$
  select coalesce(array_agg(distinct i ->> 'kind' order by i ->> 'kind'), '{}')
  from jsonb_array_elements(pg_temp.act(k, p) -> 'items') i
$$;
create function pg_temp.n_kind(k text, p text, p_kind text) returns int language sql as $$
  select count(*)::int from jsonb_array_elements(pg_temp.act(k, p) -> 'items') i where i ->> 'kind' = p_kind
$$;
create function pg_temp.bad(k text, p_sql text, p_state text, p_msg text) returns void language plpgsql as $$
begin
  perform pg_temp.login_as(k);
  perform pg_temp.expect_error(p_sql, p_state, p_msg);
  perform pg_temp.logout();
end $$;

-- ---------------------------------------------------------------- entorno ----
select pg_temp.assert_true(
  not has_function_privilege('anon', 'public.patient_activity(uuid,integer)', 'EXECUTE')
  and has_function_privilege('authenticated', 'public.patient_activity(uuid,integer)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'private.user_label(uuid,uuid)', 'EXECUTE')
  and not has_function_privilege('anon', 'private.user_label(uuid,uuid)', 'EXECUTE')
  and (select provolatile = 's' and prosecdef from pg_proc where oid = 'public.patient_activity(uuid,integer)'::regprocedure),
  'solo authenticated lee la Actividad; es de solo lectura (stable); el helper de nombres no se llama desde la app');

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
select '00000000-0000-0000-0000-000000000000', pg_temp.uid(k), 'authenticated', 'authenticated', k || '.pa@example.test', '', now(),
  '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''
from unnest(array['owner_a', 'reception_a', 'doctor_a', 'doctor2_a', 'owner_b', 'super', 'intern_a']) as k;
insert into private.platform_admins (user_id, note) values (pg_temp.uid('super'), 'prueba actividad del paciente');

select pg_temp.login_as('owner_a');
select set_config('pa.a', (public.create_tenant('Clínica Actividad A', 'clinic', 'pa-test-a')).id::text, true);
select pg_temp.login_as('owner_b');
select set_config('pa.b', (public.create_tenant('Clínica Actividad B', 'clinic', 'pa-test-b')).id::text, true);
select set_config('pa.pb', (public.create_patient(pg_temp.v('b'), 'Paciente Actividad B', 'papel')).id::text, true);
select pg_temp.logout();
insert into public.memberships (tenant_id, user_id, role) values
  (pg_temp.v('a'), pg_temp.uid('reception_a'), 'reception'),
  (pg_temp.v('a'), pg_temp.uid('doctor_a'), 'doctor'),
  (pg_temp.v('a'), pg_temp.uid('doctor2_a'), 'doctor_collab'),
  (pg_temp.v('a'), pg_temp.uid('intern_a'), 'doctor_intern');
update public.profiles set full_name = 'Ana Prueba', title = 'Dra.', professional_license = '1234567' where id = pg_temp.uid('doctor_a');
update public.profiles set full_name = 'Rita Recepción' where id = pg_temp.uid('reception_a');
select set_config('pa.d1', (select id::text from public.memberships where user_id = pg_temp.uid('doctor_a')), true);
select set_config('pa.d2', (select id::text from public.memberships where user_id = pg_temp.uid('doctor2_a')), true);
select set_config('pa.in', (select id::text from public.memberships where user_id = pg_temp.uid('intern_a')), true);
select set_config('pa.branch', (select id::text from public.branches where tenant_id = pg_temp.v('a')), true);
select pg_temp.login_as('owner_a');
select set_config('pa.chair', (public.create_chair(pg_temp.v('branch'), 'Sillón 1')).id::text, true);

-- Pacientes: p1 del doctor 1 (llegó como lead), pi del pasante.
select pg_temp.login_as('reception_a');
select set_config('pa.p1', (public.create_patient(pg_temp.v('a'), 'Paciente Actividad', 'papel', p_source => 'referido', p_primary_doctor => pg_temp.v('d1'))).id::text, true);
select set_config('pa.pi', (public.create_patient(pg_temp.v('a'), 'Paciente Pasante', 'papel', p_primary_doctor => pg_temp.v('in'))).id::text, true);
select set_config('pa.l1', (public.create_lead(pg_temp.v('a'), 'Lead Actividad', true, '+525512349901', p_source => 'meta')).id::text, true);
select public.convert_lead(pg_temp.v('l1'), p_patient => pg_temp.v('p1'));
select public.add_patient_note(pg_temp.v('p1'), 'Prefiere citas por la tarde');
select set_config('pa.t1', (public.create_task(pg_temp.v('a'), 'Llamar para agendar', current_date, p_patient => pg_temp.v('p1'))).id::text, true);
select public.set_task_status(pg_temp.v('t1'), 'hecha');

-- Presupuesto presentado y aceptado; un pago y otro anulado.
select pg_temp.login_as('owner_a');
select set_config('pa.q1', (public.save_quote(null, pg_temp.v('p1'), pg_temp.v('d1'),
  jsonb_build_array(jsonb_build_object('concept', 'Resina', 'quantity', 1, 'unit_price', 1200)), 'Resina', 0, 0)).id::text, true);
select public.set_quote_status(pg_temp.v('q1'), 'presentado');
select public.set_quote_status(pg_temp.v('q1'), 'aceptado');
select set_config('pa.pay1', (public.register_payment(pg_temp.v('p1'), 500, 'efectivo', p_quote => pg_temp.v('q1'))).id::text, true);
select set_config('pa.pay2', (public.register_payment(pg_temp.v('p1'), 200, 'transferencia')).id::text, true);
select public.void_payment(pg_temp.v('pay2'), 'Capturado dos veces');
-- Lo mismo para el paciente del pasante.
select set_config('pa.qi', (public.save_quote(null, pg_temp.v('pi'), pg_temp.v('in'),
  jsonb_build_array(jsonb_build_object('concept', 'Limpieza', 'quantity', 1, 'unit_price', 900)), 'Limpieza', 0, 0)).id::text, true);
select public.register_payment(pg_temp.v('pi'), 300, 'efectivo');
select pg_temp.logout();

-- Citas: llegó ayer y la cancelada (doctor 1); no asistió (doctor 2, de la misma sucursal).
insert into public.appointments (tenant_id, branch_id, chair_id, doctor_id, patient_id, status, starts_at, ends_at, cancel_reason) values
  (pg_temp.v('a'), pg_temp.v('branch'), pg_temp.v('chair'), pg_temp.v('d1'), pg_temp.v('p1'), 'llego',
    date_trunc('minute', now()) - interval '1 day', date_trunc('minute', now()) - interval '1 day' + interval '1 hour', null),
  (pg_temp.v('a'), pg_temp.v('branch'), pg_temp.v('chair'), pg_temp.v('d2'), pg_temp.v('p1'), 'no_asistio',
    date_trunc('minute', now()) - interval '2 days', date_trunc('minute', now()) - interval '2 days' + interval '1 hour', null),
  (pg_temp.v('a'), pg_temp.v('branch'), pg_temp.v('chair'), pg_temp.v('d1'), pg_temp.v('p1'), 'cancelada',
    date_trunc('minute', now()) + interval '3 days', date_trunc('minute', now()) + interval '3 days' + interval '1 hour', 'Viaje'),
  (pg_temp.v('a'), pg_temp.v('branch'), pg_temp.v('chair'), pg_temp.v('d1'), pg_temp.v('p1'), 'confirmada',
    date_trunc('minute', now()) + interval '5 days', date_trunc('minute', now()) + interval '5 days' + interval '1 hour', null);
select set_config('pa.ap_llego', (select id::text from public.appointments where patient_id = pg_temp.v('p1') and status = 'llego'), true);
select set_config('pa.ap_d2', (select id::text from public.appointments where patient_id = pg_temp.v('p1') and doctor_id = pg_temp.v('d2')), true);
select set_config('pa.ap_next', (select id::text from public.appointments where patient_id = pg_temp.v('p1') and status = 'confirmada'), true);

-- Documento y nota de evolución firmada.
insert into public.patient_documents (tenant_id, patient_id, kind, name, storage_path, mime, size_bytes, uploaded_by)
values (pg_temp.v('a'), pg_temp.v('p1'), 'radiografia', 'Panorámica', pg_temp.v('a') || '/pa-test/panoramica.png', 'image/png', 10, pg_temp.uid('reception_a'));
select pg_temp.login_as('doctor_a');
select set_config('pa.n1', (public.save_evolution_note(pg_temp.v('p1'),
  '{"procedimiento":"Resina oclusal","evolucion":"Sin dolor"}'::jsonb, null, pg_temp.v('ap_llego')) ->> 'id'), true);
select public.sign_evolution_note(pg_temp.v('n1'));
select pg_temp.logout();

-- -------------------------------------------------------- la dueña lo ve todo ----
select pg_temp.assert_true(
  pg_temp.kinds('owner_a', 'p1') = array['appointment_cancelada', 'appointment_created', 'appointment_llego',
    'appointment_no_asistio', 'document', 'evolution_signed', 'lead_created', 'note', 'patient_created',
    'payment', 'payment_voided', 'quote_aceptado', 'quote_created', 'quote_sent', 'task_done'],
  'la dueña ve todas las clases de movimiento');
select pg_temp.assert_true(pg_temp.n_kind('owner_a', 'p1', 'appointment_created') = 4
  and pg_temp.n_kind('owner_a', 'p1', 'payment') = 2,
  'una línea por cita agendada y por pago (también el anulado)');
select pg_temp.assert_true(
  not exists (select 1 from jsonb_array_elements(pg_temp.act('owner_a', 'p1') -> 'items') i
              where (i ->> 'ref')::uuid = pg_temp.v('ap_next') and i ->> 'kind' <> 'appointment_created'),
  'una cita futura confirmada solo aparece como agendada');
select pg_temp.assert_true(
  (select (i ->> 'amount')::numeric = 500 and i ->> 'method' = 'efectivo' and (i ->> 'folio')::int >= 1
     and i ->> 'by' is not null
   from jsonb_array_elements(pg_temp.act('owner_a', 'p1') -> 'items') i
   where i ->> 'kind' = 'payment' and (i ->> 'ref')::uuid = pg_temp.v('pay1')),
  'el pago trae monto, forma, folio y quién lo registró');
select pg_temp.assert_true(
  (select (i ->> 'total')::numeric = 1200 and i ->> 'title' = 'Resina'
   from jsonb_array_elements(pg_temp.act('owner_a', 'p1') -> 'items') i where i ->> 'kind' = 'quote_aceptado'),
  'el presupuesto aceptado trae total y título');
select pg_temp.assert_true(
  (select i ->> 'doctor' = 'Dra. Ana Prueba' and i ->> 'appointment_kind' = 'tratamiento'
     and (i ->> 'at')::timestamptz = (i ->> 'starts_at')::timestamptz
   from jsonb_array_elements(pg_temp.act('owner_a', 'p1') -> 'items') i where i ->> 'kind' = 'appointment_llego'),
  '«Llegó» va a la hora de la cita, con el doctor y su título');
select pg_temp.assert_true(
  (select i ->> 'by' = 'Rita Recepción' and i ->> 'title' = 'Llamar para agendar'
   from jsonb_array_elements(pg_temp.act('owner_a', 'p1') -> 'items') i where i ->> 'kind' = 'task_done')
  and (select i ->> 'by' = 'Rita Recepción' and i ->> 'name' = 'Panorámica' and i ->> 'document_kind' = 'radiografia'
   from jsonb_array_elements(pg_temp.act('owner_a', 'p1') -> 'items') i where i ->> 'kind' = 'document')
  and (select i ->> 'source' = 'meta' from jsonb_array_elements(pg_temp.act('owner_a', 'p1') -> 'items') i where i ->> 'kind' = 'lead_created'),
  'tarea hecha, documento y lead traen quién y qué; el lead, su origen');
select pg_temp.assert_true(
  not exists (select 1 from jsonb_array_elements(pg_temp.act('owner_a', 'p1') -> 'items') i
              where i ? 'body' or i ? 'note' or i ? 'reason' or i ? 'content' or i::text like '%Prefiere citas%'
                 or i::text like '%Viaje%' or i::text like '%Capturado%' or i::text like '%Sin dolor%'),
  'sin texto de notas, motivos ni contenido clínico');
select pg_temp.assert_true(
  (select bool_and(a.at >= b.at) from (
     select (i ->> 'at')::timestamptz as at, row_number() over () as n
     from jsonb_array_elements(pg_temp.act('owner_a', 'p1') -> 'items') i) a
   join (select (i ->> 'at')::timestamptz as at, row_number() over () as n
     from jsonb_array_elements(pg_temp.act('owner_a', 'p1') -> 'items') i) b on b.n = a.n + 1),
  'lo más reciente primero');

-- ------------------------------------------------------------- paginación ----
select pg_temp.assert_true(
  jsonb_array_length(pg_temp.act('owner_a', 'p1', 3) -> 'items') = 3
  and (pg_temp.act('owner_a', 'p1', 3) ->> 'has_more')::boolean
  and not (pg_temp.act('owner_a', 'p1', 200) ->> 'has_more')::boolean,
  'p_limit corta en el servidor y avisa si hay más');
select pg_temp.assert_true(
  (pg_temp.act('owner_a', 'p1', 5) -> 'items') = (
    select jsonb_agg(x order by n) from (
      select x, n from jsonb_array_elements(pg_temp.act('owner_a', 'p1', 200) -> 'items') with ordinality t(x, n) where n <= 5) s),
  'el orden es estable: la primera página es el inicio de la lista completa');
select pg_temp.bad('owner_a', format($$select public.patient_activity(%L, 0)$$, pg_temp.v('p1')), '22023', 'p_limit menor a 1');
select pg_temp.bad('owner_a', format($$select public.patient_activity(%L, 201)$$, pg_temp.v('p1')), '22023', 'p_limit mayor a 200');
select pg_temp.bad('owner_a', format($$select public.patient_activity(%L, null)$$, pg_temp.v('p1')), '22023', 'p_limit nulo');

-- --------------------------------------------------------------- quién ve ----
select pg_temp.assert_true(
  pg_temp.n_kind('reception_a', 'p1', 'lead_created') = 1
  and pg_temp.n_kind('reception_a', 'p1', 'payment') = 2
  and pg_temp.n_kind('reception_a', 'p1', 'evolution_signed') = 0,
  'recepción ve el lead y los pagos, no las notas de evolución (sin permiso de la clínica)');
update public.tenants set notes_read_reception = true where id = pg_temp.v('a');
select pg_temp.assert_true(pg_temp.n_kind('reception_a', 'p1', 'evolution_signed') = 1,
  'con el permiso de la clínica, recepción ve que se firmó la nota');
update public.tenants set notes_read_reception = false where id = pg_temp.v('a');

select pg_temp.assert_true(
  pg_temp.n_kind('doctor_a', 'p1', 'lead_created') = 0
  and pg_temp.n_kind('doctor_a', 'p1', 'evolution_signed') = 1
  and pg_temp.n_kind('doctor_a', 'p1', 'quote_aceptado') = 1
  and not exists (select 1 from jsonb_array_elements(pg_temp.act('doctor_a', 'p1') -> 'items') i
                  where (i ->> 'ref')::uuid = pg_temp.v('ap_d2'))
  and pg_temp.n_kind('doctor_a', 'p1', 'appointment_llego') = 1,
  'el doctor: sin lead, con su nota y presupuestos; no ve las citas de otro doctor');

select pg_temp.assert_true(
  (select count(*) from jsonb_array_elements(pg_temp.act('intern_a', 'pi') -> 'items') i
   where i ->> 'kind' like 'quote%' or i ->> 'kind' like 'payment%') = 0
  and pg_temp.n_kind('intern_a', 'pi', 'patient_created') = 1
  and (select count(*) from jsonb_array_elements(pg_temp.act('owner_a', 'pi') -> 'items') i
       where i ->> 'kind' in ('quote_created', 'payment')) = 2,
  'el pasante no ve presupuestos ni pagos (como su RLS); la dueña sí');

select pg_temp.bad('doctor2_a', format($$select public.patient_activity(%L)$$, pg_temp.v('p1')), 'P0002', 'otro doctor no ve pacientes ajenos');
select pg_temp.bad('intern_a', format($$select public.patient_activity(%L)$$, pg_temp.v('p1')), 'P0002', 'el pasante no ve pacientes ajenos');
select pg_temp.bad('owner_b', format($$select public.patient_activity(%L)$$, pg_temp.v('p1')), 'P0002', 'otra clínica no ve la Actividad');
select pg_temp.bad('super', format($$select public.patient_activity(%L)$$, pg_temp.v('p1')), 'P0002', 'el superadmin no ve datos clínicos');
select pg_temp.bad('owner_a', format($$select public.patient_activity(%L)$$, pg_temp.v('pb')), 'P0002', 'la dueña A no ve pacientes de B');
select pg_temp.bad('owner_a', $$select public.patient_activity(gen_random_uuid())$$, 'P0002', 'paciente inexistente');
select pg_temp.assert_true(
  (select count(*) from jsonb_array_elements(pg_temp.act('owner_b', 'pb') -> 'items')) = 1,
  'la clínica B solo ve lo de su paciente');

-- Solo lectura: abrir la Actividad no escribe bitácora ni auditoría.
select set_config('pa.n_log', (select count(*) from public.patient_access_log where patient_id = pg_temp.v('p1'))::text, true);
select set_config('pa.n_audit', (select count(*) from public.audit_logs where tenant_id = pg_temp.v('a'))::text, true);
select pg_temp.act('owner_a', 'p1');
select pg_temp.act('doctor_a', 'p1');
select pg_temp.assert_true(
  (select count(*) from public.patient_access_log where patient_id = pg_temp.v('p1')) = current_setting('pa.n_log')::int
  and (select count(*) from public.audit_logs where tenant_id = pg_temp.v('a')) = current_setting('pa.n_audit')::int,
  'leer la Actividad no deja registros');

select 'actividad del paciente: todas las pruebas pasaron' as resultado;
rollback;
