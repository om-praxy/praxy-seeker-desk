import { REF, callData, connected, getProfile, saveFact } from '@/lib/memory';
import { withJobLines } from '@/lib/agent';

// POST /api/call-session  ← the Bolna Web Call SDK (sessionUrl mode) sends {user_data: {ref}}.
// Only the ref is read from the browser. Every call variable comes from seeker memory on the server, then this
// route mints a short-lived, single-use Bolna web-call session with the server-side key.
export const dynamic = 'force-dynamic';
const AGENT = process.env.BOLNA_AGENT_ID || '98fa84f9-b580-485a-a187-08b2bebdd808'; // Praxy · Seeker Call v2 (realtime)
const MAX_CALLS = 3; // per seeker, so a leaked link can't run up spend

export async function POST(req) {
  const key = process.env.BOLNA_API_KEY;
  if (!key || !connected()) return Response.json({ error: 'Live calls are not connected: set BOLNA_API_KEY and DATABASE_URL' }, { status: 503 });
  const b = await req.json().catch(() => ({}));
  const ref = String(b.user_data?.ref ?? b.ref ?? '');
  if (!REF.test(ref)) return Response.json({ error: 'ref must be the draft number' }, { status: 400 });
  const prof = await getProfile(ref);
  if (!prof.found || !prof.slots?.job1) return Response.json({ error: 'This call link has no jobs yet.' }, { status: 404 });
  if (prof.suppressed) return Response.json({ error: 'You asked us not to contact you, so this call is off.' }, { status: 403 });
  if (prof.calls >= MAX_CALLS) return Response.json({ error: 'This link has reached its call limit.' }, { status: 429 });
  const r = await fetch('https://api.bolna.ai/web-call/session', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ agent_id: AGENT, user_data: { ...callData(prof, 'web'), jobs_line: (await withJobLines(prof)) || callData(prof, 'web').jobs_line } }),
  });
  if (r.ok) await saveFact(prof.ref, 'call_placed', 'web', 'widget').catch(() => {});
  return new Response(await r.text(), { status: r.status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
}
