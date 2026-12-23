"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import { btn, cleanDomain, ErrorNote, Failed, fieldLabel, input, isDomain, Loading, Note, panel, plainError, primary, secondary, table, td, th, useAsk, type School } from "./ui";

type Domain = { domain: string; school_id: string };
type UserRow = {
  id: string; display_name: string; handle: string | null; email: string; role: string; class_year: number | null; school_name: string | null;
  banned_at: string | null; muted_until: string | null; created_at: string; last_active: string | null; total: number;
};

export function Schools({ school, schools, reload }: { school: string; schools: School[]; reload: () => void }) {
  const [domains, setDomains] = useState<Domain[]>([]);
  const [waitlist, setWaitlist] = useState<{ domain: string; signups: number }[]>([]);
  const [name, setName] = useState("");
  const [domain, setDomain] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [ask, dialog] = useAsk();

  const load = useCallback(async () => {
    const [d, w] = await Promise.all([supabase.from("school_domains").select("*"), supabase.rpc("owner_waitlist_counts")]);
    const e = d.error ?? w.error;
    if (e) return setError(plainError(e.message));
    setDomains((d.data ?? []) as Domain[]);
    setWaitlist((w.data ?? []) as { domain: string; signups: number }[]);
  }, []);
  useEffect(() => { load(); }, [load]);

  async function addSchool(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null); setNote(null);
    const dom = cleanDomain(domain);
    if (!name.trim()) return setFormError("Enter the school's name.");
    if (!isDomain(dom)) return setFormError("Enter the school's email domain, like mainecc.edu.");
    const taken = domains.find((d) => d.domain === dom);
    if (taken) return setFormError(`${dom} already belongs to ${schools.find((s) => s.id === taken.school_id)?.name ?? "another school"}.`);
    const { data, error: e1 } = await supabase.from("schools").insert({ name: name.trim(), status: "waitlist" }).select().single();
    if (e1) return setFormError(plainError(e1.message));
    const { error: e2 } = await supabase.from("school_domains").insert({ domain: dom, school_id: data.id });
    if (e2) return setFormError(plainError(e2.message));
    setNote(`${name.trim()} was added on the waitlist.`);
    setName(""); setDomain(""); load(); reload();
  }

  async function update(s: School, patch: Partial<School>, done: string) {
    setError(null); setNote(null);
    const { error: e } = await supabase.from("schools").update(patch).eq("id", s.id);
    if (e) { setError(plainError(e.message)); return false; }
    setNote(done);
    reload();
    return true;
  }

  async function changeStatus(s: School, status: School["status"]) {
    if (status === s.status) return;
    const ok = await ask(status === "live"
      ? { title: `Open ${s.name} to students?`, body: "Anyone with an email address at its domains can sign up right away.", confirm: "Make it live" }
      : { title: `Take ${s.name} offline?`, body: "New students go to the waitlist instead of getting in. Students who already joined keep their accounts.", confirm: "Take offline", dangerous: true });
    if (ok !== null) update(s, { status }, status === "live" ? `${s.name} is live.` : `${s.name} is back on the waitlist.`);
  }

  return (
    <div className="grid gap-6">
      {dialog}
      <ErrorNote>{error}</ErrorNote>
      <Note>{note}</Note>
      <table className={table}>
        <thead className="text-left border-b border-line">
          <tr><th className={th}>School</th><th className={th}>Email domains</th><th className={th}>Students only from</th><th className={th}>Status</th></tr>
        </thead>
        <tbody>
          {schools.filter((s) => !school || s.id === school).map((s) => (
            <tr key={s.id} className="border-t border-line align-top">
              <td className={`${td} font-semibold`}>{s.name}{s.is_review_school ? <span className="ml-2 text-[13px] font-normal text-muted">(App Review)</span> : null}</td>
              <td className={td} data-label="Email domains">{domains.filter((d) => d.school_id === s.id).map((d) => d.domain).join(", ") || "None"}</td>
              <td className={td} data-label="Students only from">
                <StudentDomain key={s.student_email_domain ?? ""} school={s} domains={domains.filter((d) => d.school_id === s.id).map((d) => d.domain)}
                  save={(v) => update(s, { student_email_domain: v }, v ? `Only ${v} addresses can join ${s.name} now.` : `Any address at ${s.name}'s domains can join now.`)} />
              </td>
              <td className={td} data-label="Status">
                <select className={input} aria-label={`Status of ${s.name}`} value={s.status} onChange={(e) => changeStatus(s, e.target.value as School["status"])}>
                  <option value="waitlist">Waitlist</option>
                  <option value="live">Live</option>
                </select>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <Users key={school} school={school} />
      <form onSubmit={addSchool} className={`${panel} flex flex-wrap gap-3 items-end`}>
        <h2 className="w-full text-lg font-semibold">Add a school</h2>
        <label className={`${fieldLabel} flex-1 min-w-56`}>School name<input className={input} name="school-name" autoComplete="off" placeholder="Maine Community College" value={name} onChange={(e) => { setName(e.target.value); setFormError(null); }} /></label>
        <label className={`${fieldLabel} flex-1 min-w-56`}>Email domain<input className={input} name="school-domain" autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder="mainecc.edu" value={domain} onChange={(e) => { setDomain(e.target.value); setFormError(null); }} /></label>
        <button className={primary} type="submit">Add to waitlist</button>
        <div className="w-full"><ErrorNote>{formError}</ErrorNote></div>
      </form>
      <div className={panel}>
        <h2 className="text-lg font-semibold mb-2">Waitlist by email domain</h2>
        {waitlist.length ? <ul className="text-[15px]">{waitlist.map((w) => <li key={w.domain}>{w.domain}: {w.signups}</li>)}</ul> : <p className="text-sm text-muted">No waitlist sign-ups yet.</p>}
      </div>
    </div>
  );
}

// Limits sign-up to one address ending. A mistake here locks students out, so it's checked and saved on purpose.
function StudentDomain({ school, domains, save }: { school: School; domains: string[]; save: (v: string | null) => Promise<boolean> }) {
  const saved = school.student_email_domain ?? "";
  const [value, setValue] = useState(saved);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const v = value.trim() ? cleanDomain(value) : "";
    if (v && !isDomain(v)) return setError("Enter a domain like student.mainecc.edu.");
    if (v && !domains.some((d) => v === d || v.endsWith(`.${d}`))) return setError(`It has to end in ${domains.join(" or ") || "one of the school's email domains"}.`);
    setBusy(true);
    await save(v || null);
    setBusy(false);
  }
  return (
    <form onSubmit={submit} className="grid gap-1">
      <div className="flex gap-2">
        <input className={`${input} min-w-0 w-full sm:w-52`} aria-label={`Student email domain for ${school.name}`} autoCapitalize="none" spellCheck={false} value={value} placeholder="Any address" onChange={(e) => { setValue(e.target.value); setError(null); }} />
        {value.trim() !== saved ? <button className={secondary} type="submit" disabled={busy}>Save</button> : null}
      </div>
      <ErrorNote>{error}</ErrorNote>
    </form>
  );
}

const PAGE = 25;
const FILTERS = { all: "Everyone", ambassador: "Ambassadors", banned: "Banned", muted: "Muted", not_set_up: "Not set up yet" };

function Users({ school }: { school: string }) {
  const [rows, setRows] = useState<UserRow[] | null>(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<keyof typeof FILTERS>("all");
  const [page, setPage] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [ask, dialog] = useAsk();
  const latest = useRef(0);

  const load = useCallback(async () => {
    const turn = ++latest.current;
    const { data, error: e } = await supabase.rpc("owner_search_users", { p_school: school || null, p_query: query, p_filter: filter, p_offset: page * PAGE, p_limit: PAGE });
    if (turn !== latest.current) return; // a newer search is already on its way
    setError(e ? plainError(e.message) : null);
    if (!e) setRows((data ?? []) as UserRow[]);
  }, [school, query, filter, page]);
  useEffect(() => { const t = setTimeout(load, query ? 250 : 0); return () => clearTimeout(t); }, [load, query]);

  async function act(u: UserRow, what: "ambassador" | "student" | "ban" | "unban") {
    const who = u.display_name || u.email;
    const answer = await ask({
      ambassador: { title: `Make ${who} an ambassador?`, body: "They can take down posts, mute students and approve pages at their school. They need two-step sign-in first.", confirm: "Make ambassador" },
      student: { title: `Remove ${who} as an ambassador?`, body: "They lose the moderation tools right away.", confirm: "Remove ambassador", dangerous: true },
      ban: { title: `Ban ${who}?`, body: "They're signed out, everything they posted is hidden, and their email can't sign up again. They see the reason you give.", confirm: "Ban", dangerous: true, reasonLabel: "Reason" },
      unban: { title: `Lift the ban on ${who}?`, body: "They can sign in again, and what the ban hid comes back.", confirm: "Lift ban" },
    }[what]);
    if (answer === null) return;
    setActionError(null); setNote(null);
    const { error: e } = await (what === "ban" ? supabase.rpc("owner_ban", { p_user: u.id, p_reason: answer })
      : what === "unban" ? supabase.rpc("owner_unban", { p_user: u.id })
      : supabase.rpc("owner_set_role", { p_user: u.id, p_role: what }));
    if (e) return setActionError(plainError(e.message));
    setNote({ ambassador: `${who} is an ambassador now.`, student: `${who} is no longer an ambassador.`, ban: `${who} is banned.`, unban: `The ban on ${who} is lifted.` }[what]);
    load();
  }

  const total = rows?.[0]?.total ?? 0;
  return (
    <section aria-label="Users" className={panel}>
      {dialog}
      <div className="flex flex-wrap items-end gap-3 mb-4">
        <h2 className="text-lg font-semibold mr-auto">Users</h2>
        <input type="search" className={`${input} w-full sm:w-64`} aria-label="Search users" placeholder="Name, @handle or email" value={query} onChange={(e) => { setQuery(e.target.value); setPage(0); }} />
        <select className={`${input} w-full sm:w-auto`} aria-label="Show" value={filter} onChange={(e) => { setFilter(e.target.value as keyof typeof FILTERS); setPage(0); }}>
          {Object.entries(FILTERS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </div>
      <ErrorNote>{actionError}</ErrorNote>
      <Note>{note}</Note>
      {error ? <Failed error={error} retry={load} /> : !rows ? <Loading /> : !rows.length ? <p className="text-muted py-4">{page ? "No more users." : query || filter !== "all" ? "No one matches." : "No users yet."}</p> : (
        <table className="stack w-full text-[15px]">
          <thead className="text-left text-[13px] text-muted"><tr><th className="py-2 pr-4 font-medium">Name</th>{school ? null : <th className="pr-4 font-medium">School</th>}<th className="pr-4 font-medium">Role</th><th className="pr-4 font-medium">Status</th><th className="pr-4 font-medium">Joined</th><th className="pr-4 font-medium">Last sign-in</th><th><span className="sr-only">Actions</span></th></tr></thead>
          <tbody>
            {rows.map((u) => {
              const muted = u.muted_until && new Date(u.muted_until) > new Date();
              return (
                <tr key={u.id} className="border-t border-line align-top">
                  <td className="py-3 pr-4"><div className="font-semibold">{u.display_name || "(not set up)"}</div><div className="text-[13px] text-muted break-all">{u.email}</div></td>
                  {school ? null : <td className="py-3 pr-4" data-label="School">{u.school_name}</td>}
                  <td className="py-3 pr-4 capitalize" data-label="Role">{u.role}</td>
                  <td className="py-3 pr-4" data-label="Status">{u.banned_at ? <span className="text-danger">Banned</span> : muted ? <span className="text-warning">Muted until {new Date(u.muted_until!).toLocaleDateString()}</span> : "Active"}</td>
                  <td className="py-3 pr-4 tabular" data-label="Joined">{new Date(u.created_at).toLocaleDateString()}</td>
                  <td className="py-3 pr-4 tabular" data-label="Last sign-in">{u.last_active ? new Date(u.last_active).toLocaleDateString() : "Never"}</td>
                  <td className="py-3">
                    <div className="flex flex-wrap gap-2 sm:justify-end">
                      {u.role === "student" && !u.banned_at ? <button className={secondary} aria-label={`Make ${u.display_name || u.email} an ambassador`} onClick={() => act(u, "ambassador")}>Make ambassador</button> : null}
                      {u.role === "ambassador" ? <button className={secondary} aria-label={`Remove ${u.display_name || u.email} as an ambassador`} onClick={() => act(u, "student")}>Remove ambassador</button> : null}
                      {u.role !== "owner" && !u.banned_at ? <button className={`${btn} bg-card text-danger border-line hover:bg-evergreen-soft`} aria-label={`Ban ${u.display_name || u.email}`} onClick={() => act(u, "ban")}>Ban</button> : null}
                      {u.banned_at ? <button className={secondary} aria-label={`Lift the ban on ${u.display_name || u.email}`} onClick={() => act(u, "unban")}>Lift ban</button> : null}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {total > PAGE || page > 0 ? (
        <div className="flex flex-wrap items-center gap-3 mt-4 pt-4 border-t border-line">
          <span className="text-sm text-muted mr-auto tabular">{total ? `${(page * PAGE + 1).toLocaleString()} to ${Math.min(total, (page + 1) * PAGE).toLocaleString()} of ${total.toLocaleString()}` : ""}</span>
          <button className={secondary} disabled={!page} onClick={() => setPage(page - 1)}>Previous</button>
          <button className={secondary} disabled={(page + 1) * PAGE >= total} onClick={() => setPage(page + 1)}>Next</button>
        </div>
      ) : null}
    </section>
  );
}
