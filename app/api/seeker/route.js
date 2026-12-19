// Seeker memory for the call agents (ElevenLabs server tools, Bolna api_tools). Not for browsers.
// GET  /api/seeker?ref=<draft ref>              → get_seeker_profile
// POST /api/seeker {ref, key, value, source?}  → save_seeker_fact
// Both need `Authorization: Bearer <SEEKER_TOOLS_SECRET>`; with no secret set the route stays closed.
import { timingSafeEqual } from 'node:crypto';
import { REF, checkFact, connected, getProfile, saveFact } from '@/lib/memory';

export const dynamic = 'force-dynamic';

function denied(req) {
  const secret = process.env.SEEKER_TOOLS_SECRET || '';
  if (!secret || !connected()) return Response.json({ error: 'Seeker memory is not connected: set SEEKER_TOOLS_SECRET and DATABASE_URL' }, { status: 503 });
  const got = Buffer.from((req.headers.get('authorization') || '').replace(/^Bearer\s+/i, ''));
  const want = Buffer.from(secret);
  if (got.length !== want.length || !timingSafeEqual(got, want)) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  return null;
}

export async function GET(req) {
  const no = denied(req); if (no) return no;
  const ref = new URL(req.url).searchParams.get('ref') || '';
  if (!REF.test(ref)) return Response.json({ error: 'ref must be the draft number' }, { status: 400 });
  return Response.json(await getProfile(ref), { headers: { 'cache-control': 'no-store' } });
}

export async function POST(req) {
  const no = denied(req); if (no) return no;
  let b; try { b = await req.json(); } catch { return Response.json({ error: 'Send JSON: {ref, key, value}' }, { status: 400 }); }
  const ref = String(b?.ref || '');
  if (!REF.test(ref)) return Response.json({ error: 'ref must be the draft number' }, { status: 400 });
  const bad = checkFact(b.key, b.value);
  if (bad) return Response.json({ error: bad }, { status: 400 });
  const source = /^[a-z_]{1,20}$/.test(b.source || '') ? b.source : 'call';
  await saveFact(ref, b.key, b.value, source);
  return Response.json({ ok: true, ref, key: b.key, saved_at: new Date().toISOString() });
}
