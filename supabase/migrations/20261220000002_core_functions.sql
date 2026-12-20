-- ---------- Helper functions ----------
create or replace function public.email_hash(p_email text) returns text
language sql immutable as $$ select encode(extensions.digest(lower(trim(p_email)), 'sha256'), 'hex') $$;

-- Longest matching domain suffix: students.mainecc.edu -> mainecc.edu
create or replace function public.school_for_domain(p_domain text) returns uuid
language sql stable security definer set search_path = public as $$
  select d.school_id from public.school_domains d
  where lower(p_domain) = d.domain or lower(p_domain) like '%.' || d.domain
  order by char_length(d.domain) desc limit 1
$$;

create or replace function public.my_school() returns uuid
language sql stable security definer set search_path = public as $$
  select school_id from public.profiles where id = auth.uid()
$$;

create or replace function public.my_role() returns text
language sql stable security definer set search_path = public as $$
  select coalesce((select role from public.profiles where id = auth.uid()), 'none')
$$;

create or replace function public.is_owner() returns boolean
language sql stable as $$ select public.my_role() = 'owner' $$;

create or replace function public.is_moderator() returns boolean
language sql stable as $$ select public.my_role() in ('ambassador','owner') $$;

create or replace function public.is_blocked_with(p_other uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.blocks
    where (blocker_id = auth.uid() and blocked_id = p_other)
       or (blocker_id = p_other and blocked_id = auth.uid())
  )
$$;

create or replace function public.log_action(p_action text, p_target_type text, p_target_id uuid, p_school uuid, p_details jsonb default '{}')
returns void language sql security definer set search_path = public as $$
  insert into public.audit_log(actor_id, school_id, action, target_type, target_id, details)
  values (auth.uid(), p_school, p_action, p_target_type, p_target_id, coalesce(p_details, '{}'))
$$;

-- Keyword filter: returns 'block', 'flag' or null.
create or replace function public.check_text(p_text text) returns text
language sql stable security definer set search_path = public as $$
  select case
    when exists (select 1 from public.filter_terms f where f.action = 'block'
                 and lower(coalesce(p_text,'')) ~ ('(^|[^a-z0-9])' || f.term || '($|[^a-z0-9])')) then 'block'
    when exists (select 1 from public.filter_terms f where f.action = 'flag'
                 and lower(coalesce(p_text,'')) ~ ('(^|[^a-z0-9])' || f.term || '($|[^a-z0-9])')) then 'flag'
  end
$$;

-- ---------- Sign-up gate ----------
-- Public pre-check used by the app before sending a code.
create or replace function public.check_signup_email(p_email text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_email text := lower(trim(p_email));
  v_domain text := split_part(v_email, '@', 2);
  v_school public.schools;
  v_school_id uuid;
begin
  if v_email !~ '^[a-z0-9._%-]+@[a-z0-9.-]+\.[a-z]{2,}$' then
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
  return jsonb_build_object('ok', true, 'school', v_school.name,
    'existing', exists (select 1 from auth.users where lower(email) = v_email));
end $$;

create or replace function public.join_waitlist(p_email text) returns void
language sql security definer set search_path = public as $$
  insert into public.waitlist(email_hash, domain)
  values (public.email_hash(p_email), split_part(lower(trim(p_email)), '@', 2))
  on conflict do nothing
$$;

-- Runs inside auth when a user is created; rejects anyone who isn't at a live school.
create or replace function public.handle_new_auth_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_check jsonb;
  v_school uuid;
begin
  v_check := public.check_signup_email(new.email);
  if not coalesce((v_check->>'ok')::boolean, false) then
    raise exception 'signup_rejected:%', v_check->>'reason';
  end if;
  v_school := public.school_for_domain(split_part(lower(new.email), '@', 2));
  insert into public.profiles(id, school_id) values (new.id, v_school);
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_auth_user();

-- ---------- Content triggers ----------
-- Server sets author, school and moderation fields; clients can't forge them.
create or replace function public.prepare_content() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_profile public.profiles;
  v_verdict text;
  v_text text;
begin
  select * into v_profile from public.profiles where id = auth.uid();
  if v_profile.id is null then raise exception 'not_signed_in'; end if;
  if v_profile.banned_at is not null then raise exception 'banned'; end if;
  if v_profile.muted_until is not null and v_profile.muted_until > now() then
    raise exception 'muted_until:%', v_profile.muted_until;
  end if;
  if not v_profile.onboarded then raise exception 'finish_profile_first'; end if;

  new.author_id := v_profile.id;
  if tg_table_name = 'comments' then
    select school_id into new.school_id from public.posts where id = new.post_id;
    if new.school_id is distinct from v_profile.school_id then raise exception 'wrong_school'; end if;
    v_text := new.body;
  else
    new.school_id := v_profile.school_id;
    v_text := new.body;
  end if;

  v_verdict := public.check_text(v_text);
  if v_verdict = 'block' then raise exception 'content_blocked'; end if;
  new.flagged := coalesce(v_verdict = 'flag', false);
  new.hidden := false;
  new.report_count := 0;
  if tg_table_name = 'posts' then new.like_count := 0; new.comment_count := 0; end if;
  new.created_at := now();
  return new;
end $$;

create trigger posts_prepare before insert on public.posts
  for each row execute function public.prepare_content();
create trigger comments_prepare before insert on public.comments
  for each row execute function public.prepare_content();

create or replace function public.bump_counts() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'post_likes' then
    update public.posts set like_count = like_count + (case when tg_op = 'INSERT' then 1 else -1 end)
    where id = coalesce(new.post_id, old.post_id);
  elsif tg_table_name = 'comments' then
    update public.posts set comment_count = comment_count + (case when tg_op = 'INSERT' then 1 else -1 end)
    where id = coalesce(new.post_id, old.post_id);
  elsif tg_table_name = 'suggestion_votes' then
    update public.suggestions set vote_count = vote_count + (case when tg_op = 'INSERT' then 1 else -1 end)
    where id = coalesce(new.suggestion_id, old.suggestion_id);
  end if;
  return null;
end $$;

create trigger likes_count after insert or delete on public.post_likes for each row execute function public.bump_counts();
create trigger comments_count after insert or delete on public.comments for each row execute function public.bump_counts();
create trigger votes_count after insert or delete on public.suggestion_votes for each row execute function public.bump_counts();

-- Votes and likes must stay inside the voter's school.
create or replace function public.check_same_school_reaction() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_school uuid;
begin
  if tg_table_name = 'post_likes' then
    select school_id into v_school from public.posts where id = new.post_id;
  else
    select school_id into v_school from public.suggestions where id = new.suggestion_id;
  end if;
  if v_school is distinct from public.my_school() then raise exception 'wrong_school'; end if;
  new.user_id := auth.uid();
  return new;
end $$;
create trigger likes_school before insert on public.post_likes for each row execute function public.check_same_school_reaction();
create trigger votes_school before insert on public.suggestion_votes for each row execute function public.check_same_school_reaction();

-- ---------- RPCs ----------
create or replace function public.create_suggestion(p_title text, p_body text, p_anonymous boolean)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_profile public.profiles;
  v_school public.schools;
  v_id uuid;
  v_verdict text;
begin
  select * into v_profile from public.profiles where id = auth.uid();
  if v_profile.id is null then raise exception 'not_signed_in'; end if;
  if v_profile.banned_at is not null then raise exception 'banned'; end if;
  if v_profile.muted_until is not null and v_profile.muted_until > now() then raise exception 'muted_until:%', v_profile.muted_until; end if;
  if not v_profile.onboarded then raise exception 'finish_profile_first'; end if;
  select * into v_school from public.schools where id = v_profile.school_id;
  if p_anonymous and not v_school.anonymous_suggestions then raise exception 'anonymous_off'; end if;
  if p_anonymous and (
      select count(*) from public.suggestion_authors sa join public.suggestions s on s.id = sa.suggestion_id
      where sa.author_id = v_profile.id and s.anonymous and sa.created_at > now() - interval '1 day') >= 3 then
    raise exception 'anonymous_limit';
  end if;
  v_verdict := public.check_text(coalesce(p_title,'') || ' ' || coalesce(p_body,''));
  if v_verdict = 'block' then raise exception 'content_blocked'; end if;

  insert into public.suggestions(school_id, author_id, anonymous, title, body, flagged)
  values (v_profile.school_id, case when p_anonymous then null else v_profile.id end,
          coalesce(p_anonymous,false), trim(p_title), coalesce(trim(p_body),''), coalesce(v_verdict = 'flag', false))
  returning id into v_id;
  insert into public.suggestion_authors(suggestion_id, author_id) values (v_id, v_profile.id);
  return v_id;
end $$;

create or replace function public.delete_my_suggestion(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.suggestion_authors where suggestion_id = p_id and author_id = auth.uid()) then
    raise exception 'not_yours';
  end if;
  delete from public.suggestions where id = p_id;
end $$;

-- Report anything; content auto-hides at 3 open reports, threats are logged for the owner.
create or replace function public.report_content(p_target_type text, p_target_id uuid, p_reason text, p_details text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_school uuid;
  v_count int;
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  v_school := case p_target_type
    when 'post' then (select school_id from public.posts where id = p_target_id)
    when 'comment' then (select school_id from public.comments where id = p_target_id)
    when 'suggestion' then (select school_id from public.suggestions where id = p_target_id)
    when 'profile' then (select school_id from public.profiles where id = p_target_id)
  end;
  if v_school is null or v_school <> public.my_school() then raise exception 'not_found'; end if;

  insert into public.reports(school_id, reporter_id, target_type, target_id, reason, details)
  values (v_school, auth.uid(), p_target_type, p_target_id, p_reason, p_details)
  on conflict (reporter_id, target_type, target_id) do nothing;

  select count(*) into v_count from public.reports
  where target_type = p_target_type and target_id = p_target_id and status = 'open';

  if p_target_type = 'post' then
    update public.posts set report_count = v_count, hidden = hidden or v_count >= 3 where id = p_target_id;
  elsif p_target_type = 'comment' then
    update public.comments set report_count = v_count, hidden = hidden or v_count >= 3 where id = p_target_id;
  elsif p_target_type = 'suggestion' then
    update public.suggestions set report_count = v_count, hidden = hidden or v_count >= 3 where id = p_target_id;
  end if;
  if p_reason = 'threat' then
    perform public.log_action('threat_reported', p_target_type, p_target_id, v_school, jsonb_build_object('details', p_details));
  end if;
end $$;

create or replace function public.can_moderate_school(p_school uuid) returns boolean
language sql stable as $$ select public.is_owner() or (public.my_role() = 'ambassador' and p_school = public.my_school()) $$;

create or replace function public.mod_set_hidden(p_target_type text, p_target_id uuid, p_hidden boolean)
returns void language plpgsql security definer set search_path = public as $$
declare v_school uuid;
begin
  v_school := case p_target_type
    when 'post' then (select school_id from public.posts where id = p_target_id)
    when 'comment' then (select school_id from public.comments where id = p_target_id)
    when 'suggestion' then (select school_id from public.suggestions where id = p_target_id)
  end;
  if v_school is null or not public.can_moderate_school(v_school) then raise exception 'not_allowed'; end if;
  if p_target_type = 'post' then update public.posts set hidden = p_hidden where id = p_target_id;
  elsif p_target_type = 'comment' then update public.comments set hidden = p_hidden where id = p_target_id;
  else update public.suggestions set hidden = p_hidden where id = p_target_id; end if;
  update public.reports set status = case when p_hidden then 'actioned' else 'dismissed' end,
         resolved_by = auth.uid(), resolved_at = now()
   where target_type = p_target_type and target_id = p_target_id and status = 'open';
  perform public.log_action(case when p_hidden then 'hide' else 'unhide' end, p_target_type, p_target_id, v_school);
end $$;

create or replace function public.mod_dismiss_report(p_report_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_school uuid;
begin
  select school_id into v_school from public.reports where id = p_report_id;
  if v_school is null or not public.can_moderate_school(v_school) then raise exception 'not_allowed'; end if;
  update public.reports set status = 'dismissed', resolved_by = auth.uid(), resolved_at = now() where id = p_report_id;
  perform public.log_action('dismiss_report', 'report', p_report_id, v_school);
end $$;

-- Ambassadors can mute for up to 7 days; the owner for any length.
create or replace function public.mod_mute(p_user uuid, p_days int) returns void
language plpgsql security definer set search_path = public as $$
declare v_school uuid;
begin
  select school_id into v_school from public.profiles where id = p_user;
  if v_school is null or not public.can_moderate_school(v_school) then raise exception 'not_allowed'; end if;
  if not public.is_owner() and (p_days < 0 or p_days > 7) then raise exception 'max_7_days'; end if;
  if p_user = auth.uid() then raise exception 'not_allowed'; end if;
  update public.profiles set muted_until = case when p_days = 0 then null else now() + make_interval(days => p_days) end
   where id = p_user;
  perform public.log_action('mute', 'profile', p_user, v_school, jsonb_build_object('days', p_days));
end $$;

create or replace function public.mod_set_suggestion_status(p_id uuid, p_status text, p_response text)
returns void language plpgsql security definer set search_path = public as $$
declare v_school uuid;
begin
  select school_id into v_school from public.suggestions where id = p_id;
  if v_school is null or not public.can_moderate_school(v_school) then raise exception 'not_allowed'; end if;
  update public.suggestions set status = p_status, admin_response = nullif(trim(p_response), '') where id = p_id;
  perform public.log_action('suggestion_status', 'suggestion', p_id, v_school, jsonb_build_object('status', p_status));
end $$;

-- Owner only: ban removes posting and sign-in, and blocks the email from re-registering.
create or replace function public.owner_ban(p_user uuid, p_reason text) returns void
language plpgsql security definer set search_path = public, auth as $$
declare v_email text; v_school uuid;
begin
  if not public.is_owner() then raise exception 'not_allowed'; end if;
  select email into v_email from auth.users where id = p_user;
  select school_id into v_school from public.profiles where id = p_user;
  insert into public.banned_emails(email_hash, reason, banned_by) values (public.email_hash(v_email), p_reason, auth.uid())
  on conflict (email_hash) do update set reason = excluded.reason;
  update public.profiles set banned_at = now() where id = p_user;
  update auth.users set banned_until = 'infinity' where id = p_user;
  update public.posts set hidden = true where author_id = p_user;
  update public.comments set hidden = true where author_id = p_user;
  perform public.log_action('ban', 'profile', p_user, v_school, jsonb_build_object('reason', p_reason));
end $$;

create or replace function public.owner_unban(p_user uuid) returns void
language plpgsql security definer set search_path = public, auth as $$
declare v_email text; v_school uuid;
begin
  if not public.is_owner() then raise exception 'not_allowed'; end if;
  select email into v_email from auth.users where id = p_user;
  select school_id into v_school from public.profiles where id = p_user;
  delete from public.banned_emails where email_hash = public.email_hash(v_email);
  update public.profiles set banned_at = null where id = p_user;
  update auth.users set banned_until = null where id = p_user;
  perform public.log_action('unban', 'profile', p_user, v_school);
end $$;

create or replace function public.owner_set_role(p_user uuid, p_role text) returns void
language plpgsql security definer set search_path = public as $$
declare v_school uuid;
begin
  if not public.is_owner() then raise exception 'not_allowed'; end if;
  if p_role not in ('student','ambassador') then raise exception 'bad_role'; end if;
  select school_id into v_school from public.profiles where id = p_user;
  update public.profiles set role = p_role where id = p_user and role <> 'owner';
  perform public.log_action('set_role', 'profile', p_user, v_school, jsonb_build_object('role', p_role));
end $$;

-- Owner only, always logged: who wrote an anonymous suggestion.
create or replace function public.owner_reveal_author(p_suggestion uuid)
returns table(author_id uuid, display_name text, email text)
language plpgsql security definer set search_path = public, auth as $$
declare v_school uuid;
begin
  if not public.is_owner() then raise exception 'not_allowed'; end if;
  select school_id into v_school from public.suggestions where id = p_suggestion;
  perform public.log_action('reveal_anonymous_author', 'suggestion', p_suggestion, v_school);
  return query
    select p.id, p.display_name, u.email::text
    from public.suggestion_authors sa
    join public.profiles p on p.id = sa.author_id
    join auth.users u on u.id = sa.author_id
    where sa.suggestion_id = p_suggestion;
end $$;

-- Owner admin: look up users of a school with their emails.
create or replace function public.owner_list_users(p_school uuid)
returns table(id uuid, display_name text, email text, role text, banned_at timestamptz, muted_until timestamptz, created_at timestamptz)
language plpgsql security definer set search_path = public, auth as $$
begin
  if not public.is_owner() then raise exception 'not_allowed'; end if;
  return query
    select p.id, p.display_name, u.email::text, p.role, p.banned_at, p.muted_until, p.created_at
    from public.profiles p join auth.users u on u.id = p.id
    where p.school_id = p_school order by p.created_at desc;
end $$;

create or replace function public.owner_waitlist_counts()
returns table(domain text, signups bigint)
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_owner() then raise exception 'not_allowed'; end if;
  return query select w.domain, count(*) from public.waitlist w group by w.domain order by 2 desc;
end $$;

-- Apple 5.1.1(v): delete the account from inside the app.
create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = public, auth as $$
declare v_id uuid := auth.uid();
begin
  if v_id is null then raise exception 'not_signed_in'; end if;
  if (select role from public.profiles where id = v_id) = 'owner' then raise exception 'owner_cannot_self_delete'; end if;
  -- The app removes the user's photos through the Storage API before calling this.
  delete from public.suggestions s using public.suggestion_authors sa
   where sa.suggestion_id = s.id and sa.author_id = v_id;
  delete from auth.users where id = v_id;
end $$;

