# Seeker Desk

**Live:** https://praxy-seeker-agent.vercel.app · **Pitch:** https://praxy-seeker-agent.vercel.app/pitch · **In your AI app (MCP):** https://praxy-seeker-agent.vercel.app/in-your-ai

A voice-first job agent for [Praxy](https://praxy.me), built on [Bolna](https://bolna.ai). A public job-seeker post goes in. Out come a fit score, 3 live Praxy jobs, a no-pitch public reply and a DM, then a two-minute phone call (jobs, a tailored resume, interview prep) and a WhatsApp follow-up written from the call. A person approves everything before it goes out.

Flow: **Spot → Read → Match → Write → Call → Approve → Sign up.**

## Where things are

- `app/` pages: the Desk (`/`), Connectors, Pricing, Settings, `/pitch`, `/in-your-ai`, `/call`
- `app/api/` routes: `run` (the agent), `feed`, `replies`, `connectors`, `voice-note`, `calls`, `call-session` (web call), `outbound-call` (phone call + follow-up), `seeker-jobs` (the call's `find_jobs` tool), `call-webhook` (facts after the call)
- `app/call-step.js` the Desk's Call card · `app/mcp/` the MCP server (`/mcp`, stateless Streamable HTTP, four tools)
- `lib/agent.js` the agent steps · `lib/voice.js` voice, guard rails and message rules · `lib/client.js` queue and funnel
- `scripts/voice-agent.mjs` creates or updates the voice-call agent
- `lib/memory.js` + `app/api/seeker/` seeker memory for the call agents (below)

## Run locally

```bash
npm install
npm run dev
```

Environment variables (set in Vercel, never committed). Everything except the first is optional; a missing key switches its feature off.

| Variable | For |
|---|---|
| `GOOGLE_GENERATIVE_AI_API_KEY` | model calls (reading and writing) |
| `DATABASE_URL` | seeker memory (Neon Postgres) |
| `SEEKER_TOOLS_SECRET` | auth for the call agent's tools and the after-call webhook |
| `BOLNA_API_KEY`, `BOLNA_AGENT_ID`, `BOLNA_FROM_NUMBER` | web and phone calls |
| `DESK_OPERATOR_KEY` | unlocks the Call step (entered once in Settings) |
| `CALL_CAP_EXEMPT` | comma-separated test refs that skip the 3-call cap |
| `LEADOCEAN_API_KEY` | LinkedIn enrichment and number lookup (hints only, never saved) |
| `X_BEARER_TOKEN` | X profile lookup through the official API |
| `INSTAGRAM_ACCESS_TOKEN`, `INSTAGRAM_USER_ID` | Instagram feed (after Meta review) |
| `ELEVENLABS_API_KEY`, `ELEVENLABS_AGENT_ID` | the DM voice note |
| `SITE_URL` | links in drafts (defaults to the live site) |

## Seeker memory (for the call agents)

Each draft writes what the Desk learned about the seeker (profile, fit, 3 jobs) to Postgres under the draft's `ref`. The call reads it at start; facts from the call are saved after hang-up by `/api/call-webhook`:

- `GET /api/seeker?ref=<ref>` (`get_seeker_profile`): profile, jobs, latest facts, parked questions, call count, and the call script's slots already filled.
- `POST /api/seeker {ref, key, value}` (`save_seeker_fact`): one fact, with a timestamp. Keys are limited to the call script's list. Phone numbers, ID numbers and email addresses are refused.

Both need `Authorization: Bearer $SEEKER_TOOLS_SECRET`; the route stays closed without it. The tables are created on first use. To check end to end: `node --env-file=.env.local scripts/memory-check.mjs <base URL>`.

## Deploys

The Vercel project `praxy-seeker-agent` lives in the Praxy Vercel account (om-1654) and serves https://praxy-seeker-agent.vercel.app. It is connected to this repo: every push to `seeker-desk` builds and goes to production. Other branches get preview deploys.

## Live call widget

`app/call/widget.js` is one reusable component: `<CallWidget refId={draftRef} />`. It runs on `/call` (`?c=` or `?ref=`) and on the Desk home under a finished draft ("Live test"). Pressing Start asks `POST /api/call-session` with the ref only. The route reads seeker memory, builds every call variable on the server (`callData` in `lib/memory.js`), and mints a single-use Bolna web-call session. Nothing is typed or fixed by hand, and the browser can't change what the agent says. It refuses unknown refs (404), opted-out seekers (403) and a fourth call (429).


## Phone call and WhatsApp follow-up

Card 3 on the Desk places a Bolna phone call. With a draft, it uses that seeker's profile; without one, a single "Who are they?" note (a description, a LinkedIn link or an X handle) is enough, and the agent confirms the name and role before going on. The operator ticks "They asked for this call": the Desk never cold-calls, and the number is never stored.

On the call, the realtime agent (Gemini Live, `en-IN`) reads three jobs, asks to tailor the resume for the one they pick, and offers a mock interview. If they change role or city, it reads it back and calls `find_jobs` (`/api/seeker-jobs`) live. It handles interruptions, "I don't know", a wrong person and echo on the line.

When the call ends, `/api/call-webhook` saves the facts, and the Call card shows a WhatsApp message written from them: the jobs with tracked links, then the resume, interview and auto-apply asks, in the order they agreed to. Edit it, then "Open in WhatsApp" opens `wa.me` with it ready. Nothing is sent by itself.

## License

[MIT](LICENSE)
