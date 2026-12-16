-- =============================================================================
-- PRUEBAS · 20261215000100_owner_dashboard (Tablero del dueño, E5 · M9)
-- Local: `npm run test:db`. Dev: `npx supabase db query --remote --yes -f <este archivo>`.
-- Actores: owner_a, reception_a, doctor_a, doctor2_a, owner_b y super (más un admin
-- y un pasante). Termina en ROLLBACK.
-- Todo se acota a la clínica de prueba (en remoto corren con datos reales).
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
    when 'owner_b' then 'e5' when 'super' then 'e6' when 'intern_a' then 'e7' when 'admin_a' then 'e8' end)::uuid;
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

create function pg_temp.v(k text) returns uuid language sql stable as $$ select current_setting('od.' || k)::uuid $$;

-- El tablero de la clínica A visto por k.
create function pg_temp.dash(k text, p text default 'month', t text default 'a') returns jsonb language plpgsql as $$
declare j jsonb;
begin
  perform pg_temp.login_as(k);
  j := public.owner_dashboard(pg_temp.v(t), p);
  perform pg_temp.logout();
  return j;
end $$;
create function pg_temp.bad(k text, p_sql text, p_state text, p_msg text) returns void language plpgsql as $$
begin
  perform pg_temp.login_as(k);
  perform pg_temp.expect_error(p_sql, p_state, p_msg);
  perform pg_temp.logout();
end $$;

-- ---------------------------------------------------------------- entorno ----
select pg_temp.assert_true(
  not has_function_privilege('anon', 'public.owner_dashboard(uuid,text)', 'EXECUTE')
  and has_function_privilege('authenticated', 'public.owner_dashboard(uuid,text)', 'EXECUTE')
  and (select provolatile = 's' and prosecdef from pg_proc where oid = 'public.owner_dashboard(uuid,text)'::regprocedure),
  'solo authenticated lee el tablero; es de solo lectura (stable) y security definer');

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
select '00000000-0000-0000-0000-000000000000', pg_temp.uid(k), 'authenticated', 'authenticated', k || '.od@example.test', '', now(),
  '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''
from unnest(array['owner_a', 'reception_a', 'doctor_a', 'doctor2_a', 'owner_b', 'super', 'intern_a', 'admin_a']) as k;
insert into private.platform_admins (user_id, note) values (pg_temp.uid('super'), 'prueba tablero del dueño');

select pg_temp.login_as('owner_a');
select set_config('od.a', (public.create_tenant('Clínica Tablero A', 'clinic', 'od-test-a')).id::text, true);
select pg_temp.login_as('owner_b');
select set_config('od.b', (public.create_tenant('Clínica Tablero B', 'clinic', 'od-test-b')).id::text, true);
select set_config('od.pb', (public.create_patient(pg_temp.v('b'), 'Paciente Tablero B', 'papel')).id::text, true);
select set_config('od.qb', (public.save_quote(null, pg_temp.v('pb'), null,
  jsonb_build_array(jsonb_build_object('concept', 'Corona', 'quantity', 1, 'unit_price', 9000)), 'Corona', 0, 0)).id::text, true);
select public.set_quote_status(pg_temp.v('qb'), 'presentado');
select public.register_payment(pg_temp.v('pb'), 4000, 'efectivo', p_quote => pg_temp.v('qb'));
select pg_temp.logout();
insert into public.memberships (tenant_id, user_id, role) values
  (pg_temp.v('a'), pg_temp.uid('reception_a'), 'reception'),
  (pg_temp.v('a'), pg_temp.uid('doctor_a'), 'doctor'),
  (pg_temp.v('a'), pg_temp.uid('doctor2_a'), 'doctor_collab'),
  (pg_temp.v('a'), pg_temp.uid('intern_a'), 'doctor_intern'),
  (pg_temp.v('a'), pg_temp.uid('admin_a'), 'admin');
update public.profiles set full_name = 'Ana Prueba', title = 'Dra.' where id = pg_temp.uid('doctor_a');
update public.profiles set full_name = 'Beto Prueba', title = 'Dr.' where id = pg_temp.uid('doctor2_a');
select set_config('od.d1', (select id::text from public.memberships where user_id = pg_temp.uid('doctor_a')), true);
select set_config('od.d2', (select id::text from public.memberships where user_id = pg_temp.uid('doctor2_a')), true);
select set_config('od.branch', (select id::text from public.branches where tenant_id = pg_temp.v('a')), true);
select pg_temp.login_as('owner_a');
select set_config('od.c1', (public.create_chair(pg_temp.v('branch'), 'Sillón 1')).id::text, true);
select set_config('od.c2', (public.create_chair(pg_temp.v('branch'), 'Sillón 2')).id::text, true);
select set_config('od.p1', (public.create_patient(pg_temp.v('a'), 'Laura Tablero', 'papel', p_primary_doctor => pg_temp.v('d1'))).id::text, true);
select set_config('od.p2', (public.create_patient(pg_temp.v('a'), 'Jorge Tablero', 'papel', p_primary_doctor => pg_temp.v('d2'))).id::text, true);

-- Presupuestos:
--   qa  p1 · d1 · $1,000 presentado hace 5 días, sin tarea        → sin seguimiento (5 días)
--   qb  p2 · d2 · $3,000 en duda, tarea pendiente para mañana      → con seguimiento
--   qc  p1 · d1 · $500   presentado hace 1 día                     → reciente
--   qd  p2 · d2 · $2,000 aceptado; $200 el periodo pasado y $800 hoy → saldo $1,000
--   qe  p1 · d1 · $400   borrador                                  → fuera del embudo
--   qf  p1 · d1 · $700   presentado hace 10 días, su tarea venció   → sin seguimiento (10 días)
create function pg_temp.quote(p text, d text, amount numeric, title text) returns uuid language sql as $$
  select (public.save_quote(null, pg_temp.v(p), pg_temp.v(d),
    jsonb_build_array(jsonb_build_object('concept', title, 'quantity', 1, 'unit_price', amount)), title, 0, 0)).id
$$;
select set_config('od.qa', pg_temp.quote('p1', 'd1', 1000, 'Ortodoncia')::text, true);
select set_config('od.qb', pg_temp.quote('p2', 'd2', 3000, 'Implante')::text, true);
select set_config('od.qc', pg_temp.quote('p1', 'd1', 500, 'Resina')::text, true);
select set_config('od.qd', pg_temp.quote('p2', 'd2', 2000, 'Carillas')::text, true);
select set_config('od.qe', pg_temp.quote('p1', 'd1', 400, 'Limpieza')::text, true);
select set_config('od.qf', pg_temp.quote('p1', 'd1', 700, 'Endodoncia')::text, true);
select public.set_quote_status(pg_temp.v(q), 'presentado') from unnest(array['qa', 'qb', 'qc', 'qd', 'qf']) q;
select public.set_quote_status(pg_temp.v('qb'), 'en_duda');
select public.set_quote_status(pg_temp.v('qd'), 'aceptado');
select public.create_task(pg_temp.v('a'), 'Llamar por el implante', current_date + 1, p_patient => pg_temp.v('p2'), p_quote => pg_temp.v('qb'));
select set_config('od.tf', (public.create_task(pg_temp.v('a'), 'Llamar por la endodoncia', current_date + 1,
  p_patient => pg_temp.v('p1'), p_quote => pg_temp.v('qf'))).id::text, true);
select pg_temp.logout();

-- Fechas en el pasado (sin RPC: así quedan los datos con el tiempo).
update public.quotes set sent_at = now() - interval '5 days 1 hour', status_changed_at = now() - interval '5 days 1 hour' where id = pg_temp.v('qa');
update public.quotes set sent_at = now() - interval '9 days', last_followup_at = now() - interval '4 days', status_changed_at = now() - interval '6 days' where id = pg_temp.v('qb');
update public.quotes set sent_at = now() - interval '1 day', status_changed_at = now() - interval '1 day' where id = pg_temp.v('qc');
update public.quotes set sent_at = now() - interval '10 days 1 hour', status_changed_at = now() - interval '10 days 1 hour' where id = pg_temp.v('qf');
update public.tasks set due_date = current_date - 2 where id = pg_temp.v('tf');

-- Pagos de qd: $200 el periodo pasado (mes) y $800 hoy.
select set_config('od.prev_noon', (((pg_temp.dash('owner_a') ->> 'prev_from')::date + time '12:00')
  at time zone private.tenant_tz(pg_temp.v('a')))::text, true);
select pg_temp.login_as('reception_a');
select public.register_payment(pg_temp.v('p2'), 200, 'efectivo', current_setting('od.prev_noon')::timestamptz, pg_temp.v('qd'));
select public.register_payment(pg_temp.v('p2'), 800, 'transferencia', p_quote => pg_temp.v('qd'));
select pg_temp.logout();

-- Citas que ya pasaron hoy: una «No asistió» (d1) y una «Llegó» (d2); una cancelada y
-- una futura no cuentan.
insert into public.appointments (tenant_id, branch_id, chair_id, doctor_id, patient_id, status, starts_at, ends_at, cancel_reason) values
  (pg_temp.v('a'), pg_temp.v('branch'), pg_temp.v('c1'), pg_temp.v('d1'), pg_temp.v('p1'), 'no_asistio',
    date_trunc('minute', now()) - interval '1 minute', date_trunc('minute', now()) + interval '59 minutes', null),
  (pg_temp.v('a'), pg_temp.v('branch'), pg_temp.v('c2'), pg_temp.v('d2'), pg_temp.v('p2'), 'llego',
    date_trunc('minute', now()) - interval '1 minute', date_trunc('minute', now()) + interval '59 minutes', null),
  (pg_temp.v('a'), pg_temp.v('branch'), pg_temp.v('c1'), pg_temp.v('d1'), pg_temp.v('p1'), 'cancelada',
    date_trunc('minute', now()) - interval '1 minute', date_trunc('minute', now()) + interval '59 minutes', 'Viaje'),
  (pg_temp.v('a'), pg_temp.v('branch'), pg_temp.v('c1'), pg_temp.v('d1'), pg_temp.v('p1'), 'programada',
    date_trunc('minute', now()) + interval '2 days', date_trunc('minute', now()) + interval '2 days 1 hour', null);

-- ------------------------------------------------------- la dueña: todo ----
select set_config('od.j', pg_temp.dash('owner_a')::text, true);
create function pg_temp.j() returns jsonb language sql stable as $$ select current_setting('od.j')::jsonb $$;

select pg_temp.assert_true(
  pg_temp.j() ->> 'period' = 'month' and (pg_temp.j() ->> 'sees_money')::boolean
  and (pg_temp.j() ->> 'from')::date = date_trunc('month', (now() at time zone private.tenant_tz(pg_temp.v('a')))::date)::date
  and (pg_temp.j() ->> 'to')::date = (now() at time zone private.tenant_tz(pg_temp.v('a')))::date
  and (pg_temp.j() ->> 'prev_to')::date = ((pg_temp.j() ->> 'to')::date - interval '1 month')::date,
  'el mes va del día 1 a hoy en la zona de la clínica y se compara con el mes anterior al mismo día');

select pg_temp.assert_true(
  (pg_temp.j() #>> '{collected,amount}')::numeric = 800
  and (pg_temp.j() #>> '{collected,prev_amount}')::numeric = 200,
  'cobrado: $800 este mes y $200 el anterior (otra clínica no cuenta)');

select pg_temp.assert_true(
  (pg_temp.j() #>> '{open,count}')::int = 4 and (pg_temp.j() #>> '{open,amount}')::numeric = 5200,
  'por cerrar: presentados y en duda (qa, qb, qc, qf), sin borradores ni aceptados');

select pg_temp.assert_true(
  (pg_temp.j() #>> '{no_shows,count}')::int = 1 and (pg_temp.j() #>> '{no_shows,of}')::int = 2,
  'inasistencias: 1 de 2 citas pasadas (sin canceladas ni futuras)');

select pg_temp.assert_true(
  (pg_temp.j() #>> '{receivable,amount}')::numeric = 1000 and (pg_temp.j() #>> '{receivable,patients}')::int = 1,
  'saldos por cobrar: $1,000 de 1 paciente');

-- El embudo cuenta por la fecha de presentación: se compara con los presupuestos de A
-- que caen en el periodo (algunos se presentaron hace 10 días).
select pg_temp.assert_true(
  (pg_temp.j() #>> '{funnel,presented}')::int = (select count(*) from public.quotes q where q.tenant_id = pg_temp.v('a')
     and q.status <> 'borrador' and (coalesce(q.sent_at, q.created_at) at time zone private.tenant_tz(q.tenant_id))::date >= (pg_temp.j() ->> 'from')::date)
  and (pg_temp.j() #>> '{funnel,presented_amount}')::numeric = (select coalesce(sum(q.total), 0) from public.quotes q where q.tenant_id = pg_temp.v('a')
     and q.status <> 'borrador' and (coalesce(q.sent_at, q.created_at) at time zone private.tenant_tz(q.tenant_id))::date >= (pg_temp.j() ->> 'from')::date)
  and (pg_temp.j() #>> '{funnel,in_doubt}')::int = (select count(*) from public.quotes q where q.id = pg_temp.v('qb')
     and (coalesce(q.sent_at, q.created_at) at time zone private.tenant_tz(q.tenant_id))::date >= (pg_temp.j() ->> 'from')::date)
  and (pg_temp.j() #>> '{funnel,accepted}')::int = (select count(*) from public.quotes q where q.id = pg_temp.v('qd')
     and (coalesce(q.sent_at, q.created_at) at time zone private.tenant_tz(q.tenant_id))::date >= (pg_temp.j() ->> 'from')::date)
  and (pg_temp.j() #>> '{funnel,in_treatment}')::int = 0,
  'embudo del mes: presentados (no borrador), en duda, aceptados y en tratamiento');
select pg_temp.assert_true(
  (pg_temp.dash('owner_a', 'year') #>> '{funnel,presented}')::int >= (pg_temp.j() #>> '{funnel,presented}')::int
  and (pg_temp.dash('owner_a', 'week') ->> 'period') = 'week',
  'el año cuenta lo mismo o más que el mes');

select pg_temp.assert_true(
  (pg_temp.j() #>> '{followup,count}')::int = 2
  and (pg_temp.j() #>> '{followup,amount}')::numeric = 1700
  and (pg_temp.j() #>> '{followup,items,0,quote_id}')::uuid = pg_temp.v('qa')
  and (pg_temp.j() #>> '{followup,items,0,days}')::int = 5
  and (pg_temp.j() #>> '{followup,items,0,total}')::numeric = 1000
  and pg_temp.j() #>> '{followup,items,0,patient}' = 'Laura Tablero'
  and pg_temp.j() #>> '{followup,items,0,doctor}' = 'Dra. Ana Prueba'
  and (pg_temp.j() #>> '{followup,items,1,quote_id}')::uuid = pg_temp.v('qf')
  and (pg_temp.j() #>> '{followup,items,1,days}')::int = 10,
  'sin seguimiento: qa (5 días) y qf (su tarea venció), de mayor monto; qb tiene tarea y qc es reciente');

select pg_temp.assert_true(
  jsonb_array_length(pg_temp.j() -> 'doctors') = 1
  and (pg_temp.j() #>> '{doctors,0,doctor_id}')::uuid = pg_temp.v('d2')
  and pg_temp.j() #>> '{doctors,0,name}' = 'Dr. Beto Prueba'
  and (pg_temp.j() #>> '{doctors,0,amount}')::numeric = 800,
  'cobrado por doctor: lo aplicado en el periodo ($800 de Dr. Beto)');

select pg_temp.assert_true(pg_temp.dash('admin_a') = pg_temp.j(), 'la administración ve lo mismo que la dueña');

-- Un seguimiento hoy lo saca de la lista.
select pg_temp.login_as('owner_a');
select public.mark_quote_followup(pg_temp.v('qa'), 'Le llamé');
select pg_temp.logout();
select pg_temp.assert_true(
  (pg_temp.dash('owner_a') #>> '{followup,count}')::int = 1
  and (pg_temp.dash('owner_a') #>> '{followup,items,0,quote_id}')::uuid = pg_temp.v('qf'),
  'al darle seguimiento, el presupuesto sale de la lista');

-- ------------------------------------------------ recepción: sin montos ----
select set_config('od.r', pg_temp.dash('reception_a')::text, true);
select pg_temp.assert_true(
  not (current_setting('od.r')::jsonb ->> 'sees_money')::boolean
  and current_setting('od.r')::jsonb -> 'collected' = 'null'::jsonb
  and current_setting('od.r')::jsonb -> 'open' = 'null'::jsonb
  and current_setting('od.r')::jsonb -> 'receivable' = 'null'::jsonb
  and current_setting('od.r')::jsonb -> 'funnel' = 'null'::jsonb
  and current_setting('od.r')::jsonb -> 'doctors' = 'null'::jsonb
  and current_setting('od.r')::jsonb #> '{followup,amount}' = 'null'::jsonb
  and (current_setting('od.r')::jsonb #>> '{followup,count}')::int = 1
  and current_setting('od.r')::jsonb #> '{followup,items,0,total}' = 'null'::jsonb
  and current_setting('od.r')::jsonb #>> '{followup,items,0,patient}' = 'Laura Tablero'
  and (current_setting('od.r')::jsonb #>> '{no_shows,count}')::int = 1,
  'recepción: inasistencias y la lista sin seguimiento, sin ningún monto');

-- ----------------------------------------------------------- sin acceso ----
select pg_temp.bad('doctor_a', format($$select public.owner_dashboard(%L)$$, pg_temp.v('a')), '42501', 'el doctor no ve el tablero');
select pg_temp.bad('doctor2_a', format($$select public.owner_dashboard(%L)$$, pg_temp.v('a')), '42501', 'el colaborador no ve el tablero');
select pg_temp.bad('intern_a', format($$select public.owner_dashboard(%L)$$, pg_temp.v('a')), '42501', 'el pasante no ve el tablero');
select pg_temp.bad('owner_b', format($$select public.owner_dashboard(%L)$$, pg_temp.v('a')), '42501', 'otra clínica no ve el tablero');
select pg_temp.bad('super', format($$select public.owner_dashboard(%L)$$, pg_temp.v('a')), '42501', 'el superadmin no ve el tablero');
select pg_temp.bad('owner_a', format($$select public.owner_dashboard(%L, 'day')$$, pg_temp.v('a')), '22023', 'periodo inválido');
select pg_temp.bad('owner_a', format($$select public.owner_dashboard(%L, null)$$, pg_temp.v('a')), '22023', 'periodo vacío');
select pg_temp.assert_true(
  (pg_temp.dash('owner_b', 'month', 'b') #>> '{collected,amount}')::numeric = 4000
  and (pg_temp.dash('owner_b', 'month', 'b') #>> '{open,count}')::int = 0
  and (pg_temp.dash('owner_b', 'month', 'b') #>> '{followup,count}')::int = 0,
  'la clínica B solo ve lo suyo (su pago aceptó su presupuesto)');

-- Solo lectura: leer el tablero no escribe auditoría.
select set_config('od.n_audit', (select count(*) from public.audit_logs where tenant_id = pg_temp.v('a'))::text, true);
select pg_temp.dash('owner_a', 'year');
select pg_temp.dash('reception_a', 'week');
select pg_temp.assert_true(
  (select count(*) from public.audit_logs where tenant_id = pg_temp.v('a')) = current_setting('od.n_audit')::int,
  'leer el tablero no deja registros');

select 'tablero del dueño: todas las pruebas pasaron' as resultado;
rollback;
