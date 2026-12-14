-- =============================================================================
-- ROLLBACK · 20261214000300_patient_activity (0046, Actividad del paciente, E4-A)
-- Solo lectura: quitar las dos funciones no toca datos.
-- =============================================================================

drop function if exists public.patient_activity(uuid, integer);
drop function if exists private.user_label(uuid, uuid);
