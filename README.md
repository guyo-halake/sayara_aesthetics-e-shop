# Sayara Aesthetics

Pretty things, properly shopped. Mobile-first e-commerce storefront + admin
panel for Sayara Aesthetics (Kenya) — scrubs, medic accessories, beauty
products, and jewellery/charms.

## What's built

**Storefront**
- Home: hero (real photo, admin-editable), category strip, minimalist 4-card Best Sellers
- Shop: search, category/stock/new-drop filters (bottom sheet), sort, full grid
- Product detail: gallery, quantifier, Add to Cart / Order via WhatsApp / Wishlist
- Cart: line items, quantity steppers, Checkout & Pay vs Order via WhatsApp
- Delivery & Service: payment methods, delivery info, WhatsApp explainer, FAQ
- Profile: order history (stub — wire to Supabase auth by phone), wishlist

**Admin (`/admin`)**
- Overview: product/order counts, low-stock alerts
- Products: add/edit/delete, real image upload to Supabase Storage, stock, category, flags
- Orders: list with source tag (Paid Online / WhatsApp / Manual), one-tap status advance
- Storefront Settings: live-editable logo, hero image, brand name, tagline, WhatsApp number

No mock data — the 4 seed products in `supabase/seed.sql` are Sayara's real
launch catalog. Product photos are uploaded through `/admin/products`; until
uploaded, cards show a soft placeholder ("Photo coming soon") rather than a
stock photo.

## Architecture

```
[Next.js App Router] — storefront + admin, same app
   -> [Supabase Postgres] via supabase-js  (products, orders, categories, settings)
   -> [Supabase Auth] for admin login
   -> [Supabase Storage] for product/hero/logo images
   -> [Zustand + localStorage] for cart + wishlist (client-side, no login required to shop)
   -> [wa.me deep links] for WhatsApp ordering
   -> (not yet wired) Daraja STK Push / Paystack / Sendy — see Roadmap
```

## Tech stack

| Layer | Choice |
|---|---|
| Framework | Next.js 14 (App Router), React, TypeScript |
| Styling | Tailwind CSS — custom tokens: cream/blush/lavender/rose/gold/ink |
| Fonts | Sora (display), Inter (body), Instrument Serif Italic (logo only) |
| Database | Supabase Postgres |
| Auth | Supabase Auth (admin_users table gates write access via RLS) |
| Storage | Supabase Storage (`product-images` bucket) |
| Cart/Wishlist state | Zustand, persisted to localStorage |

## Setup

1. `npm install`
2. Create a Supabase project → run `supabase/schema.sql` in the SQL editor, then `supabase/seed.sql`
3. Create a public Storage bucket named `product-images`
4. Copy `.env.example` to `.env.local` and fill in your Supabase URL + anon key (Daraja/Paystack/Sendy keys can stay blank until those integrations are wired in)
5. To create your first admin login: sign up a user in Supabase Auth, then insert their `id` into `admin_users`
6. `npm run dev`

## Roadmap (not yet built)

- Daraja STK Push checkout flow
- Paystack card checkout
- Bank transfer reference confirmation UI
- Sendy shipping quote at checkout (cart currently uses a flat placeholder delivery fee)
- CallMeBot + Nodemailer admin order notifications
- Phone-number-based customer login for real order history on the Profile page
- Discount/promo codes

## License

Private/Proprietary — client project. Developed by P3L Developers.
# sayara_aesthetics-e-shop
