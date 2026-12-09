-- =============================================================================
-- 0032 · Firmas en pantalla y cédula profesional (E3 · M7-B · HC-B2a) — DATOS DE SALUD
--
-- Reglas (aprobadas por Diego el 2026-12-08; ver docs/decisiones.md y docs/historia-clinica.md §3.18):
--   * CÉDULA PROFESIONAL en el perfil de la cuenta (profiles.professional_license, de 4 a 10
--     dígitos), opcional. La cambia solo su dueño con update_my_profile ('' la quita). Se copia
--     a la firma del odontólogo; si no hay, la firma queda sin cédula.
--   * FIRMAS (public.signatures): imagen PNG hecha con el dedo en el celular o la tablet de la
--     clínica, hasta 200 KB. La base calcula la huella SHA-256 (CHECK: debe coincidir con la
--     imagen) y guarda fecha y hora del servidor, dispositivo (user-agent) e IP de la petición.
--     Nunca se modifica ni se borra (42501). La imagen no sale en listas: solo con
--     signature_image(), que queda en la bitácora.
--   * CONSENTIMIENTO DE DATOS al dar de alta (create_patient y convert_lead): «digital» EXIGE la
--     firma en pantalla (22023); «papel» no lleva firma (el escaneo va en Documentos). Firma el
--     paciente o, si es menor de edad, su madre, padre o tutor con su nombre (22023).
--   * FIRMA DE LA HISTORIA CLÍNICA (clinical_history_signatures): declaración de veracidad
--     versionada (sin la parte de privacidad) + firma del paciente o tutor + firma del
--     odontólogo que está en sesión (doctor tratante, colaborador, la dueña o el dueño o el
--     pasante, de sus pacientes). Exige antecedentes VALIDADOS. Sella las versiones de ese
--     momento: antecedentes, exploración (puede no haber) y una marca del odontograma y el
--     periodonto. Si lo que se firmó ya no es lo vigente (alguien guardó mientras firmaban),
--     se rechaza (22023). Si después cambia, se avisa «Hay cambios desde la firma» y se puede
--     volver a firmar; las firmas anteriores se conservan.
--   * Ven las firmas de la historia los mismos que ven la exploración (no recepción, 42501);
--     la firma del consentimiento la ve quien ve al paciente. El superadmin no (P0002).
--   * Auditoría sin datos del paciente. La exportación ARCO con firmas va en HC-B2b.
--   * Validar con la revisión legal (P5) antes de usarla con pacientes reales.
-- Rollback: supabase/rollback/20261208000300_signatures.down.sql
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Cédula profesional
-- -----------------------------------------------------------------------------
alter table public.profiles
  add column professional_license text check (professional_license ~ '^[0-9]{4,10}$');

-- Perfil propio. NULL = no cambiar; '' en el teléfono, el título o la cédula los quita.
drop function public.update_my_profile(text, text, text);
create function public.update_my_profile(
  p_full_name text default null,
  p_phone_e164 text default null,
  p_title text default null,
  p_license text default null
)
returns public.profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_uid();
  v_profile public.profiles;
begin
  if p_title is not null and btrim(p_title) not in ('', 'Dr.', 'Dra.') then
    raise exception 'Título inválido' using errcode = '22023';
  end if;
  if p_license is not null and btrim(p_license) <> '' and btrim(p_license) !~ '^[0-9]{4,10}$' then
    raise exception 'La cédula profesional son de 4 a 10 dígitos' using errcode = '22023';
  end if;

  update public.profiles set
    full_name = coalesce(left(btrim(p_full_name), 120), full_name),
    phone_e164 = case when p_phone_e164 is null then phone_e164
                      else nullif(btrim(p_phone_e164), '') end,
    title = coalesce(btrim(p_title), title),
    professional_license = case when p_license is null then professional_license
                                else nullif(btrim(p_license), '') end
  where id = v_uid
  returning * into v_profile;

  if v_profile.id is null then
    raise exception 'Perfil no encontrado' using errcode = 'P0002';
  end if;
  return v_profile;
end;
$$;

-- -----------------------------------------------------------------------------
-- Firmas
-- -----------------------------------------------------------------------------
create table public.signatures (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  patient_id uuid not null,
  purpose text not null check (purpose in ('consent', 'history')),
  signer_kind text not null check (signer_kind in ('paciente', 'tutor', 'odontologo')),
  signer_name text not null check (char_length(btrim(signer_name)) between 1 and 160),
  signer_member uuid,
  signer_license text check (signer_license ~ '^[0-9]{4,10}$'),
  image bytea not null check (octet_length(image) between 8 and 204800
    and substring(image from 1 for 8) = '\x89504e470d0a1a0a'::bytea),
  sha256 text not null,
  device text check (char_length(device) <= 300),
  ip text check (char_length(ip) <= 64),
  signed_at timestamptz not null default clock_timestamp(),
  recorded_by uuid references auth.users (id) on delete set null,
  unique (tenant_id, id),
  foreign key (tenant_id, patient_id) references public.patients (tenant_id, id) on delete cascade,
  foreign key (tenant_id, signer_member) references public.memberships (tenant_id, id),
  -- La huella es la de la imagen guardada (no la que diga la app).
  check (sha256 = encode(sha256(image), 'hex')),
  check ((signer_kind = 'odontologo') = (signer_member is not null)),
  check (signer_license is null or signer_kind = 'odontologo')
);
create index signatures_patient_idx on public.signatures (tenant_id, patient_id, signed_at desc);

-- El consentimiento digital lleva su firma.
alter table public.patient_consents
  add column signature_id uuid,
  add constraint patient_consents_signature_fkey foreign key (tenant_id, signature_id) references public.signatures (tenant_id, id),
  add constraint patient_consents_signature_key unique (signature_id),
  add constraint patient_consents_signature_method check (signature_id is null or method = 'digital');

-- Firma de la historia clínica: declaración + paciente o tutor + odontólogo, con lo que selló.
create table public.clinical_history_signatures (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  patient_id uuid not null,
  statement_version text not null,
  statement text not null,
  history_version integer not null,
  exam_version integer,
  chart_mark text not null check (chart_mark ~ '^[0-9a-f]{32}$'),
  patient_signature_id uuid not null unique,
  doctor_signature_id uuid not null unique,
  signed_member uuid not null,
  signed_at timestamptz not null default clock_timestamp(),
  unique (tenant_id, id),
  foreign key (tenant_id, patient_id) references public.patients (tenant_id, id) on delete cascade,
  foreign key (patient_id, history_version) references public.clinical_history_versions (patient_id, version),
  foreign key (patient_id, exam_version) references public.clinical_exam_versions (patient_id, version),
  foreign key (tenant_id, patient_signature_id) references public.signatures (tenant_id, id),
  foreign key (tenant_id, doctor_signature_id) references public.signatures (tenant_id, id),
  foreign key (tenant_id, signed_member) references public.memberships (tenant_id, id)
);
create index clinical_history_signatures_patient_idx on public.clinical_history_signatures (tenant_id, patient_id, signed_at desc);

-- Sin acceso directo: se leen y se escriben solo por RPC (quedan en la bitácora).
alter table public.signatures enable row level security;
alter table public.clinical_history_signatures enable row level security;
revoke all on public.signatures, public.clinical_history_signatures from public, anon, authenticated;

create or replace function private.signature_is_immutable()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Una firma no se modifica ni se borra' using errcode = '42501';
end;
$$;
create trigger signatures_immutable
  before update or delete on public.signatures
  for each row execute function private.signature_is_immutable();
create trigger clinical_history_signatures_immutable
  before update or delete on public.clinical_history_signatures
  for each row execute function private.signature_is_immutable();

-- -----------------------------------------------------------------------------
-- Ayudantes
-- -----------------------------------------------------------------------------

-- Declaración de veracidad vigente (versionada; sin la parte de privacidad).
create or replace function private.history_statement()
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object(
    'version', 'declaracion-2026-12',
    'text', 'Declaro que la información que proporcioné para esta historia clínica es verdadera y completa hasta donde sé, '
      || 'y que no omití datos de salud que puedan ser importantes para la atención. '
      || 'Me comprometo a avisar a la clínica de cualquier cambio.');
$$;

-- Dispositivo e IP de la petición (PostgREST pone los encabezados en request.headers).
create or replace function private.request_meta()
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_h jsonb;
begin
  begin
    v_h := nullif(current_setting('request.headers', true), '')::jsonb;
  exception when others then
    v_h := null;
  end;
  return jsonb_build_object(
    'device', left(nullif(btrim(v_h ->> 'user-agent'), ''), 300),
    'ip', left(nullif(btrim(split_part(coalesce(v_h ->> 'x-forwarded-for', v_h ->> 'x-real-ip', ''), ',', 1)), ''), 64));
end;
$$;

-- PNG en base64 (con o sin «data:image/png;base64,») → bytes. 22023 si no es una imagen válida.
create or replace function private.decode_signature(p text)
returns bytea
language plpgsql
immutable
set search_path = ''
as $$
declare
  v bytea;
begin
  if coalesce(char_length(p), 0) = 0 or char_length(p) > 280000 then
    raise exception 'Falta la firma' using errcode = '22023';
  end if;
  begin
    v := decode(regexp_replace(p, '^data:image/png;base64,', ''), 'base64');
  exception when others then
    raise exception 'La firma no es una imagen válida' using errcode = '22023';
  end;
  if octet_length(v) < 8 or octet_length(v) > 204800 or substring(v from 1 for 8) <> '\x89504e470d0a1a0a'::bytea then
    raise exception 'La firma no es una imagen válida' using errcode = '22023';
  end if;
  return v;
end;
$$;

-- Guarda una firma (la huella la calcula la base).
create or replace function private.new_signature(
  p_tenant uuid, p_patient uuid, p_purpose text, p_kind text, p_name text,
  p_member uuid, p_license text, p_png text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_img bytea := private.decode_signature(p_png);
  v_meta jsonb := private.request_meta();
  v_id uuid;
begin
  insert into public.signatures (tenant_id, patient_id, purpose, signer_kind, signer_name, signer_member, signer_license,
    image, sha256, device, ip, recorded_by)
  values (p_tenant, p_patient, p_purpose, p_kind, btrim(p_name), p_member, p_license,
    v_img, encode(sha256(v_img), 'hex'), v_meta ->> 'device', v_meta ->> 'ip', (select auth.uid()))
  returning id into v_id;
  return v_id;
end;
$$;

-- Quién firma por el paciente: él mismo o, si es menor de edad, su tutor con nombre.
create or replace function private.patient_signer(p_birth date, p_patient_name text, p_signer text, p_signer_name text)
returns text
language plpgsql
stable
set search_path = ''
as $$
begin
  if coalesce(p_signer, '') not in ('paciente', 'tutor') then
    raise exception 'Indica quién firma: el paciente o su tutor' using errcode = '22023';
  end if;
  if p_signer = 'paciente' and p_birth is not null and age(current_date, p_birth) < interval '18 years' then
    raise exception 'Es menor de edad: firma su madre, padre o tutor' using errcode = '22023';
  end if;
  if p_signer = 'tutor' then
    if coalesce(char_length(btrim(p_signer_name)), 0) = 0 then
      raise exception 'Escribe el nombre de quien firma' using errcode = '22023';
    end if;
    return left(btrim(p_signer_name), 160);
  end if;
  return p_patient_name;
end;
$$;

-- Marca del odontograma y el periodonto: cambia con cualquier marca nueva, terminada o anulada.
create or replace function private.chart_mark(p_tenant uuid, p_patient uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select md5(
    coalesce((select string_agg(o.id::text || ':' || o.status, ',' order by o.seq)
              from public.odontogram_entries o where o.tenant_id = p_tenant and o.patient_id = p_patient), '')
    || '|' ||
    coalesce((select max(e.seq)::text from public.perio_entries e where e.tenant_id = p_tenant and e.patient_id = p_patient), ''));
$$;

-- Nombre con título de una cuenta (para la firma del odontólogo).
create or replace function private.signer_label(p_tenant uuid, p_member uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select left(btrim(concat_ws(' ', nullif(pr.title, ''), coalesce(nullif(btrim(m.display_name), ''), nullif(btrim(pr.full_name), ''), 'Odontólogo'))), 160)
  from public.memberships m
  left join public.profiles pr on pr.id = m.user_id
  where m.tenant_id = p_tenant and m.id = p_member;
$$;

-- -----------------------------------------------------------------------------
-- Alta del paciente con firma del consentimiento
-- -----------------------------------------------------------------------------
drop function public.convert_lead(uuid, public.consent_method, date, uuid, uuid);
drop function public.create_patient(uuid, text, public.consent_method, date, text, text, public.patient_source, uuid, text[]);

create function public.create_patient(
  p_tenant uuid,
  p_full_name text,
  p_consent_method public.consent_method,
  p_birth_date date default null,
  p_phone_e164 text default null,
  p_email text default null,
  p_source public.patient_source default 'manual',
  p_primary_doctor uuid default null,
  p_tags text[] default '{}',
  p_consent_signature text default null,
  p_consent_signer text default 'paciente',
  p_consent_signer_name text default null
)
returns public.patients
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me public.memberships;
  v_doctor uuid := p_primary_doctor;
  v_patient public.patients;
  v_signer text;
  v_sig uuid;
begin
  perform private.require_uid();
  if not private.can_write(p_tenant, array['owner', 'admin', 'reception', 'doctor', 'doctor_collab', 'doctor_intern']::public.tenant_role[]) then
    raise exception 'No tienes permiso para registrar pacientes' using errcode = '42501';
  end if;
  if p_consent_method is null then
    raise exception 'Registra el consentimiento del paciente' using errcode = '22023';
  end if;
  -- Digital = firma en pantalla; en papel no se manda firma (el escaneo va en Documentos).
  if p_consent_method = 'digital' and p_consent_signature is null then
    raise exception 'Falta la firma del paciente' using errcode = '22023';
  end if;
  if p_consent_method = 'papel' and p_consent_signature is not null then
    raise exception 'El consentimiento en papel no lleva firma en pantalla' using errcode = '22023';
  end if;
  if p_consent_method = 'digital' then
    v_signer := private.patient_signer(p_birth_date, btrim(p_full_name), p_consent_signer, p_consent_signer_name);
    perform private.decode_signature(p_consent_signature);
  end if;

  v_me := private.my_membership(p_tenant);
  if v_me.role in ('doctor', 'doctor_collab', 'doctor_intern') then
    v_doctor := v_me.id;
  end if;
  if not private.valid_doctor(p_tenant, v_doctor) then
    raise exception 'El doctor tratante no es parte del equipo' using errcode = '22023';
  end if;

  insert into public.patients (tenant_id, full_name, birth_date, phone_e164, email, source, primary_doctor_id, tags, created_by)
  values (
    p_tenant,
    btrim(p_full_name),
    p_birth_date,
    nullif(btrim(coalesce(p_phone_e164, '')), ''),
    nullif(lower(btrim(coalesce(p_email, ''))), ''),
    coalesce(p_source, 'manual'),
    v_doctor,
    private.clean_tags(p_tags),
    (select auth.uid())
  )
  returning * into v_patient;

  if p_consent_method = 'digital' then
    v_sig := private.new_signature(p_tenant, v_patient.id, 'consent', p_consent_signer, v_signer, null, null, p_consent_signature);
  end if;

  insert into public.patient_consents (tenant_id, patient_id, method, notice_version, recorded_by, signature_id)
  select p_tenant, v_patient.id, p_consent_method, t.patient_notice_version, (select auth.uid()), v_sig
  from public.tenants t where t.id = p_tenant;

  perform private.log_patient_access(p_tenant, v_patient.id, 'create');
  perform private.write_audit(p_tenant, 'patient.created', 'patient', v_patient.id::text,
    jsonb_build_object('source', v_patient.source, 'consent_signed', v_sig is not null));
  return v_patient;
end;
$$;

-- Convertir en paciente. Sin p_patient: crea el paciente con su consentimiento
-- (mismas reglas que create_patient, también la firma). Con p_patient: lo vincula con uno existente.
create function public.convert_lead(
  p_lead uuid,
  p_consent_method public.consent_method default null,
  p_birth_date date default null,
  p_primary_doctor uuid default null,
  p_patient uuid default null,
  p_consent_signature text default null,
  p_consent_signer text default 'paciente',
  p_consent_signer_name text default null
)
returns public.patients
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_l public.leads := private.require_lead_worker(p_lead);
  v_p public.patients;
begin
  if v_l.status = 'convertido' then
    raise exception 'Este lead ya es paciente' using errcode = '22023';
  end if;

  if p_patient is not null then
    select * into v_p from public.patients where id = p_patient and tenant_id = v_l.tenant_id;
    if v_p.id is null or not private.can_see_patient(v_p.tenant_id, v_p.primary_doctor_id) then
      raise exception 'Paciente no encontrado' using errcode = 'P0002';
    end if;
  else
    v_p := public.create_patient(v_l.tenant_id, v_l.full_name, p_consent_method, p_birth_date,
      v_l.phone_e164, v_l.email, v_l.source, p_primary_doctor, '{}',
      p_consent_signature, p_consent_signer, p_consent_signer_name);
  end if;

  -- Sus citas pasan a la ficha del paciente.
  update public.appointments set patient_id = v_p.id, lead_id = null
  where tenant_id = v_l.tenant_id and lead_id = v_l.id;

  update public.leads set status = 'convertido', converted_patient_id = v_p.id, lost_reason = null,
    status_changed_at = now(), first_response_at = coalesce(first_response_at, now())
  where id = v_l.id;
  perform private.log_lead(v_l.tenant_id, v_l.id, 'converted', v_l.status, 'convertido');
  perform private.write_audit(v_l.tenant_id, 'lead.converted', 'lead', v_l.id::text,
    jsonb_build_object('linked_existing', p_patient is not null));
  return v_p;
end;
$$;

-- -----------------------------------------------------------------------------
-- Firma de la historia clínica
-- -----------------------------------------------------------------------------

-- Firmar: el paciente (o tutor) y el odontólogo en sesión, sobre lo que se le mostró.
create or replace function public.sign_clinical_history(
  p_patient uuid,
  p_signer text,
  p_patient_signature text,
  p_doctor_signature text,
  p_history_version integer,
  p_chart_mark text,
  p_exam_version integer default null,
  p_signer_name text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_p public.patients := private.require_patient_writer(p_patient);
  v_me public.memberships := private.my_membership(v_p.tenant_id);
  v_h public.clinical_history_versions;
  v_exam integer;
  v_stmt jsonb := private.history_statement();
  v_name text;
  v_license text;
  v_ps uuid;
  v_ds uuid;
  v_id uuid;
  v_at timestamptz;
begin
  if not private.can_mark_odontogram(v_p.tenant_id) then
    raise exception 'Firman la historia los doctores, la dueña o el pasante' using errcode = '42501';
  end if;
  v_name := private.patient_signer(v_p.birth_date, v_p.full_name, p_signer,
    coalesce(nullif(btrim(p_signer_name), ''), v_p.guardian_name));
  perform private.decode_signature(p_patient_signature);
  perform private.decode_signature(p_doctor_signature);

  -- Lo que se firma es lo vigente (nadie guardó mientras firmaban).
  perform 1 from public.patients where id = v_p.id for update;
  select * into v_h from public.clinical_history_versions where patient_id = v_p.id order by version desc limit 1;
  if v_h.id is null or v_h.validated_at is null then
    raise exception 'Valida los antecedentes antes de firmar' using errcode = '22023';
  end if;
  select max(version) into v_exam from public.clinical_exam_versions where patient_id = v_p.id;
  if v_h.version is distinct from p_history_version or v_exam is distinct from p_exam_version
     or private.chart_mark(v_p.tenant_id, v_p.id) is distinct from p_chart_mark then
    raise exception 'La historia cambió mientras firmaban: revísala y vuelve a firmar' using errcode = '22023';
  end if;

  select pr.professional_license into v_license from public.profiles pr where pr.id = (select auth.uid());
  v_ps := private.new_signature(v_p.tenant_id, v_p.id, 'history', p_signer, v_name, null, null, p_patient_signature);
  v_ds := private.new_signature(v_p.tenant_id, v_p.id, 'history', 'odontologo',
    private.signer_label(v_p.tenant_id, v_me.id), v_me.id, v_license, p_doctor_signature);

  insert into public.clinical_history_signatures (tenant_id, patient_id, statement_version, statement,
    history_version, exam_version, chart_mark, patient_signature_id, doctor_signature_id, signed_member)
  values (v_p.tenant_id, v_p.id, v_stmt ->> 'version', v_stmt ->> 'text',
    v_h.version, v_exam, p_chart_mark, v_ps, v_ds, v_me.id)
  returning id, signed_at into v_id, v_at;

  perform private.log_patient_access(v_p.tenant_id, v_p.id, 'history_update');
  perform private.write_audit(v_p.tenant_id, 'clinical_history.signed', 'patient', v_p.id::text,
    jsonb_build_object('history_version', v_h.version, 'exam_version', v_exam));
  return jsonb_build_object('id', v_id, 'signed_at', v_at);
end;
$$;

-- Estado de la firma: qué se firmaría hoy, la declaración y las firmas (sin imágenes).
create or replace function public.clinical_history_signatures(p_patient uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_p public.patients := private.require_exam_reader(p_patient);
  v_h public.clinical_history_versions;
  v_exam integer;
  v_mark text := private.chart_mark(v_p.tenant_id, v_p.id);
  v_last public.clinical_history_signatures;
begin
  select * into v_h from public.clinical_history_versions where patient_id = v_p.id order by version desc limit 1;
  select max(version) into v_exam from public.clinical_exam_versions where patient_id = v_p.id;
  select * into v_last from public.clinical_history_signatures where patient_id = v_p.id order by signed_at desc limit 1;
  perform private.log_patient_access(v_p.tenant_id, v_p.id, 'history_view');
  return jsonb_build_object(
    'statement', private.history_statement(),
    'current', jsonb_build_object('history_version', v_h.version, 'history_validated', v_h.validated_at is not null,
      'exam_version', v_exam, 'chart_mark', v_mark),
    'can_sign', private.can_mark_odontogram(v_p.tenant_id),
    'is_minor', v_p.birth_date is not null and age(current_date, v_p.birth_date) < interval '18 years',
    'patient_name', v_p.full_name,
    'guardian_name', v_p.guardian_name,
    'my_label', private.signer_label(v_p.tenant_id, (private.my_membership(v_p.tenant_id)).id),
    'my_license', (select pr.professional_license from public.profiles pr where pr.id = (select auth.uid())),
    'has_changes', v_last.id is not null and (v_last.history_version is distinct from v_h.version
      or v_last.exam_version is distinct from v_exam or v_last.chart_mark is distinct from v_mark),
    'signatures', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', s.id, 'signed_at', s.signed_at, 'statement_version', s.statement_version,
          'history_version', s.history_version, 'exam_version', s.exam_version,
          'patient_signature_id', s.patient_signature_id, 'doctor_signature_id', s.doctor_signature_id,
          'signer_kind', ps.signer_kind, 'signer_name', ps.signer_name, 'patient_sha256', ps.sha256,
          'doctor_name', ds.signer_name, 'doctor_license', ds.signer_license, 'doctor_sha256', ds.sha256,
          'device', ps.device) order by s.signed_at desc)
      from (select * from public.clinical_history_signatures where patient_id = v_p.id order by signed_at desc limit 50) s
      join public.signatures ps on ps.tenant_id = s.tenant_id and ps.id = s.patient_signature_id
      join public.signatures ds on ds.tenant_id = s.tenant_id and ds.id = s.doctor_signature_id), '[]'::jsonb)
  );
end;
$$;

-- Imagen de una firma (PNG en base64). Queda en la bitácora del paciente.
create or replace function public.signature_image(p_signature uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_s public.signatures;
  v_p public.patients;
begin
  perform private.require_uid();
  select * into v_s from public.signatures where id = p_signature;
  select * into v_p from public.patients where tenant_id = v_s.tenant_id and id = v_s.patient_id;
  if v_s.id is null or v_p.id is null or not private.can_see_patient(v_p.tenant_id, v_p.primary_doctor_id) then
    raise exception 'Firma no encontrada' using errcode = 'P0002';
  end if;
  if v_s.purpose = 'history' and not private.can_see_exam(v_p.tenant_id) then
    raise exception 'La firma de la historia la ven los doctores, la dueña y la administración' using errcode = '42501';
  end if;
  perform private.log_patient_access(v_p.tenant_id, v_p.id, case when v_s.purpose = 'history' then 'history_view' else 'view' end);
  return jsonb_build_object('id', v_s.id, 'png', translate(encode(v_s.image, 'base64'), E'\n', ''), 'sha256', v_s.sha256,
    'signer_kind', v_s.signer_kind, 'signer_name', v_s.signer_name, 'signer_license', v_s.signer_license,
    'signed_at', v_s.signed_at);
end;
$$;

-- -----------------------------------------------------------------------------
-- Permisos de funciones
-- -----------------------------------------------------------------------------
revoke all on function private.signature_is_immutable() from public, anon, authenticated;
revoke all on function private.history_statement() from public, anon, authenticated;
revoke all on function private.request_meta() from public, anon, authenticated;
revoke all on function private.decode_signature(text) from public, anon, authenticated;
revoke all on function private.new_signature(uuid, uuid, text, text, text, uuid, text, text) from public, anon, authenticated;
revoke all on function private.patient_signer(date, text, text, text) from public, anon, authenticated;
revoke all on function private.chart_mark(uuid, uuid) from public, anon, authenticated;
revoke all on function private.signer_label(uuid, uuid) from public, anon, authenticated;
revoke all on function public.update_my_profile(text, text, text, text) from public, anon;
grant execute on function public.update_my_profile(text, text, text, text) to authenticated;
revoke all on function public.create_patient(uuid, text, public.consent_method, date, text, text, public.patient_source, uuid, text[], text, text, text) from public, anon;
grant execute on function public.create_patient(uuid, text, public.consent_method, date, text, text, public.patient_source, uuid, text[], text, text, text) to authenticated;
revoke all on function public.convert_lead(uuid, public.consent_method, date, uuid, uuid, text, text, text) from public, anon;
grant execute on function public.convert_lead(uuid, public.consent_method, date, uuid, uuid, text, text, text) to authenticated;
revoke all on function public.sign_clinical_history(uuid, text, text, text, integer, text, integer, text) from public, anon;
grant execute on function public.sign_clinical_history(uuid, text, text, text, integer, text, integer, text) to authenticated;
revoke all on function public.clinical_history_signatures(uuid) from public, anon;
grant execute on function public.clinical_history_signatures(uuid) to authenticated;
revoke all on function public.signature_image(uuid) from public, anon;
grant execute on function public.signature_image(uuid) to authenticated;
