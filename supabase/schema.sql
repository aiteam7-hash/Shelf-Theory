-- Shelf Theory: Supabase schema. Run once in the Supabase SQL editor (Dashboard -> SQL -> New query -> paste -> Run).
-- Sign-in is Google only (Authentication -> Providers -> Google). Every signed-in user gets a row in public.profiles.
-- Money is integer paise, dates are ISO dates, same as src/lib/types.ts.

create extension if not exists "pgcrypto";

-- ---------- enums ----------
do $$ begin
  create type user_role as enum ('supplier', 'retailer', 'admin');
exception when duplicate_object then null; end $$;
do $$ begin
  create type shelf_status as enum ('open', 'booked', 'paused');
exception when duplicate_object then null; end $$;
do $$ begin
  create type booking_status as enum ('requested', 'approved', 'confirmed', 'active', 'completed', 'declined', 'cancelled');
exception when duplicate_object then null; end $$;
do $$ begin
  create type stock_kind as enum ('delivered', 'sold', 'damaged', 'returned', 'settled');
exception when duplicate_object then null; end $$;
do $$ begin
  create type photo_outcome as enum ('visible', 'needs_clearer', 'needs_review', 'awaiting');
exception when duplicate_object then null; end $$;

-- ---------- businesses ----------
create table if not exists public.suppliers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  tagline text not null default '',
  about text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.stores (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  owner text not null default '',
  neighbourhood text not null,
  address text not null default '',
  about text not null default '',
  theme jsonb not null default '{}'::jsonb,
  interests text[] not null default '{}',
  terms text not null default 'Daily photo by 8 pm. Unsold packs returned or settled at supplier price within 7 days.',
  footfall text not null default 'Not shared yet',
  created_at timestamptz not null default now()
);

-- ---------- profiles: one per Google account ----------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text,
  full_name text,
  avatar_url text,
  role user_role,
  business_name text,
  neighbourhood text,
  supplier_id uuid references public.suppliers (id) on delete set null,
  store_id uuid references public.stores (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Google fills email, name and picture; the sign-up page fills role and business (src/lib/supabase.ts saveProfile).
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, full_name, avatar_url)
  values (new.id, new.email, coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name'), new.raw_user_meta_data ->> 'avatar_url')
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- When a profile gets its role and business, create the brand or store it owns.
create or replace function public.link_business()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.updated_at := now();
  if new.role = 'supplier' and new.supplier_id is null and coalesce(new.business_name, '') <> '' then
    insert into public.suppliers (name, tagline, about)
    values (new.business_name, 'New on Shelf Theory.', new.business_name || ' is looking for its first neighbourhood shelf trials.')
    returning id into new.supplier_id;
  elsif new.role = 'retailer' and new.store_id is null and coalesce(new.business_name, '') <> '' then
    insert into public.stores (name, owner, neighbourhood, address, about)
    values (new.business_name, coalesce(new.full_name, ''), coalesce(new.neighbourhood, 'Bengaluru'), coalesce(new.neighbourhood, '') || ', Bengaluru',
            new.business_name || ' is a neighbourhood store in ' || coalesce(new.neighbourhood, 'Bengaluru') || '.')
    returning id into new.store_id;
  end if;
  -- nobody makes themselves admin from the browser
  if new.role = 'admin' and (tg_op = 'INSERT' or old.role is distinct from 'admin') and auth.uid() is not null then
    raise exception 'admin role is assigned in the dashboard only';
  end if;
  return new;
end $$;

drop trigger if exists profiles_link_business on public.profiles;
create trigger profiles_link_business before insert or update on public.profiles
  for each row execute function public.link_business();

-- helpers for row level security
create or replace function public.my_supplier() returns uuid language sql stable security definer set search_path = public as $$
  select supplier_id from public.profiles where id = auth.uid() $$;
create or replace function public.my_store() returns uuid language sql stable security definer set search_path = public as $$
  select store_id from public.profiles where id = auth.uid() $$;
create or replace function public.is_admin() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select role = 'admin' from public.profiles where id = auth.uid()), false) $$;

-- ---------- marketplace ----------
create table if not exists public.shelves (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores (id) on delete cascade,
  title text not null,
  location text not null default '',
  width_cm numeric not null check (width_cm > 0),
  height_cm numeric not null check (height_cm > 0),
  depth_cm numeric not null check (depth_cm > 0),
  category text not null default '',
  wanted text not null default '',
  fee_paise integer not null check (fee_paise >= 0),
  duration_days integer not null check (duration_days between 1 and 90),
  available_from date not null,
  available_until date not null,
  return_terms text not null default '',
  photo_url text,
  status shelf_status not null default 'open',
  created_at timestamptz not null default now(),
  check (available_until >= available_from)
);

create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  supplier_id uuid not null references public.suppliers (id) on delete cascade,
  name text not null,
  variant text not null default '',
  category text not null default '',
  mrp_paise integer not null check (mrp_paise >= 0),
  proceeds_paise integer not null check (proceeds_paise >= 0),
  cost_paise integer,
  pack_size text not null default '',
  pack_width_cm numeric not null check (pack_width_cm > 0),
  pack_height_cm numeric not null check (pack_height_cm > 0),
  qty_available integer not null default 0 check (qty_available >= 0),
  art jsonb not null default '{}'::jsonb,
  image_url text,
  created_at timestamptz not null default now()
);

create table if not exists public.bookings (
  id uuid primary key default gen_random_uuid(),
  shelf_id uuid not null references public.shelves (id) on delete restrict,
  store_id uuid not null references public.stores (id) on delete restrict,
  supplier_id uuid not null references public.suppliers (id) on delete restrict,
  product_id uuid not null references public.products (id) on delete restrict,
  facings integer not null check (facings > 0),
  qty integer not null check (qty > 0),
  start_date date not null,
  end_date date not null,
  duration_days integer not null,
  status booking_status not null default 'requested',
  fee_paise integer not null check (fee_paise >= 0),
  commission_bps integer not null default 1500 check (commission_bps between 0 and 10000),
  payment_id uuid,
  note text,
  payout_paid boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.stock_entries (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings (id) on delete cascade,
  date date not null,
  kind stock_kind not null,
  qty integer not null check (qty > 0),
  reason text,
  note text,
  by_role text not null,
  ts timestamptz not null default now()
);

create table if not exists public.shelf_photos (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings (id) on delete cascade,
  product_id uuid not null references public.products (id),
  date date not null,
  ts timestamptz not null default now(),
  image_url text,
  hash text not null default '',
  outcome photo_outcome not null default 'awaiting',
  reason text not null default '',
  origin text not null default 'checks' check (origin in ('sample', 'checks', 'manual'))
);

create table if not exists public.queries (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings (id) on delete cascade,
  date date not null,
  status text not null default 'open' check (status in ('open', 'resolved')),
  messages jsonb not null default '[]'::jsonb,
  resolution jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.returns (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings (id) on delete cascade,
  qty integer not null check (qty >= 0),
  mode text not null check (mode in ('return', 'settle')),
  status text not null default 'requested' check (status in ('requested', 'acknowledged', 'completed')),
  settle_amount_paise integer,
  requested_by user_role not null,
  confirmed_qty integer,
  completed_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings (id) on delete cascade,
  amount_paise integer not null check (amount_paise >= 0),
  method text not null default 'simulated',
  status text not null default 'succeeded',
  receipt_no text not null,
  ts timestamptz not null default now()
);

create table if not exists public.invites (
  id uuid primary key default gen_random_uuid(),
  shelf_id uuid not null references public.shelves (id) on delete cascade,
  supplier_id uuid not null references public.suppliers (id) on delete cascade,
  status text not null default 'sent' check (status in ('sent', 'accepted')),
  ts timestamptz not null default now()
);

create table if not exists public.activity (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid references public.bookings (id) on delete cascade,
  text text not null,
  ts timestamptz not null default now()
);

create index if not exists shelves_store_idx on public.shelves (store_id);
create index if not exists shelves_status_idx on public.shelves (status);
create index if not exists products_supplier_idx on public.products (supplier_id);
create index if not exists bookings_store_idx on public.bookings (store_id);
create index if not exists bookings_supplier_idx on public.bookings (supplier_id);
create index if not exists stock_booking_idx on public.stock_entries (booking_id);
create index if not exists photos_booking_idx on public.shelf_photos (booking_id);

-- ---------- row level security ----------
alter table public.profiles enable row level security;
alter table public.suppliers enable row level security;
alter table public.stores enable row level security;
alter table public.shelves enable row level security;
alter table public.products enable row level security;
alter table public.bookings enable row level security;
alter table public.stock_entries enable row level security;
alter table public.shelf_photos enable row level security;
alter table public.queries enable row level security;
alter table public.returns enable row level security;
alter table public.payments enable row level security;
alter table public.invites enable row level security;
alter table public.activity enable row level security;

-- a booking is visible to its brand, its store and admin
create or replace function public.can_see_booking(b uuid) returns boolean language sql stable security definer set search_path = public as $$
  select public.is_admin() or exists (select 1 from public.bookings x where x.id = b and (x.supplier_id = public.my_supplier() or x.store_id = public.my_store())) $$;

drop policy if exists "own profile" on public.profiles;
create policy "own profile" on public.profiles for select using (id = auth.uid() or public.is_admin());
drop policy if exists "insert own profile" on public.profiles;
create policy "insert own profile" on public.profiles for insert with check (id = auth.uid());
drop policy if exists "update own profile" on public.profiles;
create policy "update own profile" on public.profiles for update using (id = auth.uid()) with check (id = auth.uid());

-- the marketplace is public to read: brands, stores, shelves, products
drop policy if exists "public read" on public.suppliers;
create policy "public read" on public.suppliers for select using (true);
drop policy if exists "owner write" on public.suppliers;
create policy "owner write" on public.suppliers for update using (id = public.my_supplier() or public.is_admin());

drop policy if exists "public read" on public.stores;
create policy "public read" on public.stores for select using (true);
drop policy if exists "owner write" on public.stores;
create policy "owner write" on public.stores for update using (id = public.my_store() or public.is_admin());

drop policy if exists "public read" on public.shelves;
create policy "public read" on public.shelves for select using (true);
drop policy if exists "store manages shelves" on public.shelves;
create policy "store manages shelves" on public.shelves for all using (store_id = public.my_store() or public.is_admin()) with check (store_id = public.my_store() or public.is_admin());

drop policy if exists "public read" on public.products;
create policy "public read" on public.products for select using (true);
drop policy if exists "brand manages products" on public.products;
create policy "brand manages products" on public.products for all using (supplier_id = public.my_supplier() or public.is_admin()) with check (supplier_id = public.my_supplier() or public.is_admin());

drop policy if exists "parties read" on public.bookings;
create policy "parties read" on public.bookings for select using (supplier_id = public.my_supplier() or store_id = public.my_store() or public.is_admin());
drop policy if exists "brand requests" on public.bookings;
create policy "brand requests" on public.bookings for insert with check (supplier_id = public.my_supplier() and status = 'requested');
drop policy if exists "parties update" on public.bookings;
create policy "parties update" on public.bookings for update using (supplier_id = public.my_supplier() or store_id = public.my_store() or public.is_admin());

-- everything hanging off a booking follows the booking
do $$
declare t text;
begin
  foreach t in array array['stock_entries', 'shelf_photos', 'queries', 'returns', 'payments', 'activity'] loop
    execute format('drop policy if exists "parties" on public.%I', t);
    execute format('create policy "parties" on public.%I for all using (public.can_see_booking(booking_id)) with check (public.can_see_booking(booking_id))', t);
  end loop;
end $$;

drop policy if exists "parties" on public.invites;
create policy "parties" on public.invites for all
  using (supplier_id = public.my_supplier() or public.is_admin() or exists (select 1 from public.shelves s where s.id = shelf_id and s.store_id = public.my_store()))
  with check (public.is_admin() or exists (select 1 from public.shelves s where s.id = shelf_id and s.store_id = public.my_store()));

-- ---------- storage: daily shelf photos ----------
insert into storage.buckets (id, name, public) values ('shelf-photos', 'shelf-photos', true) on conflict (id) do nothing;
drop policy if exists "signed-in upload" on storage.objects;
create policy "signed-in upload" on storage.objects for insert to authenticated with check (bucket_id = 'shelf-photos');
drop policy if exists "public read shelf photos" on storage.objects;
create policy "public read shelf photos" on storage.objects for select using (bucket_id = 'shelf-photos');

-- Make yourself admin after your first Google sign-in (run in the SQL editor, which bypasses the trigger check):
-- update public.profiles set role = 'admin' where email = 'you@example.com';
