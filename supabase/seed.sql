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
