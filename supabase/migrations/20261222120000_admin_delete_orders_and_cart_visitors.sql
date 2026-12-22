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
