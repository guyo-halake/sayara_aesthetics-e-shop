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
and `supabase/migrations/20261206150000_add_pinterest_and_newsletter.sql`,
`supabase/migrations/20261206153000_add_admin_operations.sql`,
`supabase/migrations/20261207160000_admin_dashboard_access.sql`,
`supabase/migrations/20261210110000_add_customer_product_requests.sql`,
`supabase/migrations/20261210121500_admin_shop_configuration.sql`, and
`supabase/migrations/20261210130000_add_admin_catalog_and_saved_carts.sql` in the
Supabase SQL Editor, followed by `supabase/seed.sql` to create the isolated
published test store and its sample catalog. The test store is marked
`is_test_store`; every seeded product is marked `is_test_data`. The storefront
filters test records to the test store and never treats them as live inventory.
Do not use the test-store slug for a production deployment.

The admin inventory page stores customer requests for unavailable products in
`product_requests`. Apply the corresponding migration before using request logging.
The admin catalog and saved-cart features also require the catalog/categories,
product-image storage, and `store_carts` migration before they can be used.
The shop configuration migration installs delivery methods, logo asset storage,
discount bounds, default delivery zones, and the initial English store policies.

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
not save a map pin. Pickup services come from the
active `delivery_methods` rows. Orders are placed through the `place_store_order`
database function, which prices items, checks stock, and numbers orders on the
server. Customers pay by M-Pesa manually and submit the code, which an admin
confirms, or pay on delivery. Automatic STK prompts and card payments need a
payment provider and are not included. Orders can be tracked at `/track`.
Product inquiries can still open WhatsApp. The footer
newsletter form stores a subscriber's email per store. Sending new-drop emails
still requires a trusted email provider/Edge Function.

## Edit brand and page content

Update `src/config/shop.json` for shared defaults, colors, page copy, navigation,
feature cards, and promotional cards. Store-specific name/logo, currency,
announcement, contact information, and social links load from the selected Supabase
store, falling back to JSON defaults where needed. The default theme balances warm
ivory with powder and petal pink surfaces, rose and berry accents, and deep cocoa
text. The original warm beige palette is saved as Sayara Original; it uses the
provided Sayara logo, a visible announcement bar, model hero photography, and
minimal, background-free featured cards in a four-column grid (up to 16 products),
with review-aware ratings and compact purchase actions. Sayara Theme 1
adds an editorial blush layout with a single-row header, rounded hero, featured
product spotlight, overlay collection cards, review-aware product cards, and Lora
display typography. Its announcement, product carousel, and header/cart actions
are responsive; the cart stays in normal header flow. The storefront theme
switcher previews Soft, Chic, and Dreamy palettes immediately and saves the
choice in the current browser; the saved store theme remains unchanged until
updated in Admin. Product ratings are shown only when approved reviews exist.
The original remains the default. English and Swahili page copy are included.

Keep the Supabase publishable key in `VITE_SUPABASE_PUBLISHABLE_KEY`; never put a
service-role or secret key in a `VITE_` variable or browser code. Use a trusted
server-side function for checkout writes and WhatsApp provider credentials.

## Order alerts and going live

Apply `20261221090000_storefront_checkout.sql`, then deploy the alert function and
apply `20261221093000_admin_push_notifications.sql` (it contains the project URL):

```sh
npx supabase functions deploy notify-order --no-verify-jwt --project-ref <project-ref>
npx supabase secrets set VAPID_PUBLIC_KEY=... VAPID_PRIVATE_KEY=... VAPID_SUBJECT=https://... --project-ref <project-ref>
```

`VITE_VAPID_PUBLIC_KEY` must hold the same public key at build time. The private key
must never be given a `VITE_` name.

## Customer accounts

Apply `20261221100000_customer_product_descriptions.sql` and
`20261221110000_customer_accounts.sql`, then deploy the phone sign-in function:

```sh
npx supabase functions deploy customer-login --no-verify-jwt --project-ref <project-ref>
```

In Supabase, under Authentication:

- URL Configuration: set the Site URL to the live address and allow
  `https://<live-address>/profile` and `https://<live-address>/reset-password`.
- SMTP Settings: add a real mail sender. The built-in one is only for testing, so
  customers would not receive confirmation or password-reset emails.

Customers sign in at `/login`; staff can use the same page and land on `/admin`.
Customers only reach their own profile, orders and payments, through the functions in
the accounts migration. Order stages (received, confirmed, packaging, on the way,
arrived) follow the order and delivery status set in Admin.

## Payments (Paystack)

Apply `20261221120000_paystack_payments.sql`, set the secrets, then deploy:

```sh
npx supabase secrets set PAYSTACK_SECRET_KEY=... PAYSTACK_SUBACCOUNT=... SITE_URL=https://... --project-ref <project-ref>
npx supabase functions deploy paystack --no-verify-jwt --project-ref <project-ref>
```

Customers get an M-Pesa prompt or Paystack's card page. The function asks Paystack
before marking anything paid, and a job checks unfinished payments every two minutes,
so no webhook is required. `PAYSTACK_SUBACCOUNT` sends the shop's money to its own
payout number instead of the main Paystack account's.

## Customer messages (WhatsApp and email)

The database writes a message into `message_outbox` when someone creates an account, places an order, pays, and when an order is confirmed, packed, on the way, delivered or cancelled. Each order gets each message once. Staff edit the wording, or switch a message off, in **Admin → Customer messages**.

n8n sends them: import `n8n/sayara-customer-messages.json`, then

1. create a **Supabase API** credential named `Sayara Supabase` (host `https://kodxvzkmbqrkjhkfwafc.supabase.co`, the project's service role key);
2. create an **SMTP** credential named `Sayara email (SMTP)` (Gmail: `smtp.gmail.com`, port 465, SSL, the sender's app password);
3. in the **Settings** node, set `waha_url` to the WhatsApp gateway (WAHA) that is paired with Sayara's WhatsApp number;
4. activate the workflow. It runs every minute; "Run now" sends straight away.

A message that fails is tried again, up to 5 times; the reason shows in the admin list. Messages only go out while n8n and WAHA are running.

County and town lists: `src/config/kenya-places.json`, from kenya-locations (https://github.com/DavidAmunga/kenya-locations), CC BY 4.0, data from IEBC and KNBS.
