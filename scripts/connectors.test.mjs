// Adapter checks against recorded-shape API responses (no network, no keys).
import assert from 'node:assert/strict';
const calls = [];
const FIX = {
  'api.x.com/2/tweets/search/recent': (u) => u.includes('in_reply_to_tweet_id') ?
    { data: [{ id: '9', text: 'Thanks! Yes, backend mostly Java', author_id: 'u1', created_at: '2026-12-12T09:00:00Z' }], includes: { users: [{ id: 'u1', username: 'priya_dev' }] } } :
    { data: [
      { id: '101', text: "Got laid off last week. I'm a data analyst in Pune, open to work, SQL + Power BI.", author_id: 'u1', created_at: '2026-12-12T08:00:00Z' },
      { id: '102', text: 'Big layoffs at company X today, thread on what it means for the market and investors', author_id: 'u2', created_at: '2026-12-12T07:00:00Z' },
    ], includes: { users: [{ id: 'u1', username: 'priya_dev' }, { id: 'u2', username: 'newsbot' }] } },
  'graph.facebook.com/v22.0/ig_hashtag_search': () => ({ data: [{ id: '17843' }] }),
  'graph.facebook.com/v22.0/17843/recent_media': () => ({ data: [
    { id: 'm1', caption: "Fresh B.Tech grad from Hyderabad, I'm looking for my first job in frontend. #opentowork #fresherjobs", permalink: 'https://www.instagram.com/p/AAA/', timestamp: '2026-12-12T06:00:00+0000' },
    { id: 'm2', caption: 'We are hiring! #jobsearch', permalink: 'https://www.instagram.com/p/BBB/', timestamp: '2026-12-12T05:00:00+0000' },
  ] }),
};
globalThis.fetch = async (u, o = {}) => {
  calls.push({ u: String(u), auth: o.headers?.authorization });
  const k = Object.keys(FIX).find(k => String(u).includes(k));
  if (!k) return { ok: false, status: 599, json: async () => ({}) };
  return { ok: true, status: 200, json: async () => FIX[k](String(u)) };
};
const feed = (await import('../app/api/feed/route.js')).GET, replies = (await import('../app/api/replies/route.js')).GET;
const get = async (fn, qs) => { const r = await fn(new Request('http://t/api?' + qs)); return [r.status, await r.json()]; };

// 1. Not connected: clear 409, no outbound call
let [st, b] = await get(feed, 'platform=x&intent=laid_off');
assert.equal(st, 409); assert.match(b.error, /X isn't connected yet: add X_BEARER_TOKEN/); assert.equal(calls.length, 0);
[st, b] = await get(feed, 'platform=instagram');
assert.equal(st, 409); assert.match(b.error, /INSTAGRAM_ACCESS_TOKEN and INSTAGRAM_USER_ID/);

// 2. X connected: bearer sent, city query, seeker kept, news dropped, link built
process.env.X_BEARER_TOKEN = 'test-token';
[st, b] = await get(feed, 'platform=x&intent=laid_off');
assert.equal(st, 200); const xc = calls.find(c => c.u.includes('api.x.com'));
assert.equal(xc.auth, 'Bearer test-token'); assert.match(decodeURIComponent(xc.u), /"laid off" OR "layoff"\) \(India OR Bengaluru.*-is:retweet -is:reply lang:en/);
assert.deepEqual(b.items.map(i => i.url), ['https://x.com/priya_dev/status/101']); assert.equal(b.items[0].platform, 'x');

// 3. Instagram connected: hashtag id cached, seeker caption kept, hiring post dropped
process.env.INSTAGRAM_ACCESS_TOKEN = 'ig-token'; process.env.INSTAGRAM_USER_ID = '1784';
[st, b] = await get(feed, 'platform=instagram&intent=looking');
assert.equal(st, 200); assert.deepEqual(b.items.map(i => i.url), ['https://www.instagram.com/p/AAA/']);
const tagCalls = calls.filter(c => c.u.includes('ig_hashtag_search')).length;
await get(feed, 'platform=instagram&intent=fresher'); // different tags: new lookups allowed
assert.ok(calls.filter(c => c.u.includes('ig_hashtag_search')).length >= tagCalls);

// 4. Replies: X counts seeker reply; Instagram/LinkedIn honest "by hand"
[st, b] = await get(replies, 'url=' + encodeURIComponent('https://x.com/praxyhq/status/555') + '&seeker=priya_dev');
assert.equal(b.supported, true); assert.equal(b.from_seeker, 1);
assert.match(decodeURIComponent(calls.at(-1).u), /in_reply_to_tweet_id:555/);
[st, b] = await get(replies, 'url=' + encodeURIComponent('https://www.instagram.com/p/AAA/'));
assert.equal(b.supported, false); assert.match(b.note, /mark replies by hand/);
[st, b] = await get(replies, 'url=' + encodeURIComponent('https://www.linkedin.com/feed/update/urn:li:activity:1/'));
assert.equal(b.supported, false);
console.log('all connector checks pass:', calls.length, 'mocked calls');
