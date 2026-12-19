// End-to-end check of seeker memory: seeds a draft profile the way runAgent does, then drives the
// call agents' routes over HTTP. Writes test rows under a fresh ref (no real seeker data).
// Usage: node --env-file=.env.local scripts/memory-check.mjs [base URL, default http://127.0.0.1:8791]
import assert from 'node:assert/strict';
import { saveDraft } from '../lib/memory.js';

const base = (process.argv[2] || 'http://127.0.0.1:8791').replace(/\/$/, '');
const secret = process.env.SEEKER_TOOLS_SECRET;
assert.ok(secret && process.env.DATABASE_URL, 'set SEEKER_TOOLS_SECRET and DATABASE_URL');
const ref = String(Date.now());
const auth = { authorization: `Bearer ${secret}`, 'content-type': 'application/json' };
const get = (h = auth, r = ref) => fetch(`${base}/api/seeker?ref=${r}`, { headers: h, cache: 'no-store' });
const post = (body, h = auth) => fetch(`${base}/api/seeker`, { method: 'POST', headers: h, body: JSON.stringify(body) });
const ok = (name) => console.log('pass ·', name);

// Closed to anyone without the secret
assert.equal((await get({})).status, 401); ok('no token → 401');
assert.equal((await get({ authorization: 'Bearer nope' })).status, 401); ok('wrong token → 401');
assert.equal((await get(auth, 'abc')).status, 400); ok('bad ref → 400');
assert.equal((await get(auth, '123456')).status, 200); assert.equal((await (await get(auth, '123456')).json()).found, false); ok('unknown ref → found:false');

// The draft writes the profile (same call runAgent makes)
assert.equal(await saveDraft(ref, {
  profile: { handle: 'riya_test', headline: 'Data analyst, 4 yrs', target_roles: ['Data Analyst'], seniority: 'mid', years: 4, cities: ['Pune'], remote_ok: true, urgency: 'high', pain: 'no callbacks', skills: ['SQL', 'Power BI'], platform: 'linkedin' },
  fit: { score: 82, tier: 'Hot' }, source: 'https://example.com/post/1',
  picks: [{ k: 'j1', t: 'Data Analyst', o: 'Razorpay', c: 'Pune', url: 'https://praxy.me/jobs/a', why: 'SQL heavy fintech work' }, { k: 'j2', t: 'Product Analyst', o: 'Swiggy' }, { k: 'j3', t: 'BI Analyst', o: 'Groww' }],
}), true); ok('saveDraft stores the profile');

let p = await (await get()).json();
assert.equal(p.found, true); assert.equal(p.slots.role, 'Data Analyst'); assert.equal(p.slots.city, 'Pune');
assert.equal(p.slots.job1, 'Data Analyst'); assert.equal(p.slots.org3, 'Groww'); assert.equal(p.profile.jobs.length, 3); assert.equal(p.calls, 0);
ok('get_seeker_profile returns profile, 3 jobs and filled slots');

// Facts said on the call
for (const [key, value, code] of [['shoe_size', '9', 400], ['notes', 'call me on 98765 43210', 400], ['notes', 'mail riya@example.com', 400], ['liked_job', '', 400]])
  assert.equal((await post({ ref, key, value })).status, code);
ok('unknown key, phone, email, empty value → 400');
for (const [key, value] of [['city_change', 'Bengaluru'], ['liked_job', 'Data Analyst at Razorpay'], ['parked_questions', 'What is the salary?'], ['parked_questions', 'Is it hybrid?'], ['resume_consent', 'yes'], ['outcome', 'completed']])
  assert.equal((await post({ ref, key, value })).status, 200);
ok('save_seeker_fact saves 6 facts');

// Read back from a separate request: latest wins, append keys keep history, calls counted
p = await (await get()).json();
assert.equal(p.slots.city, 'Bengaluru'); assert.equal(p.slots.liked_job, 'Data Analyst at Razorpay');
assert.deepEqual(p.parked_questions, ['What is the salary?', 'Is it hybrid?']); assert.equal(p.facts.resume_consent, 'yes'); assert.equal(p.calls, 1);
ok('second request sees the facts: city updated, 2 parked questions, 1 call');
console.log(`all checks passed · ref ${ref} · ${base}`);
