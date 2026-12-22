-- Social redesign security checks: handles, friends, reposts, timelines.
-- Run in the Supabase SQL editor. Everything is rolled back. Every row should read 'ok'.
begin;
create temp table t_results(test text, outcome text) on commit drop;
grant all on t_results to authenticated;
create or replace function pg_temp.as_user(p_email text) returns void language plpgsql as $f$
declare uid uuid;
begin
  perform set_config('role', 'postgres', true);
  select id into uid from auth.users where email = p_email;
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform set_config('role', 'authenticated', true);
end $f$;
create or replace function pg_temp.ok(p_test text, p_pass boolean) returns void language sql as $f$
  insert into t_results values (p_test, case when coalesce(p_pass, false) then 'ok' else 'FAIL' end)
$f$;

do $$
declare
  n int; r text; j jsonb; jordan uuid; sam uuid; alex uuid; reviewer uuid; post uuid; group_post uuid; soccer uuid;
begin
  perform set_config('role', 'postgres', true);
  select id into jordan from auth.users where email = 'jordan@demo.example.edu';
  select id into sam from auth.users where email = 'sam@demo.example.edu';
  select id into alex from auth.users where email = 'alex@demo.example.edu';
  select id into reviewer from auth.users where email = 'reviewer@review.example.edu';
  select id into soccer from public.groups where name = 'Women''s Soccer' and school_id = '00000000-0000-4000-8000-000000000001';
  delete from public.friendships where jordan in (user_a, user_b) or sam in (user_a, user_b) or alex in (user_a, user_b);
  delete from public.friend_requests where jordan in (from_id, to_id) or sam in (from_id, to_id) or alex in (from_id, to_id);
  delete from public.blocks where jordan in (blocker_id, blocked_id) and sam in (blocker_id, blocked_id);
  select id into post from public.posts where author_id = sam and group_id is null and not hidden limit 1;
  if post is null then
    insert into public.posts(school_id, author_id, body) values ('00000000-0000-4000-8000-000000000001', sam, 'check post') returning id into post;
  end if;
  select id into group_post from public.posts where group_id is not null and school_id = '00000000-0000-4000-8000-000000000001' limit 1;

  -- Handles
  select count(*) into n from public.profiles where onboarded and handle is null;
  perform pg_temp.ok('every onboarded student has a handle', n = 0);
  perform pg_temp.as_user('jordan@demo.example.edu');
  begin
    update public.profiles set handle = 'BAD HANDLE!' where id = jordan;
    perform pg_temp.ok('bad handle refused', false);
  exception when others then perform pg_temp.ok('bad handle refused', true); end;
  begin
    update public.profiles set handle = (select handle from public.profiles where id = sam) where id = jordan;
    perform pg_temp.ok('taken handle refused', false);
  exception when others then perform pg_temp.ok('taken handle refused', true); end;
  begin
    update public.profiles set handle = 'big_f4gg0t' where id = jordan;
    perform pg_temp.ok('slur handle refused', false);
  exception when others then perform pg_temp.ok('slur handle refused', true); end;

  -- Friend requests stay inside the school
  perform pg_temp.as_user('jordan@demo.example.edu');
  begin
    perform public.send_friend_request(reviewer);
    perform pg_temp.ok('no friend requests across schools', false);
  exception when others then perform pg_temp.ok('no friend requests across schools', true); end;
  begin
    perform public.send_friend_request(jordan);
    perform pg_temp.ok('no friend request to yourself', false);
  exception when others then perform pg_temp.ok('no friend request to yourself', true); end;

  r := public.send_friend_request(sam);
  perform pg_temp.ok('request sent', r = 'requested');
  j := public.profile_social(sam);
  perform pg_temp.ok('status shows requested', j->>'status' = 'requested');
  -- Nobody else can see the request
  perform pg_temp.as_user('alex@demo.example.edu');
  select count(*) into n from public.friend_requests where from_id = jordan and to_id = sam;
  perform pg_temp.ok('requests are private to the two people', n = 0);
  begin
    insert into public.friendships(user_a, user_b, school_id) values (least(alex, sam), greatest(alex, sam), '00000000-0000-4000-8000-000000000001');
    perform pg_temp.ok('friendships cannot be inserted directly', false);
  exception when others then perform pg_temp.ok('friendships cannot be inserted directly', true); end;
  begin
    perform public.respond_friend_request(jordan, true);
    perform pg_temp.ok('only the recipient can accept', false);
  exception when others then perform pg_temp.ok('only the recipient can accept', true); end;

  perform pg_temp.as_user('sam@demo.example.edu');
  j := public.profile_social(jordan);
  perform pg_temp.ok('recipient sees incoming', j->>'status' = 'incoming');
  r := public.respond_friend_request(jordan, true);
  perform pg_temp.ok('request accepted', r = 'friends');
  j := public.profile_social(jordan);
  perform pg_temp.ok('now friends', j->>'status' = 'friends' and (j->>'friends')::int >= 1);

  -- Mutual friends
  perform pg_temp.as_user('alex@demo.example.edu');
  perform public.send_friend_request(sam);
  perform pg_temp.as_user('sam@demo.example.edu');
  perform public.respond_friend_request(alex, true);
  perform pg_temp.as_user('alex@demo.example.edu');
  j := public.profile_social(jordan);
  perform pg_temp.ok('mutual friends counted', (j->>'mutual')::int = 1);

  -- Other schools can't see friendships
  perform pg_temp.as_user('reviewer@review.example.edu');
  select count(*) into n from public.friendships where sam in (user_a, user_b);
  perform pg_temp.ok('other schools cannot see friendships', n = 0);
  begin
    perform public.profile_social(sam);
    perform pg_temp.ok('other schools cannot read profile_social', false);
  exception when others then perform pg_temp.ok('other schools cannot read profile_social', true); end;

  -- Reposts
  perform pg_temp.as_user('jordan@demo.example.edu');
  insert into public.post_reposts(post_id, user_id, school_id) values (post, jordan, '00000000-0000-4000-8000-000000000001');
  select repost_count into n from public.posts where id = post;
  perform pg_temp.ok('repost counted', n >= 1);
  begin
    insert into public.post_reposts(post_id, user_id, school_id) values (group_post, jordan, '00000000-0000-4000-8000-000000000001');
    perform pg_temp.ok('page posts cannot be reposted', false);
  exception when others then perform pg_temp.ok('page posts cannot be reposted', true); end;
  perform pg_temp.as_user('reviewer@review.example.edu');
  begin
    insert into public.post_reposts(post_id, user_id, school_id) values (post, reviewer, '00000000-0000-4000-8000-000000000001');
    perform pg_temp.ok('no reposts across schools', false);
  exception when others then perform pg_temp.ok('no reposts across schools', true); end;
  select count(*) into n from public.post_reposts where post_id = post;
  perform pg_temp.ok('other schools cannot see reposts', n = 0);
  select count(*) into n from public.timeline('campus', null, 50) t join public.posts p on p.id = t.post_id where p.school_id <> (select school_id from public.profiles where id = reviewer);
  perform pg_temp.ok('campus timeline stays in your school', n = 0);

  -- Friends timeline shows the friend's repost
  perform pg_temp.as_user('sam@demo.example.edu');
  select count(*) into n from public.timeline('friends', null, 50) where post_id = post;
  perform pg_temp.ok('friends timeline includes friends posts and reposts', n = 1);
  perform pg_temp.as_user('alex@demo.example.edu');
  select count(*) into n from public.timeline('friends', null, 50) where reposted_by = jordan;
  perform pg_temp.ok('non-friends reposts stay out of friends timeline', n = 0);

  -- Blocking ends the friendship and hides reposts
  perform pg_temp.as_user('sam@demo.example.edu');
  insert into public.blocks(blocker_id, blocked_id) values (sam, jordan);
  perform pg_temp.as_user('jordan@demo.example.edu');
  perform set_config('role', 'postgres', true);
  select count(*) into n from public.friendships where user_a = least(sam, jordan) and user_b = greatest(sam, jordan);
  perform pg_temp.ok('blocking ends the friendship', n = 0);
  perform pg_temp.as_user('sam@demo.example.edu');
  select count(*) into n from public.post_reposts where user_id = jordan;
  perform pg_temp.ok('blocked person reposts are hidden', n = 0);
  perform pg_temp.as_user('jordan@demo.example.edu');
  begin
    perform public.send_friend_request(sam);
    perform pg_temp.ok('blocked people cannot send requests', false);
  exception when others then perform pg_temp.ok('blocked people cannot send requests', true); end;
end $$;
select test, outcome from t_results where outcome <> 'ok' union all select 'total ok', count(*)::text from t_results where outcome = 'ok';
rollback;
