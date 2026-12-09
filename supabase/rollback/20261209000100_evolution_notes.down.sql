-- Rollback de 0034 · Notas de evolución con adendas (HC-D1).
-- ⚠️ Borra todas las notas y adendas: solo para pruebas locales o antes de usarlas.

drop function public.evolution_notes(uuid, integer, bigint);
drop function public.add_evolution_addendum(uuid, text);
drop function public.discard_evolution_note(uuid, text);
drop function public.sign_evolution_note(uuid);
drop function public.save_evolution_note(uuid, jsonb, uuid, uuid, uuid);
drop function private.check_note_links(public.patients, uuid, uuid);
drop function private.require_note_for_write(uuid);
drop function private.require_note_writer(uuid);
drop function private.can_see_notes(uuid);

drop table public.evolution_note_addenda;
drop table public.evolution_notes;

drop function private.evolution_addendum_guard();
drop function private.evolution_note_guard();
drop function private.note_fingerprint(jsonb, uuid, uuid, timestamptz, text, text, timestamptz);
drop function private.valid_note_content(jsonb);
drop function private.note_text(jsonb, integer);
