# Campus (working name)

A per-school social app for college students. Every school has its own page, and students only see and interact with people from their own school. It is run by students; school administrators have no access or control.

**Status:** planning. No app code yet. The build starts once the plan is approved.

Full plan: https://claude.ai/artifact/YKWfqTt85gY2ehHEp8pUA2

## Planned stack

- iPhone and Android app: Expo (React Native, TypeScript), built with EAS cloud builds
- Backend: Supabase (Postgres with row-level security for school isolation, email one-time codes, storage)
- Owner admin and required store pages (privacy, terms, contact): Next.js on Vercel

## Features per school

School feed and profiles, marketplace, sports scores and schedules, events, class pages, club and team pages, and suggestions with upvotes.

## Open decisions

App name, first target school, how ambassadors are chosen and rewarded, and the staff-versus-student email rule. See the plan.
