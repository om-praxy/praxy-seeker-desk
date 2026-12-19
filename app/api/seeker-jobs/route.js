import { timingSafeEqual } from 'node:crypto';
import { findJobs } from '@/lib/agent';

// The call agent's find_jobs tool: POST {role, city?} → fresh jobs plus a line ready to speak.
// Needs `Authorization: Bearer <SEEKER_TOOLS_SECRET>`. Saving the change is done after the call (call-webhook).
export const dynamic = 'force-dynamic';

export async function POST(req) {
  const secret = process.env.SEEKER_TOOLS_SECRET || '';
  const got = Buffer.from((req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '')), want = Buffer.from(secret);
  if (!secret || got.length !== want.length || !timingSafeEqual(got, want)) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const b = await req.json().catch(() => ({}));
  const role = String(b.role || '').trim().slice(0, 80), city = String(b.city || '').trim().slice(0, 60);
  if (!role) return Response.json({ error: 'role is required' }, { status: 400 });
  return Response.json(await findJobs(role, city), { headers: { 'cache-control': 'no-store' } });
}
