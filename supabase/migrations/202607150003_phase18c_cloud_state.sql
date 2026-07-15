-- Phase 18C — centralized cloud state with optimistic concurrency and business-directory mirrors
create table if not exists public.devnoor_app_state (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  version bigint not null default 0,
  state jsonb not null default '{}'::jsonb,
  updated_by uuid not null references auth.users(id),
  updated_at timestamptz not null default now()
);
alter table public.devnoor_app_state enable row level security;
drop policy if exists app_state_member_read on public.devnoor_app_state;
create policy app_state_member_read on public.devnoor_app_state for select using (public.is_org_member(organization_id));

create or replace function public.ensure_my_devnoor_context()
returns table(organization_id uuid, organization_name text, full_name text, role public.devnoor_role)
language plpgsql security definer set search_path=public as $$
declare v_org uuid; v_name text;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  select m.organization_id,o.display_name into v_org,v_name from public.organization_members m join public.organizations o on o.id=m.organization_id where m.user_id=auth.uid() and m.status='ACTIVE' order by m.created_at limit 1;
  if v_org is null then
    insert into public.organizations(code,company_name,display_name) values ('DEVNOOR','DEVNOOR Masala','DEVNOOR OS') on conflict(code) do update set updated_at=now() returning id,display_name into v_org,v_name;
    insert into public.organization_members(organization_id,user_id,role,status) values(v_org,auth.uid(),'OWNER','ACTIVE') on conflict(organization_id,user_id) do update set status='ACTIVE';
  end if;
  insert into public.profiles(user_id,full_name) values(auth.uid(),coalesce(nullif(split_part((select email from auth.users where id=auth.uid()),'@',1),''),'DEVNOOR User')) on conflict(user_id) do nothing;
  return query select v_org,v_name,p.full_name,m.role from public.profiles p join public.organization_members m on m.user_id=p.user_id and m.organization_id=v_org where p.user_id=auth.uid();
end $$;

grant execute on function public.ensure_my_devnoor_context() to authenticated;

create or replace function public.load_devnoor_app_state(p_organization_id uuid)
returns table(version bigint,state jsonb) language plpgsql security definer set search_path=public as $$
begin
  if not public.is_org_member(p_organization_id) then raise exception 'Not an active organization member'; end if;
  return query select s.version,s.state from public.devnoor_app_state s where s.organization_id=p_organization_id;
end $$;
grant execute on function public.load_devnoor_app_state(uuid) to authenticated;

create or replace function public.save_devnoor_app_state(p_organization_id uuid,p_expected_version bigint,p_state jsonb)
returns bigint language plpgsql security definer set search_path=public as $$
declare v_version bigint; c jsonb; s jsonb; m jsonb;
begin
  if not public.has_org_role(p_organization_id,array['OWNER','ADMIN','OPERATIONS','ACCOUNTS']::public.devnoor_role[]) then raise exception 'Write permission denied'; end if;
  insert into public.devnoor_app_state(organization_id,version,state,updated_by) values(p_organization_id,1,p_state,auth.uid())
  on conflict(organization_id) do update set version=public.devnoor_app_state.version+1,state=excluded.state,updated_by=auth.uid(),updated_at=now()
  where public.devnoor_app_state.version=p_expected_version
  returning version into v_version;
  if v_version is null then raise exception 'CLOUD_STATE_CONFLICT'; end if;

  -- Keep directory/master tables queryable in Supabase Table Editor.
  delete from public.customers where organization_id=p_organization_id;
  for c in select * from jsonb_array_elements(coalesce(p_state->'customers','[]'::jsonb)) loop
    insert into public.customers(organization_id,legacy_id,name,phone,email,address,status)
    values(p_organization_id,c->>'id',coalesce(nullif(c->>'companyName',''),'Unnamed Customer'),c->>'phone',c->>'email',c->>'address',case when c->>'status'='Inactive' then 'INACTIVE'::public.record_status else 'ACTIVE'::public.record_status end);
  end loop;
  delete from public.suppliers where organization_id=p_organization_id;
  for s in select * from jsonb_array_elements(coalesce(p_state->'suppliers','[]'::jsonb)) loop
    insert into public.suppliers(organization_id,legacy_id,name,email,status)
    values(p_organization_id,s->>'id',coalesce(nullif(s->>'vendorName',''),'Unnamed Supplier'),s->>'email',case when s->>'status'='Inactive' then 'INACTIVE'::public.record_status else 'ACTIVE'::public.record_status end);
  end loop;
  delete from public.master_options where organization_id=p_organization_id;
  for m in select * from jsonb_array_elements(coalesce(p_state->'masterOptions','[]'::jsonb)) loop
    insert into public.master_options(organization_id,master_type,name,status) values(p_organization_id,
      case m->>'type' when 'paymentMethod' then 'PAYMENT_METHOD' when 'inventoryCategory' then 'INVENTORY_CATEGORY' when 'unit' then 'UNIT' when 'expenseCategory' then 'EXPENSE_CATEGORY' else 'PRODUCTION_LINE' end,
      m->>'name',case when m->>'status'='Inactive' then 'INACTIVE'::public.record_status else 'ACTIVE'::public.record_status end);
  end loop;
  return v_version;
end $$;
grant execute on function public.save_devnoor_app_state(uuid,bigint,jsonb) to authenticated;
