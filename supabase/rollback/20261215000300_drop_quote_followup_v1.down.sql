-- Rollback de 0050: regresa la versión de un argumento de mark_quote_followup, igual a 0005.

create or replace function public.mark_quote_followup(p_quote uuid)
returns public.quotes
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_q public.quotes := private.require_quote_writer(p_quote);
begin
  update public.quotes set last_followup_at = now() where id = p_quote returning * into v_q;
  perform private.write_audit(v_q.tenant_id, 'quote.followup', 'quote', v_q.id::text);
  return v_q;
end;
$$;

revoke all on function public.mark_quote_followup(uuid) from public, anon;
grant execute on function public.mark_quote_followup(uuid) to authenticated;
