alter table public.orders
  add column if not exists payment_method text,
  add column if not exists delivery_method text,
  add column if not exists delivery_status text not null default 'awaiting_fulfillment',
  add column if not exists delivery_address text,
  add column if not exists delivery_county text,
  add column if not exists delivery_town text,
  add column if not exists delivery_instructions text,
  add column if not exists pickup_provider text,
  add column if not exists recipient_name text,
  add column if not exists recipient_phone text,
  add column if not exists recipient_note text,
  add column if not exists tracking_carrier text,
  add column if not exists tracking_number text,
  add column if not exists tracking_url text;

alter table public.order_items
  add column if not exists product_image_snapshot text not null default '';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'orders_payment_method_check'
      and conrelid = 'public.orders'::regclass
  ) then
    alter table public.orders
      add constraint orders_payment_method_check
      check (
        payment_method is null
        or payment_method in ('mpesa', 'card', 'cash_on_delivery', 'bank_transfer', 'tiktok', 'other')
      );
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'orders_delivery_method_check'
      and conrelid = 'public.orders'::regclass
  ) then
    alter table public.orders
      add constraint orders_delivery_method_check
      check (delivery_method is null or delivery_method in ('delivery', 'pickup'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'orders_delivery_status_check'
      and conrelid = 'public.orders'::regclass
  ) then
    alter table public.orders
      add constraint orders_delivery_status_check
      check (
        delivery_status in (
          'awaiting_fulfillment',
          'preparing',
          'awaiting_delivery',
          'out_for_delivery',
          'delivered',
          'failed_delivery',
          'returned'
        )
      );
  end if;
end;
$$;

create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null,
  order_id uuid not null,
  method text not null check (
    method in ('mpesa', 'card', 'cash_on_delivery', 'bank_transfer', 'tiktok', 'other')
  ),
  status text not null default 'pending' check (
    status in ('pending', 'received', 'failed', 'refunded', 'voided')
  ),
  amount numeric(12, 2) not null check (amount >= 0),
  currency_code text not null check (currency_code ~ '^[A-Z]{3}$'),
  provider_reference text,
  received_at timestamptz,
  recorded_by uuid references auth.users(id) on delete set null,
  notes text not null default '',
  created_at timestamptz not null default now(),
  foreign key (order_id, store_id)
    references public.orders(id, store_id) on delete cascade
);

create table if not exists public.store_expenses (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  description text not null,
  category text not null default 'other',
  amount numeric(12, 2) not null check (amount > 0),
  currency_code text not null check (currency_code ~ '^[A-Z]{3}$'),
  expense_date date not null default current_date,
  reference text,
  notes text not null default '',
  is_voided boolean not null default false,
  recorded_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists payments_store_order_created_idx
  on public.payments (store_id, order_id, created_at desc);
create index if not exists store_expenses_store_date_idx
  on public.store_expenses (store_id, expense_date desc)
  where not is_voided;

alter table public.payments enable row level security;
alter table public.store_expenses enable row level security;

drop policy if exists "Store members read payments" on public.payments;
create policy "Store members read payments"
  on public.payments for select to authenticated
  using (public.is_store_member(store_id));

drop policy if exists "Store members record payments" on public.payments;
create policy "Store members record payments"
  on public.payments for insert to authenticated
  with check (public.is_store_member(store_id));

drop policy if exists "Store members update payments" on public.payments;
create policy "Store members update payments"
  on public.payments for update to authenticated
  using (public.is_store_member(store_id))
  with check (public.is_store_member(store_id));

drop policy if exists "Store members read expenses" on public.store_expenses;
create policy "Store members read expenses"
  on public.store_expenses for select to authenticated
  using (public.is_store_member(store_id));

drop policy if exists "Store members record expenses" on public.store_expenses;
create policy "Store members record expenses"
  on public.store_expenses for insert to authenticated
  with check (public.is_store_member(store_id));

drop policy if exists "Store members update expenses" on public.store_expenses;
create policy "Store members update expenses"
  on public.store_expenses for update to authenticated
  using (public.is_store_member(store_id))
  with check (public.is_store_member(store_id));

grant select, insert, update on public.payments, public.store_expenses to authenticated;
