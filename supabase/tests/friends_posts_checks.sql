-- Phase 2.4 fixes: friends-only posts and @handle edits. Everything is rolled back. Every row should read 'ok'.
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
declare n int; p uuid; a text; soccer uuid; jordan uuid; sam uuid; diego uuid; fa text; fb text;
begin
  perform set_config('role', 'postgres', true);
  select id into jordan from auth.users where email = 'jordan@demo.example.edu';
  select id into sam from auth.users where email = 'sam@demo.example.edu';
  select id into diego from auth.users where email = 'diego@demo.example.edu';
  select id into soccer from public.groups where name = 'Women''s Soccer' and school_id = '00000000-0000-4000-8000-000000000001';
  delete from public.blocks where jordan in (blocker_id, blocked_id);
  insert into public.friendships(user_a, user_b, school_id) values (least(jordan, sam), greatest(jordan, sam), '00000000-0000-4000-8000-000000000001') on conflict do nothing;
  select count(*) into n from public.friendships where (user_a = jordan and user_b = sam) or (user_a = sam and user_b = jordan);
  perform pg_temp.ok('setup: Jordan and Sam are friends', n = 1);
  select count(*) into n from public.friendships where (user_a = jordan and user_b = diego) or (user_a = diego and user_b = jordan);
  perform pg_temp.ok('setup: Jordan and Diego are not friends', n = 0);

  perform pg_temp.as_user('jordan@demo.example.edu');
  insert into public.posts(body, audience) values ('Friends only: party at mine', 'friends') returning id into p;
  perform pg_temp.ok('student can post to friends only', p is not null);
  select count(*) into n from public.timeline('campus', null, 50) where post_id = p;
  perform pg_temp.ok('friends-only post stays off Campus, even for the author', n = 0);
  select count(*) into n from public.timeline('friends', null, 50) where post_id = p;
  perform pg_temp.ok('author sees it in Friends', n = 1);
  perform pg_temp.as_user('sam@demo.example.edu');
  select count(*) into n from public.posts where id = p;
  perform pg_temp.ok('friends can see it', n = 1);
  select count(*) into n from public.timeline('friends', null, 50) where post_id = p;
  perform pg_temp.ok('friends see it in their Friends tab', n = 1);
  insert into public.comments(post_id, body) values (p, 'see you there');
  perform pg_temp.ok('friends can reply', true);
  begin
    insert into public.post_reposts(post_id) values (p);
    perform pg_temp.ok('friends-only posts cannot be reposted', false);
  exception when others then perform pg_temp.ok('friends-only posts cannot be reposted', true); end;
  perform pg_temp.as_user('diego@demo.example.edu');
  select count(*) into n from public.posts where id = p;
  perform pg_temp.ok('non-friends cannot see it', n = 0);
  select count(*) into n from public.comments where post_id = p;
  perform pg_temp.ok('non-friends cannot see its replies', n = 0);
  begin
    insert into public.comments(post_id, body) values (p, 'hi');
    perform pg_temp.ok('non-friends cannot reply', false);
  exception when others then perform pg_temp.ok('non-friends cannot reply', true); end;
  begin
    insert into public.post_likes(post_id) values (p);
    perform pg_temp.ok('non-friends cannot like', false);
  exception when others then perform pg_temp.ok('non-friends cannot like', true); end;
  perform pg_temp.as_user('reviewer@review.example.edu');
  select count(*) into n from public.posts where id = p;
  perform pg_temp.ok('other schools cannot see it', n = 0);
  perform pg_temp.as_user('alex@demo.example.edu');
  select count(*) into n from public.posts where id = p;
  perform pg_temp.ok('ambassadors can see it for moderation', n = 1);

  perform pg_temp.as_user('jordan@demo.example.edu');
  insert into public.posts(body, group_id, audience) values ('Team news', soccer, 'friends') returning id into p;
  select audience into a from public.posts where id = p;
  perform pg_temp.ok('page posts are always for the page audience', a = 'campus');

  update public.profiles set handle = 'jordan_new_' || substr(md5(random()::text), 1, 4) where id = jordan;
  get diagnostics n = row_count;
  perform pg_temp.ok('students can change their @handle', n = 1);
  update public.profiles set display_name = 'Jordan Lee', bio = 'testing' where id = jordan;
  get diagnostics n = row_count;
  perform pg_temp.ok('profile edits save', n = 1);
  select handle into fb from public.profiles where id = sam;
  begin
    update public.profiles set handle = fb where id = jordan;
    perform pg_temp.ok('a taken @handle is refused', false);
  exception when others then perform pg_temp.ok('a taken @handle is refused', true); end;
  update public.profiles set handle = 'x' || substr(sam::text, 1, 8) where id = sam;
  get diagnostics n = row_count;
  perform pg_temp.ok('cannot change someone else''s profile', n = 0);
end $$;
select test, outcome from t_results where outcome <> 'ok' union all select 'total ok', count(*)::text from t_results where outcome = 'ok';
rollback;
