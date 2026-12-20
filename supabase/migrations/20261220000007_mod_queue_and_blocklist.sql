-- People I've blocked, with names (their profiles are otherwise hidden from me).
create or replace function public.my_blocked_list()
returns table(blocked_id uuid, display_name text, avatar_path text, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select b.blocked_id, p.display_name, p.avatar_path, b.created_at
  from public.blocks b join public.profiles p on p.id = b.blocked_id
  where b.blocker_id = auth.uid()
  order by b.created_at desc
$$;

-- Moderation queue: open reports grouped by what was reported, with a preview.
-- Ambassadors see their own school; the owner sees every school.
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
    end,
    -- Anonymous suggestion authors are never returned here, even to the owner (owner uses owner_reveal_author, which is logged).
    case r.target_type
      when 'post' then (select po.author_id from public.posts po where po.id = r.target_id)
      when 'comment' then (select c.author_id from public.comments c where c.id = r.target_id)
      when 'suggestion' then (select s.author_id from public.suggestions s where s.id = r.target_id)
      when 'profile' then r.target_id
    end,
    null::text,
    case r.target_type
      when 'post' then (select po.hidden from public.posts po where po.id = r.target_id)
      when 'comment' then (select c.hidden from public.comments c where c.id = r.target_id)
      when 'suggestion' then (select s.hidden from public.suggestions s where s.id = r.target_id)
      else false
    end,
    coalesce((select s.anonymous from public.suggestions s where r.target_type = 'suggestion' and s.id = r.target_id), false)
  from r
  order by (case when 'threat' = any(r.reasons) then 0 else 1 end), r.n desc, r.last_at desc;
end $$;

-- Fill in author names in a second pass (keeps the query above readable).
create or replace function public.mod_report_queue_named()
returns table(target_type text, target_id uuid, school_id uuid, report_count bigint, reasons text[], details text[],
              last_reported timestamptz, preview text, author_id uuid, author_name text, hidden boolean, anonymous boolean)
language sql stable security definer set search_path = public as $$
  select q.target_type, q.target_id, q.school_id, q.report_count, q.reasons, q.details, q.last_reported, q.preview,
         q.author_id, p.display_name, q.hidden, q.anonymous
  from public.mod_report_queue() q left join public.profiles p on p.id = q.author_id
$$;

-- Dismiss every open report on one item.
create or replace function public.mod_dismiss_target(p_target_type text, p_target_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_school uuid;
begin
  select school_id into v_school from public.reports where target_type = p_target_type and target_id = p_target_id limit 1;
  if v_school is null or not public.can_moderate_school(v_school) then raise exception 'not_allowed'; end if;
  update public.reports set status = 'dismissed', resolved_by = auth.uid(), resolved_at = now()
   where target_type = p_target_type and target_id = p_target_id and status = 'open';
  perform public.log_action('dismiss_reports', p_target_type, p_target_id, v_school);
end $$;

revoke execute on function public.my_blocked_list(), public.mod_report_queue(), public.mod_report_queue_named(), public.mod_dismiss_target(text, uuid) from anon, public;
grant execute on function public.my_blocked_list(), public.mod_report_queue(), public.mod_report_queue_named(), public.mod_dismiss_target(text, uuid) to authenticated;
