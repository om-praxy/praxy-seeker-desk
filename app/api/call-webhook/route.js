import { timingSafeEqual } from 'node:crypto';
import { callFacts } from '@/lib/agent';
import { REF, checkFact, connected, getProfile, saveFact } from '@/lib/memory';

// Bolna posts the call here when it ends (agent webhook_url, ?key=SEEKER_TOOLS_SECRET).
// We save what the seeker said as facts, a few seconds after hang-up, so the call never pauses mid-way.
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function POST(req) {
  const want = Buffer.from(process.env.SEEKER_TOOLS_SECRET || ''), got = Buffer.from(new URL(req.url).searchParams.get('key') || '');
  if (!want.length || got.length !== want.length || !timingSafeEqual(got, want)) return Response.json({ error: 'unauthorised' }, { status: 401 });
  if (!connected()) return Response.json({ error: 'memory not connected' }, { status: 503 });
  const x = await req.json().catch(() => ({}));
  const ref = String(x.context_details?.recipient_data?.ref || '');
  if (x.status !== 'completed' || !REF.test(ref)) return Response.json({ ok: true, skipped: x.status || 'no status' }); // Bolna also posts queued/ringing/in-progress
  const prof = await getProfile(ref);
  if (prof.facts?.call_done === x.id) return Response.json({ ok: true, skipped: 'already saved' });
  const saved = [];
  if (x.transcript?.trim()) {
    const f = await callFacts(x.transcript);
    for (const [k, v] of Object.entries(f)) if (v && v !== 'unknown' && !(k === 'suppressed' && v === 'no') && !checkFact(k, v)) { await saveFact(ref, k, v, 'bolna'); saved.push(k); }
  } else await saveFact(ref, 'outcome', 'dropped', 'bolna');
  if (x.conversation_duration) await saveFact(ref, 'call_secs', String(Math.round(x.conversation_duration)), 'bolna');
  await saveFact(ref, 'call_done', x.id, 'bolna');
  return Response.json({ ok: true, ref, saved });
}
