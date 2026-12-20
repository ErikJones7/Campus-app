-- ---------- Row level security ----------
alter table public.schools enable row level security;
alter table public.school_domains enable row level security;
alter table public.profiles enable row level security;
alter table public.posts enable row level security;
alter table public.comments enable row level security;
alter table public.post_likes enable row level security;
alter table public.suggestions enable row level security;
alter table public.suggestion_authors enable row level security;
alter table public.suggestion_votes enable row level security;
alter table public.blocks enable row level security;
alter table public.reports enable row level security;
alter table public.banned_emails enable row level security;
alter table public.audit_log enable row level security;
alter table public.filter_terms enable row level security;
alter table public.waitlist enable row level security;

create policy schools_read on public.schools for select to authenticated using (id = public.my_school() or public.is_owner());
create policy schools_owner on public.schools for all to authenticated using (public.is_owner()) with check (public.is_owner());
create policy domains_owner on public.school_domains for all to authenticated using (public.is_owner()) with check (public.is_owner());

create policy profiles_read on public.profiles for select to authenticated
  using ((school_id = public.my_school() and (id = auth.uid() or not public.is_blocked_with(id))) or public.is_owner());
create policy profiles_update_self on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

create policy posts_read on public.posts for select to authenticated using (
  public.is_owner() or (school_id = public.my_school()
    and (not hidden or author_id = auth.uid() or public.is_moderator())
    and not public.is_blocked_with(author_id)));
create policy posts_insert on public.posts for insert to authenticated with check (author_id = auth.uid());
create policy posts_delete on public.posts for delete to authenticated using (
  author_id = auth.uid() or public.can_moderate_school(school_id));

create policy comments_read on public.comments for select to authenticated using (
  public.is_owner() or (school_id = public.my_school()
    and (not hidden or author_id = auth.uid() or public.is_moderator())
    and not public.is_blocked_with(author_id)));
create policy comments_insert on public.comments for insert to authenticated with check (author_id = auth.uid());
create policy comments_delete on public.comments for delete to authenticated using (
  author_id = auth.uid() or public.can_moderate_school(school_id));

create policy likes_read on public.post_likes for select to authenticated using (user_id = auth.uid());
create policy likes_insert on public.post_likes for insert to authenticated with check (user_id = auth.uid());
create policy likes_delete on public.post_likes for delete to authenticated using (user_id = auth.uid());

create policy suggestions_read on public.suggestions for select to authenticated using (
  public.is_owner() or (school_id = public.my_school()
    and (not hidden or public.is_moderator()
         or exists (select 1 from public.suggestion_authors sa where sa.suggestion_id = suggestions.id and sa.author_id = auth.uid()))
    and (author_id is null or not public.is_blocked_with(author_id))));

create policy suggestion_authors_self on public.suggestion_authors for select to authenticated using (author_id = auth.uid());

create policy votes_read on public.suggestion_votes for select to authenticated using (user_id = auth.uid());
create policy votes_insert on public.suggestion_votes for insert to authenticated with check (user_id = auth.uid());
create policy votes_delete on public.suggestion_votes for delete to authenticated using (user_id = auth.uid());

create policy blocks_self on public.blocks for select to authenticated using (blocker_id = auth.uid());
create policy blocks_insert on public.blocks for insert to authenticated with check (blocker_id = auth.uid());
create policy blocks_delete on public.blocks for delete to authenticated using (blocker_id = auth.uid());

create policy reports_mod_read on public.reports for select to authenticated using (public.can_moderate_school(school_id));
create policy audit_owner_read on public.audit_log for select to authenticated using (public.is_owner());
create policy filter_owner on public.filter_terms for all to authenticated using (public.is_owner()) with check (public.is_owner());
create policy banned_owner_read on public.banned_emails for select to authenticated using (public.is_owner());

-- Column-level write limits: students edit only their own profile fields and post content.
revoke insert, update, delete on all tables in schema public from anon;
revoke update on public.profiles from authenticated;
grant update (display_name, class_year, major, bio, avatar_path, onboarded) on public.profiles to authenticated;
revoke insert, update on public.posts from authenticated;
grant insert (body, image_paths) on public.posts to authenticated;
revoke insert, update on public.comments from authenticated;
grant insert (post_id, body) on public.comments to authenticated;
revoke insert, update, delete on public.suggestions from authenticated;
revoke insert, update, delete on public.suggestion_authors, public.reports, public.audit_log, public.banned_emails, public.waitlist from authenticated;

-- Only these functions are callable before sign-in.
revoke execute on all functions in schema public from anon, public;
grant execute on function public.check_signup_email(text), public.join_waitlist(text) to anon, authenticated;
grant execute on all functions in schema public to authenticated;
revoke execute on function public.handle_new_auth_user() from authenticated;

-- ---------- Storage ----------
-- Paths: <school_id>/<user_id>/<file>. Readable only within the same school.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', false, 5242880, array['image/jpeg','image/png','image/webp','image/heic']),
       ('post-images', 'post-images', false, 10485760, array['image/jpeg','image/png','image/webp','image/heic'])
on conflict (id) do nothing;

create policy storage_read_same_school on storage.objects for select to authenticated using (
  bucket_id in ('avatars','post-images')
  and ((storage.foldername(name))[1] = public.my_school()::text or public.is_owner()));
create policy storage_write_own on storage.objects for insert to authenticated with check (
  bucket_id in ('avatars','post-images')
  and (storage.foldername(name))[1] = public.my_school()::text
  and (storage.foldername(name))[2] = auth.uid()::text);
create policy storage_delete_own on storage.objects for delete to authenticated using (
  bucket_id in ('avatars','post-images') and (storage.foldername(name))[2] = auth.uid()::text);
