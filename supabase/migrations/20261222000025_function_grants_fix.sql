-- Functions created later in migration 24 picked up the default PUBLIC execute grant.
-- Close them to signed-out visitors; only the sign-up helpers stay open.
revoke execute on function public.end_session(uuid), public.export_my_data(), public.mfa_ok(),
  public.my_security_status(), public.my_sessions(), public.normalize_text(text), public.squash_text(text)
  from public, anon;
grant execute on function public.end_session(uuid), public.export_my_data(), public.mfa_ok(),
  public.my_security_status(), public.my_sessions(), public.normalize_text(text), public.squash_text(text)
  to authenticated;
alter default privileges for role postgres in schema public revoke execute on functions from public, anon;
