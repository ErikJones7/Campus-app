-- Phase 2 security checks: pages, graduating class, games, honors, profile fields.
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
  insert into t_results values (p_test, case when p_pass then 'ok' else 'FAIL' end)
$f$;

do $$
declare
  n int; year_group uuid; year_post uuid; soccer uuid; film uuid; psy uuid; game uuid; honor uuid; deans uuid;
  new_club uuid; dup uuid; jordan uuid; sam uuid; demo_post uuid;
begin
  perform set_config('role', 'postgres', true);
  select id into soccer from public.groups where name = 'Women''s Soccer' and school_id = '00000000-0000-4000-8000-000000000001';
  select id into film from public.groups where name = 'Film Society' and school_id = '00000000-0000-4000-8000-000000000001';
  select id into psy from public.groups where code = 'PSY 100' and school_id = '00000000-0000-4000-8000-000000000001';
  select id into jordan from auth.users where email = 'jordan@demo.example.edu';
  select id into sam from auth.users where email = 'sam@demo.example.edu';
  select id into honor from public.profile_honors where user_id = jordan and kind = 'championship';
  select id into deans from public.profile_honors where user_id = jordan and kind = 'award';

  -- School isolation
  perform pg_temp.as_user('reviewer@review.example.edu');
  select count(*) into n from public.groups where school_id = '00000000-0000-4000-8000-000000000001';
  perform pg_temp.ok('other school cannot see pages', n = 0);
  select count(*) into n from public.games where school_id = '00000000-0000-4000-8000-000000000001';
  perform pg_temp.ok('other school cannot see games', n = 0);
  begin perform public.join_group(soccer); perform pg_temp.ok('other school cannot join page', false);
  exception when others then perform pg_temp.ok('other school cannot join page', true); end;
  begin insert into public.games(team_id, opponent, starts_at) values (soccer, 'X', now());
    perform pg_temp.ok('other school captain cannot add games', false);
  exception when others then perform pg_temp.ok('other school captain cannot add games', true); end;

  -- Graduating class pages are private to that year
  perform pg_temp.as_user('jordan@demo.example.edu');   -- class of 2028
  year_group := public.my_year_group();
  insert into public.posts(body, group_id) values ('Class of 2028 meetup Friday', year_group) returning id into year_post;
  perform pg_temp.ok('student can post in own class year', year_post is not null);
  perform pg_temp.as_user('sam@demo.example.edu');      -- class of 2027
  select count(*) into n from public.groups where id = year_group;
  perform pg_temp.ok('other year cannot see class page', n = 0);
  select count(*) into n from public.posts where id = year_post;
  perform pg_temp.ok('other year cannot see class posts', n = 0);
  begin insert into public.posts(body, group_id) values ('hi', year_group); perform pg_temp.ok('other year cannot post', false);
  exception when others then perform pg_temp.ok('other year cannot post', true); end;
  begin insert into public.comments(post_id, body) values (year_post, 'hi'); perform pg_temp.ok('other year cannot comment', false);
  exception when others then perform pg_temp.ok('other year cannot comment', true); end;
  begin insert into public.post_likes(post_id) values (year_post); perform pg_temp.ok('other year cannot like', false);
  exception when others then perform pg_temp.ok('other year cannot like', true); end;

  -- Class year is locked after it's set
  perform pg_temp.as_user('jordan@demo.example.edu');
  begin update public.profiles set class_year = 2027 where id = auth.uid(); perform pg_temp.ok('student cannot change class year', false);
  exception when others then perform pg_temp.ok('student cannot change class year', true); end;
  perform pg_temp.as_user('alex@demo.example.edu');
  perform public.mod_set_class_year(jordan, 2028);
  perform pg_temp.ok('ambassador can correct class year', true);

  -- Pages: who can post
  perform pg_temp.as_user('jordan@demo.example.edu');   -- soccer member, not captain
  -- Phase 2.4: anyone on the roster can post to the page; only announcements stay with leaders.
  begin insert into public.posts(body, group_id) values ('hi team', soccer); perform pg_temp.ok('roster member can post on the team page', true);
  exception when others then perform pg_temp.ok('roster member can post on the team page', false); end;
  begin insert into public.posts(body, group_id, kind) values ('hi team', soccer, 'announcement'); perform pg_temp.ok('member cannot post team announcements', false);
  exception when others then perform pg_temp.ok('member cannot post team announcements', true); end;
  begin insert into public.posts(body, group_id, kind) values ('Meeting moved', film, 'post');
    perform pg_temp.ok('club member can post', true);
  exception when others then perform pg_temp.ok('club member can post', false); end;
  begin insert into public.posts(body, group_id) values ('anyone have notes?', psy); perform pg_temp.ok('non-member cannot post in class', false);
  exception when others then perform pg_temp.ok('non-member cannot post in class', true); end;
  perform public.join_group(psy);
  insert into public.posts(body, group_id, kind) values ('Is there a quiz tomorrow?', psy, 'question');
  perform pg_temp.ok('member can ask in class', true);
  begin insert into public.posts(body, kind) values ('x', 'announcement'); perform pg_temp.ok('no announcements on school feed', false);
  exception when others then perform pg_temp.ok('no announcements on school feed', true); end;
  begin insert into public.groups(school_id, kind, name) values (public.my_school(), 'club', 'Sneaky');
    perform pg_temp.ok('pages cannot be inserted directly', false);
  exception when others then perform pg_temp.ok('pages cannot be inserted directly', true); end;
  begin perform public.update_group(soccer, 'Renamed', '', 'members'); perform pg_temp.ok('member cannot edit page', false);
  exception when others then perform pg_temp.ok('member cannot edit page', true); end;
  begin perform public.set_member(soccer, auth.uid(), 'leader'); perform pg_temp.ok('member cannot promote self', false);
  exception when others then perform pg_temp.ok('member cannot promote self', true); end;
  begin perform public.mod_verify_group(soccer, false); perform pg_temp.ok('student cannot verify pages', false);
  exception when others then perform pg_temp.ok('student cannot verify pages', true); end;

  -- Creating pages
  new_club := public.create_group('club', 'Climbing Club', null, null, 'Bouldering at the rec center');
  select count(*) into n from public.group_members where group_id = new_club and user_id = jordan and role = 'leader';
  perform pg_temp.ok('creator becomes club leader', n = 1);
  begin perform public.create_group('club', 'climbing club'); perform pg_temp.ok('duplicate page name rejected', false);
  exception when others then perform pg_temp.ok('duplicate page name rejected', true); end;

  -- Games: only the team's captain (or an ambassador)
  begin insert into public.games(team_id, opponent, starts_at) values (soccer, 'Rival U', now() + interval '3 days');
    perform pg_temp.ok('member cannot add games', false);
  exception when others then perform pg_temp.ok('member cannot add games', true); end;
  perform pg_temp.as_user('sam@demo.example.edu');      -- soccer captain
  insert into public.games(team_id, opponent, starts_at) values (soccer, 'Rival U', now() + interval '3 days') returning id into game;
  perform pg_temp.ok('captain can add games', game is not null);
  begin update public.games set status = 'final' where id = game; perform pg_temp.ok('final needs a score', false);
  exception when others then perform pg_temp.ok('final needs a score', true); end;
  update public.games set starts_at = now() - interval '2 hours', status = 'final', our_score = 3, their_score = 1 where id = game;
  perform pg_temp.ok('captain can post score', true);
  perform pg_temp.as_user('jordan@demo.example.edu');
  update public.games set our_score = 9 where id = game;
  get diagnostics n = row_count;
  perform pg_temp.ok('member cannot change score', n = 0);

  -- Honors
  begin insert into public.profile_honors(kind, title, verified_at) values ('award', 'Fake', now());
    perform pg_temp.ok('student cannot self-verify on insert', false);
  exception when others then perform pg_temp.ok('student cannot self-verify on insert', true); end;
  begin perform public.verify_honor(deans, true); perform pg_temp.ok('student cannot verify own honor', false);
  exception when others then perform pg_temp.ok('student cannot verify own honor', true); end;
  update public.profile_honors set title = 'State Champion, Women''s Soccer (edited)' where id = honor;
  perform set_config('role', 'postgres', true);
  select count(*) into n from public.profile_honors where id = honor and verified_at is null;
  perform pg_temp.ok('editing an honor clears verification', n = 1);
  perform pg_temp.as_user('sam@demo.example.edu');
  perform public.verify_honor(honor, true);
  perform pg_temp.ok('team captain can verify team honor', true);
  begin perform public.verify_honor(deans, true); perform pg_temp.ok('captain cannot verify unrelated honor', false);
  exception when others then perform pg_temp.ok('captain cannot verify unrelated honor', true); end;
  perform pg_temp.as_user('alex@demo.example.edu');
  perform public.verify_honor(deans, true);
  perform pg_temp.ok('ambassador can verify any honor', true);
  perform pg_temp.as_user('jordan@demo.example.edu');
  update public.profiles set honors_visibility = 'year' where id = auth.uid();
  perform pg_temp.as_user('sam@demo.example.edu');
  select count(*) into n from public.profile_honors where user_id = jordan;
  perform pg_temp.ok('year-only honors hidden from other years', n = 0);

  -- Profile fields
  perform pg_temp.as_user('sam@demo.example.edu');
  select id into demo_post from public.posts where author_id = jordan and group_id is null limit 1;
  if demo_post is not null then
    begin update public.profiles set pinned_post_id = demo_post where id = auth.uid(); perform pg_temp.ok('cannot pin someone else''s post', false);
    exception when others then perform pg_temp.ok('cannot pin someone else''s post', true); end;
  end if;
  begin update public.profiles set banner_path = '00000000-0000-4000-8000-000000000001/' || jordan || '/x.jpg' where id = auth.uid();
    perform pg_temp.ok('banner must be own upload', false);
  exception when others then perform pg_temp.ok('banner must be own upload', true); end;

  -- Ambassador merges a duplicate page
  perform pg_temp.as_user('sam@demo.example.edu');
  dup := public.create_group('club', 'Film Club', null, null, 'duplicate of Film Society');
  perform pg_temp.as_user('alex@demo.example.edu');
  perform public.mod_merge_groups(dup, film);
  perform set_config('role', 'postgres', true);
  select count(*) into n from public.group_members where group_id = film and user_id = sam;
  perform pg_temp.ok('merge moves members', n = 1);
  select count(*) into n from public.groups where id = dup and merged_into = film and hidden;
  perform pg_temp.ok('merged page is hidden', n = 1);
end $$;
select test, outcome from t_results where outcome <> 'ok' union all select 'total ok', count(*)::text from t_results where outcome = 'ok';
rollback;
