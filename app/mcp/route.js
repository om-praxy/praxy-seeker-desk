// Seeker Desk as an MCP server: stateless Streamable HTTP (JSON responses, no sessions).
// Speaks the initialize handshake (2025-03-26 … 2025-11-25). Modern clients probe server/discover,
// get "method not found" and fall back to initialize, as the 2026-07-28 spec tells them to.
// Every tool reuses the Desk's own code: the feed and replies routes, runAgent and lib/voice.
// Drafts only: nothing here posts or sends. A draft comes back with a desk_link that replays it
// into the Desk, where a person approves it and the funnel tracks it to sign-up.
import { runAgent } from '@/lib/agent';
import { DEFAULTS } from '@/lib/client';
import { BRAND, GUARDS, MESSAGES, NEVER, PERSONALITY } from '@/lib/voice';
import { GET as feedGET } from '../api/feed/route.js';
import { GET as repliesGET } from '../api/replies/route.js';

export const maxDuration = 120;

const VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26'];
const INFO = { name: 'praxy-seeker-desk', title: 'Praxy Seeker Desk', version: '1.0.0' };
const INSTRUCTIONS = `Praxy Seeker Desk finds public "looking for work" posts and drafts a helpful public reply plus a follow-up DM with 3 live Praxy jobs.
Typical flow: find_seeker_posts → draft_seeker_reply on one post → give the person the desk_link so they review, edit and approve it in the Desk (that is where it is tracked from posted to signed up) → later check_replies on the posted reply.
Drafts only: never claim anything was posted or sent. Draft one post at a time. Follow get_voice_guide when editing a draft.`;

const INTENTS = ['looking', 'laid_off', 'fresher', 'switch'];
const PLATFORMS = ['hn', 'bluesky', 'x', 'instagram'];

const TOOLS = [
  {
    name: 'find_seeker_posts',
    title: 'Find job-seeker posts',
    description: 'Find recent public posts from people looking for work, through official read APIs (Hacker News, Bluesky; X and Instagram once their keys are added). LinkedIn has no search API and is never scraped: paste a LinkedIn post into draft_seeker_reply instead.',
    inputSchema: {
      type: 'object',
      properties: {
        platform: { type: 'string', enum: PLATFORMS, default: 'hn' },
        intent: { type: 'string', enum: INTENTS, default: 'looking', description: 'looking for work, laid off, fresher, or switching careers' },
        query: { type: 'string', description: 'Optional words to search for instead of the intent phrases, e.g. "data analyst Pune"' },
        india: { type: 'boolean', default: true, description: 'Keep only posts that mention India or an Indian city' },
        limit: { type: 'integer', minimum: 1, maximum: 10, default: 5 },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
  {
    name: 'draft_seeker_reply',
    title: 'Draft a reply for one post',
    description: 'Run the Seeker Desk agent on one public post: who they are, fit score 0–100 against the ICP, 3 live Praxy jobs, a no-pitch public reply and a follow-up DM for after they answer. Takes about 20 seconds and makes one jobs lookup, so draft one post at a time. Returns desk_link: open it to review, edit and approve the draft in the Desk. Nothing is posted or sent.',
    inputSchema: {
      type: 'object',
      properties: {
        post: { type: 'string', description: 'The post text, as written. Include the author handle if known.' },
        url: { type: 'string', description: 'Link to the post (Hacker News or Reddit links are fetched if no text is given)' },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
  {
    name: 'check_replies',
    title: 'Check replies to a posted reply',
    description: 'After a person posts the approved reply, check whether the seeker answered it. Works for Hacker News and Bluesky, and X once its key is added; Instagram and LinkedIn need checking by hand. If they answered, it is time to send the DM.',
    inputSchema: {
      type: 'object',
      properties: { reply_url: { type: 'string', description: 'Link to the reply that was posted' } },
      required: ['reply_url'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
  {
    name: 'get_voice_guide',
    title: 'Get the voice guide',
    description: "Praxy's brand, personality, banned words and the rules for the public reply and the DM. The same file the agent writes from. Use it before editing a draft.",
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
];

const ok = (text, structuredContent) => ({ content: [{ type: 'text', text }], ...(structuredContent ? { structuredContent } : {}) });
const fail = (text) => ({ content: [{ type: 'text', text }], isError: true });
const call = async (GET, path, params) => (await GET(new Request(`https://local${path}?${new URLSearchParams(params)}`))).json();
const b64url = (s) => Buffer.from(s, 'utf8').toString('base64url');

// shortcut: per-instance guard, not global; enough to stop one client fanning out parallel drafts.
// busySince expires after maxDuration, so a draft killed mid-run can't lock the instance.
let busySince = 0, recent = [];

const RUN = {
  async find_seeker_posts(a) {
    const platform = PLATFORMS.includes(a.platform) ? a.platform : 'hn', intent = INTENTS.includes(a.intent) ? a.intent : 'looking';
    const limit = Math.min(10, Math.max(1, a.limit || 5));
    const r = await call(feedGET, '/api/feed', { platform, intent, q: a.query || '', india: a.india === false ? '0' : '1' });
    if (r.error) return fail(r.error);
    const posts = r.items.slice(0, limit).map((x) => ({ platform: x.platform, author: x.author, at: x.at, url: x.url, text: x.text.slice(0, 700) }));
    if (!posts.length) return ok('No matching posts right now. Try another intent, platform or query.', { posts });
    return ok(`${posts.length} of ${r.total} matching posts (${platform}, ${intent}). Draft one with draft_seeker_reply.\n\n` + posts.map((p, i) => `${i + 1}. ${p.author} · ${p.at?.slice(0, 10) || ''} · ${p.url}\n${p.text.slice(0, 300)}`).join('\n\n'), { posts });
  },

  async draft_seeker_reply(a, origin) {
    if (!a.post?.trim() && !a.url?.trim()) return fail('Give the post text (post) or a link to it (url).');
    const now = Date.now();
    recent = recent.filter((t) => now - t < 600_000);
    if ((busySince && now - busySince < maxDuration * 1000) || recent.length >= 20) return fail('One draft at a time, at most 20 every 10 minutes. Wait for the current draft, then try again.');
    busySince = now; recent.push(now);
    const ref = now; // utm_content on the sign-up link, and the Desk's record id, so a sign-up traces to this draft
    const events = [];
    try {
      for await (const e of runAgent({ post: a.post || '', url: a.url || '', settings: { ...DEFAULTS, ref } })) if (e.status !== 'run') events.push(e);
    } finally { busySince = 0; }
    const err = events.find((e) => e.step === 'error');
    if (err) return fail(`The agent stopped: ${err.message}`);
    const get = (s) => events.find((e) => e.step === s) || {};
    const profile = get('understand').data, fit = get('score').data, picks = get('match').data?.picks || [], w = get('write'), end = get('end');
    const src = a.url || a.post?.match(/https?:\/\/\S+/)?.[0] || '';
    const desk_link = `${origin}/#draft=${b64url(JSON.stringify({ ref, src, events }))}`;
    const out = {
      profile, fit: fit && { score: fit.score, tier: fit.tier, in_icp: fit.icp ? fit.icp.in : true, reasons: fit.parts },
      jobs: picks.map((p) => ({ title: p.t, company: p.o, city: p.c, url: p.url, why: p.why })),
      ...(w.status === 'skip' ? { skipped: w.data.reason } : { public_reply: w.data?.public_reply, followup_dm: w.data?.followup_dm, flags: w.data?.flags || [] }),
      signup_link: end.link, call_link: end.call_link || null, cost_usd: end.cost?.usd, desk_link,
    };
    const head = `${profile?.headline || 'Post read'} · fit ${fit?.score ?? '–'} (${fit?.tier || '–'})${fit?.icp && !fit.icp.in ? ' · outside ICP' : ''}`;
    if (out.skipped) return ok(`${head}\nNo reply drafted: ${out.skipped}\n\nOpen in the Desk: ${desk_link}`, out);
    return ok(`${head}

Public reply (post only after a person approves):
${out.public_reply}

Follow-up DM (send only after they reply):
${out.followup_dm}

Jobs: ${out.jobs.map((j) => `${j.title} at ${j.company}`).join('; ')}${out.flags.length ? `\nCheck before approving: ${out.flags.join('; ')}` : ''}

Review, edit and approve in the Desk (this is what tracks it to sign-up): ${desk_link}`, out);
  },

  async check_replies(a) {
    const r = await call(repliesGET, '/api/replies', { url: a.reply_url || '' });
    if (r.error) return fail(r.error);
    if (!r.supported) return ok(r.note, r);
    return ok(r.from_seeker ? `They replied (${r.from_seeker} from the seeker, ${r.count} in all). Send the follow-up DM, then mark it replied in the Desk.` : `${r.count} replies so far, none from the seeker yet.`, r);
  },

  async get_voice_guide() {
    const guide = { brand: BRAND, personality: PERSONALITY, never: NEVER, guards: GUARDS,
      messages: { public_reply: { when: MESSAGES.reply.when, words: MESSAGES.reply.words, rules: `${MESSAGES.reply.lead} ${MESSAGES.reply.rule('<tracked link>', DEFAULTS.link_in_reply)}` },
        followup_dm: { when: MESSAGES.dm.when, words: MESSAGES.dm.words, rules: MESSAGES.dm.rule('<tracked link>') },
        voice_note: { when: MESSAGES.note.when, length: MESSAGES.note.words, rules: MESSAGES.note.rule() },
        voice_call: { when: MESSAGES.call.when, length: MESSAGES.call.words, rules: MESSAGES.call.rule() } } };
    return ok(`${BRAND.name}: ${BRAND.is}. Write as ${BRAND.persona}.
Personality: ${PERSONALITY.join(', ')}.
Never: ${NEVER.join(', ')}.
${GUARDS.join(' ')}

Public reply (${MESSAGES.reply.when}, ${MESSAGES.reply.words} words): ${guide.messages.public_reply.rules}

Follow-up DM (${MESSAGES.dm.when}, ${MESSAGES.dm.words} words): ${guide.messages.followup_dm.rules}

Voice note (${MESSAGES.note.when}, ${MESSAGES.note.words}): ${MESSAGES.note.rule()}

Voice call (${MESSAGES.call.when}, ${MESSAGES.call.words}): ${MESSAGES.call.rule()}`, guide);
  },
};

const reply = (id, body, status = 200) => Response.json({ jsonrpc: '2.0', id, ...body }, { status, headers: { 'cache-control': 'no-store' } });

export async function POST(req) {
  let m;
  try { m = await req.json(); } catch { return reply(null, { error: { code: -32700, message: 'Parse error' } }, 400); }
  if (Array.isArray(m) || m?.jsonrpc !== '2.0' || typeof m.method !== 'string') return reply(m?.id ?? null, { error: { code: -32600, message: 'Send one JSON-RPC 2.0 message per request' } }, 400);
  if (m.id === undefined) return new Response(null, { status: 202 }); // notifications (initialized, cancelled): nothing to do
  const p = m.params || {};
  switch (m.method) {
    case 'initialize': {
      const v = VERSIONS.includes(p.protocolVersion) ? p.protocolVersion : VERSIONS[0];
      return reply(m.id, { result: { protocolVersion: v, capabilities: { tools: { listChanged: false } }, serverInfo: INFO, instructions: INSTRUCTIONS } });
    }
    case 'ping': return reply(m.id, { result: {} });
    case 'tools/list': return reply(m.id, { result: { tools: TOOLS } });
    case 'tools/call': {
      const run = RUN[p.name];
      if (!run) return reply(m.id, { error: { code: -32602, message: `Unknown tool: ${p.name}` } });
      try { return reply(m.id, { result: await run(p.arguments || {}, new URL(req.url).origin) }); }
      catch (e) { return reply(m.id, { result: fail(`Tool failed: ${e.message}`) }); }
    }
    default: return reply(m.id, { error: { code: -32601, message: `Method not found: ${m.method}` } });
  }
}

// A browser opening the server URL gets the setup page; MCP clients get 405 (no standalone SSE stream).
export function GET(req) {
  if ((req.headers.get('accept') || '').includes('text/html')) return Response.redirect(new URL('/in-your-ai', req.url), 307);
  return new Response('Method Not Allowed: POST JSON-RPC messages to this endpoint.', { status: 405, headers: { allow: 'POST' } });
}
export const DELETE = () => new Response(null, { status: 405, headers: { allow: 'POST' } });
