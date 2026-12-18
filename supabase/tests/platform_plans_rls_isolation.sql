-- =============================================================================
-- PRUEBAS · 20261216000100_platform_plans (planes, prueba y panel de la plataforma, M15-A)
-- Local: `npm run test:db`. Dev: `npx supabase db query --remote --yes -f <este archivo>`.
-- Actores: owner_a, reception_a, doctor_a, doctor2_a, owner_b y super (más recep_b,
-- que acepta una invitación). Termina en ROLLBACK.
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
    when 'owner_a' then 'f1' when 'reception_a' then 'f2' when 'doctor_a' then 'f3' when 'doctor2_a' then 'f4'
    when 'owner_b' then 'f5' when 'super' then 'f6' when 'recep_b' then 'f7' end)::uuid;
$$;

create function pg_temp.login_as(k text) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid(k), 'role', 'authenticated', 'email', k || '.m15@example.test')::text, true);
end $$;

create function pg_temp.logout() returns void language plpgsql as $$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
end $$;

create function pg_temp.v(k text) returns uuid language sql stable as $$ select current_setting('m15.' || k)::uuid $$;

create function pg_temp.bad(k text, p_sql text, p_state text, p_msg text) returns void language plpgsql as $$
begin
  perform pg_temp.login_as(k);
  perform pg_temp.expect_error(p_sql, p_state, p_msg);
  perform pg_temp.logout();
end $$;

create function pg_temp.usage(k text, t text) returns jsonb language plpgsql as $$
declare j jsonb;
begin
  perform pg_temp.login_as(k);
  j := public.plan_usage(pg_temp.v(t));
  perform pg_temp.logout();
  return j;
end $$;

-- ---------------------------------------------------------------- entorno ----
select pg_temp.assert_true(
  (select bool_and(not has_function_privilege('anon', f, 'EXECUTE') and has_function_privilege('authenticated', f, 'EXECUTE'))
   from unnest(array[
     'public.plan_usage(uuid)', 'public.set_member_attends(uuid,boolean)', 'public.platform_overview()',
     'public.platform_tenants(text,text,integer,integer)',
     'public.platform_update_plan(uuid,public.tenant_kind,integer,integer,text)',
     'public.platform_set_trial(uuid,timestamptz,text)']) f),
  'las funciones nuevas son solo para authenticated');
select pg_temp.assert_true(
  not has_function_privilege('authenticated', 'private.check_plan_room(uuid,text,uuid,uuid,text)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'private.plan_used(uuid,text,uuid,uuid,text)', 'EXECUTE'),
  'los helpers del plan no se ejecutan desde la app');

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
select '00000000-0000-0000-0000-000000000000', pg_temp.uid(k), 'authenticated', 'authenticated', k || '.m15@example.test', '', now(),
  '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''
from unnest(array['owner_a', 'reception_a', 'doctor_a', 'doctor2_a', 'owner_b', 'super', 'recep_b']) as k;
insert into private.platform_admins (user_id, note) values (pg_temp.uid('super'), 'prueba M15-A');

select pg_temp.login_as('owner_a');
select set_config('m15.a', (public.create_tenant('Clínica Plan A', 'clinic', 'm15-test-a')).id::text, true);
select pg_temp.login_as('owner_b');
select set_config('m15.b', (public.create_tenant('Consultorio Plan B', 'independent', 'm15-test-b')).id::text, true);
select pg_temp.logout();

select pg_temp.assert_true(
  (select bool_and(trial_ends_at between now() + interval '29 days 23 hours' and now() + interval '30 days 1 hour'
                   and extra_doctors = 0 and extra_branches = 0)
   from public.tenants where id in (pg_temp.v('a'), pg_temp.v('b'))),
  'una clínica nueva empieza con 30 días de prueba y sin extras');
select pg_temp.assert_true(
  (select bool_and(attends) from public.memberships where tenant_id in (pg_temp.v('a'), pg_temp.v('b')) and role = 'owner'),
  'la dueña o el dueño empieza como «atiende pacientes»');

insert into public.memberships (tenant_id, user_id, role) values
  (pg_temp.v('a'), pg_temp.uid('reception_a'), 'reception'),
  (pg_temp.v('a'), pg_temp.uid('doctor_a'), 'doctor'),
  (pg_temp.v('a'), pg_temp.uid('doctor2_a'), 'doctor_collab');

-- --------------------------------------------------- doctores de la Clínica ---
select pg_temp.assert_true(
  (select pg_temp.usage('doctor_a', 'a') -> 'doctors' = '{"used": 3, "limit": 5}'::jsonb),
  'la dueña, el doctor y el colaborador ocupan 3 de 5');
select pg_temp.login_as('owner_a');
select set_config('m15.off1', (public.create_doctor(pg_temp.v('a'), 'Doctor Sin Acceso Uno')).id::text, true);
select public.create_doctor(pg_temp.v('a'), 'Doctor Sin Acceso Dos');
select pg_temp.logout();
select pg_temp.bad('owner_a', format($$select public.create_doctor(%L, 'Doctor Seis')$$, pg_temp.v('a')),
  'DL001', 'el sexto doctor de la Clínica no entra');
select pg_temp.bad('owner_a', format($$select public.create_invitation(%L, 'nuevo.doc@example.test', 'doctor')$$, pg_temp.v('a')),
  'DL001', 'tampoco se invita a un sexto doctor');
select pg_temp.bad('owner_a', format($$select public.update_member_role(%L, 'doctor')$$,
  (select id from public.memberships where tenant_id = pg_temp.v('a') and user_id = pg_temp.uid('reception_a'))),
  'DL001', 'ni se cambia a recepción por doctor');

-- «Atiendo pacientes».
select pg_temp.bad('reception_a', format($$select public.set_member_attends(%L, false)$$,
  (select id from public.memberships where tenant_id = pg_temp.v('a') and role = 'owner')),
  '42501', 'recepción no cambia «atiende pacientes»');
select pg_temp.bad('owner_a', format($$select public.set_member_attends(%L, true)$$, pg_temp.v('off1')),
  '22023', '«atiende» es solo para la dueña o la administración');
select pg_temp.login_as('owner_a');
select public.set_member_attends((select id from public.memberships where tenant_id = pg_temp.v('a') and role = 'owner'), false);
select public.create_invitation(pg_temp.v('a'), 'nuevo.doc@example.test', 'doctor');
select pg_temp.logout();
select pg_temp.bad('owner_a', format($$select public.set_member_attends(%L, true)$$,
  (select id from public.memberships where tenant_id = pg_temp.v('a') and role = 'owner')),
  'DL001', 'la invitación pendiente aparta el lugar: la dueña ya no cabe como doctora');
select pg_temp.assert_true(
  (select count(*) = 1 from public.audit_logs where tenant_id = pg_temp.v('a') and action = 'membership.attends_set'
     and details = '{"attends": false}'::jsonb),
  '«atiende» queda en la auditoría');

-- Archivar libera el lugar.
select pg_temp.login_as('owner_a');
select public.revoke_member(pg_temp.v('off1'));
select public.create_doctor(pg_temp.v('a'), 'Doctor Reemplazo');
select pg_temp.logout();

-- Equipo ilimitado en la Clínica; pasantes hasta 3.
select pg_temp.login_as('owner_a');
select public.create_invitation(pg_temp.v('a'), 'recep2@example.test', 'reception');
select public.create_invitation(pg_temp.v('a'), 'admin2@example.test', 'admin');
select public.create_doctor(pg_temp.v('a'), 'Pasante Uno', 'doctor_intern');
select public.create_doctor(pg_temp.v('a'), 'Pasante Dos', 'doctor_intern');
select public.create_invitation(pg_temp.v('a'), 'pasante3@example.test', 'doctor_intern');
select pg_temp.logout();
select pg_temp.bad('owner_a', format($$select public.create_doctor(%L, 'Pasante Cuatro', 'doctor_intern')$$, pg_temp.v('a')),
  'DL001', 'el cuarto pasante no entra');

-- Sucursales: 1 incluida.
select pg_temp.bad('owner_a', format($$select public.create_branch(%L, 'Sucursal Dos')$$, pg_temp.v('a')),
  'DL001', 'la Clínica incluye 1 sucursal');

-- Sillones: tope interno de 15 por sucursal.
insert into public.chairs (tenant_id, branch_id, name)
select pg_temp.v('a'), (select id from public.branches where tenant_id = pg_temp.v('a') limit 1), 'S' || g
from generate_series(1, 15 - (select count(*)::int from public.chairs where tenant_id = pg_temp.v('a'))) g;
select pg_temp.expect_error(
  format($$insert into public.chairs (tenant_id, branch_id, name) values (%L, %L, 'S16')$$,
    pg_temp.v('a'), (select id from public.branches where tenant_id = pg_temp.v('a') limit 1)),
  'DL001', 'el sillón 16 de una sucursal no entra');

-- --------------------------------------------------------- Consultorio B -----
select pg_temp.login_as('owner_b');
select public.create_doctor(pg_temp.v('b'), 'Doctor B Uno');
select public.create_invitation(pg_temp.v('b'), 'recep_b.m15@example.test', 'reception');
select pg_temp.logout();
select pg_temp.bad('owner_b', format($$select public.create_doctor(%L, 'Doctor B Dos')$$, pg_temp.v('b')),
  'DL001', 'el Consultorio incluye 2 doctores');
select pg_temp.bad('owner_b', format($$select public.create_invitation(%L, 'admin_b@example.test', 'admin')$$, pg_temp.v('b')),
  'DL001', 'el Consultorio incluye 1 cuenta de equipo (la invitación pendiente cuenta)');
select pg_temp.bad('owner_b', format($$select public.create_branch(%L, 'Otra')$$, pg_temp.v('b')),
  'DL001', 'el Consultorio no agrega sucursales');
-- Quien fue invitada acepta aunque el lugar esté «lleno» (es su propio lugar).
select pg_temp.login_as('recep_b');
select pg_temp.assert_true(public.accept_my_invitations() = 1, 'la recepción invitada acepta su lugar');
select pg_temp.logout();
select pg_temp.assert_true(
  (select pg_temp.usage('owner_b', 'b') -> 'staff' = '{"used": 1, "limit": 1}'::jsonb),
  'aceptar no cuenta doble');

-- --------------------------------------------------------- uso del plan ------
select pg_temp.bad('owner_b', format($$select public.plan_usage(%L)$$, pg_temp.v('a')),
  'P0002', 'otra clínica no ve el uso del plan');
select pg_temp.assert_true(
  (select j -> 'branches' = '{"used": 1, "limit": 1}'::jsonb and j ->> 'kind' = 'clinic' and j -> 'staff' -> 'limit' = 'null'::jsonb
   from pg_temp.usage('reception_a', 'a') j),
  'el equipo ve el uso de su plan');
select pg_temp.bad('owner_a', format($$update public.tenants set extra_doctors = 10 where id = %L$$, pg_temp.v('a')),
  '42501', 'la clínica no se sube los extras sola');

-- ------------------------------------------------------- prueba vencida ------
update public.tenants set trial_ends_at = now() - interval '1 minute' where id = pg_temp.v('a');
select pg_temp.bad('owner_a', format($$select public.create_patient(%L, 'Paciente Ficticio Plan', 'papel')$$, pg_temp.v('a')),
  '42501', 'con la prueba vencida la clínica queda en solo lectura');
select pg_temp.login_as('doctor_a');
select pg_temp.assert_true((select count(*) = 1 from public.tenants where id = pg_temp.v('a')), 'con la prueba vencida aún puede leer');
select pg_temp.logout();

-- ------------------------------------------------------------ plataforma -----
select pg_temp.bad(k, 'select public.platform_overview()', '42501', k || ' no ve el panel de la plataforma')
from unnest(array['owner_a', 'reception_a', 'doctor_a', 'doctor2_a', 'owner_b']) k;
select pg_temp.bad(k, $$select public.platform_tenants('m15-test')$$, '42501', k || ' no lista clínicas')
from unnest(array['owner_a', 'owner_b']) k;
select pg_temp.bad('owner_a', format($$select public.platform_set_trial(%L, null, 'Me activo sola')$$, pg_temp.v('a')),
  '42501', 'la clínica no se activa sola');
select pg_temp.bad('owner_b', format($$select public.platform_update_plan(%L, 'clinic', 9, 9, 'Me subo el plan')$$, pg_temp.v('b')),
  '42501', 'la clínica no se cambia el plan');

select pg_temp.login_as('super');
select pg_temp.assert_true(
  (select (j ->> 'db_bytes')::bigint > 0 and (j ->> 'tenants')::int >= 2 and jsonb_array_length(j -> 'weeks') = 8
          and (j ->> 'trial_expired')::int >= 1
   from public.platform_overview() j),
  'el resumen trae tamaño de la base, clínicas y 8 semanas');
select pg_temp.assert_true(
  (select (j ->> 'total')::int = 2
          and (select r -> 'doctors' = '{"used": 5, "limit": 5}'::jsonb and r ->> 'owner_email' = 'owner_a.m15@example.test'
                 and r ->> 'display_name' = 'Clínica Plan A'
               from jsonb_array_elements(j -> 'rows') r where r ->> 'slug' = 'm15-test-a')
          and (select r -> 'staff' = '{"used": 1, "limit": 1}'::jsonb
               from jsonb_array_elements(j -> 'rows') r where r ->> 'slug' = 'm15-test-b')
          and (select bool_and(k in ('id', 'display_name', 'slug', 'kind', 'status', 'trial_ends_at', 'created_at',
                 'extra_doctors', 'extra_branches', 'owner_name', 'owner_email', 'referred_by', 'doctors', 'staff', 'interns', 'branches',
                 'users', 'patients', 'appointments_30d', 'storage_bytes', 'last_activity'))
               from jsonb_object_keys(j -> 'rows' -> 0) k)
   from public.platform_tenants('m15-test') j),
  'la lista trae plan y conteos, sin datos clínicos');
select pg_temp.assert_true(
  (select (j ->> 'total')::int = 1 and j -> 'rows' -> 0 ->> 'slug' = 'm15-test-a'
   from public.platform_tenants('m15-test', 'expired') j),
  'filtra las de prueba vencida');
select pg_temp.expect_error($$select public.platform_tenants('', 'todas')$$, '22023', 'filtro desconocido');

select pg_temp.expect_error(format($$select public.platform_set_trial(%L, null, 'ok')$$, pg_temp.v('a')),
  '22023', 'activar pide un motivo');
select pg_temp.expect_error(format($$select public.platform_set_trial(%L, now() - interval '1 day', 'Fecha pasada')$$, pg_temp.v('a')),
  '22023', 'no se extiende a una fecha pasada');
select public.platform_set_trial(pg_temp.v('a'), now() + interval '15 days', 'Extensión de prueba');
select public.platform_set_trial(pg_temp.v('a'), null, 'Pagó el plan anual');
select pg_temp.logout();
select pg_temp.assert_true(
  (select trial_ends_at is null from public.tenants where id = pg_temp.v('a')),
  'activada: sin fecha de fin de prueba');
select pg_temp.login_as('owner_a');
select public.create_patient(pg_temp.v('a'), 'Paciente Ficticio Plan', 'papel');
select pg_temp.logout();

select pg_temp.login_as('super');
select pg_temp.expect_error(format($$select public.platform_update_plan(%L, 'independent', 3, 0, 'Bajar de plan')$$, pg_temp.v('a')),
  'DL001', 'no deja bajar a Consultorio si usa más doctores');
select pg_temp.expect_error(format($$select public.platform_update_plan(%L, 'independent', 4, 0, 'Demasiados')$$, pg_temp.v('b')),
  '22023', 'el Consultorio admite hasta 3 doctores extra');
select pg_temp.expect_error(format($$select public.platform_update_plan(%L, 'independent', 0, 1, 'Sucursal')$$, pg_temp.v('b')),
  '22023', 'el Consultorio no tiene sucursales extra');
select public.platform_update_plan(pg_temp.v('a'), 'clinic', 1, 1, 'Pidió un doctor y una sucursal');
select pg_temp.logout();
select pg_temp.login_as('owner_a');
select public.create_branch(pg_temp.v('a'), 'Sucursal Dos');
select public.create_doctor(pg_temp.v('a'), 'Doctor Seis');
select pg_temp.logout();
select pg_temp.assert_true(
  (select count(*) = 1 from public.audit_logs where tenant_id = pg_temp.v('a') and action = 'tenant.plan_changed'
     and details ->> 'new_extra_doctors' = '1' and details ->> 'reason' = 'Pidió un doctor y una sucursal')
  and (select count(*) = 2 from public.audit_logs where tenant_id = pg_temp.v('a') and action = 'tenant.trial_changed'),
  'los cambios de la plataforma quedan en la auditoría con su motivo');

select 'planes y plataforma: todas las pruebas pasaron' as resultado;

rollback;
