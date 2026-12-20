-- Internal helpers are not callable from the API; trigger and audit functions run only from inside the database.
revoke execute on function public.log_action(text, text, uuid, uuid, jsonb) from authenticated;
revoke execute on function public.bump_counts() from authenticated;
revoke execute on function public.prepare_content() from authenticated;
revoke execute on function public.check_same_school_reaction() from authenticated;
revoke execute on function public.school_for_domain(text) from authenticated;

alter function public.can_moderate_school(uuid) set search_path = public;
alter function public.email_hash(text) set search_path = public;
alter function public.is_owner() set search_path = public;
alter function public.is_moderator() set search_path = public;
