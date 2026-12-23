"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import { Failed, input, Loading, plainError, secondary, table, td, th } from "./ui";

type Entry = {
  id: number; created_at: string; action: string; target_type: string | null; target_id: string | null; details: Record<string, unknown>;
  school_name: string | null; actor_name: string; target_name: string | null; person_name: string | null;
};
const PAGE = 50;
const TYPE: Record<string, string> = { comment: "reply", profile: "profile", group: "page", honor: "award" };
const CHANGED: Record<string, string> = {
  status: "status", student_email_domain: "students only from", monthly_cost: "monthly cost", yearly_cost: "yearly cost", one_time_cost: "one-time cost",
  needed_for_launch: "needed at launch", upgrade_option: "upgrade option", anonymous_suggestions: "anonymous suggestions",
};
const show = (v: unknown) => (v === null || v === "" ? "nothing" : v === true ? "yes" : v === false ? "no" : String(v));

// One log line in words, to read after the name of whoever did it.
function inWords(e: Entry): string {
  const d = e.details ?? {};
  const type = TYPE[e.target_type ?? ""] ?? e.target_type ?? "item";
  const what = e.target_name ? `“${e.target_name}”` : `a ${type} that no longer exists`;
  const by = e.person_name ? ` by ${e.person_name}` : "";
  const student = e.target_name ?? "a deleted account";
  const named = d.name ? `“${d.name}”` : "an item";
  const changes = Object.entries((d.changed ?? {}) as Record<string, unknown>).map(([k, v]) => `${CHANGED[k] ?? k.replace(/_/g, " ")} to ${show(v)}`).join(", ");
  switch (e.action) {
    case "hide": return `took down the ${type} ${what}${by}`;
    case "unhide": return `put back the ${type} ${what}${by}`;
    case "dismiss_reports": return `dismissed reports on the ${type} ${what}${by}`;
    case "mute": return Number(d.days) ? `muted ${student} for ${d.days} day${Number(d.days) === 1 ? "" : "s"}` : `unmuted ${student}`;
    case "ban": return `banned ${student}${d.reason ? `. Reason: ${d.reason}` : ""}`;
    case "unban": return `lifted the ban on ${student}`;
    case "set_role": return d.role === "ambassador" ? `made ${student} an ambassador` : `removed ${student} as an ambassador`;
    case "set_class_year": return `changed ${student}'s class year${d.year ? ` to ${d.year}` : ""}`;
    case "clear_profile": return `cleared the profile of ${student}`;
    case "remove_honor": return `removed an award from ${student}`;
    case "verify_honor": return `verified the award ${what}${by}`;
    case "unverify_honor": return `removed the verified mark from the award ${what}${by}`;
    case "verify_group": return `verified the page ${what}`;
    case "unverify_group": return `removed the verified mark from the page ${what}`;
    case "merge_group": return `merged the page ${what} into another page`;
    case "approve_leader": return `approved ${e.person_name ?? "someone"} to lead ${what}`;
    case "decline_leader": return `declined ${e.person_name ?? "someone"}'s request to lead ${what}`;
    case "set_member": return `made ${e.person_name ?? "someone"} a ${d.role ?? "member"} of ${what}`;
    case "set_social_manager": return d.on === false ? `removed ${e.person_name ?? "someone"} as social media manager of ${what}` : `made ${e.person_name ?? "someone"} a social media manager of ${what}`;
    case "hand_over_page": return `handed ${what} over to ${e.person_name ?? "someone"}`;
    case "update_group": return `edited the page ${what}`;
    case "threat_reported": return `reported a threat in the ${type} ${what}${by}`;
    case "dismiss_report": return "dismissed a report";
    case "import_groups": return `imported ${d.count ?? 0} pages`;
    case "reveal_anonymous_author": return `looked up who wrote an anonymous suggestion`;
    case "view_reported_message": return "read the messages around a reported message";
    case "insert_filter_term": return `added ${named} to the word filter (${d.does})`;
    case "update_filter_term": return `changed ${named} in the word filter to ${d.does}`;
    case "delete_filter_term": return `removed ${named} from the word filter`;
    case "insert_service": return `added the service ${named}`;
    case "update_service": return `changed the service ${named}: ${changes}`;
    case "delete_service": return `removed the service ${named}`;
    case "insert_school": return `added the school ${named}`;
    case "update_school": return `changed ${named}: ${changes}`;
    case "delete_school": return `removed the school ${named}`;
    case "insert_domain": return `added the email domain ${named}`;
    case "update_domain": return `changed the email domain ${named}`;
    case "delete_domain": return `removed the email domain ${named}`;
    default: return `${e.action.replace(/_/g, " ")}${e.target_name ? ` ${what}` : ""}`;
  }
}

export function AuditLog({ school }: { school: string }) {
  const [rows, setRows] = useState<Entry[] | null>(null);
  const [query, setQuery] = useState("");
  const [more, setMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(0);

  const load = useCallback(async (before: number | null) => {
    const turn = ++latest.current;
    const { data, error: e } = await supabase.rpc("audit_entries", { p_search: query || null, p_before: before, p_limit: PAGE, p_school: school || null });
    if (turn !== latest.current) return;
    setError(e ? plainError(e.message) : null);
    if (e) return;
    const list = (data ?? []) as Entry[];
    setMore(list.length === PAGE);
    setRows((r) => (before ? [...(r ?? []), ...list] : list));
  }, [query, school]);
  useEffect(() => { const t = setTimeout(() => load(null), query ? 250 : 0); return () => clearTimeout(t); }, [load, query]);

  // Everything matching the search, ready for a spreadsheet.
  async function download() {
    const all: Entry[] = [];
    for (let before: number | null = null; ; ) {
      const { data, error: e }: { data: Entry[] | null; error: { message: string } | null } = await supabase.rpc("audit_entries", { p_search: query || null, p_before: before, p_limit: 200, p_school: school || null });
      if (e) return setError(plainError(e.message));
      all.push(...(data ?? []));
      if (!data || data.length < 200) break;
      before = data[data.length - 1].id;
    }
    // A leading ' stops a spreadsheet from running student-written text as a formula.
    const cell = (v: string) => `"${(/^[=+\-@\t\r]/.test(v) ? `'${v}` : v).replace(/"/g, '""')}"`;
    const csv = [["When", "Who", "What", "School"], ...all.map((e) => [new Date(e.created_at).toISOString(), e.actor_name, inWords(e), e.school_name ?? ""])].map((r) => r.map(cell).join(",")).join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([`\ufeff${csv}`], { type: "text/csv" }));
    a.download = `audit-log-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap gap-3">
        <input type="search" className={`${input} w-full sm:w-80`} aria-label="Search the audit log" placeholder="A name, an action or a word" value={query} onChange={(e) => setQuery(e.target.value)} />
        <button className={secondary} onClick={download} disabled={!rows?.length}>Download as a spreadsheet</button>
      </div>
      {error ? <Failed error={error} retry={() => load(null)} /> : !rows ? <Loading /> : !rows.length ? <p className="text-muted">{query ? "Nothing matches." : "Nothing has been logged yet."}</p> : (
        <table className={table}>
          <thead className="text-left"><tr><th className={th}>When</th><th className={th}>Who</th><th className={th}>What</th>{school ? null : <th className={th}>School</th>}</tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-t border-line align-top">
                <td className={`${td} tabular whitespace-nowrap text-muted`} data-label="When">{new Date(r.created_at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}</td>
                <td className={`${td} font-semibold`} data-label="Who">{r.actor_name}</td>
                <td className={`${td} break-words`} data-label="What">{inWords(r)}</td>
                {school ? null : <td className={`${td} text-muted`} data-label="School">{r.school_name ?? "All"}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {more && !error ? <button className={`${secondary} justify-self-center`} onClick={() => load(rows![rows!.length - 1].id)}>Show older</button> : null}
    </div>
  );
}
