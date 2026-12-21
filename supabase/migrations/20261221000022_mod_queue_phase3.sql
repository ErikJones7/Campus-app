-- Moderation covers the Phase 3 targets: reported messages, marketplace listings and events.
-- A reported message shows only its own text in the queue; moderators can open the few messages
-- around it with mod_message_context. Nobody can browse chats.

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

create or replace function public.mod_set_hidden(p_target_type text, p_target_id uuid, p_hidden boolean)
returns void language plpgsql security definer set search_path = public as $$
declare v_school uuid;
begin
  v_school := case p_target_type
    when 'post' then (select school_id from public.posts where id = p_target_id)
    when 'comment' then (select school_id from public.comments where id = p_target_id)
    when 'suggestion' then (select school_id from public.suggestions where id = p_target_id)
    when 'group' then (select school_id from public.groups where id = p_target_id and kind <> 'year')
    when 'story' then (select school_id from public.stories where id = p_target_id)
    -- A message can only be hidden once someone in the chat reported it.
    when 'message' then (select c.school_id from public.messages m join public.chats c on c.id = m.chat_id
                         where m.id = p_target_id and exists (select 1 from public.reports x where x.target_type = 'message' and x.target_id = m.id))
    when 'listing' then (select school_id from public.listings where id = p_target_id)
    when 'event' then (select school_id from public.events where id = p_target_id)
  end;
  if v_school is null or not public.can_moderate_school(v_school) then raise exception 'not_allowed'; end if;
  case p_target_type
    when 'post' then update public.posts set hidden = p_hidden where id = p_target_id;
    when 'comment' then update public.comments set hidden = p_hidden where id = p_target_id;
    when 'group' then update public.groups set hidden = p_hidden where id = p_target_id;
    when 'story' then update public.stories set hidden = p_hidden where id = p_target_id;
    when 'message' then update public.messages set hidden = p_hidden where id = p_target_id;
    when 'listing' then update public.listings set hidden = p_hidden where id = p_target_id;
    when 'event' then update public.events set hidden = p_hidden where id = p_target_id;
    when 'suggestion' then update public.suggestions set hidden = p_hidden where id = p_target_id;
  end case;
  update public.reports set status = case when p_hidden then 'actioned' else 'dismissed' end,
         resolved_by = auth.uid(), resolved_at = now()
   where target_type = p_target_type and target_id = p_target_id and status = 'open';
  perform public.log_action(case when p_hidden then 'hide' else 'unhide' end, p_target_type, p_target_id, v_school);
end $$;
