"use client";

import { useEffect, useState } from "react";
import { store } from "@/lib/client";
import { Panel, Shell } from "../nav";

// One row per platform: what the agent can do there, and what that covers in the funnel.
// Status comes from /api/connectors (booleans only). Keys are added by the owner in Vercel, never here.
const PLATFORMS = [
  { k: "hn", name: "Hacker News", how: "Public Algolia API, no key", find: "Live feed: monthly “Who wants to be hired” threads", reply: "Auto-checks replies under your comment", stages: ["Triggers", "Posted", "Replied"] },
  { k: "bluesky", name: "Bluesky", how: "Public AppView API, no key", find: "Live feed: search by intent and your own words", reply: "Auto-checks replies in the thread", stages: ["Triggers", "Posted", "Replied"] },
  { k: "reddit", name: "Reddit", how: "Official Data API (OAuth app)", env: "REDDIT_CLIENT_ID + REDDIT_CLIENT_SECRET", find: "Search r/developersIndia, r/IndianWorkplace and others by intent", reply: "Read replies to your comment", stages: ["Triggers", "Replied"], note: "Keyless reads are blocked (403). Free tier needs an approved app." },
  { k: "x", name: "X", how: "X API v2 recent search, pay-per-use", env: "X_BEARER_TOKEN", find: "Live feed: intent phrases + Indian cities, last 7 days, 25 posts a search", reply: "Auto-checks direct replies to your reply (in_reply_to_tweet_id)", stages: ["Triggers", "Posted", "Replied"], note: "Billed per post read: roughly $0.12 a search at 25 posts, cached 10 minutes. Set a spend cap in the X developer console." },
  { k: "linkedin", name: "LinkedIn", how: "No search API; Community Management API covers Praxy’s own page only", find: "Paste the post text (Post URL can’t be read either)", reply: "Mark replied by hand; sign-ups still tracked by the utm link", stages: ["Posted", "Signed up"], note: "LinkedIn allows no search or reading of other people’s posts or their comments. We never scrape it." },
  { k: "instagram", name: "Instagram", how: "Instagram Graph API hashtag search (Praxy business account)", env: "INSTAGRAM_ACCESS_TOKEN + INSTAGRAM_USER_ID", find: "Live feed: #opentowork, #laidoff, #fresherjobs, #careerchange", reply: "Mark replied by hand: the API can’t read comments on others’ posts", stages: ["Triggers", "Posted", "Signed up"], note: "Needs Meta app review for Instagram Public Content Access. Limit: 30 hashtags a week; results show no username." },
];

const STAGE_COLOR = { Triggers: "bg-tint text-petrol", Posted: "bg-ok-soft text-ok", Replied: "bg-ok-soft text-ok", "Signed up": "bg-ok-soft text-ok" };

export default function Connectors() {
  const [on, setOn] = useState(null);
  const [q, setQ] = useState([]);
  useEffect(() => {
    fetch("/api/connectors").then((r) => r.json()).then(setOn).catch(() => setOn({}));
    setQ(store.get());
  }, []);
  const HOST = { hn: /ycombinator\.com/, bluesky: /bsky\.app/, reddit: /reddit\.com/, x: /(x|twitter)\.com\//, linkedin: /linkedin\.com/, instagram: /instagram\.com/ };
  const by = (k) => q.filter((x) => HOST[k].test(String(x.url || "")));
  const tracked = q.filter((x) => x.link?.includes("utm_content=")).length;

  return (
    <Shell title="Connectors" pose="on-the-way" lead="Where seekers are found, and how replies are tracked. Read-only: nothing is posted for you.">
      <Panel title="Platforms" right={<span className="text-xs text-muted">Keys go in Vercel environment variables, added by you. This page only shows whether each one is set.</span>}>
        <div className="grid gap-3 md:grid-cols-2">
          {PLATFORMS.map((p) => {
            const live = on?.[p.k];
            const n = by(p.k);
            return (
              <div key={p.k} className={`rounded-2xl border p-4 ${live ? "border-ok/30 bg-paper" : "border-line bg-soft/40"}`}>
                <div className="flex items-center justify-between gap-2">
                  <b className="text-lg">{p.name}</b>
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${on === null ? "bg-soft text-muted" : live ? "bg-ok-soft text-ok" : "bg-soft text-muted"}`}>{on === null ? "Checking…" : live ? "Connected" : p.env ? "Not connected · paste" : "Paste only"}</span>
                </div>
                <p className="mt-1 text-xs text-muted">{p.how}</p>
                <dl className="mt-3 grid gap-1.5 text-sm">
                  <div><dt className="inline text-muted">Finds seekers: </dt><dd className="inline">{p.find}</dd></div>
                  <div><dt className="inline text-muted">After you post: </dt><dd className="inline">{p.reply}</dd></div>
                </dl>
                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  {p.stages.map((s) => <span key={s} className={`rounded-full px-2 py-0.5 text-xs font-medium ${STAGE_COLOR[s]}`}>{s}</span>)}
                  <span className="ml-auto text-xs text-muted">{n.length} in queue · {n.filter((x) => ["replied", "signed_up"].includes(x.status)).length} replied</span>
                </div>
                {!live && p.env && <p className="mt-3 rounded-lg bg-paper px-3 py-2 font-mono text-xs text-muted">{p.env}</p>}
                {p.note && <p className="mt-2 text-xs text-muted">{p.note}</p>}
              </div>
            );
          })}
        </div>
      </Panel>

      <Panel title="How the lower funnel is tracked">
        <ol className="grid gap-3 text-sm md:grid-cols-4">
          {[
            ["Approved", "You approve the draft on the Desk. Its sign-up link carries utm_content set to this draft, so a sign-up traces back to one post."],
            ["Posted", "You paste the reply yourself and give the agent the link to your comment."],
            ["Replied", "On HN and Bluesky the agent reads the thread and moves the card when the seeker answers. Elsewhere you mark it."],
            ["Signed up", "Praxy sign-ups with utm_medium=seeker_reply and this draft’s utm_content mark the card signed up. Until the sign-up feed is wired, you mark it."],
          ].map(([h, t], i) => (
            <li key={h} className="rounded-2xl border border-line bg-paper p-4">
              <span className="text-xs font-medium text-petrol">{i + 1}</span>
              <b className="mt-1 block">{h}</b>
              <span className="mt-1 block text-muted">{t}</span>
            </li>
          ))}
        </ol>
        <p className="mt-3 text-xs text-muted">{tracked} of {q.length} queued drafts carry a per-draft tracked link.</p>
      </Panel>
    </Shell>
  );
}
