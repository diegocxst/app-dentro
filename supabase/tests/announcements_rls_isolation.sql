-- =============================================================================
-- PRUEBAS · 20261217000100_announcements (anuncios, M15-B3)
-- Local: `npm run test:db`. Dev: `npx supabase db query --remote --yes -f <este archivo>`.
-- Actores: owner_a, reception_a, doctor_a, doctor2_a (administración), owner_b y super.
-- Termina en ROLLBACK. Todo se acota a las clínicas de prueba y a los anuncios con
-- título «M15A …» (en remoto puede haber anuncios reales de la plataforma).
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
    when 'owner_b' then 'e5' when 'super' then 'e6' end)::uuid;
$$;

create function pg_temp.login_as(k text) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid(k), 'role', 'authenticated', 'email', k || '.m15a@example.test')::text, true);
end $$;

create function pg_temp.logout() returns void language plpgsql as $$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
end $$;

create function pg_temp.v(k text) returns uuid language sql stable as $$ select current_setting('m15a.' || k)::uuid $$;

create function pg_temp.bad(k text, p_sql text, p_state text, p_msg text) returns void language plpgsql as $$
begin
  perform pg_temp.login_as(k);
  perform pg_temp.expect_error(p_sql, p_state, p_msg);
  perform pg_temp.logout();
end $$;

create function pg_temp.as_json(k text, p_sql text) returns jsonb language plpgsql as $$
declare j jsonb;
begin
  perform pg_temp.login_as(k);
  execute p_sql into j;
  perform pg_temp.logout();
  return j;
end $$;

create function pg_temp.run(k text, p_sql text) returns void language plpgsql as $$
begin
  perform pg_temp.login_as(k);
  execute p_sql;
  perform pg_temp.logout();
end $$;

-- Títulos de prueba que ve una persona en una clínica, ordenados («a1,p_all»).
create function pg_temp.seen(k text, t text, p_scope text default 'active') returns text language sql as $$
  select coalesce(string_agg(substr(i ->> 'title', 6), ',' order by substr(i ->> 'title', 6)), '')
  from jsonb_array_elements(pg_temp.as_json(k, format('select public.list_announcements(%L, %L, 100)', pg_temp.v(t), p_scope)) -> 'items') i
  where i ->> 'title' like 'M15A %';
$$;

-- Avisos de anuncios de prueba sin abrir en la campana (pasa por list_notifications).
create function pg_temp.bell(k text, t text) returns text language sql as $$
  select coalesce(string_agg(substr(i ->> 'announcement_title', 6), ',' order by substr(i ->> 'announcement_title', 6)), '')
  from jsonb_array_elements(pg_temp.as_json(k, format('select public.list_notifications(%L, %L, 100)', pg_temp.v(t), 'recent')) -> 'items') i
  where i ->> 'kind' = 'announcement' and i ->> 'opened_at' is null and i ->> 'announcement_title' like 'M15A %';
$$;

create function pg_temp.new_clinic(k text, t text, p_title text) returns void language plpgsql as $$
begin
  perform set_config('m15a.' || substr(p_title, 6),
    (pg_temp.as_json(k, format($q$select public.create_announcement(%L, %L, 'Texto de prueba.')$q$, pg_temp.v(t), p_title)) ->> 'id'), true);
end $$;

create function pg_temp.new_platform(p_tenant uuid, p_audience text, p_title text) returns void language plpgsql as $$
begin
  perform set_config('m15a.' || substr(p_title, 6),
    (pg_temp.as_json('super', format($q$select public.platform_create_announcement(%L, %L, %L, 'Texto de la plataforma.')$q$,
      p_tenant, p_audience, p_title)) ->> 'id'), true);
end $$;

-- ---------------------------------------------------------------- entorno ----
select pg_temp.assert_true(
  (select bool_and(not has_function_privilege('anon', f, 'EXECUTE') and has_function_privilege('authenticated', f, 'EXECUTE'))
   from unnest(array[
     'public.create_announcement(uuid,text,text,text,date)', 'public.update_announcement(uuid,text,text,text,date)',
     'public.archive_announcement(uuid)', 'public.list_announcements(uuid,text,integer,integer)',
     'public.get_announcement(uuid,uuid)', 'public.read_announcement(uuid,uuid)',
     'public.platform_create_announcement(uuid,text,text,text,text,date)',
     'public.platform_update_announcement(uuid,text,text,text,date)', 'public.platform_archive_announcement(uuid)',
     'public.platform_announcements(text,integer,integer)']) f),
  'las funciones nuevas son solo para authenticated');
select pg_temp.assert_true(
  not has_function_privilege('authenticated', 'private.can_see_announcement(public.announcements,uuid)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'private.require_clinic_announcement(uuid,boolean)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'private.ensure_announcement_notifications(uuid,uuid)', 'EXECUTE')
  and not has_table_privilege('authenticated', 'public.announcements', 'INSERT')
  and not has_table_privilege('authenticated', 'public.announcements', 'UPDATE')
  and not has_table_privilege('authenticated', 'public.announcement_reads', 'INSERT'),
  'los anuncios solo se escriben por RPC');

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
select '00000000-0000-0000-0000-000000000000', pg_temp.uid(k), 'authenticated', 'authenticated', k || '.m15a@example.test', '', now(),
  '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''
from unnest(array['owner_a', 'reception_a', 'doctor_a', 'doctor2_a', 'owner_b', 'super']) as k;
insert into private.platform_admins (user_id, note) values (pg_temp.uid('super'), 'prueba M15-B3');

select pg_temp.login_as('owner_a');
select set_config('m15a.a', (public.create_tenant('Clínica Anuncios A', 'clinic', 'm15a-test-a')).id::text, true);
select pg_temp.login_as('owner_b');
select set_config('m15a.b', (public.create_tenant('Consultorio Anuncios B', 'independent', 'm15a-test-b')).id::text, true);
select pg_temp.logout();
-- Las membresías se crean «antes» para que reciban los avisos de lo que se publique.
update public.memberships set created_at = now() - interval '1 minute' where tenant_id in (pg_temp.v('a'), pg_temp.v('b'));
insert into public.memberships (tenant_id, user_id, role, created_at) values
  (pg_temp.v('a'), pg_temp.uid('reception_a'), 'reception', now() - interval '1 minute'),
  (pg_temp.v('a'), pg_temp.uid('doctor_a'), 'doctor', now() - interval '1 minute'),
  (pg_temp.v('a'), pg_temp.uid('doctor2_a'), 'admin', now() - interval '1 minute');

-- ---------------------------------------------------------------- publicar ----
select pg_temp.new_clinic('owner_a', 'a', 'M15A a1');
select pg_temp.new_clinic('doctor2_a', 'a', 'M15A a2');
select pg_temp.bad('reception_a', format($$select public.create_announcement(%L, 'M15A no', 'Hola')$$, pg_temp.v('a')),
  '42501', 'recepción no publica');
select pg_temp.bad('doctor_a', format($$select public.create_announcement(%L, 'M15A no', 'Hola')$$, pg_temp.v('a')),
  '42501', 'un doctor no publica');
select pg_temp.bad('owner_b', format($$select public.create_announcement(%L, 'M15A no', 'Hola')$$, pg_temp.v('a')),
  '42501', 'no se publica en otra clínica');
select pg_temp.bad('owner_a', format($$select public.create_announcement(%L, 'Ok', 'Hola')$$, pg_temp.v('a')),
  '22023', 'el título pide al menos 3 letras');
select pg_temp.bad('owner_a', format($$select public.create_announcement(%L, 'M15A no', '  ')$$, pg_temp.v('a')),
  '22023', 'el texto no va vacío');
select pg_temp.bad('owner_a', format($$select public.create_announcement(%L, 'M15A no', 'Hola', 'javascript:alert(1)')$$, pg_temp.v('a')),
  '22023', 'el enlace es https:// o una ruta de la app');
select pg_temp.bad('owner_a', format($$select public.create_announcement(%L, 'M15A no', 'Hola', null, current_date - 2)$$, pg_temp.v('a')),
  '22023', 'la fecha de fin no es pasada');
select pg_temp.assert_true(
  (pg_temp.as_json('owner_a', format($$select public.get_announcement(%L, %L)$$, pg_temp.v('a'), pg_temp.v('a1'))) ->> 'link_url') is null,
  'sin enlace queda vacío');

-- ------------------------------------------------------------ plataforma -----
select pg_temp.bad('owner_a', format($$select public.platform_create_announcement(null, 'team', 'M15A no', 'Hola')$$),
  '42501', 'la clínica no publica como plataforma');
select pg_temp.bad('super', $$select public.platform_create_announcement(null, 'todos', 'M15A no', 'Hola')$$,
  '22023', 'solo team o management');
select pg_temp.new_platform(null, 'team', 'M15A p_all');
select pg_temp.new_platform(null, 'management', 'M15A p_mgmt');
select pg_temp.new_platform(pg_temp.v('a'), 'team', 'M15A p_a');
select pg_temp.new_platform(pg_temp.v('b'), 'team', 'M15A p_b');

-- ------------------------------------------------------------- quién ve -------
select pg_temp.assert_true(pg_temp.seen('reception_a', 'a') = 'a1,a2,p_a,p_all', 'recepción ve los de su clínica y los de la plataforma para todo el equipo');
select pg_temp.assert_true(pg_temp.seen('doctor_a', 'a') = 'a1,a2,p_a,p_all', 'el doctor también');
select pg_temp.assert_true(pg_temp.seen('owner_a', 'a') = 'a1,a2,p_a,p_all,p_mgmt', 'la gerencia además ve los de gerencia');
select pg_temp.assert_true(pg_temp.seen('owner_b', 'b') = 'p_all,p_b,p_mgmt', 'la otra clínica no ve los de A');
select pg_temp.bad('owner_b', format($$select public.list_announcements(%L)$$, pg_temp.v('a')), '42501', 'ni lista los de A');
select pg_temp.bad('owner_b', format($$select public.get_announcement(%L, %L)$$, pg_temp.v('b'), pg_temp.v('a1')), 'P0002', 'ni abre uno de A desde B');
select pg_temp.bad('reception_a', format($$select public.get_announcement(%L, %L)$$, pg_temp.v('a'), pg_temp.v('p_mgmt')), 'P0002', 'recepción no abre los de gerencia');
select pg_temp.bad('super', format($$select public.list_announcements(%L)$$, pg_temp.v('a')), '42501', 'el superadmin no lista los de una clínica');
select pg_temp.login_as('owner_b');
select pg_temp.assert_true((select count(*) = 0 from public.announcements where tenant_id = pg_temp.v('a')), 'RLS: otra clínica no lee los de A');
select pg_temp.login_as('reception_a');
select pg_temp.assert_true((select count(*) = 4 from public.announcements where title like 'M15A %' and (tenant_id = pg_temp.v('a') or tenant_id is null))
  and (select count(*) = 0 from public.announcements where id = pg_temp.v('p_mgmt')), 'RLS: recepción lee a1, a2, p_a y p_all, no p_mgmt');
select pg_temp.login_as('super');
select pg_temp.assert_true((select count(*) = 0 from public.announcements where tenant_id = pg_temp.v('a') and not from_platform),
  'RLS: el superadmin no lee los anuncios de las clínicas');
select pg_temp.logout();

-- ---------------------------------------------------------------- campana ----
select pg_temp.assert_true(pg_temp.bell('reception_a', 'a') = 'a1,a2,p_a,p_all', 'la campana avisa de cada anuncio');
select pg_temp.assert_true(pg_temp.bell('owner_a', 'a') = 'a2,p_a,p_all,p_mgmt', 'nunca a quien lo publicó');
select pg_temp.assert_true(pg_temp.bell('owner_b', 'b') = 'p_all,p_b,p_mgmt', 'la otra clínica solo los suyos');
select pg_temp.assert_true(pg_temp.bell('reception_a', 'a') = 'a1,a2,p_a,p_all'
  and (select count(*) = 4 from public.notifications n join public.memberships m on m.id = n.recipient
       where n.tenant_id = pg_temp.v('a') and m.user_id = pg_temp.uid('reception_a') and n.kind = 'announcement'),
  'un solo aviso por anuncio aunque se consulte varias veces');

-- Quien entra después no recibe avisos de lo ya publicado (sí lo ve en la página).
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
values ('00000000-0000-0000-0000-000000000000', '00000000-0000-4000-8000-0000000000e7', 'authenticated', 'authenticated', 'late.m15a@example.test', '', now(),
  '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '');
insert into public.memberships (tenant_id, user_id, role, created_at) values (pg_temp.v('a'), '00000000-0000-4000-8000-0000000000e7', 'reception', now() + interval '1 second');
select set_config('role', 'authenticated', true);
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000e7', 'role', 'authenticated')::text, true);
select pg_temp.assert_true(
  (select count(*) = 0 from jsonb_array_elements(public.list_notifications(pg_temp.v('a'), 'recent', 100) -> 'items') i where i ->> 'kind' = 'announcement')
  and (public.list_announcements(pg_temp.v('a')) ->> 'total')::int >= 4,
  'quien entra después ve los anuncios pero sin aviso');
select pg_temp.logout();

-- ------------------------------------------------------------------ leer -----
select pg_temp.assert_true(
  (pg_temp.as_json('reception_a', format($$select public.get_announcement(%L, %L)$$, pg_temp.v('a'), pg_temp.v('a1'))) ->> 'read')::boolean = false,
  'aún sin leer');
select pg_temp.run('reception_a', format($$select public.read_announcement(%L, %L)$$, pg_temp.v('a'), pg_temp.v('a1')));
select pg_temp.run('reception_a', format($$select public.read_announcement(%L, %L)$$, pg_temp.v('a'), pg_temp.v('a1')));
select pg_temp.assert_true(pg_temp.seen('reception_a', 'a', 'unread') = 'a2,p_a,p_all', 'leído deja de estar en los no leídos');
select pg_temp.assert_true(pg_temp.bell('reception_a', 'a') = 'a2,p_a,p_all', 'y abre su aviso en la campana');
select pg_temp.assert_true(pg_temp.seen('doctor_a', 'a', 'unread') = 'a1,a2,p_a,p_all', 'leído es por persona');
select pg_temp.bad('reception_a', format($$select public.read_announcement(%L, %L)$$, pg_temp.v('a'), pg_temp.v('p_b')), 'P0002', 'no se lee uno de otra clínica');
select pg_temp.bad('reception_a', format($$select public.read_announcement(%L, %L)$$, pg_temp.v('a'), pg_temp.v('p_mgmt')), 'P0002', 'ni uno de gerencia');
select pg_temp.login_as('owner_b');
select pg_temp.assert_true((select count(*) = 0 from public.announcement_reads where tenant_id = pg_temp.v('a')), 'RLS: otra clínica no ve las lecturas');
select pg_temp.logout();
select pg_temp.assert_true(
  (pg_temp.as_json('owner_a', format($$select public.get_announcement(%L, %L)$$, pg_temp.v('a'), pg_temp.v('a1'))) ->> 'reads')::int = 1
  and (pg_temp.as_json('reception_a', format($$select public.get_announcement(%L, %L)$$, pg_temp.v('a'), pg_temp.v('a1'))) ->> 'reads') is null,
  'la gerencia ve cuántos lo leyeron; recepción no');

-- -------------------------------------------------------- editar y archivar --
select pg_temp.bad('doctor2_a', format($$select public.update_announcement(%L, 'M15A a1', 'Cambio')$$, pg_temp.v('a1')),
  '42501', 'la administración no edita el anuncio de la dueña');
select pg_temp.bad('reception_a', format($$select public.update_announcement(%L, 'M15A a1', 'Cambio')$$, pg_temp.v('a1')),
  '42501', 'recepción no edita');
select pg_temp.bad('owner_b', format($$select public.update_announcement(%L, 'M15A a1', 'Cambio')$$, pg_temp.v('a1')),
  'P0002', 'otra clínica ni lo encuentra');
select pg_temp.bad('owner_a', format($$select public.update_announcement(%L, 'M15A p_a', 'Cambio')$$, pg_temp.v('p_a')),
  '42501', 'nadie de la clínica edita los de la plataforma');
select pg_temp.bad('owner_a', format($$select public.archive_announcement(%L)$$, pg_temp.v('p_a')),
  '42501', 'ni los archiva');
select pg_temp.run('owner_a', format($$select public.update_announcement(%L, 'M15A a1', 'Texto nuevo.', 'https://dentro.mx', current_date + 7)$$, pg_temp.v('a1')));
select pg_temp.assert_true(
  (select body = 'Texto nuevo.' and link_url = 'https://dentro.mx' and ends_on is not null from public.announcements where id = pg_temp.v('a1')),
  'quien lo publicó lo edita');
select pg_temp.bad('doctor2_a', format($$select public.archive_announcement(%L)$$, pg_temp.v('a1')),
  '42501', 'la administración no archiva los de otros');
select pg_temp.run('owner_a', format($$select public.archive_announcement(%L)$$, pg_temp.v('a2')));
select pg_temp.bad('doctor2_a', format($$select public.update_announcement(%L, 'M15A a2', 'Cambio')$$, pg_temp.v('a2')),
  '22023', 'archivado ya no se edita');
select pg_temp.assert_true(pg_temp.seen('reception_a', 'a') = 'a1,p_a,p_all', 'archivado deja de verse');
select pg_temp.assert_true(pg_temp.bell('reception_a', 'a') = 'p_a,p_all', 'y su aviso sale de la campana');
select pg_temp.bad('reception_a', format($$select public.get_announcement(%L, %L)$$, pg_temp.v('a'), pg_temp.v('a2')), 'P0002', 'recepción ya no lo abre');
select pg_temp.assert_true(pg_temp.seen('owner_a', 'a', 'past') = 'a2', 'la gerencia lo ve en los pasados');
select pg_temp.bad('reception_a', format($$select public.list_announcements(%L, 'past')$$, pg_temp.v('a')), '42501', 'recepción no ve los pasados');
select pg_temp.login_as('reception_a');
select pg_temp.assert_true((select count(*) = 0 from public.announcements where id = pg_temp.v('a2')), 'RLS: recepción no lee el archivado');
select pg_temp.logout();

-- Vencido: deja de verse desde el día siguiente a la fecha de fin.
update public.announcements set ends_on = current_date - 3 where id = pg_temp.v('a1');
select pg_temp.assert_true(pg_temp.seen('reception_a', 'a') = 'p_a,p_all', 'vencido deja de verse');
select pg_temp.assert_true(pg_temp.seen('owner_a', 'a', 'past') = 'a1,a2', 'y pasa a los pasados');

-- -------------------------------------------------- plataforma: administrar --
select pg_temp.bad('owner_a', $$select public.platform_announcements()$$, '42501', 'la clínica no ve la lista de la plataforma');
select pg_temp.assert_true(
  (select count(*) = 4 from jsonb_array_elements(pg_temp.as_json('super', $$select public.platform_announcements('active', 100)$$) -> 'items') i
   where i ->> 'title' like 'M15A %'),
  'la plataforma ve sus 4 anuncios');
select pg_temp.run('super', format($$select public.platform_update_announcement(%L, 'M15A p_mgmt', 'Nuevo texto.')$$, pg_temp.v('p_mgmt')));
select pg_temp.run('super', format($$select public.platform_archive_announcement(%L)$$, pg_temp.v('p_mgmt')));
select pg_temp.assert_true(pg_temp.seen('owner_a', 'a') = 'p_a,p_all', 'archivado por la plataforma deja de verse');
select pg_temp.bad('super', format($$select public.platform_archive_announcement(%L)$$, pg_temp.v('p_mgmt')), '22023', 'no se archiva dos veces');
select pg_temp.bad('super', format($$select public.platform_update_announcement(%L, 'M15A x', 'x')$$, pg_temp.v('a1')), 'P0002', 'la plataforma no edita los de una clínica');

-- ----------------------------------------------------------- auditoría -------
select pg_temp.assert_true(
  (select count(*) = 4 from public.audit_logs where tenant_id = pg_temp.v('a') and action in
     ('announcement.created', 'announcement.updated', 'announcement.archived') and details = '{}'::jsonb),
  'la auditoría registra sin contenido');

-- ------------------------------------------------------ solo lectura --------
update public.tenants set trial_ends_at = now() - interval '1 hour' where id = pg_temp.v('a');
select pg_temp.bad('owner_a', format($$select public.create_announcement(%L, 'M15A no', 'Hola')$$, pg_temp.v('a')),
  '42501', 'una clínica en solo lectura no publica');
select pg_temp.run('reception_a', format($$select public.read_announcement(%L, %L)$$, pg_temp.v('a'), pg_temp.v('p_all')));
select pg_temp.assert_true(pg_temp.seen('reception_a', 'a', 'unread') = 'p_a', 'pero sí lee');

select 'anuncios: todas las pruebas pasaron' as resultado;

rollback;
