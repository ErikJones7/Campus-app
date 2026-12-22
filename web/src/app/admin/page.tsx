"use client";

import type { Session } from "@supabase/supabase-js";
import { Fragment, useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { APP_NAME } from "@/lib/config";

type School = { id: string; name: string; short_name: string | null; status: "waitlist" | "live"; is_review_school: boolean; student_email_domain: string | null; anonymous_suggestions: boolean };
type Domain = { domain: string; school_id: string };
type UserRow = { id: string; display_name: string; email: string; role: string; banned_at: string | null; muted_until: string | null; created_at: string };
type QueueItem = { target_type: string; target_id: string; school_id: string; report_count: number; reasons: string[]; details: string[]; last_reported: string; preview: string | null; author_id: string | null; author_name: string | null; hidden: boolean; anonymous: boolean };

const btn = "inline-flex items-center justify-center min-h-10 px-4 rounded-xl text-[15px] font-semibold border transition-colors disabled:opacity-50 disabled:cursor-not-allowed";
const primary = `${btn} bg-evergreen text-white border-evergreen hover:bg-evergreen-dark`;
const secondary = `${btn} bg-white text-ink border-line hover:bg-evergreen-soft`;
const danger = `${btn} bg-danger text-white border-danger hover:bg-danger/90`;
const input = "min-h-10 border border-line rounded-xl px-3 py-2 text-[15px] bg-white text-ink placeholder:text-muted";
const panel = "bg-white border border-line rounded-2xl p-5";
const th = "px-4 py-3 text-[13px] font-medium text-muted";

export default function AdminPage() {
  const [session, setSession] = useState<Session | null>(null);
  const [role, setRole] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setReady(true); });
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!session) { setRole(null); return; }
    supabase.from("profiles").select("role").eq("id", session.user.id).maybeSingle().then(({ data }) => setRole(data?.role ?? "none"));
  }, [session]);

  if (!ready) return null;
  if (!session) return <SignIn />;
  if (role === null) return <p className="p-10 text-muted" aria-live="polite">Loading…</p>;
  if (role !== "owner")
    return (
      <div className="p-10">
        <p>This area is only for the {APP_NAME} owner.</p>
        <button className={`${secondary} mt-4`} onClick={() => supabase.auth.signOut()}>Sign out</button>
      </div>
    );
  return <TwoStepGate><Dashboard email={session.user.email ?? ""} /></TwoStepGate>;
}

// The owner must pass two-step sign-in (authenticator code) before the dashboard loads.
// The database enforces the same rule: owner tools refuse sessions without it.
function TwoStepGate({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<"loading" | "verify" | "setup" | "ok">("loading");
  const [factorId, setFactorId] = useState<string | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const check = useCallback(async () => {
    const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (aal?.currentLevel === "aal2") { setState("ok"); return; }
    const { data: f } = await supabase.auth.mfa.listFactors();
    const verified = f?.totp.find((x) => x.status === "verified");
    if (verified) { setFactorId(verified.id); setState("verify"); return; }
    for (const x of f?.all ?? []) if (x.status === "unverified") await supabase.auth.mfa.unenroll({ factorId: x.id });
    const { data: en, error: e } = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: "Owner authenticator" });
    if (e) { setError(e.message); setState("setup"); return; }
    setFactorId(en.id); setQr(en.totp.qr_code); setSecret(en.totp.secret); setState("setup");
  }, []);
  useEffect(() => { check(); }, [check]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!factorId) return;
    setBusy(true); setError(null);
    const { error: err } = await supabase.auth.mfa.challengeAndVerify({ factorId, code: code.trim() });
    setBusy(false);
    if (err) { setError("That code didn't work. Check the time on your phone and try the newest code."); return; }
    setCode(""); setState("ok");
  }

  if (state === "ok") return <>{children}</>;
  if (state === "loading") return <p className="p-10 text-muted" aria-live="polite">Loading…</p>;
  return (
    <form onSubmit={submit} className="mx-auto max-w-sm px-5 py-20 flex flex-col gap-3">
      <h1 className="text-[28px] font-bold mb-2">{state === "setup" ? "Set up two-step sign-in" : "Enter your code"}</h1>
      {state === "setup" ? (
        <>
          <p className="text-[15px] text-muted">The admin site needs an authenticator app. Scan this with Google Authenticator, Microsoft Authenticator, 1Password or similar, then enter the 6-digit code it shows.</p>
          {qr ? <img src={qr} alt="Authenticator setup QR code" width={200} height={200} className="self-center bg-white p-2 rounded-xl border border-line" /> : null}
          {secret ? <p className="text-[13px] text-muted break-all">Or type this key: <span className="font-mono text-ink">{secret}</span></p> : null}
        </>
      ) : (
        <p className="text-[15px] text-muted">Open your authenticator app and enter the 6-digit code for {APP_NAME}.</p>
      )}
      <label className="flex flex-col gap-1 text-[13px] font-medium text-muted">6-digit code
        <input className={`${input} text-center tracking-[0.4em] text-[22px]`} inputMode="numeric" autoComplete="one-time-code" name="code" value={code} onChange={(e) => setCode(e.target.value.replace(/[^0-9]/g, "").slice(0, 6))} required autoFocus />
      </label>
      {error ? <p role="alert" className="text-danger text-sm">{error}</p> : null}
      <button className={`${primary} mt-2`} type="submit" disabled={busy || code.length !== 6}>{busy ? "Checking…" : "Continue"}</button>
      <button className={secondary} type="button" onClick={() => supabase.auth.signOut()}>Sign out</button>
    </form>
  );
}

// Signs the owner out after 30 minutes without any activity on the admin site.
function useIdleSignOut(minutes = 30) {
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const reset = () => { clearTimeout(timer); timer = setTimeout(() => supabase.auth.signOut(), minutes * 60_000); };
    const events = ["mousemove", "keydown", "click", "scroll", "touchstart"];
    events.forEach((ev) => window.addEventListener(ev, reset, { passive: true }));
    reset();
    return () => { clearTimeout(timer); events.forEach((ev) => window.removeEventListener(ev, reset)); };
  }, [minutes]);
}

function SignIn() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  async function go(e: React.FormEvent) {
    e.preventDefault();
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) setError("Wrong email or password.");
  }
  return (
    <form onSubmit={go} className="mx-auto max-w-sm px-5 py-20 flex flex-col gap-3">
      <h1 className="text-[28px] font-bold mb-2">Owner admin</h1>
      <label className="flex flex-col gap-1 text-[13px] font-medium text-muted">Email<input className={input} type="email" name="email" spellCheck={false} value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" required /></label>
      <label className="flex flex-col gap-1 text-[13px] font-medium text-muted">Password<input className={input} type="password" name="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required /></label>
      {error ? <p role="alert" className="text-danger text-sm">{error}</p> : null}
      <button className={`${primary} mt-2`} type="submit">Sign in</button>
    </form>
  );
}

type Tab = "schools" | "reports" | "pages" | "services" | "filter" | "audit";

function Dashboard({ email }: { email: string }) {
  useIdleSignOut(30);
  const [tab, setTabState] = useState<Tab>("schools");
  // Keep the open tab in the address so it survives a refresh and can be bookmarked.
  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get("tab") as Tab | null;
    if (t && ["schools", "reports", "pages", "services", "filter", "audit"].includes(t)) setTabState(t);
  }, []);
  const setTab = (t: Tab) => {
    setTabState(t);
    const u = new URL(window.location.href);
    u.searchParams.set("tab", t);
    window.history.replaceState(null, "", u);
  };
  const tabs: [Tab, string][] = [["schools", "Schools and users"], ["reports", "Reports"], ["pages", "Import pages"], ["services", "Services and costs"], ["filter", "Keyword filter"], ["audit", "Audit log"]];
  return (
    <div className="mx-auto max-w-6xl px-5 py-8">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-[28px] font-bold">Owner admin</h1>
        <div className="text-sm text-muted flex items-center gap-3">
          {email}
          <button className={secondary} onClick={() => supabase.auth.signOut()}>Sign out</button>
        </div>
      </div>
      <div role="tablist" aria-label="Admin sections" className="flex flex-wrap gap-1 mb-8 border-b border-line">
        {tabs.map(([k, label]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`min-h-11 px-3 -mb-px border-b-[3px] text-[15px] transition-colors ${tab === k ? "border-apricot text-ink font-medium" : "border-transparent text-muted font-medium hover:text-ink"}`}>{label}</button>
        ))}
      </div>
      {tab === "schools" && <Schools />}
      {tab === "reports" && <Reports />}
      {tab === "pages" && <ImportPages />}
      {tab === "services" && <Services />}
      {tab === "filter" && <Filter />}
      {tab === "audit" && <Audit />}
    </div>
  );
}

function Schools() {
  const [schools, setSchools] = useState<School[]>([]);
  const [domains, setDomains] = useState<Domain[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [waitlist, setWaitlist] = useState<{ domain: string; signups: number }[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [domain, setDomain] = useState("");
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [{ data: s }, { data: d }, { data: p }, { data: w }] = await Promise.all([
      supabase.from("schools").select("*").order("created_at"),
      supabase.from("school_domains").select("*"),
      supabase.from("profiles").select("school_id"),
      supabase.rpc("owner_waitlist_counts"),
    ]);
    setSchools((s ?? []) as School[]);
    setDomains((d ?? []) as Domain[]);
    const c: Record<string, number> = {};
    (p ?? []).forEach((r: { school_id: string }) => (c[r.school_id] = (c[r.school_id] ?? 0) + 1));
    setCounts(c);
    setWaitlist((w ?? []) as { domain: string; signups: number }[]);
  }, []);

  useEffect(() => { load(); }, [load]);

  async function addSchool(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const dom = domain.trim().toLowerCase().replace(/^@/, "");
    if (!name.trim() || !dom.includes(".")) return setError("Enter a school name and its email domain, like mainecc.edu.");
    const { data, error } = await supabase.from("schools").insert({ name: name.trim(), status: "waitlist" }).select().single();
    if (error) return setError(error.message);
    const { error: e2 } = await supabase.from("school_domains").insert({ domain: dom, school_id: data.id });
    if (e2) return setError(e2.message);
    setName(""); setDomain(""); load();
  }

  async function update(id: string, patch: Partial<School>) {
    const { error } = await supabase.from("schools").update(patch).eq("id", id);
    if (error) setError(error.message);
    load();
  }

  return (
    <div className="grid gap-6">
      {error ? <p className="text-danger text-sm">{error}</p> : null}
      <table className="w-full text-[15px] bg-white rounded-2xl overflow-hidden border border-line">
        <thead className="text-left border-b border-line">
          <tr><th className={th}>School</th><th className={th}>Email domains</th><th className={th}>Students only from</th><th className={th}>Status</th><th className={th}>Users</th><th className={th}><span className="sr-only">Actions</span></th></tr>
        </thead>
        <tbody>
          {schools.map((s) => (
            <tr key={s.id} className="border-t border-line">
              <td className="px-4 py-3 font-semibold">{s.name}{s.is_review_school ? <span className="ml-2 text-[13px] text-muted">(App Review)</span> : null}</td>
              <td className="px-4 py-3">{domains.filter((d) => d.school_id === s.id).map((d) => d.domain).join(", ")}</td>
              <td className="px-4 py-3">
                <input className={`${input} w-48`} aria-label={`Student email domain for ${s.name}`} spellCheck={false} defaultValue={s.student_email_domain ?? ""} placeholder="Any address…"
                  onBlur={(e) => { const v = e.target.value.trim().toLowerCase(); if (v !== (s.student_email_domain ?? "")) update(s.id, { student_email_domain: v || null }); }} />
              </td>
              <td className="px-4 py-3">
                <select className={input} aria-label={`Status of ${s.name}`} value={s.status} onChange={(e) => update(s.id, { status: e.target.value as School["status"] })}>
                  <option value="waitlist">Waitlist</option>
                  <option value="live">Live</option>
                </select>
              </td>
              <td className="px-4 py-3 tabular">{counts[s.id] ?? 0}</td>
              <td className="px-4 py-3"><button className={secondary} aria-expanded={selected === s.id} onClick={() => setSelected(selected === s.id ? null : s.id)}>{selected === s.id ? "Close" : "Users"}</button></td>
            </tr>
          ))}
        </tbody>
      </table>
      {selected ? <Users schoolId={selected} /> : null}
      <form onSubmit={addSchool} className={`${panel} flex flex-wrap gap-3 items-end`}>
        <h2 className="w-full text-lg font-semibold">Add a school</h2>
        <label className="flex flex-col gap-1 text-[13px] font-medium text-muted">School name<input className={input} name="school-name" autoComplete="off" placeholder="e.g. Maine Community College…" value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label className="flex flex-col gap-1 text-[13px] font-medium text-muted">Email domain<input className={input} name="school-domain" autoComplete="off" spellCheck={false} placeholder="e.g. mainecc.edu…" value={domain} onChange={(e) => setDomain(e.target.value)} /></label>
        <button className={primary} type="submit">Add (starts on waitlist)</button>
      </form>
      <div className={`${panel}`}>
        <h2 className="text-lg font-semibold mb-2">Waitlist by email domain</h2>
        {waitlist.length ? (
          <ul className="text-sm">{waitlist.map((w) => <li key={w.domain}>{w.domain}: {w.signups}</li>)}</ul>
        ) : <p className="text-sm text-muted">No waitlist sign-ups yet.</p>}
      </div>
    </div>
  );
}

function Users({ schoolId }: { schoolId: string }) {
  const [rows, setRows] = useState<UserRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc("owner_list_users", { p_school: schoolId });
    if (error) setError(error.message);
    setRows((data ?? []) as UserRow[]);
  }, [schoolId]);
  useEffect(() => { load(); }, [load]);

  async function call(fn: string, args: Record<string, unknown>) {
    const { error } = await supabase.rpc(fn, args);
    if (error) setError(error.message);
    load();
  }

  const ambassadors = rows.filter((r) => r.role === "ambassador").length;
  return (
    <div className={`${panel}`}>
      <div className="flex justify-between mb-3">
        <h2 className="text-lg font-semibold">Users</h2>
        <div className={`text-sm ${ambassadors < 2 ? "text-warning" : "text-muted"}`}>{ambassadors} ambassador{ambassadors === 1 ? "" : "s"} (target: at least 2)</div>
      </div>
      {error ? <p className="text-danger text-sm mb-2">{error}</p> : null}
      <table className="w-full text-sm">
        <thead className="text-left text-[13px] font-medium text-muted"><tr><th className="py-2 font-medium">Name</th><th className="font-medium">Email</th><th className="font-medium">Role</th><th className="font-medium">Status</th><th className="font-medium">Joined</th><th><span className="sr-only">Actions</span></th></tr></thead>
        <tbody>
          {rows.map((u) => (
            <tr key={u.id} className="border-t border-line">
              <td className="py-2">{u.display_name || "(not set up)"}</td>
              <td>{u.email}</td>
              <td>{u.role}</td>
              <td>{u.banned_at ? <span className="text-danger">Banned</span> : u.muted_until && new Date(u.muted_until) > new Date() ? <span className="text-warning">Muted</span> : "Active"}</td>
              <td>{new Date(u.created_at).toLocaleDateString()}</td>
              <td className="py-2 flex gap-2 justify-end">
                {u.role === "student" ? <button className={secondary} onClick={() => call("owner_set_role", { p_user: u.id, p_role: "ambassador" })}>Make ambassador</button> : null}
                {u.role === "ambassador" ? <button className={secondary} onClick={() => call("owner_set_role", { p_user: u.id, p_role: "student" })}>Remove ambassador</button> : null}
                {u.role !== "owner" && !u.banned_at ? (
                  <button className={danger} onClick={() => { const reason = window.prompt(`Ban ${u.display_name || u.email}? Enter a reason:`); if (reason) call("owner_ban", { p_user: u.id, p_reason: reason }); }}>Ban</button>
                ) : null}
                {u.banned_at ? <button className={secondary} onClick={() => call("owner_unban", { p_user: u.id })}>Unban</button> : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Reports() {
  const [items, setItems] = useState<QueueItem[]>([]);
  const [schools, setSchools] = useState<Record<string, string>>({});
  const [revealed, setRevealed] = useState<Record<string, string>>({});
  const [context, setContext] = useState<Record<string, { id: string; sender_name: string | null; body: string | null; has_media: boolean; is_reported: boolean }[]>>({});
  const [error, setError] = useState<string | null>(null);
  async function showContext(id: string) {
    const { data, error } = await supabase.rpc("mod_message_context", { p_message: id });
    if (error) return setError(error.message);
    setContext((c) => ({ ...c, [id]: data ?? [] }));
  }
  const load = useCallback(async () => {
    const [{ data, error }, { data: s }] = await Promise.all([supabase.rpc("mod_report_queue_named"), supabase.from("schools").select("id,name")]);
    if (error) setError(error.message);
    setItems((data ?? []) as QueueItem[]);
    setSchools(Object.fromEntries((s ?? []).map((x: { id: string; name: string }) => [x.id, x.name])));
  }, []);
  useEffect(() => { load(); }, [load]);

  async function call(fn: string, args: Record<string, unknown>) {
    const { error } = await supabase.rpc(fn, args);
    if (error) setError(error.message);
    load();
  }

  async function reveal(id: string) {
    if (!window.confirm("Reveal who wrote this anonymous suggestion? This is logged in the audit log.")) return;
    const { data, error } = await supabase.rpc("owner_reveal_author", { p_suggestion: id });
    if (error) return setError(error.message);
    const r = (data ?? [])[0];
    setRevealed((m) => ({ ...m, [id]: r ? `${r.display_name} (${r.email})` : "Unknown" }));
  }

  return (
    <div className="grid gap-3">
      {error ? <p className="text-danger text-sm">{error}</p> : null}
      {!items.length ? <p className="text-muted">No open reports. New reports from every school show up here.</p> : null}
      {items.map((it) => (
        <div key={`${it.target_type}-${it.target_id}`} className={`${panel} p-4`}>
          <div className="text-[13px] text-muted mb-1">
            {schools[it.school_id]} · {it.target_type} · {it.report_count} report{it.report_count > 1 ? "s" : ""} ·{" "}
            <span className={it.reasons.includes("threat") ? "text-danger font-semibold" : ""}>{it.reasons.join(", ")}</span>
            {it.hidden ? " · hidden" : ""}
          </div>
          <div className="whitespace-pre-wrap">{it.preview || "(no text)"}</div>
          {it.target_type === "message" && context[it.target_id] ? (
            <div className="mt-2 rounded-lg bg-evergreen-soft p-3 text-sm grid gap-1">
              {context[it.target_id].map((m) => (
                <div key={m.id} className={m.is_reported ? "font-semibold" : ""}>
                  {m.sender_name ?? "Student"}: {m.body ?? (m.has_media ? "[photo, video or file]" : "")}{m.is_reported ? "  (reported)" : ""}
                </div>
              ))}
            </div>
          ) : null}
          <div className="text-sm text-muted mt-1">
            By {it.anonymous ? (revealed[it.target_id] ?? "anonymous") : it.author_name ?? "unknown"}
            {it.details.length ? ` · "${it.details[0]}"` : ""}
          </div>
          <div className="flex gap-2 mt-3">
            {it.target_type !== "profile" && !it.hidden ? <button className={danger} onClick={() => call("mod_set_hidden", { p_target_type: it.target_type, p_target_id: it.target_id, p_hidden: true })}>Hide</button> : null}
            <button className={secondary} onClick={() => call("mod_dismiss_target", { p_target_type: it.target_type, p_target_id: it.target_id })}>Dismiss</button>
            {it.author_id ? <button className={secondary} onClick={() => call("mod_mute", { p_user: it.author_id, p_days: 7 })}>Mute 7 days</button> : null}
            {it.author_id ? <button className={danger} onClick={() => { const r = window.prompt("Ban reason:"); if (r) call("owner_ban", { p_user: it.author_id, p_reason: r }); }}>Ban author</button> : null}
            {it.target_type === "message" && !context[it.target_id] ? <button className={secondary} onClick={() => showContext(it.target_id)}>Show 5 messages before and after (logged)</button> : null}
            {it.anonymous && !revealed[it.target_id] ? <button className={secondary} onClick={() => reveal(it.target_id)}>Reveal author (logged)</button> : null}
          </div>
        </div>
      ))}
    </div>
  );
}

// Pre-load class, club and team pages from a school's public course catalog, club directory and athletics site.
// One page per line: kind, name, code or sport. Example: class, Introduction to Biology, BIO 101
function ImportPages() {
  const [schools, setSchools] = useState<School[]>([]);
  const [schoolId, setSchoolId] = useState("");
  const [text, setText] = useState("");
  const [result, setResult] = useState<string | null>(null);
  useEffect(() => {
    supabase.from("schools").select("*").order("name").then(({ data }) => setSchools((data ?? []) as School[]));
  }, []);
  const rows = text
    .split("\n")
    .map((l) => l.split(/,|\t/).map((x) => x.trim()))
    .filter((c) => c.length >= 2 && ["class", "club", "team"].includes(c[0].toLowerCase()))
    .map(([kind, name, extra]) => {
      const k = kind.toLowerCase();
      return { kind: k, name, code: k === "class" ? extra ?? null : null, sport: k === "team" ? extra ?? null : null };
    });
  async function go() {
    setResult(null);
    const { data, error } = await supabase.rpc("owner_import_groups", { p_school: schoolId, p_rows: rows });
    setResult(error ? error.message : `Added ${data} new page${data === 1 ? "" : "s"}. Pages that already existed were skipped.`);
  }
  return (
    <div className={`${panel}`}>
      <p className="text-sm text-muted mb-3">
        Copy lists from the school&apos;s public course catalog, club directory and athletics pages. One page per line: <code>kind, name, code or sport</code>.
        Imported pages get the verified mark. Students can claim leadership of clubs and teams from the page.
      </p>
      <select className={`${input} mb-3`} aria-label="School to import into" value={schoolId} onChange={(e) => setSchoolId(e.target.value)}>
        <option value="">Choose a school</option>
        {schools.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
      </select>
      <textarea
        aria-label="Pages to import, one per line"
        spellCheck={false}
        className={`${input} w-full h-56 font-mono`}
        placeholder={"class, Introduction to Biology, BIO 101\nclub, Outdoors Club\nteam, Women's Soccer, Soccer"}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <div className="flex items-center gap-3 mt-3">
        <button className={primary} disabled={!schoolId || !rows.length} onClick={go}>Import {rows.length} page{rows.length === 1 ? "" : "s"}</button>
        {result && <span className="text-sm text-muted">{result}</span>}
      </div>
    </div>
  );
}

type Service = {
  id: string; name: string; purpose: string | null; plan: string | null; status: "free" | "paid" | "not_yet" | "not_used";
  monthly_cost: number | null; yearly_cost: number | null; one_time_cost: number | null; limits: string | null;
  upgrade_option: string | null; needed_for_launch: boolean; url: string | null; notes: string | null; sort: number; checked_on: string | null;
};
const STATUS_LABEL: Record<Service["status"], string> = { free: "Free plan", paid: "Paying", not_yet: "Not signed up yet", not_used: "Not used" };
const money = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 });

// Every third-party service the app relies on, what it costs now, and what an upgrade would cost.
// Nothing here buys or upgrades anything: it's a record the owner keeps up to date.
function Services() {
  const [rows, setRows] = useState<Service[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [newName, setNewName] = useState("");
  const load = useCallback(async () => {
    const { data, error } = await supabase.from("services").select("*").order("sort").order("name");
    if (error) setError(error.message);
    setRows((data ?? []) as Service[]);
  }, []);
  useEffect(() => { load(); }, [load]);

  async function save(id: string, patch: Partial<Service>) {
    setError(null);
    const { error } = await supabase.from("services").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", id);
    if (error) setError(error.message);
    load();
  }
  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!newName.trim()) return;
    const { error } = await supabase.from("services").insert({ name: newName.trim(), status: "not_yet", sort: (rows.at(-1)?.sort ?? 0) + 10 });
    if (error) return setError(error.message);
    setNewName("");
    load();
  }
  async function remove(s: Service) {
    if (!window.confirm(`Remove ${s.name} from the list? This only deletes the record here, not your account with them.`)) return;
    const { error } = await supabase.from("services").delete().eq("id", s.id);
    if (error) setError(error.message);
    load();
  }

  const paying = rows.filter((r) => r.status === "paid");
  const monthlyNow = paying.reduce((a, r) => a + (r.monthly_cost ?? 0) + (r.yearly_cost ?? 0) / 12, 0);
  const launch = rows.filter((r) => r.needed_for_launch);
  const launchMonthly = launch.reduce((a, r) => a + (r.monthly_cost ?? 0) + (r.yearly_cost ?? 0) / 12, 0);
  const launchOnce = launch.reduce((a, r) => a + (r.one_time_cost ?? 0), 0);

  const num = (v: string) => (v.trim() === "" ? null : Number(v));
  const field = (s: Service, key: keyof Service, label: string, type: "text" | "number" | "url" | "date" = "text", wide = false) => (
    <label className={`flex flex-col gap-1 text-[13px] font-medium text-muted ${wide ? "sm:col-span-2" : ""}`}>
      {label}
      <input className={input} type={type} step={type === "number" ? "0.01" : undefined} min={type === "number" ? 0 : undefined} defaultValue={(s[key] as string | number | null) ?? ""}
        onBlur={(e) => { const v = type === "number" ? num(e.target.value) : e.target.value.trim() || null; if (v !== (s[key] ?? null)) save(s.id, { [key]: v } as Partial<Service>); }} />
    </label>
  );

  return (
    <div className="grid gap-6">
      {error ? <p role="alert" className="text-danger text-sm">{error}</p> : null}
      <div className="grid gap-3 sm:grid-cols-3">
        <div className={panel}><div className="text-[13px] text-muted">Spending now</div><div className="text-2xl font-bold tabular">{money(monthlyNow)}<span className="text-[15px] font-medium text-muted"> / month</span></div></div>
        <div className={panel}><div className="text-[13px] text-muted">Needed at launch, ongoing</div><div className="text-2xl font-bold tabular">{money(launchMonthly)}<span className="text-[15px] font-medium text-muted"> / month</span></div></div>
        <div className={panel}><div className="text-[13px] text-muted">Needed at launch, one-time</div><div className="text-2xl font-bold tabular">{money(launchOnce)}</div></div>
      </div>
      <p className="text-sm text-muted">Nothing is upgraded from here. Costs are what each service listed when they were checked; confirm the price before you sign up or upgrade.</p>
      <table className="w-full text-[15px] bg-white rounded-2xl overflow-hidden border border-line">
        <thead className="text-left border-b border-line">
          <tr><th className={th}>Service</th><th className={th}>What it&apos;s for</th><th className={th}>Status</th><th className={th}>Cost</th><th className={th}>Needed at launch</th><th className={th}><span className="sr-only">Actions</span></th></tr>
        </thead>
        <tbody>
          {rows.map((s) => (
            <Fragment key={s.id}>
              <tr className="border-t border-line align-top">
                <td className="px-4 py-3 font-semibold">{s.url ? <a className="underline decoration-line underline-offset-4 hover:decoration-ink" href={s.url} target="_blank" rel="noreferrer">{s.name}</a> : s.name}<div className="text-[13px] font-normal text-muted">{s.plan}</div></td>
                <td className="px-4 py-3 text-muted">{s.purpose}</td>
                <td className="px-4 py-3">
                  <select className={input} aria-label={`Status of ${s.name}`} value={s.status} onChange={(e) => save(s.id, { status: e.target.value as Service["status"] })}>
                    {Object.entries(STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                </td>
                <td className="px-4 py-3 tabular whitespace-nowrap">
                  {s.monthly_cost ? <div>{money(s.monthly_cost)} / month</div> : null}
                  {s.yearly_cost ? <div>{money(s.yearly_cost)} / year</div> : null}
                  {s.one_time_cost ? <div>{money(s.one_time_cost)} once</div> : null}
                  {!s.monthly_cost && !s.yearly_cost && !s.one_time_cost ? <span className="text-muted">$0</span> : null}
                </td>
                <td className="px-4 py-3"><input type="checkbox" className="size-5 accent-[#1F4D3A]" aria-label={`${s.name} is needed at launch`} checked={s.needed_for_launch} onChange={(e) => save(s.id, { needed_for_launch: e.target.checked })} /></td>
                <td className="px-4 py-3"><button className={secondary} aria-expanded={open === s.id} onClick={() => setOpen(open === s.id ? null : s.id)}>{open === s.id ? "Close" : "Edit"}</button></td>
              </tr>
              {open === s.id ? (
                <tr className="bg-evergreen-soft/40">
                  <td colSpan={6} className="px-4 py-4">
                    <div className="grid gap-3 sm:grid-cols-4">
                      {field(s, "name", "Name")}
                      {field(s, "plan", "Current plan")}
                      {field(s, "purpose", "What it's for", "text", true)}
                      {field(s, "monthly_cost", "Monthly cost ($)", "number")}
                      {field(s, "yearly_cost", "Yearly cost ($)", "number")}
                      {field(s, "one_time_cost", "One-time cost ($)", "number")}
                      {field(s, "checked_on", "Price checked on", "date")}
                      {field(s, "limits", "Free plan limits", "text", true)}
                      {field(s, "upgrade_option", "Upgrade option and price", "text", true)}
                      {field(s, "url", "Pricing page", "url", true)}
                      {field(s, "notes", "Notes", "text", true)}
                    </div>
                    <div className="mt-4"><button className={danger} onClick={() => remove(s)}>Remove from list</button></div>
                  </td>
                </tr>
              ) : null}
            </Fragment>
          ))}
        </tbody>
      </table>
      <form onSubmit={add} className={`${panel} flex flex-wrap gap-3 items-end`}>
        <label className="flex flex-col gap-1 text-[13px] font-medium text-muted">Add a service<input className={`${input} w-64`} value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Name…" /></label>
        <button className={primary} type="submit">Add</button>
      </form>
    </div>
  );
}

function Filter() {
  const [terms, setTerms] = useState<{ term: string; action: string }[]>([]);
  const [term, setTerm] = useState("");
  const [action, setAction] = useState("flag");
  const load = useCallback(async () => {
    const { data } = await supabase.from("filter_terms").select("*").order("action").order("term");
    setTerms(data ?? []);
  }, []);
  useEffect(() => { load(); }, [load]);
  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!term.trim()) return;
    await supabase.from("filter_terms").upsert({ term: term.trim().toLowerCase(), action });
    setTerm(""); load();
  }
  return (
    <div className={`${panel}`}>
      <p className="text-sm text-muted mb-4">&quot;Block&quot; stops a post or comment from being published. &quot;Flag&quot; publishes it and marks it for moderators. Matches whole words and phrases, ignoring case.</p>
      <form onSubmit={add} className="flex gap-2 mb-4">
        <input className={input} aria-label="Word or phrase" placeholder="Word or phrase…" value={term} onChange={(e) => setTerm(e.target.value)} />
        <select className={input} aria-label="What happens on a match" value={action} onChange={(e) => setAction(e.target.value)}><option value="flag">Flag</option><option value="block">Block</option></select>
        <button className={primary} type="submit">Add</button>
      </form>
      <div className="flex flex-wrap gap-2">
        {terms.map((t) => (
          <span key={t.term} className={`text-sm px-2 py-1 rounded-full border ${t.action === "block" ? "border-danger/40 text-danger" : "border-warning/40 text-warning"}`}>
            {t.term} · {t.action}{" "}
            <button className="ml-1 inline-flex size-6 items-center justify-center rounded-full text-muted hover:bg-evergreen-soft hover:text-ink" onClick={async () => { if (!window.confirm(`Remove "${t.term}" from the filter?`)) return; await supabase.from("filter_terms").delete().eq("term", t.term); load(); }} aria-label={`Remove ${t.term}`}>×</button>
          </span>
        ))}
      </div>
    </div>
  );
}

function Audit() {
  const [rows, setRows] = useState<{ id: number; action: string; target_type: string | null; created_at: string; details: Record<string, unknown> }[]>([]);
  useEffect(() => {
    supabase.from("audit_log").select("*").order("created_at", { ascending: false }).limit(200).then(({ data }) => setRows(data ?? []));
  }, []);
  return (
    <table className="w-full text-[15px] bg-white rounded-2xl overflow-hidden border border-line">
      <thead className="text-left border-b border-line"><tr><th className={th}>When</th><th className={th}>Action</th><th className={th}>On</th><th className={th}>Details</th></tr></thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.id} className="border-t border-line">
            <td className="px-4 py-3">{new Date(r.created_at).toLocaleString()}</td>
            <td className="px-4 py-3">{r.action}</td>
            <td className="px-4 py-3">{r.target_type}</td>
            <td className="px-4 py-3 text-muted">{JSON.stringify(r.details)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
