-- Supabase gives every new table full privileges to the app's roles by default. Row security still
-- applies, but these tables now get exactly the column rights the app needs and nothing else,
-- so a seller can't set their own boost, an organizer can't edit RSVP counts, and so on.
revoke all on public.chats, public.chat_members, public.messages, public.listings, public.event_rsvps,
  public.tickets, public.notifications, public.notification_settings, public.push_tokens, public.app_config
  from anon, authenticated;

grant select on public.chats, public.chat_members, public.messages, public.event_rsvps, public.tickets, public.push_tokens to authenticated;
grant insert (chat_id, body, image_paths, video_path, video_poster_path, file_path, file_name, file_size, listing_id)
  on public.messages to authenticated;

grant select, delete on public.listings to authenticated;
grant insert (seller_id, title, description, category, price_cents, condition, pickup, class_group_id, image_paths) on public.listings to authenticated;
grant update (title, description, category, price_cents, condition, pickup, class_group_id, image_paths, status) on public.listings to authenticated;

grant select, delete on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;
grant select, insert, update on public.notification_settings to authenticated;

-- Events existed before; drop the table-wide rights here too and keep only the column grants.
revoke truncate, references, trigger on public.events from anon, authenticated;
revoke all on public.events from anon;

-- Message times use the real clock, so messages sent in the same moment still sort in order.
create or replace function public.message_clock() returns trigger
language plpgsql as $$ begin new.created_at := clock_timestamp(); return new; end $$;
drop trigger if exists messages_zclock on public.messages;
create trigger messages_zclock before insert on public.messages for each row execute function public.message_clock();
revoke execute on function public.message_clock() from public, anon, authenticated;

create or replace function public.mark_chat_read(p_chat uuid) returns void
language plpgsql security definer set search_path = public as $$
declare c public.chats; v_receipts boolean; t timestamptz := clock_timestamp();
begin
  select * into c from public.chats where id = p_chat;
  if c.id is null or not public.is_chat_member(c.id) then raise exception 'not_found'; end if;
  select read_receipts into v_receipts from public.profiles where id = auth.uid();
  insert into public.chat_members(chat_id, user_id, school_id, last_read_at, seen_at)
  values (c.id, auth.uid(), c.school_id, t, case when v_receipts then t end)
  on conflict (chat_id, user_id) do update set last_read_at = t,
    seen_at = case when v_receipts then t else null end;
  update public.notifications set read_at = t where user_id = auth.uid() and chat_id = c.id and read_at is null;
end $$;
