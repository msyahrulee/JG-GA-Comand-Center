-- ============================================================================
-- JG-GA HOLDING COMMAND CENTER (Supabase Schema — Strict Prefix: jg_ga_*)
-- PT Jhonlin Group — 27 Business Units + 8 Private Departments
-- Aman digabung dalam satu project gratis Supabase bersama aplikasi lain.
-- ============================================================================

-- 1. Master Business Units & Private Departments
create table if not exists public.jg_ga_units (
  id text primary key,
  code text unique not null,
  name text not null,
  category text default 'Holding',
  is_active boolean default true,
  created_by text default '',
  updated_by text default '',
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- 2. Document Auto-Numbering & Archive Register
create table if not exists public.jg_ga_documents (
  id text primary key,
  doc_number text unique not null,
  unit_id text references public.jg_ga_units(id) on delete set null,
  doc_type text not null,
  subject text not null,
  recipient text default '',
  pic_name text default '',
  doc_date date not null default current_date,
  status text default 'issued' check (status in ('draft', 'issued', 'archived', 'cancelled')),
  notes text default '',
  created_by text default '',
  updated_by text default '',
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- 3. Rental Fleet & Driver Administration
create table if not exists public.jg_ga_fleet (
  id text primary key,
  plate_number text unique not null,
  unit_id text references public.jg_ga_units(id) on delete set null,
  vehicle_model text not null,
  vendor_name text default '',
  driver_name text default '',
  contract_start date,
  contract_end date,
  monthly_cost numeric(14,2) default 0,
  status text default 'active' check (status in ('active', 'maintenance', 'inactive')),
  notes text default '',
  created_by text default '',
  updated_by text default '',
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- 3b. Rental Fleet Maintenance & Service Logs
create table if not exists public.jg_ga_fleet_maintenance (
  id text primary key,
  fleet_id text references public.jg_ga_fleet(id) on delete cascade,
  plate_number text not null,
  service_date date not null default current_date,
  service_type text not null,
  workshop text default '',
  cost numeric(14,2) default 0,
  next_service_date date,
  status text default 'completed' check (status in ('in_progress', 'completed')),
  notes text default '',
  created_by text default '',
  updated_by text default '',
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- 4. Payment Plan Administration (27 Business Units)
create table if not exists public.jg_ga_payment_plans (
  id text primary key,
  plan_code text unique not null,
  unit_id text references public.jg_ga_units(id) on delete set null,
  vendor_name text not null,
  description text not null,
  amount numeric(16,2) not null default 0,
  due_date date,
  status text default 'draft' check (status in ('draft', 'submitted', 'verified', 'paid')),
  notes text default '',
  created_by text default '',
  updated_by text default '',
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- 5. Stock Opname Multi-Location Inventory (Manual Verification Only — No Auto-Allocate)
create table if not exists public.jg_ga_stock_opname (
  id text primary key,
  location text not null,
  item_code text default '',
  item_name text not null,
  category text default 'Umum',
  system_qty integer not null default 0,
  physical_qty integer not null default 0,
  delta integer generated always as (physical_qty - system_qty) stored,
  unit_measure text default 'pcs',
  counted_by text default '',
  counted_at timestamptz default now(),
  status text default 'pending' check (status in ('pending', 'verified')),
  notes text default '',
  created_by text default '',
  updated_by text default '',
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- 6. Cross-Module Activity & Audit Log (Optional Cloud Archive)
create table if not exists public.jg_ga_activity_log (
  id text primary key,
  module text not null,
  action text not null,
  record_id text default '',
  summary text not null,
  actor text not null,
  actor_role text default '',
  timestamp timestamptz default now()
);

-- Performance Indexes
create index if not exists idx_jg_ga_units_cat on public.jg_ga_units(category, is_active);
create index if not exists idx_jg_ga_docs_date on public.jg_ga_documents(doc_date desc);
create index if not exists idx_jg_ga_docs_unit on public.jg_ga_documents(unit_id);
create index if not exists idx_jg_ga_fleet_end on public.jg_ga_fleet(contract_end);
create index if not exists idx_jg_ga_fleet_maint_fleet on public.jg_ga_fleet_maintenance(fleet_id, service_date desc);
create index if not exists idx_jg_ga_pp_status on public.jg_ga_payment_plans(status, due_date);
create index if not exists idx_jg_ga_opname_loc on public.jg_ga_stock_opname(location, status);
create index if not exists idx_jg_ga_activity_ts on public.jg_ga_activity_log(timestamp desc);

-- ============================================================================
-- Optional Row Level Security (RLS) Template
-- Sesuaikan policy berikut bila menggunakan autentikasi Supabase Auth / Publishable Key.
-- ============================================================================
alter table public.jg_ga_units enable row level security;
alter table public.jg_ga_documents enable row level security;
alter table public.jg_ga_fleet enable row level security;
alter table public.jg_ga_fleet_maintenance enable row level security;
alter table public.jg_ga_payment_plans enable row level security;
alter table public.jg_ga_stock_opname enable row level security;
alter table public.jg_ga_activity_log enable row level security;

-- Internal GA Team policy (izinkan akses melalui Publishable/Anon Key untuk penggunaan tim internal)
-- Untuk produksi publik, batasi ke role `authenticated` + klaim organisasi.
do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'jg_ga_units',
    'jg_ga_documents',
    'jg_ga_fleet',
    'jg_ga_fleet_maintenance',
    'jg_ga_payment_plans',
    'jg_ga_stock_opname',
    'jg_ga_activity_log'
  ] loop
    execute format('drop policy if exists "jg_ga_all_access" on public.%I', tbl);
    execute format('create policy "jg_ga_all_access" on public.%I for all using (true) with check (true)', tbl);
  end loop;
end $$;
