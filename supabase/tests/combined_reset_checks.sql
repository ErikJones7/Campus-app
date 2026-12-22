-- Runs the suites that reset test data in one rolled-back transaction, so Supabase asks for approval once.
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
  insert into t_results values (coalesce(current_setting('app.suite', true),'') || ': ' || p_test, case when coalesce(p_pass, false) then 'ok' else 'FAIL' end)
$f$;
create or replace function pg_temp.fails(p_sql text) returns text language plpgsql as $f$
begin
  execute p_sql;
  return null;
exception when others then
  return sqlerrm;
end $f$;


select set_config('app.suite', 'stories', false);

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

select set_config('app.suite', 'media', false);

do $$
declare
  demo uuid := '00000000-0000-4000-8000-000000000001';
  n int; b boolean; id1 uuid;
  jordan uuid; sam uuid; diego uuid; maya uuid; nora uuid;
  film uuid; soccer uuid; y2028 uuid;
  pre text;
begin
  perform set_config('role', 'postgres', true);
  insert into public.filter_terms(term, action) values ('zzblockedzz', 'block') on conflict do nothing;
  select id into jordan from auth.users where email = 'jordan@demo.example.edu';
  select id into sam from auth.users where email = 'sam@demo.example.edu';
  select id into diego from auth.users where email = 'diego@demo.example.edu';
  select id into maya from auth.users where email = 'maya@demo.example.edu';
  select id into nora from auth.users where email = 'nora@demo.example.edu';
  select id into film from public.groups where school_id = demo and name = 'Film Society';
  select id into soccer from public.groups where school_id = demo and name = 'Women''s Soccer';
  select id into y2028 from public.groups where school_id = demo and kind = 'year' and class_year = 2028;
  -- Make sure Jordan is on the soccer roster and Diego is not, whatever the demo data says.
  insert into public.group_members(group_id, user_id, school_id, role) values (soccer, jordan, demo, 'member')
    on conflict (group_id, user_id) do nothing;
  delete from public.group_members where group_id = soccer and user_id = diego;
  update public.group_members set story_manager = false where group_id in (film, soccer);

  -- ---------- Roster posting ----------
  perform pg_temp.as_user('jordan@demo.example.edu');
  insert into public.posts(body, group_id) values ('Anyone have a ride to the away game?', soccer) returning id into id1;
  perform pg_temp.ok('anyone on the roster can post to the team page', id1 is not null);
  begin
    insert into public.posts(body, group_id, kind) values ('Practice moved', soccer, 'announcement');
    perform pg_temp.ok('only leaders and managers post announcements', false);
  exception when others then perform pg_temp.ok('only leaders and managers post announcements', true); end;
  perform pg_temp.as_user('diego@demo.example.edu');
  begin
    insert into public.posts(body, group_id) values ('Hi team', soccer);
    perform pg_temp.ok('people off the roster cannot post to the page', false);
  exception when others then perform pg_temp.ok('people off the roster cannot post to the page', true); end;

  -- ---------- Story managers ----------
  perform pg_temp.as_user('sam@demo.example.edu');
  begin
    insert into public.stories(author_id, image_path, group_id) values (sam, demo || '/' || sam || '/a.jpg', soccer);
    perform pg_temp.ok('a captain who is not the story manager cannot post team stories', false);
  exception when others then perform pg_temp.ok('a captain who is not the story manager cannot post team stories', true); end;
  perform public.set_social_manager(soccer, sam, true);
  insert into public.stories(author_id, image_path, group_id) values (sam, demo || '/' || sam || '/a.jpg', soccer) returning id into id1;
  perform pg_temp.ok('a captain can make themselves story manager and post', id1 is not null);
  select role = 'leader' into b from public.group_members where group_id = soccer and user_id = sam;
  perform pg_temp.ok('the captain stays captain after becoming story manager', b);
  perform public.set_social_manager(soccer, diego, true);
  perform pg_temp.as_user('diego@demo.example.edu');
  insert into public.stories(author_id, template, media_type, group_id) values (diego, 'sports-1', 'template', soccer) returning id into id1;
  perform pg_temp.ok('a named social media manager can post team stories', id1 is not null);
  begin
    perform public.set_social_manager(soccer, nora, true);
    perform pg_temp.ok('managers cannot name other managers', false);
  exception when others then perform pg_temp.ok('managers cannot name other managers', true); end;
  perform pg_temp.as_user('sam@demo.example.edu');
  perform public.set_social_manager(soccer, diego, false);
  perform pg_temp.as_user('diego@demo.example.edu');
  begin
    insert into public.stories(author_id, template, media_type, group_id) values (diego, 'sports-1', 'template', soccer);
    perform pg_temp.ok('removing a manager stops their page stories', false);
  exception when others then perform pg_temp.ok('removing a manager stops their page stories', true); end;
  perform pg_temp.as_user('jordan@demo.example.edu');
  begin
    perform public.set_social_manager(soccer, maya, true);
    perform pg_temp.ok('team members cannot name managers', false);
  exception when others then perform pg_temp.ok('team members cannot name managers', true); end;

  -- ---------- Story media and text ----------
  perform pg_temp.as_user('jordan@demo.example.edu');
  pre := demo || '/' || jordan || '/';
  insert into public.stories(author_id, template, media_type, overlays)
    values (jordan, 'personal-2', 'template', '[{"text":"Game day!","x":0.5,"y":0.4}]'::jsonb) returning id into id1;
  perform pg_temp.ok('template story with text works', id1 is not null);
  select image_path is null into b from public.stories where id = id1;
  perform pg_temp.ok('template stories never point at a file', b);
  insert into public.stories(author_id, image_path, poster_path, media_type) values (jordan, pre || 'v.mp4', pre || 'v.jpg', 'video') returning id into id1;
  perform pg_temp.ok('video story with its poster works', id1 is not null);
  begin
    insert into public.stories(author_id, image_path, media_type) values (jordan, pre || 'v.mp4', 'video');
    perform pg_temp.ok('video story needs a poster', false);
  exception when others then perform pg_temp.ok('video story needs a poster', true); end;
  begin
    insert into public.stories(author_id, image_path, poster_path, media_type) values (jordan, pre || 'v.mp4', demo || '/' || sam || '/v.jpg', 'video');
    perform pg_temp.ok('video poster must be your own upload', false);
  exception when others then perform pg_temp.ok('video poster must be your own upload', true); end;
  begin
    insert into public.stories(author_id, template, media_type, overlays) values (jordan, 'personal-1', 'template', '[{"text":"you zzblockedzz"}]'::jsonb);
    perform pg_temp.ok('the keyword filter checks story text', false);
  exception when others then perform pg_temp.ok('the keyword filter checks story text', true); end;
  begin
    insert into public.stories(author_id, template, media_type, overlays)
      values (jordan, 'personal-1', 'template', (select jsonb_agg(jsonb_build_object('text', 'hi')) from generate_series(1, 11)));
    perform pg_temp.ok('at most 10 text boxes per story', false);
  exception when others then perform pg_temp.ok('at most 10 text boxes per story', true); end;
  begin
    insert into public.stories(author_id, template, media_type) values (jordan, '../../etc', 'template');
    perform pg_temp.ok('template names are checked', false);
  exception when others then perform pg_temp.ok('template names are checked', true); end;

  -- ---------- Video and file posts ----------
  insert into public.posts(body, video_path, video_poster_path) values ('Highlights', pre || 'h.mp4', pre || 'h.jpg') returning id into id1;
  perform pg_temp.ok('video post works', id1 is not null);
  begin
    insert into public.posts(body, video_path) values ('No poster', pre || 'h.mp4');
    perform pg_temp.ok('video post needs a poster', false);
  exception when others then perform pg_temp.ok('video post needs a poster', true); end;
  begin
    insert into public.posts(body, video_path, video_poster_path) values ('Not mine', demo || '/' || sam || '/h.mp4', pre || 'h.jpg');
    perform pg_temp.ok('video must be your own upload', false);
  exception when others then perform pg_temp.ok('video must be your own upload', true); end;
  insert into public.posts(body, file_path, file_name, file_size) values ('Chem notes', pre || 'n.pdf', 'Chem notes week 3.pdf', 20000) returning id into id1;
  perform pg_temp.ok('file post works', id1 is not null);
  insert into public.posts(file_path, file_name, file_size) values (pre || 'n2.pdf', 'Notes.pdf', 20000) returning id into id1;
  perform pg_temp.ok('a post can be just a file', id1 is not null);
  begin
    insert into public.posts(body, file_path, file_name, file_size) values ('Big', pre || 'b.pdf', 'Big.pdf', 20000000);
    perform pg_temp.ok('files over 10 MB are refused', false);
  exception when others then perform pg_temp.ok('files over 10 MB are refused', true); end;
  begin
    insert into public.posts(body, file_path, file_name, file_size) values ('Notes', pre || 'c.pdf', 'zzblockedzz.pdf', 100);
    perform pg_temp.ok('the keyword filter checks file names', false);
  exception when others then perform pg_temp.ok('the keyword filter checks file names', true); end;
  begin
    insert into public.posts(body, file_path, file_name, file_size) values ('Notes', demo || '/' || sam || '/c.pdf', 'Notes.pdf', 100);
    perform pg_temp.ok('file must be your own upload', false);
  exception when others then perform pg_temp.ok('file must be your own upload', true); end;
  begin
    insert into public.posts(body, file_path, file_name, file_size, video_path, video_poster_path)
      values ('Both', pre || 'c.pdf', 'Notes.pdf', 100, pre || 'h.mp4', pre || 'h.jpg');
    perform pg_temp.ok('one kind of attachment per post', false);
  exception when others then perform pg_temp.ok('one kind of attachment per post', true); end;
  begin
    insert into public.posts(body, image_paths) values ('Not mine', array[demo || '/' || sam || '/p.jpg']);
    perform pg_temp.ok('photos must be your own uploads', false);
  exception when others then perform pg_temp.ok('photos must be your own uploads', true); end;
  begin
    insert into public.posts(body) values ('');
    perform pg_temp.ok('empty posts are refused', false);
  exception when others then perform pg_temp.ok('empty posts are refused', true); end;
  perform pg_temp.as_user('reviewer@review.example.edu');
  select count(*) into n from public.posts where file_name = 'Chem notes week 3.pdf';
  perform pg_temp.ok('other schools cannot see file posts', n = 0);

  -- ---------- Suggestions are off ----------
  perform pg_temp.as_user('jordan@demo.example.edu');
  begin
    perform public.create_suggestion('More parking', 'Please', false);
    perform pg_temp.ok('new suggestions cannot be made', false);
  exception when others then perform pg_temp.ok('new suggestions cannot be made', true); end;
  select count(*) into n from public.suggestions where author_id <> jordan;
  perform pg_temp.ok('students no longer see other people''s suggestions', n = 0);

  -- ---------- Services list ----------
  select count(*) into n from public.services;
  perform pg_temp.ok('students cannot see the services list', n = 0);
  begin
    insert into public.services(name, status) values ('Sneaky', 'paid');
    perform pg_temp.ok('students cannot add services', false);
  exception when others then perform pg_temp.ok('students cannot add services', true); end;
  perform pg_temp.as_user('owner@demo.example.edu');
  select count(*) into n from public.services;
  perform pg_temp.ok('the owner sees the services list', n >= 10);
  update public.services set notes = 'checked' where name = 'Supabase';
  select count(*) into n from public.services where notes = 'checked';
  perform pg_temp.ok('the owner can edit services', n = 1);
end $$;

select set_config('app.suite', 'friends_posts', false);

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

select set_config('app.suite', 'phase3', false);

do $$
declare
  demo uuid := '00000000-0000-4000-8000-000000000001';
  jordan uuid; sam uuid; diego uuid; theo uuid; alex uuid; owner_id uuid; casey uuid; maya uuid; nora uuid;
  film uuid; soccer uuid; game uuid;
  c1 uuid; c2 uuid; c3 uuid; gc uuid; pc uuid; m1 uuid; m2 uuid; l1 uuid; e1 uuid; e2 uuid; p uuid;
  n int; s text; j jsonb; code text;
begin
  perform set_config('role', 'postgres', true);
  select id into jordan from auth.users where email = 'jordan@demo.example.edu';
  select id into sam from auth.users where email = 'sam@demo.example.edu';
  select id into diego from auth.users where email = 'diego@demo.example.edu';
  select id into theo from auth.users where email = 'theo@demo.example.edu';
  select id into alex from auth.users where email = 'alex@demo.example.edu';
  select id into owner_id from auth.users where email = 'owner@demo.example.edu';
  select id into casey from auth.users where email = 'casey@review.example.edu';
  select id into maya from auth.users where email = 'maya@demo.example.edu';
  select id into nora from auth.users where email = 'nora@demo.example.edu';
  select id into film from public.groups where name = 'Film Society' and school_id = demo;
  select id into soccer from public.groups where name = 'Women''s Soccer' and school_id = demo;
  delete from public.blocks where jordan in (blocker_id, blocked_id);
  delete from public.notification_settings where user_id in (jordan, sam);
  delete from public.friendships where (user_a = jordan and user_b = theo) or (user_a = theo and user_b = jordan);
  -- Start from a clean slate (the demo chats, listings, events and requests come back on rollback).
  delete from public.chats where school_id = demo;
  delete from public.listings where school_id = demo;
  delete from public.events where school_id = demo and group_id is null;
  delete from public.events where group_id = film;
  delete from public.friend_requests where jordan in (from_id, to_id);
  delete from public.notifications where school_id = demo;

  -- ================= Messages =================
  perform pg_temp.as_user('jordan@demo.example.edu');
  c1 := public.start_direct_chat(sam);
  perform set_config('role', 'postgres', true);
  select status into s from public.chat_members where chat_id = c1 and user_id = sam;
  perform pg_temp.ok('a friend lands straight in the inbox', s = 'active');

  perform pg_temp.as_user('jordan@demo.example.edu');
  insert into public.messages(chat_id, body) values (c1, 'hey, notes from bio?') returning id into m1;
  perform pg_temp.ok('student can message a friend', m1 is not null);
  select count(*) into n from public.messages where id = m1 and sender_id = jordan;
  perform pg_temp.ok('sender is always the signed-in student', n = 1);
  s := pg_temp.fails(format('insert into public.messages(chat_id, body) values (%L, %L)', c1, '   '));
  perform pg_temp.ok('empty messages are refused', s = 'empty_message');
  s := pg_temp.fails(format('insert into public.messages(chat_id, image_paths) values (%L, array[%L])', c1, demo::text || '/' || jordan::text || '/x.jpg'));
  perform pg_temp.ok('media must be the sender''s own upload in this chat''s folder', s = 'bad_media_path');

  perform pg_temp.as_user('sam@demo.example.edu');
  select count(*) into n from public.messages where chat_id = c1;
  perform pg_temp.ok('the other person can read the chat', n = 1);
  select count(*) into n from public.my_chats('active') where chat_id = c1 and unread = 1;
  perform pg_temp.ok('the inbox shows one unread', n = 1);
  select count(*) into n from public.notifications where user_id = sam and kind = 'message' and chat_id = c1 and read_at is null;
  perform pg_temp.ok('a message notification is created', n = 1);
  perform pg_temp.as_user('jordan@demo.example.edu');
  insert into public.messages(chat_id, body) values (c1, 'also the lab') returning id into m2;
  perform pg_temp.as_user('sam@demo.example.edu');
  select count into n from public.notifications where user_id = sam and kind = 'message' and chat_id = c1 and read_at is null;
  perform pg_temp.ok('repeat messages collapse into one notification', n = 2);
  perform public.mark_chat_read(c1);
  select count(*) into n from public.my_chats('active') where chat_id = c1 and unread = 0;
  perform pg_temp.ok('reading the chat clears unread', n = 1);
  select count(*) into n from public.notifications where user_id = sam and chat_id = c1 and read_at is null;
  perform pg_temp.ok('reading the chat clears its notification', n = 0);
  select count(*) into n from public.notifications where user_id = jordan;
  perform pg_temp.ok('nobody can read someone else''s notifications', n = 0);

  perform pg_temp.as_user('diego@demo.example.edu');
  select count(*) into n from public.messages where chat_id = c1;
  perform pg_temp.ok('another student cannot read the chat', n = 0);
  select count(*) into n from public.chats where id = c1;
  perform pg_temp.ok('another student cannot even see the chat exists', n = 0);
  s := pg_temp.fails(format('insert into public.messages(chat_id, body) values (%L, %L)', c1, 'hi'));
  perform pg_temp.ok('another student cannot post into the chat', s = 'not_found');
  perform pg_temp.as_user('alex@demo.example.edu');
  select count(*) into n from public.messages where chat_id = c1;
  perform pg_temp.ok('ambassadors cannot read private chats', n = 0);
  perform pg_temp.as_user('owner@demo.example.edu');
  select count(*) into n from public.messages where chat_id = c1;
  perform pg_temp.ok('the owner cannot read private chats', n = 0);
  s := pg_temp.fails(format('select * from public.mod_message_context(%L)', m1));
  perform pg_temp.ok('moderators cannot open a message nobody reported', s = 'not_allowed');

  -- Message requests
  perform pg_temp.as_user('diego@demo.example.edu');
  c2 := public.start_direct_chat(jordan);
  insert into public.messages(chat_id, body) values (c2, 'are you selling your bike?');
  perform pg_temp.as_user('jordan@demo.example.edu');
  select count(*) into n from public.my_chats('request') where chat_id = c2;
  perform pg_temp.ok('a non-friend lands in Message requests', n = 1);
  select count(*) into n from public.my_chats('active') where chat_id = c2;
  perform pg_temp.ok('requests stay out of the main inbox', n = 0);
  select count(*) into n from public.messages where chat_id = c2;
  perform pg_temp.ok('the request can be read before accepting', n = 1);
  s := pg_temp.fails(format('insert into public.messages(chat_id, body) values (%L, %L)', c2, 'yes'));
  perform pg_temp.ok('replying needs the request accepted first', s = 'accept_request_first');
  perform public.respond_chat_request(c2, true);
  insert into public.messages(chat_id, body) values (c2, 'yes, $40');
  perform pg_temp.ok('after accepting, replies work', true);

  perform pg_temp.as_user('casey@review.example.edu');
  s := pg_temp.fails(format('select public.start_direct_chat(%L)', jordan));
  perform pg_temp.ok('students at another school cannot message', s = 'not_found');

  -- Reporting a message
  perform pg_temp.as_user('jordan@demo.example.edu');
  select id into m2 from public.messages where chat_id = c2 and sender_id = diego limit 1;
  perform public.report_content('message', m2, 'harassment', null);
  perform pg_temp.as_user('sam@demo.example.edu');
  s := pg_temp.fails(format('select public.report_content(%L, %L, %L, null)', 'message', m2, 'spam'));
  perform pg_temp.ok('only people in the chat can report its messages', s = 'not_found');
  perform pg_temp.as_user('alex@demo.example.edu');
  select count(*) into n from public.mod_message_context(m2);
  perform pg_temp.ok('ambassadors see the reported message with a little context', n between 1 and 11);
  select count(*) into n from public.mod_message_context(m2) where is_reported;
  perform pg_temp.ok('the reported message is marked', n = 1);
  perform set_config('role', 'postgres', true);
  select count(*) into n from public.audit_log where action = 'view_reported_message' and target_id = m2;
  perform pg_temp.ok('opening a reported message is logged', n >= 1);

  -- Blocking
  perform pg_temp.as_user('jordan@demo.example.edu');
  insert into public.blocks(blocker_id, blocked_id) values (jordan, diego);
  perform pg_temp.as_user('diego@demo.example.edu');
  s := pg_temp.fails(format('insert into public.messages(chat_id, body) values (%L, %L)', c2, 'hello?'));
  perform pg_temp.ok('a blocked person cannot message', s = 'cannot_message');
  s := pg_temp.fails(format('select public.start_direct_chat(%L)', jordan));
  perform pg_temp.ok('a blocked person cannot start a new chat', s = 'cannot_message');
  perform pg_temp.as_user('jordan@demo.example.edu');
  select count(*) into n from public.my_chats('active') where chat_id = c2;
  perform pg_temp.ok('the chat with a blocked person leaves the inbox', n = 0);

  -- Unsend
  perform pg_temp.as_user('sam@demo.example.edu');
  s := pg_temp.fails(format('select public.unsend_message(%L)', m1));
  perform pg_temp.ok('only the sender can unsend', s = 'not_found');
  perform pg_temp.as_user('jordan@demo.example.edu');
  perform public.unsend_message(m1);
  perform pg_temp.as_user('sam@demo.example.edu');
  select count(*) into n from public.messages where id = m1;
  perform pg_temp.ok('an unsent message disappears for everyone', n = 0);

  -- Group chats
  perform pg_temp.as_user('jordan@demo.example.edu');
  gc := public.create_group_chat('Bio study group', array[sam, theo]);
  perform set_config('role', 'postgres', true);
  select status into s from public.chat_members where chat_id = gc and user_id = theo;
  perform pg_temp.ok('non-friends added to a group get a request', s = 'request');
  select status into s from public.chat_members where chat_id = gc and user_id = sam;
  perform pg_temp.ok('friends added to a group are in right away', s = 'active');
  perform pg_temp.as_user('jordan@demo.example.edu');
  insert into public.messages(chat_id, body) values (gc, 'quiz friday');
  perform pg_temp.as_user('sam@demo.example.edu');
  select count(*) into n from public.messages where chat_id = gc;
  perform pg_temp.ok('group members can read the group', n = 1);
  perform public.leave_chat(gc);
  select count(*) into n from public.messages where chat_id = gc;
  perform pg_temp.ok('after leaving, the group is no longer readable', n = 0);

  -- Page chats
  perform pg_temp.as_user('sam@demo.example.edu');
  s := pg_temp.fails(format('select public.set_page_chat(%L, true)', film));
  perform pg_temp.ok('only a page''s leaders can turn on its chat', s = 'not_allowed');
  perform pg_temp.as_user('jordan@demo.example.edu');
  pc := public.set_page_chat(film, true);
  insert into public.messages(chat_id, body) values (pc, 'screening thursday');
  perform pg_temp.as_user('nora@demo.example.edu');
  select count(*) into n from public.messages where chat_id = pc;
  perform pg_temp.ok('everyone on the roster can read the page chat', n = 1);
  perform pg_temp.as_user('sam@demo.example.edu');
  select count(*) into n from public.messages where chat_id = pc;
  perform pg_temp.ok('people off the roster cannot read the page chat', n = 0);
  perform pg_temp.as_user('jordan@demo.example.edu');
  perform public.set_page_chat(film, false);
  perform pg_temp.as_user('nora@demo.example.edu');
  select count(*) into n from public.messages where chat_id = pc;
  perform pg_temp.ok('turning a page chat off hides it', n = 0);

  -- Read receipts
  perform pg_temp.as_user('sam@demo.example.edu');
  update public.profiles set read_receipts = false where id = sam;
  perform public.mark_chat_read(c1);
  perform set_config('role', 'postgres', true);
  select count(*) into n from public.chat_members where chat_id = c1 and user_id = sam and seen_at is null;
  perform pg_temp.ok('with read receipts off, "seen" is not shared', n = 1);
  update public.profiles set read_receipts = true where id = sam;

  -- ================= Marketplace =================
  perform pg_temp.as_user('jordan@demo.example.edu');
  insert into public.listings(seller_id, title, description, category, price_cents, condition, pickup)
  values (sam, 'Mini fridge', 'Works great', 'furniture', 4000, 'good', 'North Hall') returning id into l1;
  perform set_config('role', 'postgres', true);
  select count(*) into n from public.listings where id = l1 and seller_id = jordan and school_id = demo;
  perform pg_temp.ok('a listing always belongs to the signed-in seller and their school', n = 1);
  perform pg_temp.as_user('sam@demo.example.edu');
  select count(*) into n from public.listings where id = l1;
  perform pg_temp.ok('classmates can see the listing', n = 1);
  update public.listings set price_cents = 1 where id = l1;
  perform set_config('role', 'postgres', true);
  select price_cents into n from public.listings where id = l1;
  perform pg_temp.ok('nobody else can edit the listing', n = 4000);
  perform pg_temp.as_user('casey@review.example.edu');
  select count(*) into n from public.listings where id = l1;
  perform pg_temp.ok('other schools cannot see the listing', n = 0);
  perform pg_temp.as_user('diego@demo.example.edu');
  select count(*) into n from public.listings where id = l1;
  perform pg_temp.ok('a blocked person cannot see the listing', n = 0);
  perform pg_temp.as_user('jordan@demo.example.edu');
  s := pg_temp.fails(format('insert into public.listings(title, category, image_paths) values (%L, %L, array[%L])', 'Desk', 'furniture', 'someone/else.jpg'));
  perform pg_temp.ok('listing photos must be the seller''s own uploads', s = 'bad_media_path');
  s := pg_temp.fails(format('insert into public.listings(title, category, boosted_until) values (%L, %L, now() + interval ''7 days'')', 'Desk', 'furniture'));
  perform pg_temp.ok('students cannot boost listings themselves', s like 'permission denied%');

  perform pg_temp.as_user('theo@demo.example.edu');
  c3 := public.start_direct_chat(jordan, l1);
  perform set_config('role', 'postgres', true);
  select status into s from public.chat_members where chat_id = c3 and user_id = jordan;
  perform pg_temp.ok('messaging a seller about their listing skips requests', s = 'active');
  perform pg_temp.as_user('theo@demo.example.edu');
  insert into public.messages(chat_id, body, listing_id) values (c3, 'still available?', l1);
  perform pg_temp.ok('a message can point at the listing', true);

  perform pg_temp.as_user('jordan@demo.example.edu');
  update public.listings set status = 'sold' where id = l1;
  perform pg_temp.as_user('sam@demo.example.edu');
  select count(*) into n from public.listings where id = l1;
  perform pg_temp.ok('sold listings leave the marketplace', n = 0);
  perform pg_temp.as_user('jordan@demo.example.edu');
  select count(*) into n from public.listings where id = l1;
  perform pg_temp.ok('the seller still sees their sold listing', n = 1);

  -- ================= Events and tickets =================
  perform pg_temp.as_user('jordan@demo.example.edu');
  insert into public.events(group_id, kind, title, starts_at, location, capacity, ticketed)
  values (film, 'event', 'Midnight screening', now() + interval '50 minutes', 'Auditorium', 1, true) returning id into e1;
  perform pg_temp.ok('a club leader can create a ticketed event', e1 is not null);
  perform pg_temp.as_user('sam@demo.example.edu');
  s := pg_temp.fails(format('insert into public.events(group_id, title, starts_at) values (%L, %L, now() + interval ''1 day'')', film, 'Fake event'));
  perform pg_temp.ok('non-leaders cannot create events for a page', s like '%row-level security%' or s = 'not_allowed');
  s := pg_temp.fails(format('insert into public.events(title, starts_at) values (%L, now() + interval ''1 day'')', 'Campus party'));
  perform pg_temp.ok('students cannot create campus-wide events', s like '%row-level security%' or s = 'not_allowed');
  perform pg_temp.as_user('alex@demo.example.edu');
  insert into public.events(kind, title, starts_at, location) values ('dance', 'Winter formal', now() + interval '10 days', 'Gym') returning id into e2;
  perform pg_temp.ok('ambassadors can create campus-wide events', e2 is not null);
  perform pg_temp.as_user('jordan@demo.example.edu');
  s := pg_temp.fails(format('update public.events set price_cents = 500 where id = %L', e1));
  perform pg_temp.ok('ticket prices cannot be set yet', s like 'permission denied%');

  perform pg_temp.as_user('sam@demo.example.edu');
  j := public.rsvp_event(e1, 'going');
  code := j->>'ticket_code';
  perform pg_temp.ok('going to a ticketed event gives a ticket', code is not null);
  select count(*) into n from public.tickets where user_id = sam and event_id = e1;
  perform pg_temp.ok('students can see their own ticket', n = 1);
  perform pg_temp.as_user('theo@demo.example.edu');
  s := pg_temp.fails(format('select public.rsvp_event(%L, %L)', e1, 'going'));
  perform pg_temp.ok('capacity is enforced', s = 'event_full');
  perform public.rsvp_event(e1, 'interested');
  select count(*) into n from public.tickets where event_id = e1;
  perform pg_temp.ok('students cannot see other people''s tickets', n = 0);
  s := pg_temp.fails(format('select public.check_in_ticket(%L, %L)', e1, code));
  perform pg_temp.ok('only organizers can check tickets at the door', s = 'not_allowed');
  perform pg_temp.as_user('jordan@demo.example.edu');
  j := public.check_in_ticket(e1, code);
  perform pg_temp.ok('organizer checks a ticket in', j->>'result' = 'ok');
  j := public.check_in_ticket(e1, code);
  perform pg_temp.ok('a ticket cannot be used twice', j->>'result' = 'already_used');
  j := public.check_in_ticket(e1, 'not-a-real-code');
  perform pg_temp.ok('unknown codes are rejected', j->>'result' = 'not_found');
  select going_count into n from public.events where id = e1;
  perform pg_temp.ok('RSVP counts update', n = 1);

  perform set_config('role', 'postgres', true);
  perform public.send_event_reminders();
  select count(*) into n from public.notifications where event_id = e1 and kind = 'event_reminder' and user_id in (sam, theo);
  perform pg_temp.ok('people going or interested get a reminder an hour before', n = 2);
  perform public.send_event_reminders();
  select count(*) into n from public.notifications where event_id = e1 and kind = 'event_reminder';
  perform pg_temp.ok('reminders are sent only once', n = 2);

  perform pg_temp.as_user('casey@review.example.edu');
  select count(*) into n from public.events where id in (e1, e2);
  perform pg_temp.ok('other schools cannot see events', n = 0);
  s := pg_temp.fails(format('select public.rsvp_event(%L, %L)', e2, 'going'));
  perform pg_temp.ok('other schools cannot RSVP', s = 'not_found');

  -- ================= Notifications =================
  perform pg_temp.as_user('jordan@demo.example.edu');
  insert into public.posts(body) values ('hello campus') returning id into p;
  perform pg_temp.as_user('sam@demo.example.edu');
  insert into public.post_likes(post_id, user_id) values (p, sam);
  insert into public.comments(post_id, body) values (p, 'hi! @theobrooks come say hi');
  perform pg_temp.as_user('jordan@demo.example.edu');
  select count(*) into n from public.notifications where post_id = p and kind in ('like','reply');
  perform pg_temp.ok('likes and replies notify the author', n = 2);
  perform pg_temp.as_user('theo@demo.example.edu');
  select count(*) into n from public.notifications where post_id = p and kind = 'mention';
  perform pg_temp.ok('@mentions notify the person mentioned', n = 1);
  perform public.mark_notifications_read();
  select public.unread_notification_count() into n;
  perform pg_temp.ok('mark all read works', n = 0);

  perform pg_temp.as_user('jordan@demo.example.edu');
  insert into public.notification_settings(user_id, off_kinds) values (jordan, array['like']);
  perform pg_temp.as_user('maya@demo.example.edu');
  insert into public.post_likes(post_id, user_id) values (p, maya);
  perform pg_temp.as_user('jordan@demo.example.edu');
  select count into n from public.notifications where post_id = p and kind = 'like';
  perform pg_temp.ok('a type switched off creates no new notifications', n = 1);

  perform pg_temp.as_user('theo@demo.example.edu');
  perform public.send_friend_request(jordan);
  perform pg_temp.as_user('jordan@demo.example.edu');
  select count(*) into n from public.notifications where kind = 'friend_request' and actor_id = theo;
  perform pg_temp.ok('friend requests notify', n = 1);

  perform pg_temp.as_user('sam@demo.example.edu');
  insert into public.games(team_id, opponent, starts_at, status) values (soccer, 'Rival U', now(), 'scheduled') returning id into game;
  update public.games set status = 'live', our_score = 1, their_score = 0 where id = game;
  update public.games set our_score = 2 where id = game;
  perform pg_temp.as_user('jordan@demo.example.edu');
  select count(*) into n from public.notifications where game_id = game and kind = 'score';
  perform pg_temp.ok('live score changes notify the team and followers, one row per game', n = 1);

  perform pg_temp.as_user('sam@demo.example.edu');
  s := pg_temp.fails(format('insert into public.notifications(user_id, school_id, kind) values (%L, %L, %L)', jordan, demo, 'like'));
  perform pg_temp.ok('students cannot create notifications', s like 'permission denied%' or s like '%row-level security%');
  s := pg_temp.fails('select value from public.app_config');
  perform pg_temp.ok('the push secret is unreadable to students', s like 'permission denied%');
  s := pg_temp.fails(format('select public.register_push_token(%L, %L)', 'not a token', 'ios'));
  perform pg_temp.ok('only real Expo push tokens are accepted', s like '%push_tokens_token_check%');
  perform pg_temp.as_user('jordan@demo.example.edu');
  insert into public.listings(title, category) values ('Desk', 'furniture') returning id into l1;
  s := pg_temp.fails(format('update public.listings set hidden = false, report_count = 0 where id = %L', l1));
  perform pg_temp.ok('sellers cannot clear their own reports', s like 'permission denied%');
  s := pg_temp.fails('update public.events set going_count = 999');
  perform pg_temp.ok('organizers cannot edit RSVP counts', s like 'permission denied%');
  s := pg_temp.fails('insert into public.chat_members(chat_id, user_id, school_id) select id, auth.uid(), school_id from public.chats limit 1');
  perform pg_temp.ok('nobody can add themselves to a chat directly', s like 'permission denied%');
end $$;

-- Moderating reported messages, listings and events
do $$
declare jordan uuid; sam uuid; c uuid; m uuid; l uuid; s text; n int;
begin
  perform set_config('role', 'postgres', true);
  select id into jordan from auth.users where email = 'jordan@demo.example.edu';
  select id into sam from auth.users where email = 'sam@demo.example.edu';
  perform pg_temp.as_user('sam@demo.example.edu');
  c := public.start_direct_chat(jordan, null);
  insert into public.messages(chat_id, body) values (c, 'mod check message') returning id into m;
  perform pg_temp.as_user('alex@demo.example.edu');
  s := pg_temp.fails(format('select public.mod_set_hidden(%L, %L, true)', 'message', m));
  perform pg_temp.ok('ambassadors cannot hide a message nobody reported', s like '%not_allowed%');
  s := pg_temp.fails(format('select * from public.mod_message_context(%L)', m));
  perform pg_temp.ok('ambassadors cannot read an unreported message', s like '%not_allowed%');
  perform pg_temp.as_user('jordan@demo.example.edu');
  perform public.report_content('message', m, 'harassment', null);
  s := pg_temp.fails(format('select public.mod_set_hidden(%L, %L, true)', 'message', m));
  perform pg_temp.ok('students cannot use moderator hide', s like '%not_allowed%');
  perform pg_temp.as_user('alex@demo.example.edu');
  select count(*) into n from public.mod_report_queue() q where q.target_type = 'message' and q.target_id = m and q.preview = 'mod check message' and q.author_id = sam;
  perform pg_temp.ok('a reported message shows in the queue with its sender', n = 1);
  perform public.mod_set_hidden('message', m, true);
  perform pg_temp.as_user('jordan@demo.example.edu');
  select count(*) into n from public.messages where id = m;
  perform pg_temp.ok('a hidden message disappears from the chat', n = 0);
  perform pg_temp.as_user('diego@demo.example.edu');
  insert into public.listings(title, category) values ('Mod check lamp', 'other') returning id into l;
  perform pg_temp.as_user('jordan@demo.example.edu');
  perform public.report_content('listing', l, 'scam', null);
  perform pg_temp.as_user('alex@demo.example.edu');
  perform public.mod_set_hidden('listing', l, true);
  perform pg_temp.as_user('jordan@demo.example.edu');
  select count(*) into n from public.listings where id = l;
  perform pg_temp.ok('a hidden listing disappears from the marketplace', n = 0);
  perform pg_temp.as_user('casey@review.example.edu');
  s := pg_temp.fails(format('select public.mod_set_hidden(%L, %L, false)', 'listing', l));
  perform pg_temp.ok('other schools cannot unhide it', s like '%not_allowed%');
end $$;

select split_part(test, ':', 1) suite, count(*) filter (where outcome = 'ok') ok, count(*) filter (where outcome <> 'ok') failed, string_agg(test, ' | ') filter (where outcome <> 'ok') failures from t_results group by 1 order by 1;
rollback;
