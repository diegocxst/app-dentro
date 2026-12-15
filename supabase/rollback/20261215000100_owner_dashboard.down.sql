-- =============================================================================
-- ROLLBACK · 20261215000100_owner_dashboard (0048, Tablero del dueño, E5 · M9)
-- Solo lectura: quitar la función no toca datos.
-- =============================================================================

drop function if exists public.owner_dashboard(uuid, text);
