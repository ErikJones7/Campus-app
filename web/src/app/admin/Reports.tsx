"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { danger, ErrorNote, Failed, Loading, Note, panel, plainError, secondary, useAsk } from "./ui";

type Item = {
  target_type: string; target_id: string; school_id: string; school_name: string | null; report_count: number; reasons: string[]; details: string[];
  last_reported: string; preview: string | null; hidden: boolean; anonymous: boolean; author_id: string | null; author_name: string | null;
  author_role: string | null; author_banned: boolean | null; author_muted_until: string | null; author_hidden: number; author_mutes: number;
  posted_at: string | null; bucket: string | null; images: string[];
};
type Line = { id: string; sender_name: string | null; body: string | null; has_media: boolean; is_reported: boolean };

const REASON: Record<string, string> = {
  harassment: "Harassment", threat: "Threat", hate: "Hate speech", sexual: "Sexual content", spam: "Spam", scam: "Scam",
  impersonation: "Impersonation", staff_account: "Staff account", other: "Other", auto_filter: "Flagged by the word filter",
};
const TYPE: Record<string, string> = {
  post: "Post", comment: "Reply", suggestion: "Suggestion", profile: "Profile", group: "Page", honor: "Award", story: "Story", message: "Message", listing: "Listing", event: "Event",
};
const times = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

export function Reports({ school }: { school: string }) {
  const [items, setItems] = useState<Item[] | null>(null);
  const [photos, setPhotos] = useState<Record<string, string>>({});
  const [revealed, setRevealed] = useState<Record<string, string>>({});
  const [context, setContext] = useState<Record<string, Line[]>>({});
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [ask, dialog] = useAsk();

  const load = useCallback(async () => {
    const { data, error: e } = await supabase.rpc("mod_queue");
    setLoadError(e ? plainError(e.message) : null);
    if (e) return;
    const list = (data ?? []) as Item[];
    setItems(list);
    for (const bucket of ["post-images", "avatars"]) {
      const paths = list.filter((i) => i.bucket === bucket).flatMap((i) => i.images);
      if (!paths.length) continue;
      const { data: urls } = await supabase.storage.from(bucket).createSignedUrls(paths, 3600);
      setPhotos((p) => ({ ...p, ...Object.fromEntries((urls ?? []).filter((u) => u.path && u.signedUrl).map((u) => [u.path!, u.signedUrl as string])) }));
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  async function call(fn: string, args: Record<string, unknown>, done: string) {
    setError(null); setNote(null);
    const { error: e } = await supabase.rpc(fn, args);
    if (e) return setError(plainError(e.message));
    setNote(done);
    load();
  }

  async function takeDown(it: Item) {
    const what = (TYPE[it.target_type] ?? "item").toLowerCase();
    const profile = it.target_type === "profile", award = it.target_type === "honor";
    const ok = await ask({
      title: profile ? `Clear ${it.author_name ?? "this student"}'s profile text and photos?` : award ? "Remove this award?" : `Take down this ${what}?`,
      body: profile || award ? "This can't be undone. The student can add new details afterward." : "Students stop seeing it. You can put it back from History, under Moderation in the app.",
      confirm: profile ? "Clear profile" : award ? "Remove award" : "Take down", dangerous: true,
    });
    if (ok === null) return;
    if (profile) return call("mod_clear_profile", { p_user: it.target_id }, "Profile cleared.");
    if (award) return call("mod_remove_honor", { p_honor: it.target_id }, "Award removed.");
    call("mod_set_hidden", { p_target_type: it.target_type, p_target_id: it.target_id, p_hidden: true }, `The ${what} is down.`);
  }
  async function mute(it: Item) {
    const ok = await ask({ title: `Mute ${it.author_name ?? "this student"} for 7 days?`, body: "They can still read, but can't post, reply or message until it ends.", confirm: "Mute for 7 days", dangerous: true });
    if (ok !== null) call("mod_mute", { p_user: it.author_id, p_days: 7 }, `${it.author_name ?? "The student"} is muted for 7 days.`);
  }
  async function ban(it: Item) {
    const reason = await ask({ title: `Ban ${it.author_name ?? "this student"}?`, body: "They're signed out, everything they posted is hidden, and their email can't sign up again. They see the reason you give.", confirm: "Ban", dangerous: true, reasonLabel: "Reason" });
    if (reason) call("owner_ban", { p_user: it.author_id, p_reason: reason }, `${it.author_name ?? "The student"} is banned.`);
  }
  async function reveal(id: string) {
    if ((await ask({ title: "Show who wrote this?", body: "It was posted anonymously. Looking it up is recorded in the audit log.", confirm: "Show the author" })) === null) return;
    const { data, error: e } = await supabase.rpc("owner_reveal_author", { p_suggestion: id });
    if (e) return setError(plainError(e.message));
    const r = (data ?? [])[0];
    setRevealed((m) => ({ ...m, [id]: r ? `${r.display_name} (${r.email})` : "Unknown" }));
  }
  async function showContext(id: string) {
    const { data, error: e } = await supabase.rpc("mod_message_context", { p_message: id });
    if (e) return setError(plainError(e.message));
    setContext((c) => ({ ...c, [id]: data ?? [] }));
  }

  if (loadError) return <Failed error={loadError} retry={load} />;
  if (!items) return <Loading />;
  const shown = items.filter((i) => !school || i.school_id === school);
  return (
    <div className="grid gap-3">
      {dialog}
      <ErrorNote>{error}</ErrorNote>
      <Note>{note}</Note>
      {!shown.length ? <p className="text-muted">No open reports. New ones show up here.</p> : null}
      {shown.map((it) => {
        const pics = it.images.map((p) => photos[p]).filter(Boolean);
        const lines = context[it.target_id];
        const record = [it.author_banned ? "banned" : null, it.author_muted_until ? `muted until ${new Date(it.author_muted_until).toLocaleDateString()}` : null,
          it.author_hidden ? `${times(it.author_hidden, "earlier post")} taken down` : null, it.author_mutes ? `muted ${times(it.author_mutes, "time")} before` : null].filter(Boolean).join(", ");
        return (
          <article key={`${it.target_type}-${it.target_id}`} className={panel}>
            <div className="text-[13px] text-muted mb-2">
              <span className={it.reasons.includes("threat") ? "text-danger font-semibold" : "text-ink font-semibold"}>{it.reasons.map((r) => REASON[r] ?? r).join(", ")}</span>
              {" · "}{TYPE[it.target_type] ?? it.target_type} · {it.school_name} · {times(it.report_count, "report")}, last {new Date(it.last_reported).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}{it.hidden ? " · already hidden" : ""}
            </div>
            <div className="whitespace-pre-wrap break-words">{it.preview || "(no text)"}</div>
            {pics.length ? <div className="flex gap-2 mt-3 overflow-x-auto">{pics.map((u, i) => (
              // Signed links expire, so the site's image optimizer can't be used here.
              // eslint-disable-next-line @next/next/no-img-element
              <a key={u} href={u} target="_blank" rel="noreferrer"><img src={u} alt={`Reported photo ${i + 1} of ${pics.length}`} className="h-44 w-auto rounded-xl border border-line" /></a>
            ))}</div> : null}
            {lines ? (
              <div className="mt-3 rounded-xl bg-evergreen-soft p-3 text-sm grid gap-1">
                {lines.map((m) => <div key={m.id} className={m.is_reported ? "font-semibold" : ""}>{m.sender_name ?? "Student"}: {m.body ?? (m.has_media ? "[photo, video or file]" : "")}{m.is_reported ? " (reported)" : ""}</div>)}
              </div>
            ) : null}
            <div className="text-sm text-muted mt-2">By {it.anonymous ? (revealed[it.target_id] ?? "someone anonymous") : it.author_name ?? "unknown"}{record ? ` (${record})` : ""}</div>
            {it.details.length ? <ul className="text-sm mt-1">{it.details.map((d, i) => <li key={i}>“{d}”</li>)}</ul> : null}
            <div className="flex flex-wrap gap-2 mt-4">
              {!it.hidden ? <button className={danger} onClick={() => takeDown(it)}>{it.target_type === "profile" ? "Clear profile" : it.target_type === "honor" ? "Remove award" : "Take down"}</button> : null}
              <button className={secondary} onClick={() => call("mod_dismiss_target", { p_target_type: it.target_type, p_target_id: it.target_id }, "Report dismissed.")}>Dismiss</button>
              {it.author_id && it.author_role === "student" && !it.author_banned && !it.author_muted_until ? <button className={secondary} onClick={() => mute(it)}>Mute 7 days</button> : null}
              {it.author_id && it.author_role !== "owner" && !it.author_banned ? <button className={secondary} onClick={() => ban(it)}>Ban author</button> : null}
              {it.target_type === "message" && !lines ? <button className={secondary} onClick={() => showContext(it.target_id)}>Show 5 messages before and after (logged)</button> : null}
              {it.anonymous && !revealed[it.target_id] ? <button className={secondary} onClick={() => reveal(it.target_id)}>Show the author (logged)</button> : null}
            </div>
          </article>
        );
      })}
    </div>
  );
}
