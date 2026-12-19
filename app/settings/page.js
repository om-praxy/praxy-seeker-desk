"use client";

import { useEffect, useState } from "react";
import { DEFAULTS, FAMILY_LIST, LEVELS, getSettings, nice, saveSettings } from "@/lib/client";
import { MODELS, PRICES } from "@/lib/prices";
import { Panel, Shell } from "../nav";

const field = "w-full rounded-xl border border-line bg-paper px-3 py-2 text-[15px] outline-none focus:border-petrol focus:ring-4 focus:ring-petrol/10";

function Row({ label, hint, children }) {
  return (
    <label className="grid gap-1.5 border-t border-line py-4 first:border-0 first:pt-0 md:grid-cols-[260px_1fr] md:gap-6">
      <span><b className="block font-medium">{label}</b><span className="text-sm text-muted">{hint}</span></span>
      <span className="min-w-0">{children}</span>
    </label>
  );
}

export default function Settings() {
  const [s, setS] = useState(DEFAULTS);
  const [saved, setSaved] = useState(false);
  useEffect(() => setS(getSettings()), []);
  const set = (k) => (e) => { const v = e.target.type === "checkbox" ? e.target.checked : e.target.type === "number" ? Number(e.target.value) : e.target.value; setS((o) => ({ ...o, [k]: v })); setSaved(false); };
  const link = (() => { try { const u = new URL(s.signup); return `${u.origin}${u.pathname}?utm_source=reddit&utm_medium=seeker_reply&utm_campaign=${s.campaign || "seeker_agent"}`; } catch { return "Not a valid https link"; } })();
  const save = () => { saveSettings(s); setSaved(true); };
  const icp = s.icp || DEFAULTS.icp;
  const setIcp = (patch) => { setS((o) => ({ ...o, icp: { ...icp, ...patch } })); setSaved(false); };
  const toggle = (k, v) => setIcp({ [k]: icp[k].includes(v) ? icp[k].filter((x) => x !== v) : [...icp[k], v] });
  const chip = (on) => `rounded-full px-2.5 py-1 text-xs font-medium sm:px-3 sm:py-1.5 sm:text-sm transition ${on ? "bg-petrol text-white" : "bg-soft text-ink hover:bg-tint"}`;
  const price = (m) => `$${PRICES[m][0]} in · $${PRICES[m][1]} out per 1M tokens`;

  return (
    <Shell title="Settings" pose="laptop" lead="How the agent reads, writes and links. Saved in this browser.">
      <div className="grid gap-4">
        <Panel title="Models">
          <Row label="Reader" hint="Reads the post and pulls out the profile. Runs on every post.">
            <select value={s.fast} onChange={set("fast")} className={field}>{MODELS.map((m) => <option key={m}>{m}</option>)}</select>
            <span className="mt-1 block text-xs text-muted">{price(s.fast)}</span>
          </Row>
          <Row label="Writer" hint="Picks 3 jobs and writes the reply and the DM. Runs only for job seekers.">
            <select value={s.writer} onChange={set("writer")} className={field}>{MODELS.map((m) => <option key={m}>{m}</option>)}</select>
            <span className="mt-1 block text-xs text-muted">{price(s.writer)}. If a model is unavailable, the agent falls back to the next one and the Pricing page shows which ran.</span>
          </Row>
        </Panel>

        <Panel title="ICP · who the agent works for" right={<span className="text-xs text-muted">Used to score, to decide whether to draft, and for the funnel&apos;s &ldquo;In ICP&rdquo; step</span>}>
          <Row label="Job families" hint="The kinds of roles Praxy wants these people for.">
            <span className="flex flex-wrap gap-1.5">{FAMILY_LIST.map((f) => <button type="button" key={f} onClick={() => toggle("families", f)} className={chip(icp.families.includes(f))}>{nice(f)}</button>)}</span>
          </Row>
          <Row label="Levels" hint="Seniority the agent should draft for. Unknown level always passes.">
            <span className="flex flex-wrap gap-1.5">{LEVELS.map((l) => <button type="button" key={l} onClick={() => toggle("levels", l)} className={chip(icp.levels.includes(l))}>{nice(l)}</button>)}</span>
          </Row>
          <Row label="Cities" hint="Comma-separated. Empty means anywhere in India.">
            <input value={icp.cities.join(", ")} onChange={(e) => setIcp({ cities: e.target.value.split(",").map((c) => c.trim()).filter(Boolean) })} placeholder="Bengaluru, Pune, Hyderabad" className={field} />
          </Row>
          <Row label="Location rules" hint="India-only market, and whether remote-friendly people count when their city isn't listed.">
            <span className="flex flex-wrap gap-4 text-sm">
              <span className="flex items-center gap-2"><input type="checkbox" checked={icp.india} onChange={(e) => setIcp({ india: e.target.checked })} className="h-4 w-4 accent-[#1d4fd8]" />India only</span>
              <span className="flex items-center gap-2"><input type="checkbox" checked={icp.remote} onChange={(e) => setIcp({ remote: e.target.checked })} className="h-4 w-4 accent-[#1d4fd8]" />Remote counts</span>
            </span>
          </Row>
          <Row label="Draft only for the ICP" hint="Off: draft for anyone who is job hunting and flag the ICP miss instead.">
            <span className="flex items-center gap-3"><input type="checkbox" checked={s.icp_only} onChange={set("icp_only")} className="h-5 w-5 accent-[#1d4fd8]" /><span className="text-sm">{s.icp_only ? "On: outside-ICP posts are scored, not drafted" : "Off: everyone gets a draft"}</span></span>
          </Row>
        </Panel>

        <Panel title="Sign-up link">
          <Row label="Sign-up page" hint="Where the DM sends people. Must be https.">
            <input value={s.signup} onChange={set("signup")} className={field} inputMode="url" />
          </Row>
          <Row label="Campaign tag" hint="utm_campaign on every link, so sign-ups trace back to this agent.">
            <input value={s.campaign} onChange={set("campaign")} className={field} pattern="[A-Za-z0-9_\-]{1,40}" />
          </Row>
          <Row label="Link in the public reply" hint="Off keeps the public reply pure help; the link goes only in the DM after they reply.">
            <span className="flex items-center gap-3"><input type="checkbox" checked={s.link_in_reply} onChange={set("link_in_reply")} className="h-5 w-5 accent-[#1d4fd8]" /><span className="text-sm">{s.link_in_reply ? "On: reply ends with one line about Praxy and the link" : "Off (recommended): no pitch in public"}</span></span>
          </Row>
          <div className="mt-2 rounded-xl bg-soft px-3 py-2.5 font-mono text-[12.5px] break-all text-petrol">{link}</div>
        </Panel>

        <Panel title="Rules and costs">
          <Row label="Minimum fit to draft" hint="Below this score the agent skips writing and saves the model call.">
            <span className="flex items-center gap-3"><input type="range" min="0" max="90" step="5" value={s.min_fit} onChange={set("min_fit")} className="w-full accent-[#1d4fd8]" /><b className="w-10 text-right tabular-nums">{s.min_fit}</b></span>
          </Row>
          <Row label="Owner" hint="Name stamped on queue rows."><input value={s.owner} onChange={set("owner")} className={field} /></Row>
          <Row label="Operator key" hint="Unlocks the Call step (phone calls cost Bolna credit). Saved in this browser only."><input type="password" autoComplete="off" value={s.operator_key || ""} onChange={set("operator_key")} className={field} /></Row>
          <Row label="Minutes per post by hand" hint="Used for hand work saved and the cost comparison."><input type="number" min="1" max="120" value={s.minutes_per_post} onChange={set("minutes_per_post")} className={field} /></Row>
          <Row label="Hourly cost of a person (₹)" hint="What an hour of growth time costs. Assumption, edit to yours."><input type="number" min="0" value={s.hourly_inr} onChange={set("hourly_inr")} className={field} /></Row>
          <Row label="USD to INR" hint="For showing model cost in rupees."><input type="number" min="1" step="0.5" value={s.usd_inr} onChange={set("usd_inr")} className={field} /></Row>
        </Panel>

        <div className="flex flex-wrap items-center gap-3">
          <button onClick={save} className="btn-primary rounded-full px-6 py-2.5 font-medium text-white shadow-float active:scale-[.98]">Save settings</button>
          <button onClick={() => { setS(DEFAULTS); setSaved(false); }} className="rounded-full bg-soft px-5 py-2.5 font-medium hover:bg-tint">Reset to defaults</button>
          <button onClick={() => { if (confirm("Clear all runs, the queue and the live-feed history in this browser? Settings stay.")) { ["seekerRuns", "seekerQ", "seekerSeen"].forEach((k) => localStorage.removeItem(k)); setSaved(false); alert("Demo data cleared. The funnel starts at zero."); } }} className="ml-auto rounded-full border border-line px-5 py-2.5 font-medium text-danger hover:border-danger/40">Reset demo data</button>
          {saved && <span className="rise text-sm text-ok">Saved. The next run uses these.</span>}
        </div>
      </div>
    </Shell>
  );
}
