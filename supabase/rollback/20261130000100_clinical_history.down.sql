-- =============================================================================
-- ROLLBACK de 20261130000100_clinical_history.sql
-- SOLO en desarrollo con datos ficticios y con aprobación explícita de Diego. NUNCA en
-- producción. Se niega si ya hay antecedentes guardados (son datos clínicos: retención de
-- 5 años). Se pierden los datos de identificación nuevos y el n.º de expediente.
-- =============================================================================
begin;

do $$
begin
  if exists (select 1 from public.clinical_history_versions)
     or exists (select 1 from public.patient_access_log where action in ('history_view', 'history_update')) then
    raise exception 'Ya hay historia clínica o accesos a ella: no se puede revertir';
  end if;
end $$;

drop function if exists public.patient_alerts(uuid);
drop function if exists public.clinical_history(uuid);
drop function if exists public.validate_clinical_history(uuid);
drop function if exists public.save_clinical_history(uuid, jsonb, boolean);
drop function if exists public.set_patient_identity(uuid, public.patient_sex, text, text, text, text, text, text, text, text, text);
drop function if exists private.member_label(uuid);
drop function if exists private.require_history_complete(public.patients, jsonb);
drop function if exists private.can_validate_history(uuid);
drop function if exists private.history_alerts(jsonb);
drop function if exists private.valid_history_content(jsonb);

drop table public.clinical_history_versions;
drop function if exists private.history_is_immutable();

alter table public.patient_access_log drop constraint patient_access_log_action_check;
alter table public.patient_access_log add constraint patient_access_log_action_check
  check (action in ('create', 'view', 'update', 'archive', 'unarchive', 'note', 'export'));

drop trigger if exists patients_record_number_before_insert on public.patients;
drop function if exists private.assign_record_number();
alter table public.patients
  drop constraint patients_record_number_key,
  drop column record_number,
  drop column sex,
  drop column curp,
  drop column address,
  drop column occupation,
  drop column marital_status,
  drop column emergency_name,
  drop column emergency_phone,
  drop column guardian_name,
  drop column guardian_relationship,
  drop column guardian_phone;
alter table public.tenants drop column record_seq;
drop type public.patient_sex;

commit;
