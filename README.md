# Campus (working name)

A per-school social app for college students. Every school has its own private space, and students only see and interact with people from their own school. It is run by students; school administrators have no access or control.

Plan: https://claude.ai/artifact/YKWfqTt85gY2ehHEp8pUA2

## What's here

| Folder | What it is |
| --- | --- |
| `mobile/` | The iPhone and Android app (Expo, React Native, TypeScript). Also runs in a browser for testing. |
| `web/` | The website: owner admin at `/admin`, plus the Privacy, Terms and Contact pages the app stores require. Static export, host on Vercel or any static host. |
| `supabase/migrations/` | The database: tables, per-school isolation rules, moderation functions, storage buckets. Already applied to the `campus-app` Supabase project. |
| `supabase/tests/` | SQL security checks (school isolation, anonymity, bans, mutes, auto-hide, account deletion). |

## Phase 1 features

- Sign up with a school email and a 6-digit code. The email domain picks the school (subdomains roll up). Schools that aren't live get a waitlist. One account per email; `+` aliases are refused; banned emails can't come back.
- Optional per-school rule to only accept a student subdomain (to keep staff out).
- School feed with posts (text and up to 4 photos), likes and comments. Profiles with photo, class year, major and bio.
- Suggestions with upvotes, sorted by top this month, top all time, or new. Anonymous posting (3 a day); the author is stored privately and only the owner can reveal it, which is logged.
- Ambassadors move suggestions through statuses (open, taken to administration, responded, done, declined) and record the administration's response.
- Safety: keyword filter (block or flag), report anything, auto-hide at 3 reports, block (two-way invisibility), ambassador moderation queue, mutes up to 7 days, owner bans (sign-in blocked, email blocked), audit log, in-app account deletion, contact screen, terms agreement at sign-up.
- App Review: "App Review University" (`review.example.edu`) with a password test account and sample content. Credentials are kept outside GitHub.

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

## Placeholders still to decide

App name (`Campus`), support email (`support@example.com`), website URL, legal operator name. Change them in `mobile/constants/config.ts` and `web/src/lib/config.ts`.
