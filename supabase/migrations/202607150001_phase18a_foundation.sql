-- DEVNOOR OS Phase 18A — centralized PostgreSQL foundation
create extension if not exists pgcrypto;

create type public.devnoor_role as enum ('OWNER','ADMIN','OPERATIONS','ACCOUNTS','VIEWER');
create type public.record_status as enum ('ACTIVE','INACTIVE');
create type public.ownership_type as enum ('DEVNOOR','CUSTOMER_OWNED');

create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z0-9_-]+$'),
  company_name text not null check (btrim(company_name) <> ''),
  display_name text not null check (btrim(display_name) <> ''),
  gstin text, fssai text, phone text, email text, city text, state text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

create table public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null check (btrim(full_name) <> ''),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

create table public.organization_members (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.devnoor_role not null,
  status public.record_status not null default 'ACTIVE',
  created_at timestamptz not null default now(),
  primary key (organization_id, user_id)
);

create table public.master_options (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete cascade,
  master_type text not null check (master_type in ('PAYMENT_METHOD','INVENTORY_CATEGORY','UNIT','EXPENSE_CATEGORY','PRODUCTION_LINE')),
  name text not null check (btrim(name) <> ''), status public.record_status not null default 'ACTIVE',
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (organization_id, master_type, name)
);

create table public.customers (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete cascade,
  legacy_id text, name text not null check (btrim(name) <> ''), phone text, email text, address text,
  status public.record_status not null default 'ACTIVE', created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (organization_id, legacy_id)
);
create table public.suppliers (like public.customers including defaults including constraints including indexes);
alter table public.suppliers drop constraint if exists suppliers_organization_id_fkey;
alter table public.suppliers add constraint suppliers_organization_id_fkey foreign key (organization_id) references public.organizations(id) on delete cascade;

create table public.inventory_items (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete cascade,
  sku text not null check (btrim(sku) <> ''), name text not null check (btrim(name) <> ''), category text not null, unit text not null,
  stock numeric(18,6) not null default 0 check (stock >= 0), min_stock numeric(18,6) not null default 0 check (min_stock >= 0),
  unit_cost numeric(18,4) not null default 0 check (unit_cost >= 0), ownership public.ownership_type not null default 'DEVNOOR',
  customer_id uuid references public.customers(id), version bigint not null default 1,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (organization_id, sku), check ((ownership='DEVNOOR' and customer_id is null) or ownership='CUSTOMER_OWNED')
);

create table public.stock_transactions (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete cascade,
  inventory_item_id uuid not null references public.inventory_items(id), movement_type text not null,
  quantity_delta numeric(18,6) not null check (quantity_delta <> 0), unit text not null,
  reference_id uuid, reference_type text, operation_id uuid not null,
  notes text, actor_user_id uuid not null references auth.users(id), created_at timestamptz not null default now(),
  unique (organization_id, operation_id, inventory_item_id, movement_type)
);

create table public.grinding_jobs (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete cascade,
  legacy_id text, payload jsonb not null default '{}'::jsonb, status text not null,
  version bigint not null default 1, created_by uuid not null references auth.users(id), created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (organization_id, legacy_id)
);
create table public.blending_batches (like public.grinding_jobs including defaults including constraints including indexes);
create table public.production_jobs (like public.grinding_jobs including defaults including constraints including indexes);
create table public.bom_definitions (like public.grinding_jobs including defaults including constraints including indexes);

create table public.purchases (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete cascade,
  legacy_id text, supplier_id uuid references public.suppliers(id), supplier_name text not null, purchase_date date not null,
  total_amount numeric(18,2) not null check (total_amount >= 0), paid_amount numeric(18,2) not null default 0 check (paid_amount >= 0 and paid_amount <= total_amount),
  delivery_status text not null, payment_status text not null, stock_receipt_operation_id uuid,
  version bigint not null default 1, created_by uuid not null references auth.users(id), created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (organization_id, legacy_id)
);
create table public.purchase_lines (
  id uuid primary key default gen_random_uuid(), purchase_id uuid not null references public.purchases(id) on delete cascade,
  inventory_item_id uuid not null references public.inventory_items(id), quantity numeric(18,6) not null check (quantity > 0), unit text not null,
  unit_cost numeric(18,4) not null default 0 check (unit_cost >= 0)
);

create table public.sales_invoices (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete cascade,
  legacy_id text, customer_id uuid references public.customers(id), customer_name text not null, invoice_date date not null, due_date date not null,
  total_amount numeric(18,2) not null check (total_amount >= 0), paid_amount numeric(18,2) not null default 0 check (paid_amount >= 0 and paid_amount <= total_amount),
  status text not null, stock_posting_operation_id uuid, version bigint not null default 1,
  created_by uuid not null references auth.users(id), created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (organization_id, legacy_id)
);
create table public.sales_lines (
  id uuid primary key default gen_random_uuid(), sales_invoice_id uuid not null references public.sales_invoices(id) on delete cascade,
  inventory_item_id uuid not null references public.inventory_items(id), quantity numeric(18,6) not null check (quantity > 0), unit text not null,
  unit_price numeric(18,4) not null default 0 check (unit_price >= 0)
);

create table public.expenses (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete cascade,
  legacy_id text, payload jsonb not null default '{}'::jsonb, amount numeric(18,2) not null check (amount >= 0), paid_amount numeric(18,2) not null default 0 check (paid_amount >= 0 and paid_amount <= amount),
  approval_status text not null, payment_status text not null, version bigint not null default 1,
  created_by uuid not null references auth.users(id), created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique (organization_id, legacy_id)
);

create table public.payments (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete cascade,
  payment_kind text not null check (payment_kind in ('SALE','PURCHASE','EXPENSE')), reference_id uuid not null,
  amount numeric(18,2) not null check (amount > 0), payment_date date not null, payment_method text not null,
  reference_number text, notes text, actor_user_id uuid not null references auth.users(id), created_at timestamptz not null default now()
);

create table public.audit_events (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete cascade,
  module text not null, action text not null, record_id text not null, summary text not null, metadata jsonb not null default '{}'::jsonb,
  actor_user_id uuid not null references auth.users(id), occurred_at timestamptz not null default now()
);

create index idx_inventory_org on public.inventory_items(organization_id);
create index idx_stock_org_sku_time on public.stock_transactions(organization_id, inventory_item_id, created_at desc);
create index idx_stock_reference on public.stock_transactions(organization_id, reference_type, reference_id);
create index idx_audit_org_time on public.audit_events(organization_id, occurred_at desc);
create index idx_payments_reference on public.payments(organization_id, payment_kind, reference_id);

create or replace function public.is_org_member(p_org uuid) returns boolean language sql stable security definer set search_path=public as $$
  select exists(select 1 from public.organization_members m where m.organization_id=p_org and m.user_id=auth.uid() and m.status='ACTIVE');
$$;
create or replace function public.has_org_role(p_org uuid, p_roles public.devnoor_role[]) returns boolean language sql stable security definer set search_path=public as $$
  select exists(select 1 from public.organization_members m where m.organization_id=p_org and m.user_id=auth.uid() and m.status='ACTIVE' and m.role=any(p_roles));
$$;

-- One transaction: lock inventory row, validate stock, update balance, append immutable ledger and audit event.
create or replace function public.post_stock_movement(
  p_organization_id uuid, p_sku text, p_quantity_delta numeric, p_movement_type text,
  p_operation_id uuid, p_reference_id uuid default null, p_reference_type text default null, p_notes text default null
) returns public.stock_transactions language plpgsql security invoker set search_path=public as $$
declare v_item public.inventory_items; v_tx public.stock_transactions;
begin
  if auth.uid() is null or not public.has_org_role(p_organization_id, array['OWNER','ADMIN','OPERATIONS']::public.devnoor_role[]) then raise exception 'NOT_AUTHORIZED'; end if;
  if p_quantity_delta is null or p_quantity_delta = 0 then raise exception 'INVALID_QUANTITY'; end if;
  select * into v_item from public.inventory_items where organization_id=p_organization_id and sku=p_sku for update;
  if not found then raise exception 'SKU_NOT_FOUND'; end if;
  if v_item.stock + p_quantity_delta < 0 then raise exception 'INSUFFICIENT_STOCK'; end if;
  insert into public.stock_transactions(organization_id,inventory_item_id,movement_type,quantity_delta,unit,reference_id,reference_type,operation_id,notes,actor_user_id)
  values(p_organization_id,v_item.id,p_movement_type,p_quantity_delta,v_item.unit,p_reference_id,p_reference_type,p_operation_id,p_notes,auth.uid()) returning * into v_tx;
  update public.inventory_items set stock=stock+p_quantity_delta,version=version+1,updated_at=now() where id=v_item.id;
  insert into public.audit_events(organization_id,module,action,record_id,summary,metadata,actor_user_id)
  values(p_organization_id,'Inventory','STOCK_MOVEMENT',p_sku,p_movement_type,jsonb_build_object('transaction_id',v_tx.id,'delta',p_quantity_delta,'operation_id',p_operation_id),auth.uid());
  return v_tx;
end $$;

-- RLS: no anonymous business-data access. Authenticated users are scoped to active organizations.
do $$ declare t text; begin
  foreach t in array array['organizations','organization_members','master_options','customers','suppliers','inventory_items','stock_transactions','grinding_jobs','blending_batches','production_jobs','bom_definitions','purchases','purchase_lines','sales_invoices','sales_lines','expenses','payments','audit_events'] loop
    execute format('alter table public.%I enable row level security',t);
  end loop;
end $$;

create policy org_member_read on public.organizations for select to authenticated using (public.is_org_member(id));
create policy member_read on public.organization_members for select to authenticated using (public.is_org_member(organization_id));

do $$ declare t text; begin
  foreach t in array array['master_options','customers','suppliers','inventory_items','stock_transactions','grinding_jobs','blending_batches','production_jobs','bom_definitions','purchases','sales_invoices','expenses','payments','audit_events'] loop
    execute format('create policy org_scoped_read on public.%I for select to authenticated using (public.is_org_member(organization_id))',t);
  end loop;
end $$;

create policy purchase_lines_read on public.purchase_lines for select to authenticated using (exists(select 1 from public.purchases p where p.id=purchase_id and public.is_org_member(p.organization_id)));
create policy sales_lines_read on public.sales_lines for select to authenticated using (exists(select 1 from public.sales_invoices s where s.id=sales_invoice_id and public.is_org_member(s.organization_id)));

-- Direct client writes are intentionally not broadly granted in 18A. Mutating workflows move to transaction functions in later phases.
revoke insert, update, delete on public.stock_transactions, public.audit_events from authenticated, anon;
revoke all on function public.post_stock_movement(uuid,text,numeric,text,uuid,uuid,text,text) from public;
grant execute on function public.post_stock_movement(uuid,text,numeric,text,uuid,uuid,text,text) to authenticated;
