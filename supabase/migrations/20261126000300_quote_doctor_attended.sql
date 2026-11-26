-- =============================================================================
-- 0025 · Doctor del presupuesto y «Atendió» (E3 · M4-D)
--
-- Reglas (aprobadas por Diego el 2026-11-26):
--   * Si el paciente tiene doctor tratante, el presupuesto sale A SU NOMBRE (y la comisión
--     es suya). Recepción no lo cambia (se ignora lo que mande). Solo la gerencia (dueña
--     o administración) puede poner a otro doctor, por ejemplo un especialista; queda en
--     la auditoría (quote.doctor_override, sin datos del paciente).
--   * Un doctor o colaborador sigue quedando como doctor de sus presupuestos.
--   * Paciente sin doctor tratante: el doctor que se elija en su presupuesto QUEDA COMO SU
--     TRATANTE (con registro en la bitácora del paciente).
--   * Al editar, recepción conserva el doctor del presupuesto; la gerencia puede cambiarlo.
--   * «Atendió» (attended_by): cualquier persona activa del equipo (recepción, doctores,
--     dueña, administración, pasante). Por omisión, quien lo captura. No genera comisión.
--     Otra clínica o alguien inactivo: 22023.
--   * Los presupuestos existentes conservan su doctor; su «Atendió» es quien los capturó.
--   * Solo lectura para la app (RLS como antes); se escribe por save_quote.
-- Rollback: supabase/rollback/20261126000300_quote_doctor_attended.down.sql
-- =============================================================================

alter table public.quotes
  add column attended_by uuid,
  add constraint quotes_attended_by_fk foreign key (tenant_id, attended_by) references public.memberships (tenant_id, id);
create index quotes_attended_by_idx on public.quotes (tenant_id, attended_by) where attended_by is not null;

update public.quotes q set attended_by = m.id
from public.memberships m
where m.tenant_id = q.tenant_id and m.user_id = q.created_by;

-- ¿Es alguien activo del equipo de esa clínica?
create or replace function private.valid_member(p_tenant uuid, p_membership uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.memberships m
    where m.id = p_membership and m.tenant_id = p_tenant and m.status = 'active'
  );
$$;

drop function public.save_quote(uuid, uuid, uuid, jsonb, text, numeric, integer, date, text);

-- Crea (p_quote NULL) o edita un presupuesto con todas sus partidas (las reemplaza).
-- p_items: [{ "treatment_id"?: uuid, "concept": text, "note"?: text, "quantity": int, "unit_price": number }]
create or replace function public.save_quote(
  p_quote uuid,
  p_patient uuid,
  p_doctor uuid,
  p_items jsonb,
  p_title text default '',
  p_down_payment numeric default 0,
  p_installments integer default 0,
  p_valid_until date default null,
  p_notes text default null,
  p_attended_by uuid default null
)
returns public.quotes
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_p public.patients;
  v_me public.memberships;
  v_q public.quotes;
  v_before uuid;
  v_fixed uuid;
  v_doctor uuid;
  v_attended uuid;
  v_item jsonb;
  v_pos integer := 0;
  v_total numeric(12, 2);
begin
  perform private.require_uid();
  if p_quote is not null then
    v_q := private.require_quote_writer(p_quote);
    if v_q.status not in ('borrador', 'presentado', 'en_duda') then
      raise exception 'Un presupuesto aceptado ya no se edita' using errcode = '22023';
    end if;
    if v_q.patient_id <> p_patient then
      raise exception 'No se cambia el paciente de un presupuesto' using errcode = '22023';
    end if;
  end if;
  v_before := v_q.doctor_id;

  select * into v_p from public.patients where id = p_patient;
  if v_p.id is null or not private.can_see_patient(v_p.tenant_id, v_p.primary_doctor_id) then
    raise exception 'Paciente no encontrado' using errcode = 'P0002';
  end if;
  if not private.can_write(v_p.tenant_id, array['owner', 'admin', 'reception', 'doctor', 'doctor_collab']::public.tenant_role[]) then
    raise exception 'No tienes permiso para hacer presupuestos' using errcode = '42501';
  end if;
  v_me := private.my_membership(v_p.tenant_id);

  -- Doctor: el del presupuesto (al editar) o el tratante del paciente; la gerencia puede
  -- poner a otro; un doctor queda él mismo.
  v_fixed := case when p_quote is not null then coalesce(v_q.doctor_id, v_p.primary_doctor_id) else v_p.primary_doctor_id end;
  if v_me.role in ('doctor', 'doctor_collab') then
    v_doctor := coalesce(v_fixed, v_me.id);
  elsif v_me.role in ('owner', 'admin') then
    v_doctor := coalesce(p_doctor, v_fixed);
  else
    v_doctor := coalesce(v_fixed, p_doctor);
  end if;
  if not private.valid_doctor(v_p.tenant_id, v_doctor) then
    raise exception 'El doctor no es parte del equipo' using errcode = '22023';
  end if;

  -- Atendió: quien se indique del equipo; si no, el que ya tenía o quien captura.
  v_attended := coalesce(p_attended_by, v_q.attended_by, v_me.id);
  if not private.valid_member(v_p.tenant_id, v_attended) then
    raise exception 'Quien atendió no es parte del equipo' using errcode = '22023';
  end if;

  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 50 then
    raise exception 'Agrega al menos un tratamiento' using errcode = '22023';
  end if;

  select coalesce(sum(round((i ->> 'quantity')::integer * (i ->> 'unit_price')::numeric, 2)), 0) into v_total
  from jsonb_array_elements(p_items) i;
  if v_total < 0 then
    raise exception 'El total no puede ser negativo' using errcode = '22023';
  end if;
  if coalesce(p_installments, 0) > 0 and (coalesce(p_down_payment, 0) < 0 or p_down_payment > v_total) then
    raise exception 'El anticipo no puede ser mayor al total' using errcode = '22023';
  end if;

  if p_quote is null then
    update public.tenants set quote_seq = quote_seq + 1 where id = v_p.tenant_id returning quote_seq into v_pos;
    insert into public.quotes (tenant_id, folio, patient_id, doctor_id, attended_by, title, total, down_payment, installments, valid_until, notes, created_by)
    values (v_p.tenant_id, v_pos, v_p.id, v_doctor, v_attended, btrim(coalesce(p_title, '')), v_total,
      case when coalesce(p_installments, 0) > 0 then coalesce(p_down_payment, 0) else 0 end,
      coalesce(p_installments, 0), coalesce(p_valid_until, current_date + 30), nullif(btrim(p_notes), ''), (select auth.uid()))
    returning * into v_q;
  else
    update public.quotes set
      doctor_id = v_doctor,
      attended_by = v_attended,
      title = btrim(coalesce(p_title, '')),
      total = v_total,
      down_payment = case when coalesce(p_installments, 0) > 0 then coalesce(p_down_payment, 0) else 0 end,
      installments = coalesce(p_installments, 0),
      valid_until = coalesce(p_valid_until, valid_until),
      notes = nullif(btrim(p_notes), '')
    where id = p_quote
    returning * into v_q;
    delete from public.quote_items where quote_id = v_q.id;
  end if;

  v_pos := 0;
  for v_item in select value from jsonb_array_elements(p_items) loop
    if nullif(v_item ->> 'treatment_id', '') is not null and not exists (
      select 1 from public.treatments t where t.id = (v_item ->> 'treatment_id')::uuid and t.tenant_id = v_q.tenant_id
    ) then
      raise exception 'Tratamiento no encontrado' using errcode = 'P0002';
    end if;
    insert into public.quote_items (tenant_id, quote_id, position, treatment_id, concept, note, quantity, unit_price)
    values (v_q.tenant_id, v_q.id, v_pos, nullif(v_item ->> 'treatment_id', '')::uuid, btrim(v_item ->> 'concept'),
      btrim(coalesce(v_item ->> 'note', '')), (v_item ->> 'quantity')::integer, (v_item ->> 'unit_price')::numeric);
    v_pos := v_pos + 1;
  end loop;

  -- Paciente sin tratante: el doctor del presupuesto queda como su tratante.
  if v_p.primary_doctor_id is null and v_doctor is not null then
    update public.patients set primary_doctor_id = v_doctor where id = v_p.id;
    perform private.log_patient_access(v_p.tenant_id, v_p.id, 'update');
  end if;

  -- La gerencia puso a otro doctor que no es el tratante: queda en la auditoría.
  if v_p.primary_doctor_id is not null and v_doctor is distinct from v_p.primary_doctor_id
     and (p_quote is null or v_doctor is distinct from v_before) then
    perform private.write_audit(v_q.tenant_id, 'quote.doctor_override', 'quote', v_q.id::text);
  end if;

  perform private.write_audit(v_q.tenant_id, case when p_quote is null then 'quote.created' else 'quote.updated' end, 'quote', v_q.id::text);
  return v_q;
end;
$$;

revoke all on function private.valid_member(uuid, uuid) from public, anon, authenticated;
revoke all on function public.save_quote(uuid, uuid, uuid, jsonb, text, numeric, integer, date, text, uuid) from public, anon;
grant execute on function public.save_quote(uuid, uuid, uuid, jsonb, text, numeric, integer, date, text, uuid) to authenticated;
