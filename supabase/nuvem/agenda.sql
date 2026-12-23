-- Roda uma vez no projeto da nuvem, depois de publicar a função "rotina".
-- Antes: guarde no Vault os segredos rotina_url e rotina_secret (o mesmo valor de ROTINA_SECRET da função).
create extension if not exists pg_cron;
create extension if not exists pg_net;
select cron.schedule('rotina', '*/5 * * * *', $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'rotina_url'),
    headers := jsonb_build_object('x-rotina', (select decrypted_secret from vault.decrypted_secrets where name = 'rotina_secret')),
    timeout_milliseconds := 20000);
$$);
select cron.schedule('limpar-historico', '0 6 * * *', $$ delete from cron.job_run_details where end_time < now() - interval '7 days' $$);
