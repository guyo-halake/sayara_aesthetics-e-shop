-- Customer messages are sent by the send-messages Edge Function, called every minute by
-- Supabase's scheduler, so sending never depends on a laptop or a paid n8n plan.
-- The shared secret lives in Supabase Vault (name: send_messages_secret), never in this file.
-- Safe to re-run.

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

do $$
begin
  if exists (select 1 from cron.job where jobname = 'send-customer-messages') then
    perform cron.unschedule('send-customer-messages');
  end if;
  perform cron.schedule('send-customer-messages', '* * * * *', $job$
    select net.http_post(
      url := 'https://kodxvzkmbqrkjhkfwafc.supabase.co/functions/v1/send-messages',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-sender-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'send_messages_secret')),
      body := '{}'::jsonb,
      timeout_milliseconds := 60000)
    where exists (
      select 1 from public.message_outbox
      where status in ('queued', 'sending') and created_at > now() - interval '2 days')
  $job$);
end
$$;
