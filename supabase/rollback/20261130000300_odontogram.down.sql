-- =============================================================================
-- ROLLBACK de 20261130000300_odontogram.sql
-- SOLO en desarrollo con datos ficticios y con aprobación explícita de Diego. NUNCA en
-- producción. Se niega si ya hay marcas en el odontograma (datos clínicos).
-- =============================================================================
begin;

do $$
begin
  if exists (select 1 from public.odontogram_entries) then
    raise exception 'Ya hay marcas en el odontograma: no se puede revertir';
  end if;
end $$;

drop function if exists public.odontogram(uuid);
drop function if exists public.void_odontogram_entry(uuid, text);
drop function if exists public.record_odontogram_entries(uuid, jsonb);
drop function if exists private.can_mark_odontogram(uuid);
drop table public.odontogram_entries;
drop function if exists private.odontogram_entry_guard();
drop function if exists private.valid_surface(smallint, text);
drop function if exists private.valid_fdi(smallint);

commit;
