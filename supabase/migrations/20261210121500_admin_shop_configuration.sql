alter table public.products
  add column if not exists minimum_discount_percent numeric(5, 2) not null default 0
    check (minimum_discount_percent between 0 and 100),
  add column if not exists maximum_discount_percent numeric(5, 2) not null default 100
    check (maximum_discount_percent between 0 and 100);

alter table public.delivery_zones
  add column if not exists minimum_delivery_fee numeric(12, 2) not null default 0
    check (minimum_delivery_fee >= 0),
  add column if not exists maximum_delivery_fee numeric(12, 2) not null default 0
    check (maximum_delivery_fee >= 0);

update public.delivery_zones
set minimum_delivery_fee = delivery_fee,
    maximum_delivery_fee = delivery_fee
where minimum_delivery_fee = 0
  and maximum_delivery_fee = 0
  and delivery_fee > 0;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'delivery_zones_fee_range_check'
      and conrelid = 'public.delivery_zones'::regclass
  ) then
    alter table public.delivery_zones
      add constraint delivery_zones_fee_range_check
      check (minimum_delivery_fee <= maximum_delivery_fee);
  end if;
end
$$;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'products_discount_range_check'
      and conrelid = 'public.products'::regclass
  ) then
    alter table public.products
      add constraint products_discount_range_check
      check (minimum_discount_percent <= maximum_discount_percent);
  end if;
end
$$;

create table if not exists public.delivery_methods (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  name text not null,
  coverage text not null default '',
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (store_id, name)
);

alter table public.delivery_methods enable row level security;

drop policy if exists "Published stores expose active delivery methods" on public.delivery_methods;
create policy "Published stores expose active delivery methods"
  on public.delivery_methods for select
  using (
    public.is_store_member(store_id)
    or (
      is_active
      and exists (select 1 from public.stores s where s.id = store_id and s.is_published)
    )
  );

drop policy if exists "Store members manage delivery methods" on public.delivery_methods;
create policy "Store members manage delivery methods"
  on public.delivery_methods for all to authenticated
  using (public.is_store_member(store_id))
  with check (public.is_store_member(store_id));

grant select on public.delivery_methods to anon, authenticated;
grant insert, update, delete on public.delivery_methods to authenticated;

insert into public.delivery_zones (store_id, name, region, delivery_fee)
select s.id, defaults.name, defaults.region, 0
from public.stores s
cross join (
  values
    ('Nairobi Metropolitan', 'Nairobi County'),
    ('All over country', 'Kenya')
) as defaults(name, region)
where not exists (
  select 1
  from public.delivery_zones z
  where z.store_id = s.id
    and lower(z.name) = lower(defaults.name)
    and lower(z.region) = lower(defaults.region)
);

insert into public.delivery_methods (store_id, name, coverage, sort_order)
select s.id, defaults.name, defaults.coverage, defaults.sort_order
from public.stores s
cross join (
  values
    ('Super Metro parcel', 'Thika to Nairobi', 1),
    ('Lopha parcel', '', 2),
    ('Pickup Mtaani', '', 3),
    ('Uber / Bolt parcel', '', 4)
) as defaults(name, coverage, sort_order)
on conflict (store_id, name) do nothing;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'sayara-store-assets',
  'sayara-store-assets',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp', 'image/avif']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Public can view Sayara store assets" on storage.objects;
create policy "Public can view Sayara store assets"
  on storage.objects for select
  using (bucket_id = 'sayara-store-assets');

drop policy if exists "Store members upload Sayara store assets" on storage.objects;
create policy "Store members upload Sayara store assets"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'sayara-store-assets'
    and exists (
      select 1
      from public.stores s
      where s.id::text = (storage.foldername(name))[1]
        and public.is_store_member(s.id)
    )
  );

drop policy if exists "Store members update Sayara store assets" on storage.objects;
create policy "Store members update Sayara store assets"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'sayara-store-assets'
    and exists (
      select 1
      from public.stores s
      where s.id::text = (storage.foldername(name))[1]
        and public.is_store_member(s.id)
    )
  )
  with check (
    bucket_id = 'sayara-store-assets'
    and exists (
      select 1
      from public.stores s
      where s.id::text = (storage.foldername(name))[1]
        and public.is_store_member(s.id)
    )
  );

drop policy if exists "Store members delete Sayara store assets" on storage.objects;
create policy "Store members delete Sayara store assets"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'sayara-store-assets'
    and exists (
      select 1
      from public.stores s
      where s.id::text = (storage.foldername(name))[1]
        and public.is_store_member(s.id)
    )
  );

insert into public.store_policies (store_id, policy_type, locale, title, body, is_published)
select s.id, seed.policy_type, 'en', seed.title, seed.body, true
from public.stores s
cross join (
  values
    (
      'privacy',
      'Privacy Policy',
      E'Sayara Aesthetics respects your privacy and handles personal information responsibly.\n\n1. Information we collect\nWhen you sign up to our website, subscribe to our newsletter, or place an order or inquiry, we may collect your name, email address, phone number, and delivery details for order fulfillment and future preferences. Your shopping bag and wish list are stored locally on your device. Passwords are securely handled by our authentication provider and are not stored in our application tables.\n\n2. How we use your information\nWe use your contact and delivery details to respond to product inquiries, confirm and deliver orders, and send order updates. We may email you about new products when you subscribe to our newsletter.\n\n3. Data protection and sharing\nWe never sell your personal information. Delivery details needed to fulfill your order are shared only with our delivery partners. Access to customer records is protected by store membership and row-level security.\n\n4. Your choices\nYou may request to update or delete your contact or account information at any time by contacting us by email or through the website.'
    ),
    (
      'delivery',
      'Delivery Policy',
      E'We deliver across all 47 counties in Kenya. Delivery fees and estimated time are shown for the selected delivery zone and confirmed with you before dispatch.'
    ),
    (
      'returns',
      'Returns and Exchanges',
      E'Your satisfaction matters to us.\n\nUnused and unopened items are eligible for exchange or return within seven days of delivery, in their original packaging.\n\nIf an item arrives damaged, please contact us within 48 hours of delivery and include a photo so we can arrange a prompt replacement.'
    ),
    (
      'terms',
      'Terms and Conditions',
      E'By using the Sayara Aesthetics store, you agree to the following terms.\n\nAll items are subject to stock availability. Prices are listed in Kenyan shillings; US dollar prices may be shown where available.\n\nOrders placed via WhatsApp, email, or the storefront are confirmed once stock and delivery details have been verified by our team.\n\nAll Sayara Aesthetics branding, written content, and original imagery on this site belong to Sayara Aesthetics.'
    )
) as seed(policy_type, title, body)
on conflict (store_id, policy_type, locale) do update
set title = excluded.title,
    body = excluded.body,
    is_published = excluded.is_published;

notify pgrst, 'reload schema';
