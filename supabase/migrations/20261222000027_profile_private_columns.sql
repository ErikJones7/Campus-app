-- Hide account-status columns (ban, mute, terms, read-receipt setting) from other students.
-- Found by the Phase 4 hands-on API test: any student could read everyone's ban and mute status.
revoke select on public.profiles from authenticated;
grant select (id, school_id, display_name, class_year, major, bio, avatar_path, role, onboarded, created_at,
  banner_path, accent, hometown, pronouns, pinned_post_id, honors_visibility, handle) on public.profiles to authenticated;

-- Your own private account fields.
create or replace function public.my_account_status()
returns table (banned_at timestamptz, muted_until timestamptz, terms_accepted_at timestamptz, read_receipts boolean)
language sql stable security definer set search_path = public as $$
  select p.banned_at, p.muted_until, p.terms_accepted_at, p.read_receipts from public.profiles p where p.id = auth.uid();
$$;

-- Mute and ban status of a student at your school, for moderators only.
create or replace function public.mod_user_status(p_user uuid)
returns table (banned_at timestamptz, muted_until timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.can_moderate_school((select school_id from public.profiles where id = p_user)) then
    raise exception 'not_allowed';
  end if;
  return query select p.banned_at, p.muted_until from public.profiles p where p.id = p_user;
end $$;

revoke execute on function public.my_account_status(), public.mod_user_status(uuid) from public, anon;
grant execute on function public.my_account_status(), public.mod_user_status(uuid) to authenticated;
