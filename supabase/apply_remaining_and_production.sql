-- ============================================================================
-- Sayara Aesthetics: Pending Migrations + Production Store + Policies Seed
-- Run this in the Supabase SQL Editor (https://supabase.com/dashboard).
-- Safe to re-run (idempotent).
-- ============================================================================

-- 1. Migration: 20261206150000_add_pinterest_and_newsletter.sql
alter table public.stores
  add column if not exists pinterest_url text;

create table if not exists public.newsletter_subscribers (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  email text not null check (
    email = lower(btrim(email))
    and email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
  ),
  is_subscribed boolean not null default true,
  subscribed_at timestamptz not null default now(),
  unsubscribed_at timestamptz,
  source text not null default 'storefront',
  check (
    (is_subscribed and unsubscribed_at is null)
    or (not is_subscribed and unsubscribed_at is not null)
  )
);

create unique index if not exists newsletter_subscribers_store_email_idx
  on public.newsletter_subscribers (store_id, lower(email));
create index if not exists newsletter_subscribers_store_active_idx
  on public.newsletter_subscribers (store_id, is_subscribed, subscribed_at desc);

alter table public.newsletter_subscribers enable row level security;

drop policy if exists "Public can subscribe to published stores"
  on public.newsletter_subscribers;
create policy "Public can subscribe to published stores"
  on public.newsletter_subscribers for insert to anon, authenticated
  with check (
    is_subscribed
    and exists (
      select 1
      from public.stores s
      where s.id = store_id
        and s.is_published
    )
  );

drop policy if exists "Store members read newsletter subscribers"
  on public.newsletter_subscribers;
create policy "Store members read newsletter subscribers"
  on public.newsletter_subscribers for select to authenticated
  using (public.is_store_member(store_id));

drop policy if exists "Store members update newsletter subscribers"
  on public.newsletter_subscribers;
create policy "Store members update newsletter subscribers"
  on public.newsletter_subscribers for update to authenticated
  using (public.is_store_member(store_id))
  with check (public.is_store_member(store_id));

grant insert on public.newsletter_subscribers to anon, authenticated;
grant select, update on public.newsletter_subscribers to authenticated;

-- 2. Migration: 20261206153000_add_admin_operations.sql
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

-- 3. Production Store (non-test)
insert into public.stores (
  slug,
  name,
  logo_text,
  logo_subtext,
  favicon_initial,
  currency_code,
  currency_locale,
  timezone,
  country,
  phone,
  whatsapp_phone,
  instagram_url,
  tiktok_url,
  announcement_text,
  is_published,
  is_test_store
) values (
  'sayara-aesthetics',
  'Sayara Aesthetics',
  'Sayara',
  'Aesthetics',
  'S',
  'KES',
  'en-KE',
  'Africa/Nairobi',
  'Kenya',
  '+254799576143',
  '+254799576143',
  'https://www.instagram.com/sayara_aesthetics/',
  'https://www.tiktok.com/@sayara_aesthetics',
  'Thoughtful beauty for your everyday',
  true,
  false
)
on conflict (slug) do update set
  is_published = excluded.is_published,
  is_test_store = false;

-- 4. Seed Store Policies (privacy, delivery, returns, terms) for both prod and test stores
insert into public.store_policies (store_id, policy_type, locale, title, body, is_published)
select
  s.id,
  p.policy_type,
  'en',
  p.title,
  p.body,
  true
from public.stores s
cross join (
  values
    (
      'privacy',
      'Privacy Policy',
      E'Sayara Aesthetics respects your privacy and handles personal information responsibly.\n\n1. Information We Collect\nWhen you browse our storefront, subscribe to our newsletter, or place an order inquiry, we may collect your name, email address, phone/WhatsApp number, and delivery details (county, town, and delivery address). Your shopping bag and wishlist are stored locally on your device.\n\n2. How We Use Your Information\nWe use your contact and delivery details solely to respond to product inquiries, confirm and deliver your orders, and send new-arrival updates if you subscribed to our newsletter.\n\n3. Data Protection & Sharing\nWe never sell your personal information. Order and delivery details are only shared with delivery partners as needed to fulfill your order. Access to customer records in our database is protected by row-level security.\n\n4. Your Rights\nYou may request to update or delete your contact details or unsubscribe from newsletter updates at any time via WhatsApp or our store contact channels.'
    ),
    (
      'delivery',
      'Delivery Policy',
      E'We deliver across all 47 counties in Kenya.\n\n• Nairobi & Environs: Same-day or next-day dispatch once your order is confirmed.\n• Upcountry Counties: Dispatched via trusted courier partners, typically arriving within 1–3 business days.\n• Delivery Fees: Confirmed transparently with you before payment is finalized.'
    ),
    (
      'returns',
      'Returns & Exchanges',
      E'Your satisfaction matters to us.\n\n• Unused & Unopened Items: Eligible for exchange or return within 7 days of delivery in original packaging.\n• Damaged or Incorrect Items: Please contact us within 48 hours of delivery with a photo so we can arrange a prompt replacement.\n• Hygiene Notice: For safety and hygiene, opened skincare, cosmetics, and personal care items cannot be returned unless faulty.'
    ),
    (
      'terms',
      'Terms of Service',
      E'By using the Sayara Aesthetics storefront, you agree to the following terms:\n\n• Product Availability: All items are subject to stock availability. Prices are listed in Kenyan Shillings (KES).\n• Order Confirmation: Orders placed via WhatsApp or the storefront are confirmed once stock and delivery details are verified.\n• Intellectual Property: All branding, copy, and curated imagery on this site belong to Sayara Aesthetics.'
    )
) as p(policy_type, title, body)
where s.slug in ('sayara-aesthetics', 'sayara-local-test')
on conflict (store_id, policy_type, locale) do update set
  title = excluded.title,
  body = excluded.body,
  is_published = true;

-- 5. Grant Admin/Owner Membership
-- IMPORTANT: Replace 'YOUR_ADMIN_EMAIL@example.com' with the exact email you created in Supabase Auth -> Users.
-- insert into public.store_members (store_id, user_id, role, status)
-- select s.id, u.id, 'owner', 'active'
-- from public.stores s
-- join auth.users u on lower(u.email) = lower('YOUR_ADMIN_EMAIL@example.com')
-- where s.slug in ('sayara-aesthetics', 'sayara-local-test')
-- on conflict (store_id, user_id) do update set role = 'owner', status = 'active';

-- Customer demand tracking used by the admin inventory dashboard.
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
