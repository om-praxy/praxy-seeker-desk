"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { DEFAULTS, funnel, getSettings, inr, runLog, seenBox, store, usd } from "@/lib/client";
import { Header, Pose } from "./nav";
import CallWidget from "./call/widget";
import CallStep from "./call-step";

const STAGES = [
  ["read", "Read", "the post"],
  ["understand", "Understand", "who they are"],
  ["enrich", "Enrich", "LeadOcean"],
  ["score", "Score", "fit 0–100"],
  ["match", "Match", "3 real jobs"],
  ["write", "Write", "reply + DM"],
];
const TIER = {
  Hot: { label: "Hot", cls: "bg-ok-soft text-ok", bar: "#2d6b48" },
  Warm: { label: "Warm", cls: "bg-warn-soft text-warn", bar: "#b07a00" },
  Nurture: { label: "Nurture", cls: "bg-tint text-petrol", bar: "#1d4fd8" },
};
const STATUS = { approved: "bg-tint text-petrol", posted: "bg-soft text-ink", replied: "bg-warn-soft text-warn", signed_up: "bg-ok-soft text-ok", rejected: "bg-soft text-muted" };
const NEXT = { approved: ["posted", "Mark posted"], posted: ["replied", "They replied"], replied: ["signed_up", "Signed up"] };
const fmtN = (n) => (n >= 100000 ? (n / 100000).toFixed(n >= 1000000 ? 0 : 1) + "L" : n >= 1000 ? Math.round(n / 1000) + "k" : n);
const money = (s) => (s ? `${s[2] === "INR" ? "₹" : s[2] + " "}${fmtN(s[0])}${s[1] && s[1] !== s[0] ? "–" + fmtN(s[1]) : ""}/${/year/.test(s[3]) ? "yr" : s[3]}` : "");
const words = (t) => (t.trim() ? t.trim().split(/\s+/).length : 0);

// Reverse triangle: fixed taper so the shape reads as a funnel even at zero; numbers and step rates carry the data.
const SAMPLES = [
  ["Fresher · Hyderabad", "Final-year B.Tech CSE student from Hyderabad. Built 3 React + Node projects, did a 2 month internship. Looking for SDE fresher roles or internships, remote or Hyderabad. 200 applications, zero calls. What am I doing wrong?"],
  ["Laid off · Pune", "Got laid off from a fintech startup last week. 4 years as a data analyst: SQL, Power BI, Python, some dbt. Based in Pune, open to Bengaluru or remote. Any leads or advice on where to look?"],
  ["Senior PM · Mumbai", "Product manager with 6 years in B2B SaaS (Freshworks, then a Series B startup). Moving back to Mumbai from Bengaluru in January. Looking for senior PM or group PM roles in fintech or SaaS. Open to hybrid. DMs open."],
];
const into = (id) => setTimeout(() => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" }), 80);

function Funnel({ stages, via }) {
  const W = 460, H = 36, G = 5, n = stages.length, tip = 0.3;
  const w = (i) => W * (1 - ((1 - tip) * i) / n);
  const first = stages[0][1], last = stages[n - 1][1];
  return (
    <figure className="relative min-w-0" aria-label={`Funnel: ${stages.map(([l, v]) => `${l} ${v}`).join(", ")}`}>
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2 text-xs text-muted">
        <span className="font-medium uppercase tracking-[0.1em] text-petrol">Funnel · post to sign-up</span>
        <span>{via.map(([k, v]) => `${v} ${k === "url" ? "URL" : k}`).join(" · ")}</span>
      </div>
      <svg viewBox={`0 0 ${W} ${n * (H + G)}`} className="w-full overflow-visible">
        <defs>
          <linearGradient id="fa" x1="0" x2="1"><stop offset="0" stopColor="#3b7bff" /><stop offset="1" stopColor="#1a3fae" /></linearGradient>
          <linearGradient id="fh" x1="0" x2="1"><stop offset="0" stopColor="#3f8a5f" /><stop offset="1" stopColor="#245a3c" /></linearGradient>
        </defs>
        {stages.map(([label, v, who, hint], i) => {
          const y = i * (H + G), a = w(i), b = w(i + 1), prev = i ? stages[i - 1][1] : null;
          const rate = prev ? Math.round((v / prev) * 100) : null;
          return (
            <g key={label} className="rise" style={{ animationDelay: `${i * 70}ms` }}>
              <title>{`${label}: ${v}. ${hint}`}</title>
              <polygon points={`${(W - a) / 2},${y} ${(W + a) / 2},${y} ${(W + b) / 2},${y + H} ${(W - b) / 2},${y + H}`} fill={`url(#${who === "agent" ? "fa" : "fh"})`} opacity={v ? 1 - i * 0.035 : 0.28} />
              <text x={W / 2} y={y + H / 2 + 5} textAnchor="middle" fill="#fff" fontSize="14"><tspan fontWeight="700">{v}</tspan><tspan dx="6" opacity=".9">{label}</tspan></text>
              {rate != null && <text x={(W + a) / 2 + 8} y={y + 6} fontSize="11" fill="#4f5d78">{prev ? `${rate}%` : "–"}</text>}
            </g>
          );
        })}
        <circle className="drip" cx={W / 2} r="3" fill="#7fd0ff" />
      </svg>
      <figcaption className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 text-xs text-muted">
        <span className="flex items-center gap-3"><span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-sm bg-petrol" />agent</span><span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-sm bg-ok" />person</span><span>% of step above</span></span>
        <b className="whitespace-nowrap text-sm text-ink">{first ? ((last / first) * 100).toFixed(first < 20 ? 0 : 1) : 0}% post → sign-up</b>
      </figcaption>
      <img src="/brand/praxy-standing-blue.png" alt="" className="pointer-events-none absolute bottom-9 left-1 hidden w-16 drop-shadow-[0_12px_16px_rgb(11_42_111/0.18)] sm:block" />
    </figure>
  );
}

function Card({ n, title, right, children, className = "", id }) {
  return (
    <section id={id} className={`min-w-0 rounded-[var(--radius-card)] border border-line bg-paper p-5 shadow-float ${className}`}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-[13px] font-medium uppercase tracking-[0.08em] text-muted">
          <span className="grid h-5 w-5 place-items-center rounded-md bg-ink text-[11px] text-white">{n}</span>
          {title}
        </h2>
        {right}
      </div>
      {children}
    </section>
  );
}

// The use case end to end: each step, who does it, and the funnel stage it moves.
const HOW = [
  ["peek", "Spot", "A public “looking for work” post on HN, Bluesky, X or Instagram, or one you paste.", "Triggers"],
  ["thinking", "Read", "Role, level, city and urgency, checked against your ICP.", "Job seekers · In ICP"],
  ["laptop", "Match", "Three live Praxy jobs that fit, from one jobs API call.", "Drafted"],
  ["wave-hello", "Call", "Praxy calls the seeker who asked, with their profile and three jobs. Two minutes, Indian English.", "Called"],
  ["present-left", "Write", "A public reply that helps without pitching, and a DM for when they answer.", "Drafted"],
  ["thumbs-up", "Approve & post", "You approve, copy and post. Nothing is ever sent for you.", "Approved · Posted"],
  ["celebrate", "Sign up", "Replies are read for you; a tracked link ties each sign-up to its post.", "Replied · Signed up"],
];

const LOADING = { read: "Reading the post", understand: "Working out role, level and city", enrich: "Looking them up", score: "Checking your ICP and pulling live jobs", match: "Picking three that fit", write: "Writing the reply and the DM" };
const Dots = () => <span aria-hidden>{[0, 1, 2].map((i) => <span key={i} className="blink" style={{ animationDelay: `${i * 0.2}s` }}>.</span>)}</span>;
const Progress = ({ n }) => (
  <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-line/70">
    <div className="h-full origin-left rounded-full bg-petrol transition-transform duration-500" style={{ transform: `scaleX(${Math.max(0.06, n / STAGES.length)})` }} />
  </div>
);

// One row: seven steps on a track. The active step glows; during a run it follows the agent.
function HowItWorks({ active, live, secRef }) {
  const WHO = ["Agent", "Agent", "Agent", "You", "Agent", "You", "Tracking"];
  const track = useRef(null);
  useEffect(() => { // on narrow screens, keep the live step in view (sideways only, inside the row)
    const el = track.current, li = el?.querySelectorAll("li")[active];
    if (live && li && el.scrollWidth > el.clientWidth) el.scrollTo({ left: li.offsetLeft - (el.clientWidth - li.offsetWidth) / 2, behavior: "smooth" });
  }, [active, live]);
  return (
    <section ref={secRef} aria-labelledby="how" className="py-4">
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 id="how" className="text-xs font-medium uppercase tracking-[0.12em] text-petrol">How it works · post to sign-up</h2>
        <span className="flex items-center gap-1.5 text-xs text-muted">{live && <span className="blink h-1.5 w-1.5 rounded-full bg-ok" />}{live ? "Following this run" : <span className="hidden sm:inline">Agent does 1–4 · you do 5 · tracking does 6</span>}</span>
      </div>
      <div ref={track} className="-mx-4 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:px-0">
        <ol className="relative grid min-w-[62rem] grid-cols-7 gap-2 rounded-[var(--radius-card)] border border-line bg-paper px-3 py-4 shadow-float">
          <div aria-hidden className="pointer-events-none absolute left-[7.14%] right-[7.14%] top-[3.25rem] h-0.5 rounded-full bg-line">
            <div className="h-full origin-left rounded-full bg-petrol transition-transform duration-700" style={{ transform: `scaleX(${active / (HOW.length - 1)})` }} />
            <span className="travel absolute inset-0"><i className="absolute -top-[3px] left-0 h-2 w-2 rounded-full bg-sky shadow-[0_0_8px_var(--color-sky)]" /></span>
          </div>
          {HOW.map(([pose, title, line, stage], i) => {
            const on = i === active, past = i < active;
            return (
              <li key={title} className="relative z-10 flex min-w-0 flex-col items-center px-1 text-center">
                <div className={`relative flex h-[4.5rem] w-[4.5rem] items-start justify-center overflow-hidden rounded-full border-2 pt-1.5 transition duration-500 ${on ? "scale-110 border-petrol bg-tint shadow-[0_0_0_6px_rgb(29_79_216/0.12)]" : past ? "border-ok/40 bg-ok-soft" : "border-line bg-soft"}`}>
                  <Pose name={pose} className={`h-[6.5rem] w-auto max-w-none ${on ? "bob" : ""}`} />
                </div>
                {on && <span aria-hidden className="ping absolute top-0 h-[4.5rem] w-[4.5rem] rounded-full border-2 border-petrol" />}
                <span className={`mt-2.5 text-[11px] font-semibold ${WHO[i] === "You" ? "text-ok" : "text-petrol"}`}>{i + 1} · {WHO[i]}</span>
                <b className={`text-sm font-semibold transition-colors ${on ? "text-petrol" : ""}`}>{title}</b>
                <p className="mt-0.5 line-clamp-3 text-xs leading-snug text-muted" title={line}>{line}</p>
                <span className={`mt-2 rounded-full px-2 py-0.5 text-[10px] font-medium transition-colors ${on ? "bg-petrol text-white" : "bg-soft text-muted"}`}>{stage}</span>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}

const NET = { hn: "Hacker News", bluesky: "Bluesky", x: "X", instagram: "Instagram" }; // feed platforms (X and Instagram need keys, see Connectors)

export default function Page() {
  const [tab, setTab] = useState("paste");
  const [post, setPost] = useState("");
  const [url, setUrl] = useState("");
  const [feed, setFeed] = useState({ state: "idle", items: [] });
  const [ff, setFf] = useState({ platform: "hn", intent: "looking", q: "", india: true }); // feed search
  const [busy, setBusy] = useState(false);
  const [stages, setStages] = useState({});
  // How it works follows the live run; between runs it steps through on its own (paused off-screen).
  const howRef = useRef(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let seen = true;
    const io = new IntersectionObserver(([e]) => { seen = e.isIntersecting; });
    if (howRef.current) io.observe(howRef.current);
    const t = setInterval(() => seen && !document.hidden && setTick((n) => n + 1), 2600);
    return () => { clearInterval(t); io.disconnect(); };
  }, []);
  const [run, setRun] = useState(null);
  const [error, setError] = useState("");
  const [reply, setReply] = useState("");
  const [dm, setDm] = useState("");
  const [decided, setDecided] = useState(false); // false | "approved" | "rejected"
  const [cfg, setCfg] = useState(DEFAULTS);
  const [queue, setQueue] = useState([]);
  const [runs, setRuns] = useState([]);
  const [seen, setSeen] = useState([]);
  const rec = useRef(null);
  const [toast, setToast] = useState("");
  const timers = useRef({});
  const toastT = useRef();

  useEffect(() => { setQueue(store.get()); setRuns(runLog.get()); setSeen(seenBox.get()); setCfg(getSettings()); }, []);
  const logRun = (patch) => { if (!rec.current) return; rec.current = { ...rec.current, ...patch }; const all = runLog.get().filter((r) => r.id !== rec.current.id); all.unshift(rec.current); runLog.set(all); setRuns(all); };
  const say = (m) => { setToast(m); clearTimeout(toastT.current); toastT.current = setTimeout(() => setToast(""), 1800); };
  const saveQ = (q) => { store.set(q); setQueue(q); };
  const copy = (t) => navigator.clipboard?.writeText(t).then(() => say("Copied"), () => say("Copy blocked: select and copy"));

  const loadFeed = useCallback(async (f = ff) => {
    setFeed({ state: "loading", items: [] });
    try {
      const had = seenBox.get();
      const qs = new URLSearchParams({ platform: f.platform, intent: f.intent, q: f.q, india: f.india ? "1" : "0", exclude: had.map((x) => x.id).join(",") });
      const r = await (await fetch("/api/feed?" + qs)).json();
      if (!r.items?.length) throw new Error(r.error || (r.total ? `All ${r.total} matching posts already scanned: try another intent or platform` : "No matching posts right now: try another intent, platform or query"));
      const all = [...r.items.map((x) => ({ id: x.id, url: x.url, at: new Date().toISOString() })), ...had];
      seenBox.set(all); setSeen(all); // spotted: counted once the agent reads one
      setFeed({ state: "ok", items: r.items, remaining: r.remaining, query: r.query });
    } catch (e) { setFeed({ state: "error", items: [], error: e.message }); }
  }, [ff]);
  const search = (patch) => { const f = { ...ff, ...patch }; setFf(f); loadFeed(f); };

  const stage = (k, status, note) => {
    const now = performance.now();
    if (status === "run") timers.current[k] = now;
    setStages((s) => ({ ...s, [k]: { status, note: note ?? s[k]?.note, secs: status !== "run" && timers.current[k] ? ((now - timers.current[k]) / 1000).toFixed(1) : s[k]?.secs } }));
  };

  const onEvent = (e) => {
    const d = e.data || {};
    if (e.step === "error") { setError(e.message); setStages((s) => Object.fromEntries(Object.entries(s).map(([k, v]) => [k, v.status === "run" ? { status: "" } : v]))); return; }
    if (e.step === "end") { if (e.cost && rec.current) logRun({ cost: e.cost, link: e.link }); setRun((r) => ({ ...r, cost: e.cost, link: e.link })); if (e.ms) say(`Done in ${(e.ms / 1000).toFixed(1)}s${e.cost ? " · " + usd(e.cost.usd) : ""}`); return; }
    if (e.status === "run") return stage(e.step, "run");
    if (e.step === "read") stage("read", "done", `${d.chars} characters`);
    if (e.step === "understand") { stage("understand", "done", d.headline); setRun((r) => ({ ...r, profile: d })); logRun({ read: true, seeker: d.is_job_seeker, handle: d.handle }); }
    if (e.step === "enrich") { stage("enrich", e.status, e.status === "done" ? [d.title, d.company].filter(Boolean).join(" · ") || "matched" : d.note); setRun((r) => ({ ...r, enrich: d })); }
    if (e.step === "score") {
      stage("score", "done", `${d.score} · ${d.tier}${d.icp ? (d.icp.in ? " · in ICP" : " · outside ICP") : ""}${d.live?.count ? ` · ${d.live.count} live roles` : ""}`);
      setRun((r) => ({ ...r, fit: d }));
      logRun({ score: d.score, tier: d.tier, icp: d.icp ? d.icp.in : true });
    }
    if (e.step === "match") { stage("match", "done", d.picks.map((p) => p.o).join(", ")); setRun((r) => ({ ...r, picks: d.picks })); }
    if (e.step === "write") {
      if (e.status === "skip") { stage("match", "skip", "skipped"); stage("write", "skip", "skipped"); setRun((r) => ({ ...r, skip: d.reason })); return; }
      stage("write", "done", d.angle); logRun({ drafted: true });
      setRun((r) => ({ ...r, write: d }));
      setReply(d.public_reply); setDm(d.followup_dm); into("drafts");
    }
  };

  const go = async (override) => {
    const p = override ? override.post || "" : tab === "url" ? "" : post.trim();
    const u = override ? override.url || "" : tab === "url" ? url.trim() : "";
    if (!p && !u) return say("Paste a post or a URL first");
    setBusy(true); setStages({}); setError(""); setDecided(false); timers.current = {}; setCfg(getSettings());
    rec.current = { id: Date.now(), at: new Date().toISOString(), via: override?.via || (u ? "url" : "paste"), url: override?.src || u }; logRun({}); // every trigger is the top of the funnel
    setRun({ source: override?.src || u || p.match(/https?:\/\/\S+/)?.[0] || "" });
    try {
      const res = await fetch("/api/run", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ post: p, url: u, settings: { ...getSettings(), ref: rec.current?.id } }) });
      const reader = res.body.getReader(), dec = new TextDecoder();
      let buf = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let i;
        while ((i = buf.indexOf("\n")) >= 0) { const line = buf.slice(0, i); buf = buf.slice(i + 1); if (line.trim()) onEvent(JSON.parse(line)); }
      }
    } catch (e) { onEvent({ step: "error", message: e.message }); }
    setBusy(false);
  };

  useEffect(() => {
    const k = (e) => { if ((e.metaKey || e.ctrlKey) && e.key === "Enter") go(); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  });

  // A draft made through the MCP server arrives as #draft=<base64url {ref, src, events}>: replay it here so a
  // person reviews and approves it, and the funnel tracks it like any other run. The fragment never reaches a server.
  useEffect(() => {
    const load = () => {
    const m = location.hash.match(/^#draft=([\w-]+)$/);
    if (!m) return;
    history.replaceState(null, "", location.pathname + location.search);
    try {
      const { ref, src, events } = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(m[1].replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0))));
      if (runLog.get().some((r) => r.id === ref)) return say("That draft is already in the Desk");
      setStages({}); setError(""); setDecided(false);
      rec.current = { id: ref, at: new Date().toISOString(), via: "mcp", url: src }; logRun({});
      setRun({ source: src });
      events.forEach(onEvent);
      say("Draft from your AI app: review and approve it here");
    } catch { say("That draft link is damaged: run the post again"); }
    };
    load(); // fresh tab from the AI app
    addEventListener("hashchange", load); // link opened while the Desk is already open
    return () => removeEventListener("hashchange", load);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const decide = (status) => {
    if (!run?.write) return;
    const top = run.picks?.[0];
    saveQ([{ id: Date.now(), at: new Date().toISOString(), handle: run.profile.handle, headline: run.profile.headline, platform: run.profile.platform,
      score: run.fit.score, tier: run.fit.tier, top: top ? `${top.t} · ${top.o}` : "", reply, dm, url: run.source, email: run.enrich?.email || "", status, owner: cfg.owner, link: run.link || "", usd: run.cost?.usd ?? null, icp: run.fit.icp ? run.fit.icp.in : null }, ...store.get()]);
    setDecided(status); if (status === "approved") into("ready"); say(status === "approved" ? "Approved: added to the queue" : "Rejected and logged");
  };
  const mark = (id, status) => {
    const q = store.get(); const x = q.find((r) => r.id === id);
    if (status === "posted") { const u = prompt("Link to the reply you posted (lets the agent check for their answer on HN and Bluesky). Leave empty to skip.", ""); if (u === null) return; x.replyUrl = u.trim(); }
    x.status = status; x[status + "At"] = new Date().toISOString(); saveQ(q); say(`Marked ${status.replace("_", " ")}`);
  };
  // Voice note: the approved DM read in the Praxy voice. It plays here first and downloads, to attach by hand.
  const voiceNote = async (x) => {
    say("Making the voice note…");
    const r = await fetch("/api/voice-note", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: x.dm }) }).catch(() => null);
    if (!r?.ok) return say((await r?.json().catch(() => null))?.error || "Voice note failed");
    const url = URL.createObjectURL(await r.blob());
    new Audio(url).play().catch(() => {});
    Object.assign(document.createElement("a"), { href: url, download: `praxy-voice-note-${(x.handle || "seeker").replace(/\W+/g, "-")}.mp3` }).click();
    say("Voice note ready: listen, then attach it to the DM");
  };
  // Did they start the call from the DM? The draft number rides in the sign-up link and the call.
  const checkCall = async (id) => {
    const q = store.get(); const x = q.find((r) => r.id === id);
    const ref = (x.link || "").match(/utm_content=(\d+)/)?.[1];
    if (!ref) return say("This draft has no call link");
    say("Checking calls…");
    const r = await fetch(`/api/calls?ref=${ref}`).then((res) => res.json()).catch(() => ({ note: "Call check failed" }));
    if (r.called) { x.called = true; x.calledAt = r.at; x.callSecs = r.secs; saveQ(q); return say(`They called${r.secs ? ` for ${Math.round(r.secs / 60 * 10) / 10} min` : ""}`); }
    say(r.note || r.error || "No call yet");
  };
  const checkReplies = async (id) => {
    const q = store.get(); const x = q.find((r) => r.id === id);
    say("Checking replies…");
    try {
      const r = await (await fetch(`/api/replies?url=${encodeURIComponent(x.replyUrl)}&seeker=${encodeURIComponent(x.handle || "")}`)).json();
      if (!r.supported) return say(r.note || "Mark this one by hand");
      if (r.error) return say("Couldn't read replies: " + r.error);
      x.replies = r.count; x.checkedAt = new Date().toISOString();
      if (r.from_seeker > 0 && x.status === "posted") { x.status = "replied"; x.repliedAt = x.checkedAt; }
      saveQ(q); say(r.from_seeker ? `They replied: moved to replied. Send the DM.` : `${r.count} replies, none from them yet`);
    } catch (e) { say("Couldn't read replies: " + e.message); }
  };
  const exportCsv = () => {
    if (!queue.length) return say("Queue is empty");
    const cols = ["at", "handle", "headline", "platform", "score", "tier", "top", "status", "owner", "url", "email", "reply", "dm"];
    const csv = [cols.join(","), ...queue.map((x) => cols.map((c) => `"${String(x[c] ?? "").replace(/"/g, '""')}"`).join(","))].join("\n");
    Object.assign(document.createElement("a"), { href: URL.createObjectURL(new Blob([csv], { type: "text/csv" })), download: "seeker-queue.csv" }).click();
  };

  const kept = queue.filter((x) => x.status !== "rejected").length;
  const saved = queue.length * cfg.minutes_per_post;
  const scored = runs.filter((r) => r.score != null);
  const done = new Set(runs.filter((r) => r.via === "feed" || r.via === "url").map((r) => r.url).filter(Boolean));
  const { stages: FUNNEL, trig, waiting } = funnel(runs, queue, seen);
  const via = [["paste", trig.filter((r) => (r.via || "paste") === "paste").length], ["url", trig.filter((r) => r.via === "url").length], ["feed", trig.filter((r) => r.via === "feed").length], ["MCP", trig.filter((r) => r.via === "mcp").length]].filter(([k, v]) => v || k !== "MCP");
  const tier = run?.fit ? TIER[run.fit.tier] : null;

  const cur = STAGES.find(([k]) => stages[k]?.status === "run")?.[0];
  const doneN = STAGES.filter(([k]) => ["done", "skip"].includes(stages[k]?.status)).length;
  const liveStep = busy ? (cur === "write" ? 4 : cur === "score" || cur === "match" ? 2 : cur ? 1 : 0) : stages.write?.status === "done" ? 3 : null; // after a run, Call is next
  const howStep = liveStep ?? tick % HOW.length;

  return (
    <div className="relative">
      {/* hero background: Hero Top → Canvas over the blueprint grid, two slow aurora glows */}
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[620px] overflow-hidden bg-gradient-to-b from-hero to-canvas">
        <div className="blueprint absolute inset-0" />
        <div className="aurora absolute -left-24 top-10 h-80 w-80 rounded-full bg-sky/20 blur-3xl" />
        <div className="aurora b absolute right-0 top-40 h-72 w-72 rounded-full bg-petrol/15 blur-3xl" />
      </div>

      <Header extra={<>
            {[["posts handled", runs.length], ["approved", kept], ["avg fit", scored.length ? Math.round(scored.reduce((a, r) => a + r.score, 0) / scored.length) : "–"], ["hand work saved", saved >= 60 ? (saved / 60).toFixed(1) + " h" : saved + " min"]].map(([l, v]) => (
              <div key={l} className="leading-tight"><b className="block text-lg font-semibold tabular-nums">{v}</b><span className="text-xs text-muted">{l}</span></div>
            ))}
          </>} />

      <main className="relative mx-auto max-w-[1180px] px-4">
        <section className="grid items-center gap-6 pb-4 pt-6 sm:gap-8 sm:pt-8 lg:grid-cols-[1fr_460px]">
          <div>
            <p className="text-xs font-medium uppercase tracking-[0.12em] text-petrol sm:text-sm">GTM agent for job seekers</p>
            <h1 className="mt-3 max-w-3xl text-[clamp(28px,4vw,46px)] font-semibold leading-[1.08] tracking-[-0.03em]">
              A public job-hunt post in. A helpful reply out <span className="accent-text">in 20 seconds</span>.
            </h1>
            <p className="mt-3 max-w-xl text-base text-muted sm:text-[17px]">Live Praxy jobs that fit, a no-pitch reply and a DM. You approve. By hand: 12 minutes a post.</p>
            <div className="mt-5 grid gap-2.5 sm:flex sm:flex-wrap sm:items-center sm:gap-3">
              <button onClick={() => { setTab("feed"); if (feed.state === "idle") loadFeed(); into("trigger"); }} className="btn-primary rounded-full px-5 py-3 font-medium text-white shadow-float active:scale-[.98] sm:py-2.5">Run it on a live post ↓</button>
              <button onClick={() => { setTab("paste"); into("trigger"); }} className="rounded-full border border-line bg-paper/80 px-5 py-3 font-medium hover:border-petrol sm:py-2.5">Paste your own</button>
            </div>
          </div>
          <div className="min-w-0">
            <Funnel stages={FUNNEL} via={via} />
            {waiting > 0 && (
              <button onClick={() => { setTab("feed"); if (feed.state === "idle") loadFeed(); into("trigger"); }} className="mt-2 flex w-full items-center gap-2 rounded-xl border border-dashed border-petrol/30 bg-tint/40 px-3 py-2 text-left text-xs text-muted transition hover:border-petrol">
                <span className="blink h-1.5 w-1.5 shrink-0 rounded-full bg-sky" />
                <span><b className="font-semibold text-ink">{waiting} seeker posts spotted</b> in the live feed, not read yet. Run them to grow the top of the funnel →</span>
              </button>
            )}
          </div>
        </section>

        <HowItWorks active={howStep} live={liveStep !== null} secRef={howRef} />

        <div className="grid gap-4 py-4 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)]">
          <Card n="1" title="Trigger" id="trigger" className="scroll-mt-24">
            <div role="tablist" className="mb-3 flex gap-1 rounded-xl bg-soft p-1">
              {[["paste", "Paste post"], ["url", "Post URL"], ["feed", "Live feed"]].map(([k, l]) => (
                <button key={k} role="tab" aria-selected={tab === k} onClick={() => { setTab(k); if (k === "feed" && feed.state === "idle") loadFeed(); }}
                  className={`flex-1 rounded-lg px-2 py-1.5 text-sm transition ${tab === k ? "bg-paper font-medium text-ink shadow-sm" : "text-muted hover:text-ink"}`}>{l}</button>
              ))}
            </div>
            {tab === "paste" && (
              <textarea value={post} onChange={(e) => setPost(e.target.value)} rows={8}
                placeholder={"Paste any public job-seeker post: Reddit, X, LinkedIn, HN…\n\ne.g. “Laid off last week. 4 yrs as a data analyst (SQL, Power BI, Python) in Pune. Open to Bengaluru or remote. Any leads?”"}
                className="w-full resize-y rounded-xl border border-line bg-paper px-3 py-2.5 text-[15px] outline-none transition focus:border-petrol focus:ring-4 focus:ring-petrol/10" />
            )}
            {tab === "paste" && (
              <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
                <span className="text-muted">Try one:</span>
                {SAMPLES.map(([l, t]) => (
                  <button key={l} disabled={busy} onClick={() => { setPost(t); go({ post: t, via: "paste" }); }} className="rounded-full border border-line bg-paper px-2.5 py-1 font-medium transition hover:border-petrol hover:text-petrol disabled:opacity-50">{l}</button>
                ))}
              </div>
            )}
            {tab === "url" && (
              <div>
                <input type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://news.ycombinator.com/item?id=… or a Reddit post"
                  className="w-full rounded-xl border border-line bg-paper px-3 py-2.5 outline-none focus:border-petrol focus:ring-4 focus:ring-petrol/10" />
                <p className="mt-2 text-xs text-muted">HN and Reddit posts are read directly. LinkedIn and X block readers, so paste their text instead.</p>
              </div>
            )}
            {tab === "feed" && (
              <div>
                <div className="mb-3 grid gap-2 rounded-xl bg-soft/70 p-2.5">
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="w-16 text-muted">Platform</span>
                    {Object.entries(NET).map(([k, l]) => (
                      <button key={k} onClick={() => search({ platform: k })} title={k === "x" || k === "instagram" ? `${l} reads through Praxy's own API key: see Connectors` : undefined}
                        className={`rounded-full px-2.5 py-1 font-medium transition ${ff.platform === k ? "bg-ink text-white" : "bg-paper text-ink hover:text-petrol"}`}>{l}</button>
                    ))}
                    {["Reddit", "LinkedIn"].map((l) => <span key={l} title={l === "Reddit" ? "Reddit blocks keyless readers: paste the post instead" : "LinkedIn has no post search API and we never scrape it: paste the post instead"} className="cursor-help rounded-full border border-dashed border-line px-2.5 py-1 text-muted">{l} · paste</span>)}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="w-16 text-muted">Intent</span>
                    {[["looking", "Looking for work"], ["laid_off", "Laid off"], ["fresher", "Fresher / first job"], ["switch", "Career switch"]].map(([k, l]) => (
                      <button key={k} onClick={() => search({ intent: k, q: "" })} className={`rounded-full px-2.5 py-1 font-medium transition ${ff.intent === k && !ff.q ? "bg-petrol text-white" : "bg-paper text-ink hover:text-petrol"}`}>{l}</button>
                    ))}
                  </div>
                  <form onSubmit={(e) => { e.preventDefault(); search({ q: e.currentTarget.q.value.trim() }); }} className="flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="w-16 text-muted">Query</span>
                    <input name="q" defaultValue={ff.q} placeholder="own words, e.g. data analyst Pune" className="min-w-[11rem] flex-1 rounded-full border border-line bg-paper px-3 py-1.5 outline-none focus:border-petrol" />
                    <label className="flex items-center gap-1.5 text-muted"><input type="checkbox" checked={ff.india} onChange={(e) => search({ india: e.target.checked })} className="accent-[#1d4fd8]" />India only</label>
                    <button className="rounded-full bg-ink px-3 py-1.5 font-medium text-white hover:bg-deep">Search</button>
                  </form>
                </div>
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted"><span className="blink h-1.5 w-1.5 shrink-0 rounded-full bg-ok" /><span className="truncate">{feed.items.length ? `${feed.items.length} new · ${feed.remaining ?? 0} left · “${feed.query}”` : "Pick a platform and intent"}</span></span>
                  <button onClick={() => loadFeed()} disabled={feed.state === "loading"} className="shrink-0 rounded-lg bg-ink px-2.5 py-1 text-xs font-medium text-white hover:bg-deep disabled:opacity-50">Next batch →</button>
                </div>
                <div className="flex max-h-[420px] flex-col gap-2 overflow-auto pr-1">
                  {feed.state === "loading" && <p className="rounded-xl border border-dashed border-line p-6 text-center text-sm text-muted">Loading live posts…</p>}
                  {feed.state === "error" && <div className="flex items-center gap-3 rounded-xl border border-dashed border-line p-4 text-sm text-muted"><Pose name="peek" className="h-20 w-auto shrink-0" /><p>{feed.error}. Try another intent or platform, or paste a post.</p></div>}
                  {feed.items.map((x) => (
                    <button key={x.id} disabled={busy || done.has(x.url)} onClick={() => { const t = `${NET[x.platform] || "HN"} user ${x.author} (${x.url}):\n${x.text}`; setUrl(x.url); setPost(t); go({ post: t, src: x.url, via: "feed" }); }}
                      className={`rounded-xl border p-3 text-left transition ${done.has(x.url) ? "border-ok/30 bg-ok-soft/60 opacity-70" : "border-line bg-paper hover:-translate-y-px hover:border-petrol"}`}>
                      <div className="flex justify-between text-xs text-muted"><span>{NET[x.platform] || "HN"} · {x.author}</span>{done.has(x.url) ? <b className="text-ok">Handled ✓</b> : <span>{new Date(x.at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</span>}</div>
                      <p className="mt-1 line-clamp-3 text-[13px]">{x.text}</p>
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div className="mt-4 flex items-center justify-between gap-3">
              <button onClick={() => go()} disabled={busy} className="btn-neon inline-flex min-h-12 items-center gap-2 rounded-full pl-[18px] pr-[22px] font-medium text-white transition active:scale-[.98] disabled:cursor-wait disabled:opacity-70">
                <span className="text-neon-icon">✦</span>{busy ? "Agent running…" : "Run agent"}
              </button>
              <span className="hidden text-xs text-muted sm:inline"><kbd className="rounded border border-line bg-paper px-1">⌘</kbd> <kbd className="rounded border border-line bg-paper px-1">Enter</kbd></span>
            </div>
          </Card>

          <Card n="2" title="Agent run" right={run?.fit && <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${tier.cls}`}>{run.fit.score} · {tier.label}</span>}>
            <ol className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
              {STAGES.map(([k, t, d], i) => {
                const s = stages[k] || {};
                return (
                  <li key={k} className={`relative min-w-0 overflow-hidden rounded-xl border p-2.5 transition ${s.status === "run" ? "scan border-petrol/50 bg-paper" : s.status === "done" ? "border-ok/30 bg-gradient-to-b from-paper to-ok-soft" : s.status === "skip" ? "border-line opacity-60" : "border-line bg-paper"}`}>
                    <div className="flex justify-between font-mono text-[11px] text-muted"><span>0{i + 1}</span><span>{s.secs ? s.secs + "s" : ""}</span></div>
                    <div className="text-sm font-semibold">{t}{s.status === "done" && <span className="text-ok"> ✓</span>}</div>
                    <div className="truncate text-xs text-muted" title={s.note || d}>{s.note || d}</div>
                  </li>
                );
              })}
            </ol>

            {busy && !run?.profile && (
              <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-petrol/30 bg-tint/40 px-6 py-8 text-center">
                <Pose name="thinking" className="bob h-32 w-auto" />
                <p className="text-sm font-medium text-ink">{LOADING[cur] || "Starting"}<Dots /></p>
                <p className="text-xs text-muted">Role, level, city and urgency, then live jobs that fit.</p>
                <Progress n={doneN} />
              </div>
            )}
            {busy && run?.profile && (
              <div className="rise mb-4 flex items-center gap-3 rounded-xl border border-petrol/20 bg-tint/40 px-3 py-2">
                <Pose name={cur === "write" ? "present-left" : "laptop"} className="bob h-12 w-auto shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{LOADING[cur] || "Finishing"}<Dots /></p>
                  <Progress n={doneN} />
                </div>
                <span className="font-mono text-xs text-muted">{doneN}/{STAGES.length}</span>
              </div>
            )}
            {!run && !error && (
              <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-line px-6 py-10 text-center">
                <Pose name="wave-hello" className="h-32 w-auto" />
                <p className="max-w-sm text-sm text-muted"><b className="text-ink">Give it a real post.</b> Paste one, drop a URL, or pick a live post from the feed. Nothing is ever sent: every draft waits for you.</p>
              </div>
            )}
            {error && <div className="mb-3 flex items-center gap-3 rounded-xl border border-danger/20 bg-[#fff1ee] p-3 text-sm text-danger"><Pose name="peek" className="h-16 w-auto shrink-0" /><p className="min-w-0">{error}</p></div>}

            {run?.profile && (
              <div className="grid gap-3 md:grid-cols-2">
                <div className="rise min-w-0 rounded-2xl border border-line p-4">
                  <h3 className="mb-2 text-xs font-medium uppercase tracking-wider text-muted">Who posted</h3>
                  <p className="font-semibold">{run.profile.handle} <span className="font-normal text-muted">· {run.profile.headline}</span></p>
                  <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
                    <dt className="text-muted">Wants</dt><dd>{run.profile.target_roles.join(", ") || "–"}</dd>
                    <dt className="text-muted">Level</dt><dd>{run.profile.seniority}{run.profile.years != null && ` · ${run.profile.years} yrs`}</dd>
                    <dt className="text-muted">Where</dt><dd>{run.profile.cities.join(", ") || (run.profile.in_india ? "India" : "Outside India")}{run.profile.remote_ok && " · remote ok"}</dd>
                    <dt className="text-muted">Pain</dt><dd>{run.profile.pain}</dd>
                  </dl>
                  <div className="mt-3 flex flex-wrap gap-1.5">{run.profile.skills.map((s) => <span key={s} className="rounded-full bg-soft px-2.5 py-0.5 text-xs">{s}</span>)}</div>
                </div>
                <div className="rise min-w-0 rounded-2xl border border-line p-4">
                  <h3 className="mb-2 text-xs font-medium uppercase tracking-wider text-muted">Fit score</h3>
                  {!run.fit ? <p className="text-sm text-muted">Scoring…</p> : (
                    <div className="flex items-center gap-4">
                      <div className="grid h-24 w-24 flex-none place-items-center rounded-full" style={{ background: `conic-gradient(${tier.bar} ${run.fit.score}%, #eef3fd 0)` }}>
                        <div className="grid h-[76px] w-[76px] place-items-center rounded-full bg-paper text-center leading-none"><div><b className="text-3xl font-semibold">{run.fit.score}</b><span className="block text-[11px] text-muted">of 100</span></div></div>
                      </div>
                      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                        {run.fit.parts.map(([n, v, max, why]) => (
                          <div key={n} className="text-xs">
                            <div className="flex justify-between gap-2"><span>{n} <b>{v}/{max}</b></span><span className="truncate text-muted" title={why}>{why}</span></div>
                            <div className="mt-0.5 h-1.5 overflow-hidden rounded bg-soft"><i className="grow block h-full rounded" style={{ width: `${(v / max) * 100}%`, background: tier.bar }} /></div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {run?.enrich && (
              <div className={`rise mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-2xl border p-3 text-sm ${run.enrich.status === "done" ? "border-petrol/25 bg-soft" : "border-line"}`}>
                <span className="text-xs font-medium uppercase tracking-wider text-muted">LeadOcean</span>
                {run.enrich.status === "done" ? (<>
                  <span><b className="font-semibold">{run.enrich.name || "Matched"}</b>{run.enrich.title && ` · ${run.enrich.title}`}{run.enrich.company && ` at ${run.enrich.company}`}{run.enrich.company_size ? ` (${run.enrich.company_size} people)` : ""}</span>
                  {run.enrich.email && <span className="rounded-full bg-paper px-2.5 py-0.5 text-xs">{run.enrich.email} · {run.enrich.email_status}</span>}
                  {run.enrich.profile_url && <a href={run.enrich.profile_url} target="_blank" rel="noopener" className="text-xs font-medium text-petrol">Profile ↗</a>}
                  <span className="ml-auto text-xs text-muted">via {run.enrich.via} · {run.enrich.records} record · used to calibrate, never quoted</span>
                </>) : <span className="text-muted">{run.enrich.note}</span>}
              </div>
            )}
            {run?.skip && <div className="mt-3 flex items-center gap-3 rounded-xl border border-warn/20 bg-warn-soft p-3 text-sm text-warn"><Pose name="waiting" className="h-16 w-auto shrink-0" /><p>{run.skip}</p></div>}

            {run?.picks && (
              <div className="mt-3 grid gap-3 md:grid-cols-3">
                {run.picks.map((j, i) => (
                  <article key={j.k} className="rise flex min-w-0 flex-col gap-1.5 rounded-2xl border border-line bg-paper p-4" style={{ animationDelay: `${i * 80}ms` }}>
                    <span className="flex items-center justify-between font-mono text-[11px] text-petrol">MATCH 0{i + 1}{j.live ? <span className="flex items-center gap-1 rounded-full bg-ok-soft px-2 py-0.5 font-sans font-semibold text-ok"><i className="blink h-1.5 w-1.5 rounded-full bg-ok" />Live · seen {j.s}</span> : <span className="font-sans text-muted">snapshot</span>}</span>
                    <h4 className="font-semibold leading-snug">{j.t}</h4>
                    <p className="text-sm text-muted">{j.o} · {j.c || (j.r ? "Remote" : "India")}{j.r ? " · remote" : ""}{j.sal ? " · " + money(j.sal) : ""}</p>
                    <p className="rounded-lg bg-soft px-2.5 py-1.5 text-[13px]">{j.why}</p>
                    <a href={j.url} target="_blank" rel="noopener" className="mt-auto text-sm font-medium text-petrol hover:text-action-hover">Open on praxy.me ↗</a>
                  </article>
                ))}
              </div>
            )}

            {run?.write && (
              <div id="drafts" className="rise mt-4 scroll-mt-24">
                <p className="text-sm"><b className="text-petrol">Angle:</b> {run.write.angle}</p>
                <div className="mt-3 grid gap-3 md:grid-cols-2">
                  {[["Public reply · no pitch", reply, setReply], ["Follow-up DM · only after they reply", dm, setDm]].map(([l, v, set]) => (
                    <div key={l} className="min-w-0">
                      <h3 className="mb-1.5 text-xs font-medium text-muted">{l}</h3>
                      <textarea value={v} onChange={(e) => set(e.target.value)} rows={8} className="w-full resize-y rounded-xl border border-line bg-paper px-3 py-2.5 text-[14px] leading-relaxed outline-none focus:border-petrol focus:ring-4 focus:ring-petrol/10" />
                      <div className="mt-1 flex items-center justify-between text-xs text-muted"><span>{words(v)} words</span><button onClick={() => copy(v)} className="rounded-lg bg-soft px-2.5 py-1 font-medium text-ink hover:bg-tint">Copy</button></div>
                    </div>
                  ))}
                </div>
                {run.write.flags?.length > 0 && <p className="mt-3 rounded-xl border border-warn/20 bg-warn-soft p-3 text-sm text-warn"><b>Check before approving:</b> {run.write.flags.join(" · ")}</p>}
                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-4">
                  <button disabled={decided} onClick={() => decide("approved")} className="btn-primary rounded-full px-5 py-2.5 font-medium text-white shadow-float transition active:scale-[.98] disabled:opacity-50">Approve → queue</button>
                  <button disabled={decided} onClick={() => decide("rejected")} className="rounded-full border border-line bg-paper px-5 py-2.5 font-medium text-danger transition hover:border-danger/40 disabled:opacity-50">Reject</button>
                  <button onClick={() => go({ via: "rewrite", post: tab === "url" ? "" : post, url: tab === "url" ? url : run?.source?.includes("ycombinator") ? run.source : "" })} disabled={busy} className="rounded-full bg-soft px-5 py-2.5 font-medium hover:bg-tint">Rewrite</button>
                  <span className="text-xs text-muted">Edit either draft first if you like: the queue keeps your version.</span>
                  {run.cost && <span className="ml-auto rounded-full bg-soft px-3 py-1 text-xs text-muted">This draft cost <b className="text-ink">{inr(run.cost.usd, cfg.usd_inr)}</b> ({usd(run.cost.usd)})</span>}
                </div>
                {"link" in run && rec.current?.id && (
                  <details className="mt-4 rounded-2xl border border-line bg-paper">
                    <summary className="cursor-pointer px-4 py-3 text-sm font-medium">Live test: call as this seeker <span className="font-normal text-muted">· the agent reads this draft from memory, nothing to fill in</span></summary>
                    <CallWidget refId={String(rec.current.id)} className="m-3 !shadow-none" />
                  </details>
                )}
                {decided === "approved" && (
                  <div id="ready" className="rise mt-4 scroll-mt-24 overflow-hidden rounded-2xl border border-petrol/30 bg-gradient-to-br from-tint to-paper p-4">
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <h3 className="flex items-center gap-2 font-semibold"><Pose name="celebrate" className="h-14 w-auto" />Ready to post <span className="font-normal text-muted">· approved by {cfg.owner}</span></h3>
                      <button onClick={() => copy(`Post: ${run.source || "(pasted text, no link)"}\n\nReply to post:\n${reply}\n\nDM after they reply:\n${dm}`)} className="rounded-full bg-ink px-4 py-1.5 text-sm font-medium text-white hover:bg-deep">Copy all</button>
                    </div>
                    <ol className="grid gap-2 text-sm md:grid-cols-3">
                      <li className="flex min-w-0 flex-col gap-1.5 rounded-xl bg-paper p-3">
                        <span className="font-mono text-[11px] text-petrol">1 · OPEN THE POST</span>
                        {run.source ? <a href={run.source} target="_blank" rel="noopener" className="truncate font-medium text-petrol hover:text-action-hover">{run.source.replace(/^https?:\/\//, "")} ↗</a> : <span className="text-muted">Pasted text: open it where you found it</span>}
                      </li>
                      <li className="flex min-w-0 flex-col gap-1.5 rounded-xl bg-paper p-3">
                        <span className="font-mono text-[11px] text-petrol">2 · PASTE THE REPLY</span>
                        <span className="line-clamp-2 text-muted">{reply}</span>
                        <button onClick={() => copy(reply)} className="mt-auto self-start rounded-lg bg-soft px-2.5 py-1 font-medium hover:bg-tint">Copy reply</button>
                      </li>
                      <li className="flex min-w-0 flex-col gap-1.5 rounded-xl bg-paper p-3">
                        <span className="font-mono text-[11px] text-petrol">3 · WHEN THEY REPLY, DM</span>
                        <span className="truncate font-mono text-xs text-ok">{run.link || cfg.signup}</span>
                        <button onClick={() => copy(dm)} className="mt-auto self-start rounded-lg bg-soft px-2.5 py-1 font-medium hover:bg-tint">Copy DM with sign-up link</button>
                      </li>
                    </ol>
                    <p className="mt-2 text-xs text-muted">Nothing was posted or sent. It's in the queue below; mark it posted, replied and signed up there to move the funnel.</p>
                  </div>
                )}
              </div>
            )}
          </Card>
        </div>

        {run?.picks?.length > 0 && run.profile && "link" in run && rec.current?.id && (
          <Card n="3" title="Call" id="call" className="mb-6 scroll-mt-24" right={<span className="text-xs text-muted">Bolna phone call · operator</span>}>
            <CallStep refId={String(rec.current.id)} profile={run.profile} picks={run.picks} />
          </Card>
        )}

        
        <Card n="4" title="Approval queue · mock CRM" className="mb-6"
          right={<div className="flex gap-2"><button onClick={exportCsv} className="rounded-lg bg-soft px-3 py-1.5 text-xs font-medium hover:bg-tint">Export CSV</button><button onClick={() => { if (confirm("Clear the queue on this browser?")) saveQ([]); }} className="rounded-lg bg-soft px-3 py-1.5 text-xs font-medium hover:bg-tint">Clear</button></div>}>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-sm max-sm:block">
              <thead className="max-sm:hidden"><tr className="text-left text-xs text-muted">{["When", "Seeker", "Fit", "Best match", "Status", "Owner", ""].map((h) => <th key={h} className="border-b border-line px-2 py-2 font-medium">{h}</th>)}</tr></thead>
              <tbody className="max-sm:block">
                {!queue.length && <tr className="max-sm:block"><td colSpan={7} className="px-2 py-6 text-muted max-sm:block"><div className="flex items-center gap-4"><Pose name="waiting" className="h-20 w-auto shrink-0" /><p>Nothing approved yet. Approved and rejected drafts land here with status, owner and time.</p></div></td></tr>}
                {queue.map((x) => (
                  <tr key={x.id} className="align-top max-sm:mb-3 max-sm:grid max-sm:grid-cols-[auto_minmax(0,1fr)] max-sm:items-start max-sm:gap-x-3 max-sm:gap-y-1.5 max-sm:rounded-2xl max-sm:border max-sm:border-line max-sm:p-3">
                    <td className="border-b border-line px-2 py-2.5 tabular-nums">{new Date(x.at).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}</td>
                    <td className="border-b border-line px-2 py-2.5 max-sm:border-0 max-sm:p-0"><b className="font-semibold">{x.handle}</b><br /><span className="text-xs text-muted">{x.headline}</span>{x.email && <><br /><span className="text-xs text-petrol">{x.email}</span></>}</td>
                    <td className="border-b border-line px-2 py-2.5 max-sm:border-0 max-sm:p-0"><span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ${TIER[x.tier]?.cls}`}>{x.score} {x.tier}</span></td>
                    <td className="border-b border-line px-2 py-2.5 max-sm:border-0 max-sm:p-0">{x.top}</td>
                    <td className="border-b border-line px-2 py-2.5 max-sm:border-0 max-sm:p-0"><span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ${STATUS[x.status]}`}>{x.status.replace("_", " ")}</span></td>
                    <td className="border-b border-line px-2 py-2.5 max-sm:border-0 max-sm:p-0">{x.owner}</td>
                    <td className="border-b border-line px-2 py-2.5 max-sm:col-span-2 max-sm:border-0 max-sm:p-0 max-sm:pt-1.5">
                      <div className="flex flex-wrap gap-1.5">
                        {x.status !== "rejected" && <><button onClick={() => copy(x.reply)} className="rounded-lg bg-soft px-2 py-1 text-xs hover:bg-tint">Reply</button><button onClick={() => copy(x.dm)} className="rounded-lg bg-soft px-2 py-1 text-xs hover:bg-tint">DM</button></>}
                        {x.url && <a href={x.url} target="_blank" rel="noopener" className="rounded-lg bg-soft px-2 py-1 text-xs hover:bg-tint">Post ↗</a>}
                        {x.status === "posted" && x.replyUrl && <button onClick={() => checkReplies(x.id)} title={x.checkedAt ? `Checked ${new Date(x.checkedAt).toLocaleTimeString("en-IN")}: ${x.replies} replies` : "Read replies under your comment"} className="rounded-lg bg-tint px-2 py-1 text-xs font-medium text-petrol hover:bg-soft">Check replies{x.replies != null ? ` · ${x.replies}` : ""}</button>}
                        {["approved", "posted", "replied"].includes(x.status) && x.dm && <button onClick={() => voiceNote(x)} title="The DM read in the Praxy voice, to attach" className="rounded-lg bg-soft px-2 py-1 text-xs hover:bg-tint">Voice note</button>}
                        {["replied", "signed_up"].includes(x.status) && /\/call\?c=/.test(x.dm || "") && <button onClick={() => checkCall(x.id)} className={`rounded-lg px-2 py-1 text-xs font-medium ${x.called ? "bg-ok-soft text-ok" : "bg-tint text-petrol hover:bg-soft"}`}>{x.called ? `Called${x.callSecs ? ` · ${Math.round(x.callSecs / 6) / 10} min` : ""}` : "Check call"}</button>}
                        {NEXT[x.status] && <button onClick={() => mark(x.id, NEXT[x.status][0])} className="rounded-lg bg-ink px-2 py-1 text-xs text-white hover:bg-deep">{NEXT[x.status][1]}</button>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        <footer className="mb-8 rounded-[var(--radius-card)] border border-white/80 bg-[rgb(250_252_255/0.72)] px-5 py-4 text-xs leading-relaxed text-muted backdrop-blur-xl">
          Drafts only: the agent never posts or sends. Jobs are live on praxy.me. Replies never pitch; the DM goes only after they answer. Built at Airtribe Ship Room, 12 Dec 2026.
        </footer>
      </main>

      <div role="status" className={`fixed bottom-5 left-1/2 z-30 -translate-x-1/2 rounded-xl bg-ink px-4 py-2 text-sm text-white transition ${toast ? "opacity-100" : "pointer-events-none translate-y-4 opacity-0"}`}>{toast}</div>
    </div>
  );
}
