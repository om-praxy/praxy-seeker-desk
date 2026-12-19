import { timingSafeEqual } from 'node:crypto';
import { REF, callData, connected, getProfile, newCallData, saveCallJobs, saveFact } from '@/lib/memory';
import { findJobs, followUp, readAbout, withJobLines } from '@/lib/agent';

// The Desk's Call step: an operator places a Bolna phone call to a seeker who asked for one (D23: no cold calls).
// POST {ref?, phone, consent} → the agent calls `phone` with this draft's profile, built from memory (channel phone).
// No saved profile (or no ref): a LeadOcean reverse lookup may give a name to confirm; with no match the agent asks
// for the name. Either way it confirms who it is speaking to, then the role and city, before any search (Om, 19 Dec).
// GET ?id=<execution_id>     → the call's live status.
// GET ?ref=<ref>&id=<exec id>  → the WhatsApp follow-up text, once the after-call webhook has saved this call's facts.
// PUT {ref}                   → note that the operator opened the follow-up in WhatsApp.
// Operator-only: needs the x-operator-key header. The number goes to Bolna only; it is never stored or logged here.
export const dynamic = 'force-dynamic';
const AGENT = process.env.BOLNA_AGENT_ID || '98fa84f9-b580-485a-a187-08b2bebdd808'; // Praxy · Seeker Call v2 (realtime); v1 graph agent 43144e4a-d306-4340-aeba-0f28309fd809 is the fallback
const API = 'https://api.bolna.ai';
const MAX_CALLS = 3;
const PHONE = /^\+91[6-9]\d{9}$/; // shortcut: Indian mobiles only, widen when calls go outside India

const LINKEDIN = /^https?:\/\/([a-z]{2,3}\.)?linkedin\.com\/in\/[\w%-]{2,100}\/?$/i, XHANDLE = /^@?(\w{1,15})$/;
const get = (url, opts) => fetch(url, { ...opts, signal: AbortSignal.timeout(5000) }).then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
const lo = (path, body) => process.env.LEADOCEAN_API_KEY ? get(`https://api.leadocean.io${path}`, { method: 'POST', headers: { 'x-api-key': process.env.LEADOCEAN_API_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) : {};

// Who is this? A hint for the agent to confirm on the call, never saved. Licensed data and official APIs only, no scraping:
// a LinkedIn URL → LeadOcean enrich; an X handle → the X API profile; else the number → LeadOcean reverse. 1 record each.
async function whoIs({ phone, linkedin, x }) {
  if (linkedin) {
    const d = (await lo('/v1/people/enrich', { linkedin_url: linkedin })).data || {}, p = d.profile_data || {}, now = d.contact_data?.contact_current_experiences?.[0] || {};
    const a = p.profile_address;
    if (p.profile_full_name) return { name: p.profile_full_name, title: now.job_title || p.profile_headline || '', city: (typeof a === 'string' ? a : a?.city || '').split(',')[0].trim() };
  }
  if (x && process.env.X_BEARER_TOKEN) {
    const u = (await get(`https://api.x.com/2/users/by/username/${x}?user.fields=description,location`, { headers: { authorization: `Bearer ${process.env.X_BEARER_TOKEN}` } })).data;
    if (u?.name) return { name: u.name, title: '', city: (u.location || '').split(',')[0].trim() };
  }
  const d = (await lo('/v2/people/reverse', { phone })).data || {};
  return { name: d.full_name || '', title: d.job_title || '' };
}

function deny(req) {
  const key = process.env.BOLNA_API_KEY, op = process.env.DESK_OPERATOR_KEY;
  if (!key || !op || !connected()) return Response.json({ error: 'Phone calls are not connected: set BOLNA_API_KEY, DESK_OPERATOR_KEY and DATABASE_URL' }, { status: 503 });
  const got = Buffer.from(req.headers.get('x-operator-key') || ''), want = Buffer.from(op);
  if (got.length !== want.length || !timingSafeEqual(got, want)) return Response.json({ error: 'Add the operator key in Settings to place calls' }, { status: 401 });
  return null;
}

export async function POST(req) {
  const no = deny(req); if (no) return no;
  const b = await req.json().catch(() => ({}));
  const about = b.about ? await readAbout(b.about) : {}; // the operator's note: a description, a LinkedIn link or an X handle
  const linkedin = String(b.linkedin || about.linkedin || '').trim(), x = String(b.x || about.x || '').trim();
  if (linkedin && !LINKEDIN.test(linkedin)) return Response.json({ error: 'LinkedIn link must look like linkedin.com/in/name' }, { status: 400 });
  if (x && !XHANDLE.test(x)) return Response.json({ error: 'X handle must be up to 15 letters, digits or _' }, { status: 400 });
  const ref = String(b.ref || Date.now()), phone = String(b.phone || '').replace(/[\s-]/g, '');
  if (!REF.test(ref)) return Response.json({ error: 'ref must be the draft number' }, { status: 400 });
  if (!PHONE.test(phone)) return Response.json({ error: 'Enter an Indian mobile number as +91 followed by 10 digits' }, { status: 400 });
  if (b.consent !== true) return Response.json({ error: 'Confirm the seeker asked for this call' }, { status: 400 });
  const prof = await getProfile(ref);
  if (prof.suppressed) return Response.json({ error: 'This seeker asked not to be contacted' }, { status: 403 });
  const exempt = (process.env.CALL_CAP_EXEMPT || '').split(',').includes(ref); // test refs, e.g. Om's own profile
  if (prof.calls >= MAX_CALLS && !exempt) return Response.json({ error: 'This seeker already had 3 calls' }, { status: 429 });
  let user_data, jobs = null;
  if (prof.found && prof.slots.role) {
    user_data = callData(prof, 'phone');
    if (!prof.slots.job1) user_data.opener = `I am calling back about ${prof.slots.role} jobs.`; // known from an earlier call, no post
    user_data.jobs_line = (await withJobLines(prof)) || user_data.jobs_line; // research before the call: what each job looks like
  } else {
    const found = await whoIs({ phone, linkedin, x: x.replace(/^@/, '') });
    const hint = { ...found, name: about.name || found.name, role: about.role || '', city: about.city || found.city || '' }; // the note wins over the lookup
    user_data = newCallData(ref, hint);
    if (hint.role) { const fj = await findJobs(hint.role, hint.city).catch(() => ({})); user_data.jobs_line = fj.say || ''; jobs = fj.jobs; } // ready before the call // unknown seeker: the agent confirms who it is speaking to first
  }
  const body = { agent_id: AGENT, recipient_phone_number: phone, user_data };
  if (process.env.BOLNA_FROM_NUMBER) body.from_phone_number = process.env.BOLNA_FROM_NUMBER;
  const r = await fetch(`${API}/call`, { method: 'POST', headers: { Authorization: `Bearer ${process.env.BOLNA_API_KEY}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) return Response.json({ error: j.message || j.detail || `Bolna refused the call (${r.status})` }, { status: r.status });
  await saveFact(ref, 'call_placed', 'phone', 'desk').catch(() => {});
  await saveCallJobs(ref, jobs);
  return Response.json({ status: j.status, execution_id: j.execution_id, ref, known: user_data.known });
}

export async function GET(req) {
  const no = deny(req); if (no) return no;
  const sp = new URL(req.url).searchParams, fref = sp.get('ref') || '';
  if (fref) {
    if (!REF.test(fref)) return Response.json({ error: 'ref must be the draft number' }, { status: 400 });
    const prof = await getProfile(fref);
    const cid = sp.get('id') || ''; // this call's execution id: an earlier call's facts must not answer for it
    if (!prof.found || !prof.facts?.call_done || (cid && prof.facts.call_done !== cid)) return Response.json({ ready: false }, { headers: { 'cache-control': 'no-store' } });
    return Response.json({ ready: true, text: await followUp(prof) }, { headers: { 'cache-control': 'no-store' } });
  }
  const id = sp.get('id') || '';
  if (!/^[0-9a-f-]{36}$/i.test(id)) return Response.json({ error: 'id must be the call execution id' }, { status: 400 });
  const r = await fetch(`${API}/executions/${id}`, { headers: { Authorization: `Bearer ${process.env.BOLNA_API_KEY}` } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) return Response.json({ error: `Status not available (${r.status})` }, { status: r.status });
  return Response.json({ status: j.status, secs: j.conversation_duration ?? null, ended: j.termination_reason || null }, { headers: { 'cache-control': 'no-store' } });
}

export async function PUT(req) {
  const no = deny(req); if (no) return no;
  const ref = String((await req.json().catch(() => ({}))).ref || '');
  if (!REF.test(ref)) return Response.json({ error: 'ref must be the draft number' }, { status: 400 });
  await saveFact(ref, 'followup_sent', 'whatsapp', 'desk');
  return Response.json({ ok: true });
}
