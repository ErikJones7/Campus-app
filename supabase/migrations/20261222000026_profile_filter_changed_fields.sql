-- Only filter profile text that is actually changing, so a moderator fixing someone's
-- class year (or the person changing their photo) isn't blocked by older text.
-- @handles are now filtered too.
create or replace function public.guard_profile_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.class_year is not null and new.class_year is distinct from old.class_year
     and coalesce(current_setting('app.allow_year_change', true), '') <> 'on' then
    raise exception 'class_year_locked';
  end if;
  if new.pinned_post_id is not null and new.pinned_post_id is distinct from old.pinned_post_id
     and not exists (select 1 from public.posts where id = new.pinned_post_id and author_id = new.id and group_id is null) then
    raise exception 'bad_pinned_post';
  end if;
  if new.banner_path is distinct from old.banner_path and new.banner_path is not null
     and new.banner_path not like new.school_id::text || '/' || new.id::text || '/%' then
    raise exception 'bad_image';
  end if;
  if public.check_text(concat_ws(' ',
       case when new.display_name is distinct from old.display_name then new.display_name end,
       case when new.bio is distinct from old.bio then new.bio end,
       case when new.major is distinct from old.major then new.major end,
       case when new.hometown is distinct from old.hometown then new.hometown end,
       case when new.pronouns is distinct from old.pronouns then new.pronouns end,
       case when new.handle is distinct from old.handle then replace(replace(new.handle, '_', ' '), '.', ' ') end)) = 'block' then
    raise exception 'content_blocked';
  end if;
  return new;
end $$;
revoke execute on function public.guard_profile_update() from public, anon, authenticated;
