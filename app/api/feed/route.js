// Live trigger feed: public job-seeker posts by platform and intent, through official read APIs only
// (HN via Algolia, Bluesky via api.bsky.app: no key; X recent search and Instagram hashtag search:
// the owner's keys in Vercel env, see /connectors). No scraping. LinkedIn has no search API: paste.
// Each call returns the next batch the browser hasn't seen (?exclude=id,...), so nothing repeats.
const INDIA = /\b(india|indian|bengaluru|bangalore|mumbai|pune|hyderabad|chennai|delhi|ncr|gurgaon|gurugram|noida|kolkata|ahmedabad|kochi|jaipur|indore|chandigarh|coimbatore|lpa|₹)\b/i;
const strip = s => (s || '').replace(/<p>/g, '\n').replace(/<[^>]+>/g, ' ').replace(/&#x2F;/g, '/').replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&gt;/g, '>').replace(/&lt;/g, '<').replace(/[ \t]+/g, ' ').trim();
const BATCH = 12;

// Intent → Bluesky phrases (each searched, results merged) and words that pick that intent out of
// HN's "Who wants to be hired" threads, where every top-level comment is a real seeker.
const INTENTS = {
  looking: { label: 'Looking for work', bsky: ['looking for job', 'open to work', 'hire me', 'job hunting'], ig: ['opentowork', 'jobsearch'], words: null },
  laid_off: { label: 'Laid off', bsky: ['laid off', 'layoff'], ig: ['laidoff', 'layoffs'], words: /laid ?off|layoff|let go|lost my job|redundan/i },
  fresher: { label: 'Fresher / first job', bsky: ['first job', 'fresher job', 'internship'], ig: ['fresherjobs', 'freshers'], words: /fresher|new grad|recent grad|graduat|final.year|internship|intern\b|entry.level|0-1 years?|junior/i },
  switch: { label: 'Career switch', bsky: ['career change', 'career switch'], ig: ['careerchange', 'careerswitch'], words: /career ?(switch|change|transition)|transition(ing)? (in)?to|switch(ing)? (careers|to|into)|pivot(ing)? (to|into)|bootcamp/i },
};
const LOOKING = /looking for (a )?(new )?(job|work|role|opportunit)|open ?to ?work|hire me|job.?hunt|job ?search|seeking (a )?(job|role|opportunit)|available for (work|hire)|need a job/i;
const SEEKER = /\b(i'?m|i am|i have|my|me|hire me|my resume|my cv)\b/i;

const cache = new Map(); // key → { at, items }, 10 min
const hit = async (key, load) => {
  const c = cache.get(key);
  if (c && Date.now() - c.at < 6e5) return c.items;
  const items = await load();
  cache.set(key, { at: Date.now(), items });
  return items;
};
const json = async (u, headers = {}) => { const r = await fetch(u, { signal: AbortSignal.timeout(8000), headers: { 'user-agent': 'praxy-seeker-desk/1.0', ...headers } }); if (!r.ok) throw new Error(`${new URL(u).host} answered ${r.status}`); return r.json(); };
const need = (name, ...keys) => { const miss = keys.filter(k => !process.env[k]); if (miss.length) throw Object.assign(new Error(`${name} isn't connected yet: add ${miss.join(' and ')} in Vercel (see Connectors)`), { status: 409 }); };

async function hnThreads() { // monthly "Who wants to be hired": every top-level comment is a seeker
  const s = await json('https://hn.algolia.com/api/v1/search_by_date?tags=story,author_whoishiring&query=%22wants%20to%20be%20hired%22&hitsPerPage=3');
  const out = [];
  for (const story of s.hits) {
    const c = await json(`https://hn.algolia.com/api/v1/search_by_date?tags=comment,story_${story.objectID}&hitsPerPage=1000`);
    for (const h of c.hits) if (h.parent_id == story.objectID) out.push({ id: 'hn:' + h.objectID, author: h.author, at: h.created_at, url: `https://news.ycombinator.com/item?id=${h.objectID}`, text: strip(h.comment_text), seeker: true });
  }
  return out;
}
async function bsky(phrases, india) {
  const out = [];
  for (const q of phrases) {
    const d = await json(`https://api.bsky.app/xrpc/app.bsky.feed.searchPosts?sort=latest&limit=100&q=${encodeURIComponent(q + (india ? ' India' : ''))}`);
    for (const p of d.posts) out.push({ id: 'bsky:' + p.uri.split('/').pop(), author: p.author.handle, at: p.record.createdAt, url: `https://bsky.app/profile/${p.author.handle}/post/${p.uri.split('/').pop()}`, text: (p.record.text || '').trim() });
  }
  return out;
}

// X API v2 recent search (last 7 days), billed per post read: 25 a search, cached 10 min.
const CITIES = '(India OR Bengaluru OR Bangalore OR Mumbai OR Pune OR Hyderabad OR Delhi OR Chennai OR Gurgaon OR Noida)';
async function xSearch(phrases, india) {
  need('X', 'X_BEARER_TOKEN');
  const query = `(${phrases.map(p => `"${p}"`).join(' OR ')})${india ? ' ' + CITIES : ''} -is:retweet -is:reply lang:en`;
  const d = await json(`https://api.x.com/2/tweets/search/recent?max_results=25&tweet.fields=created_at,author_id&expansions=author_id&user.fields=username&query=${encodeURIComponent(query)}`,
    { authorization: `Bearer ${process.env.X_BEARER_TOKEN}` });
  const users = Object.fromEntries((d.includes?.users || []).map(u => [u.id, u.username]));
  return (d.data || []).map(t => ({ id: 'x:' + t.id, author: users[t.author_id] || t.author_id, at: t.created_at, url: `https://x.com/${users[t.author_id] || 'i'}/status/${t.id}`, text: (t.text || '').trim() }));
}

// Instagram Graph API hashtag search (needs Instagram Public Content Access). 30 unique hashtags a week
// per account, so hashtag ids are cached; recent_media has no username, only the permalink.
const IG = 'https://graph.facebook.com/v22.0';
const tagIds = new Map();
async function igSearch(tags) {
  need('Instagram', 'INSTAGRAM_ACCESS_TOKEN', 'INSTAGRAM_USER_ID');
  const auth = `user_id=${process.env.INSTAGRAM_USER_ID}&access_token=${process.env.INSTAGRAM_ACCESS_TOKEN}`;
  const out = [];
  for (const tag of tags) {
    let id = tagIds.get(tag);
    if (!id) { id = (await json(`${IG}/ig_hashtag_search?q=${encodeURIComponent(tag)}&${auth}`)).data?.[0]?.id; if (id) tagIds.set(tag, id); }
    if (!id) continue;
    const d = await json(`${IG}/${id}/recent_media?fields=id,caption,permalink,timestamp&limit=50&${auth}`);
    for (const m of d.data || []) out.push({ id: 'ig:' + m.id, author: 'Instagram post', at: m.timestamp, url: m.permalink, text: (m.caption || '').trim() });
  }
  return out;
}

const PLATFORMS = ['hn', 'bluesky', 'x', 'instagram'];
export const dynamic = 'force-dynamic';

export async function GET(req) {
  const sp = new URL(req.url).searchParams;
  const platform = PLATFORMS.includes(sp.get('platform')) ? sp.get('platform') : 'hn';
  const intent = INTENTS[sp.get('intent')] ? sp.get('intent') : 'looking';
  const custom = (sp.get('q') || '').trim().slice(0, 80);
  const india = sp.get('india') !== '0';
  const exclude = new Set((sp.get('exclude') || '').split(',').filter(Boolean));
  try {
    const I = INTENTS[intent], q = custom || I.label;
    const words = custom ? custom.toLowerCase().split(/\s+/).filter(Boolean) : null;
    const key = [platform, custom ? 'q:' + custom.toLowerCase() : intent, india].join('|');
    const all = await hit(key, async () => {
      const raw = platform === 'bluesky' ? await bsky(custom ? [custom] : I.bsky, india)
        : platform === 'x' ? await xSearch(custom ? [custom] : I.bsky, india)
        : platform === 'instagram' ? await igSearch(custom ? [custom.toLowerCase().replace(/[^a-z0-9]/g, '')] : I.ig)
        : await hnThreads();
      const seen = new Set();
      return raw
        .filter(x => x.text.length >= 60 && !seen.has(x.id) && seen.add(x.id))
        .filter(x => !india || platform === 'x' || INDIA.test(x.text)) // X already filters by city in the query
        .filter(x => words ? words.every(w => x.text.toLowerCase().includes(w)) : platform === 'hn' ? !I.words || I.words.test(x.text) : (I.words || LOOKING).test(x.text) && SEEKER.test(x.text))
        .map(x => ({ ...x, platform, text: x.text.replace(/\S+@\S+\.\S+/g, '[email hidden]') }))
        .sort((a, b) => (b.at > a.at ? 1 : -1));
    });
    const fresh = all.filter(x => !exclude.has(x.id));
    return Response.json({ platform, intent, query: q, india, total: all.length, remaining: Math.max(0, fresh.length - BATCH), items: fresh.slice(0, BATCH) }, { headers: { 'cache-control': 'no-store' } });
  } catch (e) {
    return Response.json({ items: [], error: e.message }, { status: e.status || 502 });
  }
}
