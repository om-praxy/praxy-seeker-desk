"use client";

import { useEffect, useState } from "react";
import { Panel, Pose, Shell } from "../nav";

// Setup page for the MCP server at /mcp, modelled on praxy.me/mcp: one address, the two no-terminal
// routes first (Claude, ChatGPT), then config for coding agents. Tool names match app/mcp/route.js.
const PROD = "https://praxy-seeker-agent.vercel.app";

const TOOLS = [
  ["find_seeker_posts", "peek", "Find seeker posts", "Recent public “looking for work” posts by platform and intent.", "Find 5 laid-off data analysts in India on Hacker News"],
  ["draft_seeker_reply", "laptop", "Draft a reply", "Fit score, 3 live Praxy jobs, a no-pitch reply and a DM, plus a link into the Desk.", "Draft a reply to the second post"],
  ["check_replies", "thinking", "Check replies", "After you post, see whether the seeker answered, so the DM goes at the right time.", "Did anyone answer my reply at <link>?"],
  ["get_voice_guide", "present-left", "Voice guide", "Brand, personality, banned words and the rules for both messages.", "Rewrite this reply in Praxy's voice"],
];

const FLOW = [["Your AI app", "finds a post and drafts", "agent"], ["desk_link", "opens the draft in the Desk", "agent"], ["You approve", "edit, approve, copy, post", "human"], ["Posted → Replied", "check_replies tells you when to DM", "human"], ["Signed up", "the tracked link ties it to this draft", "human"]];

function Copy({ text, label = "Copy" }) {
  const [done, setDone] = useState(false);
  return (
    <button onClick={() => navigator.clipboard?.writeText(text).then(() => { setDone(true); setTimeout(() => setDone(false), 1500); })}
      className="shrink-0 rounded-full bg-tint px-3 py-1 text-xs font-medium text-petrol transition hover:bg-soft">{done ? "Copied" : label}</button>
  );
}

const Code = ({ text }) => (
  <div className="mt-2 flex items-start gap-2 rounded-xl bg-[#0a1a36] p-3">
    <pre className="min-w-0 flex-1 overflow-x-auto whitespace-pre font-mono text-[12.5px] leading-relaxed text-[#dbe7ff]">{text}</pre>
    <Copy text={text} />
  </div>
);

const Steps = ({ items }) => (
  <ol className="mt-3 space-y-2">
    {items.map((t, i) => (
      <li key={i} className="flex gap-3 text-sm"><span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-tint text-xs font-semibold text-petrol">{i + 1}</span><span className="pt-0.5">{t}</span></li>
    ))}
  </ol>
);

export default function InYourAI() {
  const [url, setUrl] = useState(`${PROD}/mcp`);
  useEffect(() => setUrl(`${location.origin}/mcp`), []);

  const CODE = [
    ["Claude Code", "Add the remote HTTP server once, for every project.", `claude mcp add --transport http --scope user seeker-desk ${url}`],
    ["Codex", "Add it once; no sign-in step.", `codex mcp add seeker-desk --url ${url}`],
    ["Cursor", "Add this to ~/.cursor/mcp.json.", JSON.stringify({ mcpServers: { "seeker-desk": { url } } }, null, 2)],
    ["VS Code", "Command Palette → MCP: Add Server → HTTP, or put this in your user mcp.json.", JSON.stringify({ servers: { "seeker-desk": { type: "http", url } } }, null, 2)],
    ["Another MCP app", "Any app that supports remote Streamable HTTP servers: add the address with the name Seeker Desk. Apps that only take local stdio servers need a bridge.", url],
  ];

  return (
    <Shell title="Seeker Desk in your AI app" pose="wave-hello" lead="Find seeker posts and draft replies from Claude, ChatGPT, Codex, Cursor or VS Code. Every draft lands back in the Desk for a person to approve, so the funnel still tracks it to sign-up.">
      <Panel title="One address for every app" right={<span className="text-xs text-muted">No sign-in. Drafts only: it cannot post or send.</span>}>
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-petrol/25 bg-tint/50 p-3 sm:p-4">
          <span className="blink h-2 w-2 shrink-0 rounded-full bg-ok" />
          <code className="min-w-0 flex-1 break-all font-mono text-sm font-medium text-ink sm:text-base">{url}</code>
          <Copy text={url} label="Copy address" />
        </div>
      </Panel>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Panel title="Claude · no terminal">
          <p className="text-sm text-muted">Custom connectors work on Claude web, desktop and mobile. Free accounts can add one.</p>
          <Steps items={["Open Customize → Connectors in Claude.", "Select +, then “Add custom connector”.", <>Name it <b>Seeker Desk</b> and paste the address above.</>, "Select Add. There is no sign-in step.", "In a chat, select + → Connectors and turn Seeker Desk on."]} />
        </Panel>
        <Panel title="ChatGPT · no terminal">
          <p className="text-sm text-muted">Works as a custom app in Developer mode on ChatGPT web. On Business and Enterprise an admin must allow it.</p>
          <Steps items={["Settings → Apps → Advanced settings: turn on Developer mode.", <>Back in Apps, select Create. Name it <b>Seeker Desk</b> and paste the address.</>, "Choose No authentication, then Scan tools.", "Create it. In a new chat, pick Seeker Desk from the tools menu."]} />
        </Panel>
      </div>

      <Panel title="Codex, Claude Code, Cursor and VS Code" className="mt-4">
        <div className="divide-y divide-line">
          {CODE.map(([name, how, code], i) => (
            <details key={name} open={i === 0} className="group py-3 first:pt-0 last:pb-0">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 font-medium">
                {name}<span className="grid h-6 w-6 place-items-center rounded-full bg-soft text-muted transition group-open:rotate-45">+</span>
              </summary>
              <p className="mt-1 text-sm text-muted">{how}</p>
              <Code text={code} />
            </details>
          ))}
        </div>
      </Panel>

      <Panel title="What your AI app can do" className="mt-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {TOOLS.map(([name, pose, title, what, ask]) => (
            <div key={name} className="group flex min-w-0 flex-col rounded-2xl border border-line bg-paper p-4 transition hover:-translate-y-0.5 hover:border-petrol/40">
              <div className="mb-3 flex h-24 items-end justify-center overflow-hidden rounded-xl bg-tint"><Pose name={pose} className="-mb-1 h-28 w-auto transition group-hover:-translate-y-1" /></div>
              <b>{title}</b>
              <code className="mt-0.5 font-mono text-[11px] text-petrol">{name}</code>
              <p className="mt-1.5 text-sm text-muted">{what}</p>
              <div className="mt-auto flex items-center gap-2 pt-3">
                <span className="min-w-0 flex-1 truncate rounded-lg bg-soft px-2 py-1 text-xs italic text-ink" title={ask}>“{ask}”</span>
                <Copy text={ask} label="Copy" />
              </div>
            </div>
          ))}
        </div>
      </Panel>

      <Panel title="How a draft reaches the dashboard" className="mt-4">
        <ol className="grid gap-2 sm:grid-cols-5">
          {FLOW.map(([t, d, who], i) => (
            <li key={t} className={`relative rounded-2xl border p-3 ${who === "human" ? "border-ok/30 bg-ok-soft/60" : "border-petrol/25 bg-tint/50"}`}>
              <span className={`text-[11px] font-semibold ${who === "human" ? "text-ok" : "text-petrol"}`}>{i + 1} · {who === "human" ? "Person" : "Agent"}</span>
              <p className="font-semibold">{t}</p>
              <p className="text-xs text-muted">{d}</p>
            </li>
          ))}
        </ol>
        <p className="mt-3 text-xs text-muted">The draft travels inside the link (after the #), so it never touches a server on the way back. The Desk counts it as an MCP run in the funnel.</p>
      </Panel>

      <Panel title="Guard rails" className="mt-4">
        <ul className="grid gap-2 text-sm sm:grid-cols-2">
          {["Drafts only. Nothing is posted or sent; a person approves every reply.", "Official read APIs only. LinkedIn and Instagram are never scraped: paste those posts.", "One draft at a time, up to 20 every 10 minutes, one jobs lookup each.", "No sign-in, so anyone with the address can run drafts. Each one costs about ₹0.15."].map((t) => (
            <li key={t} className="flex gap-2"><span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-sky" />{t}</li>
          ))}
        </ul>
      </Panel>
    </Shell>
  );
}
