-- =============================================================================
-- ROLLBACK de 20261126000300_quote_doctor_attended.sql
-- SOLO en desarrollo con datos ficticios y con aprobación explícita de Diego. NUNCA en
-- producción. Se pierde «Atendió» de los presupuestos. Los doctores tratantes asignados
-- desde un presupuesto se conservan (son datos válidos del modelo anterior).
-- =============================================================================
begin;

drop function if exists public.save_quote(uuid, uuid, uuid, jsonb, text, numeric, integer, date, text, uuid);
drop function if exists private.valid_member(uuid, uuid);
drop index if exists public.quotes_attended_by_idx;
alter table public.quotes drop constraint quotes_attended_by_fk, drop column attended_by;

-- save_quote como estaba (0015).
create or replace function public.save_quote(
  p_quote uuid,
  p_patient uuid,
  p_doctor uuid,
  p_items jsonb,
  p_title text default '',
  p_down_payment numeric default 0,
  p_installments integer default 0,
  p_valid_until date default null,
  p_notes text default null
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
  v_doctor uuid := p_doctor;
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

  select * into v_p from public.patients where id = p_patient;
  if v_p.id is null or not private.can_see_patient(v_p.tenant_id, v_p.primary_doctor_id) then
    raise exception 'Paciente no encontrado' using errcode = 'P0002';
  end if;
  if not private.can_write(v_p.tenant_id, array['owner', 'admin', 'reception', 'doctor', 'doctor_collab']::public.tenant_role[]) then
    raise exception 'No tienes permiso para hacer presupuestos' using errcode = '42501';
  end if;
  v_me := private.my_membership(v_p.tenant_id);
  if v_me.role in ('doctor', 'doctor_collab') then
    v_doctor := v_me.id;
  end if;
  if not private.valid_doctor(v_p.tenant_id, v_doctor) then
    raise exception 'El doctor no es parte del equipo' using errcode = '22023';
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
    insert into public.quotes (tenant_id, folio, patient_id, doctor_id, title, total, down_payment, installments, valid_until, notes, created_by)
    values (v_p.tenant_id, v_pos, v_p.id, v_doctor, btrim(coalesce(p_title, '')), v_total,
      case when coalesce(p_installments, 0) > 0 then coalesce(p_down_payment, 0) else 0 end,
      coalesce(p_installments, 0), coalesce(p_valid_until, current_date + 30), nullif(btrim(p_notes), ''), (select auth.uid()))
    returning * into v_q;
  else
    update public.quotes set
      doctor_id = v_doctor,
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

  perform private.write_audit(v_q.tenant_id, case when p_quote is null then 'quote.created' else 'quote.updated' end, 'quote', v_q.id::text);
  return v_q;
end;
$$;

revoke all on function public.save_quote(uuid, uuid, uuid, jsonb, text, numeric, integer, date, text) from public, anon;
grant execute on function public.save_quote(uuid, uuid, uuid, jsonb, text, numeric, integer, date, text) to authenticated;

commit;
