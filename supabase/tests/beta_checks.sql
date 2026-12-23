-- Checks for the December 2026 beta test fixes. Runs as each demo user and rolls everything back.
begin;
create temp table t_results(test text, outcome text) on commit drop;
grant all on t_results to authenticated;
create or replace function pg_temp.as_user(p_name text, p_aal text default 'aal1') returns void language plpgsql as $f$
declare uid uuid;
begin
  perform set_config('role', 'postgres', true);
  select id into uid from auth.users where split_part(email, '@', 1) = p_name and email like '%.example.edu';
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', p_aal)::text, true);
  perform set_config('role', 'authenticated', true);
end $f$;
create or replace function pg_temp.ok(p_test text, p_pass boolean) returns void language sql as $f$
  insert into t_results values (p_test, case when coalesce(p_pass, false) then 'ok' else 'FAIL' end)
$f$;
create or replace function pg_temp.fails(p_sql text) returns text language plpgsql as $f$
begin execute p_sql; return null; exception when others then return sqlerrm; end $f$;
-- Counts one person's notifications, from outside row security.
create or replace function pg_temp.notes(p_user uuid, p_kind text, p_detail text default null) returns int language sql security definer as $f$
  select count(*)::int from public.notifications where user_id = p_user and kind = p_kind and (p_detail is null or detail = p_detail) $f$;

do $$
declare
  demo uuid := '00000000-0000-4000-8000-000000000001';
  alex uuid; jordan uuid; sam uuid; maya uuid; diego uuid; nora uuid; theo uuid; own uuid; casey uuid;
  film uuid; soccer uuid; yr uuid; p uuid; p2 uuid; c uuid; e uuid; g uuid; st uuid; m uuid; ch uuid; n int; s text; j jsonb; r record; pre text;
begin
  select id into alex from auth.users where email = 'alex@demo.example.edu'; select id into jordan from auth.users where email = 'jordan@demo.example.edu';
  select id into sam from auth.users where email = 'sam@demo.example.edu'; select id into maya from auth.users where email = 'maya@demo.example.edu';
  select id into diego from auth.users where email = 'diego@demo.example.edu'; select id into nora from auth.users where email = 'nora@demo.example.edu';
  select id into theo from auth.users where email = 'theo@demo.example.edu'; select id into casey from auth.users where email = 'casey@review.example.edu';
  select id into own from public.profiles where role = 'owner' limit 1;
  select id into film from public.groups where name = 'Film Society' and school_id = demo;
  select id into soccer from public.groups where name = 'Women''s Soccer' and school_id = demo;
  update public.notification_settings set off_kinds = '{}';
  delete from public.notifications; delete from public.friendships where user_a in (theo, diego) or user_b in (theo, diego);
  delete from public.blocks; delete from public.group_members where group_id = soccer and user_id in (diego, theo);
  insert into public.filter_terms values ('zzflagword', 'flag') on conflict do nothing;
  insert into public.group_members(group_id, user_id, school_id, role) values (film, maya, demo, 'manager') on conflict (group_id, user_id) do update set role = 'manager';
  insert into public.group_members(group_id, user_id, school_id, role) values (film, diego, demo, 'member') on conflict (group_id, user_id) do update set role = 'member';
  update public.group_members set role = 'member' where group_id = film and role in ('leader','manager') and user_id not in (maya, jordan);
  delete from public.group_follows where group_id = film;

  -- 1 Events
  perform pg_temp.as_user('jordan');
  insert into public.events(group_id, title, starts_at) values (film, 'Check night', now() + interval '3 days') returning id into e;
  perform pg_temp.ok('a president can create an event', e is not null);
  perform pg_temp.as_user('maya');
  s := pg_temp.fails(format('update public.events set location = ''Hall'' where id = %L', e));
  perform pg_temp.ok('a manager can edit the page''s events', s is null and (select location = 'Hall' from public.events where id = e));
  s := pg_temp.fails(format('select public.update_group(%L, ''Film Society'', ''By Maya'', ''members'')', film));
  perform pg_temp.ok('a manager can edit the page', s is null);
  perform pg_temp.as_user('diego');
  s := pg_temp.fails(format('select public.update_group(%L, ''Film Society'', ''x'', ''members'')', film));
  perform pg_temp.ok('a member still cannot edit the page', s = 'not_allowed');
  perform public.rsvp_event(e, 'going');
  perform pg_temp.as_user('jordan');
  update public.events set canceled = true where id = e;
  perform pg_temp.ok('cancelling tells people who are going', pg_temp.notes(diego, 'event_canceled') = 1);

  -- 10 Announcements reach members who don't follow
  insert into public.posts(body, group_id, kind) values ('Room change', film, 'announcement') returning id into p;
  perform pg_temp.ok('members get announcements without following', pg_temp.notes(diego, 'page_post') = 1);
  perform public.pin_group_post(film, p);
  perform pg_temp.ok('a leader can pin an announcement', (select pinned_post_id = p from public.groups where id = film));
  perform public.edit_post(p, 'Room change: 204');
  perform pg_temp.ok('an author can edit a post', (select body = 'Room change: 204' and edited_at is not null from public.posts where id = p));
  perform pg_temp.as_user('diego');
  s := pg_temp.fails(format('select public.edit_post(%L, ''mine now'')', p));
  perform pg_temp.ok('nobody else can edit it', s = 'not_found');
  s := pg_temp.fails(format('select public.pin_group_post(%L, null)', film));
  perform pg_temp.ok('members cannot unpin', s = 'not_allowed');

  -- 2 Flagged posts reach the queue
  perform pg_temp.as_user('diego');
  insert into public.posts(body) values ('this has zzflagword in it') returning id into p;
  perform pg_temp.ok('moderators are told about flagged posts', pg_temp.notes(alex, 'mod_report') = 1);
  perform pg_temp.as_user('alex', 'aal2');
  j := public.mod_queue();
  perform pg_temp.ok('a flagged post is in the queue', exists (select 1 from jsonb_array_elements(j) q where q ->> 'target_id' = p::text and q -> 'reasons' ? 'auto_filter'));
  perform pg_temp.ok('the badge counts it', (public.mod_counts() ->> 'reports')::int >= 1);
  perform public.mod_set_hidden('post', p, true);
  perform pg_temp.ok('the author is told a post was hidden', pg_temp.notes(diego, 'content_hidden', 'post') = 1);
  perform pg_temp.ok('hiding clears it from the queue', not exists (select 1 from jsonb_array_elements(public.mod_queue()) q where q ->> 'target_id' = p::text));
  select count(*) into n from public.audit_entries(null, null, 20) a where a.action = 'hide' and a.target_id = p and a.hidden_now and a.actor_name is not null;
  perform pg_temp.ok('the decision shows in history', n = 1);
  perform pg_temp.as_user('diego');
  s := pg_temp.fails('select public.mod_queue()');
  perform pg_temp.ok('students cannot open the queue', s = 'not_allowed');
  s := pg_temp.fails('select * from public.audit_entries()');
  perform pg_temp.ok('students cannot read the history', s = 'not_allowed');
  s := pg_temp.fails(format('select public.close_reports(''post'', %L, ''dismissed'')', p));
  perform pg_temp.ok('students cannot call the internal helpers', s like 'permission denied%');

  -- 3 Ambassadors and their own reports
  perform pg_temp.as_user('alex', 'aal2');
  insert into public.posts(body) values ('ambassador post') returning id into p;
  perform pg_temp.as_user('sam');
  perform public.report_content('post', p, 'spam');
  perform pg_temp.as_user('alex', 'aal2');
  perform pg_temp.ok('own reports are not in an ambassador''s queue', not exists (select 1 from jsonb_array_elements(public.mod_queue()) q where q ->> 'target_id' = p::text));
  perform pg_temp.ok('ambassadors cannot see who reported whom', not exists (select 1 from public.reports));
  s := pg_temp.fails(format('select public.mod_dismiss_target(''post'', %L)', p));
  perform pg_temp.ok('an ambassador cannot dismiss a report about themselves', s = 'own_content');
  s := pg_temp.fails(format('select public.mod_set_hidden(''post'', %L, false)', p));
  perform pg_temp.ok('nor clear it by unhiding', s = 'own_content');
  perform pg_temp.as_user('owner', 'aal2');
  perform pg_temp.ok('the owner sees it', exists (select 1 from jsonb_array_elements(public.mod_queue()) q where q ->> 'target_id' = p::text));
  perform public.mod_dismiss_target('post', p);
  perform pg_temp.ok('the reporter hears the result', pg_temp.notes(sam, 'report_result', 'dismissed') = 1);

  -- 42 Friends-only posts stay with friends
  perform pg_temp.as_user('diego');
  insert into public.posts(body, audience) values ('friends only', 'friends') returning id into p2;
  perform pg_temp.as_user('alex', 'aal2');
  perform pg_temp.ok('an ambassador cannot read a friends-only post', not exists (select 1 from public.posts where id = p2));
  perform pg_temp.as_user('owner', 'aal2');
  perform pg_temp.ok('nor can the owner', not exists (select 1 from public.posts where id = p2));
  perform pg_temp.as_user('theo');
  perform pg_temp.ok('nor can other students', not exists (select 1 from public.posts where id = p2));
  perform public.report_content('post', p2, 'spam');
  perform pg_temp.as_user('alex', 'aal2');
  perform pg_temp.ok('a reported one can be reviewed', exists (select 1 from public.posts where id = p2));

  -- 8, 9 Bans
  perform pg_temp.as_user('theo');
  insert into public.posts(body) values ('theo one') returning id into p;
  insert into public.posts(body) values ('theo two') returning id into c;
  perform pg_temp.as_user('alex', 'aal2');
  perform public.mod_set_hidden('post', c, true);
  perform pg_temp.as_user('owner', 'aal2');
  perform public.owner_ban(theo, 'Repeated spam');
  perform pg_temp.as_user('theo');
  select count(*) into n from public.posts where author_id <> theo;
  perform pg_temp.ok('a banned student can no longer read the school', n = 0);
  perform pg_temp.ok('and sees why', (select reason = 'Repeated spam' from public.my_ban()));
  perform pg_temp.ok('and still has their own profile row', exists (select 1 from public.profiles where id = theo));
  perform pg_temp.as_user('owner', 'aal2');
  perform public.owner_unban(theo);
  perform pg_temp.ok('unbanning brings posts back', (select not hidden from public.posts where id = p));
  perform pg_temp.ok('but not what a moderator hid', (select hidden from public.posts where id = c));

  -- 21 Handover
  perform pg_temp.as_user('jordan');
  s := pg_temp.fails(format('select public.hand_over_page(%L, %L)', film, casey));
  perform pg_temp.ok('a page cannot go to another school', s = 'not_found');
  perform public.hand_over_page(film, diego, 'President');
  perform pg_temp.ok('handover swaps the roles', (select role = 'leader' and title = 'President' from public.group_members where group_id = film and user_id = diego)
    and (select role = 'member' from public.group_members where group_id = film and user_id = jordan));
  perform pg_temp.as_user('sam');
  s := pg_temp.fails(format('select public.leave_group(%L)', soccer));
  perform pg_temp.ok('the only captain cannot leave the team without one', s = 'last_leader' or public.my_school() is null
    or (select count(*) > 1 from public.group_members where group_id = soccer and role in ('leader','manager')));

  -- 31 Team rosters
  perform pg_temp.as_user('diego');
  perform public.join_group(soccer);
  perform pg_temp.ok('joining a team waits for the captain', not public.is_group_member(soccer) and exists (select 1 from public.join_requests where group_id = soccer));
  perform pg_temp.ok('the captain is told', pg_temp.notes(sam, 'join_request', 'asked') = 1);
  s := pg_temp.fails(format('select public.respond_join_request(%L, %L, true)', soccer, diego));
  perform pg_temp.ok('students cannot approve themselves', s = 'not_allowed');
  perform pg_temp.as_user('sam');
  perform public.respond_join_request(soccer, diego, true);
  perform pg_temp.ok('approval adds them', exists (select 1 from public.group_members where group_id = soccer and user_id = diego) and pg_temp.notes(diego, 'join_request', 'approved') = 1);

  -- 28, 30 Games
  s := pg_temp.fails(format('insert into public.games(team_id, opponent, starts_at, status, our_score, their_score) values (%L, ''Rival'', now() + interval ''2 days'', ''final'', 1, 0)', soccer));
  perform pg_temp.ok('a future game cannot be final', s = 'game_not_started');
  insert into public.games(team_id, opponent, starts_at, status, our_score, their_score) values (soccer, 'Rival', now() - interval '5 hours', 'live', 1, 0) returning id into g;
  perform set_config('role', 'postgres', true);
  alter table public.games disable trigger user;
  update public.games set updated_at = now() - interval '3 hours' where id = g;
  alter table public.games enable trigger user;
  perform public.check_stale_games(); perform public.check_stale_games();
  perform pg_temp.ok('a forgotten live game asks the captain once', pg_temp.notes(sam, 'game_check') = 1);

  -- 36 People, 69 stories, 12 files
  perform pg_temp.as_user('theo');
  perform pg_temp.ok('suggestions list people at my school only', (select count(*) > 0 and bool_and(p.school_id = demo) from public.suggest_people() x join public.profiles p on p.id = x.id));
  pre := demo::text || '/' || theo::text || '/';
  insert into public.stories(image_path, audience) values (pre || 'a1.jpg', 'campus') returning id into st;
  insert into public.posts(body, image_paths) values ('pic', array[pre || 'b1.jpg']) returning id into p;
  perform pg_temp.as_user('diego');
  perform public.view_story(st); perform public.view_story(st, true);
  s := pg_temp.fails(format('select * from public.story_viewers(%L)', st));
  perform pg_temp.ok('only the author sees viewers', s = 'not_allowed');
  perform pg_temp.as_user('casey');
  perform public.view_story(st);
  perform pg_temp.as_user('theo');
  perform pg_temp.ok('views and likes are counted, own school only', (select count(*) = 1 and bool_and(liked) from public.story_viewers(st)));
  delete from public.posts where id = p; delete from public.stories where id = st;
  perform set_config('role', 'postgres', true);
  perform pg_temp.ok('deleted posts and stories queue their files', (select count(*) = 2 from public.storage_trash where path like pre || '%'));

  -- 15 Class page, 52 profile, 44/48 owner
  select id into yr from public.groups where kind = 'year' and school_id = demo limit 1;
  if yr is not null then
    perform pg_temp.as_user('alex', 'aal2');
    s := pg_temp.fails(format('select public.update_group(%L, ''Renamed'', ''Hello class'', ''leaders'')', yr));
    perform pg_temp.ok('a class page description can change but not its name', s is null and (select description = 'Hello class' and name <> 'Renamed' from public.groups where id = yr));
  end if;
  perform pg_temp.as_user('alex', 'aal2');
  perform public.mod_clear_profile(diego);
  perform pg_temp.ok('a moderator can clear bad profile text', (select bio is null and pronouns is null from public.profiles where id = diego));
  s := pg_temp.fails('select * from public.owner_search_users()');
  perform pg_temp.ok('ambassadors cannot search all users', s = 'not_allowed');
  perform pg_temp.as_user('owner', 'aal2');
  perform pg_temp.ok('the owner can search users', (select count(*) = 1 from public.owner_search_users(demo, 'diego@')));
  perform pg_temp.ok('the overview lists every school', jsonb_array_length(public.owner_overview()) = (select count(*) from public.schools));
  insert into public.filter_terms values ('zzlogterm', 'block');
  perform pg_temp.ok('filter changes are logged', exists (select 1 from public.audit_entries('zzlogterm') a where a.action = 'insert_filter_term'));

  -- A listing with a photo can be reported, taken down and put back (the seller's own checks don't get in the way)
  perform pg_temp.as_user('theo');
  insert into public.listings(seller_id, title, description, category, price_cents, condition, image_paths)
    values (theo, 'betatest lamp', '', 'other', 500, 'good', array[demo::text || '/' || theo::text || '/lamp.jpg']) returning id into p;
  perform pg_temp.as_user('jordan');
  s := pg_temp.fails(format('select public.report_content(''listing'', %L, ''scam'')', p));
  perform pg_temp.ok('a listing with a photo can be reported', s is null);
  perform pg_temp.as_user('alex', 'aal2');
  s := pg_temp.fails(format('select public.mod_set_hidden(''listing'', %L, true)', p));
  perform pg_temp.ok('a moderator can take down a listing with a photo', s is null and (select hidden from public.listings where id = p));
  perform public.mod_set_hidden('listing', p, false);
  perform pg_temp.as_user('owner', 'aal2');
  s := pg_temp.fails(format('select public.owner_ban(%L, ''test'')', theo));
  perform pg_temp.ok('someone selling something with a photo can be banned', s is null and (select hidden from public.listings where id = p));
  perform pg_temp.fails(format('select public.owner_unban(%L)', theo));
  perform pg_temp.ok('and the listing comes back with the ban lifted', (select not hidden from public.listings where id = p));
  perform pg_temp.as_user('theo');
  s := pg_temp.fails(format('update public.listings set image_paths = array[''someone/else/x.jpg''] where id = %L', p));
  perform pg_temp.ok('sellers still can only use their own photos', s = 'bad_media_path');

  -- Something its author deleted leaves the report queue
  perform pg_temp.as_user('theo');
  insert into public.posts(body) values ('betatest gone') returning id into p2;
  perform pg_temp.as_user('jordan');
  perform public.report_content('post', p2, 'spam');
  perform pg_temp.as_user('owner', 'aal2');
  perform pg_temp.ok('a reported post is in the queue', exists (select 1 from public.mod_report_queue() q where q.target_id = p2));
  perform pg_temp.as_user('theo');
  delete from public.posts where id = p2;
  perform pg_temp.as_user('owner', 'aal2');
  perform pg_temp.ok('and leaves it once its author deletes it', not exists (select 1 from public.mod_report_queue() q where q.target_id = p2));

  -- 49 One campus per Home feed, even for the owner
  perform pg_temp.as_user('owner', 'aal2');
  perform pg_temp.ok('the owner Home feed is one campus', not exists (select 1 from public.timeline('campus', null, 50) t join public.posts x on x.id = t.post_id where x.school_id <> public.my_school()));
  perform pg_temp.ok('the owner story rail is one campus', not exists (select 1 from public.story_feed('campus') x where x.school_id <> public.my_school()));
end $$;

select test, outcome from t_results where outcome <> 'ok'
union all select 'total ok', count(*)::text from t_results where outcome = 'ok';
rollback;
