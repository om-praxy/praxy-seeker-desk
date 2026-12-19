"use client";

import CallWidget from "./widget";

export default function Call({ ctx }) {
  const signup = `https://praxy.me/?utm_source=voice&utm_medium=voice_call&utm_campaign=seeker_agent${ctx.ref ? `&utm_content=${ctx.ref}` : ""}`;

  return (
    <main className="mx-auto flex min-h-dvh max-w-lg flex-col px-4 py-6">
      <img src="/brand/praxy-wordmark-ink.svg" alt="Praxy" className="h-6 w-auto self-start" />
      <CallWidget refId={ctx.ref} name={ctx.name} className="mt-8" />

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
