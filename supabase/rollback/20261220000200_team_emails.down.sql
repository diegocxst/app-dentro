-- =============================================================================
-- ROLLBACK · 20261220000200_team_emails (0061, correo del equipo). No borra datos.
-- =============================================================================
drop function if exists public.list_team_emails(uuid);
