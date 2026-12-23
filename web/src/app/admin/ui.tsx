"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export const btn = "inline-flex items-center justify-center min-h-11 px-4 rounded-xl text-[15px] font-semibold border transition-colors disabled:opacity-50 disabled:cursor-not-allowed";
export const primary = `${btn} bg-action text-on-action border-action hover:opacity-90`;
export const secondary = `${btn} bg-card text-ink border-line hover:bg-evergreen-soft`;
export const danger = `${btn} bg-danger text-on-danger border-danger hover:opacity-90`;
export const input = "min-h-11 border border-line rounded-xl px-3 py-2 text-[15px] bg-card text-ink placeholder:text-muted";
export const panel = "bg-card border border-line rounded-2xl p-5";
export const table = "stack w-full text-[15px] bg-card rounded-2xl overflow-hidden border border-line";
export const th = "px-4 py-3 text-[13px] font-medium text-muted";
export const td = "px-4 py-3";
export const fieldLabel = "flex flex-col gap-1 text-[13px] font-medium text-muted";

export type School = { id: string; name: string; short_name: string | null; status: "waitlist" | "live"; is_review_school: boolean; student_email_domain: string | null };

const PLAIN: [string, string][] = [
  ["not_allowed", "You don't have permission to do that. Sign out and back in, then try again."],
  ["cannot_mute", "This account can't be muted."],
  ["reason_needed", "Give a reason first."],
  ["school_domains_pkey", "That email domain already belongs to a school."],
  ["Failed to fetch", "No connection. Check your internet and try again."],
];
export const plainError = (message: string) => PLAIN.find(([k]) => message.includes(k))?.[1] ?? message;

export const isDomain = (d: string) => /^(?!-)([a-z0-9-]{1,63}\.)+[a-z]{2,}$/.test(d);
export const cleanDomain = (d: string) => d.trim().toLowerCase().replace(/^.*@/, "").replace(/^https?:\/\//, "").replace(/\/.*$/, "");

export function ErrorNote({ children }: { children?: string | null }) {
  return children ? <p role="alert" className="text-danger text-sm">{children}</p> : null;
}
export function Note({ children }: { children?: React.ReactNode }) {
  return <p role="status" className={children ? "text-success text-sm" : "sr-only"}>{children}</p>;
}
export function Loading() {
  return <p className="text-muted py-6" aria-live="polite">Loading…</p>;
}
export function Failed({ error, retry }: { error: string; retry: () => void }) {
  return (
    <div className={panel} role="alert">
      <p className="text-danger text-sm mb-3">Couldn&apos;t load this. {error}</p>
      <button className={secondary} onClick={retry}>Try again</button>
    </div>
  );
}

type Question = { title: string; body?: string; confirm: string; dangerous?: boolean; reasonLabel?: string };

// ask() opens a dialog and waits: null means canceled, otherwise the reason typed (or "").
export function useAsk() {
  const [q, setQ] = useState<Question | null>(null);
  const [reason, setReason] = useState("");
  const answer = useRef<((v: string | null) => void) | null>(null);
  const box = useRef<HTMLDialogElement>(null);
  const ask = useCallback((next: Question) => new Promise<string | null>((resolve) => { answer.current = resolve; setReason(""); setQ(next); }), []);
  useEffect(() => { if (q && !box.current?.open) box.current?.showModal(); }, [q]);
  const finish = (v: string | null) => { answer.current?.(v); answer.current = null; setQ(null); };
  const dialog = q ? (
    <dialog ref={box} onCancel={(e) => { e.preventDefault(); finish(null); }} aria-labelledby="ask-title" className="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-2xl border border-line bg-card text-ink p-5 backdrop:bg-black/50">
      <form onSubmit={(e) => { e.preventDefault(); finish(reason.trim()); }} className="grid gap-4">
        <h2 id="ask-title" className="text-lg font-semibold">{q.title}</h2>
        {q.body ? <p className="text-[15px] text-muted">{q.body}</p> : null}
        {q.reasonLabel ? <label className={fieldLabel}>{q.reasonLabel}<input className={input} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} required pattern=".*\S.*" autoFocus /></label> : null}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className={secondary} onClick={() => finish(null)}>Cancel</button>
          <button type="submit" className={q.dangerous ? danger : primary}>{q.confirm}</button>
        </div>
      </form>
    </dialog>
  ) : null;
  return [ask, dialog] as const;
}
