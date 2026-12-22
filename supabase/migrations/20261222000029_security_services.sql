-- Launch-time security testing options on the admin Services tab (nothing bought).
insert into public.services (sort, name, purpose, plan, status, monthly_cost, yearly_cost, one_time_cost, limits, upgrade_option, needed_for_launch, url, notes)
select * from (values
 (40, 'Strix (AI pentest)', 'Independent AI penetration test of the app and API before launch', 'Not bought', 'not_yet', 0::numeric, 0::numeric, 0::numeric,
  'Cloud credits are $1 each; a code review starts at 60 credits and an app scan is priced by size before it runs. Retests of fixed findings are free.',
  'Estimate $100 to $300 for one code review plus one app scan (not a quote).', false, 'https://docs.app.strix.ai/guides/billing',
  'Phase 4 used free OWASP testing instead (ASVS 5.0 L2, MASVS). Optional outside check at launch.'),
 (41, 'Professional penetration test', 'Human-led security test by an outside firm', 'Not bought', 'not_yet', 0::numeric, 0::numeric, 0::numeric,
  'Scope: phone app, API and admin site.', 'Usually a few thousand dollars for an app this size.', false, null,
  'Optional at launch; recommended before scaling past the first school.')
) v(sort, name, purpose, plan, status, monthly_cost, yearly_cost, one_time_cost, limits, upgrade_option, needed_for_launch, url, notes)
where not exists (select 1 from public.services s where s.name = v.name);
