-- Demo and App Review schools, plus the starting keyword filter.
-- The real first school is added from the owner admin site once it is chosen.
insert into public.schools (id, name, short_name, status, is_review_school)
values ('00000000-0000-4000-8000-000000000001', 'Demo University', 'Demo U', 'live', false),
       ('00000000-0000-4000-8000-000000000002', 'App Review University', 'Review U', 'live', true)
on conflict (id) do nothing;

insert into public.school_domains (domain, school_id)
values ('demo.example.edu', '00000000-0000-4000-8000-000000000001'),
       ('review.example.edu', '00000000-0000-4000-8000-000000000002')
on conflict do nothing;

-- 'block' stops the post; 'flag' lets it through but puts it in the moderation queue.
insert into public.filter_terms (term, action) values
  ('nigger','block'), ('niggers','block'), ('faggot','block'), ('faggots','block'), ('kike','block'),
  ('chink','block'), ('spic','block'), ('tranny','block'),
  ('retard','flag'), ('kill you','flag'), ('kill yourself','flag'), ('kys','flag'), ('shoot up','flag'),
  ('bomb threat','flag'), ('gonna hurt','flag'), ('nudes','flag'), ('onlyfans','flag')
on conflict do nothing;
