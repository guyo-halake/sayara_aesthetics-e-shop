-- ============================================================================
-- Sayara: every migration from 21 Dec 2026 onward, in order.
-- Paste the whole file into the Supabase SQL Editor and press Run.
-- Each part checks what already exists, so it is safe to run again even if
-- some of these were applied before. Fixes "column store_customers.username
-- does not exist" and adds order deleting and saved-cart visitor details.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 20261221090000_storefront_checkout.sql
-- ---------------------------------------------------------------------------
-- Storefront checkout: server-priced orders, stock reservation, tracking and
-- customer-submitted M-Pesa references. Safe to re-run.

alter table public.orders
  add column if not exists order_number text,
  add column if not exists checkout_token uuid,
  add column if not exists recipient_email text,
  add column if not exists delivery_country text not null default 'Kenya',
  add column if not exists delivery_window text,
  add column if not exists delivery_contact text;

-- Parcel services that drop at a stage (Super Metro, Pickup Mtaani) need the stage
-- and a time; riders (Uber, Bolt) go to the door.
alter table public.delivery_methods
  add column if not exists needs_stage boolean not null default true;
update public.delivery_methods set needs_stage = false
where needs_stage and (name ilike '%uber%' or name ilike '%bolt%');

alter table public.order_items
  add column if not exists variant_label text not null default '';

create unique index if not exists orders_store_order_number_idx
  on public.orders (store_id, order_number) where order_number is not null;
create unique index if not exists orders_store_checkout_token_idx
  on public.orders (store_id, checkout_token) where checkout_token is not null;

create table if not exists public.store_order_counters (
  store_id uuid primary key references public.stores(id) on delete cascade,
  last_number integer not null default 0
);
-- No policies: only the security definer functions below may touch it.
alter table public.store_order_counters enable row level security;
revoke all on public.store_order_counters from anon, authenticated;

create or replace function public.normalize_kenyan_phone(p_phone text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when d ~ '^254[17][0-9]{8}$' then d
    when d ~ '^2540[17][0-9]{8}$' then '254' || substr(d, 5)
    when d ~ '^0[17][0-9]{8}$' then '254' || substr(d, 2)
    when d ~ '^[17][0-9]{8}$' then '254' || d
  end
  from (select regexp_replace(coalesce(p_phone, ''), '\D', '', 'g') as d) digits;
$$;

-- fee_status: 'free' (threshold reached), 'set' (admin fee applies),
-- 'to_confirm' (no fee configured for the zone; the shop confirms it).
create or replace function public.quote_delivery_fee(
  p_store_id uuid,
  p_county text,
  p_subtotal numeric
)
returns table (delivery_fee numeric, fee_status text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_threshold numeric := 0;
  v_fee numeric;
  v_county text := regexp_replace(lower(btrim(coalesce(p_county, ''))), '\s+(city|county)$', '');
begin
  select case when jsonb_typeof(s.settings -> 'free_delivery_threshold') = 'number'
    then (s.settings ->> 'free_delivery_threshold')::numeric else 0 end
  into v_threshold
  from public.stores s
  where s.id = p_store_id and s.is_published;

  if v_threshold > 0 and p_subtotal >= v_threshold then
    return query select 0::numeric, 'free'::text;
    return;
  end if;

  select z.delivery_fee into v_fee
  from public.delivery_zones z
  cross join lateral (
    select exists (
      select 1 from unnest(string_to_array(z.region, ',')) part
      where regexp_replace(lower(btrim(part)), '\s+(city|county)$', '') = v_county
    ) as is_local
  ) m
  where z.store_id = p_store_id
    and z.is_active
    and (m.is_local or lower(btrim(z.region)) = 'kenya')
  order by m.is_local desc, z.created_at
  limit 1;

  if coalesce(v_fee, 0) > 0 then
    return query select v_fee, 'set'::text;
  else
    return query select 0::numeric, 'to_confirm'::text;
  end if;
end;
$$;

create or replace function public.place_store_order(
  p_store_id uuid,
  p_checkout_token uuid,
  p_items jsonb,
  p_details jsonb,
  p_expected_total numeric
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_store public.stores;
  v_order public.orders;
  v_product public.products;
  v_item record;
  v_phone text := public.normalize_kenyan_phone(p_details ->> 'phone');
  v_name text := left(btrim(coalesce(p_details ->> 'full_name', '')), 120);
  v_email text := left(lower(btrim(coalesce(p_details ->> 'email', ''))), 200);
  v_payment text := p_details ->> 'payment_method';
  v_method text := p_details ->> 'delivery_method';
  v_county text := left(btrim(coalesce(p_details ->> 'county', '')), 80);
  v_town text := left(btrim(coalesce(p_details ->> 'town', '')), 120);
  v_address text := left(btrim(coalesce(p_details ->> 'address', '')), 300);
  v_provider text := nullif(left(btrim(coalesce(p_details ->> 'pickup_provider', '')), 80), '');
  v_recipient text := nullif(left(btrim(coalesce(p_details ->> 'recipient_name', '')), 120), '');
  v_country text := coalesce(nullif(btrim(p_details ->> 'country'), ''), 'Kenya');
  v_window text := nullif(left(btrim(coalesce(p_details ->> 'delivery_window', '')), 60), '');
  v_contact text := nullif(left(btrim(coalesce(p_details ->> 'delivery_contact', '')), 200), '');
  v_needs_stage boolean := false;
  v_subtotal numeric(12, 2) := 0;
  v_fee numeric(12, 2);
  v_number integer;
  v_prefix text;
begin
  if p_checkout_token is null then
    raise exception 'INVALID_ORDER: missing checkout token';
  end if;
  -- A double tap or a retry after a dropped connection returns the same order.
  perform pg_advisory_xact_lock(hashtextextended(p_checkout_token::text, 0));

  select * into v_store from public.stores where id = p_store_id and is_published;
  if not found then raise exception 'STORE_UNAVAILABLE'; end if;

  select * into v_order from public.orders
  where store_id = p_store_id and checkout_token = p_checkout_token;
  if found then
    return jsonb_build_object('order_number', v_order.order_number, 'total_amount', v_order.total_amount);
  end if;

  if v_name = '' or v_town = '' or v_county = '' or v_address = '' then
    raise exception 'INVALID_ORDER: missing contact or delivery details';
  end if;
  if v_phone is null then raise exception 'INVALID_PHONE'; end if;
  if v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    raise exception 'INVALID_EMAIL';
  end if;
  if v_payment is null or v_payment not in ('mpesa', 'card', 'cash_on_delivery') then
    raise exception 'INVALID_PAYMENT_METHOD';
  end if;
  if v_method is null or v_method not in ('delivery', 'pickup') then
    raise exception 'INVALID_DELIVERY_METHOD';
  end if;
  -- Other countries are listed on the form, but the shop only delivers in Kenya for now.
  if v_country <> 'Kenya' then raise exception 'COUNTRY_UNAVAILABLE'; end if;
  if v_method = 'pickup' then
    select m.needs_stage into v_needs_stage from public.delivery_methods m
    where m.store_id = p_store_id and m.is_active and m.name = v_provider;
    if not found then raise exception 'INVALID_DELIVERY_METHOD'; end if;
    if v_needs_stage and v_window is null then
      raise exception 'INVALID_ORDER: choose a delivery time';
    end if;
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array'
    or jsonb_array_length(p_items) not between 1 and 50 then
    raise exception 'INVALID_ORDER: cart is empty or too large';
  end if;

  -- Orders reserve stock, so one phone number cannot hold it repeatedly.
  perform pg_advisory_xact_lock(hashtextextended(p_store_id::text || v_phone, 1));
  if (
    select count(*) from public.orders o
    where o.store_id = p_store_id
      and o.customer_phone = '+' || v_phone
      and o.status = 'pending_confirmation'
      and o.created_at > now() - interval '1 hour'
  ) >= 5 then
    raise exception 'TOO_MANY_ORDERS';
  end if;

  insert into public.orders (
    store_id, order_source, status, currency_code, customer_name, customer_email,
    customer_phone, customer_whatsapp, total_amount, checkout_token,
    payment_method, delivery_method, delivery_address, delivery_county, delivery_town,
    delivery_instructions, pickup_provider, recipient_name, recipient_email,
    recipient_phone, recipient_note, delivery_country, delivery_window, delivery_contact
  ) values (
    p_store_id, 'web', 'draft', v_store.currency_code, v_name, v_email,
    '+' || v_phone, '+' || v_phone, 0, p_checkout_token,
    v_payment, v_method, v_address, v_county, v_town,
    nullif(left(btrim(coalesce(p_details ->> 'instructions', '')), 500), ''),
    case when v_method = 'pickup' then v_provider end,
    v_recipient,
    case when v_recipient is not null then nullif(left(btrim(coalesce(p_details ->> 'recipient_email', '')), 200), '') end,
    case when v_recipient is not null then '+' || public.normalize_kenyan_phone(p_details ->> 'recipient_phone') end,
    case when v_recipient is not null then nullif(left(btrim(coalesce(p_details ->> 'recipient_note', '')), 500), '') end,
    v_country,
    case when v_needs_stage then v_window end,
    case when v_method = 'pickup' then v_contact end
  ) returning * into v_order;

  -- Ordering by product keeps concurrent checkouts from deadlocking.
  for v_item in
    select i.product_id, sum(i.quantity)::integer as quantity,
      left(coalesce(max(btrim(i.variant)), ''), 80) as variant
    from jsonb_to_recordset(p_items) as i(product_id uuid, quantity integer, variant text)
    group by i.product_id
    order by i.product_id
  loop
    if v_item.quantity is null or v_item.quantity < 1 then
      raise exception 'INVALID_ORDER: invalid quantity';
    end if;
    select * into v_product from public.products
    where id = v_item.product_id and store_id = p_store_id
      and is_active and is_test_data = v_store.is_test_store
    for update;
    -- A zero price means the product has not been priced yet, not that it is free.
    if not found or v_product.final_price <= 0 then raise exception 'PRODUCT_UNAVAILABLE'; end if;
    if v_product.stock_count < v_item.quantity then
      raise exception 'OUT_OF_STOCK: %', v_product.name;
    end if;

    insert into public.order_items (
      store_id, order_id, product_id, product_name_snapshot, product_type_snapshot,
      quantity, base_unit_price, unit_price, line_total, product_image_snapshot, variant_label
    ) values (
      p_store_id, v_order.id, v_product.id, v_product.name, v_product.product_type,
      v_item.quantity, v_product.base_price, v_product.final_price,
      v_product.final_price * v_item.quantity, v_product.image_url, v_item.variant
    );
    insert into public.inventory_movements (store_id, product_id, quantity_change, reason, note, order_id)
    values (p_store_id, v_product.id, -v_item.quantity, 'sale', 'Website order', v_order.id);
    v_subtotal := v_subtotal + v_product.final_price * v_item.quantity;
  end loop;

  select q.delivery_fee into v_fee
  from public.quote_delivery_fee(p_store_id, v_county, v_subtotal) q;

  -- Never charge a total the customer did not see.
  if p_expected_total is null or p_expected_total <> v_subtotal + v_fee then
    raise exception 'PRICE_CHANGED';
  end if;

  insert into public.store_order_counters as c (store_id, last_number)
  values (p_store_id, 1)
  on conflict (store_id) do update set last_number = c.last_number + 1
  returning last_number into v_number;
  v_prefix := coalesce(nullif(upper(regexp_replace(v_store.logo_text, '[^a-zA-Z0-9]', '', 'g')), ''), 'ORDER');

  update public.orders
  set order_number = v_prefix || '-' || lpad(v_number::text, greatest(4, length(v_number::text)), '0')
        || '-' || to_char(now() at time zone v_store.timezone, 'YY'),
      status = 'pending_confirmation',
      subtotal_amount = v_subtotal,
      delivery_fee = v_fee,
      total_amount = v_subtotal + v_fee
  where id = v_order.id
  returning * into v_order;

  insert into public.order_events (store_id, order_id, event_type, new_status, actor_type)
  values (p_store_id, v_order.id, 'order_placed', 'pending_confirmation', 'customer');

  return jsonb_build_object('order_number', v_order.order_number, 'total_amount', v_order.total_amount);
end;
$$;

-- Links a rating to the exact item that was bought, so each item is rated once.
alter table public.product_reviews
  add column if not exists order_item_id uuid unique references public.order_items(id) on delete set null;

-- Records the code as a pending payment. Only an admin can mark it received.
create or replace function public.submit_order_payment(
  p_store_id uuid,
  p_order_number text,
  p_phone text,
  p_reference text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders;
  v_reference text := upper(btrim(coalesce(p_reference, '')));
begin
  if v_reference !~ '^[A-Z0-9]{8,12}$' then raise exception 'INVALID_REFERENCE'; end if;

  select * into v_order from public.orders o
  where o.store_id = p_store_id
    and o.order_number = upper(btrim(p_order_number))
    and o.status not in ('draft', 'cancelled')
    and public.normalize_kenyan_phone(o.customer_phone) = public.normalize_kenyan_phone(p_phone)
  for update;
  if not found then raise exception 'ORDER_NOT_FOUND'; end if;

  if exists (select 1 from public.payments p
    where p.store_id = p_store_id and p.provider_reference = v_reference) then
    raise exception 'REFERENCE_ALREADY_USED';
  end if;
  if (select count(*) from public.payments p
    where p.order_id = v_order.id and p.status = 'pending') >= 3 then
    raise exception 'TOO_MANY_REFERENCES';
  end if;

  insert into public.payments (store_id, order_id, method, status, amount, currency_code, provider_reference, notes)
  values (p_store_id, v_order.id, 'mpesa', 'pending', v_order.total_amount, v_order.currency_code,
    v_reference, 'Code submitted by customer. Check it against your M-Pesa statement.');
  insert into public.order_events (store_id, order_id, event_type, new_status, actor_type)
  values (p_store_id, v_order.id, 'payment_code_submitted', v_order.status, 'customer');
end;
$$;

-- Cancelling returns reserved stock; reopening reserves it again.
create or replace function public.sync_order_stock_on_cancel()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'cancelled' then
    insert into public.inventory_movements (store_id, product_id, quantity_change, reason, note, order_id, created_by)
    select new.store_id, m.product_id, -sum(m.quantity_change)::integer, 'return', 'Order cancelled', new.id, auth.uid()
    from public.inventory_movements m
    where m.order_id = new.id and m.store_id = new.store_id
    group by m.product_id
    having sum(m.quantity_change) < 0;
  else
    insert into public.inventory_movements (store_id, product_id, quantity_change, reason, note, order_id, created_by)
    select new.store_id, i.product_id, -sum(i.quantity)::integer, 'sale', 'Order reopened', new.id, auth.uid()
    from public.order_items i
    where i.order_id = new.id and i.product_id is not null
      and exists (select 1 from public.inventory_movements m
        where m.order_id = new.id and m.product_id = i.product_id)
    group by i.product_id;
  end if;
  return null;
end;
$$;

drop trigger if exists orders_sync_stock_on_cancel on public.orders;
create trigger orders_sync_stock_on_cancel
  after update of status on public.orders
  for each row
  when (old.status is distinct from new.status and 'cancelled' in (old.status, new.status))
  execute function public.sync_order_stock_on_cancel();

revoke all on function public.sync_order_stock_on_cancel() from public, anon, authenticated;
revoke all on function public.place_store_order(uuid, uuid, jsonb, jsonb, numeric) from public;
-- Only someone who received the item can rate it. It stays hidden until an admin publishes it.
create or replace function public.submit_order_review(
  p_store_id uuid,
  p_order_number text,
  p_phone text,
  p_order_item_id uuid,
  p_rating integer,
  p_comment text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item record;
begin
  if p_rating is null or p_rating not between 1 and 5 then raise exception 'INVALID_RATING'; end if;

  select i.id, i.product_id, o.customer_name into v_item
  from public.orders o
  join public.order_items i on i.order_id = o.id
  join public.products p on p.id = i.product_id and p.store_id = o.store_id
  where o.store_id = p_store_id
    and o.order_number = upper(btrim(p_order_number))
    and public.normalize_kenyan_phone(o.customer_phone) = public.normalize_kenyan_phone(p_phone)
    and i.id = p_order_item_id
    and o.status <> 'cancelled'
    and (o.status = 'fulfilled' or o.delivery_status = 'delivered');
  if not found then raise exception 'ORDER_NOT_DELIVERED'; end if;

  insert into public.product_reviews
    (store_id, product_id, order_item_id, display_name, rating, body, verified_purchase, is_approved)
  values
    (p_store_id, v_item.product_id, v_item.id,
     coalesce(nullif(split_part(btrim(coalesce(v_item.customer_name, '')), ' ', 1), ''), 'Sayara customer'),
     p_rating, left(btrim(coalesce(p_comment, '')), 600), true, false)
  on conflict (order_item_id) do nothing;
end;
$$;

revoke all on function public.submit_order_payment(uuid, text, text, text) from public;
revoke all on function public.submit_order_review(uuid, text, text, uuid, integer, text) from public;
revoke all on function public.quote_delivery_fee(uuid, text, numeric) from public;
grant execute on function public.place_store_order(uuid, uuid, jsonb, jsonb, numeric) to anon, authenticated;
grant execute on function public.submit_order_payment(uuid, text, text, text) to anon, authenticated;
grant execute on function public.submit_order_review(uuid, text, text, uuid, integer, text) to anon, authenticated;
grant execute on function public.quote_delivery_fee(uuid, text, numeric) to anon, authenticated;

-- Live admin updates (row level security still applies to subscribers).
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
    and not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'orders'
    ) then
    alter publication supabase_realtime add table public.orders;
  end if;
end
$$;

notify pgrst, 'reload schema';

-- ---------------------------------------------------------------------------
-- 20261221093000_admin_push_notifications.sql
-- ---------------------------------------------------------------------------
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

-- ---------------------------------------------------------------------------
-- 20261221100000_customer_product_descriptions.sql
-- ---------------------------------------------------------------------------
-- The first descriptions were internal notes ("not legible in the image", "pending confirmation").
-- Replaces only those notes. A description the shop has already rewritten is left alone.
update public.products as p
set description = v.description
from public.stores as s, (values
  ('Coach Pink Cherry-Charm Handbag', 'Pink patterned handbag with double top handles, a red cherry charm, a side tag and gold-tone hardware.'),
  ('Cream Tote and Stanley Tumbler Set', 'A tote with matching shoulder straps and decorative charms, paired with a handled tumbler with a lid and straw.'),
  ('Rhode Peptide Lip Tint Set - 4 Shades', 'Four squeeze-tube lip tints in muted rose, light pink, berry and deep brown. 10 ml each.'),
  ('Gift Bags, Boxes and Rose Bouquet', 'A red and orange rose bouquet arranged with matching gift bags and presentation boxes. Tell us the occasion and we will put it together for you.'),
  ('Sayara White Bottle', 'White Sayara skincare bottle with a metallic-toned top. Ask us on WhatsApp if you would like help choosing.'),
  ('Sayara Bio-Shroom Rejuvenating Serum', 'Bio-Shroom Rejuvenating Serum in an amber bottle with a dropper.'),
  ('Shangpree S-Energy Facial Mousse Cleanser', 'Shangpree S-Energy foaming facial cleanser in a pump bottle. 150 ml.'),
  ('Bright Eyes Hydrogel Eye Patches', 'Curved hydrogel patches made to sit under the eyes, in a single sachet.'),
  ('Sayara Green Jar', 'Pale green Sayara skincare jar with a white lid. Ask us on WhatsApp if you would like help choosing.'),
  ('Sayara Cleansing Mousse Tube', 'Sayara Cleansing Mousse in a handy squeeze tube.'),
  ('Sayara Face, Body & Hair Oil', 'One Sayara oil for face, body and hair, in a pump bottle.'),
  ('Sayara Oat Milk & Matcha Nourishing Mask', 'Oat Milk and Matcha Nourishing Mask in a green Sayara jar. 22 g.'),
  ('Sayara Cleansing Mousse Bottle', 'Sayara Cleansing Mousse in a white bottle with a light wood-tone cap.'),
  ('Sayara Pure Radiance Oil', 'Sayara Pure Radiance face oil in an amber dropper bottle.'),
  ('Sayara Pump Bottle', 'White Sayara skincare bottle with a pump. Ask us on WhatsApp if you would like help choosing.'),
  ('Alltogether Oil', 'Alltogether Oil. Ask us on WhatsApp how to use it.')
) as v(name, description)
where s.id = p.store_id
  and s.slug = 'sayara-aesthetics'
  and p.name = v.name
  and p.description ~* 'legible|pending confirmation|too small to read|not clear(ly visible)?|label shows|label identifies|pictured with';

-- ---------------------------------------------------------------------------
-- 20261221110000_customer_accounts.sql
-- ---------------------------------------------------------------------------
-- Customer accounts: profile, bag and wishlist per account, orders linked to the
-- signed-in customer, and five tracking stages with times. Safe to re-run.

alter table public.store_customers
  add column if not exists username text,
  add column if not exists location text not null default '',
  add column if not exists wishlist jsonb not null default '[]'::jsonb,
  add column if not exists bag jsonb not null default '{}'::jsonb,
  add column if not exists bag_variants jsonb not null default '{}'::jsonb;

create unique index if not exists store_customers_username_idx
  on public.store_customers (store_id, lower(username)) where username is not null;
create index if not exists store_customers_phone_idx
  on public.store_customers (store_id, phone) where user_id is not null;
create index if not exists orders_customer_created_idx
  on public.orders (customer_id, created_at desc) where customer_id is not null;

-- Customers change their record only through the checked functions below.
drop policy if exists "Customers update own contact record" on public.store_customers;

-- Order history can hold staff notes, so customers get times from their order instead.
drop policy if exists "Customers and members read order events" on public.order_events;
drop policy if exists "Store members read order events" on public.order_events;
create policy "Store members read order events"
  on public.order_events for select to authenticated
  using (public.is_store_member(store_id));

-- Anyone can now sign up, so an account alone must not be enough to open a store.
revoke all on function public.create_store_with_owner(text, text, text) from public, anon, authenticated;

create or replace function public.is_valid_username(p_username text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(lower(btrim(p_username)) ~ '^[a-z0-9][a-z0-9_.]{2,23}$', false);
$$;

create or replace function public.is_username_available(p_store_id uuid, p_username text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_valid_username(p_username) and not exists (
    select 1 from public.store_customers c
    where c.store_id = p_store_id
      and lower(c.username) = lower(btrim(p_username))
      and c.user_id is distinct from auth.uid()
  );
$$;

-- Runs for every new login. A sign-up that names a published store also becomes its customer.
create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_store_id uuid;
  v_name text := left(btrim(coalesce(new.raw_user_meta_data ->> 'full_name', '')), 120);
  v_phone text := public.normalize_kenyan_phone(new.raw_user_meta_data ->> 'phone');
  v_username text := lower(btrim(coalesce(new.raw_user_meta_data ->> 'username', '')));
begin
  insert into public.user_profiles (user_id, full_name, phone, whatsapp_phone)
  values (
    new.id, v_name, '+' || v_phone,
    nullif(new.raw_user_meta_data ->> 'whatsapp_phone', '')
  );

  select s.id into v_store_id from public.stores s
  where s.slug = new.raw_user_meta_data ->> 'store_slug' and s.is_published;
  if v_store_id is null then return new; end if;

  -- Two people can pick the same name in the same second: the later one chooses again in the profile.
  if not public.is_username_available(v_store_id, v_username) then v_username := null; end if;
  insert into public.store_customers (store_id, user_id, full_name, username, email, phone, whatsapp_phone, location)
  values (
    v_store_id, new.id, coalesce(nullif(v_name, ''), 'Sayara customer'), v_username,
    lower(new.email), '+' || v_phone, '+' || v_phone,
    left(btrim(coalesce(new.raw_user_meta_data ->> 'location', '')), 160)
  )
  on conflict (store_id, user_id) do nothing;
  return new;
end;
$$;

create or replace function public.get_my_account(p_store_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'role', case when public.is_store_member(p_store_id) then 'admin' else 'client' end,
    'profile', (
      select jsonb_build_object(
        'full_name', c.full_name, 'username', c.username, 'phone', c.phone,
        'location', c.location, 'created_at', c.created_at,
        'wishlist', c.wishlist, 'bag', c.bag, 'bag_variants', c.bag_variants)
      from public.store_customers c
      where c.store_id = p_store_id and c.user_id = auth.uid())
  )
  where auth.uid() is not null;
$$;

create or replace function public.save_my_profile(p_store_id uuid, p_details jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_name text := left(btrim(coalesce(p_details ->> 'full_name', '')), 120);
  v_username text := lower(btrim(coalesce(p_details ->> 'username', '')));
  v_phone text := public.normalize_kenyan_phone(p_details ->> 'phone');
  v_location text := left(btrim(coalesce(p_details ->> 'location', '')), 160);
begin
  if v_user_id is null then raise exception 'SIGN_IN_REQUIRED'; end if;
  if not exists (select 1 from public.stores s where s.id = p_store_id and s.is_published) then
    raise exception 'STORE_UNAVAILABLE';
  end if;
  if v_name = '' then raise exception 'INVALID_NAME'; end if;
  if v_phone is null then raise exception 'INVALID_PHONE'; end if;
  if not public.is_valid_username(v_username) then raise exception 'INVALID_USERNAME'; end if;

  insert into public.store_customers as c
    (store_id, user_id, full_name, username, email, phone, whatsapp_phone, location)
  select p_store_id, u.id, v_name, v_username, lower(u.email), '+' || v_phone, '+' || v_phone, v_location
  from auth.users u where u.id = v_user_id
  on conflict (store_id, user_id) do update
  set full_name = excluded.full_name, username = excluded.username, email = excluded.email,
      phone = excluded.phone, whatsapp_phone = excluded.whatsapp_phone, location = excluded.location;
exception when unique_violation then
  raise exception 'USERNAME_TAKEN';
end;
$$;

-- The bag and wishlist follow the account to any device.
create or replace function public.save_my_lists(p_store_id uuid, p_wishlist jsonb, p_bag jsonb, p_bag_variants jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if jsonb_typeof(p_wishlist) is distinct from 'array'
    or jsonb_typeof(p_bag) is distinct from 'object'
    or jsonb_typeof(p_bag_variants) is distinct from 'object'
    or octet_length(p_wishlist::text || p_bag::text || p_bag_variants::text) > 60000 then
    raise exception 'INVALID_LISTS';
  end if;
  update public.store_customers
  set wishlist = p_wishlist, bag = p_bag, bag_variants = p_bag_variants
  where store_id = p_store_id and user_id = auth.uid();
end;
$$;

-- ---------- orders ----------

-- 1 received, 2 confirmed, 3 packaging, 4 on the way, 5 arrived.
create or replace function public.order_stage(p_status text, p_delivery_status text)
returns integer
language sql
immutable
set search_path = ''
as $$
  select case
    when p_delivery_status = 'delivered' or p_status = 'fulfilled' then 5
    when p_delivery_status in ('out_for_delivery', 'failed_delivery', 'returned') then 4
    when p_delivery_status in ('preparing', 'awaiting_delivery') or p_status = 'processing' then 3
    when p_status = 'confirmed' then 2
    else 1
  end;
$$;

alter table public.orders add column if not exists stage_times jsonb not null default '{}'::jsonb;

create or replace function public.track_order_stage()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_stage integer := public.order_stage(new.status, new.delivery_status);
  v_before integer := 0;
begin
  if tg_op = 'INSERT' then
    -- Website orders placed while signed in belong to that customer.
    if new.checkout_token is not null and new.customer_id is null then
      select c.id into new.customer_id from public.store_customers c
      where c.store_id = new.store_id and c.user_id = auth.uid();
    end if;
  else
    v_before := public.order_stage(old.status, old.delivery_status);
  end if;

  if new.status <> 'cancelled' and v_stage <> v_before then
    -- Moving back clears the later times; moving on records the new ones.
    select coalesce(jsonb_object_agg(t.key, t.value), '{}'::jsonb) into new.stage_times
    from jsonb_each(new.stage_times) t where t.key::integer < v_stage;
    -- Skipped stages (for example straight to dispatch) get the same time.
    select new.stage_times || jsonb_object_agg(g.stage::text, now()) into new.stage_times
    from generate_series(least(v_before + 1, v_stage), v_stage) as g(stage);
  end if;
  return new;
end;
$$;

drop trigger if exists orders_track_stage on public.orders;
create trigger orders_track_stage
  before insert or update of status, delivery_status on public.orders
  for each row execute function public.track_order_stage();

-- What a customer may see of an order. Not callable from outside.
create or replace function public.customer_order_json(o public.orders)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'order_number', o.order_number,
    'status', o.status,
    'delivery_status', o.delivery_status,
    'stage', public.order_stage(o.status, o.delivery_status),
    'stage_times', o.stage_times,
    'delivery_method', o.delivery_method,
    'pickup_provider', o.pickup_provider,
    'delivery_town', o.delivery_town,
    'delivery_county', o.delivery_county,
    'payment_method', o.payment_method,
    'currency_code', o.currency_code,
    'subtotal_amount', o.subtotal_amount,
    'delivery_fee', o.delivery_fee,
    'total_amount', o.total_amount,
    'tracking_carrier', o.tracking_carrier,
    'tracking_number', o.tracking_number,
    'tracking_url', o.tracking_url,
    'created_at', o.created_at,
    'in_account', o.customer_id is not null,
    'amount_received', coalesce((
      select sum(p.amount) from public.payments p
      where p.order_id = o.id and p.status = 'received'), 0),
    'payment_submitted', exists (
      select 1 from public.payments p where p.order_id = o.id and p.status = 'pending'),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', i.id,
        'product_id', i.product_id,
        'image', i.product_image_snapshot,
        'rating', (select r.rating from public.product_reviews r where r.order_item_id = i.id),
        'name', i.product_name_snapshot, 'variant', i.variant_label,
        'quantity', i.quantity, 'line_total', i.line_total) order by i.product_name_snapshot)
      from public.order_items i where i.order_id = o.id), '[]'::jsonb)
  );
$$;

-- Tracking without an account: the phone used at checkout, plus the order number or the
-- full name on the order. A name finds that customer's latest order.
create or replace function public.get_store_order(
  p_store_id uuid,
  p_order_number text,
  p_phone text
)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select public.customer_order_json(o)
  from public.orders o
  where o.store_id = p_store_id
    and o.status <> 'draft'
    and public.normalize_kenyan_phone(o.customer_phone) = public.normalize_kenyan_phone(p_phone)
    and btrim(coalesce(p_order_number, '')) <> ''
    and (
      o.order_number = upper(btrim(p_order_number))
      or lower(regexp_replace(btrim(o.customer_name), '\s+', ' ', 'g'))
        = lower(regexp_replace(btrim(p_order_number), '\s+', ' ', 'g'))
    )
  order by o.created_at desc
  limit 1;
$$;

create or replace function public.get_my_orders(p_store_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(
    public.customer_order_json(o) || jsonb_build_object(
      'phone', public.normalize_kenyan_phone(o.customer_phone),
      'payments', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', p.id, 'method', p.method, 'status', p.status, 'amount', p.amount,
          'reference', p.provider_reference, 'created_at', p.created_at) order by p.created_at desc)
        from public.payments p where p.order_id = o.id), '[]'::jsonb))
    order by o.created_at desc), '[]'::jsonb)
  from public.orders o
  join public.store_customers c on c.id = o.customer_id and c.store_id = o.store_id
  where o.store_id = p_store_id and c.user_id = auth.uid() and o.status <> 'draft';
$$;

-- Adds an order placed before signing in. Needs the exact number and phone, never only a name,
-- and an order that already belongs to an account stays there.
create or replace function public.claim_store_order(p_store_id uuid, p_order_number text, p_phone text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_customer_id uuid;
begin
  select c.id into v_customer_id from public.store_customers c
  where c.store_id = p_store_id and c.user_id = auth.uid();
  if v_customer_id is null then raise exception 'SIGN_IN_REQUIRED'; end if;

  update public.orders o set customer_id = v_customer_id
  where o.store_id = p_store_id
    and o.order_number = upper(btrim(p_order_number))
    and o.status <> 'draft'
    and (o.customer_id is null or o.customer_id = v_customer_id)
    and public.normalize_kenyan_phone(o.customer_phone) = public.normalize_kenyan_phone(p_phone);
  if not found then raise exception 'ORDER_NOT_FOUND'; end if;
end;
$$;

-- ---------- sign in with a phone number ----------

create table if not exists public.customer_login_attempts (
  phone text not null,
  attempted_at timestamptz not null default now()
);
create index if not exists customer_login_attempts_phone_idx
  on public.customer_login_attempts (phone, attempted_at);
-- No policies: only the function below may touch it.
alter table public.customer_login_attempts enable row level security;
revoke all on public.customer_login_attempts from anon, authenticated;

-- Used only by the customer-login edge function. Emails never reach the browser.
create or replace function public.customer_login_emails(p_store_slug text, p_phone text)
returns text[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_phone text := public.normalize_kenyan_phone(p_phone);
begin
  if v_phone is null then return '{}'; end if;
  delete from public.customer_login_attempts where attempted_at < now() - interval '15 minutes';
  if (select count(*) from public.customer_login_attempts a where a.phone = v_phone) >= 10 then
    raise exception 'TOO_MANY_ATTEMPTS';
  end if;
  insert into public.customer_login_attempts (phone) values (v_phone);

  return coalesce((
    select array_agg(m.email) from (
      select u.email::text as email
      from public.store_customers c
      join public.stores s on s.id = c.store_id
      join auth.users u on u.id = c.user_id
      where s.slug = p_store_slug and c.phone = '+' || v_phone and u.email is not null
      order by c.created_at
      limit 5
    ) m), '{}');
end;
$$;

revoke all on function public.handle_new_auth_user() from public, anon, authenticated;
revoke all on function public.track_order_stage() from public, anon, authenticated;
revoke all on function public.customer_order_json(public.orders) from public, anon, authenticated;
revoke all on function public.customer_login_emails(text, text) from public, anon, authenticated;
revoke all on function public.is_username_available(uuid, text) from public;
revoke all on function public.get_my_account(uuid) from public, anon;
revoke all on function public.save_my_profile(uuid, jsonb) from public, anon;
revoke all on function public.save_my_lists(uuid, jsonb, jsonb, jsonb) from public, anon;
revoke all on function public.get_store_order(uuid, text, text) from public;
revoke all on function public.get_my_orders(uuid) from public, anon;
revoke all on function public.claim_store_order(uuid, text, text) from public, anon;

grant execute on function public.customer_login_emails(text, text) to service_role;
grant execute on function public.is_username_available(uuid, text) to anon, authenticated;
grant execute on function public.get_my_account(uuid) to authenticated;
grant execute on function public.save_my_profile(uuid, jsonb) to authenticated;
grant execute on function public.save_my_lists(uuid, jsonb, jsonb, jsonb) to authenticated;
grant execute on function public.get_store_order(uuid, text, text) to anon, authenticated;
grant execute on function public.get_my_orders(uuid) to authenticated;
grant execute on function public.claim_store_order(uuid, text, text) to authenticated;

-- The shop's public email.
update public.stores set contact_email = 'sarahrashid1912@gmail.com'
where slug = 'sayara-aesthetics' and coalesce(btrim(contact_email), '') = '';

notify pgrst, 'reload schema';

-- ---------------------------------------------------------------------------
-- 20261221120000_paystack_payments.sql
-- ---------------------------------------------------------------------------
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

-- ---------------------------------------------------------------------------
-- 20261222090000_customer_messages.sql
-- ---------------------------------------------------------------------------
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

-- ---------------------------------------------------------------------------
-- 20261222120000_admin_delete_orders_and_cart_visitors.sql
-- ---------------------------------------------------------------------------
-- 1. Shop owners and admins may delete an order from the admin.
--    The admin cancels an order before deleting it, so its stock comes back
--    through the existing cancellation trigger. Order items, events and
--    payments are removed with it (they cascade).
drop policy if exists "Store members delete orders" on public.orders;
create policy "Store members delete orders"
  on public.orders for delete to authenticated
  using (public.is_store_member(store_id));

-- 2. Saved carts remember the visitor: browser, system, device type, language,
--    time zone and the page they came from, plus the country the request came
--    from. The raw IP address is never stored.
alter table public.store_carts
  add column if not exists visitor jsonb not null default '{}'::jsonb;

alter table public.store_carts
  drop constraint if exists store_carts_visitor_is_object;
alter table public.store_carts
  add constraint store_carts_visitor_is_object check (jsonb_typeof(visitor) = 'object');

drop function if exists public.save_store_cart(uuid, uuid, jsonb, text, text, text);

create or replace function public.save_store_cart(
  p_cart_token uuid,
  p_store_id uuid,
  p_items jsonb,
  p_customer_name text default null,
  p_customer_email text default null,
  p_customer_phone text default null,
  p_visitor jsonb default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_headers json := nullif(current_setting('request.headers', true), '')::json;
  v_country text := upper(left(btrim(coalesce(v_headers ->> 'cf-ipcountry', '')), 2));
  v_visitor jsonb := '{}'::jsonb;
begin
  if auth.role() not in ('anon', 'authenticated') then
    raise exception 'Cart updates are not allowed for this role.';
  end if;

  if jsonb_typeof(p_items) <> 'array' then
    raise exception 'Cart items must be a JSON array.';
  end if;

  if not exists (
    select 1
    from public.stores s
    where s.id = p_store_id
      and s.is_published
  ) then
    raise exception 'The store is not available for cart updates.';
  end if;

  if exists (
    select 1
    from jsonb_to_recordset(p_items) as item(product_id uuid, quantity integer)
    left join public.products p
      on p.id = item.product_id
      and p.store_id = p_store_id
    where item.product_id is null
      or item.quantity is null
      or item.quantity < 1
      or p.id is null
      or not p.is_active
      or item.quantity > p.stock_count
  ) then
    raise exception 'Cart contains an unavailable product or invalid quantity.';
  end if;

  -- Keep only short text values for known keys, so nothing else can be stored.
  if jsonb_typeof(p_visitor) = 'object' then
    select coalesce(jsonb_object_agg(key, left(value #>> '{}', 160)), '{}'::jsonb)
    into v_visitor
    from jsonb_each(p_visitor)
    where key in ('browser', 'os', 'device', 'language', 'timezone', 'referrer', 'screen')
      and jsonb_typeof(value) = 'string';
  end if;
  if v_country ~ '^[A-Z]{2}$' and v_country not in ('XX', 'T1') then
    v_visitor := v_visitor || jsonb_build_object('country', v_country);
  end if;

  insert into public.store_carts (
    cart_token,
    store_id,
    items,
    customer_name,
    customer_email,
    customer_phone,
    status,
    visitor
  )
  values (
    p_cart_token,
    p_store_id,
    p_items,
    nullif(btrim(p_customer_name), ''),
    nullif(btrim(p_customer_email), ''),
    nullif(btrim(p_customer_phone), ''),
    case when jsonb_array_length(p_items) = 0 then 'cleared' else 'active' end,
    v_visitor
  )
  on conflict (cart_token) do update
  set items = excluded.items,
      customer_name = excluded.customer_name,
      customer_email = excluded.customer_email,
      customer_phone = excluded.customer_phone,
      status = excluded.status,
      visitor = public.store_carts.visitor || excluded.visitor,
      updated_at = now()
  where public.store_carts.store_id = excluded.store_id;

  if not found then
    raise exception 'Cart token is not valid for this store.';
  end if;
end
$$;

revoke all on function public.save_store_cart(uuid, uuid, jsonb, text, text, text, jsonb) from public;
grant execute on function public.save_store_cart(uuid, uuid, jsonb, text, text, text, jsonb) to anon, authenticated;

-- Make the new function visible to the website straight away.
notify pgrst, 'reload schema';

-- ---------------------------------------------------------------------------
-- 20261222130000_add_store_admin.sql
-- ---------------------------------------------------------------------------
-- Add admin: an owner or admin gives another person admin access to the shop.
-- The admin page first signs the person up (Supabase sends the confirmation email),
-- then calls add_store_admin with that email. Safe to re-run.

create or replace function public.add_store_admin(p_store_id uuid, p_email text, p_phone text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_phone text := public.normalize_kenyan_phone(p_phone);
begin
  if not public.is_store_member(p_store_id) then raise exception 'NOT_ALLOWED'; end if;

  select u.id into v_user_id from auth.users u where lower(u.email) = lower(btrim(coalesce(p_email, '')));
  if v_user_id is null then raise exception 'USER_NOT_FOUND'; end if;

  -- An existing owner stays owner; a disabled admin is switched back on.
  insert into public.store_members (store_id, user_id, role, status, invited_by)
  values (p_store_id, v_user_id, 'admin', 'active', auth.uid())
  on conflict (store_id, user_id) do update set status = 'active';

  if v_phone is not null then
    update public.user_profiles set phone = '+' || v_phone, whatsapp_phone = '+' || v_phone
    where user_id = v_user_id and coalesce(phone, '') in ('', '+');
  end if;
end;
$$;

-- The shop's admins, for the Add admin window.
create or replace function public.list_store_admins(p_store_id uuid)
returns table (email text, role text, confirmed boolean, added_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select u.email::text, m.role, u.email_confirmed_at is not null, m.created_at
  from public.store_members m
  join auth.users u on u.id = m.user_id
  where m.store_id = p_store_id and m.status = 'active' and public.is_store_member(p_store_id)
  order by m.role desc, m.created_at;
$$;

revoke all on function public.add_store_admin(uuid, text, text) from public, anon;
revoke all on function public.list_store_admins(uuid) from public, anon;
grant execute on function public.add_store_admin(uuid, text, text) to authenticated;
grant execute on function public.list_store_admins(uuid) to authenticated;

notify pgrst, 'reload schema';
