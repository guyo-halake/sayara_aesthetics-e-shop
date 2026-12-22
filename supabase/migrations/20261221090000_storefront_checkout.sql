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
