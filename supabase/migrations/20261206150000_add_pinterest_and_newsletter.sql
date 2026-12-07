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
