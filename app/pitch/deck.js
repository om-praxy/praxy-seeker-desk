"use client";
import { useEffect, useRef, useState } from "react";
import { Pose } from "../nav";
import { funnel, runLog, seenBox, store } from "@/lib/client";
import { BRAND, GUARDS, MESSAGES, NEVER, PERSONALITY } from "@/lib/voice";

// Fourteen slides in the order the work happened (PHASES), each a heading and at most three points. Copy is drawn from the
// GTM 101 founder workbook (11 Dec) and the agent's Demo Pack; screenshots are a
// real run on the production agent, taken in Chrome on 12 Dec. FLOW mirrors the
// calls in lib/agent.js and app/api/feed/route.js: keep the two in step.
const KIND = { API: "#1d4fd8", LLM: "#7c3aed", MCP: "#15803d", Code: "#475569", Person: "#b45309" };
const FLOW = [
  ["Find", "API", "hn.algolia.com search_by_date · api.bsky.app searchPosts"],
  ["Read", "API", "pasted text, or a post URL via HN items / Reddit .json"],
  ["Understand", "LLM", "generateObject(Profile) · gemini-3.5-flash-lite"],
  ["Enrich", "API", "api.leadocean.io/v1/people/enrich, when a LinkedIn URL or email is in the post"],
  ["Match", "MCP", "jobs.praxy.me/mcp · tools/call search_jobs · last 30 days, India"],
  ["Score", "Code", "fit() 0–100 + icpCheck(): stops if not a seeker, low fit or outside ICP"],
  ["Write", "LLM", "generateObject(Writeup) · gemini-3.8-flash, then fallbacks"],
  ["Approve + track", "Person", "you post it; replies read back, utm_content=<draft id>"],
];
const PHASES = ["Discover", "Define", "Decide", "Design", "Build", "Test", "Launch", "Measure", "Iterate"];
const SLIDES = [
  {
    phase: "Discover", tag: "Who we serve · from our GTM 101 workbook",
    title: <>India&apos;s job seekers hunt <span className="accent-text">by hand.</span></>,
    points: [
      ["Who", "Freshers to 8 years, in tech and business roles, across Bengaluru, Pune, Hyderabad, NCR and Mumbai."],
      ["Pain", "Hours a day on Naukri and LinkedIn, dozens of generic applications, and most get no reply."],
      ["Where", "Sharpest after a layoff or a switch, and many of them ask for help in public."],
    ],
    visual: "who",
  },
  {
    phase: "Define", tag: "The GTM job · workbook time math",
    title: <>Replying to each one costs us <span className="accent-text">3 hours a day.</span></>,
    points: [
      ["By hand", "Read the post, work out role, level and city, find jobs that fit, write a reply that helps: 10–15 minutes each."],
      ["The math", "15 sign-ups a day from replies takes about 3 of one person's 6 working hours."],
      ["The goal", "2,600 sign-ups by 10 January. That only works if this job runs on its own."],
    ],
    visual: "math",
  },
  {
    phase: "Define", tag: "What done looks like · set before the first line of code",
    title: <>Four checks, <span className="accent-text">written first.</span></>,
    points: [
      ["Success", "A fresh post the room picks, a full draft in about 30 seconds, nothing sent without a person."],
      ["Guard rails", "Drafts only. No scraping LinkedIn or Instagram. Replies never pitch and never name a data source."],
      ["Out of scope", "Auto-posting, email or phone lookups of people, sign-in, a real CRM, changes to Praxy's product code."],
    ],
    visual: "checks", pose: "hold-card",
  },
  {
    phase: "Decide", tag: "Four agents considered · one picked",
    title: <>We picked the one that <span className="accent-text">brings sign-ups this week.</span></>,
    points: [
      ["Picked", "Seeker signal to reply: real posts, a real action, a person signs off. It feeds the 15 sign-ups a day target directly."],
      ["Close second", "The Answer Gap SEO agent: AI named Praxy in 0 of 607 answers, but the payoff takes weeks and is hard to show live."],
      ["Not now", "Job-page indexing needs Search Console access; programmatic pages need Praxy's product code."],
    ],
    visual: "options", pose: "thinking",
  },
  {
    phase: "Design", tag: "The agent · trigger to draft",
    title: <>Seeker Desk turns a post into a reply in <span className="accent-text">about 20 seconds.</span></>,
    points: [
      ["Spots", "A live feed of Hacker News, Bluesky, X and Instagram posts, filtered by intent: looking, laid off, fresher or switching. Or paste one from LinkedIn or Reddit."],
      ["Decides", "Reads who they are, checks them against your ICP, scores fit out of 100 with reasons, and picks 3 live open roles."],
      ["Writes", "A public reply with no pitch, and a DM with the jobs for when they answer."],
    ],
    shot: { src: "/pitch/stages.png", w: 1504, h: 835, alt: "Agent run: six stages done, profile of a fresher in Hyderabad, fit score 94 of 100" },
  },
  {
    phase: "Design", tag: "How it writes · one voice file",
    title: <>Every message sounds like <span className="accent-text">one helpful person.</span></>,
    points: [
      ["Brand", `${BRAND.name}, ${BRAND.is}. Written as ${BRAND.persona}.`],
      ["Two messages, two voices", "A public reply that only helps, then a DM with three jobs if they answer, with a Praxy voice note and a call they can start themselves."],
      ["One source", "The agent's prompt and this slide read the same file, so the deck can't drift from what the agent is told."],
    ],
    visual: "voice", pose: "present-left",
  },
  {
    phase: "Build", tag: "Under the hood",
    title: <>8 steps, 2 Gemini models, <span className="accent-text">1 MCP tool call.</span></>,
    points: [
      ["One pipeline", "Not a swarm of agents: a fixed order, so every run is traceable step by step."],
      ["AI only where it helps", "A small model reads the post; a stronger one writes. Matching and scoring are plain code."],
      ["Live jobs", "Roles come from Praxy's own jobs MCP server, posted in the last 30 days, one call per run."],
    ],
    visual: "flow", pose: "laptop",
  },
  {
    phase: "Test", tag: "How we know it works",
    title: <>Tested on real posts, <span className="accent-text">not one demo script.</span></>,
    points: [
      ["Real input", "Three different posts back to back, no code change: three different best matches (Parspec, Boeing, Clanx)."],
      ["Guard rails hold", "A Kochi nurse post was stopped as outside the ICP, with no reply drafted."],
      ["Fails safe", "When the writer model failed in a live run, the next model finished the draft."],
    ],
    visual: "tests",
  },
  {
    phase: "Test", tag: "What makes a strong build",
    title: <>Real input, a real action, and <span className="accent-text">a person signs off.</span></>,
    points: [
      ["Real input", "Today's Hacker News and Bluesky posts, or a post from this room, never one hard-coded example."],
      ["Ends in action", "A ready-to-post card and a tagged sign-up link land in the queue, our mock CRM."],
      ["Human in the loop", "Approve, edit or reject. The agent never posts or sends anything itself."],
    ],
    visual: "loop",
  },
  {
    phase: "Launch", tag: "First live use · 12 December",
    title: <>It caught a reply <span className="accent-text">we had already posted.</span></>,
    points: [
      ["By hand", "Yesterday we answered a new grad's post ourselves: 12 minutes, 826 views."],
      ["The agent", "Given the same post, it drafted a better-aimed reply and flagged that Praxy had already commented."],
      ["Tracked", "Each sign-up link carries its draft's id, and replies are read back from the thread, so the funnel runs to sign-up."],
    ],
    visual: "proof",
  },
  {
    phase: "Launch", tag: "In your AI app · MCP",
    title: <>The marketing team runs it <span className="accent-text">from the AI app they already use.</span></>,
    points: [
      ["One address", "Claude, ChatGPT, Codex, Cursor and VS Code connect to the same MCP server. No sign-in, no install."],
      ["Four tools", "Find seeker posts, draft a reply, check replies, read the voice guide. The same code as the Desk."],
      ["Still tracked", "Every draft comes back with a Desk link. A person approves it there, and the funnel counts it to sign-up."],
    ],
    visual: "mcp", pose: "laptop",
  },
  {
    phase: "Measure", tag: "Every stage counted, post to sign-up",
    title: <>The funnel shows <span className="accent-text">where it leaks.</span></>,
    points: [
      ["Counted", "Every post the agent reads, then seeker, ICP match, draft, approval, post, reply and sign-up."],
      ["Tied to sign-ups", "Every link carries its draft's id (utm_content), so a sign-up traces back to one reply."],
      ["Live, not a screenshot", "The chart reads the same counts as the Desk on this browser. Posted, replied and signed up move only when a person does it."],
    ],
    visual: "measure", pose: "present-left",
  },
  {
    phase: "Iterate", tag: "What we learn next",
    title: <>Next: more channels, <span className="accent-text">then better replies.</span></>,
    points: [
      ["Now", "Post the approved replies by hand and watch reply rate, the first real conversion signal."],
      ["Next", "Turn on X (spend cap set) and Instagram (after Meta review); test a reply with the link against one without."],
      ["Risks", "Platform rules (so: drafts only, no scraping), a wrong match (so: a person approves), cost (so: a ledger on every run)."],
    ],
    visual: "roadmap", pose: "on-the-way",
  },
  {
    phase: "Iterate", tag: "Live now",
    title: <>Hand it a post. <span className="accent-text">Watch it work.</span></>,
    points: [
      ["Cost", "₹0.14 to ₹0.36 a draft in today's runs, against roughly ₹100 of hand time."],
      ["Time", "3 hours of daily hand work becomes a review queue."],
      ["Proof", "Every approved reply carries a tagged link, so we finally see which channel brings sign-ups."],
    ],
    visual: "cta",
  },
];

function Frame({ src, w, h, alt, className = "", eager, pad = "" }) {
  return (
    <figure className={`overflow-hidden rounded-[var(--radius-card)] border border-line bg-paper shadow-float ${className}`}>
      <img src={src} width={w} height={h} alt={alt} loading={eager ? "eager" : "lazy"} className={`block h-auto w-full ${pad}`} />
    </figure>
  );
}

function Visual({ s }) {
  if (s.shot) return <Frame {...s.shot} />;
  if (s.visual === "who")
    return (
      <div className="relative mx-auto flex max-w-md items-end justify-center gap-4">
        <div className="mb-24 rounded-2xl rounded-br-sm border border-line bg-paper p-4 text-[15px] shadow-float">
          <p className="font-mono text-[11px] uppercase tracking-widest text-petrol">A post like the ones we see</p>
          <p className="mt-1.5">“Final-year B.Tech, 3 React projects, 200 applications, zero calls. Any leads in Hyderabad?”</p>
        </div>
        <img src="/brand/praxy-standing-blue.png" alt="Praxy mascot" width={160} height={320} className="bob h-64 w-auto shrink-0" />
      </div>
    );
  if (s.visual === "mcp")
    return (
      <div className="mx-auto max-w-md space-y-2.5">
        <p className="font-mono text-[11px] uppercase tracking-widest text-muted">How a chat with the tools looks · illustration</p>
        <div className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-sm bg-petrol px-4 py-2.5 text-[15px] text-white shadow-float">Find laid-off data analysts in India on Hacker News and draft a reply to the best one.</div>
        {[["find_seeker_posts", "5 posts found"], ["draft_seeker_reply", "fit 97 · Hot · 3 live jobs"]].map(([t, r], k) => (
          <div key={t} className="flex items-center gap-2 rounded-xl border border-line bg-paper px-3 py-2 text-sm shadow-float">
            <span className={`h-2 w-2 shrink-0 rounded-full ${k ? "blink bg-sky" : "bg-ok"}`} />
            <code className="font-mono text-[12.5px] text-petrol">{t}</code><span className="ml-auto text-xs text-muted">{r}</span>
          </div>
        ))}
        <div className="rounded-2xl rounded-bl-sm border border-line bg-paper p-4 text-[14px] shadow-float">
          <p className="text-muted">Draft ready. Nothing is posted until you approve it.</p>
          <span className="mt-3 inline-flex items-center gap-2 rounded-full bg-tint px-3.5 py-1.5 text-sm font-medium text-petrol">Open in the Desk to approve →</span>
        </div>
        <div className="flex flex-wrap gap-1.5 pt-1">
          {["Claude", "ChatGPT", "Codex", "Claude Code", "Cursor", "VS Code"].map((a) => <span key={a} className="rounded-full border border-line bg-paper px-2.5 py-1 text-xs text-muted">{a}</span>)}
        </div>
      </div>
    );
  if (s.visual === "math")
    return (
      <div className="grid grid-cols-3 gap-3">
        {[["1", "person on growth"], ["6 h", "a day to spend"], ["3 h", "of it on replies"]].map(([n, l], i) => (
          <div key={l} className={`rounded-[var(--radius-card)] border p-4 shadow-float ${i === 2 ? "btn-neon border-transparent text-white" : "border-line bg-paper"}`}>
            <p className="text-4xl font-semibold tracking-tight sm:text-5xl">{n}</p>
            <p className={`mt-1 text-sm ${i === 2 ? "text-neon-icon" : "text-muted"}`}>{l}</p>
          </div>
        ))}
        <div className="col-span-3 rounded-[var(--radius-card)] border border-line bg-paper p-4 shadow-float">
          <div className="flex items-baseline justify-between text-sm"><span className="text-muted">Sign-ups a day</span><span className="font-medium">8.9 now → 88 needed</span></div>
          <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-soft"><div className="fill h-full rounded-full bg-petrol" style={{ "--w": "10%" }} /></div>
          <p className="mt-2 text-xs text-muted">A 10× gap, and 97% of sign-ups carry no source yet.</p>
        </div>
      </div>
    );
  if (s.visual === "checks")
    return (
      <ol className="space-y-2">
        {[["A post the room picks, drafted in about 30 s", "Live runs took 4 to 20 s end to end"], ["Nothing leaves without a person", "Approve, Edit or Reject; approved drafts land in the queue"], ["Three posts back to back, three different match lists", "Parspec, Boeing and Clanx came out on top"], ["Demo pack ready by 13:30", "One-pager, LinkedIn post and this deck"]].map(([c, e], i) => (
          <li key={c} className="rv flex gap-3 rounded-2xl border border-line bg-paper p-3.5 shadow-float" style={{ "--d": `${200 + i * 80}ms` }}>
            <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-ok-soft font-semibold text-ok">✓</span>
            <div className="min-w-0"><p className="font-medium">{c}</p><p className="text-sm text-muted">{e}</p></div>
          </li>
        ))}
      </ol>
    );
  if (s.visual === "options")
    return (
      <div className="grid gap-2.5 sm:grid-cols-2">
        {[["Seeker signal → reply", "Picked", "Real input, real action, a person signs off; sign-ups this week."], ["Answer Gap SEO agent", "Next", "0 of 607 AI answers name Praxy; payoff takes weeks."], ["Job-page indexing check", "Not now", "Needs Search Console access; weak live demo."], ["Programmatic job pages", "Not now", "Needs Praxy's product code, which stays read-only."]].map(([t, b, w], i) => (
          <div key={t} className={`rv rounded-[var(--radius-card)] border p-4 shadow-float ${i === 0 ? "btn-neon border-transparent text-white" : "border-line bg-paper"}`} style={{ "--d": `${200 + i * 80}ms` }}>
            <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${i === 0 ? "bg-white/15 text-neon-icon" : i === 1 ? "bg-tint text-petrol" : "bg-soft text-muted"}`}>{b}</span>
            <p className="mt-2 font-semibold">{t}</p>
            <p className={`mt-1 text-sm ${i === 0 ? "text-neon-icon" : "text-muted"}`}>{w}</p>
          </div>
        ))}
      </div>
    );
  if (s.visual === "tests")
    return (
      <div className="relative grid grid-cols-2 gap-3">
        {[["8/8", "ICP checks pass"], ["24 of 30", "shortlisted roles were live, from the jobs MCP"], ["93", "fit on a live production run, in ICP, tracked link"], ["Pass", "X and Instagram connector test on recorded API replies"], ["375 · 1280", "px widths checked, no sideways scroll"], ["Skipped", "post outside the ICP: no reply drafted"]].map(([n, l], i) => (
          <div key={l} className="rv rounded-[var(--radius-card)] border border-line bg-paper p-4 shadow-float" style={{ "--d": `${200 + i * 70}ms` }}>
            <p className="text-2xl font-semibold tracking-tight text-petrol sm:text-3xl">{n}</p>
            <p className="mt-1 text-sm text-muted">{l}</p>
          </div>
        ))}
        <Pose name="laptop" className="bob absolute -top-28 right-0 hidden h-24 w-auto lg:block" />
      </div>
    );
  if (s.visual === "measure") return <Measure />;
  if (s.visual === "voice")
    return (
      <div className="space-y-3">
        <div className="rv rounded-[var(--radius-card)] border border-line bg-paper p-4 shadow-float">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-petrol">Personality</p>
          <div className="mt-2 flex flex-wrap gap-1.5">{PERSONALITY.map((t) => <span key={t} className="rounded-full bg-tint px-2.5 py-1 text-sm font-medium text-petrol">{t}</span>)}</div>
          <p className="mt-3 text-xs font-semibold uppercase tracking-[0.14em] text-muted">Never</p>
          <div className="mt-2 flex flex-wrap gap-1.5">{NEVER.map((t) => <span key={t} className="rounded-full bg-soft px-2.5 py-1 text-xs text-muted line-through decoration-[#b45309]/60">{t}</span>)}</div>
          <p className="mt-3 text-xs text-muted">{GUARDS.join(" ")}</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {Object.values(MESSAGES).map((m, i) => (
            <div key={m.label} className="rv rounded-[var(--radius-card)] border border-line bg-paper p-4 shadow-float" style={{ "--d": `${250 + i * 90}ms` }}>
              <div className="flex items-baseline justify-between gap-2"><b>{m.label}</b><span className="font-mono text-xs text-muted">{/\d$/.test(m.words) ? `${m.words} words` : m.words}</span></div>
              <p className="mt-0.5 text-xs font-medium text-ok">{m.when}</p>
              <p className="mt-2 text-sm text-muted">{i === 0 ? `${m.lead} ${m.rule("", false)}` : m.rule("<tracked link>")}</p>
            </div>
          ))}
        </div>
      </div>
    );
  if (s.visual === "roadmap")
    return (
      <div className="grid gap-2.5 sm:grid-cols-3">
        {[["Now", ["Post approved replies by hand", "Track reply rate per platform"]], ["Next", ["X live with a spend cap", "Instagram after Meta review", "Reply with link vs without"]], ["Later", ["Learn from edits and rejects", "Weekly report: replies → sign-ups", "SEO Answer Gap agent"]]].map(([h, items], i) => (
          <div key={h} className="rv rounded-[var(--radius-card)] border border-line bg-paper p-4 shadow-float" style={{ "--d": `${200 + i * 90}ms` }}>
            <p className={`text-xs font-semibold uppercase tracking-[0.14em] ${i === 0 ? "text-ok" : "text-petrol"}`}>{h}</p>
            <ul className="mt-2 space-y-1.5 text-sm">{items.map((t) => <li key={t} className="flex gap-2"><span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-sky" />{t}</li>)}</ul>
          </div>
        ))}
      </div>
    );
  if (s.visual === "flow")
    return (
      <div className="relative">
        <ol className="space-y-1.5">
          {FLOW.map(([name, kind, call], i) => (
            <li key={name} className="rv flex items-start gap-3 rounded-2xl border border-line bg-paper px-3 py-2.5 shadow-float" style={{ "--d": `${200 + i * 60}ms` }}>
              <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full bg-ink font-mono text-xs text-white">{i + 1}</span>
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2 text-sm font-semibold">{name}
                  <span className="rounded-full px-2 py-px text-[11px] font-semibold text-white" style={{ background: KIND[kind] }}>{kind}</span></p>
                <p className="mt-0.5 break-words font-mono text-[12px] leading-snug" style={{ color: KIND[kind] }}>{call}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    );
  if (s.visual === "proof")
    return (
      <div className="relative grid grid-cols-2 gap-3">
        {[["826", "views on one reply we wrote by hand"], ["20 s", "for the agent to draft the same reply"], ["74 → 4", "posts scanned → real job seekers, first morning"], ["2", "replies approved, each with a tracked link"]].map(([n, l], i) => (
          <div key={l} className={`rounded-[var(--radius-card)] border p-4 shadow-float ${i === 1 ? "btn-neon border-transparent text-white" : "border-line bg-paper"}`}>
            <p className="text-3xl font-semibold tracking-tight sm:text-4xl">{n}</p>
            <p className={`mt-1 text-sm ${i === 1 ? "text-neon-icon" : "text-muted"}`}>{l}</p>
          </div>
        ))}
        <div className="col-span-2 flex items-center gap-3 rounded-[var(--radius-card)] border border-[#f0d9a8] bg-[#fff8e8] p-4 text-sm shadow-float">
          <Pose name="peek" className="h-16 w-auto shrink-0" />
          <p><b className="font-semibold">Check before approving:</b> Praxy already commented on this post previously.</p>
        </div>
        <Pose name="celebrate" className="bob absolute -top-28 right-0 hidden h-24 w-auto lg:block" />
      </div>
    );
  if (s.visual === "loop")
    return (
      <div className="relative">
        <Frame src="/pitch/drafts.png" w={1420} h={848} alt="The public reply and follow-up DM with Approve, Reject and Rewrite" pad="p-3 sm:p-4" />
        <Frame src="/pitch/ready.png" w={1420} h={446} alt="Ready to post card after approval" className="relative -mt-4 ml-auto w-[84%] ring-4 ring-canvas" />
      </div>
    );
  return (
    <a href="/" className="group block">
      <div className="overflow-hidden rounded-[var(--radius-card)] border border-line bg-paper shadow-float transition group-hover:-translate-y-1">
        <div className="flex items-center gap-1.5 border-b border-line bg-soft px-3 py-2">
          <span className="h-2.5 w-2.5 rounded-full bg-line" /><span className="h-2.5 w-2.5 rounded-full bg-line" /><span className="h-2.5 w-2.5 rounded-full bg-line" />
          <span className="ml-2 truncate rounded-md bg-paper px-2 py-0.5 font-mono text-xs text-muted">praxy-seeker-agent.vercel.app</span>
        </div>
        <img src="/pitch/hero.png" width={2880} height={1800} alt="Praxy Seeker Desk home with the post-to-sign-up funnel" loading="lazy" className="block h-auto w-full" />
      </div>
    </a>
  );
}

// Live counts from the Desk on this browser (same funnel() as the Desk). Nothing stored here: an empty browser says so.
function Measure() {
  const [f, setF] = useState(null);
  useEffect(() => { const runs = runLog.get(), seen = seenBox.get(); setF({ ...funnel(runs, store.get(), seen), empty: !runs.length }); }, []);
  if (!f) return null;
  const max = Math.max(1, f.stages[0][1]), rate = (a, b) => (b ? Math.round((a / b) * 100) + "%" : "–");
  const [read, seek, icp, drafted, ok, posted, , signed] = f.stages.map((x) => x[1]);
  return (
    <div className="relative rounded-[var(--radius-card)] border border-line bg-paper p-4 shadow-float">
      {f.empty ? (
        <div className="flex flex-col items-center gap-2 py-8 text-center">
          <Pose name="peek" className="h-24 w-auto" />
          <p className="font-medium">No runs on this browser yet.</p>
          <a href="/" className="text-sm font-medium text-petrol hover:underline">Run one on the Desk, then come back →</a>
        </div>
      ) : (
        <>
          <div className="space-y-1.5">
            {f.stages.map(([l, n, who], i) => (
              <div key={l} className="grid grid-cols-[6.5rem_1fr_2.5rem] items-center gap-2 text-sm">
                <span className="text-muted">{l}</span>
                <div className="h-5 overflow-hidden rounded-md bg-soft"><div className="fill h-full rounded-md" style={{ "--w": `${n ? Math.max(4, (n / max) * 100) : 0}%`, background: who === "human" ? "#2d6b48" : "#1d4fd8", animationDelay: `${i * 80}ms` }} /></div>
                <b className="text-right font-mono">{n}</b>
              </div>
            ))}
          </div>
          <div className="mt-3 grid grid-cols-3 gap-2 text-center">
            {[[rate(seek, read), "read → seeker"], [rate(drafted, icp), "in ICP → drafted"], [rate(ok, drafted), "drafted → approved"]].map(([v, l]) => (
              <div key={l} className="rounded-xl bg-soft px-2 py-2"><p className="font-semibold text-petrol">{v}</p><p className="text-[11px] text-muted">{l}</p></div>
            ))}
          </div>
          <p className="mt-3 text-xs text-muted">Live from this browser. Blue: the agent. Green: a person.{f.waiting ? ` ${f.waiting} more seeker posts spotted, not read yet.` : ""}{!posted ? " Next to move: posted." : !signed ? " Next to move: signed up." : ""}</p>
        </>
      )}
    </div>
  );
}

export default function Deck() {
  const refs = useRef([]);
  const [on, setOn] = useState(0);

  useEffect(() => {
    const io = new IntersectionObserver((es) => es.forEach((e) => {
      if (e.isIntersecting) { e.target.dataset.on = ""; setOn(Number(e.target.dataset.i)); }
    }), { threshold: 0.55 });
    refs.current.forEach((el) => el && io.observe(el));
    const go = (d) => refs.current[Math.max(0, Math.min(SLIDES.length - 1, on + d))]?.scrollIntoView({ behavior: "smooth" });
    const key = (e) => {
      if (["ArrowDown", "ArrowRight", "PageDown", " "].includes(e.key)) { e.preventDefault(); go(1); }
      if (["ArrowUp", "ArrowLeft", "PageUp"].includes(e.key)) { e.preventDefault(); go(-1); }
    };
    addEventListener("keydown", key);
    return () => { io.disconnect(); removeEventListener("keydown", key); };
  }, [on]);

  return (
    <main className="deck relative h-dvh snap-y snap-mandatory overflow-y-auto overflow-x-hidden bg-canvas">
      <div aria-hidden className="pointer-events-none fixed inset-0 -z-0">
        <div className="blueprint absolute inset-0" />
        <div className="aurora absolute -left-24 top-10 h-80 w-80 rounded-full bg-sky/20 blur-3xl" />
        <div className="aurora b absolute right-0 top-1/2 h-72 w-72 rounded-full bg-petrol/15 blur-3xl" />
      </div>

      <header className="fixed inset-x-0 top-0 z-20 flex items-center justify-between px-4 py-3 sm:px-8">
        <a href="/" className="flex items-center gap-2"><img src="/brand/praxy-wordmark-ink.svg" alt="Praxy" width={92} height={24} className="h-5 w-auto" /><span className="hidden rounded-full bg-tint px-2 py-0.5 text-xs font-medium text-petrol sm:inline">Seeker Desk</span></a>
        <ol aria-label="Sections" className="hidden items-center gap-1 rounded-full border border-line bg-paper/80 p-1 backdrop-blur lg:flex">
          {PHASES.map((p) => {
            const i = PHASES.indexOf(SLIDES[on].phase), k = PHASES.indexOf(p);
            return (
              <li key={p}><button onClick={() => refs.current[SLIDES.findIndex((s) => s.phase === p)]?.scrollIntoView({ behavior: "smooth" })}
                className={`rounded-full px-2.5 py-1 text-xs font-medium transition ${k === i ? "bg-petrol text-white" : k < i ? "text-ink hover:text-petrol" : "text-muted hover:text-petrol"}`}>{p}</button></li>
            );
          })}
        </ol>
        <div className="flex items-center gap-3">
          <span className="rounded-full bg-tint px-2 py-0.5 text-xs font-medium text-petrol lg:hidden">{SLIDES[on].phase}</span>
          <span className="font-mono text-xs text-muted">{String(on + 1).padStart(2, "0")} / {String(SLIDES.length).padStart(2, "0")}</span>
          <a href="/" className="rounded-full border border-line bg-paper/80 px-3 py-1.5 text-sm font-medium backdrop-blur hover:border-petrol">Open agent</a>
        </div>
      </header>
      <div className="fixed inset-x-0 top-0 z-30 h-0.5 bg-transparent"><div className="h-full origin-left bg-petrol transition-transform duration-500" style={{ transform: `scaleX(${(on + 1) / SLIDES.length})` }} /></div>

      <nav aria-label="Slides" className="fixed right-3 top-1/2 z-20 hidden -translate-y-1/2 flex-col gap-2 md:flex">
        {SLIDES.map((s, i) => (
          <button key={i} aria-label={`Slide ${i + 1}`} onClick={() => refs.current[i]?.scrollIntoView({ behavior: "smooth" })}
            className={`h-2.5 rounded-full transition-all ${on === i ? "w-6 bg-petrol" : "w-2.5 bg-line hover:bg-sky"}`} />
        ))}
      </nav>

      {SLIDES.map((s, i) => (
        <section key={i} data-i={i} ref={(el) => (refs.current[i] = el)}
          className="slide relative z-10 mx-auto flex min-h-dvh max-w-6xl snap-start flex-col justify-center gap-8 px-4 pb-12 pt-20 sm:px-8 lg:flex-row lg:items-center lg:gap-12">
          <div className="min-w-0 lg:w-[46%]">
            <p className="rv text-xs font-semibold uppercase tracking-[0.18em] text-petrol">{s.tag}</p>
            <h1 className="rv mt-3 text-[2rem] font-semibold leading-[1.08] tracking-tight sm:text-5xl">{s.title}</h1>
            <ol className="mt-6 space-y-3">
              {s.points.map(([k, v], j) => (
                <li key={k} className="rv flex gap-3" style={{ "--d": `${120 + j * 90}ms` }}>
                  <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full bg-tint font-mono text-xs text-petrol">{j + 1}</span>
                  <p className="text-[15px] leading-relaxed text-muted sm:text-base"><b className="font-semibold text-ink">{k}.</b> {v}</p>
                </li>
              ))}
            </ol>
            {s.visual === "cta" && (
              <a href="/" className="rv btn-neon mt-8 inline-flex items-center gap-2 rounded-full px-6 py-3 font-medium text-white" style={{ "--d": "420ms" }}>
                <span className="text-neon-icon">✦</span> Open the agent →
              </a>
            )}
            {s.visual === "cta" && (
              <a href="/in-your-ai" className="rv ml-3 mt-8 inline-flex items-center gap-2 rounded-full border border-petrol/30 bg-paper px-5 py-3 font-medium text-petrol" style={{ "--d": "480ms" }}>
                Add it to your AI app
              </a>
            )}
            {s.pose && <Pose name={s.pose} className="bob rv mt-6 hidden h-32 w-auto lg:block" />}
            {i === 0 && <p className="rv mt-8 text-sm text-muted" style={{ "--d": "420ms" }}>Scroll<span className="hidden sm:inline">, or press → to step through</span></p>}
          </div>
          <div className="rv min-w-0 lg:flex-1" style={{ "--d": "200ms" }}><Visual s={s} /></div>
        </section>
      ))}
    </main>
  );
}
