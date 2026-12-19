import { timingSafeEqual } from 'node:crypto';
import { findJobs } from '@/lib/agent';
import { saveCallJobs } from '@/lib/memory';

// The call agent's find_jobs tool: POST {new_role, new_city?, ref?} → fresh jobs plus a line ready to speak.
// Needs `Authorization: Bearer <SEEKER_TOOLS_SECRET>`. Saving the change is done after the call (call-webhook).
export const dynamic = 'force-dynamic';

export async function POST(req) {
  const secret = process.env.SEEKER_TOOLS_SECRET || '';
  const got = Buffer.from((req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '')), want = Buffer.from(secret);
  if (!secret || got.length !== want.length || !timingSafeEqual(got, want)) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const b = await req.json().catch(() => ({}));
  // new_role/new_city: Bolna fills params named like call variables (role, city) from the profile, not from the model
  const role = String(b.new_role || b.role || '').trim().slice(0, 80), city = String(b.new_city ?? b.city ?? '').trim().slice(0, 60);
  if (!role) return Response.json({ error: 'role is required' }, { status: 400 });
  const out = await findJobs(role, city);
  await saveCallJobs(b.ref, out.jobs); // ref is filled by Bolna from the call's user_data, so the follow-up lists these jobs
  return Response.json(out, { headers: { 'cache-control': 'no-store' } });
}
