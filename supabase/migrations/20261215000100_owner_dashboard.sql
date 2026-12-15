-- =============================================================================
-- 0048 · Tablero del dueño (E5 · M9)
--
-- Reglas (aprobadas por Diego el 2026-12-15, ver docs/decisiones.md):
--   * Una RPC de solo lectura, public.owner_dashboard(p_tenant, p_period), que calcula
--     todo en el servidor con los permisos del rol. Sin tablas nuevas y sin escrituras.
--   * Periodo: 'week' (desde el lunes), 'month' (desde el día 1, el de omisión en la app)
--     o 'year' (desde el 1 de enero), hasta hoy, en la zona horaria de la clínica.
--     Otro valor → 22023.
--   * Roles:
--       - dueña/dueño y administración: todo;
--       - recepción: inasistencias y la lista de presupuestos sin seguimiento, SIN montos
--         (los campos de dinero llegan en null);
--       - doctores, colaboradores, pasantes, otra clínica y el superadmin → 42501
--         (los doctores siguen con su resumen).
-- Qué devuelve:
--   * collected: lo cobrado (pagos no anulados, como Cobros) del periodo y del periodo
--     anterior hasta el mismo día (p. ej. 1–15 dic contra 1–15 nov).
--   * open: presupuestos por cerrar (presentado o en duda) hoy: cantidad y monto.
--   * no_shows: citas del periodo que ya pasaron, con «No asistió», y cuántas citas
--     pasadas no canceladas hubo (para el %). Respeta las sucursales de cada quien
--     (private.can_see_appointment).
--   * receivable: saldos por cobrar (aceptado, en tratamiento o terminado, total menos
--     lo aplicado) y cuántos pacientes deben.
--   * funnel: presupuestos del periodo por la fecha en que se presentaron (sent_at; si
--     no tiene, la de creación), como los reportes del equipo: presentados (no borrador),
--     en duda, aceptados (aceptado, en tratamiento o terminado) y en tratamiento.
--   * followup: presupuestos sin seguimiento = presentado o en duda, con 3 días o más
--     desde el último seguimiento (o desde que se enviaron) y sin una tarea pendiente
--     de ese presupuesto para hoy o después. Total, monto y los 5 de mayor monto.
--   * doctors: lo cobrado por doctor en el periodo = lo aplicado a sus presupuestos
--     (como Comisiones); hasta 10, de mayor a menor.
-- Sin bitácora de acceso ni auditoría (no abre fichas). Rollback:
-- supabase/rollback/20261215000100_owner_dashboard.down.sql
-- =============================================================================

create or replace function public.owner_dashboard(p_tenant uuid, p_period text default 'month')
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_money boolean;
  v_tz text;
  v_today date;
  v_step interval;
  v_from date;
  v_prev_from date;
  v_prev_to date;
begin
  perform private.require_uid();
  if private.has_role(p_tenant, array['owner', 'admin']::public.tenant_role[]) then
    v_money := true;
  elsif private.has_role(p_tenant, array['reception']::public.tenant_role[]) then
    v_money := false;
  else
    raise exception 'Sin acceso' using errcode = '42501';
  end if;
  if p_period is null or p_period not in ('week', 'month', 'year') then
    raise exception 'Revisa el periodo' using errcode = '22023';
  end if;

  v_tz := private.tenant_tz(p_tenant);
  v_today := (now() at time zone v_tz)::date;
  v_step := ('1 ' || p_period)::interval;
  v_from := date_trunc(p_period, v_today)::date;
  v_prev_from := (v_from - v_step)::date;
  v_prev_to := (v_today - v_step)::date;

  return (
    with fu as (
      select q.id, q.folio, q.title, q.total, q.patient_id, p.full_name as patient,
        private.titled_name(q.doctor_id, private.member_label(q.doctor_id)) as doctor,
        floor(extract(epoch from now() - coalesce(q.last_followup_at, q.sent_at, q.status_changed_at)) / 86400)::integer as days
      from public.quotes q
      join public.patients p on p.tenant_id = q.tenant_id and p.id = q.patient_id
      where q.tenant_id = p_tenant and q.status in ('presentado', 'en_duda')
        and coalesce(q.last_followup_at, q.sent_at, q.status_changed_at) <= now() - interval '3 days'
        and not exists (
          select 1 from public.tasks t
          where t.tenant_id = q.tenant_id and t.quote_id = q.id
            and t.status = 'pendiente' and t.due_date >= v_today)
    ),
    fq as (
      select q.status, q.total from public.quotes q
      where v_money and q.tenant_id = p_tenant and q.status <> 'borrador'
        and (coalesce(q.sent_at, q.created_at) at time zone v_tz)::date between v_from and v_today
    ),
    ap as (
      select a.status from public.appointments a
      where a.tenant_id = p_tenant and a.status <> 'cancelada' and a.starts_at <= now()
        and (a.starts_at at time zone v_tz)::date between v_from and v_today
        and private.can_see_appointment(a.tenant_id, a.branch_id, a.doctor_id)
    ),
    owed as (
      select q.patient_id, q.total - private.quote_paid(q.id) as balance
      from public.quotes q
      where v_money and q.tenant_id = p_tenant and q.status in ('aceptado', 'en_tratamiento', 'terminado')
    ),
    docs as (
      select a.doctor_id, sum(a.amount) as amount
      from public.payment_allocations a
      where v_money and a.tenant_id = p_tenant and a.voided_at is null
        and (a.applied_at at time zone v_tz)::date between v_from and v_today
      group by a.doctor_id
    )
    select jsonb_build_object(
      'period', p_period,
      'from', v_from,
      'to', v_today,
      'prev_from', v_prev_from,
      'prev_to', v_prev_to,
      'sees_money', v_money,
      'collected', case when v_money then jsonb_build_object(
        'amount', (select coalesce(sum(x.amount), 0) from public.payments x
                   where x.tenant_id = p_tenant and x.voided_at is null
                     and (x.paid_at at time zone v_tz)::date between v_from and v_today),
        'prev_amount', (select coalesce(sum(x.amount), 0) from public.payments x
                        where x.tenant_id = p_tenant and x.voided_at is null
                          and (x.paid_at at time zone v_tz)::date between v_prev_from and v_prev_to)) end,
      'open', case when v_money then (
        select jsonb_build_object('count', count(*), 'amount', coalesce(sum(q.total), 0))
        from public.quotes q where q.tenant_id = p_tenant and q.status in ('presentado', 'en_duda')) end,
      'no_shows', (
        select jsonb_build_object('count', count(*) filter (where ap.status = 'no_asistio'), 'of', count(*)) from ap),
      'receivable', case when v_money then (
        select jsonb_build_object('amount', coalesce(sum(balance) filter (where balance > 0), 0),
          'patients', count(distinct patient_id) filter (where balance > 0))
        from owed) end,
      'funnel', case when v_money then (
        select jsonb_build_object(
          'presented', count(*), 'presented_amount', coalesce(sum(total), 0),
          'in_doubt', count(*) filter (where status = 'en_duda'),
          'in_doubt_amount', coalesce(sum(total) filter (where status = 'en_duda'), 0),
          'accepted', count(*) filter (where status in ('aceptado', 'en_tratamiento', 'terminado')),
          'accepted_amount', coalesce(sum(total) filter (where status in ('aceptado', 'en_tratamiento', 'terminado')), 0),
          'in_treatment', count(*) filter (where status = 'en_tratamiento'),
          'in_treatment_amount', coalesce(sum(total) filter (where status = 'en_tratamiento'), 0))
        from fq) end,
      'followup', jsonb_build_object(
        'count', (select count(*) from fu),
        'amount', case when v_money then (select coalesce(sum(total), 0) from fu) end,
        'items', coalesce((
          select jsonb_agg(jsonb_build_object(
              'quote_id', s.id, 'folio', s.folio, 'title', s.title, 'patient_id', s.patient_id,
              'patient', s.patient, 'doctor', s.doctor, 'days', s.days,
              'total', case when v_money then s.total end)
            order by s.total desc, s.days desc, s.folio)
          from (select * from fu order by total desc, days desc, folio limit 5) s), '[]'::jsonb)),
      'doctors', case when v_money then coalesce((
        select jsonb_agg(jsonb_build_object(
            'doctor_id', d.doctor_id,
            'name', case when d.doctor_id is null then null
                         else private.titled_name(d.doctor_id, private.member_label(d.doctor_id)) end,
            'amount', d.amount) order by d.amount desc, d.doctor_id)
        from (select * from docs order by amount desc, doctor_id limit 10) d), '[]'::jsonb) end
    )
  );
end;
$$;

revoke all on function public.owner_dashboard(uuid, text) from public, anon;
grant execute on function public.owner_dashboard(uuid, text) to authenticated;
