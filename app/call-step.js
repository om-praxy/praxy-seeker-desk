"use client";

import { useEffect, useState } from "react";
import { getSettings } from "@/lib/client";

// Desk step 3: the operator places a phone call. After a matched run it uses that draft's profile; with no run, the
// seeker's LinkedIn or X link (looked up on the server) and the agent confirms who it is speaking to. The agent reads the
// profile from memory by ref; the number is sent to the call route only and never saved.
const DONE = ["completed", "call-disconnected", "no-answer", "busy", "failed", "error", "canceled", "stopped", "balance-low"];
const LABEL = { queued: "Queued", initiated: "Dialling", ringing: "Ringing", "in-progress": "On the call", completed: "Call finished", "call-disconnected": "Call finished", "no-answer": "No answer", busy: "Line busy", failed: "Call failed", error: "Call failed", canceled: "Cancelled", stopped: "Stopped", "balance-low": "Bolna balance low" };

export default function CallStep({ refId, profile, picks }) {
  const [phone, setPhone] = useState("+91");
  const [about, setAbout] = useState("");
  const [consent, setConsent] = useState(false);
  const [call, setCall] = useState(null); // {id, status, secs, ended}
  const [err, setErr] = useState("");
  const [sending, setSending] = useState(false);
  const [follow, setFollow] = useState(null); // the WhatsApp follow-up text, editable before it opens
  const [tries, setTries] = useState(0); // bumped by "Check again" to restart the follow-up polling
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

  useEffect(() => { // once the call ends, wait for the after-call facts, then fetch the follow-up message
    if (!call?.ref || !DONE.includes(call.status) || follow !== null) return;
    let n = 0;
    const t = setInterval(async () => {
      const j = await fetch(`/api/outbound-call?ref=${call.ref}&id=${call.id}`, { headers: { "x-operator-key": key() } }).then((r) => r.json()).catch(() => null);
      if (j?.ready) { setFollow(j.text || ""); clearInterval(t); } else if (++n > 15) { setFollow(false); clearInterval(t); }
    }, 4000);
    return () => clearInterval(t);
  }, [call?.ref, call?.id, call?.status, follow, tries]);

  const place = async () => {
    setErr(""); setSending(true); setFollow(null);
    const body = profile ? { ref: refId, phone, consent } : { phone, consent, about };
    const r = await fetch("/api/outbound-call", { method: "POST", headers: { "content-type": "application/json", "x-operator-key": key() }, body: JSON.stringify(body) }).catch(() => null);
    const j = await r?.json().catch(() => ({}));
    setSending(false);
    if (!r?.ok) return setErr(j?.error || "The call could not be placed.");
    setCall({ id: j.execution_id, status: j.status || "queued", ref: j.ref || refId });
  };

  const live = call && !DONE.includes(call.status);
  const valid = /^\+91[6-9]\d{9}$/.test(phone.replace(/[\s-]/g, ""));
  const field = "w-full rounded-xl border border-line bg-paper px-3 py-2.5 text-[15px] outline-none focus:border-petrol";

  return (
    <div className="grid gap-3 text-left">
      {profile ? (
        <div className="min-w-0 rounded-2xl bg-soft/60 p-3 text-sm">
          <p className="font-semibold">{profile.handle} <span className="font-normal text-muted">· {profile.target_roles?.[0] || "role not stated"}{profile.cities?.[0] ? ` · ${profile.cities[0]}` : ""}</span></p>
          <ol className="mt-1.5 space-y-1">{picks.slice(0, 3).map((j, i) => <li key={j.k} className="truncate"><span className="font-mono text-[11px] text-petrol">0{i + 1}</span> {j.t} <span className="text-muted">at {j.o}</span></li>)}</ol>
        </div>
      ) : (
        <textarea aria-label="Who are they" value={about} onChange={(e) => setAbout(e.target.value)} rows={2} maxLength={600} placeholder="Asha Rao, AI PM jobs in Bengaluru, linkedin.com/in/asharao" className={`${field} resize-none`} />
      )}
      <input aria-label="Seeker's mobile number" value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" autoComplete="off" placeholder="+91 98765 43210" className={field} />
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="accent-[#1d4fd8]" />They asked for this call</label>
        <button onClick={place} disabled={!valid || !consent || sending || live} className="btn-primary ml-auto rounded-full px-5 py-2.5 font-medium text-white disabled:opacity-50">{sending ? "Placing…" : live ? "On the call" : call ? "Call again" : "Call now"}</button>
      </div>
      {call && <span className={`justify-self-start rounded-full px-3 py-1 text-xs font-medium ${live ? "bg-warn-soft text-warn" : call.status === "completed" ? "bg-ok-soft text-ok" : "bg-soft text-muted"}`} aria-live="polite">{LABEL[call.status] || call.status}{call.secs ? ` · ${Math.round(call.secs)} s` : ""}</span>}
      {call?.ref && DONE.includes(call.status) && (follow === null
        ? <p className="text-sm text-muted">Writing the WhatsApp follow-up…</p>
        : follow
          ? <div className="grid gap-2 rounded-2xl bg-soft/60 p-3">
              <b className="text-sm">WhatsApp follow-up</b>
              <textarea aria-label="Follow-up message" value={follow} onChange={(e) => setFollow(e.target.value)} rows={10} className={`${field} text-sm`} />
              <a href={`https://wa.me/${phone.replace(/\D/g, "")}?text=${encodeURIComponent(follow)}`} target="_blank" rel="noopener noreferrer"
                onClick={() => fetch("/api/outbound-call", { method: "PUT", headers: { "content-type": "application/json", "x-operator-key": key() }, body: JSON.stringify({ ref: call.ref }) }).catch(() => {})}
                className="btn-primary justify-self-start rounded-full px-5 py-2.5 font-medium text-white">Open in WhatsApp</a>
            </div>
          : follow === false ? <p className="text-sm text-muted">The call notes have not arrived yet. <button onClick={() => { setFollow(null); setTries((n) => n + 1); }} className="font-medium text-petrol underline">Check again</button></p>
          : <p className="text-sm text-muted">They asked not to be contacted. No follow-up.</p>)}
      {err && <p className="text-sm text-warn">{err}{/operator key/i.test(err) && <> · <a href="/settings" className="font-medium text-petrol">Settings</a></>}</p>}
    </div>
  );
}
