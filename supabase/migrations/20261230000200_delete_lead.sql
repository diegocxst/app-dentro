-- =============================================================================
-- 0065 · E6-A3 · Eliminar un lead
--
-- Reglas (aprobadas por Diego el 2026-12-30, ver docs/decisiones.md):
--   * Quien dejó sus datos puede pedir que los eliminen: la gerencia borra el lead AL MOMENTO,
--     con motivo y sin vuelta atrás. Cambia el «sin borrado» de 0013, solo para leads.
-- Valores por omisión (Claude; Diego los confirma en la prueba guiada):
--   * El motivo se elige de una lista: un texto libre podría dejar datos de la persona en la
--     auditoría.
--   * Se van con él su historial, sus tareas, sus avisos y sus citas canceladas o a las que no
--     asistió.
--   * No se elimina si ya es paciente (su expediente se conserva; se atiende con ARCO) ni si tiene
--     una valoración pendiente o a la que llegó.
-- Rollback: supabase/rollback/20261230000200_delete_lead.down.sql
-- =============================================================================

create function public.delete_lead(p_lead uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_l public.leads := private.require_lead_worker(p_lead);
begin
  perform private.require_manager(v_l.tenant_id);
  if p_reason is null or p_reason not in ('solicitud', 'duplicado', 'prueba', 'otro') then
    raise exception 'Elige el motivo' using errcode = '22023';
  end if;
  -- Con el lead bloqueado nadie lo convierte ni le agenda mientras se borra.
  select * into v_l from public.leads where id = p_lead for update;
  if v_l.id is null then
    raise exception 'Lead no encontrado' using errcode = 'P0002';
  end if;
  if v_l.status = 'convertido' then
    raise exception 'Este lead ya es paciente' using errcode = '22023';
  end if;
  if exists (select 1 from public.appointments a where a.tenant_id = v_l.tenant_id and a.lead_id = v_l.id
             and a.status not in ('cancelada', 'no_asistio')) then
    raise exception 'Este lead tiene una valoración pendiente o a la que llegó' using errcode = '22023';
  end if;

  delete from public.appointments where tenant_id = v_l.tenant_id and lead_id = v_l.id;
  delete from public.leads where id = v_l.id;
  perform private.write_audit(v_l.tenant_id, 'lead.deleted', 'lead', v_l.id::text, jsonb_build_object('reason', p_reason));
end;
$$;
revoke all on function public.delete_lead(uuid, text) from public, anon;
grant execute on function public.delete_lead(uuid, text) to authenticated;
