-- Reported stories show up in the moderation queue with their caption and poster.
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
    where r.status = 'open' and (public.is_owner() or r.school_id = public.my_school())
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
    end,
    case r.target_type
      when 'post' then (select po.author_id from public.posts po where po.id = r.target_id)
      when 'comment' then (select c.author_id from public.comments c where c.id = r.target_id)
      when 'suggestion' then (select s.author_id from public.suggestions s where s.id = r.target_id)
      when 'profile' then r.target_id
      when 'group' then (select g.created_by from public.groups g where g.id = r.target_id)
      when 'honor' then (select h.user_id from public.profile_honors h where h.id = r.target_id)
      when 'story' then (select st.author_id from public.stories st where st.id = r.target_id)
    end,
    null::text,
    case r.target_type
      when 'post' then (select po.hidden from public.posts po where po.id = r.target_id)
      when 'comment' then (select c.hidden from public.comments c where c.id = r.target_id)
      when 'suggestion' then (select s.hidden from public.suggestions s where s.id = r.target_id)
      when 'group' then (select g.hidden from public.groups g where g.id = r.target_id)
      when 'story' then (select st.hidden from public.stories st where st.id = r.target_id)
      else false
    end,
    coalesce((select s.anonymous from public.suggestions s where r.target_type = 'suggestion' and s.id = r.target_id), false)
  from r
  order by (case when 'threat' = any(r.reasons) then 0 else 1 end), r.n desc, r.last_at desc;
end $$;
