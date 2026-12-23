# Campus (working name)

A per-school social app for college students. Every school has its own private space, and students only see and interact with people from their own school. It is run by students; school administrators have no access or control.

Plan: https://claude.ai/artifact/YKWfqTt85gY2ehHEp8pUA2

## What's here

| Folder | What it is |
| --- | --- |
| `mobile/` | The iPhone and Android app (Expo, React Native, TypeScript). Also runs in a browser for testing. |
| `web/` | The website: owner admin at `/admin`, plus the Privacy, Terms and Contact pages the app stores require. Static export, host on Vercel or any static host. |
| `supabase/migrations/` | The database: tables, per-school isolation rules, moderation functions, storage buckets. Already applied to the `campus-app` Supabase project. |
| `supabase/tests/` | SQL security checks: Phase 1 (school isolation, anonymity, bans, mutes, auto-hide, account deletion) and Phase 2 (pages, games, graduating class privacy, awards). |

## Phase 1 features

- Sign up with a school email and a 6-digit code. The email domain picks the school (subdomains roll up). Schools that aren't live get a waitlist. One account per email; `+` aliases are refused; banned emails can't come back.
- Optional per-school rule to only accept a student subdomain (to keep staff out).
- School feed with posts (text and up to 4 photos), likes and comments. Profiles with photo, class year, major and bio.
- Suggestions with upvotes, sorted by top this month, top all time, or new. Anonymous posting (3 a day); the author is stored privately and only the owner can reveal it, which is logged.
- Ambassadors move suggestions through statuses (open, taken to administration, responded, done, declined) and record the administration's response.
- Safety: keyword filter (block or flag), report anything, auto-hide at 3 reports, block (two-way invisibility), ambassador moderation queue, mutes up to 7 days, owner bans (sign-in blocked, email blocked), audit log, in-app account deletion, contact screen, terms agreement at sign-up.
- App Review: "App Review University" (`review.example.edu`) with a password test account and sample content. Credentials are kept outside GitHub.

## Phase 2 features

- New tab bar: Home, Sports, Clubs, Classes and Graduating Class. Suggestions moved to a card on Home. Your profile opens from your photo at the top left; ambassadors get a shield button for Moderation.
- "Evergreen and Apricot" colors: deep green, warm orange and cream. Every text color passes the WCAG AA contrast standard.
- Class, club and team pages, each with posts, members and a leader. Students can create pages (5 a day), and the app checks for duplicates first. Ambassadors verify pages, merge duplicates, and approve leader requests.
- Class pages: members post notes and questions. Club and team pages: only leaders post announcements.
- Sports: scores, schedules and team list. Captains and ambassadors add games and post final scores.
- Graduating Class page: only students in that class year can see it. A class year can't be changed once set, but an ambassador can correct it.
- Profiles: banner, accent color, pronouns, hometown, teams and clubs, a pinned post, plus awards and championships. Awards show as "Verified" once a captain, club leader or ambassador confirms them, and editing an award removes the check until it's confirmed again.
- Owner admin: a new "Import pages" tab loads a school's class, club and team lists. Paste one per line as `kind, name, code or sport`.
- Security checks: `supabase/tests/phase2_checks.sql` (39 checks).

## UI revamp (after Phase 2)

- Fonts: Familjen Grotesk for headings and Figtree for text, bundled with the app and the website (SIL Open Font License). `mobile/components/Text.tsx` applies them, so screens keep using plain `fontWeight`.
- Design tokens live in `mobile/constants/theme.ts` (colors, type scale `T`, spacing, radius, 44pt tap size). The website uses the same values in `web/src/app/globals.css`.
- Rules: sentence case, no all-caps labels or badges, open rows instead of stacked cards, apricot only for what's selected or the main action.
- Checked with Taste Skill's page check (no findings), Vercel's web interface guidelines, and axe-core accessibility scans (no violations).

## Social redesign (after the UI revamp)

- Feed laid out like a timeline app: profile picture on the left, name, @handle and time on one line, then the text, an optional photo, and reply / repost / like / share. Text first; photos only when a post has one.
- Home has two tabs: **Campus** (every school-wide post) and **Friends** (your friends' posts and reposts, plus the clubs, teams and classes you're in), with a slim bubble row for today's game, your teams and clubs, your class, and Ideas (suggestions).
- **Friends, not followers**: requests must be accepted, either side can unfriend, and blocking ends the friendship and any request. Profiles show friend counts and mutual friends. A Friends screen has requests, your friends, and Find people.
- **Reposts** of school-wide posts (page posts and private class-year posts can't be reposted).
- **@handles**: made from the name automatically, editable, unique per school.
- **Dark mode**: Settings > Appearance offers Match my phone (default), Light, or Dark. Both palettes live in `mobile/constants/theme.ts`; every text pair passes WCAG AA in both.
- Database: `supabase/migrations/20261220000012_social.sql`. Checks: `supabase/tests/social_checks.sql` (26 checks).

## Stories, follows, schedules and tabs (after the social redesign)

- **Bottom tabs**: Home, your graduating class (for example Class of '28), Sports, Clubs, Classes, and your Profile on the far right.
- **Home** has three tabs: **Campus** (school-wide posts plus team and club posts), **Friends** (you and your friends), and **Following** (the teams and clubs you follow or belong to). Each has its own story row.
- **Stories**: a photo with an optional caption, gone after 24 hours. Personal stories go to Friends or Whole campus. Official team, club and class stories appear on Campus and can only be posted by that page's leaders (presidents, captains, class presidents) or its social media managers. Report, block and ambassador removal work on stories too.
- **Follow pages, friend people**: anyone can follow a team or club without joining it.
- **Roles**: a page leader can name social media managers. Class presidents run their graduating class page (set by an ambassador, or by request).
- **Sports tab**: Scores (live games as live cards on top, finished games below), Upcoming (this school week, Sunday to Saturday), and My teams. Each team page keeps its full schedule.
- **Clubs tab**: All clubs, Upcoming events (same layout as sports), and My clubs. Each club page has a Schedule its leaders fill in (events, meetings, matches).
- **Classes tab**: All classes and My classes.
- Database: `supabase/migrations/20261220000013_stories_follows_events.sql` and `..._014_story_reports_queue.sql`. Checks: `supabase/tests/stories_checks.sql` (52 checks).

## Phase 2.4: stories, photos, posting and pages

- **Viewing stories:** 10 seconds each, smooth bar that restarts per story, tap left or right to move, hold to pause, swipe down to close.
- **Posting stories:** camera opens first. Bottom left: latest photo (camera roll) and Templates (Sports, Clubs, Classes, Class year, Just me). Add text in 7 fonts and 9 colors, then drag, pinch and twist it. Pick Friends or Whole campus last. Video up to 60 seconds.
- **Cropping:** our own cropper (`mobile/app/crop.tsx`) uses the real shape: 9:16 stories, round profile photos, 3:1 banners, 4:5 post photos.
- **New post screen:** toolbar above the keyboard with photos (up to 4), camera, video (60 seconds, 50 MB) and files (PDF, Word, PowerPoint, Excel, text, up to 10 MB), plus "Post to" for Campus, your class year or a page.
- **Pages:** anyone on the roster can post. Leaders post announcements. Only social media managers post the page's stories; a leader can turn that on for themselves.
- **Tabs:** My teams / My clubs / My classes come first; Sports has All teams.
- **Suggestions removed.** Old suggestions stay in the database, readable only by the owner.
- **Admin site, Services and costs tab:** every third-party service, its plan, cost, free limits and upgrade price, with totals. Nothing is bought or upgraded from here.
- Storage buckets: `avatars`, `post-images`, `post-videos` (50 MB, mp4/mov/webm), `post-files` (10 MB). The free Supabase plan has 1 GB total.
- Security checks: `supabase/tests/media_checks.sql` (36), plus the earlier files.

## Phase 4: security overhaul

- **Two-step sign-in** (authenticator app codes) for the owner and ambassadors. Every moderator and owner database function requires it, in the app and on the admin site. Students can turn it on in Settings.
- **Signed-in devices** in Settings, with sign out of one device or all others. The admin site signs out after 30 minutes idle.
- **Abuse limits** on every kind of post, message and request, and a stronger keyword filter that catches misspellings, symbols and spacing tricks, including in @handles.
- **Lockdown:** signed-out visitors can only check a sign-up email and join the waitlist. Ban, mute and terms fields are hidden from other students. Photo location data is removed on upload.
- **Privacy:** Download my data in Settings; a daily cleanup job removes expired stories and old logs; privacy policy updated.
- **Admin site security headers** in `web/public/_headers` (Netlify or Cloudflare Pages) and `web/vercel.json` (Vercel).
- **Testing:** `docs/security/threat-model.md` and `docs/security/asvs-masvs-checklist.md` (OWASP ASVS 5.0 Level 2 and MASVS). SQL suites in `supabase/tests/`, plus live attack scripts `live_api_attacks.mjs` and `live_two_step_attacks.mjs` (run with Node; they read test passwords from the private test-accounts file, never from git).
- **Saved for launch:** all encryption (end-to-end DMs and their files, session token in the phone keychain, encrypted sensitive columns and backups) and an optional outside penetration test (listed on the Services tab).

## Agent skills

`skills-lock.json` pins Taste Skill, Vercel's web-design-guidelines, and the Strix security-testing skills. Restore them with `npx skills install`. They are not applied to the app yet.

## Phase 4.1: beta test fixes (December 2026)

Fixes for the problems found by testing the app as every account type.

- Leaders and social media managers have the same page tools. Team captains approve who joins the roster.
- Flagged posts reach moderators, ambassadors can't decide reports about themselves, and friends-only posts are hidden from staff unless reported or flagged.
- Deleted photos, videos and files are erased from storage.
- The admin site is split into tabs under `web/src/app/admin/` and works on a phone and in dark mode.
- Database: migrations `20261223000030_beta_fixes.sql`, `..._031_one_campus.sql` and `..._032_listing_reports.sql`. Checks: `supabase/tests/beta_checks.sql` (61 checks).

## Run it

```bash
cd mobile
npm install
npx expo start          # scan the QR code with Expo Go on your phone
npx expo start --web    # or open in a browser
```

```bash
cd web
npm install
npm run dev             # http://localhost:3000/admin
```

## One-time Supabase dashboard setup (needed before real students can sign up)

1. **Authentication > Emails > Templates > Magic Link**: include the code so students can type it, e.g. `Your code is {{ .Token }}`.
2. **Authentication > Emails > SMTP Settings**: connect a sending service (for example Resend). Supabase's built-in email only sends to your own team and is heavily rate-limited.
3. **Authentication > Providers > Email**: keep "Confirm email" on.
4. **Authentication > Providers > Email > Password security**: turn on leaked password protection and set the minimum password length to 12.

## Placeholders still to decide

App name (`Campus`), support email (`support@example.com`), website URL, legal operator name. Change them in `mobile/constants/config.ts` and `web/src/lib/config.ts`.
