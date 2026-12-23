"use client";

import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import { ErrorNote, input, Note, panel, plainError, primary, td, th, type School } from "./ui";

type Existing = { kind: string; name: string; code: string | null };
type Row = { line: number; text: string; kind: string; name: string; extra: string | null; problem: string | null };
const KINDS = ["class", "club", "team"];
const keyOf = (kind: string, name: string, code: string | null) => (kind === "class" && code ? `class|${code.toLowerCase().replace(/[\s-]/g, "")}` : `${kind}|${name.toLowerCase()}`);

// Commas inside a name are fine when the name is in quotes, the way spreadsheets export it.
function cells(line: string) {
  if (line.includes("\t")) return line.split("\t").map((c) => c.trim());
  const out = [""];
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"' && quoted && line[i + 1] === '"') { out[out.length - 1] += c; i++; }
    else if (c === '"' && (quoted || !out[out.length - 1].trim())) quoted = !quoted;
    else if (c === "," && !quoted) out.push("");
    else out[out.length - 1] += c;
  }
  return out.map((c) => c.trim());
}

// Pre-load class, club and team pages from a school's public course catalog, club directory and athletics site.
export function ImportPages({ school, schools }: { school: string; schools: School[] }) {
  const [schoolId, setSchoolId] = useState(school);
  const [text, setText] = useState("");
  const [existing, setExisting] = useState<Existing[] | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let live = true;
    setExisting(null);
    if (!schoolId) return;
    (async () => {
      const all: Existing[] = [];
      for (let from = 0; ; from += 1000) {
        const { data, error: e } = await supabase.from("groups").select("kind, name, code").eq("school_id", schoolId).in("kind", KINDS).is("merged_into", null).order("id").range(from, from + 999);
        if (!live) return;
        if (e) return setError(plainError(e.message));
        all.push(...((data ?? []) as Existing[]));
        if ((data ?? []).length < 1000) break;
      }
      setExisting(all);
    })();
    return () => { live = false; };
  }, [schoolId, version]);

  const rows = useMemo(() => {
    const have = new Set((existing ?? []).map((g) => keyOf(g.kind, g.name, g.code)));
    const seen = new Set<string>();
    return text.split("\n").map((t, i): Row | null => {
      if (!t.trim()) return null;
      const [k = "", name = "", extra = ""] = cells(t);
      const kind = k.toLowerCase();
      const row = { line: i + 1, text: t.trim(), kind, name, extra: extra || null, problem: null as string | null };
      if (!KINDS.includes(kind)) row.problem = `Start the line with class, club or team`;
      else if (name.length < 2) row.problem = "The name is missing";
      else if (name.length > 80) row.problem = "The name is longer than 80 characters";
      else if (kind === "class" && !extra) row.problem = "The course code is missing";
      else {
        const key = keyOf(kind, name, row.extra);
        if (have.has(key)) row.problem = "Already in the app";
        else if (seen.has(key)) row.problem = "Repeated in this list";
        seen.add(key);
      }
      return row;
    }).filter((r): r is Row => !!r);
  }, [text, existing]);
  const good = rows.filter((r) => !r.problem);
  const skipped = rows.length - good.length;

  async function go() {
    setNote(null); setError(null); setBusy(true);
    const p_rows = good.map((r) => ({ kind: r.kind, name: r.name, code: r.kind === "class" ? r.extra : null, sport: r.kind === "team" ? r.extra : null }));
    const { data, error: e } = await supabase.rpc("owner_import_groups", { p_school: schoolId, p_rows });
    setBusy(false);
    if (e) return setError(plainError(e.message));
    const missed = good.length - (data as number);
    setNote(`Added ${data} page${data === 1 ? "" : "s"}.${missed ? ` ${missed} already existed and ${missed === 1 ? "was" : "were"} skipped.` : ""}`);
    setText("");
    setVersion((v) => v + 1);
  }

  return (
    <div className="grid gap-6">
      <div className={panel}>
        <p className="text-sm text-muted mb-4">
          Copy lists from the school&apos;s public course catalog, club directory and athletics pages. One page per line: <code>kind, name, code or sport</code>.
          Put quotes around a name that has a comma in it. Imported pages get the verified mark, and students can ask to lead clubs and teams.
        </p>
        <select className={`${input} mb-3 w-full sm:w-auto`} aria-label="School to import into" value={schoolId} onChange={(e) => { setSchoolId(e.target.value); setNote(null); }}>
          <option value="">Choose a school</option>
          {schools.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <textarea aria-label="Pages to import, one per line" spellCheck={false} className={`${input} w-full h-56 font-mono`}
          placeholder={"class, Introduction to Biology, BIO 101\nclub, Outdoors Club\nteam, Women's Soccer, Soccer"} value={text} onChange={(e) => { setText(e.target.value); setNote(null); }} />
        <div className="flex flex-wrap items-center gap-3 mt-3">
          <button className={primary} disabled={!schoolId || !existing || !good.length || busy} onClick={go}>{busy ? "Importing…" : `Import ${good.length} page${good.length === 1 ? "" : "s"}`}</button>
          {!schoolId && rows.length ? <span className="text-sm text-muted">Choose a school first.</span> : null}
          <ErrorNote>{error}</ErrorNote>
          <Note>{note}</Note>
        </div>
      </div>
      {rows.length ? (
        <section aria-label="Preview">
          <h2 className="text-lg font-semibold mb-1">Preview</h2>
          <p className="text-sm text-muted mb-3">{good.length} will be added{skipped ? `, ${skipped} will be skipped` : ""}.</p>
          <table className="stack w-full text-[15px] bg-card rounded-2xl overflow-hidden border border-line">
            <thead className="text-left"><tr><th className={th}>Line</th><th className={th}>Kind</th><th className={th}>Name</th><th className={th}>Code or sport</th><th className={th}>Result</th></tr></thead>
            <tbody>
              {/* Lines with a problem come first so they aren't lost at the bottom of a long list. */}
              {[...rows.filter((r) => r.problem), ...good].slice(0, 300).map((r) => (
                <tr key={r.line} className="border-t border-line">
                  <td className={`${td} tabular text-muted`} data-label="Line">{r.line}</td>
                  <td className={`${td} capitalize`} data-label="Kind">{KINDS.includes(r.kind) ? r.kind : ""}</td>
                  <td className={`${td} break-words`} data-label="Name">{KINDS.includes(r.kind) ? r.name : r.text}</td>
                  <td className={td} data-label="Code or sport">{KINDS.includes(r.kind) ? r.extra : ""}</td>
                  <td className={`${td} ${r.problem ? "text-warning" : "text-success"}`} data-label="Result">{r.problem ? `Skipped: ${r.problem.charAt(0).toLowerCase()}${r.problem.slice(1)}` : "Will be added"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {rows.length > 300 ? <p className="text-sm text-muted mt-2">Showing the first 300 of {rows.length} lines.</p> : null}
        </section>
      ) : null}
    </div>
  );
}
