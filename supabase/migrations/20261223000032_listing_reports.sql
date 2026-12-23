-- The seller's own checks (photo folder, account in good standing) ran on every change to a listing,
-- so reporting, taking down or ban-hiding one with a photo failed. Run them only when the listing itself is edited.
drop trigger if exists listings_prepare on public.listings;
create trigger listings_prepare before insert or update of seller_id, school_id, title, description, category, condition,
  price_cents, pickup, class_group_id, image_paths, status, expires_at
  on public.listings for each row execute function public.prepare_listing();

-- Something its author has already deleted leaves the queue, instead of showing as "No text" by a "Deleted account".
create or replace function public.mod_report_queue()
returns table(target_type text, target_id uuid, school_id uuid, report_count bigint, reasons text[], details text[],
  last_reported timestamptz, preview text, author_id uuid, author_name text, hidden boolean, anonymous boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_moderator() then raise exception 'not_allowed'; end if;
  return query
  with r as (
    select r.target_type, r.target_id, r.school_id, count(*) as n, array_agg(distinct r.reason) as reasons,
           array_remove(array_agg(r.details), null) as details, max(r.created_at) as last_at
    from public.reports r
    where r.status = 'open' and (public.is_owner()
        or (r.school_id = public.my_school() and public.content_author(r.target_type, r.target_id) is distinct from auth.uid()))
      and (r.target_type not in ('post','comment','story','message','listing')
           or public.content_author(r.target_type, r.target_id) is not null)
    group by r.target_type, r.target_id, r.school_id
  )
  select r.target_type, r.target_id, r.school_id, r.n, r.reasons, r.details, r.last_at,
    case r.target_type
      when 'post' then (select left(po.body, 280) from public.posts po where po.id = r.target_id)
      when 'comment' then (select left(c.body, 280) from public.comments c where c.id = r.target_id)
      when 'suggestion' then (select left(s.title || ' - ' || s.body, 280) from public.suggestions s where s.id = r.target_id)
      when 'profile' then (select coalesce(pr.bio, '') from public.profiles pr where pr.id = r.target_id)
      when 'group' then (select left(g.name || ' - ' || g.description, 280) from public.groups g where g.id = r.target_id)
      when 'honor' then (select h.title from public.profile_honors h where h.id = r.target_id)
      when 'story' then (select 'Photo story' || coalesce(': ' || st.caption, '') from public.stories st where st.id = r.target_id)
      when 'message' then (select left(coalesce(m.body, case when m.video_path is not null then '[video]'
                             when cardinality(m.image_paths) > 0 then '[photo]' when m.file_path is not null then '[file]' else '' end), 280)
                           from public.messages m where m.id = r.target_id)
      when 'listing' then (select left(l.title || ' - ' || l.description, 280) from public.listings l where l.id = r.target_id)
      when 'event' then (select left(e.title || coalesce(' - ' || e.description, ''), 280) from public.events e where e.id = r.target_id)
    end,
    case r.target_type
      when 'post' then (select po.author_id from public.posts po where po.id = r.target_id)
      when 'comment' then (select c.author_id from public.comments c where c.id = r.target_id)
      when 'suggestion' then (select s.author_id from public.suggestions s where s.id = r.target_id)
      when 'profile' then r.target_id
      when 'group' then (select g.created_by from public.groups g where g.id = r.target_id)
      when 'honor' then (select h.user_id from public.profile_honors h where h.id = r.target_id)
      when 'story' then (select st.author_id from public.stories st where st.id = r.target_id)
      when 'message' then (select m.sender_id from public.messages m where m.id = r.target_id)
      when 'listing' then (select l.seller_id from public.listings l where l.id = r.target_id)
      when 'event' then (select e.created_by from public.events e where e.id = r.target_id)
    end,
    null::text,
    case r.target_type
      when 'post' then (select po.hidden from public.posts po where po.id = r.target_id)
      when 'comment' then (select c.hidden from public.comments c where c.id = r.target_id)
      when 'suggestion' then (select s.hidden from public.suggestions s where s.id = r.target_id)
      when 'group' then (select g.hidden from public.groups g where g.id = r.target_id)
      when 'story' then (select st.hidden from public.stories st where st.id = r.target_id)
      when 'message' then (select m.hidden from public.messages m where m.id = r.target_id)
      when 'listing' then (select l.hidden from public.listings l where l.id = r.target_id)
      when 'event' then (select e.hidden from public.events e where e.id = r.target_id)
      else false
    end,
    coalesce((select s.anonymous from public.suggestions s where r.target_type = 'suggestion' and s.id = r.target_id), false)
  from r
  order by (case when 'threat' = any(r.reasons) then 0 else 1 end), r.n desc, r.last_at desc;
end $$;
