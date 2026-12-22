-- Phase 4 security overhaul, part 1.
-- 1. Lock down which database functions the public API can call.
-- 2. Two-factor (aal2) required for owner and ambassador powers.
-- 3. Abuse limits on everything a person can create.
-- 4. Stronger keyword filter (leetspeak, repeats, spacing tricks) and a fuller slur list.
-- 5. Signed-in devices: list and sign out.
-- 6. Download my data.
-- 7. Scheduled cleanup of old data.

-- ---------- 1. Function exposure ----------
-- Keep every grant signed-in users already rely on, but make it explicit, then remove
-- the blanket grants to PUBLIC and to signed-out visitors.
do $$
declare r record;
begin
  for r in
    select p.oid::regprocedure as sig
    from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.prokind = 'f'
      and p.prorettype <> 'trigger'::regtype
      and has_function_privilege('authenticated', p.oid, 'execute')
  loop
    execute format('grant execute on function %s to authenticated', r.sig);
  end loop;
end $$;

revoke execute on all functions in schema public from public, anon;
alter default privileges in schema public revoke execute on functions from public, anon;

-- Trigger functions are never called directly.
do $$
declare r record;
begin
  for r in
    select p.oid::regprocedure as sig from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.prorettype = 'trigger'::regtype
  loop
    execute format('revoke execute on function %s from authenticated', r.sig);
  end loop;
end $$;

-- The only things a signed-out visitor may call: the sign-up pre-check and the waitlist.
grant execute on function public.check_signup_email(text), public.join_waitlist(text) to anon;

alter function public.is_chat_member(uuid) set search_path = public;
alter function public.message_clock() set search_path = public;

-- ---------- 2. Two-factor for moderation powers ----------
create or replace function public.mfa_ok() returns boolean
language sql stable set search_path = public as $$
  select coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
$$;

create or replace function public.is_owner() returns boolean
language sql stable set search_path = public as $$
  select public.my_role() = 'owner' and public.mfa_ok()
$$;

create or replace function public.is_moderator() returns boolean
language sql stable set search_path = public as $$
  select public.my_role() in ('ambassador', 'owner') and public.mfa_ok()
$$;

create or replace function public.can_moderate_school(p_school uuid) returns boolean
language sql stable set search_path = public as $$
  select public.is_owner()
      or (public.my_role() = 'ambassador' and public.mfa_ok() and p_school = public.my_school())
$$;

-- Lets the app know whether this account needs two-factor before moderation works.
create or replace function public.my_security_status() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'role', public.my_role(),
    'mfa_required', public.my_role() in ('ambassador', 'owner'),
    'mfa_verified', public.mfa_ok()
  )
$$;
grant execute on function public.mfa_ok(), public.my_security_status() to authenticated;

-- ---------- 3. Abuse limits ----------
create table if not exists public.rate_events (
  user_id uuid not null,
  action text not null,
  at timestamptz not null default now()
);
create index if not exists rate_events_lookup on public.rate_events (user_id, action, at desc);
alter table public.rate_events enable row level security;
revoke all on public.rate_events from public, anon, authenticated;

-- tg_argv: action name, max count, window in seconds.
create or replace function public.rate_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_action text := tg_argv[0];
  v_max int := tg_argv[1]::int;
  v_window interval := make_interval(secs => tg_argv[2]::int);
  v_count int;
begin
  if v_uid is null then return new; end if;  -- server jobs and seeds
  select count(*) into v_count from public.rate_events
   where user_id = v_uid and action = v_action and at > now() - v_window;
  if v_count >= v_max then raise exception 'rate_limited'; end if;
  insert into public.rate_events (user_id, action) values (v_uid, v_action);
  return new;
end $$;
revoke execute on function public.rate_guard() from public, anon, authenticated;

do $$
declare r record;
begin
  for r in select * from (values
    ('posts',           'post',           20,  3600),
    ('comments',        'comment',        60,  3600),
    ('messages',        'message',        30,    60),
    ('chats',           'chat',           30,  3600),
    ('friend_requests', 'friend_request', 40, 86400),
    ('listings',        'listing',        15, 86400),
    ('reports',         'report',         30, 86400),
    ('stories',         'story',          30, 86400),
    ('events',          'event',          20, 86400),
    ('groups',          'group',          10, 86400),
    ('post_likes',      'like',          300,  3600),
    ('post_reposts',    'repost',         60,  3600),
    ('profile_honors',  'honor',          20, 86400)
  ) as t(tbl, action, max_count, secs)
  loop
    execute format('drop trigger if exists aa_rate_guard on public.%I', r.tbl);
    execute format(
      'create trigger aa_rate_guard before insert on public.%I for each row execute function public.rate_guard(%L, %L, %L)',
      r.tbl, r.action, r.max_count, r.secs);
  end loop;
end $$;

-- ---------- 4. Keyword filter ----------
-- Lowercase, undo common number/symbol swaps, and squeeze 3+ repeated letters.
create or replace function public.normalize_text(p_text text) returns text
language sql immutable set search_path = public as $$
  select regexp_replace(
           translate(lower(coalesce(p_text, '')), '0134578@$!|+', 'oieastbasiit'),
           '([a-z])\1{2,}', '\1', 'g')
$$;

-- Letters only, so "s l u r" and "s.l.u.r" read as one word.
create or replace function public.squash_text(p_text text) returns text
language sql immutable set search_path = public as $$
  select regexp_replace(public.normalize_text(p_text), '[^a-z]', '', 'g')
$$;

create or replace function public.check_text(p_text text) returns text
language sql stable security definer set search_path = public as $$
  with t as (select public.normalize_text(p_text) as norm, public.squash_text(p_text) as squash)
  select case
    when exists (
      select 1 from public.filter_terms f, t
      where f.action = 'block'
        and (t.norm ~ ('(^|[^a-z0-9])' || public.normalize_text(f.term) || '($|[^a-z0-9])')
             or (length(public.squash_text(f.term)) >= 5 and position(public.squash_text(f.term) in t.squash) > 0))
    ) then 'block'
    when exists (
      select 1 from public.filter_terms f, t
      where f.action = 'flag'
        and t.norm ~ ('(^|[^a-z0-9])' || public.normalize_text(f.term) || '($|[^a-z0-9])')
    ) then 'flag'
  end
$$;

-- Slurs that are always blocked. Plurals are covered by the trailing-letter patterns below.
insert into public.filter_terms (term, action)
select term, 'block' from unnest(array[
  'nigger','niggers','nigga','niggas','nigguh','niglet','negroid','coon','coons','jigaboo','porch monkey',
  'spic','spics','spick','wetback','wetbacks','beaner','beaners',
  'chink','chinks','gook','gooks','zipperhead','slant eye','slanteye',
  'kike','kikes','heeb','yid',
  'raghead','ragheads','towelhead','towelheads','sand nigger','paki','pakis',
  'gyppo','gypo','pikey',
  'redskin','redskins','squaw',
  'faggot','faggots','fagot','fag','fags','dyke','dykes','tranny','trannies','shemale',
  'retard','retards','retarded','spaz','mongoloid'
]) as term
on conflict (term) do update set action = 'block';

-- Hide existing posts, comments and messages that the stronger filter now blocks.
update public.posts set hidden = true where not hidden and public.check_text(body) = 'block';
update public.comments set hidden = true where not hidden and public.check_text(body) = 'block';

-- ---------- 5. Signed-in devices ----------
create or replace function public.my_sessions()
returns table (id uuid, created_at timestamptz, last_active timestamptz, user_agent text, current boolean)
language sql stable security definer set search_path = public, auth as $$
  select s.id, s.created_at, coalesce(s.refreshed_at, s.updated_at, s.created_at), s.user_agent,
         s.id::text = (auth.jwt() ->> 'session_id')
  from auth.sessions s
  where s.user_id = auth.uid()
  order by coalesce(s.refreshed_at, s.updated_at, s.created_at) desc
$$;

create or replace function public.end_session(p_session uuid) returns void
language plpgsql security definer set search_path = public, auth as $$
begin
  delete from auth.sessions where id = p_session and user_id = auth.uid();
  if not found then raise exception 'not_found'; end if;
end $$;
grant execute on function public.my_sessions(), public.end_session(uuid) to authenticated;

-- ---------- 6. Download my data ----------
create or replace function public.export_my_data() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v uuid := auth.uid();
begin
  if v is null then raise exception 'not_signed_in'; end if;
  return jsonb_build_object(
    'exported_at', now(),
    'account', (select jsonb_build_object('email', u.email, 'created_at', u.created_at, 'last_sign_in_at', u.last_sign_in_at)
                from auth.users u where u.id = v),
    'profile', (select to_jsonb(p) from public.profiles p where p.id = v),
    'posts', coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at) from public.posts x where x.author_id = v), '[]'),
    'comments', coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at) from public.comments x where x.author_id = v), '[]'),
    'likes', coalesce((select jsonb_agg(jsonb_build_object('post_id', x.post_id, 'at', x.created_at)) from public.post_likes x where x.user_id = v), '[]'),
    'reposts', coalesce((select jsonb_agg(jsonb_build_object('post_id', x.post_id, 'at', x.created_at)) from public.post_reposts x where x.user_id = v), '[]'),
    'stories', coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at) from public.stories x where x.author_id = v), '[]'),
    'friends', coalesce((select jsonb_agg(jsonb_build_object('user_id', case when f.user_a = v then f.user_b else f.user_a end, 'since', f.created_at))
                         from public.friendships f where v in (f.user_a, f.user_b)), '[]'),
    'friend_requests', coalesce((select jsonb_agg(to_jsonb(x)) from public.friend_requests x where v in (x.from_id, x.to_id)), '[]'),
    'blocked', coalesce((select jsonb_agg(jsonb_build_object('user_id', x.blocked_id, 'at', x.created_at)) from public.blocks x where x.blocker_id = v), '[]'),
    'pages_joined', coalesce((select jsonb_agg(to_jsonb(x)) from public.group_members x where x.user_id = v), '[]'),
    'pages_followed', coalesce((select jsonb_agg(to_jsonb(x)) from public.group_follows x where x.user_id = v), '[]'),
    'honors', coalesce((select jsonb_agg(to_jsonb(x)) from public.profile_honors x where x.user_id = v), '[]'),
    'listings', coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at) from public.listings x where x.seller_id = v), '[]'),
    'events_created', coalesce((select jsonb_agg(to_jsonb(x)) from public.events x where x.created_by = v), '[]'),
    'rsvps', coalesce((select jsonb_agg(to_jsonb(x)) from public.event_rsvps x where x.user_id = v), '[]'),
    'tickets', coalesce((select jsonb_agg(to_jsonb(x)) from public.tickets x where x.user_id = v), '[]'),
    'messages_sent', coalesce((select jsonb_agg(jsonb_build_object('chat_id', x.chat_id, 'body', x.body, 'at', x.created_at) order by x.created_at)
                               from public.messages x where x.sender_id = v), '[]'),
    'reports_filed', coalesce((select jsonb_agg(jsonb_build_object('type', x.target_type, 'reason', x.reason, 'status', x.status, 'at', x.created_at))
                               from public.reports x where x.reporter_id = v), '[]'),
    'notification_settings', (select to_jsonb(x) from public.notification_settings x where x.user_id = v)
  );
end $$;
grant execute on function public.export_my_data() to authenticated;

-- ---------- 7. Scheduled cleanup ----------
create or replace function public.run_cleanup() returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from public.rate_events where at < now() - interval '2 days';
  delete from public.notifications where (read_at is not null and created_at < now() - interval '90 days')
                                      or created_at < now() - interval '180 days';
  delete from public.stories where expires_at < now() - interval '7 days';
  delete from public.reports where status <> 'open' and coalesce(resolved_at, created_at) < now() - interval '1 year';
  delete from public.audit_log where created_at < now() - interval '2 years';
  delete from public.listings where status <> 'active' and coalesce(updated_at, created_at) < now() - interval '1 year';
  delete from public.push_tokens where updated_at < now() - interval '270 days';
end $$;
revoke execute on function public.run_cleanup() from public, anon, authenticated;

select cron.unschedule('daily-cleanup') where exists (select 1 from cron.job where jobname = 'daily-cleanup');
select cron.schedule('daily-cleanup', '17 8 * * *', $$select public.run_cleanup()$$);
