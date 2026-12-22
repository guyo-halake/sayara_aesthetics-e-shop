create table if not exists public.product_requests (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  product_name text not null check (length(btrim(product_name)) > 0),
  customer_name text not null check (length(btrim(customer_name)) > 0),
  customer_email text,
  customer_phone text,
  quantity integer not null default 1 check (quantity > 0),
  source text not null default 'other'
    check (source in ('website', 'whatsapp', 'phone', 'social', 'other')),
  status text not null default 'open'
    check (status in ('open', 'ordered', 'closed')),
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists product_requests_store_status_created_idx
  on public.product_requests (store_id, status, created_at desc);

alter table public.product_requests enable row level security;

drop policy if exists "Store members read product requests" on public.product_requests;
create policy "Store members read product requests"
  on public.product_requests for select to authenticated
  using (public.is_store_member(store_id));

drop policy if exists "Store members create product requests" on public.product_requests;
create policy "Store members create product requests"
  on public.product_requests for insert to authenticated
  with check (public.is_store_member(store_id));

drop policy if exists "Store members update product requests" on public.product_requests;
create policy "Store members update product requests"
  on public.product_requests for update to authenticated
  using (public.is_store_member(store_id))
  with check (public.is_store_member(store_id));

grant select, insert, update on public.product_requests to authenticated;

notify pgrst, 'reload schema';
