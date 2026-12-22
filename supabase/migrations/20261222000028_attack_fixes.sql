-- Fixes from the Phase 4 hands-on API test.
-- 1) check_signup_email told signed-out callers whether an email already had an account (account enumeration).
create or replace function public.check_signup_email(p_email text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_email text := lower(trim(p_email));
  v_domain text := split_part(v_email, '@', 2);
  v_school public.schools;
  v_school_id uuid;
begin
  if length(v_email) > 254 or v_email !~ '^[a-z0-9._%-]+@[a-z0-9.-]+\.[a-z]{2,}$' then
    return jsonb_build_object('ok', false, 'reason', 'invalid');
  end if;
  if exists (select 1 from public.banned_emails where email_hash = public.email_hash(v_email)) then
    return jsonb_build_object('ok', false, 'reason', 'banned');
  end if;
  v_school_id := public.school_for_domain(v_domain);
  if v_school_id is null then
    return jsonb_build_object('ok', false, 'reason', 'unknown_school');
  end if;
  select * into v_school from public.schools where id = v_school_id;
  if v_school.student_email_domain is not null and v_domain <> v_school.student_email_domain then
    return jsonb_build_object('ok', false, 'reason', 'not_student_domain', 'school', v_school.name,
                              'student_domain', v_school.student_email_domain);
  end if;
  if v_school.status <> 'live' then
    return jsonb_build_object('ok', false, 'reason', 'not_live', 'school', v_school.name);
  end if;
  return jsonb_build_object('ok', true, 'school', v_school.name);
end $$;

-- 2) direct_other returned the other person in any direct chat, even to non-members.
create or replace function public.direct_other(p_chat uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select m.user_id from public.chat_members m join public.chats c on c.id = m.chat_id
  where m.chat_id = p_chat and c.kind = 'direct' and m.user_id <> auth.uid()
    and public.is_chat_member(p_chat)
  limit 1
$$;

-- 3) join_waitlist: refuse junk input.
create or replace function public.join_waitlist(p_email text) returns void
language sql security definer set search_path = public as $$
  insert into public.waitlist(email_hash, domain)
  select public.email_hash(p_email), split_part(lower(trim(p_email)), '@', 2)
  where length(p_email) <= 254 and lower(trim(p_email)) ~ '^[a-z0-9._%-]+@[a-z0-9.-]+\.[a-z]{2,}$'
  on conflict do nothing
$$;

revoke execute on function public.direct_other(uuid) from public, anon;
grant execute on function public.direct_other(uuid) to authenticated;
grant execute on function public.check_signup_email(text), public.join_waitlist(text) to anon, authenticated;
