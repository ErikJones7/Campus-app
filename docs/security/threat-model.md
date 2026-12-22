# Campus threat model (Phase 4)

Last reviewed: December 22, 2026. Method: STRIDE per component, checked against OWASP ASVS 5.0 Level 2 and MASVS 2.

## What we protect
| Asset | Why it matters |
|---|---|
| Student identity (school email, name, class year) | Verified identity is the whole product; email is never shown to other students. |
| Private content (DMs, friends-only posts, stories) | Trust collapses if a stranger, the school, or staff can read it. |
| Moderation power (ambassador, owner) | A stolen moderator account can ban, hide, or read reported context. |
| School boundary | Students must only ever reach their own school. |
| Anonymous author identity (old suggestions) | Only the owner can reveal it, and every reveal is logged. |
| Push secret and service keys | Server-only. Never in the app, git, or the API. |

## Who might attack
1. **Signed-out visitor** scraping the API with the public app key.
2. **Student at another school** trying to read or post into this school.
3. **Student at the same school** trying to read DMs or friends-only posts, edit others' content, raise their own role, or flood the app.
4. **Rogue or compromised ambassador** going beyond moderation (owner powers, browsing DMs).
5. **Stolen phone or session token.**
6. **School administration** wanting access. Not possible by design: there is no school role.

## Trust boundaries and controls
| Boundary | Main threats (STRIDE) | Controls | Tested by |
|---|---|---|---|
| Phone app → Supabase API | Spoofing, elevation of privilege | Supabase Auth JWT; Row Level Security on every table keyed on school; no direct grants on sensitive tables; column grants hide ban, mute and terms fields | security, phase2, social, stories, media, friends_posts, phase3, phase4 SQL suites; live API attack script (90 checks) |
| API → database functions | Elevation of privilege | 90 SECURITY DEFINER functions, each checks the caller (school, membership, role); signed-out callers get only check_signup_email and join_waitlist; default PUBLIC execute removed | phase4 suite, Supabase advisor |
| Moderator actions | Elevation, repudiation | Two-step sign-in (aal2) required for every moderator and owner function; audit_log on every action; ambassadors see only reported messages plus nearby context, and opening them is logged | phase4 suite, live aal2 attack script |
| File storage | Tampering, info disclosure | Per-bucket size and type limits; path must start with your school and user id; chat files only readable by chat members; photo location data stripped on upload | media suite, live upload attacks (HTML, SVG, oversized, other folders) |
| Abuse | Denial of service | Per-user rate limits on posts, comments, messages, chats, friend requests, listings, reports, stories, events, pages, likes, reposts, honors | phase4 suite |
| Content | Harassment | Keyword filter with misspelling and spacing normalization on all user text, including @handles; report, block, mute, ban | phase4, social suites |
| Admin website | XSS, clickjacking | Strict security headers (CSP, frame-ancestors none, HSTS, nosniff); 30-minute idle sign-out; two-step gate | header check, browser test with CSP (0 violations) |
| Phone storage | Info disclosure on a stolen phone | **Saved for launch:** session token moves to the keychain (expo-secure-store) | MASVS checklist |

## Accepted risks (reviewed)
- **is_blocked_with** can tell a student whether someone has blocked them. Every social app reveals this indirectly (their profile disappears), so it is accepted.
- **Helper functions** used by database rules (is_group_member, can_see_group and similar) are callable by signed-in students. They only answer questions about the caller.
- **Rate limits are per account.** Many accounts at once need verified school emails, which limits scale. Supabase also limits sign-in attempts per IP.

## Saved for launch (encryption, as Erik decided)
End-to-end encrypted DMs and their photos and files; session token in the phone keychain; push tokens, log IP addresses and report notes encrypted in the database; encrypted backups; an outside penetration test (Services tab).
