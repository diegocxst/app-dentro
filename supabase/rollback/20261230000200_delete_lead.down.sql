-- Reversa de 20261230000200_delete_lead: los leads vuelven a no poder eliminarse. Lo ya borrado no regresa.
drop function if exists public.delete_lead(uuid, text);
