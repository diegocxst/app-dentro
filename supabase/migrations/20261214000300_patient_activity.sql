-- =============================================================================
-- 0046 · Actividad del paciente (E4-A)
--
-- Reglas (aprobadas por Diego el 2026-12-14, ver docs/decisiones.md):
--   * La Actividad se calcula al momento con lo que ya se guarda; sin tabla nueva y
--     sin escrituras. Solo lectura: public.patient_activity(p_patient, p_limit).
--   * Quién la ve: quien puede ver al paciente (private.can_see_patient: doctores solo
--     sus pacientes; el superadmin no ve datos clínicos). Otra clínica o el
--     superadmin → P0002, igual que open_patient.
--   * Cada fuente respeta su propia regla de lectura:
--       - lead de origen: dueña, administración y recepción (como leads_select);
--       - citas: private.can_see_appointment (sucursal y doctor);
--       - notas de evolución firmadas: private.can_see_notes;
--       - tareas hechas: private.can_see_task;
--       - presupuestos y pagos: igual que la ficha y su RLS (quotes_select y
--         payments_select desde 0021): solo con private.sees_money; el pasante no
--         ve esos movimientos;
--       - documentos y notas: quien ve al paciente.
-- Qué entra (más reciente primero):
--   patient_created · lead_created · appointment_created · appointment_llego ·
--   appointment_no_asistio (a la hora de la cita, si ya pasó) · appointment_cancelada
--   (cuando se canceló) · quote_created · quote_sent · quote_<estado> (aceptado,
--   en_tratamiento, terminado, perdido; solo el estado vigente) · payment ·
--   payment_voided · document · note · evolution_signed · task_done.
-- Valores por omisión (propuestos por Claude, 2026-12-14):
--   * Paginación en servidor: p_limit de 1 a 200 (15 por omisión); «Ver más» pide más.
--   * No guarda bitácora de acceso: la ficha ya la guarda al abrirse (open_patient).
--   * Sin texto de notas ni motivos: solo el hecho, quién y cuándo.
-- Rollback: supabase/rollback/20261214000300_patient_activity.down.sql
-- =============================================================================

-- Nombre visible de una persona de la clínica a partir de su usuario.
create or replace function private.user_label(p_tenant uuid, p_user uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case when p_user is null then null else coalesce(
    (select private.titled_name(m.id, private.member_label(m.id))
     from public.memberships m where m.tenant_id = p_tenant and m.user_id = p_user),
    (select nullif(btrim(pr.full_name), '') from public.profiles pr where pr.id = p_user)) end;
$$;

create or replace function public.patient_activity(p_patient uuid, p_limit integer default 15)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_p public.patients;
  v_money boolean;
  v_lead boolean;
  v_notes boolean;
begin
  perform private.require_uid();
  if p_limit is null or p_limit < 1 or p_limit > 200 then
    raise exception 'Revisa cuántos movimientos pides' using errcode = '22023';
  end if;
  select * into v_p from public.patients where id = p_patient;
  if v_p.id is null or not private.can_see_patient(v_p.tenant_id, v_p.primary_doctor_id) then
    raise exception 'Paciente no encontrado' using errcode = 'P0002';
  end if;
  v_money := private.sees_money(v_p.tenant_id);
  v_lead := private.has_role(v_p.tenant_id, array['owner', 'admin', 'reception']::public.tenant_role[]);
  v_notes := private.can_see_notes(v_p.tenant_id);

  return (
    with ev(kind, at, ref, data) as (
      select 'patient_created', v_p.created_at, v_p.id,
        jsonb_build_object('source', v_p.source, 'by', private.user_label(v_p.tenant_id, v_p.created_by))
      union all
      select 'lead_created', l.created_at, l.id, jsonb_build_object('source', l.source)
      from public.leads l
      where v_lead and l.tenant_id = v_p.tenant_id and l.converted_patient_id = v_p.id
      union all
      select x.kind, x.at, a.id, jsonb_build_object(
          'appointment_kind', a.kind, 'starts_at', a.starts_at, 'treatment', t.name,
          'doctor', private.titled_name(a.doctor_id, private.member_label(a.doctor_id)))
      from public.appointments a
      left join public.treatments t on t.tenant_id = a.tenant_id and t.id = a.treatment_id
      cross join lateral (
        select 'appointment_created' as kind, a.created_at as at
        union all
        select 'appointment_' || a.status::text, a.starts_at
        where a.status in ('llego', 'no_asistio') and a.starts_at <= now()
        union all
        select 'appointment_cancelada', a.updated_at where a.status = 'cancelada'
      ) x
      where a.tenant_id = v_p.tenant_id and a.patient_id = v_p.id
        and private.can_see_appointment(a.tenant_id, a.branch_id, a.doctor_id)
      union all
      select x.kind, x.at, q.id, jsonb_build_object(
          'folio', q.folio, 'title', q.title, 'total', q.total)
      from public.quotes q
      cross join lateral (
        select 'quote_created' as kind, q.created_at as at
        union all
        select 'quote_sent', q.sent_at where q.sent_at is not null
        union all
        select 'quote_' || q.status::text, q.status_changed_at
        where q.status in ('aceptado', 'en_tratamiento', 'terminado', 'perdido') and q.status_changed_at is not null
      ) x
      where v_money and q.tenant_id = v_p.tenant_id and q.patient_id = v_p.id
      union all
      select x.kind, x.at, pm.id, jsonb_build_object(
          'folio', pm.folio, 'amount', pm.amount, 'method', pm.method,
          'by', private.user_label(pm.tenant_id, x.by))
      from public.payments pm
      cross join lateral (
        select 'payment' as kind, pm.paid_at as at, pm.registered_by as by
        union all
        select 'payment_voided', pm.voided_at, pm.voided_by where pm.voided_at is not null
      ) x
      where v_money and pm.tenant_id = v_p.tenant_id and pm.patient_id = v_p.id
      union all
      select 'document', d.created_at, d.id, jsonb_build_object(
          'document_kind', d.kind, 'name', d.name, 'by', private.user_label(d.tenant_id, d.uploaded_by))
      from public.patient_documents d
      where d.tenant_id = v_p.tenant_id and d.patient_id = v_p.id
      union all
      select 'note', n.created_at, n.id, jsonb_build_object('by', private.user_label(n.tenant_id, n.author_id))
      from public.patient_notes n
      where n.tenant_id = v_p.tenant_id and n.patient_id = v_p.id
      union all
      select 'evolution_signed', e.signed_at, e.id, jsonb_build_object(
          'by', private.titled_name(e.author_member, e.signer_name))
      from public.evolution_notes e
      where v_notes and e.tenant_id = v_p.tenant_id and e.patient_id = v_p.id and e.status = 'signed'
      union all
      select 'task_done', tk.done_at, tk.id, jsonb_build_object(
          'title', tk.title, 'by', private.user_label(tk.tenant_id, tk.done_by))
      from public.tasks tk
      where tk.tenant_id = v_p.tenant_id and tk.patient_id = v_p.id
        and tk.status = 'hecha' and tk.done_at is not null
        and private.can_see_task(tk.tenant_id, tk.assigned_to, tk.created_by, tk.patient_id, tk.lead_id)
    ),
    page as (
      select * from ev where at is not null
      order by at desc, kind, ref
      limit p_limit + 1
    )
    select jsonb_build_object(
      'items', coalesce((
        select jsonb_agg(jsonb_build_object('kind', kind, 'at', at, 'ref', ref) || data order by at desc, kind, ref)
        from (select * from page order by at desc, kind, ref limit p_limit) s
      ), '[]'::jsonb),
      'has_more', (select count(*) from page) > p_limit
    )
  );
end;
$$;

revoke all on function private.user_label(uuid, uuid) from public, anon, authenticated;
revoke all on function public.patient_activity(uuid, integer) from public, anon;
grant execute on function public.patient_activity(uuid, integer) to authenticated;
