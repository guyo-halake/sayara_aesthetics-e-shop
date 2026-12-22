-- Phone/desktop push alerts for store admins when a website order is placed.
-- Requires the notify-order Edge Function. Safe to re-run.

create extension if not exists pg_net;

alter table public.orders add column if not exists admin_notified_at timestamptz;

create table if not exists public.push_subscriptions (
  endpoint text primary key check (endpoint like 'https://%'),
  store_id uuid not null references public.stores(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);
create index if not exists push_subscriptions_store_idx on public.push_subscriptions (store_id);

alter table public.push_subscriptions enable row level security;
drop policy if exists "Store members manage own push subscriptions" on public.push_subscriptions;
create policy "Store members manage own push subscriptions"
  on public.push_subscriptions for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and public.is_store_member(store_id));

revoke all on public.push_subscriptions from anon;
grant select, insert, update, delete on public.push_subscriptions to authenticated;

create or replace function public.notify_admins_of_order()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- The function sends at most one alert per real order, so the call carries only the id.
  perform net.http_post(
    url := 'https://kodxvzkmbqrkjhkfwafc.supabase.co/functions/v1/notify-order',
    body := jsonb_build_object('order_id', new.id),
    headers := '{"Content-Type": "application/json"}'::jsonb
  );
  return null;
exception when others then
  -- A notification problem must never stop a customer from ordering.
  raise warning 'Order notification failed: %', sqlerrm;
  return null;
end;
$$;
revoke all on function public.notify_admins_of_order() from public, anon, authenticated;

drop trigger if exists orders_notify_admins on public.orders;
create trigger orders_notify_admins
  after update of status on public.orders
  for each row
  when (old.status = 'draft' and new.status = 'pending_confirmation' and new.checkout_token is not null)
  execute function public.notify_admins_of_order();

notify pgrst, 'reload schema';
