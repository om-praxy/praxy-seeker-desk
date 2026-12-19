"use client";

import CallStep from "../call-step"; // no draft number: the operator calls a number from here instead

import { useEffect, useRef, useState } from "react";

// A live call with the Praxy seeker agent (Bolna). Give it a draft ref and nothing else: /api/call-session builds
// every call variable from seeker memory on the server, so this works for any seeker without fixed values.
const LIMIT = 180; // seconds; the agent also stops itself at 3 minutes
const ERRORS = {
  microphone_denied: "The call needs your microphone. Allow it in the browser and try again.",
  at_capacity: "All lines are busy. Try again in a minute.",
};

export default function CallWidget({ refId, name, className = "" }) {
  const [state, setState] = useState("idle"); // idle | connecting | ringing | active | ended | error
  const [speaking, setSpeaking] = useState(false);
  const [left, setLeft] = useState(LIMIT);
  const [err, setErr] = useState("");
  const call = useRef(null);

  useEffect(() => {
    if (state !== "active") return;
    const t0 = Date.now(), id = setInterval(() => setLeft(Math.max(0, LIMIT - Math.round((Date.now() - t0) / 1000))), 500);
    return () => clearInterval(id);
  }, [state]);
  useEffect(() => () => { call.current?.stop(); }, []);

  const start = async () => {
    setErr(""); setLeft(LIMIT); setState("connecting");
    try {
      const { BolnaWebCall } = await import("@bolna/web-call"); // loaded on press, so the page stays light
      call.current?.stop();
      // getSession, not sessionUrl, so the route's reason (no draft, opted out, limit) reaches the seeker.
      const c = new BolnaWebCall({ getSession: async () => {
        const res = await fetch("/api/call-session", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ref: refId }) });
        const j = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(j.error || "This call can't start right now.");
        return j;
      } });
      c.on("state-change", (s) => setState((p) => (p === "error" ? p : s)));
      c.on("volume-level", (v) => setSpeaking(v > 0.04));
      c.on("error", (e) => { setErr(ERRORS[e.code] || (e.code === "mint_failed" ? e.message || "This call can't start right now." : "The call couldn't start. Try again in a minute.")); setState("error"); });
      call.current = c;
      await c.start();
    } catch {
      setState((s) => (s === "error" ? s : "error"));
      setErr((m) => m || "The call couldn't start. Try again in a minute.");
    }
  };
  const end = () => call.current?.stop();

  const live = state === "active";
  const busy = state === "connecting" || state === "ringing";
  const pose = live ? (speaking ? "present-left" : "thinking") : state === "ended" ? "thumbs-up" : state === "error" ? "peek" : "wave-hello";
  const r = 44, C = 2 * Math.PI * r;

  return (
    <section className={`rounded-[var(--radius-card)] border border-line bg-paper p-5 text-center shadow-float sm:p-7 ${className}`}>
      <div className="relative mx-auto grid h-44 w-44 place-items-center">
        <svg viewBox="0 0 100 100" className="absolute inset-0 -rotate-90" aria-hidden>
          <circle cx="50" cy="50" r={r} fill="none" stroke="var(--color-soft, #eef2fb)" strokeWidth="4" />
          {live && <circle cx="50" cy="50" r={r} fill="none" stroke="var(--color-petrol, #1d4fd8)" strokeWidth="4" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - left / LIMIT)} style={{ transition: "stroke-dashoffset .5s linear" }} />}
        </svg>
        <img src={`/brand/poses/${pose}.webp`} alt="" className={`h-32 w-auto ${live && speaking ? "bob" : ""}`} />
      </div>
      <h2 className="mt-3 text-2xl font-semibold tracking-tight">{name ? `Hi ${name}.` : "Hi there."} Talk it through with Praxy</h2>
      <p className="mt-2 text-sm text-muted" aria-live="polite">
        {state === "idle" && "A 2-minute call with Praxy's AI assistant: your three jobs, your resume and interview practice. It starts only when you press the button."}
        {busy && "Connecting… allow the microphone if your browser asks."}
        {live && `${speaking ? "Praxy is speaking" : "Listening"} · ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")} left`}
        {state === "ended" && "Call ended. Thank you for talking it through."}
        {state === "error" && err}
      </p>
      {!refId ? (
        <div className="mt-5"><CallStep /></div>
      ) : live || busy ? (
        <button onClick={end} className="mt-5 rounded-full bg-ink px-6 py-3 font-medium text-white">End call</button>
      ) : (
        <button onClick={start} className="btn-neon mt-5 rounded-full px-6 py-3 font-medium text-white">{state === "idle" ? "Start the call" : "Call again"}</button>
      )}
      <p className="mt-4 text-xs text-muted">You&apos;re talking to an AI, not a person. Audio is processed by our voice provider to run the call. We never ask for passwords, OTPs or ID numbers.</p>
    </section>
  );
}
