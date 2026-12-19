// Seeker signal → reply agent. POST {post, url?} → NDJSON stream of pipeline steps.
import { generateObject } from 'ai';
import { MESSAGES, SYSTEM } from './voice.js';
import { google } from '@ai-sdk/google';
import { PRICES } from './prices';
import { z } from 'zod';
import jobs from './jobs.json';
import { REF, saveDraft, spoken } from './memory.js';

// Gemini API key (GOOGLE_GENERATIVE_AI_API_KEY) when set, else Vercel AI Gateway (Claude).
// Each list is tried in order; a model the account can't use falls through to the next.
const GEMINI = !!process.env.GOOGLE_GENERATIVE_AI_API_KEY;
const list = (env, def) => (process.env[env] || def).split(',').map(s => s.trim()).filter(Boolean);
const FAST = GEMINI ? list('MODEL_FAST', 'gemini-3.5-flash-lite,gemini-3.1-flash-lite,gemini-3-flash,gemini-3.8-flash') : ['anthropic/claude-haiku-5.5'];
const WRITER = GEMINI ? list('MODEL_WRITER', 'gemini-3.8-flash,gemini-3.5-flash-lite,gemini-3-flash,gemini-3.1-flash-lite,gemini-3.5-flash') : ['anthropic/claude-sonnet-5.5'];


const MODEL_ID = /^gemini-[\w.-]+$/;

async function gen(models, opts, thinking, step, ledger) {
  let last;
  for (const id of models) {
    try {
      const providerOptions = GEMINI && /^gemini-[3-9]/.test(id) ? { google: { thinkingConfig: { thinkingLevel: thinking } } } : undefined; // less thinking = faster drafts
      const t = Date.now();
      const r = await generateObject({ ...opts, model: GEMINI ? google(id) : id, providerOptions, maxRetries: 0, abortSignal: AbortSignal.timeout(20000) }); // fail fast, next model instead
      const u = r.usage || {}, [pi, po] = PRICES[id] || [0, 0];
      const row = { step, model: id, in: u.inputTokens || 0, out: u.outputTokens || 0, think: u.reasoningTokens || 0, ms: Date.now() - t };
      row.usd = (row.in * pi + (row.out + row.think) * po) / 1e6;
      ledger?.push(row);
      return { ...r, modelId: id };
    } catch (e) {
      last = e;
      ledger?.push({ step, model: id, failed: (e.message || '').slice(0, 120), usd: 0 });
      if (/thinking level/i.test(e.message || '') && thinking !== 'low') return gen([id, ...models.slice(models.indexOf(id) + 1)], opts, 'low', step, ledger); // 3.8-flash has no "minimal"
      if (!/not found|not supported|unsupported|404|does not exist|permission|did not match schema|could not parse|quota|rate limit|429|exhausted|overloaded|503|high demand|unavailable|try again|abort|timeout|timed out/i.test(e.message || '')) throw e;
    }
  }
  throw last;
}
const SITE = 'https://praxy.me';

const FAMILIES = [...new Set(jobs.map(j => j.f).filter(Boolean))];
const STOP = new Set('a an and or the of for in on at to with from by as is are be i im i\'m my me we our you your looking job jobs role roles work working open opportunity opportunities hire hiring want years year exp experience remote india based location willing relocate full time part'.split(' '));
const words = s => (s || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9+#. ]+/g, ' ').split(/\s+/).filter(w => w.length > 1 && !STOP.has(w));

function slugWords(text, max = 80) { // same rule as praxy-landing job-url.ts
  const w = text.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  if (w.length <= max) return w;
  const cut = w.slice(0, max + 1), b = cut.lastIndexOf('-');
  return b > 0 ? cut.slice(0, b) : w.slice(0, max);
}
export const jobUrl = j => /^[0-9a-f]{40}$/.test(j.k)
  ? `${SITE}/jobs/${slugWords(`${j.o || ''} ${j.t || ''}`) || 'job'}-${j.k.slice(0, 16)}`
  : `${SITE}/jobs/${encodeURIComponent(j.k)}`;

const Profile = z.object({
  is_job_seeker: z.boolean().describe('true only if the author is personally looking for a job or internship'),
  handle: z.string().describe('name or handle if visible, else "the poster"'),
  headline: z.string().describe('one line: who they are, e.g. "Backend engineer, 3 yrs, Go + Postgres"'),
  target_roles: z.array(z.string()).describe('job titles they want, normalised, e.g. "Backend Engineer"'),
  family: z.enum(FAMILIES).describe('closest job family'),
  skills: z.array(z.string()),
  years: z.number().nullable().describe('years of experience, null if unknown'),
  seniority: z.enum(['intern', 'fresher', 'junior', 'mid', 'senior', 'lead', 'unknown']),
  cities: z.array(z.string()).describe('Indian cities they want or live in'),
  in_india: z.boolean().describe('based in or targeting India'),
  remote_ok: z.boolean(),
  urgency: z.enum(['high', 'medium', 'low']).describe('high = laid off, notice period, visible stress or deadline'),
  pain: z.string().describe('the real problem in their words, one line'),
  platform: z.enum(['reddit', 'x', 'linkedin', 'hn', 'bluesky', 'instagram', 'threads', 'mastodon', 'other']),
});

const Writeup = z.object({
  picks: z.array(z.object({ id: z.number(), why: z.string().describe('one line, tied to something they wrote') })).length(3),
  angle: z.string().describe('the one insight the reply leads with, 1 line'),
  public_reply: z.string().describe('public comment, 45–75 words'),
  followup_dm: z.string().describe('DM to send only after they reply, 70–120 words'),
  flags: z.array(z.string()).describe('risks a reviewer should check before approving; empty if none'),
});

const decode = s => s.replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCharCode(d)).replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&gt;/g, '>').replace(/&lt;/g, '<');

async function readUrl(url) {
  const hn = url.match(/news\.ycombinator\.com\/item\?id=(\d+)/);
  if (hn) {
    const r = await fetch(`https://hn.algolia.com/api/v1/items/${hn[1]}`);
    const j = await r.json();
    return `HN user ${j.author}: ${decode((j.text || j.title || '').replace(/<p>/g, '\n').replace(/<[^>]+>/g, ' '))}`;
  }
  const red = url.match(/reddit\.com\/r\/[^/]+\/comments\/[^/?#]+/);
  const r = await fetch(red ? `https://www.reddit.com/${red[0].split('reddit.com/')[1]}.json` : url, { headers: { 'user-agent': 'Mozilla/5.0 (PraxySeekerAgent)' } });
  if (!r.ok) throw new Error(`That page refused the fetch (${r.status}). Paste the post text instead.`);
  if (red) { const j = await r.json(); const p = j[0].data.children[0].data; return `Reddit u/${p.author} in r/${p.subreddit}: ${p.title}\n${p.selftext}`; }
  const html = await r.text();
  return html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 6000);
}


// LeadOcean enrichment: one identifier found in the post (LinkedIn URL, else email) → POST /v1/people/enrich.
// 1 record per match; a 404 (no match) is free. Skipped when LEADOCEAN_API_KEY is not set.
async function enrich(post) {
  const key = process.env.LEADOCEAN_API_KEY;
  const li = post.match(/https?:\/\/(?:[a-z]{2,3}\.)?linkedin\.com\/in\/[A-Za-z0-9\-_%]+/i)?.[0];
  const em = post.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/)?.[0];
  const id = li ? { linkedin_url: li } : em ? { email: em } : null;
  if (!id) return { status: 'skip', note: 'No LinkedIn URL or email in the post' };
  if (!key) return { status: 'skip', note: 'LeadOcean key not set', id: Object.keys(id)[0] };
  const r = await fetch('https://api.leadocean.io/v1/people/enrich', {
    method: 'POST', headers: { 'x-api-key': key, 'content-type': 'application/json' },
    body: JSON.stringify({ ...id, reveal_email: true }), signal: AbortSignal.timeout(12000),
  });
  if (r.status === 404) return { status: 'skip', note: 'No match in LeadOcean (free)', id: Object.keys(id)[0] };
  if (!r.ok) return { status: 'skip', note: `LeadOcean ${r.status}`, id: Object.keys(id)[0] };
  const { data = {}, meta = {} } = await r.json();
  const pr = data.profile_data || {}, c = data.contact_data || {}, x = (c.contact_current_experiences || [])[0] || {};
  const mail = (c.contact_emails || []).find(e => e.status === 'verified') || (c.contact_emails || [])[0];
  return { status: 'done', via: Object.keys(id)[0], records: meta.credits ?? 1,
    name: pr.profile_full_name || null, headline: pr.profile_headline || null, profile_url: pr.profile_url || li || null,
    title: x.job_title || null, company: x.company_name || null, company_domain: x.company_domain || null,
    company_size: x.company_employees?.number_of_employees ?? null,
    email: mail?.email || null, email_type: mail?.type || null, email_status: mail?.status || c.email_status || null };
}

// Live Praxy jobs API: ONE search per run (never fan out against prod jobs-api), cached 10 min.
// The bundled snapshot is the fallback when it's slow or down.
const LIVE_API = 'https://jobs.praxy.me/mcp';
const liveCache = new Map();
async function liveJobs(p) {
  const title = p.target_roles[0];
  if (!title) return { rows: [], note: 'No target role to search' };
  const args = { title, country: 'IN', limit: 50, posted_since: new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10) + 'T00:00:00+00:00' };
  const key = JSON.stringify([title.toLowerCase()]);
  const hit = liveCache.get(key);
  if (hit && Date.now() - hit.at < 6e5) return hit.v;
  const r = await fetch(LIVE_API, { method: 'POST', signal: AbortSignal.timeout(6000),
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'search_jobs', arguments: args } }) });
  let raw = await r.text();
  if (/^(event|data):/m.test(raw.slice(0, 40))) raw = raw.split('\n').filter(l => l.startsWith('data:')).map(l => l.slice(5)).join('');
  const out = JSON.parse(JSON.parse(raw).result.content[0].text);
  const rows = (out.results || []).map(j => ({ k: j.job_key, t: j.title_clean || j.title, o: j.organization, f: j.taxonomy?.family,
    c: j.locations_derived?.[0]?.city || '', r: !!j.remote_derived, s: (j.first_seen || '').slice(0, 10), d: (j.description_snippet || '').slice(0, 600), live: true }));
  const v = { rows, note: `${rows.length} open roles for "${title}" first seen in the last 30 days` };
  liveCache.set(key, { at: Date.now(), v });
  return v;
}

// One spelling per city, so "Gurgaon" finds "Gurugram" jobs.
const CITY = { bangalore: 'bengaluru', gurgaon: 'gurugram', bombay: 'mumbai', madras: 'chennai', calcutta: 'kolkata', 'new delhi': 'delhi', poona: 'pune' };
const cityKey = (c) => { const k = c.toLowerCase().trim(); return Object.entries(CITY).reduce((s, [a, b]) => s.replace(a, b), k); };
function retrieve(p, live = []) {
  const corpus = [...live, ...jobs];
  const roleW = new Set(p.target_roles.flatMap(words));
  const skillW = new Set(p.skills.flatMap(words));
  const cities = p.cities.map(cityKey);
  const senior = { intern: /intern|trainee/, fresher: /intern|trainee|graduate|fresher|junior|associate/, junior: /junior|associate|\bi\b|sde ?1|analyst/, senior: /senior|sr\.?|lead|staff|principal|manager/, lead: /lead|staff|principal|head|manager|director/ }[p.seniority];
  const scored = [];
  for (let i = 0; i < corpus.length; i++) {
    const j = corpus[i], tw = words(j.t);
    let s = 0;
    for (const w of tw) { if (roleW.has(w)) s += 3; else if (skillW.has(w)) s += 2; }
    if (!s) continue;
    if (j.f === p.family) s += 3;
    if (j.live) s += 2; // fresh from the live API beats the snapshot on a tie
    const jc = cityKey(j.c || '');
    if (cities.some(c => jc.includes(c))) s += 3; else if (j.r && p.remote_ok) s += 2;
    if (senior && senior.test(j.t.toLowerCase())) s += 2;
    if (p.seniority === 'fresher' || p.seniority === 'intern') { if (/senior|lead|staff|principal|head|director/i.test(j.t)) s -= 6; }
    scored.push([s, i]);
  }
  scored.sort((a, b) => b[0] - a[0]);
  const seen = new Set(), top = [];
  for (const [s, i] of scored) {
    const key = (corpus[i].o + corpus[i].t).toLowerCase();
    if (seen.has(key)) continue; seen.add(key);
    top.push({ id: i, score: s, ...corpus[i] });
    if (top.length >= 30) break;
  }
  return { top, pool: scored.length, corpus };
}

function fit(p, pool) {
  const parts = [
    ['Seeker intent', p.is_job_seeker ? 30 : 0, 30, p.is_job_seeker ? 'Personally looking for work' : 'Not a personal job search'],
    ['India market', p.in_india ? 20 : 5, 20, p.in_india ? (p.cities.join(', ') || 'India') : 'Outside India'],
    ['Job supply', Math.min(25, Math.round(pool / 8)), 25, `${pool.toLocaleString('en-IN')} roles in the corpus match their words`],
    ['Clarity', Math.min(15, p.target_roles.length * 4 + Math.min(p.skills.length, 4) * 1.5) | 0, 15, `${p.target_roles.length} target roles, ${p.skills.length} skills named`],
    ['Urgency', { high: 10, medium: 6, low: 2 }[p.urgency], 10, p.urgency + ' urgency'],
  ];
  const score = parts.reduce((a, x) => a + x[1], 0);
  return { score, tier: score >= 75 ? 'Hot' : score >= 50 ? 'Warm' : 'Nurture', parts };
}

// ICP check: who Praxy wants to reach (set in Settings). Unknown seniority passes rather than being punished.
export function icpCheck(p, icp) {
  if (!icp) return { in: true, misses: [] };
  const misses = [];
  if (icp.families?.length && !icp.families.includes(p.family)) misses.push(`${p.family.replace(/_/g, ' ')} is outside the ICP's job families`);
  if (icp.levels?.length && p.seniority !== 'unknown' && !icp.levels.includes(p.seniority)) misses.push(`${p.seniority} level is outside the ICP`);
  if (icp.india && !p.in_india) misses.push('not in India');
  const cities = (icp.cities || []).map(c => c.toLowerCase().trim()).filter(Boolean);
  if (cities.length && !p.cities.some(c => cities.some(x => c.toLowerCase().includes(x))) && !(icp.remote && p.remote_ok)) misses.push(`city (${p.cities.join(', ') || 'none named'}) is outside the ICP`);
  return { in: !misses.length, misses };
}


export async function* runAgent(input) {
  try {
    const t0 = Date.now(), ledger = [], cfg = input.settings || {};
    const fast = MODEL_ID.test(cfg.fast || '') && GEMINI ? [cfg.fast, ...FAST] : FAST;
    const minFit = Math.min(100, Math.max(0, Number(cfg.min_fit) || 0));
    let signup = SITE + '/';
    try { const u = new URL(cfg.signup || signup); if (u.protocol === 'https:') signup = u.origin + u.pathname; } catch {}
    const campaign = /^[\w-]{1,40}$/.test(cfg.campaign || '') ? cfg.campaign : 'seeker_agent';
    const cost = () => ({ calls: ledger, usd: ledger.reduce((a, r) => a + r.usd, 0), jobs_api_calls: 1 });
    
      
      let post = (input.post || '').trim();
      yield ({ step: 'read', status: 'run' });
      if (!post && input.url) post = await readUrl(input.url.trim());
      if (post.length < 30) throw new Error('Give the agent a real post: at least a sentence or two.');
      post = post.slice(0, 6000);
      yield ({ step: 'read', status: 'done', data: { chars: post.length, preview: post.slice(0, 280) } });

      yield ({ step: 'understand', status: 'run' });
      const { object: p, modelId: m1 } = await gen(fast, { schema: Profile, temperature: 0,
        prompt: `Extract a job-seeker profile from this public post. Use only what the post says; guess conservatively.\n\nPOST:\n${post}` }, 'low', 'understand', ledger); // 3.8-flash rejects "minimal"
      p.target_roles = p.target_roles.slice(0, 4); p.skills = p.skills.slice(0, 10); p.cities = p.cities.slice(0, 4); // caps live here, not in the schema (a long post failed it)
      yield ({ step: 'understand', status: 'done', data: p, model: m1 });

      yield ({ step: 'enrich', status: 'run' });
      const ex = await enrich(post).catch(e => ({ status: 'skip', note: 'LeadOcean unreachable: ' + e.message }));
      yield ({ step: 'enrich', status: ex.status, data: ex });
      if (ex.status === 'done' && ex.name && p.handle === 'the poster') p.handle = ex.name.split(' ')[0];

      yield ({ step: 'score', status: 'run' });
      const lv = await liveJobs(p).catch(e => ({ rows: [], note: 'Live jobs API unavailable, used snapshot: ' + (e.message || e) }));
      const { top, pool, corpus } = retrieve(p, lv.rows);
      const f = fit(p, pool);
      const icp = icpCheck(p, cfg.icp);
      yield ({ step: 'score', status: 'done', data: { ...f, icp, pool, shortlist: top.length, live: { count: lv.rows.length, note: lv.note, in_shortlist: top.filter(j => j.live).length } } });

      if (!p.is_job_seeker || !top.length || f.score < minFit || (cfg.icp_only && !icp.in)) {
        yield ({ step: 'write', status: 'skip', data: { reason: !p.is_job_seeker ? 'Not a job seeker: no reply drafted. A person can still override.' : f.score < minFit ? `Fit ${f.score} is under your minimum of ${minFit} (Settings): no reply drafted.` : !icp.in ? `Outside your ICP: ${icp.misses.join('; ')}. No reply drafted (change the ICP in Settings).` : 'No roles in the corpus match: route to manual review.' } });
        yield ({ step: 'end', ms: Date.now() - t0, cost: cost() }); return;
      }

      yield ({ step: 'match', status: 'run' });
      yield ({ step: 'write', status: 'run' });
      const list = top.map(j => `[${j.id}]${j.live ? ' (live, seen ' + j.s + ')' : ''} ${j.t} · ${j.o} · ${j.c || (j.r ? 'Remote' : 'India')}${j.r ? ' · remote' : ''}${j.sal ? ` · ${j.sal[2]} ${j.sal[0]}–${j.sal[1]}/${j.sal[3]}` : ''}`).join('\n');
      const src = { reddit: 'reddit', x: 'x', linkedin: 'linkedin', hn: 'hackernews', bluesky: 'bluesky', instagram: 'instagram', threads: 'threads', mastodon: 'mastodon', other: 'web' }[p.platform];
      const pick = cfg.writer || input.writer;
      const writers = GEMINI && MODEL_ID.test(pick || '') ? [pick, ...WRITER.filter(w => w !== pick)] : WRITER;
      const link = `${signup}?utm_source=${src}&utm_medium=seeker_reply&utm_campaign=${campaign}${/^\d{6,16}$/.test(String(cfg.ref || '')) ? '&utm_content=' + cfg.ref : ''}`; // utm_content = this draft, so a sign-up traces to it
      const { object: wr, modelId: m2 } = await gen(writers, { schema: Writeup, temperature: 0.4, system: SYSTEM,
        prompt: `A job seeker posted this publicly:\n"""${post}"""\n\nTheir profile: ${JSON.stringify(p)}${ex.status === 'done' ? `\nEnrichment (private, for calibration only; never quote or hint at anything not in their post): currently ${ex.title || '?'} at ${ex.company || '?'}${ex.company_size ? ` (${ex.company_size} employees)` : ''}; headline: ${ex.headline || '?'}.` : ''}\n\nCandidate roles (id in brackets), all real and open in India:\n${list}\n\nDo three things.
1. picks: the 3 best roles for this person from the list (by id). Prefer seniority fit, then city or remote fit, then variety of companies. "why" cites something they wrote.
2. public_reply: a comment under their post. ${MESSAGES.reply.lead} ${MESSAGES.reply.rule(link, cfg.link_in_reply)}
3. followup_dm: sent only after they reply. ${MESSAGES.dm.rule(link)}
flags: anything a reviewer should check (e.g. post looks old, unclear location, senior role for a fresher). Empty if clean.`  }, 'low', 'write', ledger);
      const picks = wr.picks.map(x => { const j = corpus[x.id]; return j ? { ...j, url: jobUrl(j), why: x.why } : null; }).filter(Boolean);
      const call_link = callLink(cfg.ref, p, picks);
      const dm = call_link ? addCallLine(wr.followup_dm, call_link) : wr.followup_dm;
      yield ({ step: 'match', status: 'done', data: { picks } });
      yield ({ step: 'write', status: 'done', model: m2, data: { angle: wr.angle, public_reply: wr.public_reply, followup_dm: dm, flags: wr.flags } });
      // Seeker memory: the call agents read this by ref. Best effort, so a database hiccup never loses the draft.
      if (REF.test(String(cfg.ref || ''))) await saveDraft(cfg.ref, { profile: p, fit: f, picks, source: input.url || '' }).catch((e) => console.error('seeker memory:', e.message));
      yield ({ step: 'end', ms: Date.now() - t0, profile: p, fit: f, picks, source: src, enrich: ex, icp, link, call_link, cost: { ...cost(), leadocean_credits: ex.status === 'done' ? (ex.records || 1) : 0 } });
    } catch (e) {
    yield { step: 'error', message: e.message || String(e) };
  }
}

// Voice call: only once the call agent exists (ELEVENLABS_AGENT_ID). The seeker opens /call from the DM and
// starts the call themselves; the link carries what the assistant needs to know, nothing private.
const DESK = process.env.SITE_URL || 'https://praxy-seeker-agent.vercel.app';
function callLink(ref, p, picks) {
  if (!process.env.ELEVENLABS_AGENT_ID || !/^\d{6,16}$/.test(String(ref || ''))) return '';
  const c = { r: String(ref), n: p.handle && p.handle !== 'the poster' ? p.handle : '', ro: (p.target_roles || []).slice(0, 2).join(' or '), ci: (p.cities || [])[0] || '', j: picks.slice(0, 3).map((j) => [j.t, j.o]) };
  return `${DESK}/call?c=${Buffer.from(JSON.stringify(c), 'utf8').toString('base64url')}`;
}
// Put the call offer before the opt-out line, which stays last.
function addCallLine(dm, url) {
  const line = `Rather talk it through? Start a 3-minute call with Praxy's AI assistant here: ${url}`;
  const i = dm.lastIndexOf('Not useful?');
  return i > 0 ? `${dm.slice(0, i).trimEnd()}\n\n${line}\n\n${dm.slice(i)}` : `${dm}\n\n${line}`;
}

// After a call ends: pull the facts the seeker said out of the transcript, so the call itself never pauses to save.
const CallFacts = z.object({
  confirmed_name: z.string().describe('First name the person confirmed or gave for themselves on the call, else empty'),
  confirmed_role: z.string().describe('Job role the seeker confirmed, else empty'),
  role_change: z.string().describe('New job role if they asked for a different one, else empty'),
  city_change: z.string().describe('City they confirmed, corrected or asked for, else empty'),
  years: z.string().describe('Years of experience if they said it, else empty'),
  liked_job: z.string().describe('"<job> at <company>" they picked, else empty'),
  rejected_jobs: z.string().describe('Jobs they said do not fit, else empty'),
  reason: z.string().describe('Why the jobs did not fit, in a few words, else empty'),
  resume_consent: z.enum(['yes', 'no', 'unknown']).describe('Did they agree to resume tailoring'),
  interview_target: z.string().describe('Company and job they want interview prep for, else empty'),
  interview_consent: z.enum(['yes', 'no', 'unknown']).describe('Did they agree to a mock interview'),
  callback_pref: z.string().describe('When to call back if busy, else empty'),
  notes: z.string().describe('Any other useful career fact they shared, one short line, else empty. Never a phone number, email or ID.'),
  outcome: z.enum(['completed', 'busy', 'not_seeker', 'existing_user', 'opt_out', 'dropped']).describe('completed = reached the close; dropped = hung up early'),
  suppressed: z.enum(['yes', 'no']).describe('yes only if they asked not to be contacted again'),
});
export async function callFacts(transcript) {
  const { object } = await gen(FAST, { schema: CallFacts, temperature: 0,
    system: 'You read a short call between Praxy\'s assistant and a job seeker. Record only what the seeker clearly said. Leave a field empty when unsure.',
    prompt: transcript.slice(0, 12000) }, 'minimal', 'call-facts');
  return object;
}

// What each job looks like, said in one breath: "You would sign up restaurants and grow partners in your city."
const JobLines = z.object({ lines: z.array(z.string().describe('One short sentence, 8 to 16 words, starting "You would". Use the description when given; with no description, say only what the job title plainly means, with no company details.')) });
async function describe(jobs) {
  const { object } = await gen(FAST, { schema: JobLines, temperature: 0.2,
    system: 'You turn job descriptions into one plain spoken sentence each, in simple Indian English, for a phone call. No hype, no numbers you were not given, no company praise.',
    prompt: jobs.map((j, i) => `${i + 1}. ${j.title} at ${j.org}: ${j.d || '(no description)'}`).join('\n') }, 'minimal', 'job-lines');
  return jobs.map((_, i) => (object.lines[i] || '').trim());
}
// The jobs walk for the call: title, company, city and what the work is, then the WhatsApp offer.
export async function jobsWalk(jobs, opener = 'I found') {
  const said = await describe(jobs).catch(() => jobs.map(() => ''));
  const n = ['one', 'two', 'three'][jobs.length - 1], ord = ['First', 'Second', 'Third'];
  const one = (j, i) => `${jobs.length > 1 ? ord[i] + ', ' : ''}${spoken(j.title, j.org)} at ${j.org}${j.city ? ` in ${j.city}` : ''}. ${said[i]}`.trim();
  return `${opener} ${n} ${jobs.length > 1 ? 'jobs' : 'job'} for you. ` + jobs.map(one).join(' ') +
    ` I will send ${jobs.length > 1 ? `all ${n} job descriptions` : 'the job description'} to your WhatsApp, so you can read them later. ${jobs.length > 1 ? 'Which one sounds best to you?' : 'Does this one sound good?'}`;
}
// Before a call: the walk with descriptions, or null after 8 s so the call never waits long (callData's plain walk is used).
export const withJobLines = (prof) => Promise.race([callJobsLine(prof).catch(() => null), new Promise((r) => setTimeout(() => r(null), 8000))]);
// Research before the call: fetch fresh descriptions for the draft's jobs (one live search) and build the walk.
export async function callJobsLine(prof) {
  const s = prof.slots || {}, f = prof.facts || {}, stored = prof.profile?.jobs || [];
  if (f.role_change || f.city_change) return (await findJobs(s.role, s.city)).say; // they asked for something new on an earlier call
  const role = prof.profile?.target_roles?.[0] || s.role;
  if (!stored.length || !role) return null;
  const live = await liveJobs({ target_roles: [role] }).catch(() => ({ rows: [] }));
  const key = (o, t) => (o + '|' + spoken(t, o)).toLowerCase();
  const byKey = new Map(live.rows.map(r => [key(r.o, r.t), r]));
  const jobs = stored.slice(0, 3).map(j => ({ title: j.title, org: j.org, city: j.city, d: (byKey.get(key(j.org, j.title)) || {}).d || '' }));
  return jobsWalk(jobs);
}

// Live lookup during a call: the seeker changed role or city, so find fresh jobs now (one live API call, cached 10 min).
// After the call: the WhatsApp message Praxy sends the seeker, built from what they said (facts saved by the webhook).
// Their jobs with links, then the CTAs they agreed to first, then auto-apply. Null when they asked not to be contacted.
export async function followUp(prof) {
  const f = prof.facts || {}, s = prof.slots || {};
  if (prof.suppressed) return null;
  const tag = (u, cta) => `${u}${u.includes('?') ? '&' : '?'}utm_source=seeker_call&utm_medium=whatsapp&utm_campaign=call_followup&utm_content=${prof.ref}${cta ? '&cta=' + cta : ''}`;
  let jobs = []; // the jobs read on the call first, then the draft's jobs, then one live search
  try { jobs = JSON.parse(f.call_jobs || '[]').map(([title, org, city, url]) => ({ title, org, city, url })).filter((j) => j.title); } catch {}
  if (!jobs.length && !f.role_change && !f.city_change) jobs = (prof.profile?.jobs || []).filter((j) => j.url).map((j) => ({ title: j.title, org: j.org, city: j.city, url: j.url }));
  if (!jobs.length && s.role)
    jobs = (await findJobs(s.role, s.city).catch(() => ({ jobs: [] }))).jobs || [];
  jobs = jobs.slice(0, 3); // a closed job's page 404s: list it without a link rather than send a dead one (a slow check keeps the link)
  await Promise.all(jobs.map(async (j) => { if (j.url && await fetch(j.url, { method: 'HEAD', signal: AbortSignal.timeout(3000) }).then((r) => r.status === 404, () => false)) j.url = ''; }));
  const name = String(f.confirmed_name || s.name || '').replace(/^@/, '').split(/\s+/)[0];
  const listed = (name = '') => { const n = String(name).toLowerCase(); // never name a job the list below contradicts
    return !!n && (!jobs.length || jobs.some((j) => j.url && n.includes(String(j.org).toLowerCase()) && n.includes(spoken(j.title, j.org).toLowerCase().split(' ')[0]))); }; // a closed job (no link) gets no job-specific asks
  const pick = listed(f.liked_job) ? f.liked_job : '', target = listed(f.interview_target) ? f.interview_target : '';
  const lines = [`Hi${name ? ' ' + name : ''}, this is Praxy. Thank you for the call!`, ''];
  if (jobs.length) lines.push(`Your ${jobs.length === 1 ? 'job' : jobs.length + ' jobs'}:`, ...jobs.slice(0, 3).map((j, i) => `${i + 1}. ${spoken(j.title, j.org)} at ${j.org}${j.city ? ', ' + j.city : ''}${j.url ? '\n' + tag(j.url) : ''}`), '');
  if (pick) lines.push(`You liked: ${pick}.`, '');
  const ctas = [ // an ask they turned down on the call is left out
    [f.resume_consent === 'no' ? -1 : f.resume_consent === 'yes' ? 0 : 1, `Tailor your resume${pick ? ' for ' + pick : ''}: ${tag(SITE + '/', 'resume')}`],
    [f.interview_consent === 'no' ? -1 : f.interview_target || f.interview_consent === 'yes' ? 0 : 1, `Practise a mock interview${target ? ' for ' + target : ''}: ${tag(SITE + '/', 'interview')}`],
    [2, `Let Praxy auto-apply to jobs like these, on your rules: ${tag(SITE + '/', 'autoapply')}`],
  ].filter(([r]) => r >= 0).sort((a, b) => a[0] - b[0]).map(([, t]) => '• ' + t);
  lines.push('Next steps:', ...ctas, '', 'Reply STOP and we will not message you again.');
  return lines.join('\n');
}

// The operator's free-text note about a seeker ("Asha Rao, AI PM jobs in Bangalore, linkedin.com/in/asharao").
const About = z.object({
  name: z.string().describe('Full name, else empty'),
  role: z.string().describe('Job they are looking for, else empty'),
  city: z.string().describe('City they want to work in, else empty'),
});
export async function readAbout(text) {
  const t = String(text || '').slice(0, 600), link = t.match(/https?:\/\/([a-z]{2,3}\.)?linkedin\.com\/in\/[\w%-]{2,100}\/?/i)?.[0] || '';
  const x = t.match(/(?:x\.com\/|twitter\.com\/|(?:^|\s)@)(\w{1,15})/i)?.[1] || '';
  if (!t.replace(link, '').replace(/[@\w./:]*x\.com\/\w+|@\w+/gi, '').trim()) return { linkedin: link, x };
  const { object } = await gen(FAST, { schema: About, temperature: 0, prompt: `Read this note about a job seeker. Take only what it says.\n\n${t}` }, 'minimal', 'about').catch((e) => (console.error('about', e.message), { object: {} }));
  return { ...object, linkedin: link, x };
}

// Short forms people say on calls, spelled out so the jobs search understands them ("AI PM" → "AI Product Manager").
const SHORT = { pm: 'Product Manager', apm: 'Associate Product Manager', tpm: 'Technical Program Manager', sde: 'Software Engineer', swe: 'Software Engineer',
  ds: 'Data Scientist', da: 'Data Analyst', ba: 'Business Analyst', ml: 'Machine Learning', qa: 'QA Engineer', ux: 'UX Designer', hr: 'HR', bd: 'Business Development' };
export const spellRole = (r = '') => r.replace(/\b[a-z]{2,3}\b/gi, (w) => SHORT[w.toLowerCase()] || w);

export async function findJobs(role, city = '') {
  role = spellRole(role);
  const p = { target_roles: [role], skills: [], cities: city && !/remote/i.test(city) ? [city] : [], remote_ok: true, seniority: '', family: null };
  const live = await liveJobs(p).catch(() => ({ rows: [] }));
  const want = p.cities[0] ? cityKey(p.cities[0]) : '', here = (j) => (want && cityKey(j.c || '').includes(want) ? 0 : 1);
  const jobs = retrieve(p, live.rows).top.sort((a, b) => here(a) - here(b)).slice(0, 3).map(j => ({ title: j.t, org: j.o, city: j.c || (j.r ? 'Remote' : ''), d: j.d || '', url: jobUrl(j) })); // asked city first
  const inCity = !p.cities.length || jobs.some(j => cityKey(j.city).includes(cityKey(p.cities[0])));
  const say = !jobs.length ? `I could not find ${role} jobs right now. I will send them on WhatsApp after this call.`
    : (inCity ? '' : `I could not find ${role} jobs in ${city} today, so here are the closest ones. `) + await jobsWalk(jobs, 'I found');
  return { jobs: jobs.map(({ d, ...j }) => j), say };
}
