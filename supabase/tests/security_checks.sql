-- Run in the Supabase SQL editor. Everything is rolled back at the end.
-- Uses the seeded demo accounts; each row of the result should read as expected.
begin;
create temp table t_results(test text, outcome text) on commit drop;
grant all on t_results to authenticated;
create or replace function pg_temp.as_user(p_email text) returns void language plpgsql as $f$
declare uid uuid;
begin
  perform set_config('role', 'postgres', true);
  select id into uid from auth.users where email = p_email;
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform set_config('role', 'authenticated', true);
end $f$;
do $$
declare n int; v text; pid uuid;
begin
  perform pg_temp.as_user('reviewer@review.example.edu');
  select count(*) into n from public.profiles; insert into t_results values ('reviewer sees only own school', n::text);
  begin update public.profiles set role = 'owner' where id = auth.uid(); insert into t_results values ('student cannot change own role', 'FAIL');
  exception when others then insert into t_results values ('student cannot change own role', 'ok'); end;
  begin insert into public.posts(body) values ('you are a faggot'); insert into t_results values ('slur blocked', 'FAIL');
  exception when others then insert into t_results values ('slur blocked', 'ok'); end;
  perform set_config('role', 'postgres', true);
  select id into pid from public.posts where school_id = '00000000-0000-4000-8000-000000000001' limit 1;
  perform pg_temp.as_user('reviewer@review.example.edu');
  begin insert into public.comments(post_id, body) values (pid, 'x'); insert into t_results values ('cross-school comment blocked', 'FAIL');
  exception when others then insert into t_results values ('cross-school comment blocked', 'ok'); end;
  begin perform public.owner_ban(auth.uid(), 'x'); insert into t_results values ('student cannot ban', 'FAIL');
  exception when others then insert into t_results values ('student cannot ban', 'ok'); end;
  perform pg_temp.as_user('sam@demo.example.edu');
  select count(*) into n from public.suggestions where anonymous and author_id is not null; insert into t_results values ('anonymous authors hidden (expect 0)', n::text);
  perform pg_temp.as_user('alex@demo.example.edu');
  begin perform public.mod_mute((select id from public.profiles where display_name = 'Jordan Lee'), 30); insert into t_results values ('ambassador mute capped at 7 days', 'FAIL');
  exception when others then insert into t_results values ('ambassador mute capped at 7 days', 'ok'); end;
  perform pg_temp.as_user('owner@demo.example.edu');
  select count(*) into n from public.owner_reveal_author((select id from public.suggestions where anonymous limit 1)); insert into t_results values ('owner can reveal (expect 1)', n::text);
  perform pg_temp.as_user('reviewer@review.example.edu');
  perform public.delete_my_account();
  perform set_config('role', 'postgres', true);
  select count(*) into n from auth.users where email = 'reviewer@review.example.edu'; insert into t_results values ('account deletion (expect 0)', n::text);
end $$;
select * from t_results;
rollback;
