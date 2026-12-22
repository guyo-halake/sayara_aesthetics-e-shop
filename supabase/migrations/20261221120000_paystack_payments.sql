-- Paystack payments: M-Pesa prompts and cards. The browser never writes here; only the
-- paystack edge function does, after asking Paystack itself. Safe to re-run.

create table if not exists public.online_payments (
  reference text primary key,
  store_id uuid not null,
  order_id uuid not null,
  method text not null check (method in ('mpesa', 'card')),
  amount numeric(12, 2) not null check (amount > 0),
  currency_code text not null,
  status text not null default 'started' check (status in ('started', 'paid', 'failed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (order_id, store_id) references public.orders(id, store_id) on delete cascade
);
create index if not exists online_payments_order_idx on public.online_payments (order_id, created_at desc);
create index if not exists online_payments_started_idx on public.online_payments (created_at) where status = 'started';

alter table public.online_payments enable row level security;
revoke all on public.online_payments from anon, authenticated;
grant select on public.online_payments to authenticated;
drop policy if exists "Store members read online payments" on public.online_payments;
create policy "Store members read online payments"
  on public.online_payments for select to authenticated
  using (public.is_store_member(store_id));

-- Opens a payment for what is still due. The amount always comes from the order.
create or replace function public.start_online_payment(
  p_store_id uuid, p_order_number text, p_phone text, p_method text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders;
  v_due numeric(12, 2);
  v_reference text;
begin
  if p_method is null or p_method not in ('mpesa', 'card') then raise exception 'INVALID_PAYMENT_METHOD'; end if;
  select * into v_order from public.orders o
  where o.store_id = p_store_id
    and o.order_number = upper(btrim(p_order_number))
    and o.status not in ('draft', 'cancelled')
    and public.normalize_kenyan_phone(o.customer_phone) = public.normalize_kenyan_phone(p_phone)
  for update;
  if not found then raise exception 'ORDER_NOT_FOUND'; end if;

  select v_order.total_amount - coalesce(sum(p.amount), 0) into v_due
  from public.payments p where p.order_id = v_order.id and p.status = 'received';
  if v_due <= 0 then raise exception 'ALREADY_PAID'; end if;

  -- Each start can ring a phone, so one order cannot be used to pester somebody.
  if (select count(*) from public.online_payments x
    where x.order_id = v_order.id and x.created_at > now() - interval '15 minutes') >= 6 then
    raise exception 'TOO_MANY_PAYMENTS';
  end if;

  v_reference := v_order.order_number || '-' || upper(left(replace(gen_random_uuid()::text, '-', ''), 12));
  insert into public.online_payments (reference, store_id, order_id, method, amount, currency_code)
  values (v_reference, p_store_id, v_order.id, p_method, v_due, v_order.currency_code);
  if v_order.payment_method is distinct from p_method then
    update public.orders set payment_method = p_method where id = v_order.id;
  end if;

  return jsonb_build_object('reference', v_reference, 'amount', v_due, 'currency', v_order.currency_code,
    'email', coalesce(v_order.customer_email, ''), 'order_number', v_order.order_number,
    'earlier', (select coalesce(jsonb_agg(jsonb_build_object('reference', x.reference, 'created_at', x.created_at)), '[]'::jsonb)
      from public.online_payments x
      where x.order_id = v_order.id and x.status = 'started' and x.reference <> v_reference));
end;
$$;

-- Called with what Paystack reported. Money is recorded once, and as the amount really paid.
create or replace function public.finish_online_payment(
  p_reference text, p_paid boolean, p_amount numeric, p_currency text, p_channel text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_payment public.online_payments;
begin
  select * into v_payment from public.online_payments where reference = p_reference for update;
  if not found then return 'unknown'; end if;
  if v_payment.status = 'paid' then return 'paid'; end if;

  if not p_paid then
    update public.online_payments set status = 'failed', updated_at = now() where reference = p_reference;
    return 'failed';
  end if;
  if p_currency is distinct from v_payment.currency_code or coalesce(p_amount, 0) <= 0 then
    raise exception 'PAYMENT_MISMATCH';
  end if;

  update public.online_payments set status = 'paid', updated_at = now() where reference = p_reference;
  insert into public.payments
    (store_id, order_id, method, status, amount, currency_code, provider_reference, received_at, notes)
  values (v_payment.store_id, v_payment.order_id,
    case when p_channel = 'card' then 'card' when p_channel = 'mobile_money' then 'mpesa' else v_payment.method end,
    'received', p_amount, p_currency, p_reference, now(), 'Paid online with Paystack. Confirmed automatically.');
  -- Touching the order refreshes the open admin page.
  update public.orders set updated_at = now() where id = v_payment.order_id;
  return 'paid';
end;
$$;

revoke all on function public.start_online_payment(uuid, text, text, text) from public, anon, authenticated;
revoke all on function public.finish_online_payment(text, boolean, numeric, text, text) from public, anon, authenticated;
grant execute on function public.start_online_payment(uuid, text, text, text) to service_role;
grant execute on function public.finish_online_payment(text, boolean, numeric, text, text) to service_role;
grant select, update on public.online_payments to service_role;

-- Catches payments where the customer closed the page before it could confirm.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron')
    and exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_cron;
    create extension if not exists pg_net with schema extensions;
    perform cron.schedule('check-paystack-payments', '*/2 * * * *', $job$
      select net.http_post(
        url := 'https://kodxvzkmbqrkjhkfwafc.supabase.co/functions/v1/paystack',
        body := '{"action":"sweep"}'::jsonb,
        headers := '{"Content-Type": "application/json"}'::jsonb)
      where exists (select 1 from public.online_payments where status = 'started')
    $job$);
  end if;
end
$$;

notify pgrst, 'reload schema';
