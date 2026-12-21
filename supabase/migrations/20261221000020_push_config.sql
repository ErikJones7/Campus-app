-- Push dispatch settings (secret generated in the database, never stored in git) and the new services list rows.
insert into public.app_config(key, value) values
 ('push_function_url', 'https://omwivitdtpuyhcesvmkh.supabase.co/functions/v1/send-push'),
 ('push_secret', encode(extensions.gen_random_bytes(32), 'hex'))
on conflict (key) do nothing;
insert into public.services(name, plan, purpose, monthly_cost, status, needed_for_launch, url, limits, upgrade_option, checked_on)
select * from (values
 ('Expo push service', 'Free', 'Sends phone notifications', 0::numeric, 'free', true, 'https://docs.expo.dev/push-notifications/overview/', 'No account key needed.', 'None needed; it stays free.', current_date),
 ('Supabase Realtime', 'Included in Supabase Free', 'Live chat messages and typing', 0::numeric, 'free', true, 'https://supabase.com/pricing', 'Free plan: 200 live connections, 2 million messages a month.', 'Comes with the Supabase Pro upgrade.', current_date),
 ('Supabase Edge Functions', 'Included in Supabase Free', 'Runs send-push', 0::numeric, 'free', true, 'https://supabase.com/pricing', 'Free plan: 500,000 calls a month.', 'Comes with the Supabase Pro upgrade.', current_date),
 ('EAS Build', 'Free', 'Test builds of the app for phones (needed for push on Android)', 0::numeric, 'not_yet', true, 'https://expo.dev/pricing', 'Free plan: a monthly build limit, with a wait in a queue.', 'Starter plan for faster builds.', current_date)
) v(name, plan, purpose, monthly_cost, status, needed_for_launch, url, limits, upgrade_option, checked_on)
where not exists (select 1 from public.services s where s.name = v.name);
