-- Phase 3: messages, marketplace, events and tickets, notifications. Everything is rolled back.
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
create or replace function pg_temp.fails(p_sql text) returns text language plpgsql as $f$
begin
  execute p_sql;
  return null;
exception when others then
  return sqlerrm;
end $f$;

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
select test, outcome from t_results where outcome <> 'ok'
union all select 'total ok', count(*)::text from t_results where outcome = 'ok';
rollback;
