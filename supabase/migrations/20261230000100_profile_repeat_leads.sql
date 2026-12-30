-- =============================================================================
-- 0064 · E6-A · Las solicitudes repetidas del perfil público ya no se pierden
-- Encontrado por Diego en la prueba en línea (2026-12-29): un segundo envío con el mismo contacto en
-- 24 horas respondía «ok», pero no creaba lead ni avisaba.
--   * Mismo contacto con otro nombre: lead nuevo, con su aviso.
--   * La misma persona con su lead pendiente: nota en su historial y otro aviso.
--   * Lo mismo en menos de 10 minutos (doble toque): se ignora.
-- No cambia la firma, los límites por hora ni quién la llama.
-- =============================================================================

create or replace function public.public_profile_submit(
  p_slug text, p_name text, p_phone text, p_email text, p_treatment uuid, p_when text, p_notice_version text, p_ip_hash text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tenant uuid := private.live_profile_tenant(p_slug);
  v_phone text := nullif(btrim(coalesce(p_phone, '')), '');
  v_email text := nullif(lower(btrim(coalesce(p_email, ''))), '');
  v_when text;
  v_interest text := '';
  v_lead public.leads;
  v_note text;
begin
  if v_tenant is null then
    raise exception 'Perfil no encontrado' using errcode = 'P0002';
  end if;
  if coalesce(char_length(p_notice_version), 0) not between 1 and 60 or (p_ip_hash is not null and p_ip_hash !~ '^[0-9a-f]{64}$') then
    raise exception 'Solicitud no válida' using errcode = '22023';
  end if;
  if coalesce(char_length(btrim(p_name)), 0) not between 2 and 120 then
    raise exception 'Escribe tu nombre' using errcode = '22023';
  end if;
  if num_nonnulls(v_phone, v_email) <> 1 then
    raise exception 'Deja tu WhatsApp o tu correo' using errcode = '22023';
  end if;
  if v_phone !~ '^\+[1-9][0-9]{7,14}$' then
    raise exception 'Revisa tu WhatsApp' using errcode = '22023';
  end if;
  if char_length(v_email) > 254 or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    raise exception 'Revisa tu correo' using errcode = '22023';
  end if;
  v_when := case p_when when 'manana' then 'por la mañana' when 'tarde' then 'por la tarde' when 'sabado' then 'en sábado' when 'cualquiera' then 'a cualquier hora' end;
  if v_when is null then
    raise exception 'Elige cuándo te acomoda' using errcode = '22023';
  end if;
  if p_treatment is not null then
    select x.name into v_interest
    from public.public_profile_treatments pt
    join public.treatments x on x.id = pt.treatment_id and x.tenant_id = pt.tenant_id
    where pt.tenant_id = v_tenant and pt.treatment_id = p_treatment and x.is_active;
    if v_interest is null then
      raise exception 'Elige un tratamiento de la lista' using errcode = '22023';
    end if;
  end if;

  -- Los conteos van de uno en uno: dos envíos a la vez no se saltan el límite.
  perform pg_advisory_xact_lock(hashtextextended('public_profile_submit', 0));
  delete from private.public_lead_hits where created_at <= now() - interval '1 day';
  if (select count(*) from private.public_lead_hits where tenant_id = v_tenant) >= 50
     or (p_ip_hash is not null and (
       (select count(*) from private.public_lead_hits where ip_hash = p_ip_hash and tenant_id = v_tenant) >= 5
       or (select count(*) from private.public_lead_hits where ip_hash = p_ip_hash) >= 10)) then
    raise exception 'Demasiados envíos' using errcode = 'DP001';
  end if;
  insert into private.public_lead_hits (tenant_id, ip_hash) values (v_tenant, p_ip_hash);

  v_interest := case when v_interest = '' then 'Le acomoda ' || v_when else v_interest || ' · Le acomoda ' || v_when end;
  v_note := 'Volvió a dejar sus datos en tu perfil público. ' || v_interest;

  -- La misma persona (nombre y contacto) con su lead aún pendiente: se anota ahí y se avisa otra vez.
  -- Con otro nombre es otra solicitud, aunque comparta el teléfono (una mamá y su hijo).
  select l.* into v_lead from public.leads l
  where l.tenant_id = v_tenant and l.source = 'perfil' and l.status = 'nuevo' and l.created_at > now() - interval '1 day'
    and (l.phone_e164 = v_phone or l.email = v_email) and lower(l.full_name) = lower(btrim(p_name))
  order by l.created_at desc limit 1;
  if v_lead.id is not null then
    -- Lo mismo en menos de 10 minutos es un doble toque: ya está avisado.
    if (v_lead.interest = v_interest and v_lead.created_at > now() - interval '10 minutes')
       or exists (select 1 from public.lead_activity a where a.tenant_id = v_tenant and a.lead_id = v_lead.id and a.kind = 'note'
                  and a.body = v_note and a.created_at > now() - interval '10 minutes') then
      return jsonb_build_object('ok', true);
    end if;
    perform private.log_lead(v_tenant, v_lead.id, 'note', null, null, v_note);
  else
    insert into public.leads (tenant_id, full_name, phone_e164, email, interest, source, notice_version)
    values (v_tenant, btrim(p_name), v_phone, v_email,
            v_interest, 'perfil', p_notice_version)
    returning * into v_lead;
    perform private.log_lead(v_tenant, v_lead.id, 'created', null, 'nuevo');
    perform private.write_audit(v_tenant, 'lead.created', 'lead', v_lead.id::text, jsonb_build_object('source', 'perfil'));
  end if;
  insert into public.notifications (tenant_id, recipient, kind, lead_id)
  select v_tenant, m.id, 'lead_new', v_lead.id
  from public.memberships m
  where m.tenant_id = v_tenant and m.status = 'active' and m.user_id is not null and m.role in ('owner', 'admin', 'reception');
  return jsonb_build_object('ok', true);
end;
$$;
revoke all on function public.public_profile_submit(text, text, text, text, uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.public_profile_submit(text, text, text, text, uuid, text, text, text) to service_role;
