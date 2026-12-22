-- Stories, follows, managers, club events and the three Home feeds: security checks.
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
  demo uuid := '00000000-0000-4000-8000-000000000001';
  n int; b boolean;
  jordan uuid; sam uuid; alex uuid; maya uuid; diego uuid; marcus uuid; priya uuid; nora uuid; reviewer uuid;
  film uuid; soccer uuid; outdoors uuid; bio uuid; y2028 uuid; y2027 uuid; review_school uuid;
  s_friends uuid; s_campus uuid; s_page uuid; s_year uuid; ev uuid; req uuid; p_team uuid; p_class uuid;
begin
  perform set_config('role', 'postgres', true);
  select id into jordan from auth.users where email = 'jordan@demo.example.edu';
  select id into sam from auth.users where email = 'sam@demo.example.edu';
  select id into alex from auth.users where email = 'alex@demo.example.edu';
  select id into maya from auth.users where email = 'maya@demo.example.edu';
  select id into diego from auth.users where email = 'diego@demo.example.edu';
  select id into marcus from auth.users where email = 'marcus@demo.example.edu';
  select id into priya from auth.users where email = 'priya@demo.example.edu';
  select id into nora from auth.users where email = 'nora@demo.example.edu';
  select id into reviewer from auth.users where email = 'reviewer@review.example.edu';
  select school_id into review_school from public.profiles where id = reviewer;
  select id into film from public.groups where school_id = demo and name = 'Film Society';
  select id into soccer from public.groups where school_id = demo and name = 'Women''s Soccer';
  select id into outdoors from public.groups where school_id = demo and name = 'Outdoors Club';
  select id into bio from public.groups where school_id = demo and kind = 'class' limit 1;
  delete from public.blocks where jordan in (blocker_id, blocked_id);

  -- ---------- Stories ----------
  perform pg_temp.as_user('jordan@demo.example.edu');
  y2028 := public.my_year_group();
  insert into public.stories(author_id, image_path, caption, audience)
    values (jordan, demo || '/' || jordan || '/s1.jpg', 'library grind', 'friends') returning id into s_friends;
  perform pg_temp.ok('student can post a friends story', s_friends is not null);
  insert into public.stories(author_id, image_path, audience)
    values (jordan, demo || '/' || jordan || '/s2.jpg', 'campus') returning id into s_campus;
  perform pg_temp.ok('student can post a whole-campus story', s_campus is not null);
  select expires_at between now() + interval '23 hours 59 minutes' and now() + interval '24 hours 1 minute'
    into b from public.stories where id = s_friends;
  perform pg_temp.ok('stories expire after 24 hours', b);
  begin
    insert into public.stories(author_id, image_path, audience, expires_at)
      values (jordan, demo || '/' || jordan || '/s3.jpg', 'friends', now() + interval '30 days') returning id into ev;
    select expires_at < now() + interval '25 hours' into b from public.stories where id = ev;
    perform pg_temp.ok('students cannot extend a story past 24 hours', b);
  exception when others then perform pg_temp.ok('students cannot extend a story past 24 hours', true); end;
  begin
    insert into public.stories(author_id, image_path) values (jordan, demo || '/' || sam || '/x.jpg');
    perform pg_temp.ok('story photo must be your own upload', false);
  exception when others then perform pg_temp.ok('story photo must be your own upload', true); end;
  begin
    insert into public.stories(author_id, image_path) values (jordan, review_school || '/' || jordan || '/x.jpg');
    perform pg_temp.ok('story photo must be in your school folder', false);
  exception when others then perform pg_temp.ok('story photo must be in your school folder', true); end;
  begin
    insert into public.stories(author_id, image_path, group_id) values (jordan, demo || '/' || jordan || '/x.jpg', soccer);
    perform pg_temp.ok('plain team member cannot post an official team story', false);
  exception when others then perform pg_temp.ok('plain team member cannot post an official team story', true); end;
  begin
    insert into public.stories(author_id, image_path, group_id) values (jordan, demo || '/' || jordan || '/f0.jpg', film);
    perform pg_temp.ok('club president needs to be story manager to post official stories', false);
  exception when others then perform pg_temp.ok('club president needs to be story manager to post official stories', true); end;
  perform public.set_social_manager(film, jordan, true);
  insert into public.stories(author_id, image_path, group_id, audience)
    values (jordan, demo || '/' || jordan || '/film.jpg', film, 'friends') returning id into s_page;
  select audience = 'campus' into b from public.stories where id = s_page;
  perform pg_temp.ok('club president as story manager posts an official story, shown campus-wide', b);
  begin
    insert into public.stories(author_id, image_path, group_id) values (jordan, demo || '/' || jordan || '/y.jpg', y2028);
    perform pg_temp.ok('class page story needs the class president', false);
  exception when others then perform pg_temp.ok('class page story needs the class president', true); end;
  begin
    update public.stories set caption = 'edited' where id = s_friends;
    get diagnostics n = row_count;
    perform pg_temp.ok('stories cannot be edited', n = 0);
  exception when others then perform pg_temp.ok('stories cannot be edited', true); end;

  -- Friend (Sam) sees friends story; non-friend (Diego) only sees campus and page stories.
  perform pg_temp.as_user('sam@demo.example.edu');
  select count(*) into n from public.stories where id = s_friends;
  perform pg_temp.ok('friends see a friends story', n = 1);
  select count(*) into n from public.story_feed('friends') where id = s_friends;
  perform pg_temp.ok('friends story shows in the Friends rail', n = 1);
  perform pg_temp.as_user('diego@demo.example.edu');
  select count(*) into n from public.stories where id = s_friends;
  perform pg_temp.ok('non-friends cannot see a friends story', n = 0);
  select count(*) into n from public.story_feed('campus') where id in (s_campus, s_page);
  perform pg_temp.ok('everyone at school sees campus and page stories', n = 2);
  select count(*) into n from public.story_feed('campus') where id = s_friends;
  perform pg_temp.ok('friends story stays off the Campus rail', n = 0);
  begin
    delete from public.stories where id = s_campus;
    get diagnostics n = row_count;
    perform pg_temp.ok('others cannot delete your story', n = 0);
  end;
  perform pg_temp.as_user('reviewer@review.example.edu');
  select count(*) into n from public.stories where id in (s_friends, s_campus, s_page);
  perform pg_temp.ok('other schools cannot see any stories', n = 0);
  begin
    perform public.report_content('story', s_campus, 'spam');
    perform pg_temp.ok('other schools cannot report a story', false);
  exception when others then perform pg_temp.ok('other schools cannot report a story', true); end;

  -- Blocking hides stories both ways
  perform pg_temp.as_user('sam@demo.example.edu');
  insert into public.blocks(blocker_id, blocked_id) values (sam, jordan);
  select count(*) into n from public.stories where id in (s_friends, s_campus, s_page);
  perform pg_temp.ok('blocking hides their stories', n = 0);
  perform set_config('role', 'postgres', true);
  delete from public.blocks where blocker_id = sam and blocked_id = jordan;

  -- Reports auto-hide at 3; ambassadors can hide; expired stories disappear
  perform pg_temp.as_user('sam@demo.example.edu');   perform public.report_content('story', s_campus, 'spam');
  perform pg_temp.as_user('diego@demo.example.edu'); perform public.report_content('story', s_campus, 'spam');
  perform pg_temp.as_user('maya@demo.example.edu');  perform public.report_content('story', s_campus, 'spam');
  select count(*) into n from public.stories where id = s_campus;
  perform pg_temp.ok('story hidden after 3 reports', n = 0);
  perform pg_temp.as_user('alex@demo.example.edu');
  perform public.mod_set_hidden('story', s_page, true);
  perform pg_temp.as_user('maya@demo.example.edu');
  select count(*) into n from public.stories where id = s_page;
  perform pg_temp.ok('ambassador can take a story down', n = 0);
  perform pg_temp.as_user('diego@demo.example.edu');
  begin
    perform public.mod_set_hidden('story', s_friends, true);
    perform pg_temp.ok('students cannot use moderator hide on stories', false);
  exception when others then perform pg_temp.ok('students cannot use moderator hide on stories', true); end;
  perform set_config('role', 'postgres', true);
  update public.stories set expires_at = now() - interval '1 minute' where id = s_friends;
  perform pg_temp.as_user('sam@demo.example.edu');
  select count(*) into n from public.stories where id = s_friends;
  perform pg_temp.ok('expired stories disappear', n = 0);

  -- ---------- Social media managers ----------
  perform pg_temp.as_user('jordan@demo.example.edu');
  perform public.set_member(film, maya, 'manager', 'Social media');
  perform pg_temp.as_user('maya@demo.example.edu');
  insert into public.stories(author_id, image_path, group_id) values (maya, demo || '/' || maya || '/m.jpg', film) returning id into ev;
  perform pg_temp.ok('manager can post an official club story', ev is not null);
  insert into public.posts(body, group_id, kind) values ('Screening Friday', film, 'announcement') returning id into ev;
  perform pg_temp.ok('manager can post as the club', ev is not null);
  begin
    perform public.set_member(film, nora, 'manager');
    perform pg_temp.ok('managers cannot name other managers', false);
  exception when others then perform pg_temp.ok('managers cannot name other managers', true); end;
  begin
    insert into public.events(group_id, title, starts_at) values (film, 'Movie night', now() + interval '2 days');
    perform pg_temp.ok('managers cannot edit the club schedule', false);
  exception when others then perform pg_temp.ok('managers cannot edit the club schedule', true); end;
  perform pg_temp.as_user('sam@demo.example.edu');
  begin
    perform public.set_member(film, marcus, 'manager');
    perform pg_temp.ok('only that page''s leader names managers', false);
  exception when others then perform pg_temp.ok('only that page''s leader names managers', true); end;

  -- ---------- Class presidents ----------
  perform pg_temp.as_user('jordan@demo.example.edu');
  begin
    perform public.set_member(y2028, priya, 'manager');
    perform pg_temp.ok('students cannot appoint class officers', false);
  exception when others then perform pg_temp.ok('students cannot appoint class officers', true); end;
  perform pg_temp.as_user('sam@demo.example.edu');   -- class of 2027
  begin
    perform public.request_leadership(y2028, 'Class President', null);
    perform pg_temp.ok('only that class year can ask to be president', false);
  exception when others then perform pg_temp.ok('only that class year can ask to be president', true); end;
  -- The demo data already makes Priya class president; only run the request flow if she isn't yet.
  perform set_config('role', 'postgres', true);
  if not exists (select 1 from public.group_members where group_id = y2028 and user_id = priya and role = 'leader') then
    perform pg_temp.as_user('priya@demo.example.edu');
    perform public.request_leadership(y2028, null, 'Elected in October');
    perform set_config('role', 'postgres', true);
    select id into req from public.leader_requests where group_id = y2028 and user_id = priya;
    perform pg_temp.as_user('alex@demo.example.edu');
    perform public.mod_resolve_leader_request(req, true);
  end if;
  perform pg_temp.as_user('priya@demo.example.edu');
  perform public.set_social_manager(y2028, priya, true);
  insert into public.stories(author_id, image_path, group_id) values (priya, demo || '/' || priya || '/c.jpg', y2028) returning id into s_year;
  perform pg_temp.ok('approved class president posts class stories', s_year is not null);
  perform public.set_member(y2028, jordan, 'manager', 'Social media');
  perform pg_temp.ok('class president names class managers', true);
  begin
    perform public.set_member(y2028, sam, 'manager');
    perform pg_temp.ok('class managers must be in that class year', false);
  exception when others then perform pg_temp.ok('class managers must be in that class year', true); end;
  perform pg_temp.as_user('sam@demo.example.edu');
  select count(*) into n from public.stories where id = s_year;
  perform pg_temp.ok('class stories stay private to that class year', n = 0);
  perform pg_temp.as_user('jordan@demo.example.edu');
  select count(*) into n from public.story_feed('campus') where id = s_year;
  perform pg_temp.ok('classmates see class stories on Campus', n = 1);

  -- ---------- Follows ----------
  perform pg_temp.as_user('diego@demo.example.edu');
  perform public.follow_group(soccer);
  select count(*) into n from public.group_follows where user_id = diego and group_id = soccer;
  perform pg_temp.ok('students can follow a team', n = 1);
  select count(*) into n from public.group_members where user_id = diego and group_id = soccer;
  perform pg_temp.ok('following does not join the team', n = 0);
  begin
    perform public.follow_group(bio);
    perform pg_temp.ok('class pages cannot be followed', false);
  exception when others then perform pg_temp.ok('class pages cannot be followed', true); end;
  begin
    insert into public.group_follows(group_id, user_id, school_id) values (film, diego, demo);
    perform pg_temp.ok('follows only go through follow_group', false);
  exception when others then perform pg_temp.ok('follows only go through follow_group', true); end;
  perform pg_temp.as_user('jordan@demo.example.edu');
  select count(*) into n from public.group_follows where user_id = diego;
  perform pg_temp.ok('follow lists are private', n = 0);
  perform pg_temp.as_user('reviewer@review.example.edu');
  begin
    perform public.follow_group(soccer);
    perform pg_temp.ok('other schools cannot follow a page', false);
  exception when others then perform pg_temp.ok('other schools cannot follow a page', true); end;

  -- ---------- Club events ----------
  perform pg_temp.as_user('jordan@demo.example.edu');
  insert into public.events(group_id, title, kind, starts_at, location)
    values (film, 'Movie night', 'event', now() + interval '2 days', 'Room 101') returning id into ev;
  perform pg_temp.ok('club president adds an event', ev is not null);
  begin
    insert into public.events(group_id, title, starts_at) values (soccer, 'Practice', now() + interval '1 day');
    perform pg_temp.ok('events are for club pages only', false);
  exception when others then perform pg_temp.ok('events are for club pages only', true); end;
  perform pg_temp.as_user('marcus@demo.example.edu');
  update public.events set title = 'hacked' where id = ev;
  get diagnostics n = row_count;
  perform pg_temp.ok('members cannot edit club events', n = 0);
  select count(*) into n from public.events where id = ev;
  perform pg_temp.ok('students at the school see club events', n = 1);
  perform pg_temp.as_user('reviewer@review.example.edu');
  select count(*) into n from public.events where id = ev;
  perform pg_temp.ok('other schools cannot see club events', n = 0);

  -- ---------- Feeds ----------
  perform pg_temp.as_user('sam@demo.example.edu');
  insert into public.posts(body, group_id) values ('Team dinner after the game', soccer) returning id into p_team;
  perform set_config('role', 'postgres', true);
  select p.id into p_class from public.posts p join public.groups g on g.id = p.group_id
   where g.school_id = demo and g.kind = 'class' and not p.hidden limit 1;
  perform pg_temp.ok('a class post exists to test with', p_class is not null);
  perform pg_temp.as_user('diego@demo.example.edu');
  select count(*) into n from public.timeline('campus', null, 50) where post_id = p_team;
  perform pg_temp.ok('team posts show on Campus', n = 1);
  select count(*) into n from public.timeline('campus', null, 50) where post_id = p_class;
  perform pg_temp.ok('class Q and A stays off Campus', n = 0);
  select count(*) into n from public.timeline('following', null, 50) where post_id = p_team;
  perform pg_temp.ok('followed team posts show in Following', n = 1);
  perform pg_temp.as_user('marcus@demo.example.edu');
  select count(*) into n from public.timeline('following', null, 50) where post_id = p_team;
  perform pg_temp.ok('Following only has pages you follow or belong to', n = 0);
  perform pg_temp.as_user('jordan@demo.example.edu');
  select count(*) into n from public.timeline('friends', null, 50) t join public.posts p on p.id = t.post_id where p.group_id is not null;
  perform pg_temp.ok('Friends tab has no page posts', n = 0);
end $$;
select test, outcome from t_results where outcome <> 'ok' union all select 'total ok', count(*)::text from t_results where outcome = 'ok';
rollback;
