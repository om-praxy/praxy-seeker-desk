import { REF, connected, getProfile } from '@/lib/memory';

// Did this seeker have a voice call? The Bolna call agent saves an `outcome` fact to seeker memory at the end of
// every call (completed, busy, opt_out…), so memory answers this without asking the voice platform.
export const dynamic = 'force-dynamic';

export async function GET(req) {
  if (!connected()) return Response.json({ supported: false, note: "Voice calls aren't connected yet: add DATABASE_URL in Vercel" }, { status: 409 });
  const ref = new URL(req.url).searchParams.get('ref') || '';
  if (!REF.test(ref)) return Response.json({ error: 'ref must be the draft number' }, { status: 400 });
  const p = await getProfile(ref);
  if (!p.found || !p.calls) return Response.json({ supported: true, called: false });
  return Response.json({ supported: true, called: true, calls: p.calls, outcome: p.facts.outcome, at: p.updated_at, secs: null });
}
