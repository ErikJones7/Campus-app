-- Apple expects users of social apps to agree to terms with zero tolerance for abuse before posting.
alter table public.profiles add column terms_accepted_at timestamptz;
grant update (terms_accepted_at) on public.profiles to authenticated;
