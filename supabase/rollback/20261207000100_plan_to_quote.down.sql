-- =============================================================================
-- ROLLBACK de 20261207000100_plan_to_quote.sql
-- SOLO en desarrollo con datos ficticios y con aprobación explícita de Diego. NUNCA en
-- producción. Se pierden las ligas entre partidas y marcas del plan (las partidas y las
-- marcas se conservan).
-- =============================================================================
begin;

drop trigger if exists quotes_reopen_release_plan on public.quotes;
drop function if exists private.quote_reopen_release_plan();
drop table if exists public.quote_plan_entries;
alter table public.quote_items drop constraint if exists quote_items_tenant_id_key;

-- save_quote como estaba (0025).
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

-- odontogram como estaba (0028).
-- Leer el odontograma: lo vigente y el historial (hasta 500 eventos). Queda en la bitácora.
create or replace function public.odontogram(p_patient uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_p public.patients;
begin
  perform private.require_uid();
  select * into v_p from public.patients where id = p_patient;
  if v_p.id is null or not private.can_see_patient(v_p.tenant_id, v_p.primary_doctor_id) then
    raise exception 'Paciente no encontrado' using errcode = 'P0002';
  end if;
  perform private.log_patient_access(v_p.tenant_id, v_p.id, 'history_view');
  return (
    with active as (
      select e.* from public.odontogram_entries e
      where e.patient_id = v_p.id and e.status = 'active'
    ),
    -- «Sano» deja atrás los hallazgos anteriores de la pieza.
    healthy as (
      select tooth, max(seq) as seq from active where condition = 'sano' group by tooth
    ),
    live as (
      select a.* from active a left join healthy h on h.tooth = a.tooth
      where a.layer = 'plan' or h.seq is null or a.seq >= h.seq
    ),
    cur as (
      select distinct on (tooth, layer, coalesce(surface, '-')) *
      from live order by tooth, layer, coalesce(surface, '-'), seq desc
    )
    select jsonb_build_object(
      'can_mark', private.can_mark_odontogram(v_p.tenant_id),
      'current', coalesce((select jsonb_agg(jsonb_build_object(
          'id', c.id, 'tooth', c.tooth, 'surface', c.surface, 'condition', c.condition, 'layer', c.layer,
          'treatment_id', c.treatment_id, 'recorded_at', c.recorded_at, 'recorded_by', private.member_label(c.recorded_member))
          order by c.tooth, c.layer, c.surface) from cur c where c.condition <> 'sano'), '[]'::jsonb),
      'log', coalesce((select jsonb_agg(jsonb_build_object(
          'id', l.id, 'tooth', l.tooth, 'surface', l.surface, 'condition', l.condition, 'layer', l.layer, 'status', l.status,
          'recorded_at', l.recorded_at, 'recorded_by', private.member_label(l.recorded_member),
          'voided_at', l.voided_at, 'voided_by', private.member_label(l.voided_member), 'void_reason', l.void_reason)
          order by l.seq desc)
        from (select * from public.odontogram_entries where patient_id = v_p.id order by seq desc limit 500) l), '[]'::jsonb)
    )
  );
end;
$$;

commit;
