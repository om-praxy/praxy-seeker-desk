// Seeker memory: what the Desk knows about one seeker, kept on the server and keyed by the draft's ref.
// draft_seeker_reply (runAgent) writes the profile and its 3 jobs; the call agents read it at call start
// (get_seeker_profile) and save what the seeker says (save_seeker_fact). Neon Postgres via DATABASE_URL.
// Facts are append-only rows with a timestamp, so a second call sees everything the first one learned.
import { neon } from '@neondatabase/serverless';

export const REF = /^\d{6,16}$/;
// Keys the call script saves (Seeker Call Workflow/Call Script.md). APPEND keys keep every value, the rest keep the latest.
export const KEYS = new Set(['confirmed_role', 'role_change', 'city_change', 'years', 'notice_period', 'liked_job', 'rejected_jobs', 'reason',
  'resume_consent', 'tailor_target_job', 'interview_target', 'interview_date', 'parked_questions', 'notes', 'language_pref',
  'callback_pref', 'outcome', 'suppressed', 'call_secs', 'call_placed', 'call_done', 'confirmed_name', 'followup_sent', 'call_jobs', 'interview_consent']);
const APPEND = new Set(['parked_questions', 'notes', 'rejected_jobs']);
// Never store contact details or ID numbers said on a call: 10+ digits (phone, Aadhaar, account) or an email address.
const PRIVATE = /\d(?:[\s-]?\d){9,}|[^\s@]+@[^\s@]+\.[a-z]{2,}/i;

let sql, ready;
function db() {
  if (!process.env.DATABASE_URL) return null;
  sql ||= neon(process.env.DATABASE_URL);
  ready ||= (async () => {
    await sql`CREATE TABLE IF NOT EXISTS seeker_profiles (ref TEXT PRIMARY KEY, profile JSONB NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now())`;
    await sql`CREATE TABLE IF NOT EXISTS seeker_facts (id BIGSERIAL PRIMARY KEY, ref TEXT NOT NULL, key TEXT NOT NULL, value TEXT NOT NULL, source TEXT NOT NULL DEFAULT 'call', at TIMESTAMPTZ NOT NULL DEFAULT now())`;
    await sql`CREATE INDEX IF NOT EXISTS seeker_facts_ref_at ON seeker_facts (ref, at)`;
  })().catch((e) => { ready = null; throw e; });
  return ready.then(() => sql);
}
export const connected = () => !!process.env.DATABASE_URL;

// Called by runAgent when a draft is written. Stores only what the public post and the Desk produced.
export async function saveDraft(ref, { profile: p, fit, picks, source }) {
  const q = await db();
  if (!q || !REF.test(String(ref))) return false;
  const profile = {
    name: p.handle && p.handle !== 'the poster' ? p.handle : '', headline: p.headline || '', target_roles: p.target_roles || [],
    seniority: p.seniority || '', years: p.years ?? null, cities: p.cities || [], remote_ok: !!p.remote_ok, urgency: p.urgency || '',
    pain: p.pain || '', skills: (p.skills || []).slice(0, 8), platform: p.platform || '', post_url: source || '',
    fit: fit?.score ?? null, tier: fit?.tier || '',
    jobs: (picks || []).slice(0, 3).map((j) => ({ id: j.k, title: j.t, org: j.o, city: j.c || '', url: j.url, why: j.why || '' })),
  };
  await q`INSERT INTO seeker_profiles (ref, profile) VALUES (${String(ref)}, ${JSON.stringify(profile)})
    ON CONFLICT (ref) DO UPDATE SET profile = EXCLUDED.profile, updated_at = now()`;
  return true;
}

export function checkFact(key, value) {
  if (!KEYS.has(key)) return `key must be one of: ${[...KEYS].join(', ')}`;
  const v = String(value ?? '').trim();
  if (!v || v.length > 500) return 'value must be 1 to 500 characters';
  if (PRIVATE.test(v)) return 'value looks like a phone number, ID number or email address: these are never stored';
  return '';
}

// The jobs a call offered, as [[title, org, city, url]] (job data only), so the follow-up lists exactly what was said.
export const saveCallJobs = (ref, jobs) => REF.test(String(ref)) && jobs?.length ? saveFact(String(ref), 'call_jobs', JSON.stringify(jobs.slice(0, 3).map((j) => [j.title, j.org, j.city || '', j.url || ''])), 'desk').catch(() => {}) : null;

export async function saveFact(ref, key, value, source = 'call') {
  const q = await db();
  await q`INSERT INTO seeker_facts (ref, key, value, source) VALUES (${ref}, ${key}, ${String(value).trim()}, ${source})`;
}

// What the call agent reads at call start: the stored profile, the latest value of each fact, and the
// script's slots already filled, so the agent never asks for something Praxy already knows.
export async function getProfile(ref) {
  const q = await db();
  const [[row], facts] = await Promise.all([
    q`SELECT profile, updated_at FROM seeker_profiles WHERE ref = ${ref}`,
    q`SELECT key, value, at FROM seeker_facts WHERE ref = ${ref} ORDER BY at, id`,
  ]);
  if (!row && !facts.length) return { ref, found: false, note: 'No profile for this ref. Ask only for the role, once.' };
  const p = row?.profile || { jobs: [] }, latest = {}, lists = {};
  for (const f of facts) APPEND.has(f.key) ? (lists[f.key] ||= []).push(f.value) : (latest[f.key] = f.value);
  const role = latest.role_change || latest.confirmed_role || p.target_roles?.[0] || '';
  const city = latest.city_change || p.cities?.[0] || (p.remote_ok ? 'remote' : '');
  const [j1, j2, j3] = p.jobs || [];
  return {
    ref, found: true, profile: p, facts: latest, ...lists,
    // every placed call counts toward the cap, even one the seeker hangs up before an outcome is saved
    calls: Math.max(...['outcome', 'call_placed'].map((k) => facts.filter((f) => f.key === k).length)),
    suppressed: latest.suppressed === 'yes',
    slots: { name: latest.confirmed_name || p.name, role, city, platform: p.platform || 'online', skill: p.skills?.[0] || '',
      job1: j1?.title || '', org1: j1?.org || '', why1: j1?.why || '', job2: j2?.title || '', org2: j2?.org || '', job3: j3?.title || '', org3: j3?.org || '',
      liked_job: latest.liked_job || '' },
    updated_at: [row?.updated_at, facts.at(-1)?.at].filter(Boolean).map(String).sort().at(-1) || null,
  };
}

// Everything a call needs, built on the server from memory: the page sends only the ref, so no value is typed or
// fixed by hand, and a browser can't change what the agent says. channel: 'web' (widget) or 'phone'.
const firstName = (h) => { const w = String(h || '').replace(/^@/, '').replace(/[_.\-\d]+/g, ' ').trim().split(/\s+/)[0] || ''; return w && w[0].toUpperCase() + w.slice(1).toLowerCase(); };
// shortcut: why1 is a grounded 3–6 word reason (city or remote), not the Desk's long sentence; upgrade when jobs carry a short reason.
const shortWhy = (j, city) => (/remote/i.test(j?.city || '') ? 'it is remote' : j?.city && city && j.city.toLowerCase().includes(city.toLowerCase()) ? `it is in ${j.city}` : /remote/i.test(j?.city || '') ? 'it is remote' : 'it matches your search');
const place = (role, city) => !city ? `${role} jobs` : /remote/i.test(city) ? `remote ${role} jobs` : `${role} jobs in ${city}`;
const PLATFORM = { x: 'X', twitter: 'X', linkedin: 'LinkedIn', reddit: 'Reddit', hn: 'Hacker News', hackernews: 'Hacker News', bluesky: 'Bluesky', instagram: 'Instagram', threads: 'Threads', mastodon: 'Mastodon', online: 'social media', other: 'social media', web: 'social media' };
// shortcut: resume on file is always false until the call can read the Praxy account
const resumeLine = (onFile) => onFile
  ? 'We already have your resume. Praxy can change it to match this job. You will see every change before it is saved. Shall we do that?'
  : 'Praxy can change your resume to match this job. You will see every change before it is saved. Can we send you a link to upload it?';
// The jobs walk, spoken as one block, for however many jobs the draft has (1–3), so no slot is ever empty.
// Job titles as a person would say them: "Product Manager - APIs, 4-7 Years - Bangalore" → "Product Manager".
export const spoken = (t = '', org = '') => { // "Growth Manager - Bengaluru" → "Growth Manager"; a one-word head keeps the next part ("Staff, AI PM")
  const [a, b] = t.split(/\s[-–|(]\s?|[:,]|(?<=[a-z])-(?=[A-Z])/).map((x) => x.trim()); // 'Manager-Emerging Tech' splits too
  if (a && b && org && String(org).toLowerCase().includes(a.split(' ')[0].toLowerCase())) return b; // "Amadeus Labs - Senior Data Scientist" at Amadeus → the role
  return (a && !a.includes(' ') && b ? `${a} ${b}` : a) || t;
};
const at = (t, o) => (o ? `${spoken(t, o)} at ${o}` : spoken(t));
function jobsLine(s, why) {
  const js = [[s.job1, s.org1], [s.job2, s.org2], [s.job3, s.org3]].filter(([t]) => t);
  if (js.length === 1) return `I found one job for you. It is ${at(...js[0])}. It fits because ${why}. I will send the job description to your WhatsApp, so you can read it later. Does this one sound good?`;
  const n = js.length === 2 ? 'two' : 'three', ord = ['First', 'Second', 'Third'];
  return `I found ${n} jobs for you. ` + js.map((x, i) => `${ord[i]}, ${at(...x)}.${i === 0 ? ` It fits because ${why}.` : ''}`).join(' ') + ` I will send all ${n} job descriptions to your WhatsApp, so you can read them later. Which one sounds best to you?`;
}
export function callData(prof, channel = 'web') {
  const s = prof.slots, j = prof.profile?.jobs || [];
  return {
    ref: prof.ref, channel, name: firstName(s.name) || 'there', role: s.role || 'not known yet', city: s.city || 'not known yet', skill: s.skill,
    // The opening question uses only what the Desk run found: confirm it, or ask for the role once.
    confirm_line: s.role ? `You want ${place(s.role, s.city)}. Is that correct?` : `What job are you looking for${s.city && !/remote/i.test(s.city) ? ` in ${s.city}` : ''}?`,
    opener: channel === 'phone' ? `I am calling about your post on ${PLATFORM[s.platform?.toLowerCase()] || s.platform}${s.role ? ` about ${s.role} jobs` : ''}.` : 'Thank you for starting this call.',
    resume_line: resumeLine(false),
    job1: s.job1, org1: s.org1, why1: shortWhy(j[0], s.city), job2: s.job2, org2: s.org2, job3: s.job3, org3: s.org3,
    jobs_line: jobsLine(s, shortWhy(j[0], s.city)),
    high_note: `Your ${s.skill ? s.skill + ' ' : ''}experience is a good match for this job.`,
    resume_on_file: 'no', known: 'yes',
  };
}

// A phone call with no saved profile: the agent confirms who it is speaking to (or asks the name), then the role and
// city. hint is a reverse-lookup guess; nothing in it is saved unless the person confirms it.
export function newCallData(ref, hint = {}) {
  const first = firstName(hint.name);
  return {
    ref, channel: 'phone', known: 'no', name: 'there', role: 'not known yet', city: 'not known yet', skill: '',
    opener: 'I am calling because you asked Praxy about jobs.',
    confirm_line: first ? `Before we start, am I speaking with ${first}?` : 'Before we start, may I know your name, please?',
    role_line: hint.role ? `You want ${place(hint.role, hint.city)}. Is that correct?` : hint.title ? `Are you looking for jobs like ${hint.title}${hint.city ? ` in ${hint.city}` : ''}, or something else?${hint.city ? '' : ' And in which city?'}`
      : hint.city ? `What job are you looking for? Is it in ${hint.city}?` : 'What job are you looking for, and in which city?',
    jobs_line: '', resume_line: resumeLine(false), high_note: 'Your experience is a good match for this job.', resume_on_file: 'no',
  };
}

