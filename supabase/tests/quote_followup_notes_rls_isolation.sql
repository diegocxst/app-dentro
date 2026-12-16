-- =============================================================================
-- PRUEBAS · 20261215000200_quote_followup_notes (Seguimiento con nota, E5-B)
-- Local: `npm run test:db`. Dev: `npx supabase db query --remote --yes -f <este archivo>`.
-- Actores: owner_a, reception_a, doctor_a, doctor2_a, owner_b y super (más un pasante).
-- Termina en ROLLBACK. Todo se acota a la clínica de prueba.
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
    when 'owner_a' then 'f1' when 'reception_a' then 'f2' when 'doctor_a' then 'f3' when 'doctor2_a' then 'f4'
    when 'owner_b' then 'f5' when 'super' then 'f6' when 'intern_a' then 'f7' when 'admin_a' then 'f8' end)::uuid;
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

create function pg_temp.v(k text) returns uuid language sql stable as $$ select current_setting('qf.' || k)::uuid $$;


create function pg_temp.bad(k text, p_sql text, p_state text, p_msg text) returns void language plpgsql as $$
begin
  perform pg_temp.login_as(k);
  perform pg_temp.expect_error(p_sql, p_state, p_msg);
  perform pg_temp.logout();
end $$;
create function pg_temp.hist(k text, q text) returns jsonb language plpgsql as $$
declare j jsonb;
begin
  perform pg_temp.login_as(k);
  j := public.list_quote_followups(pg_temp.v(q));
  perform pg_temp.logout();
  return j;
end $$;
create function pg_temp.dash(k text) returns jsonb language plpgsql as $$
declare j jsonb;
begin
  perform pg_temp.login_as(k);
  j := public.owner_dashboard(pg_temp.v('a'), 'month');
  perform pg_temp.logout();
  return j;
end $$;

-- ---------------------------------------------------------------- entorno ----
select pg_temp.assert_true(
  not has_function_privilege('anon', 'public.mark_quote_followup(uuid,text)', 'EXECUTE')
  and has_function_privilege('authenticated', 'public.mark_quote_followup(uuid,text)', 'EXECUTE')
  and has_function_privilege('authenticated', 'public.mark_quote_followup(uuid)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.list_quote_followups(uuid)', 'EXECUTE')
  and has_function_privilege('authenticated', 'public.list_quote_followups(uuid)', 'EXECUTE')
  and (select provolatile = 's' from pg_proc where oid = 'public.list_quote_followups(uuid)'::regprocedure)
  and has_table_privilege('authenticated', 'public.quote_followups', 'SELECT')
  and not has_table_privilege('authenticated', 'public.quote_followups', 'INSERT')
  and not has_table_privilege('authenticated', 'public.quote_followups', 'UPDATE')
  and not has_table_privilege('authenticated', 'public.quote_followups', 'DELETE')
  and not has_table_privilege('anon', 'public.quote_followups', 'SELECT')
  and (select relrowsecurity from pg_class where oid = 'public.quote_followups'::regclass),
  'la app solo lee los seguimientos (con RLS) y escribe por RPC; la versión de un argumento sigue para app.dentro.mx');

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
select '00000000-0000-0000-0000-000000000000', pg_temp.uid(k), 'authenticated', 'authenticated', k || '.qf@example.test', '', now(),
  '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''
from unnest(array['owner_a', 'reception_a', 'doctor_a', 'doctor2_a', 'owner_b', 'super', 'intern_a']) as k;
insert into private.platform_admins (user_id, note) values (pg_temp.uid('super'), 'prueba seguimiento con nota');

select pg_temp.login_as('owner_a');
select set_config('qf.a', (public.create_tenant('Clínica Seguimiento A', 'clinic', 'qf-test-a')).id::text, true);
select pg_temp.login_as('owner_b');
select set_config('qf.b', (public.create_tenant('Clínica Seguimiento B', 'clinic', 'qf-test-b')).id::text, true);
select pg_temp.logout();
insert into public.memberships (tenant_id, user_id, role) values
  (pg_temp.v('a'), pg_temp.uid('reception_a'), 'reception'),
  (pg_temp.v('a'), pg_temp.uid('doctor_a'), 'doctor'),
  (pg_temp.v('a'), pg_temp.uid('doctor2_a'), 'doctor_collab'),
  (pg_temp.v('a'), pg_temp.uid('intern_a'), 'doctor_intern');
update public.profiles set full_name = 'Rita Recepción' where id = pg_temp.uid('reception_a');
select set_config('qf.d1', (select id::text from public.memberships where user_id = pg_temp.uid('doctor_a')), true);
select set_config('qf.in', (select id::text from public.memberships where user_id = pg_temp.uid('intern_a')), true);

select pg_temp.login_as('owner_a');
select set_config('qf.p1', (public.create_patient(pg_temp.v('a'), 'Laura Seguimiento', 'papel', p_primary_doctor => pg_temp.v('d1'))).id::text, true);
select set_config('qf.pi', (public.create_patient(pg_temp.v('a'), 'Paciente Pasante', 'papel', p_primary_doctor => pg_temp.v('in'))).id::text, true);
create function pg_temp.quote(p text, amount numeric, title text) returns uuid language sql as $$
  select (public.save_quote(null, pg_temp.v(p), null,
    jsonb_build_array(jsonb_build_object('concept', title, 'quantity', 1, 'unit_price', amount)), title, 0, 0)).id
$$;
select set_config('qf.q1', pg_temp.quote('p1', 1000, 'Ortodoncia')::text, true);
select set_config('qf.q2', pg_temp.quote('p1', 600, 'Resina')::text, true);
select set_config('qf.q3', pg_temp.quote('p1', 2000, 'Carillas')::text, true);
select set_config('qf.q4', pg_temp.quote('p1', 300, 'Limpieza')::text, true);
select set_config('qf.qi', pg_temp.quote('pi', 900, 'Limpieza')::text, true);
select public.set_quote_status(pg_temp.v(q), 'presentado') from unnest(array['q1', 'q2', 'q3', 'qi']) q;
select public.set_quote_status(pg_temp.v('q2'), 'en_duda');
select public.set_quote_status(pg_temp.v('q3'), 'aceptado');
select pg_temp.logout();

-- ------------------------------------------------------------ registrar ----
select pg_temp.login_as('reception_a');
select public.mark_quote_followup(pg_temp.v('q1'), '  Le llamé; lo va a pensar  ');
select pg_temp.logout();
select pg_temp.assert_true(
  (select count(*) from public.quote_followups where quote_id = pg_temp.v('q1')) = 1
  and (select note from public.quote_followups where quote_id = pg_temp.v('q1')) = 'Le llamé; lo va a pensar'
  and (select last_followup_at is not null from public.quotes where id = pg_temp.v('q1'))
  and (select count(*) from public.audit_logs where tenant_id = pg_temp.v('a') and action = 'quote.followup') = 1
  and not exists (select 1 from public.audit_logs where tenant_id = pg_temp.v('a') and details::text like '%pensar%'),
  'recepción registra el seguimiento con su nota (sin espacios de más); la auditoría no lleva la nota');

select pg_temp.login_as('doctor_a');
select public.mark_quote_followup(pg_temp.v('q2'), 'WhatsApp: pidió fotos del resultado');
select pg_temp.logout();
select pg_temp.assert_true(
  jsonb_array_length(pg_temp.hist('owner_a', 'q1')) = 1
  and pg_temp.hist('owner_a', 'q1') #>> '{0,note}' = 'Le llamé; lo va a pensar'
  and pg_temp.hist('owner_a', 'q1') #>> '{0,by}' = 'Rita Recepción'
  and pg_temp.hist('doctor_a', 'q2') #>> '{0,note}' = 'WhatsApp: pidió fotos del resultado',
  'el historial dice qué pasó y quién lo registró; el doctor ve los de su paciente');

select pg_temp.bad('owner_a', format($$select public.mark_quote_followup(%L, '')$$, pg_temp.v('q1')), '22023', 'la nota es obligatoria');
select pg_temp.bad('owner_a', format($$select public.mark_quote_followup(%L, '   ')$$, pg_temp.v('q1')), '22023', 'una nota en blanco no cuenta');
select pg_temp.bad('owner_a', format($$select public.mark_quote_followup(%L, null)$$, pg_temp.v('q1')), '22023', 'nota nula');
select pg_temp.bad('owner_a', format($$select public.mark_quote_followup(%L, %L)$$, pg_temp.v('q1'), repeat('a', 301)), '22023', 'nota de más de 300');
select pg_temp.bad('owner_a', format($$select public.mark_quote_followup(%L, 'Ya pagó')$$, pg_temp.v('q3')), '22023', 'solo presentados o en duda');
select pg_temp.bad('owner_a', format($$select public.mark_quote_followup(%L, 'Borrador')$$, pg_temp.v('q4')), '22023', 'un borrador no lleva seguimiento');
select pg_temp.bad('doctor2_a', format($$select public.mark_quote_followup(%L, 'Ajeno')$$, pg_temp.v('q1')), 'P0002', 'otro doctor no da seguimiento a pacientes ajenos');
select pg_temp.bad('intern_a', format($$select public.mark_quote_followup(%L, 'Pasante')$$, pg_temp.v('qi')), '42501', 'el pasante no escribe presupuestos');
select pg_temp.bad('owner_b', format($$select public.mark_quote_followup(%L, 'Otra clínica')$$, pg_temp.v('q1')), 'P0002', 'otra clínica no da seguimiento');
select pg_temp.bad('super', format($$select public.mark_quote_followup(%L, 'Super')$$, pg_temp.v('q1')), 'P0002', 'el superadmin no da seguimiento');
select pg_temp.assert_true((select count(*) from public.quote_followups where tenant_id = pg_temp.v('a')) = 2, 'los intentos rechazados no dejan seguimientos');

-- ------------------------------------------------------------- leer ----
select pg_temp.bad('doctor2_a', format($$select public.list_quote_followups(%L)$$, pg_temp.v('q1')), 'P0002', 'otro doctor no ve el historial');
select pg_temp.bad('intern_a', format($$select public.list_quote_followups(%L)$$, pg_temp.v('qi')), 'P0002', 'el pasante no ve presupuestos');
select pg_temp.bad('owner_b', format($$select public.list_quote_followups(%L)$$, pg_temp.v('q1')), 'P0002', 'otra clínica no ve el historial');
select pg_temp.bad('super', format($$select public.list_quote_followups(%L)$$, pg_temp.v('q1')), 'P0002', 'el superadmin no ve el historial');
select pg_temp.bad('owner_a', $$select public.list_quote_followups(gen_random_uuid())$$, 'P0002', 'presupuesto inexistente');

create function pg_temp.seen(k text) returns int language plpgsql as $$
declare n int;
begin
  perform pg_temp.login_as(k);
  select count(*) into n from public.quote_followups where tenant_id = pg_temp.v('a');
  perform pg_temp.logout();
  return n;
end $$;
select pg_temp.assert_true(
  pg_temp.seen('owner_a') = 2 and pg_temp.seen('reception_a') = 2 and pg_temp.seen('doctor_a') = 2
  and pg_temp.seen('doctor2_a') = 0 and pg_temp.seen('intern_a') = 0 and pg_temp.seen('owner_b') = 0 and pg_temp.seen('super') = 0,
  'RLS: como los presupuestos (ve al paciente y ve montos)');

-- No se edita ni se borra: ni la app ni el dueño de la base.
select pg_temp.bad('owner_a', format($$update public.quote_followups set note = 'x' where quote_id = %L$$, pg_temp.v('q1')), '42501', 'la app no edita seguimientos');
select pg_temp.bad('owner_a', format($$delete from public.quote_followups where quote_id = %L$$, pg_temp.v('q1')), '42501', 'la app no borra seguimientos');
select pg_temp.expect_error(format($$update public.quote_followups set note = 'x' where quote_id = %L$$, pg_temp.v('q1')), '42501', 'nadie edita un seguimiento');
select pg_temp.expect_error(format($$delete from public.quote_followups where quote_id = %L$$, pg_temp.v('q1')), '42501', 'nadie borra un seguimiento');

-- La versión de un argumento (app.dentro.mx) sigue funcionando y no crea historial.
select pg_temp.login_as('owner_a');
select public.mark_quote_followup(pg_temp.v('q1'));
select pg_temp.logout();
select pg_temp.assert_true((select count(*) from public.quote_followups where quote_id = pg_temp.v('q1')) = 1, 'la versión anterior solo actualiza la fecha');

-- --------------------------------------------- tablero: filas de tarjetas ----
select pg_temp.assert_true(
  (pg_temp.dash('owner_a') #>> '{stages,presented,count}')::int = 2
  and (pg_temp.dash('owner_a') #>> '{stages,in_doubt,count}')::int = 1
  and (pg_temp.dash('owner_a') #>> '{stages,accepted,count}')::int = 1
  and pg_temp.dash('owner_a') #>> '{stages,in_doubt,items,0,patient}' = 'Laura Seguimiento'
  and (pg_temp.dash('owner_a') #>> '{stages,accepted,items,0,quote_id}')::uuid = pg_temp.v('q3')
  and (pg_temp.dash('owner_a') #>> '{stages,accepted,items,0,total}')::numeric = 2000
  and pg_temp.dash('owner_a') #>> '{stages,accepted,items,0,status}' = 'aceptado'
  and jsonb_array_length(pg_temp.dash('owner_a') #> '{stages,presented,items}') = 2,
  'el tablero da presentados, en duda y aceptados del mes con sus tarjetas (sin borradores)');
select pg_temp.assert_true(pg_temp.dash('reception_a') -> 'stages' = 'null'::jsonb, 'recepción no recibe tarjetas con montos');

-- Más de 4: total completo y solo 4 tarjetas.
select pg_temp.login_as('owner_a');
select public.set_quote_status(pg_temp.quote('p1', 100 + n, 'Extra ' || n), 'presentado') from generate_series(1, 4) n;
select pg_temp.logout();
select pg_temp.assert_true(
  (pg_temp.dash('owner_a') #>> '{stages,presented,count}')::int = 6
  and jsonb_array_length(pg_temp.dash('owner_a') #> '{stages,presented,items}') = 4,
  'hasta 4 tarjetas por fila; el total cuenta todos');

select 'seguimiento con nota: todas las pruebas pasaron' as resultado;
rollback;
