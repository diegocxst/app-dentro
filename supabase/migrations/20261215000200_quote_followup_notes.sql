-- =============================================================================
-- 0049 · Seguimiento con nota y presupuestos en tarjetas (E5-B)
--
-- Reglas (pedido de Diego del 2026-12-15, ver docs/decisiones.md):
--   * «Registrar seguimiento» pide una NOTA OBLIGATORIA (1 a 300 caracteres, 22023 si
--     falta): public.mark_quote_followup(p_quote, p_note). Cada seguimiento se guarda en
--     public.quote_followups (no se edita ni se borra) con fecha y quién; además actualiza
--     quotes.last_followup_at como antes. Mismos permisos que antes
--     (private.require_quote_writer). Auditoría sin la nota.
--   * La versión de un argumento public.mark_quote_followup(p_quote) SE QUEDA mientras
--     app.dentro.mx la use (mismo Supabase); se quita en una migración después de publicar.
--   * Lectura del historial: public.list_quote_followups(p_quote), lo más reciente
--     primero, hasta 50; lo ve quien ve el presupuesto (ve al paciente y ve montos), si no
--     P0002. RLS de la tabla igual que quotes_select.
--   * owner_dashboard suma 'stages': presentados, en duda y aceptados (aceptado, en
--     tratamiento o terminado) del periodo, cada uno con su total y hasta 4 tarjetas
--     (folio, título, paciente, etapa, monto y días desde que se presentó), los más
--     recientes primero. Solo para quien ve montos (recepción: null). Lo demás igual a 0048.
-- Rollback: supabase/rollback/20261215000200_quote_followup_notes.down.sql
-- =============================================================================

create table public.quote_followups (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  quote_id uuid not null,
  patient_id uuid not null,
  note text not null check (coalesce(char_length(btrim(note)), 0) between 1 and 300),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (tenant_id, id),
  foreign key (tenant_id, quote_id) references public.quotes (tenant_id, id) on delete cascade,
  foreign key (tenant_id, patient_id) references public.patients (tenant_id, id) on delete cascade
);
create index quote_followups_quote_idx on public.quote_followups (tenant_id, quote_id, created_at desc);

alter table public.quote_followups enable row level security;
revoke all on public.quote_followups from anon, authenticated;
grant select on public.quote_followups to authenticated;
create policy quote_followups_select on public.quote_followups
  for select to authenticated
  using ((select private.can_see_patient_id(patient_id)) and (select private.sees_money(tenant_id)));

-- Los seguimientos no se editan ni se borran.
create or replace function private.quote_followup_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Un seguimiento no se modifica' using errcode = '42501';
end;
$$;
create trigger quote_followups_guard before update or delete on public.quote_followups
  for each row execute function private.quote_followup_guard();

create or replace function public.mark_quote_followup(p_quote uuid, p_note text)
returns public.quotes
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_q public.quotes := private.require_quote_writer(p_quote);
begin
  if coalesce(char_length(btrim(p_note)), 0) not between 1 and 300 then
    raise exception 'Escribe qué pasó en el seguimiento' using errcode = '22023';
  end if;
  if v_q.status not in ('presentado', 'en_duda') then
    raise exception 'Solo se da seguimiento a presupuestos presentados o en duda' using errcode = '22023';
  end if;
  insert into public.quote_followups (tenant_id, quote_id, patient_id, note, created_by)
  values (v_q.tenant_id, v_q.id, v_q.patient_id, btrim(p_note), (select auth.uid()));
  update public.quotes set last_followup_at = now() where id = p_quote returning * into v_q;
  perform private.write_audit(v_q.tenant_id, 'quote.followup', 'quote', v_q.id::text);
  return v_q;
end;
$$;

create or replace function public.list_quote_followups(p_quote uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_q public.quotes;
begin
  perform private.require_uid();
  select * into v_q from public.quotes where id = p_quote;
  if v_q.id is null or not private.can_see_patient_id(v_q.patient_id) or not private.sees_money(v_q.tenant_id) then
    raise exception 'Presupuesto no encontrado' using errcode = 'P0002';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', f.id, 'note', f.note, 'created_at', f.created_at,
        'by', private.user_label(f.tenant_id, f.created_by)) order by f.created_at desc, f.id)
    from (select * from public.quote_followups x
          where x.tenant_id = v_q.tenant_id and x.quote_id = v_q.id
          order by x.created_at desc, x.id limit 50) f), '[]'::jsonb);
end;
$$;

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
      select q.id, q.folio, q.title, q.status, q.total, p.full_name as patient,
        floor(extract(epoch from now() - coalesce(q.sent_at, q.created_at)) / 86400)::integer as days,
        case when q.status = 'presentado' then 'presented'
             when q.status = 'en_duda' then 'in_doubt'
             when q.status in ('aceptado', 'en_tratamiento', 'terminado') then 'accepted' end as stage
      from public.quotes q
      join public.patients p on p.tenant_id = q.tenant_id and p.id = q.patient_id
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
      'stages', case when v_money then (
        select jsonb_object_agg(st.stage, jsonb_build_object(
          'count', (select count(*) from fq where fq.stage = st.stage),
          'items', coalesce((
            select jsonb_agg(jsonb_build_object('quote_id', s.id, 'folio', s.folio, 'title', s.title, 'patient', s.patient,
                'status', s.status, 'total', s.total, 'days', s.days) order by s.days, s.folio desc)
            from (select * from fq where fq.stage = st.stage order by days, folio desc limit 4) s), '[]'::jsonb)))
        from unnest(array['presented', 'in_doubt', 'accepted']) as st(stage)) end,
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

revoke all on function private.quote_followup_guard() from public, anon, authenticated;
revoke all on function public.mark_quote_followup(uuid, text) from public, anon;
grant execute on function public.mark_quote_followup(uuid, text) to authenticated;
revoke all on function public.list_quote_followups(uuid) from public, anon;
grant execute on function public.list_quote_followups(uuid) to authenticated;
