-- Phase 4 security checks. Runs as each test user and rolls everything back.
begin;
create temp table t_results(test text, outcome text) on commit drop;
grant all on t_results to authenticated, anon;
create or replace function pg_temp.as_user(p_email text, p_aal text default 'aal1') returns void language plpgsql as $f$
declare uid uuid;
begin
  perform set_config('role', 'postgres', true);
  select id into uid from auth.users where email = p_email;
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', p_aal, 'session_id', '00000000-0000-0000-0000-000000000000')::text, true);
  perform set_config('role', 'authenticated', true);
end $f$;
create or replace function pg_temp.as_anon() returns void language plpgsql as $f$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);
end $f$;
create or replace function pg_temp.ok(p_test text, p_pass boolean) returns void language sql as $f$
  insert into t_results values (p_test, case when coalesce(p_pass, false) then 'ok' else 'FAIL' end)
$f$;
create or replace function pg_temp.fails(p_sql text) returns text language plpgsql as $f$
begin
  execute p_sql;
  return null;
exception when others then
  return sqlerrm;
end $f$;

do $$
declare
  demo uuid := '00000000-0000-4000-8000-000000000001';
  jordan uuid; sam uuid; diego uuid; post_id uuid; n int; s text; j jsonb; i int; k int;
begin
  perform set_config('role', 'postgres', true);
  select id into jordan from auth.users where email = 'jordan@demo.example.edu';
  select id into sam from auth.users where email = 'sam@demo.example.edu';
  select id into diego from auth.users where email = 'diego@demo.example.edu';
  select id into post_id from public.posts where school_id = demo and not hidden limit 1;

  -- Signed-out visitors
  perform pg_temp.as_anon();
  s := pg_temp.fails('select public.my_school()');
  perform pg_temp.ok('signed-out visitors cannot call app functions', s like 'permission denied%');
  s := pg_temp.fails('select public.export_my_data()');
  perform pg_temp.ok('signed-out visitors cannot export data', s like 'permission denied%');
  s := pg_temp.fails('select public.mod_report_queue()');
  perform pg_temp.ok('signed-out visitors cannot open the report queue', s like 'permission denied%');
  s := pg_temp.fails('select public.check_signup_email(''someone@demo.example.edu'')');
  perform pg_temp.ok('signed-out visitors can still check a sign-up email', s is null);
  select count(*) into n from public.posts;
  perform pg_temp.ok('signed-out visitors see no posts', n = 0);
  select count(*) into n from public.profiles;
  perform pg_temp.ok('signed-out visitors see no profiles', n = 0);

  -- Two-step sign-in for moderation
  perform pg_temp.as_user('alex@demo.example.edu', 'aal1');
  s := pg_temp.fails('select * from public.mod_report_queue()');
  perform pg_temp.ok('an ambassador without two-step cannot open the report queue', s like '%not_allowed%');
  s := pg_temp.fails(format('select public.mod_mute(%L, 1)', diego));
  perform pg_temp.ok('an ambassador without two-step cannot mute', s like '%not_allowed%');
  j := public.my_security_status();
  perform pg_temp.ok('the app is told two-step is required and missing', (j->>'mfa_required')::boolean and not (j->>'mfa_verified')::boolean);
  perform pg_temp.as_user('alex@demo.example.edu', 'aal2');
  s := pg_temp.fails('select * from public.mod_report_queue()');
  perform pg_temp.ok('an ambassador with two-step can open the report queue', s is null);
  perform pg_temp.as_user('owner@demo.example.edu', 'aal1');
  s := pg_temp.fails(format('select public.owner_ban(%L, %L)', diego, 'test'));
  perform pg_temp.ok('the owner without two-step cannot ban', s like '%not_allowed%');
  s := pg_temp.fails(format('select * from public.owner_list_users(%L)', demo));
  perform pg_temp.ok('the owner without two-step cannot list users', s like '%not_allowed%');
  perform pg_temp.as_user('owner@demo.example.edu', 'aal2');
  s := pg_temp.fails(format('select * from public.owner_list_users(%L)', demo));
  perform pg_temp.ok('the owner with two-step can list users', s is null);
  perform pg_temp.as_user('jordan@demo.example.edu', 'aal2');
  s := pg_temp.fails('select * from public.mod_report_queue()');
  perform pg_temp.ok('a student with two-step is still not a moderator', s like '%not_allowed%');

  -- Function exposure
  perform pg_temp.as_user('jordan@demo.example.edu');
  s := pg_temp.fails('select public.run_cleanup()');
  perform pg_temp.ok('students cannot run the cleanup job', s like 'permission denied%');
  s := pg_temp.fails('select public.send_event_reminders()');
  perform pg_temp.ok('students cannot send event reminders', s like 'permission denied%');
  s := pg_temp.fails('select public.check_post_media()');
  perform pg_temp.ok('students cannot call trigger functions', s like 'permission denied%' or s like '%trigger functions can only be called as triggers%');
  s := pg_temp.fails('select count(*) from public.rate_events');
  perform pg_temp.ok('students cannot read the rate limit log', s like 'permission denied%');

  -- Abuse limits
  perform pg_temp.as_user('jordan@demo.example.edu');
  s := null;
  k := 0;
  loop
    k := k + 1;
    s := pg_temp.fails(format('insert into public.posts(body) values (%L)', 'rate test ' || k));
    exit when s is not null or k >= 25;
  end loop;
  perform pg_temp.ok('the 21st post in an hour is refused', s = 'rate_limited' and k = 21);
  perform pg_temp.as_user('sam@demo.example.edu');
  s := pg_temp.fails(format('insert into public.posts(body) values (%L)', 'sam is not limited by jordan'));
  perform pg_temp.ok('one person''s limit does not affect anyone else', s is null);

  -- Keyword filter
  perform pg_temp.ok('a blocked word is caught', public.check_text('you are a f4gg0t') = 'block');
  perform pg_temp.ok('spacing tricks are caught', public.check_text('what a f a g g o t') = 'block');
  perform pg_temp.ok('repeated letters are caught', public.check_text('faaaggot') = 'block');
  perform pg_temp.ok('symbols are caught', public.check_text('r3t@rd') = 'block');
  perform pg_temp.ok('normal words are not caught: Niger River', public.check_text('the Niger river delta') is null);
  perform pg_temp.ok('normal words are not caught: raccoon', public.check_text('a raccoon got into the dorm') is null);
  perform pg_temp.ok('normal words are not caught: Scunthorpe', public.check_text('Scunthorpe United won') is null);
  perform pg_temp.ok('normal words are not caught: cocoon', public.check_text('the cocoon hatched') is null);
  perform pg_temp.as_user('sam@demo.example.edu');
  s := pg_temp.fails('update public.profiles set pronouns = ''n1gga/x'' where id = auth.uid()');
  perform pg_temp.ok('a slur cannot be saved in a profile', s = 'content_blocked');

  -- Devices
  perform pg_temp.as_user('jordan@demo.example.edu');
  s := pg_temp.fails('select * from public.my_sessions()');
  perform pg_temp.ok('a student can list their own devices', s is null);
  s := pg_temp.fails('select public.end_session(''11111111-1111-1111-1111-111111111111'')');
  perform pg_temp.ok('signing out a device that is not yours fails', s = 'not_found');
  perform set_config('role', 'postgres', true);
  select count(*) into n from auth.sessions where user_id = sam;
  perform pg_temp.as_user('jordan@demo.example.edu');
  select count(*) into i from public.my_sessions();
  perform set_config('role', 'postgres', true);
  select count(*) into n from auth.sessions where user_id = jordan;
  perform pg_temp.ok('the device list only shows your own devices', i = n);

  -- Download my data
  perform pg_temp.as_user('jordan@demo.example.edu');
  j := public.export_my_data();
  perform pg_temp.ok('the export has the account email', j->'account'->>'email' = 'jordan@demo.example.edu');
  perform pg_temp.ok('the export has your posts', jsonb_array_length(j->'posts') > 0);
  perform pg_temp.ok('the export only has your own posts', not exists (select 1 from jsonb_array_elements(j->'posts') e where (e->>'author_id')::uuid <> jordan));

  -- Private profile columns (found by the live API test)
  perform pg_temp.as_user('sam@demo.example.edu', 'aal2');
  s := pg_temp.fails('select banned_at from public.profiles limit 1');
  perform pg_temp.ok('students cannot read ban status', s like 'permission denied%');
  s := pg_temp.fails('select muted_until from public.profiles limit 1');
  perform pg_temp.ok('students cannot read mute status', s like 'permission denied%');
  s := pg_temp.fails('select id, display_name, handle from public.profiles limit 1');
  perform pg_temp.ok('students can still read public profile fields', s is null);
  s := pg_temp.fails('update public.profiles set read_receipts = true where id = auth.uid()');
  perform pg_temp.ok('students can still change their own settings', s is null);
  select count(*) into n from public.my_account_status();
  perform pg_temp.ok('students can read their own account status', n = 1);
  s := pg_temp.fails(format('select * from public.mod_user_status(%L)', jordan));
  perform pg_temp.ok('students cannot read another student''s mod status', s like '%not_allowed%');
  perform pg_temp.as_user('alex@demo.example.edu', 'aal2');
  s := pg_temp.fails(format('select * from public.mod_user_status(%L)', jordan));
  perform pg_temp.ok('ambassadors with two-step can read mod status', s is null);
  -- Sign-up check no longer reveals existing accounts
  perform pg_temp.as_anon();
  perform pg_temp.ok('sign-up check does not reveal existing accounts', not (public.check_signup_email('jordan@demo.example.edu') ? 'existing'));

  -- Cleanup job runs cleanly
  perform set_config('role', 'postgres', true);
  s := pg_temp.fails('select public.run_cleanup()');
  perform pg_temp.ok('the cleanup job runs', s is null);
  select count(*) into n from cron.job where jobname = 'daily-cleanup';
  perform pg_temp.ok('the cleanup job is scheduled', n = 1);
end $$;

select test, outcome from t_results where outcome <> 'ok'
union all select 'total ok', count(*)::text from t_results where outcome = 'ok';
rollback;
