"use client";

import { useEffect, useState } from "react";
import { getSettings } from "@/lib/client";

// Desk step 3: after a matched run, the operator places a phone call with this profile (or, with no profile, to a
// number the server must recognise first). The agent reads the
// profile from memory by ref; the number is sent to the call route only and never saved.
const DONE = ["completed", "call-disconnected", "no-answer", "busy", "failed", "error", "canceled", "stopped", "balance-low"];
const LABEL = { queued: "Queued", initiated: "Dialling", ringing: "Ringing", "in-progress": "On the call", completed: "Call finished", "call-disconnected": "Call finished", "no-answer": "No answer", busy: "Line busy", failed: "Call failed", error: "Call failed", canceled: "Cancelled", stopped: "Stopped", "balance-low": "Bolna balance low" };

export default function CallStep({ refId, profile, picks }) {
  const [phone, setPhone] = useState("+91");
  const [consent, setConsent] = useState(false);
  const [call, setCall] = useState(null); // {id, status, secs, ended}
  const [err, setErr] = useState("");
  const [sending, setSending] = useState(false);
  const key = () => getSettings().operator_key || "";

  useEffect(() => {
    if (!call?.id || DONE.includes(call.status)) return;
    const t = setInterval(async () => {
      const r = await fetch(`/api/outbound-call?id=${call.id}`, { headers: { "x-operator-key": key() } }).catch(() => null);
      const j = await r?.json().catch(() => null);
      if (r?.ok && j) setCall((c) => ({ ...c, ...j }));
    }, 4000);
    return () => clearInterval(t);
  }, [call?.id, call?.status]);

  const place = async () => {
    setErr(""); setSending(true);
    const r = await fetch("/api/outbound-call", { method: "POST", headers: { "content-type": "application/json", "x-operator-key": key() }, body: JSON.stringify({ ref: refId, phone, consent }) }).catch(() => null);
    const j = await r?.json().catch(() => ({}));
    setSending(false);
    if (!r?.ok) return setErr(j?.error || "The call could not be placed.");
    setCall({ id: j.execution_id, status: j.status || "queued" });
  };

  const live = call && !DONE.includes(call.status);
  const valid = /^\+91[6-9]\d{9}$/.test(phone.replace(/[\s-]/g, ""));

  return (
    <div className="grid gap-4 md:grid-cols-[1fr_1.1fr]">
      {!profile ? (
        <div className="min-w-0 rounded-2xl border border-line bg-soft/60 p-4 text-left text-sm">
          <p className="font-semibold">Call a number with no draft</p>
          <p className="mt-1.5 text-muted">Praxy looks the number up first. If it finds no one, the call is not placed. If it finds someone, the agent checks it is them, then asks for the role and city and finds three jobs live.</p>
        </div>
      ) : (
      <div className="min-w-0 rounded-2xl border border-line bg-soft/60 p-4 text-sm">
        <p className="font-semibold">{profile.handle} <span className="font-normal text-muted">· {profile.target_roles?.[0] || "role not stated"}{profile.cities?.[0] ? ` · ${profile.cities[0]}` : ""}</span></p>
        <p className="mt-2 text-xs font-medium uppercase tracking-wider text-muted">The agent will walk these jobs</p>
        <ol className="mt-1.5 space-y-1">{picks.slice(0, 3).map((j, i) => <li key={j.k} className="truncate"><span className="font-mono text-[11px] text-petrol">0{i + 1}</span> {j.t} <span className="text-muted">at {j.o}</span></li>)}</ol>
        <p className="mt-2 text-xs text-muted">Then the resume ask and interview prep, in two minutes. Everything comes from this draft in memory.</p>
      </div>
      )}
      <div className="min-w-0">
        <label className="block text-xs font-medium text-muted" htmlFor="call-phone">Seeker&apos;s mobile number</label>
        <input id="call-phone" value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" autoComplete="off" placeholder="+91 98765 43210" className="mt-1 w-full rounded-xl border border-line bg-paper px-3 py-2.5 text-[15px] outline-none focus:border-petrol" />
        <label className="mt-2 flex items-start gap-2 text-sm">
          <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-1 accent-[#1d4fd8]" />
          <span>The seeker asked for this call or gave this number for it. Praxy never cold-calls.</span>
        </label>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <button onClick={place} disabled={!valid || !consent || sending || live} className="btn-primary rounded-full px-5 py-2.5 font-medium text-white disabled:opacity-50">{sending ? "Placing…" : live ? "Call in progress" : call ? "Call again" : "Call now"}</button>
          {call && <span className={`rounded-full px-3 py-1 text-xs font-medium ${live ? "bg-warn-soft text-warn" : call.status === "completed" ? "bg-ok-soft text-ok" : "bg-soft text-muted"}`} aria-live="polite">{LABEL[call.status] || call.status}{call.secs ? ` · ${Math.round(call.secs)} s` : ""}</span>}
        </div>
        {err && <p className="mt-2 text-sm text-warn">{err}{/operator key/i.test(err) && <> · <a href="/settings" className="font-medium text-petrol">Settings</a></>}</p>}
        <p className="mt-2 text-xs text-muted">The number goes to the call only and is not saved. Each call costs Bolna credit.</p>
      </div>
    </div>
  );
}
