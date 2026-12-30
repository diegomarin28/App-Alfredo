-- Reloj de los recordatorios con hora. Se corre A MANO, una sola vez, en Supabase > SQL Editor, después de aplicar
-- la migración 0011 y de desplegar la app. No es una migración: lleva un secreto que no puede estar en el repo.
-- Antes de correrlo, reemplazar en el editor (NO en este archivo):
--   <CRON_SECRET>  el mismo valor que tiene en Vercel
--   <URL>          la dirección final de la app, sin barra al final (ej. https://ejemplo.vercel.app)

create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net;

select vault.create_secret('<CRON_SECRET>', 'alfredo_cron_secret');

-- Cada minuto; llama a la app solo si hay algún aviso para mandar.
select cron.schedule('alfredo-recordatorios', '* * * * *', $$
  select net.http_get(
    url := '<URL>/api/cron/recordatorios',
    headers := jsonb_build_object('Authorization', 'Bearer ' ||
      (select decrypted_secret from vault.decrypted_secrets where name = 'alfredo_cron_secret')),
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

-- Si cambia CRON_SECRET en Vercel:
-- select vault.update_secret((select id from vault.secrets where name = 'alfredo_cron_secret'), '<NUEVO>');
