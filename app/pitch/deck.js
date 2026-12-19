"use client";
import { useEffect, useRef, useState } from "react";
import { Pose } from "../nav";
import { funnel, runLog, seenBox, store } from "@/lib/client";

// Fifteen slides in the order the work happened (PHASES), each a heading and at most three points.
// Numbers come from real runs and real test calls (log.md in Seeker Call Workflow). FLOW mirrors
// lib/agent.js, app/api/outbound-call, app/api/seeker-jobs and app/api/call-webhook: keep them in step.
const KIND = { API: "#1d4fd8", LLM: "#7c3aed", MCP: "#15803d", Code: "#475569", Voice: "#be185d", Person: "#b45309" };
const FLOW = [
  ["Spot", "API", "hn.algolia.com search_by_date · api.bsky.app searchPosts · or a pasted post"],
  ["Read", "LLM", "generateObject(Profile) · gemini-3.5-flash-lite"],
  ["Enrich", "API", "api.leadocean.io people/enrich · a hint to confirm on the call, never saved"],
  ["Match", "MCP", "jobs.praxy.me/mcp search_jobs · short forms spelled out (AI PM → AI Product Manager)"],
  ["Score", "Code", "fit() 0–100 + icpCheck(): stops if not a seeker, low fit or outside ICP"],
  ["Write", "LLM", "generateObject(Writeup) · gemini-3.8-flash, then fallbacks"],
  ["Call", "Voice", "Bolna realtime agent · user_data from Neon · find_jobs tool → /api/seeker-jobs"],
  ["Remember", "Code", "/api/call-webhook → callFacts(transcript) → seeker_facts in Neon"],
  ["Follow up", "Person", "followUp() → wa.me link with the message; you read it and press send"],
];
const STEPS = [
  ["Spot", "Agent", "Live posts from HN and Bluesky, or paste one."],
  ["Read", "Agent", "Role, city, level. Checked against your ICP."],
  ["Match", "Agent", "Three live jobs, one MCP call."],
  ["Write", "Agent", "A no-pitch reply and a DM."],
  ["Call", "You", "They asked. You press Call. Two minutes on Bolna."],
  ["Approve", "You", "Nothing posts or sends itself."],
  ["Sign up", "Tracked", "Every link carries its draft's id."],
];
const BEATS = [
  ["0:00", "“Is this a good time to talk?”"],
  ["0:10", "Checks the name"],
  ["0:20", "Reads role and city back"],
  ["0:35", "Three jobs, one breath each"],
  ["1:15", "Resume tailored to their pick"],
  ["1:35", "Mock interview offer"],
  ["1:50", "“Anything else?” Then goodbye."],
];
const MESSY = [["Interrupts", "Stops, listens."], ["Changes their mind", "Searches again live."], ["“I don't know”", "Explains, asks again."], ["Wrong person", "Checks the name first."], ["Echo on the line", "Ignores its own voice."], ["Says stop", "Never calls again."]];
const PHASES = ["Discover", "Define", "Decide", "Design", "Build", "Test", "Launch", "Measure", "Iterate"];
const SLIDES = [
  {
    phase: "Discover", tag: "Who we serve",
    title: <>India&apos;s job seekers hunt <span className="accent-text">by hand.</span></>,
    points: [
      ["Who", "Freshers to 8 years, in tech and business roles, across Bengaluru, Pune, Hyderabad, NCR and Mumbai."],
      ["Pain", "Hours a day on job boards, dozens of generic applications, and most get no reply."],
      ["Where", "Sharpest after a layoff or a switch, and many of them ask for help in public."],
    ],
    visual: "who",
  },
  {
    phase: "Define", tag: "The growth job · time math",
    title: <>Helping each one by hand costs us <span className="accent-text">3 hours a day.</span></>,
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
      ["Success", "A post in, a two-minute call out, and every message checked by a person."],
      ["Guard rails", "Calls only to people who asked. No scraping. Phone numbers and emails are never stored."],
      ["Out of scope", "Cold calls, auto-posting, WhatsApp messages sent on their own, regional languages for now."],
    ],
    visual: "checks",
  },
  {
    phase: "Decide", tag: "Four ways to follow up · one picked",
    title: <>After the reply, <span className="accent-text">a two-minute call.</span></>,
    points: [
      ["Picked", "A Bolna call once they ask for help: three jobs, a resume ask and interview practice."],
      ["Why", "A public reply ends at “thanks”. On a call they can pick a job and agree to the next step there and then."],
      ["Not now", "A browser voice widget, because they must find the page first. Cold calls, never."],
    ],
    visual: "options",
  },
  {
    phase: "Design", tag: "The flow · post to sign-up",
    title: <>One flow, <span className="accent-text">seven steps.</span></>,
    points: [
      ["Agent", "Spots a post, reads role, city and fit, matches three live jobs, writes a reply and a DM."],
      ["You", "Tick that they asked for a call, press Call, approve what goes out."],
      ["Tracked", "Every link carries its draft's id, so a sign-up traces back to one post."],
    ],
    visual: "steps",
  },
  {
    phase: "Design", tag: "The call · Bolna realtime",
    title: <>Two minutes, <span className="accent-text">three asks.</span></>,
    points: [
      ["Opens", "“Hi, I am Praxy, an AI job agent. Is this a good time to talk?” Then it checks the name."],
      ["Middle", "Reads three jobs in one breath each, then asks which one fits."],
      ["Closes", "A resume for that job, a mock interview, “anything else?”, then goodbye."],
    ],
    visual: "timeline",
  },
  {
    phase: "Design", tag: "Built for messy callers",
    title: <>Interrupt it. Change your mind. <span className="accent-text">It keeps up.</span></>,
    points: [
      ["Changes their mind", "It reads the new role back, then searches live jobs mid-call."],
      ["“I don't know”", "It explains once and asks again. It moves on only after a real answer."],
      ["Wrong person, echo, stop", "It checks the name first, ignores its own voice on the line, and stops on “stop”."],
    ],
    visual: "messy",
  },
  {
    phase: "Build", tag: "Under the hood",
    title: <>9 steps, 2 Gemini models, <span className="accent-text">1 voice agent.</span></>,
    points: [
      ["One pipeline", "A fixed order, not a swarm of agents, so every run is traceable step by step."],
      ["AI only where it helps", "A small model reads, a stronger one writes, a realtime model talks. Matching and scoring are plain code."],
      ["Live jobs", "From Praxy's jobs MCP, before the call and again mid-call if they change role."],
    ],
    visual: "flow",
  },
  {
    phase: "Build", tag: "Memory · Neon",
    title: <>It knows them before it dials, <span className="accent-text">and remembers after.</span></>,
    points: [
      ["Before", "The draft's profile, or one line from you: a name, a role, a LinkedIn or X link."],
      ["During", "A lookup is only a hint. The call confirms the name, role and city out loud."],
      ["After", "The transcript becomes facts in Neon: role, city, the job they liked, what they said yes to."],
    ],
    visual: "memory",
  },
  {
    phase: "Test", tag: "How we know it works · real calls",
    title: <>We listened to every call, <span className="accent-text">then fixed what broke.</span></>,
    points: [
      ["Real calls", "Two full test calls ran 115 and 117 seconds, about ₹12 each."],
      ["Caught", "Stale jobs after a role change, “I don't know” taken as an answer, an echo loop, “AI PM” read as engineering."],
      ["Fixed", "Each one became a rule in the prompt or a fix in code, checked on the next call."],
    ],
    visual: "calls",
  },
  {
    phase: "Launch", tag: "Follow-up · after the call",
    title: <>The call ends. <span className="accent-text">The next step is already written.</span></>,
    points: [
      ["From the call", "Their jobs with links, the one they liked, then resume, interview and auto-apply, in the order they said yes."],
      ["You see it first", "The message shows on the Desk. Edit it, then open WhatsApp with it ready to send."],
      ["Tracked", "Each link carries the call's id and which ask it is, so we see which one they used."],
    ],
    visual: "whatsapp",
  },
  {
    phase: "Launch", tag: "In your AI app · MCP",
    title: <>The team runs it <span className="accent-text">from the AI app they already use.</span></>,
    points: [
      ["One address", "Claude, ChatGPT, Codex, Cursor and VS Code connect to the same MCP server. No sign-in, no install."],
      ["Four tools", "Find seeker posts, draft a reply, check replies, read the voice guide. The same code as the Desk."],
      ["Still tracked", "Every draft comes back with a Desk link. A person approves it there, and the funnel counts it to sign-up."],
    ],
    visual: "mcp",
  },
  {
    phase: "Measure", tag: "Every stage counted, post to sign-up",
    title: <>The funnel shows <span className="accent-text">where it leaks.</span></>,
    points: [
      ["Counted", "Every post the agent reads, then seeker, ICP match, draft, approval, post, reply and sign-up."],
      ["Tied to sign-ups", "Every link carries its draft's id (utm_content), so a sign-up traces back to one reply or call."],
      ["Live, not a screenshot", "The chart reads the same counts as the Desk on this browser. The later stages move only when a person acts."],
    ],
    visual: "measure",
  },
  {
    phase: "Iterate", tag: "On Bolna",
    title: <>What Bolna made easy, <span className="accent-text">and what we would ask for.</span></>,
    points: [
      ["Used", "A realtime agent, one live tool, call variables from our memory, and an after-call webhook."],
      ["Easy", "One API call from the Desk places the call, and the agent greets them by name in its first line."],
      ["Ask for", "A clear error for unverified trial numbers, an echo guard built in, and a WhatsApp follow-up step."],
    ],
    visual: "bolna",
  },
  {
    phase: "Iterate", tag: "Live now",
    title: <>Hand it a post. <span className="accent-text">Hear the call.</span></>,
    points: [
      ["Cost", "₹0.14 to ₹0.36 a draft and about ₹12 a two-minute call, against roughly ₹100 of hand time."],
      ["Time", "3 hours of daily hand work becomes a review queue."],
      ["Proof", "Every reply, call and WhatsApp link is tracked, so we see which step brings sign-ups."],
    ],
    visual: "cta",
  },
];

const Card = ({ children, className = "", hot, d }) => (
  <div className={`rv rounded-[var(--radius-card)] border p-4 shadow-float ${hot ? "btn-neon border-transparent text-white" : "border-line bg-paper"} ${className}`} style={d ? { "--d": d } : undefined}>{children}</div>
);
const Label = ({ children }) => <p className="font-mono text-[11px] uppercase tracking-widest text-muted">{children}</p>;
const Bubble = ({ me, children }) => (
  <div className={me ? "ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-sm bg-petrol px-4 py-2.5 text-[15px] text-white shadow-float" : "w-fit max-w-[85%] rounded-2xl rounded-bl-sm border border-line bg-paper px-4 py-2.5 text-[15px] shadow-float"}>{children}</div>
);

function Visual({ s }) {
  if (s.visual === "who")
    return (
      <div className="relative mx-auto flex max-w-md items-end justify-center gap-4">
        <div className="mb-24 rounded-2xl rounded-br-sm border border-line bg-paper p-4 text-[15px] shadow-float">
          <p className="font-mono text-[11px] uppercase tracking-widest text-petrol">A post like the ones we see</p>
          <p className="mt-1.5">“Final-year B.Tech, 3 React projects, 200 applications, zero calls. Any leads in Hyderabad?”</p>
        </div>
        <Pose name="voice" className="bob h-40 shrink-0" />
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
        {[["A call ends in about 2 minutes, 3 at most", "Real calls ran 115 s and 117 s"], ["It ends on three asks: jobs, resume, interview prep", "On the 117 s call they picked a job and said yes to both"], ["It confirms before it acts", "Name first, then role and city read back"], ["Nothing goes out without a person", "Replies wait for Approve; the WhatsApp text opens for you to send"]].map(([c, e], i) => (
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
        {[["Call after the draft", "Picked", "Asked for, two minutes, three asks."], ["Text reply only", "Before", "Ends at the reply. No next step."], ["Browser voice widget", "Off", "They have to find the page first."], ["Cold calls", "Never", "Only people who asked get a call."]].map(([t, b, w], i) => (
          <Card key={t} hot={i === 0} d={`${200 + i * 80}ms`}>
            <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${i === 0 ? "bg-white/15 text-neon-icon" : i === 1 ? "bg-tint text-petrol" : "bg-soft text-muted"}`}>{b}</span>
            <p className="mt-2 font-semibold">{t}</p>
            <p className={`mt-1 text-sm ${i === 0 ? "text-neon-icon" : "text-muted"}`}>{w}</p>
          </Card>
        ))}
      </div>
    );
  if (s.visual === "steps")
    return (
      <ol className="space-y-1.5">
        {STEPS.map(([t, who, d], i) => (
          <li key={t} className={`rv flex items-center gap-3 rounded-2xl border px-3 py-2.5 shadow-float ${t === "Call" ? "btn-neon border-transparent text-white" : "border-line bg-paper"}`} style={{ "--d": `${200 + i * 60}ms` }}>
            <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full font-mono text-xs ${t === "Call" ? "bg-white/15 text-white" : "bg-ink text-white"}`}>{i + 1}</span>
            <b className="w-16 shrink-0 text-sm">{t}</b>
            <span className={`min-w-0 flex-1 text-sm ${t === "Call" ? "text-neon-icon" : "text-muted"}`}>{d}</span>
            <span className={`shrink-0 rounded-full px-2 py-px text-[11px] font-semibold ${who === "Agent" ? "bg-tint text-petrol" : who === "You" ? "bg-warn-soft text-warn" : "bg-ok-soft text-ok"}`}>{who}</span>
          </li>
        ))}
      </ol>
    );
  if (s.visual === "timeline")
    return (
      <Card>
        <Label>Planned beats · the 117 s test call followed them</Label>
        <ol className="relative mt-3 space-y-2.5 border-l-2 border-tint pl-5">
          {BEATS.map(([t, b], i) => (
            <li key={t} className="rv relative" style={{ "--d": `${200 + i * 70}ms` }}>
              <span className={`absolute -left-[27px] top-1 h-3 w-3 rounded-full ring-4 ring-paper ${i === 3 ? "bg-petrol" : "bg-sky"}`} />
              <span className="font-mono text-xs text-muted">{t}</span> <span className="text-[15px]">{b}</span>
            </li>
          ))}
        </ol>
        <p className="mt-3 text-xs text-muted">Line rules: 12 words a sentence at most, no contractions, simple Indian English.</p>
      </Card>
    );
  if (s.visual === "messy")
    return (
      <div className="mx-auto max-w-md space-y-2.5">
        <Label>How a mid-call change goes · illustration</Label>
        <Bubble>You want AI PM jobs in Bangalore. Is that correct?</Bubble>
        <Bubble me>Actually, make it GTM Growth.</Bubble>
        <div className="flex items-center gap-2 rounded-xl border border-line bg-paper px-3 py-2 text-sm shadow-float">
          <span className="blink h-2 w-2 shrink-0 rounded-full bg-sky" /><code className="font-mono text-[12.5px] text-petrol">find_jobs</code><span className="ml-auto text-xs text-muted">new_role: GTM Growth · live</span>
        </div>
        <Bubble>Just to confirm, GTM Growth jobs in Bengaluru, right?</Bubble>
        <div className="flex flex-wrap gap-1.5 pt-1">
          {MESSY.map(([t, d]) => <span key={t} title={d} className="rounded-full border border-line bg-paper px-2.5 py-1 text-xs"><b className="font-medium">{t}</b> <span className="text-muted">· {d}</span></span>)}
        </div>
      </div>
    );
  if (s.visual === "memory")
    return (
      <div className="space-y-3">
        <div className="grid gap-2.5 sm:grid-cols-3">
          {[["Before", ["Draft profile from the post", "Or a note: name, role, link", "LinkedIn or X lookup as a hint"]], ["During", ["Name checked out loud", "Role and city read back", "Live jobs if they change"]], ["After", ["Webhook reads the transcript", "Facts saved to Neon", "Next call starts from them"]]].map(([h, items], i) => (
            <Card key={h} d={`${200 + i * 90}ms`}>
              <p className={`text-xs font-semibold uppercase tracking-[0.14em] ${i === 1 ? "text-petrol" : "text-ok"}`}>{h}</p>
              <ul className="mt-2 space-y-1.5 text-sm">{items.map((t) => <li key={t} className="flex gap-2"><span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-sky" />{t}</li>)}</ul>
            </Card>
          ))}
        </div>
        <Card d="480ms">
          <Label>Facts one call saved</Label>
          <div className="mt-2 flex flex-wrap gap-1.5">{["confirmed_name", "confirmed_role", "liked_job", "resume_consent", "interview_target", "outcome", "call_secs"].map((k) => <code key={k} className="rounded-full bg-tint px-2.5 py-1 font-mono text-xs text-petrol">{k}</code>)}</div>
          <p className="mt-2 text-xs text-muted">Never stored: phone numbers, emails or ID numbers. The save is refused if a value looks like one.</p>
        </Card>
      </div>
    );
  if (s.visual === "calls")
    return (
      <div className="grid grid-cols-2 gap-3">
        {[["117 s", "New seeker from one note: name and role confirmed, 3 jobs, resume yes, interview yes"], ["115 s", "First full call. Fixed after: stale jobs, missing job lines, double goodbye"], ["56 s", "Echo loop on a second phone. Echo rule added"], ["7", "fixes shipped from listening to calls"]].map(([n, l], i) => (
          <Card key={n} hot={i === 0} d={`${200 + i * 70}ms`}>
            <p className="text-3xl font-semibold tracking-tight sm:text-4xl">{n}</p>
            <p className={`mt-1 text-sm ${i === 0 ? "text-neon-icon" : "text-muted"}`}>{l}</p>
          </Card>
        ))}
      </div>
    );
  if (s.visual === "whatsapp")
    return (
      <div className="mx-auto max-w-sm">
        <Label>The follow-up on the Desk · sample</Label>
        <div className="mt-2 rounded-[var(--radius-card)] border border-line bg-[#efeae2] p-3 shadow-float">
          <div className="ml-auto max-w-[92%] whitespace-pre-line rounded-xl rounded-tr-sm bg-[#d9fdd3] px-3 py-2 text-[13.5px] leading-snug text-[#111b21] shadow-sm">
            {"Hi Asha, this is Praxy. Thank you for the call!\n\nYour 3 jobs:\n1. Product Analyst at Acme, Bengaluru\n<job link>\n…\n\nYou liked: Product Analyst at Acme.\n\nNext steps:\n• Tailor your resume for it: <link>\n• Practise a mock interview: <link>\n• Let Praxy auto-apply, on your rules: <link>\n\nReply STOP and we will not message you again."}
          </div>
        </div>
        <span className="rv btn-neon mt-3 inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-medium text-white" style={{ "--d": "400ms" }}>Open in WhatsApp</span>
        <p className="mt-2 text-xs text-muted">Opens wa.me with this text. You press send.</p>
      </div>
    );
  if (s.visual === "mcp")
    return (
      <div className="mx-auto max-w-md space-y-2.5">
        <Label>How a chat with the tools looks · illustration</Label>
        <Bubble me>Find laid-off data analysts in India on Hacker News and draft a reply to the best one.</Bubble>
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
  if (s.visual === "measure") return <Measure />;
  if (s.visual === "flow")
    return (
      <ol className="space-y-1.5">
        {FLOW.map(([name, kind, call], i) => (
          <li key={name} className="rv flex items-start gap-3 rounded-2xl border border-line bg-paper px-3 py-2 shadow-float" style={{ "--d": `${200 + i * 60}ms` }}>
            <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full bg-ink font-mono text-xs text-white">{i + 1}</span>
            <div className="min-w-0">
              <p className="flex flex-wrap items-center gap-2 text-sm font-semibold">{name}
                <span className="rounded-full px-2 py-px text-[11px] font-semibold text-white" style={{ background: KIND[kind] }}>{kind}</span></p>
              <p className="mt-0.5 break-words font-mono text-[12px] leading-snug" style={{ color: KIND[kind] }}>{call}</p>
            </div>
          </li>
        ))}
      </ol>
    );
  if (s.visual === "bolna")
    return (
      <div className="grid gap-3 sm:grid-cols-2">
        {[["What we used", "text-ok", ["Realtime agent, en-IN voice", "find_jobs: one live tool mid-call", "Call variables from Neon memory", "After-call webhook into Neon", "Outbound call API from the Desk"]], ["What we would ask for", "text-petrol", ["Trial: say “unverified number” clearly", "An echo guard for its own voice", "Tool params never auto-filled from call variables", "A WhatsApp follow-up step"]]].map(([h, c, items], i) => (
          <Card key={h} d={`${200 + i * 90}ms`}>
            <p className={`text-xs font-semibold uppercase tracking-[0.14em] ${c}`}>{h}</p>
            <ul className="mt-2 space-y-1.5 text-sm">{items.map((t) => <li key={t} className="flex gap-2"><span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-sky" />{t}</li>)}</ul>
          </Card>
        ))}
      </div>
    );
  return (
    <a href="/" className="group block">
      <div className="overflow-hidden rounded-[var(--radius-card)] border border-line bg-paper shadow-float transition group-hover:-translate-y-1">
        <div className="flex items-center gap-1.5 border-b border-line bg-soft px-3 py-2">
          <span className="h-2.5 w-2.5 rounded-full bg-line" /><span className="h-2.5 w-2.5 rounded-full bg-line" /><span className="h-2.5 w-2.5 rounded-full bg-line" />
          <span className="ml-2 truncate rounded-md bg-paper px-2 py-0.5 font-mono text-xs text-muted">praxy-seeker-agent.vercel.app</span>
        </div>
        <div className="space-y-4 p-6">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-petrol">Voice-first job agent · on Bolna</p>
          <p className="text-3xl font-semibold leading-tight tracking-tight">A job-hunt post in. <span className="accent-text">A two-minute call out.</span></p>
          <div className="flex flex-wrap items-center gap-1.5">{STEPS.map(([t]) => <span key={t} className={`rounded-full px-2.5 py-1 text-xs font-medium ${t === "Call" ? "btn-neon text-white" : "bg-tint text-petrol"}`}>{t}</span>)}</div>
          <Pose name="voice" className="h-14" />
        </div>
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
                        {i === 0 && <p className="rv mt-8 text-sm text-muted" style={{ "--d": "420ms" }}>Scroll<span className="hidden sm:inline">, or press → to step through</span></p>}
          </div>
          <div className="rv min-w-0 lg:flex-1" style={{ "--d": "200ms" }}><Visual s={s} /></div>
        </section>
      ))}
    </main>
  );
}
