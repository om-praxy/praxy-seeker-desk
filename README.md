# Seeker Desk

**Live:** https://praxy-seeker-agent.vercel.app · **Pitch:** https://praxy-seeker-agent.vercel.app/pitch · **In your AI app (MCP):** https://praxy-seeker-agent.vercel.app/in-your-ai

A GTM agent for [Praxy](https://praxy.me). A public job-seeker post goes in; out come a fit score, 3 live Praxy jobs, a no-pitch public reply and a follow-up DM. A person approves every draft before anything goes out.

## Where things are

- `app/` pages: the Desk (`/`), Connectors, Pricing, Settings, `/pitch`, `/in-your-ai`, `/call`
- `app/api/` routes: `run` (the agent), `feed`, `replies`, `connectors`, `voice-note`, `calls`
- `app/mcp/` the MCP server (`/mcp`, stateless Streamable HTTP, four tools)
- `lib/agent.js` the agent steps · `lib/voice.js` voice, guard rails and message rules · `lib/client.js` queue and funnel
- `scripts/voice-agent.mjs` creates or updates the voice-call agent

## Run locally

```bash
npm install
npm run dev
```

Environment variables (set in Vercel, never committed): `GOOGLE_GENERATIVE_AI_API_KEY` (model calls), `LEADOCEAN_API_KEY` (optional enrichment), `ELEVENLABS_API_KEY` and `ELEVENLABS_AGENT_ID` (optional voice).

## Deploys

The Vercel project `praxy-seeker-agent` lives in the Praxy Vercel account (om-1654) and serves https://praxy-seeker-agent.vercel.app. Git deploys switch on once the project is connected to this repo in Vercel (Settings → Git, production branch `seeker-desk`); until then deploys run by hand with `vercel deploy --prod` while logged in to that account.
