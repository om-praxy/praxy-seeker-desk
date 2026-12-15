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

Production deploys run by hand from this folder with `vercel deploy --prod` (Vercel project `praxy-seeker-agent`), which serves https://praxy-seeker-agent.vercel.app. The project is not connected to this repo yet: Vercel's GitHub app needs access to om-praxy/praxy-seeker-desk first, so pushes here don't deploy.
