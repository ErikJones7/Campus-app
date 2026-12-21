-- Phase 3: direct messages, group chats and page chats.
-- Not end-to-end encrypted yet. Every message body sits in one column with a body_format tag, so the
-- Phase 4 security overhaul can switch new messages to an encrypted format without rebuilding chats.
-- Nobody outside a chat can read it: not ambassadors, not the owner. Moderators only ever see a
-- reported message and a few messages around it, through mod_message_context().

alter table public.profiles add column if not exists read_receipts boolean not null default true;
grant update (read_receipts) on public.profiles to authenticated;

create table public.chats (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id),
  kind text not null check (kind in ('direct','group','page')),
  title text check (char_length(title) <= 60),
  group_id uuid references public.groups(id) on delete cascade,
  direct_key text unique,
  enabled boolean not null default true,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  last_message_at timestamptz not null default now(),
  check ((kind = 'page') = (group_id is not null)),
  check ((kind = 'direct') = (direct_key is not null))
);
create unique index chats_one_per_page on public.chats(group_id) where kind = 'page';
create index on public.chats(school_id, last_message_at desc);

create table public.chat_members (
  chat_id uuid not null references public.chats(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  school_id uuid not null references public.schools(id),
  role text not null default 'member' check (role in ('admin','member')),
  status text not null default 'active' check (status in ('active','request','left')),
  last_read_at timestamptz not null default now(),
  seen_at timestamptz,
  muted boolean not null default false,
  joined_at timestamptz not null default now(),
  primary key (chat_id, user_id)
);
create index on public.chat_members(user_id, status);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  chat_id uuid not null references public.chats(id) on delete cascade,
  school_id uuid not null references public.schools(id),
  sender_id uuid references public.profiles(id) on delete set null,
  body text check (char_length(body) <= 2000),
  body_format text not null default 'plain' check (body_format in ('plain')),
  image_paths text[] not null default '{}' check (cardinality(image_paths) <= 10),
  video_path text,
  video_poster_path text,
  file_path text,
  file_name text check (char_length(file_name) <= 120),
  file_size int,
  listing_id uuid,
  flagged boolean not null default false,
  hidden boolean not null default false,
  report_count int not null default 0,
  deleted_at timestamptz,
  created_at timestamptz not null default now()
);
create index on public.messages(chat_id, created_at desc);

-- ---------- Who is in a chat ----------
-- Page chats include everyone on the page's roster; a graduating class chat includes that whole class year.
create or replace function public.in_page_scope(p_group uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_group_member(p_group)
      or exists (select 1 from public.groups g where g.id = p_group and g.kind = 'year' and g.class_year = public.my_class_year())
$$;

create or replace function public.chat_status(p_chat uuid) returns text
language sql stable security definer set search_path = public as $$
  select case
    when c.kind = 'page' then
      case when c.enabled and c.school_id = public.my_school() and public.in_page_scope(c.group_id) then 'active' end
    else (select m.status from public.chat_members m where m.chat_id = c.id and m.user_id = auth.uid() and m.status <> 'left')
  end
  from public.chats c where c.id = p_chat
$$;

create or replace function public.is_chat_member(p_chat uuid) returns boolean
language sql stable as $$ select public.chat_status(p_chat) is not null $$;

create or replace function public.direct_other(p_chat uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select m.user_id from public.chat_members m join public.chats c on c.id = m.chat_id
  where m.chat_id = p_chat and c.kind = 'direct' and m.user_id <> auth.uid() limit 1
$$;

alter table public.chats enable row level security;
alter table public.chat_members enable row level security;
alter table public.messages enable row level security;

create policy chats_read on public.chats for select to authenticated using (public.is_chat_member(id));
create policy chat_members_read on public.chat_members for select to authenticated using (public.is_chat_member(chat_id));
create policy messages_read on public.messages for select to authenticated using (
  public.is_chat_member(chat_id) and not hidden and deleted_at is null
  and (sender_id is null or not public.is_blocked_with(sender_id)));

grant select on public.chats, public.chat_members, public.messages to authenticated;
grant insert (chat_id, body, image_paths, video_path, video_poster_path, file_path, file_name, file_size, listing_id)
  on public.messages to authenticated;
create policy messages_insert on public.messages for insert to authenticated with check (true);

-- ---------- Sending ----------
create or replace function public.prepare_message() returns trigger
language plpgsql security definer set search_path = public as $$
declare v public.profiles; c public.chats; v_status text; v_other uuid; v_prefix text; p text; v_verdict text;
begin
  v := public.require_active_student();
  select * into c from public.chats where id = new.chat_id;
  if c.id is null or c.school_id <> v.school_id then raise exception 'not_found'; end if;
  v_status := public.chat_status(c.id);
  if v_status is null then raise exception 'not_found'; end if;
  if v_status = 'request' then raise exception 'accept_request_first'; end if;
  if c.kind = 'direct' then
    v_other := public.direct_other(c.id);
    if v_other is null or public.is_blocked_with(v_other) then raise exception 'cannot_message'; end if;
    if exists (select 1 from public.chat_members m where m.chat_id = c.id and m.user_id = v_other and m.status = 'left') then
      update public.chat_members set status = 'request' where chat_id = c.id and user_id = v_other;
    end if;
  end if;
  if (select count(*) from public.messages where sender_id = v.id and created_at > now() - interval '1 minute') >= 30 then
    raise exception 'slow_down';
  end if;

  new.sender_id := v.id;
  new.school_id := v.school_id;
  new.body_format := 'plain';
  new.created_at := now();
  new.hidden := false; new.report_count := 0; new.deleted_at := null;
  new.body := nullif(trim(coalesce(new.body, '')), '');
  if new.body is null and cardinality(coalesce(new.image_paths, '{}')) = 0 and new.video_path is null and new.file_path is null then
    raise exception 'empty_message';
  end if;

  -- Media must be the sender's own upload in this chat's folder.
  v_prefix := '^' || c.id::text || '/' || v.id::text || '/[A-Za-z0-9._-]+$';
  foreach p in array coalesce(new.image_paths, '{}') loop
    if p !~ v_prefix then raise exception 'bad_media_path'; end if;
  end loop;
  if new.video_path is not null and (new.video_path !~ v_prefix or (new.video_poster_path is not null and new.video_poster_path !~ v_prefix)) then
    raise exception 'bad_media_path';
  end if;
  if new.video_path is null then new.video_poster_path := null; end if;
  if new.file_path is not null then
    if new.file_path !~ v_prefix then raise exception 'bad_media_path'; end if;
    if new.file_size is null or new.file_size > 10485760 then raise exception 'file_too_big'; end if;
  else
    new.file_name := null; new.file_size := null;
  end if;
  if new.listing_id is not null and not exists (select 1 from public.listings l where l.id = new.listing_id and l.school_id = v.school_id) then
    new.listing_id := null;
  end if;

  v_verdict := public.check_text(new.body);
  if v_verdict = 'block' then raise exception 'content_blocked'; end if;
  new.flagged := coalesce(v_verdict = 'flag', false);
  return new;
end $$;

create or replace function public.after_message() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.chats set last_message_at = new.created_at where id = new.chat_id;
  update public.chat_members set last_read_at = new.created_at,
    seen_at = case when (select read_receipts from public.profiles where id = new.sender_id) then new.created_at else seen_at end
  where chat_id = new.chat_id and user_id = new.sender_id;
  return null;
end $$;

-- Senders can take back their own message (it disappears for everyone).
create or replace function public.unsend_message(p_message uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.messages set deleted_at = now(), body = null, image_paths = '{}', video_path = null,
    video_poster_path = null, file_path = null, file_name = null
  where id = p_message and sender_id = auth.uid() and deleted_at is null;
  if not found then raise exception 'not_found'; end if;
end $$;

-- ---------- Starting chats ----------
-- Friends land straight in each other's inbox. Anyone else at the school lands in Message requests,
-- except a buyer writing to a seller about one of the seller's own listings.
create or replace function public.start_direct_chat(p_user uuid, p_listing uuid default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare v public.profiles; o public.profiles; v_key text; v_chat uuid; v_status text;
begin
  v := public.require_active_student();
  select * into o from public.profiles where id = p_user;
  if o.id is null or o.id = v.id or o.school_id <> v.school_id or o.banned_at is not null or not o.onboarded then
    raise exception 'not_found';
  end if;
  if public.is_blocked_with(o.id) then raise exception 'cannot_message'; end if;
  v_key := least(v.id, o.id)::text || ':' || greatest(v.id, o.id)::text;
  select id into v_chat from public.chats where direct_key = v_key;
  v_status := case when o.id in (select public.my_friend_ids()) then 'active'
                   when p_listing is not null and exists (select 1 from public.listings l where l.id = p_listing and l.seller_id = o.id) then 'active'
                   else 'request' end;
  if v_chat is null then
    insert into public.chats(school_id, kind, direct_key, created_by) values (v.school_id, 'direct', v_key, v.id)
    returning id into v_chat;
    insert into public.chat_members(chat_id, user_id, school_id, status) values
      (v_chat, v.id, v.school_id, 'active'), (v_chat, o.id, v.school_id, v_status);
  else
    update public.chat_members set status = 'active' where chat_id = v_chat and user_id = v.id;
    update public.chat_members set status = 'active'
      where chat_id = v_chat and user_id = o.id and status = 'request' and v_status = 'active';
  end if;
  return v_chat;
end $$;

create or replace function public.create_group_chat(p_title text, p_members uuid[]) returns uuid
language plpgsql security definer set search_path = public as $$
declare v public.profiles; v_chat uuid; u uuid; v_friends uuid[];
begin
  v := public.require_active_student();
  p_title := nullif(trim(coalesce(p_title, '')), '');
  if public.check_text(p_title) = 'block' then raise exception 'content_blocked'; end if;
  if coalesce(cardinality(p_members), 0) < 1 or cardinality(p_members) > 49 then raise exception 'bad_member_count'; end if;
  select array_agg(f) into v_friends from public.my_friend_ids() f;
  insert into public.chats(school_id, kind, title, created_by) values (v.school_id, 'group', p_title, v.id) returning id into v_chat;
  insert into public.chat_members(chat_id, user_id, school_id, role) values (v_chat, v.id, v.school_id, 'admin');
  foreach u in array p_members loop
    if u <> v.id and exists (select 1 from public.profiles p where p.id = u and p.school_id = v.school_id and p.banned_at is null and p.onboarded)
       and not public.is_blocked_with(u) then
      insert into public.chat_members(chat_id, user_id, school_id, status)
      values (v_chat, u, v.school_id, case when u = any(coalesce(v_friends, '{}')) then 'active' else 'request' end)
      on conflict do nothing;
    end if;
  end loop;
  if (select count(*) from public.chat_members where chat_id = v_chat) < 2 then raise exception 'bad_member_count'; end if;
  return v_chat;
end $$;

create or replace function public.add_chat_members(p_chat uuid, p_members uuid[]) returns void
language plpgsql security definer set search_path = public as $$
declare v public.profiles; c public.chats; u uuid; v_friends uuid[];
begin
  v := public.require_active_student();
  select * into c from public.chats where id = p_chat;
  if c.id is null or c.kind <> 'group' or public.chat_status(c.id) is distinct from 'active' then raise exception 'not_found'; end if;
  select array_agg(f) into v_friends from public.my_friend_ids() f;
  foreach u in array coalesce(p_members, '{}') loop
    if exists (select 1 from public.profiles p where p.id = u and p.school_id = v.school_id and p.banned_at is null and p.onboarded)
       and not public.is_blocked_with(u) then
      insert into public.chat_members(chat_id, user_id, school_id, status)
      values (c.id, u, v.school_id, case when u = any(coalesce(v_friends, '{}')) then 'active' else 'request' end)
      on conflict (chat_id, user_id) do update set status = case when chat_members.status = 'left' then excluded.status else chat_members.status end;
    end if;
  end loop;
  if (select count(*) from public.chat_members where chat_id = c.id and status <> 'left') > 50 then raise exception 'chat_full'; end if;
end $$;

create or replace function public.rename_group_chat(p_chat uuid, p_title text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require_active_student();
  if public.chat_status(p_chat) is distinct from 'active' then raise exception 'not_found'; end if;
  p_title := nullif(trim(coalesce(p_title, '')), '');
  if public.check_text(p_title) = 'block' then raise exception 'content_blocked'; end if;
  update public.chats set title = p_title where id = p_chat and kind = 'group';
end $$;

create or replace function public.respond_chat_request(p_chat uuid, p_accept boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.chat_members set status = case when p_accept then 'active' else 'left' end, last_read_at = now()
  where chat_id = p_chat and user_id = auth.uid() and status = 'request';
  if not found then raise exception 'not_found'; end if;
end $$;

create or replace function public.leave_chat(p_chat uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.chat_members set status = 'left' where chat_id = p_chat and user_id = auth.uid();
  if not found then raise exception 'not_found'; end if;
end $$;

create or replace function public.mute_chat(p_chat uuid, p_muted boolean) returns void
language plpgsql security definer set search_path = public as $$
declare c public.chats;
begin
  select * into c from public.chats where id = p_chat;
  if c.id is null or not public.is_chat_member(c.id) then raise exception 'not_found'; end if;
  insert into public.chat_members(chat_id, user_id, school_id, muted)
  values (c.id, auth.uid(), c.school_id, p_muted)
  on conflict (chat_id, user_id) do update set muted = p_muted;
end $$;

-- Read pointer for unread counts. "Seen" is only shared when the reader has read receipts on.
create or replace function public.mark_chat_read(p_chat uuid) returns void
language plpgsql security definer set search_path = public as $$
declare c public.chats; v_receipts boolean;
begin
  select * into c from public.chats where id = p_chat;
  if c.id is null or not public.is_chat_member(c.id) then raise exception 'not_found'; end if;
  select read_receipts into v_receipts from public.profiles where id = auth.uid();
  insert into public.chat_members(chat_id, user_id, school_id, last_read_at, seen_at)
  values (c.id, auth.uid(), c.school_id, now(), case when v_receipts then now() end)
  on conflict (chat_id, user_id) do update set last_read_at = now(),
    seen_at = case when v_receipts then now() else null end;
  update public.notifications set read_at = now() where user_id = auth.uid() and chat_id = c.id and read_at is null;
end $$;

-- Page chats: a leader switches the group chat on or off for their club, team or class page.
create or replace function public.set_page_chat(p_group uuid, p_on boolean) returns uuid
language plpgsql security definer set search_path = public as $$
declare g public.groups; v_chat uuid;
begin
  perform public.require_active_student();
  select * into g from public.groups where id = p_group;
  if g.id is null or g.merged_into is not null or not public.can_manage_group(g.id) then raise exception 'not_allowed'; end if;
  insert into public.chats(school_id, kind, group_id, enabled, created_by)
  values (g.school_id, 'page', g.id, p_on, auth.uid())
  on conflict (group_id) where kind = 'page' do update set enabled = p_on
  returning id into v_chat;
  return v_chat;
end $$;

-- Inbox: one row per chat with the latest message, unread count and the other person for direct chats.
create or replace function public.my_chats(p_status text default 'active')
returns table (chat_id uuid, kind text, title text, group_id uuid, group_name text, group_avatar text,
  other_id uuid, other_name text, other_handle text, other_avatar text, member_count int,
  last_message_at timestamptz, last_body text, last_sender uuid, last_kind text, unread int, muted boolean)
language sql stable security definer set search_path = public as $$
  with mine as (
    select c.*, coalesce(m.status, 'active') as my_status, coalesce(m.last_read_at, '-infinity'::timestamptz) as my_read, coalesce(m.muted, false) as my_muted
    from public.chats c
    left join public.chat_members m on m.chat_id = c.id and m.user_id = auth.uid()
    where c.school_id = public.my_school()
      and ((c.kind <> 'page' and m.status in ('active','request'))
        or (c.kind = 'page' and c.enabled and public.in_page_scope(c.group_id)))
  )
  select c.id, c.kind, c.title, c.group_id, g.name, g.avatar_path,
    o.id, o.display_name, o.handle, o.avatar_path,
    case when c.kind = 'page' and g.kind = 'year' then (select count(*)::int from public.profiles y where y.school_id = c.school_id and y.class_year = g.class_year and y.banned_at is null)
         when c.kind = 'page' then g.member_count else (select count(*)::int from public.chat_members x where x.chat_id = c.id and x.status <> 'left') end,
    c.last_message_at, lm.body, lm.sender_id,
    case when lm.id is null then null when lm.deleted_at is not null then 'unsent' when lm.body is not null then 'text'
         when cardinality(lm.image_paths) > 0 then 'photo' when lm.video_path is not null then 'video' else 'file' end,
    (select count(*)::int from public.messages x where x.chat_id = c.id and x.created_at > c.my_read
       and x.sender_id is distinct from auth.uid() and not x.hidden and x.deleted_at is null
       and (x.sender_id is null or not public.is_blocked_with(x.sender_id))),
    c.my_muted
  from mine c
  left join public.groups g on g.id = c.group_id
  left join public.profiles o on c.kind = 'direct' and o.id = public.direct_other(c.id)
  left join lateral (select * from public.messages x where x.chat_id = c.id and not x.hidden
       and (x.sender_id is null or not public.is_blocked_with(x.sender_id)) order by x.created_at desc limit 1) lm on true
  where c.my_status = p_status
    and (c.kind <> 'direct' or (o.id is not null and not public.is_blocked_with(o.id)))
    and (c.kind = 'page' or c.kind = 'group' or lm.id is not null or c.created_by = auth.uid())
  order by c.last_message_at desc
  limit 200
$$;

create or replace function public.unread_chat_count() returns int
language sql stable security definer set search_path = public as $$
  select coalesce(sum(case when unread > 0 then 1 else 0 end), 0)::int from public.my_chats('active') where not muted
$$;

-- ---------- Reporting ----------
alter table public.reports drop constraint if exists reports_target_type_check;
alter table public.reports add constraint reports_target_type_check
  check (target_type in ('post','comment','suggestion','profile','group','honor','story','message','listing','event'));

-- Moderators see only the reported message and up to 5 messages on each side of it.
create or replace function public.mod_message_context(p_message uuid)
returns table (id uuid, sender_id uuid, sender_name text, body text, has_media boolean, created_at timestamptz, is_reported boolean)
language plpgsql stable security definer set search_path = public as $$
declare m public.messages;
begin
  select * into m from public.messages where messages.id = p_message;
  if m.id is null or not public.can_moderate_school(m.school_id) then raise exception 'not_allowed'; end if;
  if not exists (select 1 from public.reports r where r.target_type = 'message' and r.target_id = m.id) then raise exception 'not_allowed'; end if;
  perform public.log_action('view_reported_message', 'message', m.id, m.school_id);
  return query
    select x.id, x.sender_id, p.display_name, x.body,
      (cardinality(x.image_paths) > 0 or x.video_path is not null or x.file_path is not null), x.created_at, x.id = m.id
    from (
      (select * from public.messages y where y.chat_id = m.chat_id and y.created_at < m.created_at order by y.created_at desc limit 5)
      union all (select * from public.messages y where y.id = m.id)
      union all (select * from public.messages y where y.chat_id = m.chat_id and y.created_at > m.created_at order by y.created_at limit 5)
    ) x left join public.profiles p on p.id = x.sender_id
    order by x.created_at;
end $$;

-- ---------- Storage for chat photos, videos and files: readable only by chat members ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('chat-media', 'chat-media', false, 52428800, array[
  'image/jpeg','image/png','image/webp','image/heic','video/mp4','video/quicktime','video/webm',
  'application/pdf','text/plain','application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-powerpoint','application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'])
on conflict (id) do nothing;

create or replace function public.chat_folder_ok(p_name text, p_write boolean) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare v_chat uuid; v_parts text[] := storage.foldername(p_name);
begin
  begin v_chat := v_parts[1]::uuid; exception when others then return false; end;
  if p_write then
    return public.chat_status(v_chat) = 'active' and v_parts[2] = auth.uid()::text;
  end if;
  return public.is_chat_member(v_chat);
end $$;

create policy chat_media_read on storage.objects for select to authenticated using (
  bucket_id = 'chat-media' and public.chat_folder_ok(name, false));
create policy chat_media_write on storage.objects for insert to authenticated with check (
  bucket_id = 'chat-media' and public.chat_folder_ok(name, true));
create policy chat_media_delete on storage.objects for delete to authenticated using (
  bucket_id = 'chat-media' and (storage.foldername(name))[2] = auth.uid()::text);

-- ---------- Realtime: new messages, and private typing channels ----------
alter publication supabase_realtime add table public.messages;
alter publication supabase_realtime add table public.chat_members;

-- Typing indicators use private Realtime channels named chat:<id>; only members may join.
create policy chat_typing_read on realtime.messages for select to authenticated using (
  realtime.topic() like 'chat:%' and public.is_chat_member(nullif(split_part(realtime.topic(), ':', 2), '')::uuid));
create policy chat_typing_write on realtime.messages for insert to authenticated with check (
  realtime.topic() like 'chat:%' and public.chat_status(nullif(split_part(realtime.topic(), ':', 2), '')::uuid) = 'active');

-- ---------- Triggers and function access ----------
create trigger messages_prepare before insert on public.messages for each row execute function public.prepare_message();
create trigger messages_after after insert on public.messages for each row execute function public.after_message();

revoke execute on function public.prepare_message(), public.after_message() from public, anon, authenticated;
revoke execute on function public.chat_folder_ok(text, boolean) from public, anon;
revoke execute on function public.mod_message_context(uuid), public.start_direct_chat(uuid, uuid), public.create_group_chat(text, uuid[]),
  public.add_chat_members(uuid, uuid[]), public.rename_group_chat(uuid, text), public.respond_chat_request(uuid, boolean),
  public.leave_chat(uuid), public.mute_chat(uuid, boolean), public.mark_chat_read(uuid), public.set_page_chat(uuid, boolean),
  public.my_chats(text), public.unread_chat_count(), public.unsend_message(uuid),
  public.chat_status(uuid), public.is_chat_member(uuid), public.direct_other(uuid), public.in_page_scope(uuid) from public, anon;
grant execute on function public.mod_message_context(uuid), public.start_direct_chat(uuid, uuid), public.create_group_chat(text, uuid[]),
  public.add_chat_members(uuid, uuid[]), public.rename_group_chat(uuid, text), public.respond_chat_request(uuid, boolean),
  public.leave_chat(uuid), public.mute_chat(uuid, boolean), public.mark_chat_read(uuid), public.set_page_chat(uuid, boolean),
  public.my_chats(text), public.unread_chat_count(), public.unsend_message(uuid),
  public.chat_status(uuid), public.is_chat_member(uuid), public.direct_other(uuid), public.in_page_scope(uuid) to authenticated;
