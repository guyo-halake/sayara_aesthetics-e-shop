-- Add admin: an owner or admin gives another person admin access to the shop.
-- The admin page first signs the person up (Supabase sends the confirmation email),
-- then calls add_store_admin with that email. Safe to re-run.

create or replace function public.add_store_admin(p_store_id uuid, p_email text, p_phone text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_phone text := public.normalize_kenyan_phone(p_phone);
begin
  if not public.is_store_member(p_store_id) then raise exception 'NOT_ALLOWED'; end if;

  select u.id into v_user_id from auth.users u where lower(u.email) = lower(btrim(coalesce(p_email, '')));
  if v_user_id is null then raise exception 'USER_NOT_FOUND'; end if;

  -- An existing owner stays owner; a disabled admin is switched back on.
  insert into public.store_members (store_id, user_id, role, status, invited_by)
  values (p_store_id, v_user_id, 'admin', 'active', auth.uid())
  on conflict (store_id, user_id) do update set status = 'active';

  if v_phone is not null then
    update public.user_profiles set phone = '+' || v_phone, whatsapp_phone = '+' || v_phone
    where user_id = v_user_id and coalesce(phone, '') in ('', '+');
  end if;
end;
$$;

-- The shop's admins, for the Add admin window.
create or replace function public.list_store_admins(p_store_id uuid)
returns table (email text, role text, confirmed boolean, added_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select u.email::text, m.role, u.email_confirmed_at is not null, m.created_at
  from public.store_members m
  join auth.users u on u.id = m.user_id
  where m.store_id = p_store_id and m.status = 'active' and public.is_store_member(p_store_id)
  order by m.role desc, m.created_at;
$$;

revoke all on function public.add_store_admin(uuid, text, text) from public, anon;
revoke all on function public.list_store_admins(uuid) from public, anon;
grant execute on function public.add_store_admin(uuid, text, text) to authenticated;
grant execute on function public.list_store_admins(uuid) to authenticated;

notify pgrst, 'reload schema';
