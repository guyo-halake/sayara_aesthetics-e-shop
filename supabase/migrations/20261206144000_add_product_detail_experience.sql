alter table public.products
  add column volume_label text not null default '',
  add column key_benefit text not null default '',
  add column skin_type text not null default '',
  add column ingredients text not null default '',
  add column how_to_use text not null default '',
  add column warnings text not null default '';

create table public.product_images (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null,
  product_id uuid not null,
  image_url text not null,
  alt_text text not null default '',
  image_type text not null default 'gallery'
    check (image_type in ('gallery', 'texture', 'application', 'lifestyle', 'packaging')),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  foreign key (product_id, store_id)
    references public.products(id, store_id) on delete cascade
);

create table public.product_ritual_steps (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null,
  product_id uuid not null,
  step_number integer not null check (step_number > 0),
  title text not null,
  instruction text not null,
  created_at timestamptz not null default now(),
  unique (store_id, product_id, step_number),
  foreign key (product_id, store_id)
    references public.products(id, store_id) on delete cascade
);

create table public.product_recommendations (
  store_id uuid not null,
  product_id uuid not null,
  recommended_product_id uuid not null,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  primary key (store_id, product_id, recommended_product_id),
  check (product_id <> recommended_product_id),
  foreign key (product_id, store_id)
    references public.products(id, store_id) on delete cascade,
  foreign key (recommended_product_id, store_id)
    references public.products(id, store_id) on delete cascade
);

create table public.product_reviews (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null,
  product_id uuid not null,
  display_name text not null default 'Sayara customer',
  rating smallint not null check (rating between 1 and 5),
  title text not null default '',
  body text not null,
  verified_purchase boolean not null default false,
  customer_photo_url text,
  photo_consent boolean not null default false,
  is_approved boolean not null default false,
  created_at timestamptz not null default now(),
  check (customer_photo_url is null or photo_consent),
  foreign key (product_id, store_id)
    references public.products(id, store_id) on delete cascade
);

create index product_images_product_sort_idx
  on public.product_images (store_id, product_id, sort_order);
create index product_ritual_steps_product_number_idx
  on public.product_ritual_steps (store_id, product_id, step_number);
create index product_recommendations_product_sort_idx
  on public.product_recommendations (store_id, product_id, sort_order);
create index product_reviews_product_approved_idx
  on public.product_reviews (store_id, product_id, is_approved, created_at desc);

alter table public.product_images enable row level security;
alter table public.product_ritual_steps enable row level security;
alter table public.product_recommendations enable row level security;
alter table public.product_reviews enable row level security;

create policy "Published products expose their gallery"
  on public.product_images for select
  using (
    exists (
      select 1
      from public.products p
      join public.stores s on s.id = p.store_id
      where p.id = product_images.product_id
        and p.store_id = product_images.store_id
        and p.is_active
        and p.is_test_data = s.is_test_store
        and s.is_published
    )
  );
create policy "Store members manage product galleries"
  on public.product_images for all to authenticated
  using (public.is_store_member(store_id))
  with check (public.is_store_member(store_id));

create policy "Published products expose their rituals"
  on public.product_ritual_steps for select
  using (
    exists (
      select 1
      from public.products p
      join public.stores s on s.id = p.store_id
      where p.id = product_ritual_steps.product_id
        and p.store_id = product_ritual_steps.store_id
        and p.is_active
        and p.is_test_data = s.is_test_store
        and s.is_published
    )
  );
create policy "Store members manage product rituals"
  on public.product_ritual_steps for all to authenticated
  using (public.is_store_member(store_id))
  with check (public.is_store_member(store_id));

create policy "Published products expose active recommendations"
  on public.product_recommendations for select
  using (
    exists (
      select 1
      from public.products p
      join public.stores s on s.id = p.store_id
      join public.products recommended
        on recommended.id = product_recommendations.recommended_product_id
        and recommended.store_id = product_recommendations.store_id
      where p.id = product_recommendations.product_id
        and p.store_id = product_recommendations.store_id
        and p.is_active
        and recommended.is_active
        and p.is_test_data = s.is_test_store
        and recommended.is_test_data = s.is_test_store
        and s.is_published
    )
  );
create policy "Store members manage product recommendations"
  on public.product_recommendations for all to authenticated
  using (public.is_store_member(store_id))
  with check (public.is_store_member(store_id));

create policy "Published products expose approved reviews"
  on public.product_reviews for select
  using (
    is_approved
    and (customer_photo_url is null or photo_consent)
    and exists (
      select 1
      from public.products p
      join public.stores s on s.id = p.store_id
      where p.id = product_reviews.product_id
        and p.store_id = product_reviews.store_id
        and p.is_active
        and p.is_test_data = s.is_test_store
        and s.is_published
    )
  );
create policy "Store members manage product reviews"
  on public.product_reviews for all to authenticated
  using (public.is_store_member(store_id))
  with check (public.is_store_member(store_id));

grant select on public.product_images, public.product_ritual_steps,
  public.product_recommendations, public.product_reviews to anon, authenticated;
grant insert, update, delete on public.product_images, public.product_ritual_steps,
  public.product_recommendations, public.product_reviews to authenticated;
