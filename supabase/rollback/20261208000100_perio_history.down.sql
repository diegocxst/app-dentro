-- =============================================================================
-- ROLLBACK · 0030 · Periodonto simplificado e historial por fecha (HC-C2b)
-- Quita la tabla del periodonto (y sus capturas), record_perio_entries y regresa
-- odontogram(uuid) de la 0029.
-- =============================================================================
drop function if exists public.odontogram(uuid, timestamptz, text);
drop function if exists public.record_perio_entries(uuid, jsonb);
drop table if exists public.perio_entries;
drop function if exists private.perio_entry_guard();

-- Leer el odontograma: lo vigente y el historial (hasta 500 eventos). Queda en la bitácora.
-- 0029: cada marca vigente del plan dice en qué presupuesto vigente está (id y folio).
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
          'treatment_id', c.treatment_id, 'recorded_at', c.recorded_at, 'recorded_by', private.member_label(c.recorded_member),
          'quote', (select jsonb_build_object('id', q.id, 'folio', q.folio)
                    from public.quote_plan_entries l join public.quotes q on q.id = l.quote_id
                    where l.entry_id = c.id and q.status <> 'perdido'
                    order by q.created_at desc limit 1))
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

revoke all on function public.odontogram(uuid) from public, anon;
grant execute on function public.odontogram(uuid) to authenticated;
