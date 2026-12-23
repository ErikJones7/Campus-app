-- The owner can read every school, but Home is one campus: show only the school you belong to.
create or replace function public.timeline(p_scope text, p_before timestamptz default null, p_limit int default 20)
returns table(post_id uuid, reposted_by uuid, sort_at timestamptz)
language sql stable security invoker set search_path = public as $$
  with friends as (select public.my_friend_ids() as id),
  pages as (
    select group_id from public.group_follows where user_id = auth.uid()
    union
    select gm.group_id from public.group_members gm join public.groups g on g.id = gm.group_id
     where gm.user_id = auth.uid() and g.kind in ('team','club','class')
  ),
  items as (
    select p.id as post_id, null::uuid as reposted_by, p.created_at as sort_at
      from public.posts p left join public.groups g on g.id = p.group_id
     where p_scope = 'campus' and p.school_id = (select public.my_school()) and p.audience = 'campus' and (p.group_id is null or g.kind in ('team','club'))
    union all
    select p.id, null::uuid, p.created_at
      from public.posts p
     where p_scope = 'friends' and p.group_id is null
       and (p.author_id = auth.uid() or p.author_id in (select id from friends))
    union all
    select r.post_id, r.user_id, r.created_at
      from public.post_reposts r
     where p_scope = 'friends' and (r.user_id = auth.uid() or r.user_id in (select id from friends))
       and exists (select 1 from public.posts p where p.id = r.post_id)
    union all
    select p.id, null::uuid, p.created_at
      from public.posts p
     where p_scope = 'following' and p.group_id in (select group_id from pages)
  ),
  latest as (
    select distinct on (post_id) post_id, reposted_by, sort_at from items order by post_id, sort_at desc
  )
  select post_id, reposted_by, sort_at from latest
   where p_before is null or sort_at < p_before
   order by sort_at desc
   limit least(greatest(coalesce(p_limit, 20), 1), 50)
$$;

create or replace function public.story_feed(p_scope text)
returns setof public.stories
language sql stable security invoker set search_path = public as $$
  select s.* from public.stories s
   where s.expires_at > now() and not s.hidden
     and case p_scope
       when 'campus' then s.school_id = (select public.my_school()) and (s.group_id is not null or s.audience = 'campus')
       when 'friends' then s.group_id is null
            and (s.author_id = auth.uid() or s.author_id in (select public.my_friend_ids()))
       else false
     end
   order by s.created_at
   limit 300
$$;

alter function public.keep_mod_decision() set search_path = public;

-- How much of the hosting plan is used, for the owner's overview.
create or replace function public.owner_usage() returns jsonb
language plpgsql stable security definer set search_path = public, storage as $$
begin
  if not public.is_owner() then raise exception 'not_allowed'; end if;
  return jsonb_build_object(
    'database_bytes', pg_database_size(current_database()),
    'file_bytes', (select coalesce(sum((o.metadata ->> 'size')::bigint), 0) from storage.objects o),
    'files', (select count(*) from storage.objects));
end $$;
revoke execute on function public.owner_usage() from public, anon;
grant execute on function public.owner_usage() to authenticated;
