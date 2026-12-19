import { timingSafeEqual } from 'node:crypto';
import { REF, callData, connected, getProfile, newCallData, saveFact } from '@/lib/memory';
import { withJobLines } from '@/lib/agent';

// The Desk's Call step: an operator places a Bolna phone call to a seeker who asked for one (D23: no cold calls).
// POST {ref?, phone, consent} → the agent calls `phone` with this draft's profile, built from memory (channel phone).
// No saved profile (or no ref): a LeadOcean reverse lookup must find the person, or the call is refused (404);
// when it finds them, the agent confirms who it is speaking to before anything else.
// GET ?id=<execution_id>     → the call's live status.
// Operator-only: needs the x-operator-key header. The number goes to Bolna only; it is never stored or logged here.
export const dynamic = 'force-dynamic';
const AGENT = process.env.BOLNA_AGENT_ID || '98fa84f9-b580-485a-a187-08b2bebdd808'; // Praxy · Seeker Call v2 (realtime); v1 graph agent 43144e4a-d306-4340-aeba-0f28309fd809 is the fallback
const API = 'https://api.bolna.ai';
const MAX_CALLS = 3;
const PHONE = /^\+91[6-9]\d{9}$/; // shortcut: Indian mobiles only, widen when calls go outside India

// LeadOcean reverse phone lookup (1 record each). Only a hint for the agent to confirm on the call; never saved.
async function whoIs(phone) {
  const key = process.env.LEADOCEAN_API_KEY; if (!key) return {};
  try {
    const r = await fetch('https://api.leadocean.io/v2/people/reverse', { method: 'POST', headers: { 'x-api-key': key, 'Content-Type': 'application/json' }, body: JSON.stringify({ phone }), signal: AbortSignal.timeout(5000) });
    const d = r.ok ? (await r.json()).data || {} : {};
    return { name: d.full_name || '', title: d.job_title || '' };
  } catch { return {}; }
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
  const ref = String(b.ref || Date.now()), phone = String(b.phone || '').replace(/[\s-]/g, '');
  if (!REF.test(ref)) return Response.json({ error: 'ref must be the draft number' }, { status: 400 });
  if (!PHONE.test(phone)) return Response.json({ error: 'Enter an Indian mobile number as +91 followed by 10 digits' }, { status: 400 });
  if (b.consent !== true) return Response.json({ error: 'Confirm the seeker asked for this call' }, { status: 400 });
  const prof = await getProfile(ref);
  if (prof.suppressed) return Response.json({ error: 'This seeker asked not to be contacted' }, { status: 403 });
  const exempt = (process.env.CALL_CAP_EXEMPT || '').split(',').includes(ref); // test refs, e.g. Om's own profile
  if (prof.calls >= MAX_CALLS && !exempt) return Response.json({ error: 'This seeker already had 3 calls' }, { status: 429 });
  let user_data;
  if (prof.found && prof.slots.role) {
    user_data = callData(prof, 'phone');
    if (!prof.slots.job1) user_data.opener = `I am calling back about ${prof.slots.role} jobs.`; // known from an earlier call, no post
    user_data.jobs_line = (await withJobLines(prof)) || user_data.jobs_line; // research before the call: what each job looks like
  } else {
    const hint = await whoIs(phone); // unknown seeker: call only if the number matches a real person, and confirm it is them
    if (!hint.name) return Response.json({ error: 'We know nothing about this seeker: no saved profile and no match for this number, so the call was not placed' }, { status: 404 });
    user_data = newCallData(ref, hint);
  }
  const body = { agent_id: AGENT, recipient_phone_number: phone, user_data };
  if (process.env.BOLNA_FROM_NUMBER) body.from_phone_number = process.env.BOLNA_FROM_NUMBER;
  const r = await fetch(`${API}/call`, { method: 'POST', headers: { Authorization: `Bearer ${process.env.BOLNA_API_KEY}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) return Response.json({ error: j.message || j.detail || `Bolna refused the call (${r.status})` }, { status: r.status });
  await saveFact(ref, 'call_placed', 'phone', 'desk').catch(() => {});
  return Response.json({ status: j.status, execution_id: j.execution_id, ref, known: user_data.known });
}

export async function GET(req) {
  const no = deny(req); if (no) return no;
  const id = new URL(req.url).searchParams.get('id') || '';
  if (!/^[0-9a-f-]{36}$/i.test(id)) return Response.json({ error: 'id must be the call execution id' }, { status: 400 });
  const r = await fetch(`${API}/executions/${id}`, { headers: { Authorization: `Bearer ${process.env.BOLNA_API_KEY}` } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) return Response.json({ error: `Status not available (${r.status})` }, { status: r.status });
  return Response.json({ status: j.status, secs: j.conversation_duration ?? null, ended: j.termination_reason || null }, { headers: { 'cache-control': 'no-store' } });
}
