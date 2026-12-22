-- Customer messages on WhatsApp and email. The database writes each message into an
-- outbox; the shop's n8n workflow collects them every minute, sends them (WhatsApp
-- through WAHA, email through SMTP) and reports back. Staff edit the wording in the
-- admin page. Safe to re-run.

create table if not exists public.message_templates (
  store_id uuid not null references public.stores(id) on delete cascade,
  event text not null check (event in (
    'welcome', 'order_received', 'payment_received', 'order_confirmed',
    'order_packaging', 'order_on_the_way', 'order_delivered', 'order_cancelled'
  )),
  channel text not null check (channel in ('whatsapp', 'email')),
  enabled boolean not null default true,
  subject text not null default '' check (length(subject) <= 200),
  body text not null check (length(body) between 1 and 2000),
  updated_at timestamptz not null default now(),
  primary key (store_id, event, channel)
);

create table if not exists public.message_outbox (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  event text not null,
  channel text not null check (channel in ('whatsapp', 'email')),
  recipient text not null,
  subject text not null default '',
  body text not null,
  order_id uuid references public.orders(id) on delete cascade,
  customer_id uuid references public.store_customers(id) on delete set null,
  status text not null default 'queued' check (status in ('queued', 'sending', 'sent', 'failed')),
  attempts integer not null default 0,
  last_error text,
  created_at timestamptz not null default now(),
  claimed_at timestamptz,
  sent_at timestamptz
);
create index if not exists message_outbox_waiting_idx on public.message_outbox (created_at) where status in ('queued', 'sending');
create index if not exists message_outbox_store_idx on public.message_outbox (store_id, created_at desc);
create index if not exists message_outbox_order_idx on public.message_outbox (order_id, event);

alter table public.message_templates enable row level security;
alter table public.message_outbox enable row level security;
revoke all on public.message_templates from anon, authenticated;
revoke all on public.message_outbox from anon, authenticated;
grant select, update on public.message_templates to authenticated;
grant select on public.message_outbox to authenticated;

drop policy if exists "Store members read message templates" on public.message_templates;
create policy "Store members read message templates"
  on public.message_templates for select to authenticated
  using (public.is_store_member(store_id));
drop policy if exists "Store members edit message templates" on public.message_templates;
create policy "Store members edit message templates"
  on public.message_templates for update to authenticated
  using (public.is_store_member(store_id))
  with check (public.is_store_member(store_id));
drop policy if exists "Store members read sent messages" on public.message_outbox;
create policy "Store members read sent messages"
  on public.message_outbox for select to authenticated
  using (public.is_store_member(store_id));

-- Starting wording. Words in {braces} are filled in for each customer.
insert into public.message_templates (store_id, event, channel, subject, body)
select s.id, t.event, t.channel, t.subject, t.body
from public.stores s
cross join (values
  ('welcome', 'whatsapp', '',
   E'Hi {first_name}, welcome to {shop}! 🌸\n\nYour account is ready. Your bag, wishlist and orders are now saved, so you can pick up where you left off on any phone or laptop.\n\nKeep browsing: {shop_link}\n\nAny question, just reply to this message.'),
  ('welcome', 'email', 'Welcome to {shop}',
   E'Hi {first_name},\n\nWelcome to {shop}. Your account is ready: your bag, wishlist and orders are saved, so you can pick up where you left off on any device.\n\nKeep browsing: {shop_link}\n\nWith love,\n{shop}'),
  ('order_received', 'whatsapp', '',
   E'Hi {first_name}, thank you for your order! 🛍️\n\nOrder {order_number}\n{items}\nTotal: {total}\n{payment_line}\n\nDelivery: {delivery}\n\nFollow your order: {track_link}'),
  ('order_received', 'email', 'We received your order {order_number}',
   E'Hi {first_name},\n\nThank you for shopping with {shop}. Here is your order:\n\nOrder {order_number}\n{items}\nTotal: {total}\n{payment_line}\n\nDelivery: {delivery}\n\nFollow your order: {track_link}\n\nWith love,\n{shop}'),
  ('payment_received', 'whatsapp', '',
   E'Payment received ✅\n\nWe got {amount} for order {order_number}. Thank you, {first_name}! We will start preparing it now.\n\n{track_link}'),
  ('payment_received', 'email', 'Payment received for {order_number}',
   E'Hi {first_name},\n\nWe received {amount} for order {order_number}. Thank you! We will start preparing it now.\n\nFollow your order: {track_link}\n\n{shop}'),
  ('order_confirmed', 'whatsapp', '',
   E'Good news, {first_name}: order {order_number} is confirmed. We will let you know as soon as it is packed.\n\n{track_link}'),
  ('order_confirmed', 'email', 'Order {order_number} is confirmed',
   E'Hi {first_name},\n\nOrder {order_number} is confirmed. We will let you know as soon as it is packed.\n\nFollow your order: {track_link}\n\n{shop}'),
  ('order_packaging', 'whatsapp', '',
   E'Your order {order_number} is being packed with care 🎀\n\n{track_link}'),
  ('order_packaging', 'email', 'Order {order_number} is being packed',
   E'Hi {first_name},\n\nYour order {order_number} is being packed with care. Next stop: on its way to you.\n\nFollow your order: {track_link}\n\n{shop}'),
  ('order_on_the_way', 'whatsapp', '',
   E'Order {order_number} is on its way to you 🚚\n\n{courier_line}Delivery: {delivery}\n\n{track_link}'),
  ('order_on_the_way', 'email', 'Order {order_number} is on its way',
   E'Hi {first_name},\n\nYour order {order_number} is on its way.\n\n{courier_line}Delivery: {delivery}\n\nFollow your order: {track_link}\n\n{shop}'),
  ('order_delivered', 'whatsapp', '',
   E'Order {order_number} has been delivered 🌸\n\nThank you for shopping with {shop}, {first_name}. We would love to hear what you think: {track_link}'),
  ('order_delivered', 'email', 'Order {order_number} was delivered',
   E'Hi {first_name},\n\nYour order {order_number} has been delivered. Thank you for shopping with {shop}!\n\nTell us what you think: {track_link}\n\n{shop}'),
  ('order_cancelled', 'whatsapp', '',
   E'Hi {first_name}, order {order_number} has been cancelled. If this is a surprise or you already paid, just reply here and we will sort it out.'),
  ('order_cancelled', 'email', 'Order {order_number} was cancelled',
   E'Hi {first_name},\n\nOrder {order_number} has been cancelled. If this is a surprise or you already paid, reply to this email and we will sort it out.\n\n{shop}')
) as t(event, channel, subject, body)
on conflict (store_id, event, channel) do nothing;

-- Fills the {words} in a template.
create or replace function public.fill_message(p_text text, p_values jsonb)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_text text := coalesce(p_text, '');
  v_item record;
begin
  for v_item in select key, value from jsonb_each_text(p_values) loop
    v_text := replace(v_text, '{' || v_item.key || '}', coalesce(v_item.value, ''));
  end loop;
  return v_text;
end;
$$;

create or replace function public.queue_customer_message(
  p_store_id uuid, p_event text, p_phone text, p_email text, p_values jsonb,
  p_order_id uuid default null, p_customer_id uuid default null
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_template public.message_templates;
  v_store public.stores;
  v_values jsonb;
  v_recipient text;
  v_count integer := 0;
begin
  select * into v_store from public.stores where id = p_store_id;
  if not found then return 0; end if;
  -- Each order gets each message once, even if a stage is set back and forth.
  if p_order_id is not null and exists (
    select 1 from public.message_outbox m where m.order_id = p_order_id and m.event = p_event
  ) then
    return 0;
  end if;

  v_values := jsonb_build_object(
    'shop', v_store.name,
    'shop_link', coalesce(nullif(v_store.settings ->> 'site_url', ''), 'https://sayaraaesthetics.azurewebsites.net')
  ) || coalesce(p_values, '{}'::jsonb);

  for v_template in
    select * from public.message_templates t
    where t.store_id = p_store_id and t.event = p_event and t.enabled
    order by t.channel
  loop
    v_recipient := case v_template.channel
      when 'whatsapp' then public.normalize_kenyan_phone(p_phone)
      else nullif(lower(btrim(coalesce(p_email, ''))), '')
    end;
    continue when v_recipient is null;
    insert into public.message_outbox (store_id, event, channel, recipient, subject, body, order_id, customer_id)
    values (p_store_id, p_event, v_template.channel, v_recipient,
      public.fill_message(v_template.subject, v_values),
      public.fill_message(v_template.body, v_values),
      p_order_id, p_customer_id);
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

-- Everything an order message can mention.
create or replace function public.order_message_values(o public.orders)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'first_name', split_part(btrim(o.customer_name), ' ', 1),
    'name', o.customer_name,
    'order_number', o.order_number,
    'total', o.currency_code || ' ' || to_char(o.total_amount, 'FM999,999,990'),
    'items', coalesce((
      select string_agg('• ' || i.product_name_snapshot
        || case when coalesce(i.variant_label, '') <> '' then ' (' || i.variant_label || ')' else '' end
        || ' × ' || i.quantity, E'\n' order by i.created_at)
      from public.order_items i where i.order_id = o.id), ''),
    'payment_line', case o.payment_method
      when 'cash_on_delivery' then 'Payment: ' || o.currency_code || ' ' || to_char(o.total_amount, 'FM999,999,990') || ' on delivery'
      when 'card' then 'Payment: bank card'
      else 'Payment: M-Pesa'
    end,
    'delivery', concat_ws(', ',
      nullif(o.pickup_provider, ''),
      nullif(o.delivery_address, ''),
      nullif(o.delivery_town, ''),
      nullif(o.delivery_county, ''),
      nullif(o.delivery_window, '')),
    'courier_line', case when coalesce(o.tracking_carrier, '') <> '' or coalesce(o.tracking_number, '') <> ''
      then concat_ws(' · ', nullif(o.tracking_carrier, ''), nullif(o.tracking_number, '')) || E'\n'
      else '' end,
    'track_link', coalesce(nullif(s.settings ->> 'site_url', ''), 'https://sayaraaesthetics.azurewebsites.net')
      || '/track?order=' || o.order_number
  )
  from public.stores s where s.id = o.store_id;
$$;

create or replace function public.message_on_new_customer()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.user_id is not null then
    perform public.queue_customer_message(new.store_id, 'welcome', new.phone, new.email,
      jsonb_build_object('first_name', split_part(btrim(new.full_name), ' ', 1), 'name', new.full_name),
      null, new.id);
  end if;
  return null;
end;
$$;

drop trigger if exists store_customers_welcome_message on public.store_customers;
create trigger store_customers_welcome_message
  after insert on public.store_customers
  for each row execute function public.message_on_new_customer();

create or replace function public.message_on_order_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_stage integer := public.order_stage(new.status, new.delivery_status);
  v_before integer := public.order_stage(old.status, old.delivery_status);
  v_event text;
begin
  if new.order_number is null or new.status = 'draft' then return null; end if;

  if old.status = 'draft' then
    v_event := 'order_received';
  elsif new.status = 'cancelled' and old.status <> 'cancelled' then
    v_event := 'order_cancelled';
  elsif new.status <> 'cancelled' and v_stage > v_before then
    v_event := case v_stage
      when 2 then 'order_confirmed'
      when 3 then 'order_packaging'
      when 4 then case when new.delivery_status = 'out_for_delivery' then 'order_on_the_way' end
      when 5 then 'order_delivered'
    end;
  end if;
  if v_event is null then return null; end if;

  perform public.queue_customer_message(new.store_id, v_event, new.customer_phone, new.customer_email,
    public.order_message_values(new), new.id, new.customer_id);
  return null;
end;
$$;

drop trigger if exists orders_customer_messages on public.orders;
create trigger orders_customer_messages
  after update of status, delivery_status on public.orders
  for each row execute function public.message_on_order_change();

create or replace function public.message_on_payment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders;
begin
  if new.status <> 'received' or (tg_op = 'UPDATE' and old.status = 'received') then return null; end if;
  select * into v_order from public.orders where id = new.order_id;
  if not found or v_order.order_number is null then return null; end if;
  perform public.queue_customer_message(new.store_id, 'payment_received', v_order.customer_phone, v_order.customer_email,
    public.order_message_values(v_order)
      || jsonb_build_object('amount', new.currency_code || ' ' || to_char(new.amount, 'FM999,999,990')),
    v_order.id, v_order.customer_id);
  return null;
end;
$$;

drop trigger if exists payments_customer_messages on public.payments;
create trigger payments_customer_messages
  after insert or update of status on public.payments
  for each row execute function public.message_on_payment();

-- n8n takes up to p_limit waiting messages. One left "sending" for 10 minutes is
-- taken again; after 5 tries it is marked failed.
create or replace function public.claim_customer_messages(p_limit integer default 20)
returns table (id uuid, channel text, recipient text, subject text, body text)
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.message_outbox m
  set status = 'failed', last_error = coalesce(m.last_error, 'No answer from the sender')
  where m.status = 'sending' and m.attempts >= 5 and m.claimed_at < now() - interval '10 minutes';

  return query
  with picked as (
    select m.id from public.message_outbox m
    where (m.status = 'queued' or (m.status = 'sending' and m.claimed_at < now() - interval '10 minutes'))
      and m.attempts < 5
      and m.created_at > now() - interval '2 days'
    order by m.created_at
    limit least(greatest(coalesce(p_limit, 20), 1), 50)
    for update skip locked
  )
  update public.message_outbox m
  set status = 'sending', attempts = m.attempts + 1, claimed_at = now()
  from picked
  where m.id = picked.id
  returning m.id, m.channel, m.recipient, m.subject, m.body;
end;
$$;

create or replace function public.finish_customer_message(p_id uuid, p_sent boolean, p_error text default null)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.message_outbox
  set status = case when p_sent then 'sent' when attempts >= 5 then 'failed' else 'queued' end,
      sent_at = case when p_sent then now() end,
      last_error = case when p_sent then null else left(coalesce(p_error, 'Not sent'), 500) end
  where id = p_id and status = 'sending';
$$;

revoke all on function public.fill_message(text, jsonb) from public, anon, authenticated;
revoke all on function public.queue_customer_message(uuid, text, text, text, jsonb, uuid, uuid) from public, anon, authenticated;
revoke all on function public.order_message_values(public.orders) from public, anon, authenticated;
revoke all on function public.message_on_new_customer() from public, anon, authenticated;
revoke all on function public.message_on_order_change() from public, anon, authenticated;
revoke all on function public.message_on_payment() from public, anon, authenticated;
revoke all on function public.claim_customer_messages(integer) from public, anon, authenticated;
revoke all on function public.finish_customer_message(uuid, boolean, text) from public, anon, authenticated;
grant execute on function public.claim_customer_messages(integer) to service_role;
grant execute on function public.finish_customer_message(uuid, boolean, text) to service_role;
grant select, update on public.message_outbox to service_role;
