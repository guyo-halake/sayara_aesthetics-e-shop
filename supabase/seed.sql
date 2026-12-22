insert into public.stores (
  id, slug, name, logo_text, logo_subtext, favicon_initial, currency_code,
  currency_locale, timezone, announcement_text, settings, is_published, is_test_store
)
values (
  '00000000-0000-4000-8000-000000000001',
  'sayara-local-test',
  'Sayara Aesthetics',
  'Sayara',
  'Aesthetics',
  'S',
  'KES',
  'en-KE',
  'Africa/Nairobi',
  'Thoughtful beauty for your everyday',
  '{"delivery_style":"Confirm delivery details via WhatsApp"}'::jsonb,
  true,
  true
)
on conflict (id) do update set
  slug = excluded.slug,
  name = excluded.name,
  logo_text = excluded.logo_text,
  logo_subtext = excluded.logo_subtext,
  currency_code = excluded.currency_code,
  currency_locale = excluded.currency_locale,
  is_published = excluded.is_published,
  is_test_store = excluded.is_test_store;

insert into public.products (
  id, store_id, name, product_type, description, base_price, final_price,
  restock_url, image_url, is_featured, is_active, is_test_data, sort_order
)
values
  ('10000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000001', 'Daily Cleanser', 'Cleanser', 'Test fixture — replace with verified product details before launch.', 1800, 1800, null, '/assets/images/product-01.jpg', true, true, true, 1),
  ('10000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000001', 'Glow Serum', 'Serum', 'Test fixture — replace with verified product details before launch.', 2900, 2900, null, '/assets/images/product-02.jpg', true, true, true, 2),
  ('10000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000001', 'Daily Moisturiser', 'Moisturiser', 'Test fixture — replace with verified product details before launch.', 2500, 2500, null, '/assets/images/product-03.jpg', true, true, true, 3),
  ('10000000-0000-4000-8000-000000000004', '00000000-0000-4000-8000-000000000001', 'Face Oil', 'Face oil', 'Test fixture — replace with verified product details before launch.', 3200, 3200, null, '/assets/images/product-04.jpg', true, true, true, 4),
  ('10000000-0000-4000-8000-000000000005', '00000000-0000-4000-8000-000000000001', 'Lip Care', 'Lip care', 'Test fixture — replace with verified product details before launch.', 950, 950, null, '/assets/images/product-05.jpg', true, true, true, 5),
  ('10000000-0000-4000-8000-000000000006', '00000000-0000-4000-8000-000000000001', 'Body Butter', 'Body care', 'Test fixture — replace with verified product details before launch.', 2200, 2200, null, '/assets/images/product-06.jpg', true, true, true, 6),
  ('10000000-0000-4000-8000-000000000007', '00000000-0000-4000-8000-000000000001', 'Gentle Toner', 'Toner', 'Test fixture — replace with verified product details before launch.', 1600, 1600, null, '/assets/images/product-07.jpg', true, true, true, 7),
  ('10000000-0000-4000-8000-000000000008', '00000000-0000-4000-8000-000000000001', 'Night Cream', 'Moisturiser', 'Test fixture — replace with verified product details before launch.', 3400, 3400, null, '/assets/images/product-08.jpg', true, true, true, 8),
  ('10000000-0000-4000-8000-000000000009', '00000000-0000-4000-8000-000000000001', 'Face Mask', 'Face mask', 'Test fixture — replace with verified product details before launch.', 1450, 1450, null, '/assets/images/product-09.jpg', true, true, true, 9),
  ('10000000-0000-4000-8000-000000000010', '00000000-0000-4000-8000-000000000001', 'Body Oil', 'Body care', 'Test fixture — replace with verified product details before launch.', 2100, 2100, null, '/assets/images/product-10.jpg', true, true, true, 10),
  ('10000000-0000-4000-8000-000000000011', '00000000-0000-4000-8000-000000000001', 'Daily Sunscreen', 'Sunscreen', 'Test fixture — replace with verified product details before launch.', 2300, 2300, null, '/assets/images/product-11.jpg', true, true, true, 11),
  ('10000000-0000-4000-8000-000000000012', '00000000-0000-4000-8000-000000000001', 'Beauty Set', 'Gift set', 'Test fixture — replace with verified product details before launch.', 4800, 4800, null, '/assets/images/product-15.jpg', true, true, true, 12),
  ('10000000-0000-4000-8000-000000000013', '00000000-0000-4000-8000-000000000001', 'Tinted Lip Gloss (Preview)', 'Lip gloss', 'Preview listing only. Add verified shade, ingredients, price, stock, and product photo before launch.', 0, 0, null, '', false, true, true, 13),
  ('10000000-0000-4000-8000-000000000014', '00000000-0000-4000-8000-000000000001', 'Coach Shoulder Bag (Preview)', 'Designer bags', 'Preview listing only. Verify the exact Coach style, authenticity, price, stock, and product photo before launch.', 0, 0, null, '', false, true, true, 14),
  ('10000000-0000-4000-8000-000000000015', '00000000-0000-4000-8000-000000000001', 'Stanley Tumbler (Preview)', 'Drinkware', 'Preview listing only. Verify the exact Stanley model, price, stock, and product photo before launch.', 0, 0, null, '', false, true, true, 15),
  ('10000000-0000-4000-8000-000000000016', '00000000-0000-4000-8000-000000000001', 'Chain Necklace (Preview)', 'Jewellery', 'Preview listing only. Add verified material, price, stock, and product photo before launch.', 0, 0, null, '', false, true, true, 16),
  ('10000000-0000-4000-8000-000000000017', '00000000-0000-4000-8000-000000000001', 'Everyday Accessories (Preview)', 'Accessories', 'Preview listing only. Add verified product details, price, stock, and product photo before launch.', 0, 0, null, '', false, true, true, 17)
on conflict (id) do nothing;

update public.products
set
  name = 'Cleansing Mousse',
  product_type = 'Cleanser',
  description = 'A cleanser to use as the first step in your daily routine.'
where id = '10000000-0000-4000-8000-000000000009'
  and store_id = '00000000-0000-4000-8000-000000000001'
  and is_test_data
  and exists (
    select 1
    from public.stores
    where id = '00000000-0000-4000-8000-000000000001'
      and is_test_store
  );

insert into public.product_categories (store_id, name, slug)
select distinct
  p.store_id,
  btrim(p.product_type),
  trim(both '-' from regexp_replace(lower(btrim(p.product_type)), '[^a-z0-9]+', '-', 'g'))
from public.products p
join public.stores s on s.id = p.store_id
where s.id = '00000000-0000-4000-8000-000000000001'
  and s.is_test_store
  and length(btrim(p.product_type)) > 0
on conflict (store_id, slug) do nothing;

update public.products p
set category_id = c.id
from public.product_categories c
where p.store_id = '00000000-0000-4000-8000-000000000001'
  and p.store_id = c.store_id
  and lower(btrim(p.product_type)) = lower(c.name)
  and p.category_id is null;

insert into public.inventory_movements (
  id, store_id, product_id, quantity_change, reason, note
)
values
  ('20000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 10, 'initial_stock', 'Test fixture stock; replace before launch.'),
  ('20000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002', 10, 'initial_stock', 'Test fixture stock; replace before launch.'),
  ('20000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000003', 10, 'initial_stock', 'Test fixture stock; replace before launch.'),
  ('20000000-0000-4000-8000-000000000004', '00000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000004', 10, 'initial_stock', 'Test fixture stock; replace before launch.'),
  ('20000000-0000-4000-8000-000000000005', '00000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000005', 10, 'initial_stock', 'Test fixture stock; replace before launch.'),
  ('20000000-0000-4000-8000-000000000006', '00000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000006', 10, 'initial_stock', 'Test fixture stock; replace before launch.'),
  ('20000000-0000-4000-8000-000000000007', '00000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000007', 10, 'initial_stock', 'Test fixture stock; replace before launch.'),
  ('20000000-0000-4000-8000-000000000008', '00000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000008', 10, 'initial_stock', 'Test fixture stock; replace before launch.'),
  ('20000000-0000-4000-8000-000000000009', '00000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000009', 10, 'initial_stock', 'Test fixture stock; replace before launch.'),
  ('20000000-0000-4000-8000-000000000010', '00000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000010', 10, 'initial_stock', 'Test fixture stock; replace before launch.'),
  ('20000000-0000-4000-8000-000000000011', '00000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000011', 10, 'initial_stock', 'Test fixture stock; replace before launch.'),
  ('20000000-0000-4000-8000-000000000012', '00000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000012', 10, 'initial_stock', 'Test fixture stock; replace before launch.')
on conflict (id) do nothing;

insert into public.delivery_zones (store_id, name, region, delivery_fee)
select
  '00000000-0000-4000-8000-000000000001',
  defaults.name,
  defaults.region,
  0
from (
  values
    ('Nairobi Metropolitan', 'Nairobi County'),
    ('All over country', 'Kenya')
) as defaults(name, region)
where not exists (
  select 1
  from public.delivery_zones z
  where z.store_id = '00000000-0000-4000-8000-000000000001'
    and lower(z.name) = lower(defaults.name)
    and lower(z.region) = lower(defaults.region)
);

insert into public.delivery_methods (store_id, name, coverage, sort_order)
values
  ('00000000-0000-4000-8000-000000000001', 'Super Metro parcel', 'Thika to Nairobi', 1),
  ('00000000-0000-4000-8000-000000000001', 'Lopha parcel', '', 2),
  ('00000000-0000-4000-8000-000000000001', 'Pickup Mtaani', '', 3),
  ('00000000-0000-4000-8000-000000000001', 'Uber / Bolt parcel', '', 4)
on conflict (store_id, name) do nothing;

insert into public.store_policies (store_id, policy_type, locale, title, body, is_published)
values
  (
    '00000000-0000-4000-8000-000000000001',
    'privacy',
    'en',
    'Privacy Policy',
    E'Sayara Aesthetics respects your privacy and handles personal information responsibly.\n\n1. Information we collect\nWhen you sign up to our website, subscribe to our newsletter, or place an order or inquiry, we may collect your name, email address, phone number, and delivery details for order fulfillment and future preferences. Your shopping bag and wish list are stored locally on your device. Passwords are securely handled by our authentication provider and are not stored in our application tables.\n\n2. How we use your information\nWe use your contact and delivery details to respond to product inquiries, confirm and deliver orders, and send order updates. We may email you about new products when you subscribe to our newsletter.\n\n3. Data protection and sharing\nWe never sell your personal information. Delivery details needed to fulfill your order are shared only with our delivery partners. Access to customer records is protected by store membership and row-level security.\n\n4. Your choices\nYou may request to update or delete your contact or account information at any time by contacting us by email or through the website.',
    true
  ),
  (
    '00000000-0000-4000-8000-000000000001',
    'delivery',
    'en',
    'Delivery Policy',
    'We deliver across all 47 counties in Kenya. Delivery fees and estimated time are shown for the selected delivery zone and confirmed with you before dispatch.',
    true
  ),
  (
    '00000000-0000-4000-8000-000000000001',
    'returns',
    'en',
    'Returns and Exchanges',
    E'Your satisfaction matters to us.\n\nUnused and unopened items are eligible for exchange or return within seven days of delivery, in their original packaging.\n\nIf an item arrives damaged, please contact us within 48 hours of delivery and include a photo so we can arrange a prompt replacement.',
    true
  ),
  (
    '00000000-0000-4000-8000-000000000001',
    'terms',
    'en',
    'Terms and Conditions',
    E'By using the Sayara Aesthetics store, you agree to the following terms.\n\nAll items are subject to stock availability. Prices are listed in Kenyan shillings; US dollar prices may be shown where available.\n\nOrders placed via WhatsApp, email, or the storefront are confirmed once stock and delivery details have been verified by our team.\n\nAll Sayara Aesthetics branding, written content, and original imagery on this site belong to Sayara Aesthetics.',
    true
  )
on conflict (store_id, policy_type, locale) do update
set title = excluded.title,
    body = excluded.body,
    is_published = excluded.is_published;
