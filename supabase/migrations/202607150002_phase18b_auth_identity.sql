-- DEVNOOR OS Phase 18B — authenticated identity and role context
create or replace function public.handle_new_auth_user() returns trigger language plpgsql security definer set search_path=public as $$
begin
  insert into public.profiles(user_id,full_name) values(new.id,coalesce(nullif(btrim(new.raw_user_meta_data->>'full_name'),''),split_part(coalesce(new.email,'DEVNOOR USER'),'@',1))) on conflict(user_id) do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_auth_user();

alter table public.profiles enable row level security;
create policy profile_self_read on public.profiles for select to authenticated using(user_id=auth.uid());
create policy profile_org_peer_read on public.profiles for select to authenticated using(exists(select 1 from public.organization_members mine join public.organization_members peer on peer.organization_id=mine.organization_id where mine.user_id=auth.uid() and mine.status='ACTIVE' and peer.user_id=profiles.user_id and peer.status='ACTIVE'));

create or replace function public.get_my_devnoor_context()
returns table(user_id uuid,full_name text,organization_id uuid,organization_name text,role public.devnoor_role)
language sql stable security definer set search_path=public as $$
 select p.user_id,p.full_name,o.id,o.display_name,m.role from public.profiles p join public.organization_members m on m.user_id=p.user_id and m.status='ACTIVE' join public.organizations o on o.id=m.organization_id where p.user_id=auth.uid() order by m.created_at limit 1;
$$;
revoke all on function public.get_my_devnoor_context() from public;
grant execute on function public.get_my_devnoor_context() to authenticated;

create or replace function public.set_member_role(p_organization_id uuid,p_user_id uuid,p_role public.devnoor_role,p_status public.record_status default 'ACTIVE') returns void language plpgsql security definer set search_path=public as $$
begin
 if auth.uid() is null or not public.has_org_role(p_organization_id,array['OWNER','ADMIN']::public.devnoor_role[]) then raise exception 'NOT_AUTHORIZED'; end if;
 if p_user_id=auth.uid() and p_status='INACTIVE' then raise exception 'CANNOT_DEACTIVATE_SELF'; end if;
 insert into public.organization_members(organization_id,user_id,role,status) values(p_organization_id,p_user_id,p_role,p_status) on conflict(organization_id,user_id) do update set role=excluded.role,status=excluded.status;
 insert into public.audit_events(organization_id,module,action,record_id,summary,metadata,actor_user_id) values(p_organization_id,'Security','MEMBER_ROLE_CHANGED',p_user_id::text,'Organization member role/status changed',jsonb_build_object('role',p_role,'status',p_status),auth.uid());
end $$;
revoke all on function public.set_member_role(uuid,uuid,public.devnoor_role,public.record_status) from public;
grant execute on function public.set_member_role(uuid,uuid,public.devnoor_role,public.record_status) to authenticated;
