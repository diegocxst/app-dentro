-- =============================================================================
-- 0050 · Quitar el seguimiento sin nota (limpieza de E5-B)
--
-- Reglas (Diego, 2026-12-15, «Sí, hazla» después de publicar E5):
--   * Se borra la versión de un argumento public.mark_quote_followup(p_quote) de 0005.
--     Solo quedaba para la versión anterior de app.dentro.mx; desde la publicación de
--     3df20fa la app usa únicamente public.mark_quote_followup(p_quote, p_note), con
--     nota obligatoria (0049). Así nadie registra un seguimiento sin decir qué pasó.
--   * La versión con nota, la tabla quote_followups y sus permisos no cambian.
-- Rollback: supabase/rollback/20261215000300_drop_quote_followup_v1.down.sql
-- =============================================================================

drop function if exists public.mark_quote_followup(uuid);
