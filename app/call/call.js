"use client";

import { useEffect, useRef, useState } from "react";

const LIMIT = 180; // seconds; the agent also stops itself at 3 minutes

export default function Call({ agentId, ctx }) {
  const [state, setState] = useState("idle"); // idle | connecting | live | ended | error
  const [mode, setMode] = useState("listening");
  const [left, setLeft] = useState(LIMIT);
  const [err, setErr] = useState("");
  const conv = useRef(null);
  const signup = `https://praxy.me/?utm_source=voice&utm_medium=voice_call&utm_campaign=seeker_agent${ctx.ref ? `&utm_content=${ctx.ref}` : ""}`;

  useEffect(() => {
    if (state !== "live") return;
    const t0 = Date.now(), id = setInterval(() => setLeft(Math.max(0, LIMIT - Math.round((Date.now() - t0) / 1000))), 500);
    return () => clearInterval(id);
  }, [state]);
  useEffect(() => () => { conv.current?.endSession(); }, []);

  const start = async () => {
    setState("connecting"); setErr("");
    try {
      const { Conversation } = await import("@elevenlabs/client"); // loaded on press, so the page itself stays light
      conv.current = await Conversation.startSession({
        agentId, connectionType: "webrtc", userId: ctx.ref || undefined,
        dynamicVariables: { name: ctx.name || "there", roles: ctx.roles || "a new role", city: ctx.city || "India", jobs: ctx.jobs.map(([t, o]) => `${t} at ${o}`).join("; ") || "none shared yet", ref: ctx.ref || "0" },
        onConnect: () => setState("live"),
        onDisconnect: () => setState((s) => (s === "error" ? s : "ended")),
        onModeChange: ({ mode }) => setMode(mode),
        onError: (m) => { setErr(String(m)); setState("error"); },
      });
    } catch (e) {
      setErr(/permission|denied|NotAllowed/i.test(String(e)) ? "The call needs your microphone. Allow it in the browser and try again." : "The call couldn't start. Try again in a minute.");
      setState("error");
    }
  };
  const end = () => conv.current?.endSession();

  const pose = state === "live" ? (mode === "speaking" ? "present-left" : "thinking") : state === "ended" ? "thumbs-up" : state === "error" ? "peek" : "wave-hello";
  const r = 44, C = 2 * Math.PI * r;

  return (
    <main className="mx-auto flex min-h-dvh max-w-lg flex-col px-4 py-6">
      <img src="/brand/praxy-wordmark-ink.svg" alt="Praxy" className="h-6 w-auto self-start" />
      <section className="mt-8 rounded-[var(--radius-card)] border border-line bg-paper p-5 text-center shadow-float sm:p-7">
        <div className="relative mx-auto grid h-44 w-44 place-items-center">
          <svg viewBox="0 0 100 100" className="absolute inset-0 -rotate-90" aria-hidden>
            <circle cx="50" cy="50" r={r} fill="none" stroke="var(--color-soft, #eef2fb)" strokeWidth="4" />
            {state === "live" && <circle cx="50" cy="50" r={r} fill="none" stroke="var(--color-petrol, #1d4fd8)" strokeWidth="4" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - left / LIMIT)} style={{ transition: "stroke-dashoffset .5s linear" }} />}
          </svg>
          <img src={`/brand/poses/${pose}.webp`} alt="" className={`h-32 w-auto ${state === "live" && mode === "speaking" ? "bob" : ""}`} />
        </div>
        <h1 className="mt-3 text-2xl font-semibold tracking-tight">{ctx.name ? `Hi ${ctx.name}.` : "Hi there."} Talk it through with Praxy</h1>
        <p className="mt-2 text-sm text-muted" aria-live="polite">
          {state === "idle" && "A 3-minute call with Praxy's AI assistant about your search. It starts only when you press the button."}
          {state === "connecting" && "Connecting… allow the microphone if your browser asks."}
          {state === "live" && `${mode === "speaking" ? "Praxy is speaking" : "Listening"} · ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")} left`}
          {state === "ended" && "Call ended. Thanks for talking it through."}
          {state === "error" && err}
        </p>
        {!agentId ? (
          <p className="mt-5 rounded-xl bg-soft px-3 py-2 text-sm text-muted">Voice calls aren&apos;t switched on yet. The link below still works.</p>
        ) : state === "live" || state === "connecting" ? (
          <button onClick={end} className="mt-5 rounded-full bg-ink px-6 py-3 font-medium text-white">End call</button>
        ) : (
          <button onClick={start} className="btn-neon mt-5 rounded-full px-6 py-3 font-medium text-white">{state === "idle" ? "Start the call" : "Call again"}</button>
        )}
        <p className="mt-4 text-xs text-muted">You&apos;re talking to an AI, not a person. Audio is processed by our voice provider to run the call. We never ask for passwords, OTPs or ID numbers.</p>
      </section>

      {ctx.jobs.length > 0 && (
        <section className="mt-4 rounded-[var(--radius-card)] border border-line bg-paper p-5 shadow-float">
          <h2 className="text-xs font-medium uppercase tracking-wider text-muted">Roles Praxy found for you{ctx.city ? ` · ${ctx.city}` : ""}</h2>
          <ul className="mt-3 space-y-2">{ctx.jobs.map(([t, o]) => <li key={t + o} className="rounded-xl bg-tint/60 px-3 py-2 text-sm"><b>{t}</b> <span className="text-muted">at {o}</span></li>)}</ul>
        </section>
      )}
      <a href={signup} className="mt-4 rounded-full border border-petrol/30 bg-paper px-5 py-3 text-center font-medium text-petrol">Let Praxy find and apply to roles for me →</a>
    </main>
  );
}
