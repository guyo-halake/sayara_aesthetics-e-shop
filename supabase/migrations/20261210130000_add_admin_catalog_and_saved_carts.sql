create table if not exists public.product_categories (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  name text not null check (length(btrim(name)) > 0),
  slug text not null,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (id, store_id),
  unique (store_id, slug)
);

insert into public.product_categories (store_id, name, slug)
select distinct
  p.store_id,
  btrim(p.product_type),
  trim(both '-' from regexp_replace(lower(btrim(p.product_type)), '[^a-z0-9]+', '-', 'g'))
from public.products p
where length(btrim(p.product_type)) > 0
on conflict (store_id, slug) do nothing;

alter table public.products
  add column if not exists category_id uuid,
  add column if not exists supplier_phone text,
  add column if not exists supplier_email text;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'products_category_store_fk'
      and conrelid = 'public.products'::regclass
  ) then
    alter table public.products
      add constraint products_category_store_fk
      foreign key (category_id, store_id)
      references public.product_categories (id, store_id)
      on delete set null (category_id);
  end if;
end
$$;

update public.products p
set category_id = c.id
from public.product_categories c
where p.category_id is null
  and p.store_id = c.store_id
  and lower(btrim(p.product_type)) = lower(c.name);

alter table public.product_categories enable row level security;

drop policy if exists "Published stores expose active product categories" on public.product_categories;
create policy "Published stores expose active product categories"
  on public.product_categories for select
  using (
    public.is_store_member(store_id)
    or (
      is_active
      and exists (select 1 from public.stores s where s.id = store_id and s.is_published)
    )
  );

drop policy if exists "Store members manage product categories" on public.product_categories;
create policy "Store members manage product categories"
  on public.product_categories for all to authenticated
  using (public.is_store_member(store_id))
  with check (public.is_store_member(store_id));

grant select on public.product_categories to anon, authenticated;
grant insert, update, delete on public.product_categories to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'sayara-product-images',
  'sayara-product-images',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp', 'image/avif']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Public can view Sayara product images" on storage.objects;
create policy "Public can view Sayara product images"
  on storage.objects for select
  using (bucket_id = 'sayara-product-images');

drop policy if exists "Store members upload Sayara product images" on storage.objects;
create policy "Store members upload Sayara product images"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'sayara-product-images'
    and exists (
      select 1
      from public.stores s
      where s.id::text = (storage.foldername(name))[1]
        and public.is_store_member(s.id)
    )
  );

drop policy if exists "Store members update Sayara product images" on storage.objects;
create policy "Store members update Sayara product images"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'sayara-product-images'
    and exists (
      select 1
      from public.stores s
      where s.id::text = (storage.foldername(name))[1]
        and public.is_store_member(s.id)
    )
  )
  with check (
    bucket_id = 'sayara-product-images'
    and exists (
      select 1
      from public.stores s
      where s.id::text = (storage.foldername(name))[1]
        and public.is_store_member(s.id)
    )
  );

drop policy if exists "Store members delete Sayara product images" on storage.objects;
create policy "Store members delete Sayara product images"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'sayara-product-images'
    and exists (
      select 1
      from public.stores s
      where s.id::text = (storage.foldername(name))[1]
        and public.is_store_member(s.id)
    )
  );

create table if not exists public.store_carts (
  cart_token uuid primary key,
  store_id uuid not null references public.stores(id) on delete cascade,
  items jsonb not null default '[]'::jsonb check (jsonb_typeof(items) = 'array'),
  customer_name text,
  customer_email text,
  customer_phone text,
  status text not null default 'active' check (status in ('active', 'cleared')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists store_carts_store_updated_idx
  on public.store_carts (store_id, updated_at desc);

alter table public.store_carts enable row level security;

drop policy if exists "Store members read saved carts" on public.store_carts;
create policy "Store members read saved carts"
  on public.store_carts for select to authenticated
  using (public.is_store_member(store_id));

grant select on public.store_carts to authenticated;

create or replace function public.save_store_cart(
  p_cart_token uuid,
  p_store_id uuid,
  p_items jsonb,
  p_customer_name text default null,
  p_customer_email text default null,
  p_customer_phone text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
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

  insert into public.store_carts (
    cart_token,
    store_id,
    items,
    customer_name,
    customer_email,
    customer_phone,
    status
  )
  values (
    p_cart_token,
    p_store_id,
    p_items,
    nullif(btrim(p_customer_name), ''),
    nullif(btrim(p_customer_email), ''),
    nullif(btrim(p_customer_phone), ''),
    case when jsonb_array_length(p_items) = 0 then 'cleared' else 'active' end
  )
  on conflict (cart_token) do update
  set items = excluded.items,
      customer_name = excluded.customer_name,
      customer_email = excluded.customer_email,
      customer_phone = excluded.customer_phone,
      status = excluded.status,
      updated_at = now()
  where public.store_carts.store_id = excluded.store_id;

  if not found then
    raise exception 'Cart token is not valid for this store.';
  end if;
end
$$;

revoke all on function public.save_store_cart(uuid, uuid, jsonb, text, text, text) from public;
grant execute on function public.save_store_cart(uuid, uuid, jsonb, text, text, text) to anon, authenticated;

notify pgrst, 'reload schema';
