-- Phase 2 row-level security and grants. Deny by default; reads limited to the student's own school.

create or replace function public.honors_visible_to_me(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles p where p.id = p_user
                 and (p.honors_visibility = 'school' or p.class_year = public.my_class_year()))
$$;

alter table public.groups enable row level security;
alter table public.group_members enable row level security;
alter table public.leader_requests enable row level security;
alter table public.games enable row level security;
alter table public.profile_honors enable row level security;

create policy groups_read on public.groups for select to authenticated using (public.can_see_group(id));

create policy members_read on public.group_members for select to authenticated using (
  public.is_owner() or (school_id = public.my_school() and not public.is_blocked_with(user_id)));

create policy leader_requests_read on public.leader_requests for select to authenticated using (
  user_id = auth.uid() or public.can_moderate_school(school_id));

create policy games_read on public.games for select to authenticated using (
  public.is_owner() or school_id = public.my_school());
-- Writes are checked again in the games_prepare trigger (team leader or moderator only).
create policy games_insert on public.games for insert to authenticated with check (public.can_manage_group(team_id));
create policy games_update on public.games for update to authenticated
  using (public.can_manage_group(team_id)) with check (public.can_manage_group(team_id));
create policy games_delete on public.games for delete to authenticated using (public.can_manage_group(team_id));

create policy honors_read on public.profile_honors for select to authenticated using (
  public.is_owner() or user_id = auth.uid()
  or (school_id = public.my_school() and not public.is_blocked_with(user_id)
      and (public.is_moderator() or public.honors_visible_to_me(user_id))));
create policy honors_insert on public.profile_honors for insert to authenticated with check (user_id = auth.uid());
create policy honors_update on public.profile_honors for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy honors_delete on public.profile_honors for delete to authenticated using (
  user_id = auth.uid() or public.can_moderate_school(school_id));

-- Page posts follow the page's visibility (graduating-class pages are private to that year).
drop policy posts_read on public.posts;
create policy posts_read on public.posts for select to authenticated using (
  public.is_owner() or (school_id = public.my_school()
    and (not hidden or author_id = auth.uid() or public.is_moderator()
         or (group_id is not null and public.can_manage_group(group_id)))
    and not public.is_blocked_with(author_id)
    and (group_id is null or public.can_see_group(group_id))));
drop policy posts_delete on public.posts;
create policy posts_delete on public.posts for delete to authenticated using (
  author_id = auth.uid() or public.can_moderate_school(school_id)
  or (group_id is not null and public.can_manage_group(group_id)));

-- Comments are readable only where their post is.
drop policy comments_read on public.comments;
create policy comments_read on public.comments for select to authenticated using (
  public.is_owner() or (school_id = public.my_school()
    and (not hidden or author_id = auth.uid() or public.is_moderator())
    and not public.is_blocked_with(author_id)
    and exists (select 1 from public.posts p where p.id = comments.post_id)));

-- Likes and votes stay inside the school, and likes only on posts the student can see.
create or replace function public.check_same_school_reaction() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_school uuid; v_group uuid;
begin
  if tg_table_name = 'post_likes' then
    select school_id, group_id into v_school, v_group from public.posts where id = new.post_id;
    if v_group is not null and not public.can_see_group(v_group) then raise exception 'not_found'; end if;
  else
    select school_id into v_school from public.suggestions where id = new.suggestion_id;
  end if;
  if v_school is distinct from public.my_school() then raise exception 'wrong_school'; end if;
  new.user_id := auth.uid();
  return new;
end $$;

-- ---------- Column-level write limits ----------
revoke insert, update, delete on public.groups, public.group_members, public.leader_requests from authenticated;
revoke insert, update on public.games from authenticated;
grant insert (team_id, opponent, starts_at, location, home_away, status, our_score, their_score, notes) on public.games to authenticated;
grant update (opponent, starts_at, location, home_away, status, our_score, their_score, notes) on public.games to authenticated;
revoke insert, update on public.profile_honors from authenticated;
grant insert (kind, title, year, level, group_id) on public.profile_honors to authenticated;
grant update (kind, title, year, level, group_id) on public.profile_honors to authenticated;
revoke insert on public.posts from authenticated;
grant insert (body, image_paths, group_id, kind) on public.posts to authenticated;
grant update (banner_path, accent, hometown, pronouns, pinned_post_id, honors_visibility) on public.profiles to authenticated;

-- ---------- Function execute rights ----------
-- New functions default to PUBLIC execute; reset, then grant only what the app calls.
revoke execute on all functions in schema public from anon, public;
grant execute on function public.check_signup_email(text), public.join_waitlist(text) to anon, authenticated;
grant execute on all functions in schema public to authenticated;
revoke execute on function
  public.handle_new_auth_user(), public.log_action(text, text, uuid, uuid, jsonb), public.bump_counts(),
  public.prepare_content(), public.check_same_school_reaction(), public.school_for_domain(text),
  public.bump_member_count(), public.prepare_game(), public.guard_profile_update(), public.prepare_honor(),
  public.require_active_student()
from authenticated;

alter function public.can_post_in_group(uuid, text) set search_path = public;
