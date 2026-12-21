-- Phase 3: notifications (the bell) and phone push through Expo's free push service.
-- Each new notification row is handed to the send-push Edge Function, which checks the person's
-- settings and quiet hours, then sends to their registered phones.

create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  school_id uuid not null references public.schools(id),
  kind text not null check (kind in ('friend_request','friend_accept','reply','like','mention','message',
    'event_reminder','page_post','score')),
  actor_id uuid references public.profiles(id) on delete cascade,
  post_id uuid references public.posts(id) on delete cascade,
  chat_id uuid references public.chats(id) on delete cascade,
  event_id uuid references public.events(id) on delete cascade,
  group_id uuid references public.groups(id) on delete cascade,
  game_id uuid references public.games(id) on delete cascade,
  count int not null default 1,
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index on public.notifications(user_id, created_at desc);
alter table public.notifications enable row level security;
create policy notifications_read on public.notifications for select to authenticated using (user_id = auth.uid());
create policy notifications_update on public.notifications for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy notifications_delete on public.notifications for delete to authenticated using (user_id = auth.uid());
grant select, delete on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;
alter publication supabase_realtime add table public.notifications;

create table public.notification_settings (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  push_enabled boolean not null default true,
  off_kinds text[] not null default '{}',
  quiet_start time,
  quiet_end time,
  time_zone text not null default 'America/New_York' check (char_length(time_zone) <= 64),
  updated_at timestamptz not null default now()
);
alter table public.notification_settings enable row level security;
create policy notif_settings_own on public.notification_settings for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update on public.notification_settings to authenticated;

create table public.push_tokens (
  token text primary key check (token ~ '^Expo(nent)?PushToken\[[A-Za-z0-9_-]+\]$'),
  user_id uuid not null references public.profiles(id) on delete cascade,
  platform text check (platform in ('ios','android')),
  updated_at timestamptz not null default now()
);
create index on public.push_tokens(user_id);
alter table public.push_tokens enable row level security;
create policy push_tokens_own on public.push_tokens for select to authenticated using (user_id = auth.uid());
grant select on public.push_tokens to authenticated;

-- A phone token belongs to whoever signed in on that phone last.
create or replace function public.register_push_token(p_token text, p_platform text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  insert into public.push_tokens(token, user_id, platform) values (p_token, auth.uid(), p_platform)
  on conflict (token) do update set user_id = auth.uid(), platform = excluded.platform, updated_at = now();
end $$;

create or replace function public.unregister_push_token(p_token text) returns void
language sql security definer set search_path = public as $$
  delete from public.push_tokens where token = p_token and user_id = auth.uid()
$$;

create or replace function public.unread_notification_count() returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from public.notifications where user_id = auth.uid() and read_at is null and kind <> 'message'
$$;

create or replace function public.mark_notifications_read() returns void
language sql security definer set search_path = public as $$
  update public.notifications set read_at = now() where user_id = auth.uid() and read_at is null and kind <> 'message'
$$;

-- ---------- Private config the push trigger reads (no client access) ----------
create table if not exists public.app_config (key text primary key, value text not null);
alter table public.app_config enable row level security;
revoke all on public.app_config from anon, authenticated;

-- ---------- Creating notifications ----------
create or replace function public.notify(p_user uuid, p_kind text, p_actor uuid, p_post uuid default null,
  p_chat uuid default null, p_event uuid default null, p_group uuid default null, p_game uuid default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_school uuid; v_off text[];
begin
  if p_user is null or p_user = p_actor then return; end if;
  select school_id into v_school from public.profiles where id = p_user and banned_at is null;
  if v_school is null then return; end if;
  if p_actor is not null and exists (select 1 from public.blocks where (blocker_id = p_user and blocked_id = p_actor)
                                                                     or (blocker_id = p_actor and blocked_id = p_user)) then
    return;
  end if;
  select off_kinds into v_off from public.notification_settings where user_id = p_user;
  if p_kind = any(coalesce(v_off, '{}')) and p_kind <> 'message' then return; end if;

  -- Collapse repeats: one unread row per chat, per game, and per like.
  if p_kind in ('message','score') or (p_kind = 'like') then
    update public.notifications set actor_id = p_actor, created_at = now(), count = count + 1
    where user_id = p_user and kind = p_kind and read_at is null
      and ((p_kind = 'message' and chat_id = p_chat) or (p_kind = 'score' and game_id = p_game)
           or (p_kind = 'like' and post_id = p_post));
    if found then return; end if;
  end if;
  insert into public.notifications(user_id, school_id, kind, actor_id, post_id, chat_id, event_id, group_id, game_id)
  values (p_user, v_school, p_kind, p_actor, p_post, p_chat, p_event, p_group, p_game);
end $$;

create or replace function public.notify_friend_request() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.notify(new.to_id, 'friend_request', new.from_id);
  return null;
end $$;
create trigger friend_requests_notify after insert on public.friend_requests for each row execute function public.notify_friend_request();

create or replace function public.notify_friend_accept() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_other uuid := case when new.user_a = auth.uid() then new.user_b else new.user_a end;
begin
  if auth.uid() is not null then perform public.notify(v_other, 'friend_accept', auth.uid()); end if;
  update public.notifications set read_at = now()
  where kind = 'friend_request' and read_at is null and user_id = auth.uid() and actor_id = v_other;
  return null;
end $$;
create trigger friendships_notify after insert on public.friendships for each row execute function public.notify_friend_accept();

-- @handle mentions, only for people who can see the post.
create or replace function public.notify_mentions(p_body text, p_post uuid, p_actor uuid, p_school uuid, p_friends_only boolean)
returns void language plpgsql security definer set search_path = public as $$
declare h text; u uuid; n int := 0;
begin
  for h in select distinct lower(m[1]) from regexp_matches(coalesce(p_body, ''), '@([A-Za-z0-9_.]{2,30})', 'g') m loop
    exit when n >= 10;
    select id into u from public.profiles where handle = h and school_id = p_school;
    if u is not null and (not p_friends_only or exists (
        select 1 from public.friendships f where (f.user_a = p_actor and f.user_b = u) or (f.user_b = p_actor and f.user_a = u))) then
      perform public.notify(u, 'mention', p_actor, p_post);
      n := n + 1;
    end if;
  end loop;
end $$;

create or replace function public.notify_post() returns trigger
language plpgsql security definer set search_path = public as $$
declare f record;
begin
  perform public.notify_mentions(new.body, new.id, new.author_id, new.school_id, new.audience = 'friends');
  if new.group_id is not null and new.kind = 'announcement' then
    for f in select user_id from public.group_follows where group_id = new.group_id limit 2000 loop
      perform public.notify(f.user_id, 'page_post', new.author_id, new.id, null, null, new.group_id);
    end loop;
  end if;
  return null;
end $$;
create trigger posts_notify after insert on public.posts for each row execute function public.notify_post();

create or replace function public.notify_comment() returns trigger
language plpgsql security definer set search_path = public as $$
declare p public.posts;
begin
  select * into p from public.posts where id = new.post_id;
  perform public.notify(p.author_id, 'reply', new.author_id, p.id);
  perform public.notify_mentions(new.body, p.id, new.author_id, new.school_id, p.audience = 'friends');
  return null;
end $$;
create trigger comments_notify after insert on public.comments for each row execute function public.notify_comment();

create or replace function public.notify_like() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.notify((select author_id from public.posts where id = new.post_id), 'like', new.user_id, new.post_id);
  return null;
end $$;
create trigger likes_notify after insert on public.post_likes for each row execute function public.notify_like();

-- Messages: everyone active in the chat who hasn't muted it. In page chats, only people who have opened it.
create or replace function public.notify_message() returns trigger
language plpgsql security definer set search_path = public as $$
declare m record;
begin
  for m in select cm.user_id from public.chat_members cm
           where cm.chat_id = new.chat_id and cm.user_id <> new.sender_id and cm.status in ('active','request') and not cm.muted loop
    perform public.notify(m.user_id, 'message', new.sender_id, null, new.chat_id);
  end loop;
  return null;
end $$;
create trigger messages_notify after insert on public.messages for each row execute function public.notify_message();

-- Live scores: when a game goes live, its score changes, or it ends.
create or replace function public.notify_score() returns trigger
language plpgsql security definer set search_path = public as $$
declare u record;
begin
  if new.status in ('live','final') and (new.status is distinct from old.status
       or new.our_score is distinct from old.our_score or new.their_score is distinct from old.their_score) then
    for u in select user_id from public.group_follows where group_id = new.team_id
             union select user_id from public.group_members where group_id = new.team_id limit 5000 loop
      perform public.notify(u.user_id, 'score', null, null, null, null, new.team_id, new.id);
    end loop;
  end if;
  return null;
end $$;
create trigger games_notify after update on public.games for each row execute function public.notify_score();

-- Event reminders: about an hour before start, for everyone going or interested.
create or replace function public.send_event_reminders() returns void
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  for r in select e.id, e.group_id, x.user_id from public.events e join public.event_rsvps x on x.event_id = e.id
           where not e.canceled and not e.hidden and e.starts_at > now() + interval '45 minutes' and e.starts_at <= now() + interval '60 minutes'
             and not exists (select 1 from public.notifications n where n.event_id = e.id and n.user_id = x.user_id and n.kind = 'event_reminder') loop
    perform public.notify(r.user_id, 'event_reminder', null, null, null, r.id, r.group_id);
  end loop;
end $$;
select cron.schedule('event-reminders', '*/15 * * * *', $$select public.send_event_reminders()$$);

-- ---------- Push ----------
-- Hands each new notification to the send-push Edge Function. Skipped quietly until the
-- function URL and shared secret are saved in app_config.
create or replace function public.dispatch_push() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_url text; v_secret text;
begin
  select value into v_url from public.app_config where key = 'push_function_url';
  select value into v_secret from public.app_config where key = 'push_secret';
  if v_url is null or v_secret is null then return null; end if;
  if not exists (select 1 from public.push_tokens where user_id = new.user_id) then return null; end if;
  perform net.http_post(url := v_url, body := jsonb_build_object('notification_id', new.id),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', v_secret), timeout_milliseconds := 5000);
  return null;
end $$;
create trigger notifications_push after insert or update of created_at on public.notifications
  for each row execute function public.dispatch_push();

revoke execute on function public.notify(uuid, text, uuid, uuid, uuid, uuid, uuid, uuid), public.notify_friend_request(),
  public.notify_friend_accept(), public.notify_mentions(text, uuid, uuid, uuid, boolean), public.notify_post(),
  public.notify_comment(), public.notify_like(), public.notify_message(), public.notify_score(),
  public.send_event_reminders(), public.dispatch_push() from public, anon, authenticated;
revoke execute on function public.register_push_token(text, text), public.unregister_push_token(text),
  public.unread_notification_count(), public.mark_notifications_read() from public, anon;
grant execute on function public.register_push_token(text, text), public.unregister_push_token(text),
  public.unread_notification_count(), public.mark_notifications_read() to authenticated;
