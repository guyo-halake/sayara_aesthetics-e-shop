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
