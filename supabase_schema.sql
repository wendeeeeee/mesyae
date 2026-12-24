-- Mesaye Multi-Hotel Food Pre-Order — Supabase Schema
-- Run this in your Supabase Dashboard -> SQL Editor

create table if not exists public.mesaye_restaurants (
  slug text primary key,
  id text not null,
  name text not null,
  area text default '',
  subtitle text default '',
  phone text default '',
  telebirr_number text default '',
  cbe_account text default '',
  delivery_fee integer default 20,
  cutoff_time text default '11:30',
  enforce_cutoff boolean default false,
  allow_cash boolean default false,
  kitchen_pin text default '1234',
  cashier_pin text default '1111',
  chef_pin text default '2222',
  active boolean default true,
  monthly_fee integer default 500,
  subscription_expires_at text default '',
  time_slots jsonb default '[]'::jsonb,
  menu jsonb default '[]'::jsonb,
  updated_at timestamptz default now()
);

create table if not exists public.mesaye_orders (
  id text primary key,
  pickup_code text not null,
  restaurant_slug text not null,
  restaurant_name text not null,
  order_date text not null,
  customer_name text not null,
  customer_phone text default '',
  office_name text default '',
  service_type text default 'dine_in',
  time_slot text default 'አሁን',
  payment_method text default 'telebirr',
  payment_ref text default '',
  payment_verified boolean default false,
  note text default '',
  items jsonb default '[]'::jsonb,
  subtotal integer default 0,
  delivery_fee integer default 0,
  total integer default 0,
  status text default 'AWAITING_PAYMENT',
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create index if not exists idx_mesaye_orders_slug_date
  on public.mesaye_orders (restaurant_slug, order_date);

create index if not exists idx_mesaye_orders_phone
  on public.mesaye_orders (customer_phone);

-- Enable RLS and grant privileges for PostgREST roles
grant usage on schema public to anon, authenticated, service_role;
grant all on table public.mesaye_restaurants to anon, authenticated, service_role;
grant all on table public.mesaye_orders to anon, authenticated, service_role;

alter table public.mesaye_restaurants enable row level security;
alter table public.mesaye_orders enable row level security;

drop policy if exists "Allow all on mesaye_restaurants" on public.mesaye_restaurants;
create policy "Allow all on mesaye_restaurants"
  on public.mesaye_restaurants for all
  using (true) with check (true);

drop policy if exists "Allow all on mesaye_orders" on public.mesaye_orders;
create policy "Allow all on mesaye_orders"
  on public.mesaye_orders for all
  using (true) with check (true);
