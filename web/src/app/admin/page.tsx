"use client";

import type { Session } from "@supabase/supabase-js";
import { Fragment, useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { APP_NAME } from "@/lib/config";
import { AuditLog } from "./AuditLog";
import { ImportPages } from "./ImportPages";
import { Overview } from "./Overview";
import { Reports } from "./Reports";
import { Schools } from "./Schools";
import { danger, ErrorNote, input, panel, plainError, primary, secondary, table, td, th, useAsk, type School } from "./ui";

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
          {qr ? <img src={qr} alt="Authenticator setup QR code" width={200} height={200} className="self-center bg-[#fff] p-2 rounded-xl border border-line" /> : null}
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

const TABS = [
  ["overview", "Overview"], ["schools", "Schools and users"], ["reports", "Reports"], ["pages", "Import pages"],
  ["services", "Services and costs"], ["filter", "Keyword filter"], ["audit", "Audit log"],
] as const;
type Tab = (typeof TABS)[number][0];
// Tabs that can show one school at a time.
const PER_SCHOOL: Tab[] = ["overview", "schools", "reports", "audit"];

function Dashboard({ email }: { email: string }) {
  useIdleSignOut(30);
  const [view, setView] = useState<{ tab: Tab; school: string }>({ tab: "overview", school: "" });
  const [schools, setSchools] = useState<School[]>([]);
  const [error, setError] = useState<string | null>(null);
  const { tab, school } = view;

  const loadSchools = useCallback(async () => {
    const { data, error: e } = await supabase.from("schools").select("*").order("created_at");
    setError(e ? plainError(e.message) : null);
    if (!e) setSchools((data ?? []) as School[]);
  }, []);
  useEffect(() => { loadSchools(); }, [loadSchools]);

  // Keep the open tab and school in the address so they survive a refresh and can be bookmarked.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const t = TABS.find(([k]) => k === q.get("tab"))?.[0];
    setView({ tab: t ?? "overview", school: q.get("school") ?? "" });
  }, []);
  function go(t: Tab, s: string = school) {
    setView({ tab: t, school: s });
    const u = new URL(window.location.href);
    u.searchParams.set("tab", t);
    if (s) u.searchParams.set("school", s); else u.searchParams.delete("school");
    window.history.replaceState(null, "", u);
  }
  function arrows(e: React.KeyboardEvent) {
    const i = TABS.findIndex(([k]) => k === tab);
    const to = { ArrowRight: (i + 1) % TABS.length, ArrowLeft: (i + TABS.length - 1) % TABS.length, Home: 0, End: TABS.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    go(TABS[to][0]);
    document.getElementById(`tab-${TABS[to][0]}`)?.focus();
  }

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-5 py-8">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <h1 className="text-[28px] font-bold">Owner admin</h1>
        <div className="text-sm text-muted flex flex-wrap items-center gap-3">
          <span className="break-all">{email}</span>
          <button className={secondary} onClick={() => supabase.auth.signOut()}>Sign out</button>
        </div>
      </div>
      <div role="tablist" aria-label="Admin sections" onKeyDown={arrows} className="hidden md:flex gap-1 mb-6 border-b border-line">
        {TABS.map(([k, label]) => (
          <button key={k} id={`tab-${k}`} role="tab" aria-selected={tab === k} aria-controls="panel" tabIndex={tab === k ? 0 : -1} onClick={() => go(k)}
            className={`min-h-11 px-3 -mb-px border-b-[3px] text-[15px] font-medium transition-colors ${tab === k ? "border-apricot text-ink" : "border-transparent text-muted hover:text-ink"}`}>{label}</button>
        ))}
      </div>
      <div className="flex flex-wrap gap-3 mb-6">
        <label className="md:hidden flex-1 min-w-40 flex flex-col gap-1 text-[13px] font-medium text-muted">Section
          <select className={input} value={tab} onChange={(e) => go(e.target.value as Tab)}>{TABS.map(([k, label]) => <option key={k} value={k}>{label}</option>)}</select>
        </label>
        {PER_SCHOOL.includes(tab) && schools.length > 1 ? (
          <label className="flex-1 min-w-40 md:flex-none flex flex-col gap-1 text-[13px] font-medium text-muted">School
            <select className={input} value={school} onChange={(e) => go(tab, e.target.value)}>
              <option value="">All schools</option>
              {schools.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </label>
        ) : null}
      </div>
      <ErrorNote>{error}</ErrorNote>
      <div id="panel" role="tabpanel" aria-label={TABS.find(([k]) => k === tab)?.[1]}>
        {tab === "overview" && <Overview school={school} open={go} />}
        {tab === "schools" && <Schools school={school} schools={schools} reload={loadSchools} />}
        {tab === "reports" && <Reports school={school} />}
        {tab === "pages" && <ImportPages school={school} schools={schools} />}
        {tab === "services" && <Services />}
        {tab === "filter" && <Filter />}
        {tab === "audit" && <AuditLog school={school} />}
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
  const [ask, dialog] = useAsk();
  const load = useCallback(async () => {
    const { data, error } = await supabase.from("services").select("*").order("sort").order("name");
    if (error) setError(plainError(error.message));
    setRows((data ?? []) as Service[]);
  }, []);
  useEffect(() => { load(); }, [load]);

  async function save(id: string, patch: Partial<Service>) {
    setError(null);
    const { error } = await supabase.from("services").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", id);
    if (error) setError(plainError(error.message));
    load();
  }
  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!newName.trim()) return;
    const { error } = await supabase.from("services").insert({ name: newName.trim(), status: "not_yet", sort: (rows.at(-1)?.sort ?? 0) + 10 });
    if (error) return setError(plainError(error.message));
    setNewName("");
    load();
  }
  async function remove(s: Service) {
    if ((await ask({ title: `Remove ${s.name} from the list?`, body: "This only deletes the record here, not your account with them.", confirm: "Remove", dangerous: true })) === null) return;
    const { error } = await supabase.from("services").delete().eq("id", s.id);
    if (error) setError(plainError(error.message));
    load();
  }

  const paying = rows.filter((r) => r.status === "paid");
  const monthlyNow = paying.reduce((a, r) => a + (r.monthly_cost ?? 0) + (r.yearly_cost ?? 0) / 12, 0);
  const launch = rows.filter((r) => r.needed_for_launch);
  const launchMonthly = launch.reduce((a, r) => a + (r.monthly_cost ?? 0) + (r.yearly_cost ?? 0) / 12, 0);
  const launchOnce = launch.reduce((a, r) => a + (r.one_time_cost ?? 0), 0);

  const num = (v: string) => (v.trim() === "" ? 0 : Number(v));
  const field = (s: Service, key: keyof Service, label: string, type: "text" | "number" | "url" | "date" = "text", wide = false) => (
    <label className={`flex flex-col gap-1 text-[13px] font-medium text-muted ${wide ? "sm:col-span-2" : ""}`}>
      {label}
      <input className={input} type={type} step={type === "number" ? "0.01" : undefined} min={type === "number" ? 0 : undefined} defaultValue={(s[key] as string | number | null) ?? ""}
        onBlur={(e) => { const v = type === "number" ? num(e.target.value) : e.target.value.trim() || null; if (v !== (s[key] ?? null)) save(s.id, { [key]: v } as Partial<Service>); }} />
    </label>
  );

  return (
    <div className="grid gap-6">
      {dialog}
      <ErrorNote>{error}</ErrorNote>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className={panel}><div className="text-[13px] text-muted">Spending now</div><div className="text-2xl font-bold tabular">{money(monthlyNow)}<span className="text-[15px] font-medium text-muted"> / month</span></div></div>
        <div className={panel}><div className="text-[13px] text-muted">Needed at launch, ongoing</div><div className="text-2xl font-bold tabular">{money(launchMonthly)}<span className="text-[15px] font-medium text-muted"> / month</span></div></div>
        <div className={panel}><div className="text-[13px] text-muted">Needed at launch, one-time</div><div className="text-2xl font-bold tabular">{money(launchOnce)}</div></div>
      </div>
      <p className="text-sm text-muted">Nothing is upgraded from here. Costs are what each service listed when they were checked; confirm the price before you sign up or upgrade.</p>
      <table className={table}>
        <thead className="text-left border-b border-line">
          <tr><th className={th}>Service</th><th className={th}>What it&apos;s for</th><th className={th}>Status</th><th className={th}>Cost</th><th className={th}>Needed at launch</th><th className={th}><span className="sr-only">Actions</span></th></tr>
        </thead>
        <tbody>
          {rows.map((s) => (
            <Fragment key={s.id}>
              <tr className="border-t border-line align-top">
                <td className="px-4 py-3 font-semibold">{s.url ? <a className="underline decoration-line underline-offset-4 hover:decoration-ink" href={s.url} target="_blank" rel="noreferrer">{s.name}</a> : s.name}<div className="text-[13px] font-normal text-muted">{s.plan}</div></td>
                <td data-label="What it's for" className="px-4 py-3 text-muted">{s.purpose}</td>
                <td data-label="Status" className="px-4 py-3">
                  <select className={input} aria-label={`Status of ${s.name}`} value={s.status} onChange={(e) => save(s.id, { status: e.target.value as Service["status"] })}>
                    {Object.entries(STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                </td>
                <td data-label="Cost" className="px-4 py-3 tabular whitespace-nowrap">
                  {s.monthly_cost ? <div>{money(s.monthly_cost)} / month</div> : null}
                  {s.yearly_cost ? <div>{money(s.yearly_cost)} / year</div> : null}
                  {s.one_time_cost ? <div>{money(s.one_time_cost)} once</div> : null}
                  {!s.monthly_cost && !s.yearly_cost && !s.one_time_cost ? <span className="text-muted">$0</span> : null}
                </td>
                <td data-label="Needed at launch" className="px-4 py-3"><input type="checkbox" className="size-5 accent-action" aria-label={`${s.name} is needed at launch`} checked={s.needed_for_launch} onChange={(e) => save(s.id, { needed_for_launch: e.target.checked })} /></td>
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
        <label className="flex flex-col gap-1 text-[13px] font-medium text-muted">Add a service<input className={`${input} w-full sm:w-64`} value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Name…" /></label>
        <button className={primary} type="submit">Add</button>
      </form>
    </div>
  );
}

function Filter() {
  const [terms, setTerms] = useState<{ term: string; action: string }[]>([]);
  const [term, setTerm] = useState("");
  const [action, setAction] = useState("flag");
  const [error, setError] = useState<string | null>(null);
  const [ask, dialog] = useAsk();
  const load = useCallback(async () => {
    const { data, error: e } = await supabase.from("filter_terms").select("*").order("action").order("term");
    if (e) return setError(plainError(e.message));
    setTerms(data ?? []);
  }, []);
  useEffect(() => { load(); }, [load]);
  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!term.trim()) return;
    const { error: e1 } = await supabase.from("filter_terms").upsert({ term: term.trim().toLowerCase(), action });
    setError(e1 ? plainError(e1.message) : null);
    if (e1) return;
    setTerm(""); load();
  }
  async function remove(t: string) {
    if ((await ask({ title: `Remove “${t}” from the filter?`, body: "Posts with it will go up without being stopped or flagged.", confirm: "Remove", dangerous: true })) === null) return;
    const { error: e } = await supabase.from("filter_terms").delete().eq("term", t);
    setError(e ? plainError(e.message) : null);
    load();
  }
  return (
    <div className={panel}>
      {dialog}
      <p className="text-sm text-muted mb-4">&quot;Block&quot; stops a post or reply from being published. &quot;Flag&quot; publishes it and sends it to moderators to check. Matches whole words and phrases, ignoring case.</p>
      <form onSubmit={add} className="flex flex-wrap gap-2 mb-4">
        <input className={`${input} flex-1 min-w-48 sm:flex-none sm:w-64`} aria-label="Word or phrase" placeholder="Word or phrase" value={term} onChange={(e) => { setTerm(e.target.value); setError(null); }} />
        <select className={input} aria-label="What happens on a match" value={action} onChange={(e) => setAction(e.target.value)}><option value="flag">Flag</option><option value="block">Block</option></select>
        <button className={primary} type="submit">Add</button>
      </form>
      <ErrorNote>{error}</ErrorNote>
      <div className="flex flex-wrap gap-2">
        {terms.map((t) => (
          <span key={t.term} className={`inline-flex items-center text-sm pl-3 pr-1 py-0.5 rounded-full border ${t.action === "block" ? "border-danger/40 text-danger" : "border-warning/40 text-warning"}`}>
            {t.term} · {t.action === "block" ? "Block" : "Flag"}
            <button className="ml-1 inline-flex size-8 items-center justify-center rounded-full text-muted hover:bg-evergreen-soft hover:text-ink" onClick={() => remove(t.term)} aria-label={`Remove ${t.term}`}>×</button>
          </span>
        ))}
      </div>
    </div>
  );
}
