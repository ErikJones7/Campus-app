-- Demo content for Phase 3 at Demo University only: chats, marketplace listings, a campus dance with
-- free tickets, and the notifications those create. Each row is written as the student who'd write it,
-- so every trigger and rule runs exactly as it does in the app.
do $$
declare
  demo uuid := '00000000-0000-4000-8000-000000000001';
  jordan uuid; sam uuid; diego uuid; theo uuid; alex uuid; maya uuid; nora uuid; marcus uuid; priya uuid;
  film uuid; c uuid; formal uuid; movie uuid; l_calc uuid; l_desk uuid;
begin
  select id into jordan from auth.users where email = 'jordan@demo.example.edu';
  select id into sam from auth.users where email = 'sam@demo.example.edu';
  select id into diego from auth.users where email = 'diego@demo.example.edu';
  select id into theo from auth.users where email = 'theo@demo.example.edu';
  select id into alex from auth.users where email = 'alex@demo.example.edu';
  select id into maya from auth.users where email = 'maya@demo.example.edu';
  select id into nora from auth.users where email = 'nora@demo.example.edu';
  select id into marcus from auth.users where email = 'marcus@demo.example.edu';
  select id into priya from auth.users where email = 'priya@demo.example.edu';
  select id into film from public.groups where school_id = demo and name = 'Film Society';
  if jordan is null or exists (select 1 from public.listings where school_id = demo) then return; end if;

  -- Marketplace
  perform set_config('request.jwt.claims', json_build_object('sub', diego, 'role', 'authenticated')::text, true);
  insert into public.listings(seller_id, title, description, category, price_cents, condition, pickup)
  values (diego, 'Calculus: Early Transcendentals, 9th edition', 'Used for MATH 140. A few highlights in chapter 3, otherwise clean.', 'textbooks', 4500, 'good', 'Library steps')
  returning id into l_calc;
  insert into public.listings(seller_id, title, description, category, price_cents, condition, pickup)
  values (diego, 'TI-84 Plus calculator', 'Works perfectly, new batteries.', 'electronics', 6000, 'like_new', 'North Hall lobby');
  perform set_config('request.jwt.claims', json_build_object('sub', maya, 'role', 'authenticated')::text, true);
  insert into public.listings(seller_id, title, description, category, price_cents, condition, pickup)
  values (maya, 'White desk, 47 inches', 'Moving out in January. You carry it, it''s yours for cheap.', 'furniture', 3000, 'good', 'Maple Hall')
  returning id into l_desk;
  perform set_config('request.jwt.claims', json_build_object('sub', nora, 'role', 'authenticated')::text, true);
  insert into public.listings(seller_id, title, description, category, price_cents, condition, pickup)
  values (nora, 'Mini fridge', '3.1 cubic feet, freezer works. Fits under a lofted bed.', 'electronics', 4000, 'good', 'Cedar Hall');
  perform set_config('request.jwt.claims', json_build_object('sub', marcus, 'role', 'authenticated')::text, true);
  insert into public.listings(seller_id, title, description, category, price_cents, condition, pickup)
  values (marcus, 'Free: box of hangers and a desk lamp', 'First come, first served.', 'other', null, 'fair', 'Oak Hall front desk');

  -- A campus dance with free tickets, posted by the ambassador
  perform set_config('request.jwt.claims', json_build_object('sub', alex, 'role', 'authenticated')::text, true);
  insert into public.events(group_id, kind, title, starts_at, ends_at, location, description, capacity, ticketed)
  values (null, 'dance', 'Winter Formal',
    date_trunc('day', now() at time zone 'America/New_York') at time zone 'America/New_York' + interval '5 days 20 hours',
    date_trunc('day', now() at time zone 'America/New_York') at time zone 'America/New_York' + interval '5 days 23 hours 30 minutes',
    'Student Center Ballroom', 'Semi-formal. DJ, photo booth and a hot cocoa bar. Bring your ticket on your phone.', 300, true)
  returning id into formal;

  -- A Film Society movie night, posted by its leader
  if film is not null then
    perform set_config('request.jwt.claims', json_build_object('sub', jordan, 'role', 'authenticated')::text, true);
    insert into public.events(group_id, kind, title, starts_at, location, description, ticketed)
    values (film, 'social', 'Movie night: Spirited Away',
      date_trunc('day', now() at time zone 'America/New_York') at time zone 'America/New_York' + interval '2 days 19 hours',
      'Arts Building, Room 110', 'Free popcorn. Subtitled.', false)
    returning id into movie;
  end if;

  -- RSVPs (going to the formal gives a ticket)
  foreach c in array array[jordan, sam, maya, nora, theo, priya] loop
    perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
    perform public.rsvp_event(formal, 'going');
  end loop;
  perform set_config('request.jwt.claims', json_build_object('sub', diego, 'role', 'authenticated')::text, true);
  perform public.rsvp_event(formal, 'interested');
  if movie is not null then
    foreach c in array array[maya, nora, theo] loop
      perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
      perform public.rsvp_event(movie, 'going');
    end loop;
  end if;

  -- Jordan and Sam (friends)
  perform set_config('request.jwt.claims', json_build_object('sub', sam, 'role', 'authenticated')::text, true);
  c := public.start_direct_chat(jordan, null);
  insert into public.messages(chat_id, body) values (c, 'are you going to the formal?');
  perform set_config('request.jwt.claims', json_build_object('sub', jordan, 'role', 'authenticated')::text, true);
  insert into public.messages(chat_id, body) values (c, 'yeah just got my ticket');
  insert into public.messages(chat_id, body) values (c, 'we should get a group together');
  perform public.mark_chat_read(c);
  perform set_config('request.jwt.claims', json_build_object('sub', sam, 'role', 'authenticated')::text, true);
  perform public.mark_chat_read(c);
  insert into public.messages(chat_id, body) values (c, 'down. i''ll ask maya and theo');

  -- A group chat
  perform set_config('request.jwt.claims', json_build_object('sub', maya, 'role', 'authenticated')::text, true);
  c := public.create_group_chat('Formal crew', array[jordan, sam, theo]);
  insert into public.messages(chat_id, body) values (c, 'ok formal crew is official');
  perform set_config('request.jwt.claims', json_build_object('sub', theo, 'role', 'authenticated')::text, true);
  insert into public.messages(chat_id, body) values (c, 'dinner before? there''s a new ramen place on Main');
  perform set_config('request.jwt.claims', json_build_object('sub', sam, 'role', 'authenticated')::text, true);
  perform public.respond_chat_request(c, true); -- Sam isn't friends with Maya, so the group starts as a request
  insert into public.messages(chat_id, body) values (c, 'yes please');

  -- Jordan asks Diego about the textbook (not friends, so Diego gets it as a request)
  perform set_config('request.jwt.claims', json_build_object('sub', jordan, 'role', 'authenticated')::text, true);
  c := public.start_direct_chat(diego, l_calc);
  insert into public.messages(chat_id, body, listing_id) values (c, 'Hi! Is the calc book still available?', l_calc);

  -- Marcus messages Jordan (not friends): it lands in Jordan's Message requests
  perform set_config('request.jwt.claims', json_build_object('sub', marcus, 'role', 'authenticated')::text, true);
  c := public.start_direct_chat(jordan, null);
  insert into public.messages(chat_id, body) values (c, 'hey, are you the one running Film Society? want to help with posters');

  -- Diego sends Jordan a friend request (shows under the bell)
  perform set_config('request.jwt.claims', json_build_object('sub', diego, 'role', 'authenticated')::text, true);
  perform public.send_friend_request(jordan);

  perform set_config('request.jwt.claims', '', true);
end $$;

-- Friend requests sent before notifications existed get their bell notification.
insert into public.notifications(user_id, school_id, kind, actor_id, created_at)
select fr.to_id, fr.school_id, 'friend_request', fr.from_id, fr.created_at
from public.friend_requests fr
where not exists (select 1 from public.notifications n where n.user_id = fr.to_id and n.actor_id = fr.from_id and n.kind = 'friend_request');
