create table public.user_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  phone text,
  whatsapp_phone text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.stores (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  name text not null,
  logo_text text not null default '',
  logo_subtext text not null default '',
  logo_url text,
  favicon_initial text not null default 'S',
  currency_code text not null default 'KES' check (currency_code ~ '^[A-Z]{3}$'),
  currency_locale text not null default 'en-KE',
  timezone text not null default 'Africa/Nairobi',
  country text,
  city text,
  location_text text,
  phone text,
  whatsapp_phone text,
  contact_email text,
  instagram_url text,
  tiktok_url text,
  facebook_url text,
  announcement_text text,
  settings jsonb not null default '{}'::jsonb,
  is_published boolean not null default false,
  is_test_store boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.store_members (
  store_id uuid not null references public.stores(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('owner', 'admin')),
  status text not null default 'active' check (status in ('invited', 'active', 'disabled')),
  invited_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (store_id, user_id)
);

create table public.store_customers (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  full_name text not null,
  email text,
  phone text,
  whatsapp_phone text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, store_id),
  unique (store_id, user_id)
);

create table public.store_policies (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  policy_type text not null check (policy_type in ('delivery', 'returns', 'privacy', 'terms')),
  locale text not null default 'en',
  title text not null,
  body text not null,
  is_published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (store_id, policy_type, locale)
);

create table public.delivery_zones (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  name text not null,
  region text not null,
  delivery_fee numeric(12, 2) not null default 0 check (delivery_fee >= 0),
  estimated_days_min integer check (estimated_days_min is null or estimated_days_min >= 0),
  estimated_days_max integer check (
    estimated_days_max is null
    or (estimated_days_max >= 0 and (estimated_days_min is null or estimated_days_max >= estimated_days_min))
  ),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, store_id)
);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  name text not null,
  product_type text not null,
  description text not null default '',
  base_price numeric(12, 2) not null check (base_price >= 0),
  final_price numeric(12, 2) not null check (final_price >= 0),
  stock_count integer not null default 0 check (stock_count >= 0),
  restock_url text,
  image_url text not null,
  is_featured boolean not null default false,
  is_active boolean not null default true,
  is_test_data boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, store_id)
);

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete restrict,
  customer_id uuid,
  order_source text not null check (order_source in ('web', 'whatsapp', 'tiktok')),
  status text not null default 'pending_confirmation'
    check (status in ('draft', 'pending_confirmation', 'confirmed', 'processing', 'fulfilled', 'cancelled')),
  currency_code text not null check (currency_code ~ '^[A-Z]{3}$'),
  customer_name text not null,
  customer_email text,
  customer_phone text,
  customer_whatsapp text,
  subtotal_amount numeric(12, 2) not null default 0 check (subtotal_amount >= 0),
  delivery_fee numeric(12, 2) not null default 0 check (delivery_fee >= 0),
  discount_amount numeric(12, 2) not null default 0 check (discount_amount >= 0),
  total_amount numeric(12, 2) not null check (total_amount >= 0),
  source_reference text,
  customer_confirmed_at timestamptz,
  customer_confirmation_method text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, store_id),
  foreign key (customer_id, store_id)
    references public.store_customers(id, store_id) on delete set null (customer_id)
);

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null,
  order_id uuid not null,
  product_id uuid,
  product_name_snapshot text not null,
  product_type_snapshot text not null,
  quantity integer not null check (quantity > 0),
  base_unit_price numeric(12, 2) not null check (base_unit_price >= 0),
  unit_price numeric(12, 2) not null check (unit_price >= 0),
  line_total numeric(12, 2) not null check (line_total >= 0),
  created_at timestamptz not null default now(),
  foreign key (order_id, store_id)
    references public.orders(id, store_id) on delete cascade,
  foreign key (product_id, store_id)
    references public.products(id, store_id) on delete set null (product_id)
);

create table public.inventory_movements (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null,
  product_id uuid not null,
  quantity_change integer not null check (quantity_change <> 0),
  reason text not null check (reason in ('initial_stock', 'purchase', 'sale', 'adjustment', 'return', 'restock')),
  note text,
  order_id uuid,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (product_id, store_id)
    references public.products(id, store_id) on delete cascade,
  foreign key (order_id, store_id)
    references public.orders(id, store_id) on delete set null (order_id)
);

create table public.order_events (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null,
  order_id uuid not null,
  event_type text not null,
  previous_status text,
  new_status text,
  actor_type text not null check (actor_type in ('customer', 'admin', 'ai_agent', 'system')),
  actor_user_id uuid references auth.users(id) on delete set null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  foreign key (order_id, store_id)
    references public.orders(id, store_id) on delete cascade
);

create table public.whatsapp_conversations (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  customer_id uuid,
  whatsapp_number text not null,
  provider_conversation_id text,
  status text not null default 'open' check (status in ('open', 'waiting_for_customer', 'handed_off', 'closed')),
  assigned_to uuid references auth.users(id) on delete set null,
  last_message_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, store_id),
  foreign key (customer_id, store_id)
    references public.store_customers(id, store_id) on delete set null (customer_id)
);

create table public.whatsapp_messages (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null,
  conversation_id uuid not null,
  provider_message_id text unique,
  direction text not null check (direction in ('inbound', 'outbound')),
  sender_type text not null check (sender_type in ('customer', 'admin', 'ai_agent', 'system')),
  message_type text not null default 'text' check (message_type in ('text', 'image', 'document', 'audio', 'interactive', 'other')),
  body text,
  media_url text,
  delivery_status text not null default 'received'
    check (delivery_status in ('received', 'queued', 'sent', 'delivered', 'read', 'failed')),
  provider_payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  foreign key (conversation_id, store_id)
    references public.whatsapp_conversations(id, store_id) on delete cascade
);

create table public.whatsapp_agent_actions (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null,
  conversation_id uuid not null,
  order_id uuid,
  action_type text not null check (action_type in ('create_order', 'change_order', 'cancel_order', 'answer_question', 'handoff')),
  confirmation_status text not null default 'awaiting_customer'
    check (confirmation_status in ('not_required', 'awaiting_customer', 'confirmed', 'rejected', 'executed', 'failed')),
  requires_customer_confirmation boolean not null default true,
  requested_by text not null default 'ai_agent' check (requested_by in ('ai_agent', 'admin', 'system')),
  requested_by_user_id uuid references auth.users(id) on delete set null,
  reason text not null default '',
  confirmed_at timestamptz,
  confirmation_message_id uuid references public.whatsapp_messages(id) on delete set null,
  executed_at timestamptz,
  result jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  check (
    not requires_customer_confirmation
    or confirmation_status not in ('confirmed', 'executed')
    or (confirmed_at is not null and confirmation_message_id is not null)
  ),
  foreign key (conversation_id, store_id)
    references public.whatsapp_conversations(id, store_id) on delete cascade,
  foreign key (order_id, store_id)
    references public.orders(id, store_id) on delete set null (order_id)
);

create index stores_published_slug_idx on public.stores (slug) where is_published;
create index store_members_user_status_idx on public.store_members (user_id, status);
create index store_customers_user_store_idx on public.store_customers (user_id, store_id);
create index products_store_active_featured_sort_idx
  on public.products (store_id, is_active, is_featured, sort_order);
create index orders_store_created_idx on public.orders (store_id, created_at desc);
create index orders_store_source_created_idx on public.orders (store_id, order_source, created_at desc);
create index order_items_order_store_idx on public.order_items (order_id, store_id);
create index inventory_movements_product_created_idx
  on public.inventory_movements (product_id, store_id, created_at desc);
create index order_events_order_created_idx on public.order_events (order_id, store_id, created_at desc);
create index delivery_zones_store_active_idx on public.delivery_zones (store_id, is_active);
create index store_policies_store_published_idx on public.store_policies (store_id, is_published);
create index whatsapp_conversations_store_status_idx
  on public.whatsapp_conversations (store_id, status, last_message_at desc);
create index whatsapp_messages_conversation_created_idx
  on public.whatsapp_messages (conversation_id, created_at);
create index whatsapp_agent_actions_store_created_idx
  on public.whatsapp_agent_actions (store_id, created_at desc);

create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.user_profiles (user_id, full_name, phone, whatsapp_phone)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    nullif(new.raw_user_meta_data ->> 'phone', ''),
    nullif(new.raw_user_meta_data ->> 'whatsapp_phone', '')
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_auth_user();

create function public.is_store_member(p_store_id uuid, p_roles text[] default array['owner', 'admin'])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.store_members sm
    where sm.store_id = p_store_id
      and sm.user_id = auth.uid()
      and sm.status = 'active'
      and sm.role = any (p_roles)
  );
$$;

create function public.is_store_customer(p_store_id uuid, p_customer_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.store_customers sc
    where sc.id = p_customer_id
      and sc.store_id = p_store_id
      and sc.user_id = auth.uid()
  );
$$;

create function public.create_store_with_owner(
  p_slug text,
  p_name text,
  p_currency_code text default 'KES'
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_store_id uuid;
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then
    raise exception 'Sign in is required to create a store';
  end if;

  insert into public.stores (slug, name, currency_code)
  values (lower(trim(p_slug)), trim(p_name), upper(trim(p_currency_code)))
  returning id into v_store_id;

  insert into public.store_members (store_id, user_id, role, status)
  values (v_store_id, v_user_id, 'owner', 'active');

  return v_store_id;
end;
$$;

create function public.apply_inventory_movement()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.products
  set stock_count = stock_count + new.quantity_change
  where id = new.product_id
    and store_id = new.store_id
    and stock_count + new.quantity_change >= 0;

  if not found then
    raise exception 'Inventory movement would make stock negative or product does not exist';
  end if;

  return new;
end;
$$;

create function public.prevent_direct_stock_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.stock_count <> 0 then
      raise exception 'Set initial stock by adding an inventory movement';
    end if;
    return new;
  end if;

  if new.stock_count is distinct from old.stock_count and pg_trigger_depth() < 2 then
    raise exception 'Change stock by adding an inventory movement';
  end if;
  return new;
end;
$$;

create function public.validate_whatsapp_agent_confirmation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.requires_customer_confirmation
    and new.confirmation_status in ('confirmed', 'executed')
  then
    if new.confirmed_at is null or new.confirmation_message_id is null then
      raise exception 'Customer confirmation evidence is required before this agent action can proceed';
    end if;

    perform 1
    from public.whatsapp_messages m
    where m.id = new.confirmation_message_id
      and m.store_id = new.store_id
      and m.conversation_id = new.conversation_id
      and m.direction = 'inbound'
      and m.sender_type = 'customer';

    if not found then
      raise exception 'Confirmation must reference an inbound customer message in this conversation';
    end if;
  end if;

  return new;
end;
$$;

create trigger products_prevent_direct_stock_change
  before insert or update on public.products
  for each row execute function public.prevent_direct_stock_change();

create trigger inventory_movement_apply_stock
  after insert on public.inventory_movements
  for each row execute function public.apply_inventory_movement();

create trigger whatsapp_agent_actions_validate_confirmation
  before insert or update
  on public.whatsapp_agent_actions
  for each row execute function public.validate_whatsapp_agent_confirmation();

create trigger user_profiles_set_updated_at before update on public.user_profiles
  for each row execute function public.set_updated_at();
create trigger stores_set_updated_at before update on public.stores
  for each row execute function public.set_updated_at();
create trigger store_customers_set_updated_at before update on public.store_customers
  for each row execute function public.set_updated_at();
create trigger store_policies_set_updated_at before update on public.store_policies
  for each row execute function public.set_updated_at();
create trigger delivery_zones_set_updated_at before update on public.delivery_zones
  for each row execute function public.set_updated_at();
create trigger products_set_updated_at before update on public.products
  for each row execute function public.set_updated_at();
create trigger orders_set_updated_at before update on public.orders
  for each row execute function public.set_updated_at();
create trigger whatsapp_conversations_set_updated_at before update on public.whatsapp_conversations
  for each row execute function public.set_updated_at();

alter table public.user_profiles enable row level security;
alter table public.stores enable row level security;
alter table public.store_members enable row level security;
alter table public.store_customers enable row level security;
alter table public.store_policies enable row level security;
alter table public.delivery_zones enable row level security;
alter table public.products enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.inventory_movements enable row level security;
alter table public.order_events enable row level security;
alter table public.whatsapp_conversations enable row level security;
alter table public.whatsapp_messages enable row level security;
alter table public.whatsapp_agent_actions enable row level security;

create policy "Users read own profile"
  on public.user_profiles for select to authenticated
  using (user_id = auth.uid());
create policy "Users update own profile"
  on public.user_profiles for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy "Published stores are public; members can read their stores"
  on public.stores for select
  using (is_published or public.is_store_member(id));
create policy "Store members update store settings"
  on public.stores for update to authenticated
  using (public.is_store_member(id))
  with check (public.is_store_member(id));

create policy "Members read store memberships"
  on public.store_members for select to authenticated
  using (user_id = auth.uid() or public.is_store_member(store_id));
create policy "Owners manage store memberships"
  on public.store_members for all to authenticated
  using (public.is_store_member(store_id, array['owner']))
  with check (public.is_store_member(store_id, array['owner']));

create policy "Customers and members read store customer records"
  on public.store_customers for select to authenticated
  using (user_id = auth.uid() or public.is_store_member(store_id));
create policy "Customers update own contact record"
  on public.store_customers for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());
create policy "Store members manage customer records"
  on public.store_customers for all to authenticated
  using (public.is_store_member(store_id))
  with check (public.is_store_member(store_id));

create policy "Published policies are public; members can read all"
  on public.store_policies for select
  using (
    public.is_store_member(store_id)
    or (
      is_published
      and exists (select 1 from public.stores s where s.id = store_id and s.is_published)
    )
  );
create policy "Store members manage policies"
  on public.store_policies for all to authenticated
  using (public.is_store_member(store_id))
  with check (public.is_store_member(store_id));

create policy "Active delivery zones are public; members can read all"
  on public.delivery_zones for select
  using (
    public.is_store_member(store_id)
    or (
      is_active
      and exists (select 1 from public.stores s where s.id = store_id and s.is_published)
    )
  );
create policy "Store members manage delivery zones"
  on public.delivery_zones for all to authenticated
  using (public.is_store_member(store_id))
  with check (public.is_store_member(store_id));

create policy "Active products for published stores are public"
  on public.products for select
  using (
    public.is_store_member(store_id)
    or (
      is_active
      and exists (select 1 from public.stores s where s.id = store_id and s.is_published)
    )
  );
create policy "Store members add products"
  on public.products for insert to authenticated
  with check (public.is_store_member(store_id));
create policy "Store members update products"
  on public.products for update to authenticated
  using (public.is_store_member(store_id))
  with check (public.is_store_member(store_id));

create policy "Customers and members read their orders"
  on public.orders for select to authenticated
  using (
    public.is_store_member(store_id)
    or public.is_store_customer(store_id, customer_id)
  );
create policy "Store members add orders"
  on public.orders for insert to authenticated
  with check (public.is_store_member(store_id));
create policy "Store members update orders"
  on public.orders for update to authenticated
  using (public.is_store_member(store_id))
  with check (public.is_store_member(store_id));

create policy "Customers and members read order items"
  on public.order_items for select to authenticated
  using (
    public.is_store_member(store_id)
    or exists (
      select 1
      from public.orders o
      where o.id = public.order_items.order_id
        and o.store_id = public.order_items.store_id
        and public.is_store_customer(o.store_id, o.customer_id)
    )
  );
create policy "Store members add order items"
  on public.order_items for insert to authenticated
  with check (public.is_store_member(store_id));
create policy "Store members update order items"
  on public.order_items for update to authenticated
  using (public.is_store_member(store_id))
  with check (public.is_store_member(store_id));

create policy "Store members read inventory movements"
  on public.inventory_movements for select to authenticated
  using (public.is_store_member(store_id));
create policy "Store members add inventory movements"
  on public.inventory_movements for insert to authenticated
  with check (public.is_store_member(store_id));

create policy "Customers and members read order events"
  on public.order_events for select to authenticated
  using (
    public.is_store_member(store_id)
    or exists (
      select 1
      from public.orders o
      where o.id = public.order_events.order_id
        and o.store_id = public.order_events.store_id
        and public.is_store_customer(o.store_id, o.customer_id)
    )
  );
create policy "Store members add order events"
  on public.order_events for insert to authenticated
  with check (public.is_store_member(store_id));

create policy "Store members open WhatsApp conversations"
  on public.whatsapp_conversations for insert to authenticated
  with check (public.is_store_member(store_id));
create policy "Store members update WhatsApp conversations"
  on public.whatsapp_conversations for update to authenticated
  using (public.is_store_member(store_id))
  with check (public.is_store_member(store_id));
create policy "Store members read WhatsApp messages"
  on public.whatsapp_messages for select to authenticated
  using (public.is_store_member(store_id));
create policy "Store members add WhatsApp messages"
  on public.whatsapp_messages for insert to authenticated
  with check (public.is_store_member(store_id));
create policy "Store members read agent action audit"
  on public.whatsapp_agent_actions for select to authenticated
  using (public.is_store_member(store_id));
create policy "Store members add agent action audit"
  on public.whatsapp_agent_actions for insert to authenticated
  with check (public.is_store_member(store_id));
create policy "Store members update agent action audit"
  on public.whatsapp_agent_actions for update to authenticated
  using (public.is_store_member(store_id))
  with check (public.is_store_member(store_id));

grant execute on function public.is_store_member(uuid, text[]) to anon, authenticated;
grant execute on function public.is_store_customer(uuid, uuid) to authenticated;
revoke all on function public.create_store_with_owner(text, text, text) from public, anon;
grant execute on function public.create_store_with_owner(text, text, text) to authenticated;
