"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { Failed, Loading, panel, plainError } from "./ui";

type Row = {
  id: string; name: string; status: "waitlist" | "live"; users: number; new_users: number; active_users: number; ambassadors: number;
  posts: number; open_reports: number; oldest_report: string | null; pages_waiting: number; leaders_waiting: number;
};
type Usage = { database_bytes: number; file_bytes: number; files: number };

// What Supabase's free plan includes (checked December 2026). The Services tab holds the full list.
const FREE = { database: 500 * 1024 ** 2, files: 1024 ** 3 };
const size = (b: number) => (b >= 1024 ** 3 ? `${(b / 1024 ** 3).toFixed(1)} GB` : `${Math.max(1, Math.round(b / 1024 ** 2))} MB`);
const hoursSince = (iso: string) => (Date.now() - new Date(iso).getTime()) / 3_600_000;
const waited = (iso: string) => { const h = hoursSince(iso); return h < 1 ? "under an hour" : h < 48 ? `${Math.floor(h)} hour${Math.floor(h) === 1 ? "" : "s"}` : `${Math.floor(h / 24)} days`; };

export function Overview({ school, open }: { school: string; open: (tab: "schools" | "reports", school: string) => void }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [usage, setUsage] = useState<Usage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    setError(null);
    const [o, u] = await Promise.all([supabase.rpc("owner_overview"), supabase.rpc("owner_usage")]);
    if (o.error) return setError(plainError(o.error.message));
    setRows(o.data as Row[]);
    setUsage(u.error ? null : (u.data as Usage));
  }, []);
  useEffect(() => { load(); }, [load]);

  if (error) return <Failed error={error} retry={load} />;
  if (!rows) return <Loading />;
  const shown = rows.filter((r) => !school || r.id === school);
  return (
    <div className="grid gap-6">
      {shown.map((r) => {
        const late = r.oldest_report && hoursSince(r.oldest_report) > 24;
        return (
          <section key={r.id} aria-label={r.name} className={panel}>
            <div className="flex flex-wrap items-baseline gap-x-3 mb-4">
              <h2 className="text-lg font-semibold">{r.name}</h2>
              <span className="text-[13px] text-muted">{r.status === "live" ? "Live" : "Waitlist"}</span>
            </div>
            <dl className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <Stat label="Students" value={r.users} note={`${r.new_users} new this week`} />
              <Stat label="Signed in this week" value={r.active_users} />
              <Stat label="Posts this week" value={r.posts} />
              <Stat label="Ambassadors" value={r.ambassadors} note={r.ambassadors < 2 ? "Aim for at least 2" : undefined} warn={r.ambassadors < 2} />
            </dl>
            <div className="mt-5 pt-4 border-t border-line flex flex-wrap items-center gap-x-6 gap-y-2 text-[15px]">
              <span className={late ? "text-danger font-semibold" : ""}>
                {r.open_reports ? `${r.open_reports} open report${r.open_reports === 1 ? "" : "s"}, oldest waiting ${waited(r.oldest_report!)}` : "No open reports"}
                {late ? ". The Terms promise action within 24 hours." : ""}
              </span>
              <span className="text-muted">{r.pages_waiting} page{r.pages_waiting === 1 ? "" : "s"} and {r.leaders_waiting} leader request{r.leaders_waiting === 1 ? "" : "s"} waiting for an ambassador</span>
              <span className="flex gap-4 sm:ml-auto">
                {r.open_reports ? <button className="link" onClick={() => open("reports", r.id)}>See reports</button> : null}
                <button className="link" onClick={() => open("schools", r.id)}>See users</button>
              </span>
            </div>
          </section>
        );
      })}
      {usage ? (
        <section aria-label="Hosting" className={panel}>
          <h2 className="text-lg font-semibold mb-1">Hosting, all schools</h2>
          <p className="text-sm text-muted mb-4">How much of Supabase&apos;s free plan is used.</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Meter label="Database" used={usage.database_bytes} limit={FREE.database} />
            <Meter label={`Photos, videos and files (${usage.files.toLocaleString()})`} used={usage.file_bytes} limit={FREE.files} />
          </div>
        </section>
      ) : null}
    </div>
  );
}

function Stat({ label, value, note, warn }: { label: string; value: number; note?: string; warn?: boolean }) {
  return (
    <div>
      <dt className="text-[13px] text-muted">{label}</dt>
      <dd className="text-2xl font-bold tabular">{value.toLocaleString()}</dd>
      {note ? <dd className={`text-[13px] ${warn ? "text-warning" : "text-muted"}`}>{note}</dd> : null}
    </div>
  );
}

function Meter({ label, used, limit }: { label: string; used: number; limit: number }) {
  const share = Math.min(1, used / limit);
  return (
    <div>
      <div className="flex justify-between gap-3 text-[13px] text-muted mb-1.5"><span>{label}</span><span className="tabular">{size(used)} of {size(limit)}</span></div>
      <div role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(share * 100)} className="h-2 rounded-full bg-evergreen-soft overflow-hidden">
        <div className={`h-full rounded-full ${share > 0.8 ? "bg-danger" : "bg-action"}`} style={{ width: `${Math.max(1, share * 100)}%` }} />
      </div>
    </div>
  );
}
