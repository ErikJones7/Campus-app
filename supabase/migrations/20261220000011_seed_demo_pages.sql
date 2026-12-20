-- Demo pages for the demo and App Review schools (stand-ins for a real school's public catalog).
do $$
declare
  demo uuid := '00000000-0000-4000-8000-000000000001';
  review uuid := '00000000-0000-4000-8000-000000000002';
  s uuid;
begin
  foreach s in array array[demo, review] loop
    insert into public.groups(school_id, kind, name, code, sport, description, source, verified, posting) values
      (s, 'class', 'Introduction to Biology', 'BIO 101', null, 'Cells, genetics and evolution. Share notes and ask about labs and exams.', 'catalog', true, 'members'),
      (s, 'class', 'Calculus I', 'MATH 151', null, 'Limits, derivatives and integrals.', 'catalog', true, 'members'),
      (s, 'class', 'College Writing', 'ENG 101', null, 'Essays, research papers and peer review.', 'catalog', true, 'members'),
      (s, 'class', 'General Psychology', 'PSY 100', null, 'Intro to psychology.', 'catalog', true, 'members'),
      (s, 'class', 'Intro to Programming', 'CS 120', null, 'Python basics, problem sets and projects.', 'catalog', true, 'members'),
      (s, 'club', 'Outdoors Club', null, null, 'Hikes, climbing and weekend trips.', 'catalog', true, 'members'),
      (s, 'club', 'Film Society', null, null, 'Weekly screenings and student films.', 'catalog', true, 'members'),
      (s, 'club', 'Robotics Club', null, null, 'Build robots and compete.', 'catalog', true, 'members'),
      (s, 'club', 'Chess Club', null, null, 'Casual and rated games every Thursday.', 'catalog', true, 'members'),
      (s, 'team', 'Women''s Soccer', null, 'Soccer', 'Varsity women''s soccer.', 'catalog', true, 'leaders'),
      (s, 'team', 'Men''s Basketball', null, 'Basketball', 'Varsity men''s basketball.', 'catalog', true, 'leaders'),
      (s, 'team', 'Baseball', null, 'Baseball', 'Varsity baseball.', 'catalog', true, 'leaders'),
      (s, 'team', 'Women''s Volleyball', null, 'Volleyball', 'Varsity women''s volleyball.', 'catalog', true, 'leaders')
    on conflict do nothing;
  end loop;
end $$;

-- Sample games (inserted directly by the migration, bypassing the leader-only trigger).
alter table public.games disable trigger games_prepare;
insert into public.games(school_id, team_id, opponent, starts_at, location, home_away, status, our_score, their_score)
select g.school_id, g.id, x.opp, now() + x.offs, x.loc, x.ha, x.st, x.us, x.them
from public.groups g
join (values
  ('Women''s Soccer', 'Northfield College', interval '-9 days', 'Home Field', 'home', 'final', 2, 1),
  ('Women''s Soccer', 'Lakeside University', interval '-2 days', 'Lakeside Stadium', 'away', 'final', 0, 0),
  ('Women''s Soccer', 'Harbor State', interval '4 days 2 hours', 'Home Field', 'home', 'scheduled', null, null),
  ('Men''s Basketball', 'Riverside Tech', interval '-5 days', 'Main Gym', 'home', 'final', 78, 71),
  ('Men''s Basketball', 'Pine Valley College', interval '2 days 5 hours', 'Pine Valley Arena', 'away', 'scheduled', null, null),
  ('Men''s Basketball', 'Northfield College', interval '9 days', 'Main Gym', 'home', 'scheduled', null, null),
  ('Women''s Volleyball', 'Harbor State', interval '-1 days', 'Main Gym', 'home', 'final', 3, 2),
  ('Women''s Volleyball', 'Lakeside University', interval '6 days', 'Lakeside Center', 'away', 'scheduled', null, null),
  ('Baseball', 'Riverside Tech', interval '30 days', 'Diamond Park', 'home', 'scheduled', null, null)
) as x(team, opp, offs, loc, ha, st, us, them) on x.team = g.name
where g.kind = 'team' and g.school_id in ('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002');
alter table public.games enable trigger games_prepare;
