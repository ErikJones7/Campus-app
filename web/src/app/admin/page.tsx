"use client";

import type { Session } from "@supabase/supabase-js";
import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { APP_NAME } from "@/lib/config";

type School = { id: string; name: string; short_name: string | null; status: "waitlist" | "live"; is_review_school: boolean; student_email_domain: string | null; anonymous_suggestions: boolean };
type Domain = { domain: string; school_id: string };
type UserRow = { id: string; display_name: string; email: string; role: string; banned_at: string | null; muted_until: string | null; created_at: string };
type QueueItem = { target_type: string; target_id: string; school_id: string; report_count: number; reasons: string[]; details: string[]; last_reported: string; preview: string | null; author_id: string | null; author_name: string | null; hidden: boolean; anonymous: boolean };

const btn = "px-3 py-1.5 rounded-lg text-sm font-semibold border";
const primary = `${btn} bg-[#1F4D3A] text-white border-[#1F4D3A] hover:bg-[#163A2B]`;
const secondary = `${btn} bg-white border-gray-300 hover:bg-gray-50`;
const danger = `${btn} bg-red-700 text-white border-red-700 hover:bg-red-800`;
const input = "border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white";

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
  if (role === null) return <p className="p-10 text-gray-500">Loading…</p>;
  if (role !== "owner")
    return (
      <div className="p-10">
        <p>This area is only for the {APP_NAME} owner.</p>
        <button className={`${secondary} mt-4`} onClick={() => supabase.auth.signOut()}>Sign out</button>
      </div>
    );
  return <Dashboard email={session.user.email ?? ""} />;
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
      <h1 className="text-2xl font-bold mb-2">Owner admin</h1>
      <input className={input} placeholder="Owner email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" />
      <input className={input} placeholder="Password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
      {error ? <p className="text-red-700 text-sm">{error}</p> : null}
      <button className={primary} type="submit">Sign in</button>
    </form>
  );
}

type Tab = "schools" | "reports" | "pages" | "filter" | "audit";

function Dashboard({ email }: { email: string }) {
  const [tab, setTab] = useState<Tab>("schools");
  const tabs: [Tab, string][] = [["schools", "Schools and users"], ["reports", "Reports"], ["pages", "Import pages"], ["filter", "Keyword filter"], ["audit", "Audit log"]];
  return (
    <div className="mx-auto max-w-6xl px-5 py-8">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold">Owner admin</h1>
        <div className="text-sm text-gray-500 flex items-center gap-3">
          {email}
          <button className={secondary} onClick={() => supabase.auth.signOut()}>Sign out</button>
        </div>
      </div>
      <div className="flex gap-2 mb-6">
        {tabs.map(([k, label]) => (
          <button key={k} onClick={() => setTab(k)} className={tab === k ? primary : secondary}>{label}</button>
        ))}
      </div>
      {tab === "schools" && <Schools />}
      {tab === "reports" && <Reports />}
      {tab === "pages" && <ImportPages />}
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
      {error ? <p className="text-red-700 text-sm">{error}</p> : null}
      <table className="w-full text-sm bg-white rounded-xl overflow-hidden border border-gray-200">
        <thead className="bg-gray-50 text-left">
          <tr><th className="p-3">School</th><th className="p-3">Email domains</th><th className="p-3">Students only from</th><th className="p-3">Status</th><th className="p-3">Users</th><th className="p-3">Anonymous suggestions</th><th className="p-3"></th></tr>
        </thead>
        <tbody>
          {schools.map((s) => (
            <tr key={s.id} className="border-t border-gray-100">
              <td className="p-3 font-semibold">{s.name}{s.is_review_school ? <span className="ml-2 text-xs text-gray-500">(App Review)</span> : null}</td>
              <td className="p-3">{domains.filter((d) => d.school_id === s.id).map((d) => d.domain).join(", ")}</td>
              <td className="p-3">
                <input className={`${input} w-48`} defaultValue={s.student_email_domain ?? ""} placeholder="any address on the domain"
                  onBlur={(e) => { const v = e.target.value.trim().toLowerCase(); if (v !== (s.student_email_domain ?? "")) update(s.id, { student_email_domain: v || null }); }} />
              </td>
              <td className="p-3">
                <select className={input} value={s.status} onChange={(e) => update(s.id, { status: e.target.value as School["status"] })}>
                  <option value="waitlist">Waitlist</option>
                  <option value="live">Live</option>
                </select>
              </td>
              <td className="p-3">{counts[s.id] ?? 0}</td>
              <td className="p-3"><input type="checkbox" checked={s.anonymous_suggestions} onChange={(e) => update(s.id, { anonymous_suggestions: e.target.checked })} /></td>
              <td className="p-3"><button className={secondary} onClick={() => setSelected(selected === s.id ? null : s.id)}>{selected === s.id ? "Close" : "Users"}</button></td>
            </tr>
          ))}
        </tbody>
      </table>
      {selected ? <Users schoolId={selected} /> : null}
      <form onSubmit={addSchool} className="bg-white border border-gray-200 rounded-xl p-5 flex flex-wrap gap-3 items-end">
        <div><div className="text-sm font-semibold mb-1">Add a school</div><input className={input} placeholder="School name" value={name} onChange={(e) => setName(e.target.value)} /></div>
        <input className={input} placeholder="Email domain, e.g. mainecc.edu" value={domain} onChange={(e) => setDomain(e.target.value)} />
        <button className={primary} type="submit">Add (starts on waitlist)</button>
      </form>
      <div className="bg-white border border-gray-200 rounded-xl p-5">
        <div className="font-semibold mb-2">Waitlist by email domain</div>
        {waitlist.length ? (
          <ul className="text-sm">{waitlist.map((w) => <li key={w.domain}>{w.domain}: {w.signups}</li>)}</ul>
        ) : <p className="text-sm text-gray-500">No waitlist sign-ups yet.</p>}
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
    <div className="bg-white border border-gray-200 rounded-xl p-5">
      <div className="flex justify-between mb-3">
        <div className="font-semibold">Users</div>
        <div className={`text-sm ${ambassadors < 2 ? "text-amber-700" : "text-gray-500"}`}>{ambassadors} ambassador{ambassadors === 1 ? "" : "s"} (target: at least 2)</div>
      </div>
      {error ? <p className="text-red-700 text-sm mb-2">{error}</p> : null}
      <table className="w-full text-sm">
        <thead className="text-left text-gray-500"><tr><th className="py-2">Name</th><th>Email</th><th>Role</th><th>Status</th><th>Joined</th><th></th></tr></thead>
        <tbody>
          {rows.map((u) => (
            <tr key={u.id} className="border-t border-gray-100">
              <td className="py-2">{u.display_name || "(not set up)"}</td>
              <td>{u.email}</td>
              <td>{u.role}</td>
              <td>{u.banned_at ? <span className="text-red-700">Banned</span> : u.muted_until && new Date(u.muted_until) > new Date() ? <span className="text-amber-700">Muted</span> : "Active"}</td>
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
  const [error, setError] = useState<string | null>(null);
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
      {error ? <p className="text-red-700 text-sm">{error}</p> : null}
      {!items.length ? <p className="text-gray-500">No open reports.</p> : null}
      {items.map((it) => (
        <div key={`${it.target_type}-${it.target_id}`} className="bg-white border border-gray-200 rounded-xl p-4">
          <div className="text-xs text-gray-500 mb-1">
            {schools[it.school_id]} · {it.target_type} · {it.report_count} report{it.report_count > 1 ? "s" : ""} ·{" "}
            <span className={it.reasons.includes("threat") ? "text-red-700 font-semibold" : ""}>{it.reasons.join(", ")}</span>
            {it.hidden ? " · hidden" : ""}
          </div>
          <div className="whitespace-pre-wrap">{it.preview || "(no text)"}</div>
          <div className="text-sm text-gray-500 mt-1">
            By {it.anonymous ? (revealed[it.target_id] ?? "anonymous") : it.author_name ?? "unknown"}
            {it.details.length ? ` · "${it.details[0]}"` : ""}
          </div>
          <div className="flex gap-2 mt-3">
            {it.target_type !== "profile" && !it.hidden ? <button className={danger} onClick={() => call("mod_set_hidden", { p_target_type: it.target_type, p_target_id: it.target_id, p_hidden: true })}>Hide</button> : null}
            <button className={secondary} onClick={() => call("mod_dismiss_target", { p_target_type: it.target_type, p_target_id: it.target_id })}>Dismiss</button>
            {it.author_id ? <button className={secondary} onClick={() => call("mod_mute", { p_user: it.author_id, p_days: 7 })}>Mute 7 days</button> : null}
            {it.author_id ? <button className={danger} onClick={() => { const r = window.prompt("Ban reason:"); if (r) call("owner_ban", { p_user: it.author_id, p_reason: r }); }}>Ban author</button> : null}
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
    <div className="bg-white border border-gray-200 rounded-xl p-5">
      <p className="text-sm text-gray-600 mb-3">
        Copy lists from the school&apos;s public course catalog, club directory and athletics pages. One page per line: <code>kind, name, code or sport</code>.
        Imported pages get the verified mark. Students can claim leadership of clubs and teams from the page.
      </p>
      <select className={`${input} mb-3`} value={schoolId} onChange={(e) => setSchoolId(e.target.value)}>
        <option value="">Choose a school</option>
        {schools.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
      </select>
      <textarea
        className={`${input} w-full h-56 font-mono`}
        placeholder={"class, Introduction to Biology, BIO 101\nclub, Outdoors Club\nteam, Women's Soccer, Soccer"}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <div className="flex items-center gap-3 mt-3">
        <button className={primary} disabled={!schoolId || !rows.length} onClick={go}>Import {rows.length} page{rows.length === 1 ? "" : "s"}</button>
        {result && <span className="text-sm text-gray-700">{result}</span>}
      </div>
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
    <div className="bg-white border border-gray-200 rounded-xl p-5">
      <p className="text-sm text-gray-600 mb-4">&quot;Block&quot; stops a post or comment from being published. &quot;Flag&quot; publishes it and marks it for moderators. Matches whole words and phrases, ignoring case.</p>
      <form onSubmit={add} className="flex gap-2 mb-4">
        <input className={input} placeholder="Word or phrase" value={term} onChange={(e) => setTerm(e.target.value)} />
        <select className={input} value={action} onChange={(e) => setAction(e.target.value)}><option value="flag">Flag</option><option value="block">Block</option></select>
        <button className={primary} type="submit">Add</button>
      </form>
      <div className="flex flex-wrap gap-2">
        {terms.map((t) => (
          <span key={t.term} className={`text-sm px-2 py-1 rounded-full border ${t.action === "block" ? "border-red-300 text-red-800" : "border-amber-300 text-amber-800"}`}>
            {t.term} · {t.action}{" "}
            <button className="ml-1 text-gray-500" onClick={async () => { await supabase.from("filter_terms").delete().eq("term", t.term); load(); }} aria-label={`Remove ${t.term}`}>×</button>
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
    <table className="w-full text-sm bg-white rounded-xl border border-gray-200">
      <thead className="text-left bg-gray-50"><tr><th className="p-3">When</th><th className="p-3">Action</th><th className="p-3">On</th><th className="p-3">Details</th></tr></thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.id} className="border-t border-gray-100">
            <td className="p-3">{new Date(r.created_at).toLocaleString()}</td>
            <td className="p-3">{r.action}</td>
            <td className="p-3">{r.target_type}</td>
            <td className="p-3 text-gray-500">{JSON.stringify(r.details)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
