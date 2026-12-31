-- Reloj de los recordatorios con hora: cada minuto, si hay algún aviso para mandar, llama a la app.
-- Va DESPUÉS de la 0011 y de publicar la app. Se puede correr de nuevo entera (por ejemplo, si cambia la dirección).
-- El secreto lo genera la base y queda en Vault: no está en el repo ni hay que copiarlo a ningún lado.
create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net;

select vault.create_secret(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 'alfredo_reloj')
where not exists (select 1 from vault.secrets where name = 'alfredo_reloj');

-- La app pregunta si el secreto que le llegó es este. Solo la puede llamar el servidor (service_role).
create or replace function public.es_secreto_reloj(secreto text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from vault.decrypted_secrets s where s.name = 'alfredo_reloj' and s.decrypted_secret = secreto)
$$;
revoke all on function public.es_secreto_reloj(text) from public, anon, authenticated;
grant execute on function public.es_secreto_reloj(text) to service_role;

select cron.schedule('alfredo-recordatorios', '* * * * *', $$
  select net.http_get(
    url := 'https://app-alfredo.vercel.app/api/cron/recordatorios',
    headers := jsonb_build_object('Authorization', 'Bearer ' ||
      (select decrypted_secret from vault.decrypted_secrets where name = 'alfredo_reloj')),
    timeout_milliseconds := 20000)
  where exists (select 1 from public.recordatorios where avisar_en <= now());
$$);

-- El historial del reloj crece con cada vuelta: los domingos se borra lo de más de 7 días.
select cron.schedule('alfredo-limpiar-reloj', '0 6 * * 0',
  $$ delete from cron.job_run_details where end_time < now() - interval '7 days' $$);

-- ¿Anda? Últimas vueltas, y últimas respuestas de la app (200 = bien, 401 = el secreto no coincide):
-- select status, return_message, start_time from cron.job_run_details order by start_time desc limit 10;
-- select status_code, content, error_msg, created from net._http_response order by created desc limit 10;

-- Frenarlo:
-- select cron.unschedule('alfredo-recordatorios');
-- select cron.unschedule('alfredo-limpiar-reloj');
