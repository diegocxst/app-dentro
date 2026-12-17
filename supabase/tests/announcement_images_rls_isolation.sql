-- =============================================================================
-- PRUEBAS · 20261217000200_announcement_images (imagen de portada, M15-B3)
-- Local: `npm run test:db`. Dev: `npx supabase db query --remote --yes -f <este archivo>`.
-- Actores: owner_a, reception_a, doctor_a, doctor2_a (administración), owner_b y super.
-- Termina en ROLLBACK. Todo se acota a los anuncios y archivos de esta prueba.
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
    when 'owner_b' then 'f5' when 'super' then 'f6' end)::uuid;
$$;

create function pg_temp.login_as(k text) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid(k), 'role', 'authenticated', 'email', k || '.m15i@example.test')::text, true);
end $$;

create function pg_temp.logout() returns void language plpgsql as $$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
end $$;

create function pg_temp.v(k text) returns uuid language sql stable as $$ select current_setting('m15i.' || k)::uuid $$;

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
  perform set_config('m15i.' || substr(p_title, 6),
    (pg_temp.as_json(k, format($q$select public.create_announcement(%L, %L, 'Texto de prueba.')$q$, pg_temp.v(t), p_title)) ->> 'id'), true);
end $$;

create function pg_temp.new_platform(p_tenant uuid, p_audience text, p_title text) returns void language plpgsql as $$
begin
  perform set_config('m15i.' || substr(p_title, 6),
    (pg_temp.as_json('super', format($q$select public.platform_create_announcement(%L, %L, %L, 'Texto de la plataforma.')$q$,
      p_tenant, p_audience, p_title)) ->> 'id'), true);
end $$;


-- Ruta de imagen de un anuncio guardado en m15i.<k> (uuid fijo por número).
create function pg_temp.img(k text, n int) returns text language sql stable as $$
  select (case when a.from_platform then 'plataforma' else a.tenant_id::text end) || '/' || a.id || '/'
         || lpad(n::text, 8, '0') || '-0000-4000-8000-000000000000.webp'
  from public.announcements a where a.id = pg_temp.v(k);
$$;

create function pg_temp.put(k text, p_name text) returns void language plpgsql as $$
begin
  perform pg_temp.login_as(k);
  insert into storage.objects (bucket_id, name, owner, metadata)
  values ('announcement-images', p_name, pg_temp.uid(k), '{"mimetype":"image/webp","size":204800}');
  perform pg_temp.logout();
end $$;

create function pg_temp.sees(k text, p_name text) returns boolean language plpgsql as $$
declare n integer;
begin
  perform pg_temp.login_as(k);
  select count(*) into n from storage.objects where bucket_id = 'announcement-images' and name = p_name;
  perform pg_temp.logout();
  return n = 1;
end $$;

-- ---------------------------------------------------------------- entorno ----
select pg_temp.assert_true(
  not has_function_privilege('anon', 'public.set_announcement_image(uuid,text,text)', 'EXECUTE')
  and has_function_privilege('authenticated', 'public.set_announcement_image(uuid,text,text)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'private.can_edit_announcement(public.announcements)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'private.announcement_image_owner(text)', 'EXECUTE')
  and not has_table_privilege('authenticated', 'public.announcements', 'UPDATE'),
  'la imagen solo se liga por RPC');
select pg_temp.assert_true(
  (select not public and file_size_limit = 1048576 and allowed_mime_types = array['image/webp'] from storage.buckets where id = 'announcement-images'),
  'bucket privado, solo WebP de hasta 1 MB');

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
select '00000000-0000-0000-0000-000000000000', pg_temp.uid(k), 'authenticated', 'authenticated', k || '.m15i@example.test', '', now(),
  '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''
from unnest(array['owner_a', 'reception_a', 'doctor_a', 'doctor2_a', 'owner_b', 'super']) as k;
insert into private.platform_admins (user_id, note) values (pg_temp.uid('super'), 'prueba M15-B3 imagen');

select pg_temp.login_as('owner_a');
select set_config('m15i.a', (public.create_tenant('Clínica Imagen A', 'clinic', 'm15i-test-a')).id::text, true);
select pg_temp.login_as('owner_b');
select set_config('m15i.b', (public.create_tenant('Consultorio Imagen B', 'independent', 'm15i-test-b')).id::text, true);
select pg_temp.logout();
insert into public.memberships (tenant_id, user_id, role) values
  (pg_temp.v('a'), pg_temp.uid('reception_a'), 'reception'),
  (pg_temp.v('a'), pg_temp.uid('doctor_a'), 'doctor'),
  (pg_temp.v('a'), pg_temp.uid('doctor2_a'), 'admin');

select pg_temp.new_clinic('owner_a', 'a', 'M15I a1');
select pg_temp.new_clinic('doctor2_a', 'a', 'M15I a2');
select pg_temp.new_platform(null, 'team', 'M15I p_all');
select pg_temp.new_platform(null, 'management', 'M15I p_mgmt');

-- ---------------------------------------------------------------- subir ------
select pg_temp.put('owner_a', pg_temp.img('a1', 1));
select pg_temp.assert_true(pg_temp.sees('owner_a', pg_temp.img('a1', 1)), 'quien publicó sube la imagen de su anuncio');
select pg_temp.bad('doctor2_a', format($$insert into storage.objects (bucket_id, name) values ('announcement-images', %L)$$, pg_temp.img('a1', 2)),
  '42501', 'la administración no sube imagen al anuncio de la dueña');
select pg_temp.bad('owner_a', format($$insert into storage.objects (bucket_id, name) values ('announcement-images', %L)$$, pg_temp.img('a2', 2)),
  '42501', 'ni la dueña al anuncio de otra persona');
select pg_temp.bad('reception_a', format($$insert into storage.objects (bucket_id, name) values ('announcement-images', %L)$$, pg_temp.img('a1', 3)),
  '42501', 'recepción no sube');
select pg_temp.bad('owner_b', format($$insert into storage.objects (bucket_id, name) values ('announcement-images', %L)$$, pg_temp.img('a1', 4)),
  '42501', 'otra clínica no sube');
select pg_temp.bad('owner_a', format($$insert into storage.objects (bucket_id, name) values ('announcement-images', %L)$$,
  replace(pg_temp.img('a1', 5), '.webp', '.png')), '42501', 'solo rutas <uuid>.webp');
select pg_temp.bad('owner_a', format($$insert into storage.objects (bucket_id, name) values ('announcement-images', %L)$$, pg_temp.img('p_all', 6)),
  '42501', 'la clínica no sube a los de dentro');
select pg_temp.put('super', pg_temp.img('p_all', 7));
select pg_temp.put('super', pg_temp.img('p_mgmt', 8));

-- ---------------------------------------------------------------- ligar ------
select pg_temp.bad('owner_a', format($$select public.set_announcement_image(%L, %L)$$, pg_temp.v('a1'), pg_temp.img('p_all', 7)),
  '22023', 'la imagen debe ser de este anuncio');
select pg_temp.bad('owner_a', format($$select public.set_announcement_image(%L, %L)$$, pg_temp.v('a1'), pg_temp.img('a1', 9)),
  'P0002', 'la imagen debe estar subida');
select pg_temp.bad('owner_a', format($$select public.set_announcement_image(%L, %L, %L)$$, pg_temp.v('a1'), pg_temp.img('a1', 1), repeat('x', 201)),
  '22023', 'la descripción va de hasta 200 letras');
select pg_temp.bad('doctor2_a', format($$select public.set_announcement_image(%L, %L)$$, pg_temp.v('a1'), pg_temp.img('a1', 1)),
  '42501', 'solo quien lo publicó la liga');
select pg_temp.bad('owner_b', format($$select public.set_announcement_image(%L, %L)$$, pg_temp.v('a1'), pg_temp.img('a1', 1)),
  'P0002', 'otra clínica ni lo encuentra');
select pg_temp.bad('owner_a', format($$select public.set_announcement_image(%L, %L)$$, pg_temp.v('p_all'), pg_temp.img('p_all', 7)),
  'P0002', 'la clínica no toca los de dentro');
select pg_temp.assert_true(
  (pg_temp.as_json('owner_a', format($$select public.set_announcement_image(%L, %L, '  Cartel de la junta  ')$$, pg_temp.v('a1'), pg_temp.img('a1', 1))) -> 'old_path') = 'null'::jsonb,
  'liga la imagen');
select pg_temp.assert_true(
  (select pg_temp.as_json('reception_a', format($$select public.get_announcement(%L, %L)$$, pg_temp.v('a'), pg_temp.v('a1'))) @>
     jsonb_build_object('image_path', pg_temp.img('a1', 1), 'image_alt', 'Cartel de la junta')),
  'el anuncio trae la imagen y su descripción');
select pg_temp.as_json('super', format($$select public.set_announcement_image(%L, %L)$$, pg_temp.v('p_all'), pg_temp.img('p_all', 7)));
select pg_temp.as_json('super', format($$select public.set_announcement_image(%L, %L)$$, pg_temp.v('p_mgmt'), pg_temp.img('p_mgmt', 8)));
select pg_temp.assert_true(
  (select count(*) = 2 from jsonb_array_elements(pg_temp.as_json('super', $$select public.platform_announcements('active', 100)$$) -> 'items') i
   where i ->> 'title' like 'M15I %' and i ->> 'image_path' like 'plataforma/%'),
  'dentro - Admin ve la imagen de los suyos');

-- ---------------------------------------------------------------- quién ve ---
select pg_temp.assert_true(pg_temp.sees('reception_a', pg_temp.img('a1', 1)) and pg_temp.sees('doctor_a', pg_temp.img('a1', 1)),
  'el equipo ve la imagen de su clínica');
select pg_temp.assert_true(not pg_temp.sees('owner_b', pg_temp.img('a1', 1)), 'otra clínica no');
select pg_temp.assert_true(pg_temp.sees('owner_b', pg_temp.img('p_all', 7)) and pg_temp.sees('reception_a', pg_temp.img('p_all', 7)),
  'la de dentro para todos la ve cualquier clínica');
select pg_temp.assert_true(not pg_temp.sees('reception_a', pg_temp.img('p_mgmt', 8)) and pg_temp.sees('owner_a', pg_temp.img('p_mgmt', 8)),
  'la de gerencia solo la gerencia');
select pg_temp.assert_true(not pg_temp.sees('super', pg_temp.img('a1', 1)), 'el superadmin no ve las de las clínicas');

-- ----------------------------------------------------------- cambiar y quitar --
select pg_temp.put('owner_a', pg_temp.img('a1', 10));
select pg_temp.assert_true(
  (pg_temp.as_json('owner_a', format($$select public.set_announcement_image(%L, %L)$$, pg_temp.v('a1'), pg_temp.img('a1', 10))) ->> 'old_path') = pg_temp.img('a1', 1),
  'al cambiarla devuelve la anterior para borrarla');
select pg_temp.assert_true(
  (select image_alt is null from public.announcements where id = pg_temp.v('a1')), 'sin descripción nueva queda vacía');
select pg_temp.assert_true(
  (pg_temp.as_json('owner_a', format($$select public.set_announcement_image(%L, null)$$, pg_temp.v('a1'))) ->> 'old_path') = pg_temp.img('a1', 10),
  'al quitarla devuelve la que tenía');
select pg_temp.assert_true((select image_path is null and image_alt is null from public.announcements where id = pg_temp.v('a1')), 'se quita');
select pg_temp.as_json('owner_a', format($$select public.set_announcement_image(%L, %L)$$, pg_temp.v('a1'), pg_temp.img('a1', 10)));
select pg_temp.assert_true(
  (select count(*) = 4 from public.audit_logs where tenant_id = pg_temp.v('a') and action = 'announcement.image_set' and not details ? 'path'),
  'la auditoría no guarda la ruta');

-- -------------------------------------------------------------- archivado ----
select pg_temp.run('owner_a', format($$select public.archive_announcement(%L)$$, pg_temp.v('a1')));
select pg_temp.assert_true((select image_path is not null from public.announcements where id = pg_temp.v('a1')), 'al archivar se conserva');
select pg_temp.assert_true(not pg_temp.sees('reception_a', pg_temp.img('a1', 10)) and pg_temp.sees('doctor2_a', pg_temp.img('a1', 10)),
  'archivado: el equipo ya no la ve; la gerencia sí (pasados)');
select pg_temp.bad('owner_a', format($$select public.set_announcement_image(%L, null)$$, pg_temp.v('a1')), '22023', 'archivado ya no se cambia');

-- ------------------------------------------------------- solo lectura -------
update public.tenants set trial_ends_at = now() - interval '1 hour' where id = pg_temp.v('a');
select pg_temp.bad('doctor2_a', format($$insert into storage.objects (bucket_id, name) values ('announcement-images', %L)$$, pg_temp.img('a2', 11)),
  '42501', 'en solo lectura no se sube');

select 'imagen de anuncios: todas las pruebas pasaron' as resultado;

rollback;
