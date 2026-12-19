# Seeker Desk

**Live:** https://praxy-seeker-agent.vercel.app · **Pitch:** https://praxy-seeker-agent.vercel.app/pitch · **In your AI app (MCP):** https://praxy-seeker-agent.vercel.app/in-your-ai

A GTM agent for [Praxy](https://praxy.me). A public job-seeker post goes in; out come a fit score, 3 live Praxy jobs, a no-pitch public reply and a follow-up DM. A person approves every draft before anything goes out.

## Where things are

- `app/` pages: the Desk (`/`), Connectors, Pricing, Settings, `/pitch`, `/in-your-ai`, `/call`
- `app/api/` routes: `run` (the agent), `feed`, `replies`, `connectors`, `voice-note`, `calls`
- `app/mcp/` the MCP server (`/mcp`, stateless Streamable HTTP, four tools)
- `lib/agent.js` the agent steps · `lib/voice.js` voice, guard rails and message rules · `lib/client.js` queue and funnel
- `scripts/voice-agent.mjs` creates or updates the voice-call agent
- `lib/memory.js` + `app/api/seeker/` seeker memory for the call agents (below)

## Run locally

```bash
npm install
npm run dev
```

Environment variables (set in Vercel, never committed): `GOOGLE_GENERATIVE_AI_API_KEY` (model calls), `LEADOCEAN_API_KEY` (optional enrichment), `ELEVENLABS_API_KEY` (the DM voice note only), `BOLNA_API_KEY` (live calls; `BOLNA_AGENT_ID` optional, defaults to Praxy · Seeker Call v1), `DATABASE_URL` and `SEEKER_TOOLS_SECRET` (seeker memory).

## Seeker memory (for the call agents)

Each draft writes what the Desk learned about the seeker (profile, fit, 3 jobs) to Postgres under the draft's `ref`. During a call, the voice agents read and add to it:

- `GET /api/seeker?ref=<ref>` (`get_seeker_profile`): profile, jobs, latest facts, parked questions, call count, and the call script's slots already filled.
- `POST /api/seeker {ref, key, value}` (`save_seeker_fact`): one fact the seeker said, with a timestamp. Keys are limited to the call script's list. Phone numbers, ID numbers and email addresses are refused.

Both need `Authorization: Bearer $SEEKER_TOOLS_SECRET`; the route stays closed without it. The tables are created on first use, in the Neon project `praxy-outbound-qualifier` (shared with the Outbound Qualifier project). The call script is in Praxel `Seeker Call Workflow/Call Script.md`. To check end to end: `node --env-file=.env.local scripts/memory-check.mjs <base URL>`.

## Deploys

The Vercel project `praxy-seeker-agent` lives in the Praxy Vercel account (om-1654) and serves https://praxy-seeker-agent.vercel.app. It is connected to this repo: every push to `seeker-desk` builds and goes to production. Other branches get preview deploys.

## Live call widget

`app/call/widget.js` is one reusable component: `<CallWidget refId={draftRef} />`. It runs on `/call` (`?c=` or `?ref=`) and on the Desk home under a finished draft ("Live test"). Pressing Start asks `POST /api/call-session` with the ref only. The route reads seeker memory, builds every call variable on the server (`callData` in `lib/memory.js`), and mints a single-use Bolna web-call session. Nothing is typed or fixed by hand, and the browser can't change what the agent says. It refuses unknown refs (404), opted-out seekers (403) and a fourth call (429). The agent itself is defined in Praxel `Seeker Call Workflow/bolna-agent.json`.

