-- Phase 2.4: roster posting, story managers, video and file posts, template stories,
-- Suggestions turned off, and the owner-only services list. Everything is rolled back.
-- Every row should read 'ok'.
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
select test, outcome from t_results where outcome <> 'ok' union all select 'total ok', count(*)::text from t_results where outcome = 'ok';
rollback;
