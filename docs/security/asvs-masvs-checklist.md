# OWASP checklist results (Phase 4)

Standards: OWASP ASVS 5.0 Level 2 (backend, API, admin site) and OWASP MASVS 2 (phone app).
Result key: **Pass** · **Launch** (encryption or launch-time setting, as decided) · **Erik** (a dashboard setting only the owner can change) · **N/A**.

## ASVS 5.0, Level 2
| Chapter | Result | Evidence |
|---|---|---|
| V1 Encoding and sanitization | Pass | No raw HTML rendering anywhere; React escapes output; database uses parameterized SQL only (Semgrep: 0 real findings) |
| V2 Validation and business logic | Pass | Length and format checks in database triggers; rate limits on every write type; ticket check-in, listings, friend requests enforced server-side |
| V3 Web frontend security | Pass | CSP, HSTS, X-Frame-Options DENY, nosniff, Referrer-Policy, Permissions-Policy, COOP; admin pages no-store and noindex; 0 CSP violations in browser test |
| V4 API and web services | Pass | Every table behind Row Level Security; 90 of 90 live API attacks blocked (cross-school reads, mass assignment, role change, IDOR, filter abuse, signed-out access) |
| V5 File handling | Pass | Bucket size and MIME limits; HTML and SVG uploads refused; per-school and per-user folders; photo location data stripped |
| V6 Authentication | Pass / Erik | Email one-time codes for students; two-step (TOTP) required for owner and ambassadors; signup check no longer reveals whether an account exists. **Erik:** turn on leaked password protection and a 12-character minimum password in Supabase Auth settings |
| V7 Session management | Pass | Short-lived JWTs with refresh rotation (Supabase); device list with sign out of one device or everywhere; admin idle sign-out after 30 minutes |
| V8 Authorization | Pass | Server-side checks in every function; moderator and owner powers need two-step; ambassadors cannot reach owner functions, Services, audit log, or private chats (14 of 14 live checks) |
| V9 Self-contained tokens | Pass | JWTs signed by Supabase; authorization level (aal) read from the signed token |
| V10 OAuth and OIDC | N/A | No third-party sign-in |
| V11 Cryptography | Launch | Supabase handles hashing and TLS; app-level encryption (DMs, sensitive columns, backups) saved for launch |
| V12 Secure communication | Pass | HTTPS and WSS only; HSTS on the admin site |
| V13 Configuration | Pass | No secrets in git (Gitleaks clean); push secret only in the database, unreadable through the API; 16 vulnerable packages fixed to 0 (npm audit) |
| V14 Data protection | Pass / Launch | Ban, mute and terms fields hidden from other students (fixed this phase); download my data; daily cleanup of expired stories, old rate events and old notifications; email never exposed. Field encryption at launch |
| V15 Secure coding and architecture | Pass | Threat model (threat-model.md); dependencies pinned with lockfiles; Dependabot to be turned on in GitHub |
| V16 Logging and error handling | Pass | Every moderator and owner action in audit_log; errors shown to users never include stack traces or SQL |
| V17 WebRTC | N/A | No calls or video chat |

## MASVS 2 (phone app)
| Area | Result | Evidence |
|---|---|---|
| STORAGE | Launch | Session token is in AsyncStorage today; moves to the keychain (expo-secure-store) at launch. No passwords or keys stored on the phone |
| CRYPTO | Launch | No custom crypto; end-to-end DM encryption at launch |
| AUTH | Pass | All authorization is server-side; the app hides moderator screens until two-step is verified, and the server enforces it again |
| NETWORK | Pass | HTTPS and WSS only; Android cleartext traffic off by default in Expo builds. Certificate pinning not used (optional at L2) |
| PLATFORM | Pass | Camera, photo and file permissions asked only when used; no WebViews loading remote code |
| CODE | Pass | Packages up to date with 0 known vulnerabilities; Expo updates signed by EAS |
| RESILIENCE | N/A | Anti-tamper and root detection are for banking-level risk, not needed here |
| PRIVACY | Pass | Photo location stripped; download my data; privacy policy updated; App Store privacy answers listed in the privacy page |

## Tools run
Supabase security advisor, Semgrep (OWASP and JS rule sets), npm audit, Gitleaks, OSV-Scanner (offline), Nuclei (where it could install), a live API attack script (signed out, other school, student), a live two-step attack script (ambassador and owner), a browser test of the admin site with its security headers, and 8 SQL test suites (313 checks).

Not possible here: OWASP ZAP and MobSF need Docker or downloads this workspace blocks. MobSF also needs a built app file, which comes with Phase 5's test build.
