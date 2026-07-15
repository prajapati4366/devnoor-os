-- Phase 18C.1 — proof-grade durable customer write path
create or replace function public.create_devnoor_customer(
  p_organization_id uuid,
  p_legacy_id text,
  p_name text,
  p_phone text default null,
  p_email text default null,
  p_address text default null,
  p_status public.record_status default 'ACTIVE'
) returns uuid
language plpgsql
security definer
set search_path=public
as $$
declare v_id uuid;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if not public.has_org_role(p_organization_id,array['OWNER','ADMIN','OPERATIONS','ACCOUNTS']::public.devnoor_role[]) then
    raise exception 'Write permission denied';
  end if;
  if nullif(btrim(p_legacy_id),'') is null or nullif(btrim(p_name),'') is null then
    raise exception 'Customer ID and name are required';
  end if;
  insert into public.customers(organization_id,legacy_id,name,phone,email,address,status)
  values(p_organization_id,btrim(p_legacy_id),btrim(p_name),nullif(btrim(p_phone),''),nullif(btrim(p_email),''),nullif(btrim(p_address),''),p_status)
  returning id into v_id;
  insert into public.audit_events(organization_id,actor_user_id,module,action,record_id,summary)
  values(p_organization_id,auth.uid(),'customers','CUSTOMER_CREATED',p_legacy_id,'Created customer '||btrim(p_name));
  return v_id;
end $$;
grant execute on function public.create_devnoor_customer(uuid,text,text,text,text,text,public.record_status) to authenticated;
