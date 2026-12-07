# Sayara Aesthetics storefront

React + TypeScript storefront adapted from the separate `glowing` reference folder.
The reference clone remains unchanged.

## Run locally

```sh
npm install
npm run dev
```

## Connect Supabase

Copy `.env.example` to `.env.local` and set `VITE_SUPABASE_URL` and
`VITE_SUPABASE_PUBLISHABLE_KEY` to the project's Supabase URL and publishable key.
Set `VITE_STORE_SLUG` to the published store slug. In local development, the
storefront defaults to `sayara-local-test` when this variable is omitted.

Run `supabase/migrations/20261206140000_create_store_products_and_orders.sql`
and then `supabase/migrations/20261206144000_add_product_detail_experience.sql`
and `supabase/migrations/20261206150000_add_pinterest_and_newsletter.sql` in the
Supabase SQL Editor, followed by `supabase/seed.sql` to create the isolated
published test store and its sample catalog. The test store is marked
`is_test_store`; every seeded product is marked `is_test_data`. The storefront
filters test records to the test store and never treats them as live inventory.
Do not use the test-store slug for a production deployment.

Products belong to a store and are loaded from Supabase by store slug. Product
names, types, descriptions, prices, stock, restock URLs, image URLs, and featured
status are database fields, not branding JSON. The local sample images stay in
`public/assets/images`; product records store their corresponding site-relative
image paths. Stock changes are recorded as inventory movements, which update the
product stock count.

The schema includes Supabase Auth-backed profiles, store owners/admin memberships,
customers, store settings, delivery zones and policies, products and inventory
history, orders and item snapshots, order event history, and WhatsApp conversations,
messages, and agent-action audit records. Passwords and confirmation passwords are
never stored in application tables. Store-scoped row-level security isolates data;
the WhatsApp agent tables are intended for trusted server-side/Edge Function
workflows, not direct anonymous writes. Orders record their source as `web`,
`whatsapp`, or `tiktok`, and customer confirmation is tracked before agent actions
are marked confirmed or executed.

The storefront includes `/products`, `/products/:id`, `/cart`, `/checkout`, and
`/payment` pages. Product detail content can be managed with the `volume_label`, `key_benefit`, `skin_type`,
`ingredients`, `how_to_use`, and `warnings` product fields, plus the
`product_images`, `product_ritual_steps`, `product_recommendations`, and
`product_reviews` tables. Only approved reviews are public; set `photo_consent`
before adding a customer photo, and set `verified_purchase` only after checking
the order record. Without the product-detail migration, core product pages still
render; gallery, ritual, curated pairing, and review data remain unavailable until
the migration is applied. Add a second `gallery` image in `product_images` to
enable the alternate-angle hover on product cards. The shopping bag is stored in this browser
per store. To show its free-delivery progress, set a positive numeric
`free_delivery_threshold` in the store's `settings` JSON. `volume_label` is
display-only; selectable size/type variants with per-option prices and stock are
not yet represented in the database.

Checkout supports personal or gift orders, Kenyan delivery details, and M-Pesa,
card, and pay-on-delivery choices. County suggestions cover all 47 counties, and
the map link opens a Google Maps search for the entered town and county; it does
not save a map pin. Pickup services are marked unavailable until delivery
integrations are configured. The displayed order-number pattern is only a preview:
submitting orders and payments is intentionally disabled until trusted
server-side order and payment provider integrations are configured. M-Pesa STK
requests are not sent, and the UI never claims a payment succeeded without
provider confirmation. Product inquiries can still open WhatsApp. The footer
newsletter form stores a subscriber's email per store. Sending new-drop emails
still requires a trusted email provider/Edge Function.

## Edit brand and page content

Update `src/config/shop.json` for shared defaults, colors, page copy, navigation,
feature cards, and promotional cards. Store-specific name/logo, currency,
announcement, contact information, and social links load from the selected Supabase
store, falling back to JSON defaults where needed. The default theme balances warm
ivory with powder and petal pink surfaces, rose and berry accents, and deep cocoa
text. The original beige palette remains selectable from the sidebar; the selection
is saved in this browser. English and Swahili page copy are included.

Keep the Supabase publishable key in `VITE_SUPABASE_PUBLISHABLE_KEY`; never put a
service-role or secret key in a `VITE_` variable or browser code. Use a trusted
server-side function for checkout writes and WhatsApp provider credentials.
