"use client";

import { useEffect, useState } from "react";
import { DEFAULTS, getSettings, inr, runLog, store, usd } from "@/lib/client";
import { PRICES } from "@/lib/prices";
import { Panel, Shell } from "../nav";

const Stat = ({ v, l, sub }) => (
  <div className="min-w-0 rounded-2xl border border-line bg-paper p-4">
    <b className="block text-2xl font-semibold tabular-nums">{v}</b>
    <span className="text-sm text-muted">{l}</span>
    {sub && <span className="mt-1 block text-xs text-muted">{sub}</span>}
  </div>
);

export default function Pricing() {
  const [runs, setRuns] = useState([]);
  const [queue, setQueue] = useState([]);
  const [s, setS] = useState(DEFAULTS);
  useEffect(() => { setRuns(runLog.get()); setQueue(store.get()); setS(getSettings()); }, []);

  const costed = runs.filter((r) => r.cost);
  const drafts = costed.filter((r) => r.drafted);
  const total = costed.reduce((a, r) => a + r.cost.usd, 0);
  const draftCost = drafts.length ? drafts.reduce((a, r) => a + r.cost.usd, 0) / drafts.length : 0;
  const signups = queue.filter((x) => x.status === "signed_up").length;
  const handPerPost = (s.minutes_per_post / 60) * s.hourly_inr; // ₹
  const credits = costed.reduce((a, r) => a + (r.cost.leadocean_credits || 0), 0);
  const tokens = (r) => r.cost.calls.reduce((a, c) => a + (c.in || 0) + (c.out || 0) + (c.think || 0), 0);
  const used = new Set(costed.flatMap((r) => r.cost.calls.filter((c) => !c.failed).map((c) => c.model)));

  return (
    <Shell title="What each draft cost" pose="hold-card" lead="Tokens per run, priced at Google's paid-tier rates: the cost at scale.">
      <div className="grid gap-4">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat v={drafts.length ? inr(draftCost, s.usd_inr) : "–"} l="per drafted reply + DM" sub={drafts.length ? `${usd(draftCost)} · ${drafts.length} drafts` : "Run the agent on a post"} />
          <Stat v={inr(total, s.usd_inr)} l="spent on models so far" sub={`${usd(total)} over ${costed.length} runs`} />
          <Stat v={signups ? inr(total / signups, s.usd_inr) : "–"} l="model cost per sign-up" sub={`${signups} sign-ups marked in the queue`} />
          <Stat v={drafts.length ? `${Math.round(handPerPost / Math.max(draftCost * s.usd_inr, 0.01)).toLocaleString("en-IN")}×` : "–"} l="cheaper than by hand" sub={`by hand ≈ ₹${Math.round(handPerPost)} a post (${s.minutes_per_post} min at ₹${s.hourly_inr}/h)`} />
        </div>

        <Panel title="Cost by run" right={<span className="text-xs text-muted">Live Praxy jobs API: 1 call a run, free · LeadOcean: {credits} credits used (no match is free)</span>}>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="text-xs uppercase tracking-wider text-muted"><tr>{["When", "Seeker", "Fit", "Models", "Tokens", "Model cost", "₹"].map((h) => <th key={h} className="border-b border-line px-2 py-2 font-medium">{h}</th>)}</tr></thead>
              <tbody>
                {costed.map((r) => (
                  <tr key={r.id} className="border-b border-line/70 align-top">
                    <td className="whitespace-nowrap px-2 py-2.5 text-muted">{new Date(r.at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</td>
                    <td className="max-w-[220px] truncate px-2 py-2.5">{r.handle || "–"}{!r.drafted && <span className="ml-1.5 rounded-full bg-soft px-1.5 text-xs text-muted">no draft</span>}</td>
                    <td className="px-2 py-2.5 tabular-nums">{r.score ?? "–"}</td>
                    <td className="px-2 py-2.5">
                      {r.cost.calls.map((c, i) => (
                        <span key={i} className={`mr-1 mb-1 inline-block rounded-md px-1.5 py-0.5 text-xs ${c.failed ? "bg-warn-soft text-warn line-through" : "bg-soft"}`} title={c.failed || `${c.in} in · ${c.out} out · ${c.think} thinking · ${c.ms} ms`}>{c.step}: {c.model.replace("gemini-", "")}</span>
                      ))}
                    </td>
                    <td className="px-2 py-2.5 tabular-nums">{tokens(r).toLocaleString("en-IN")}</td>
                    <td className="px-2 py-2.5 tabular-nums">{usd(r.cost.usd)}</td>
                    <td className="px-2 py-2.5 font-medium tabular-nums">{inr(r.cost.usd, s.usd_inr)}</td>
                  </tr>
                ))}
                {!costed.length && <tr><td colSpan={7} className="px-2 py-5 text-muted">No priced runs yet. Run the agent on the Desk and each run appears here with its tokens and cost.</td></tr>}
              </tbody>
            </table>
          </div>
        </Panel>

        <Panel title="Price list" right={<span className="text-xs text-muted">USD per 1M tokens · thinking bills as output</span>}>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {Object.entries(PRICES).filter(([m]) => m.startsWith("gemini-")).map(([m, [i, o]]) => (
              <div key={m} className={`flex items-center justify-between rounded-xl border px-3 py-2.5 text-sm ${used.has(m) || m === s.writer ? "border-petrol/40 bg-tint" : "border-line"}`}>
                <span className="font-medium">{m}{m === s.writer && <span className="ml-1.5 text-xs text-petrol">writer</span>}{m === s.fast && <span className="ml-1.5 text-xs text-petrol">reader</span>}</span>
                <span className="tabular-nums text-muted">${i} · ${o}</span>
              </div>
            ))}
          </div>
          <p className="mt-3 text-xs text-muted">Model cost uses each call's real token counts from the API response. Rupees use ₹{s.usd_inr}/$ (change in Settings). Not counted: Vercel hosting (free tier) and the person's review time.</p>
        </Panel>
      </div>
    </Shell>
  );
}
