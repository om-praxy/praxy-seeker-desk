// Reply checker: reads replies under the comment we posted, through public read APIs only.
// HN (Algolia items API) and Bluesky (public AppView) need no key; X uses the owner's X_BEARER_TOKEN.
// Instagram and LinkedIn give no API access to comments on other people's posts: marked by hand.
const strip = s => (s || '').replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const json = async (u, headers = {}) => { const r = await fetch(u, { signal: AbortSignal.timeout(8000), headers }); if (!r.ok) throw new Error(`${new URL(u).host} answered ${r.status}`); return r.json(); };

export const dynamic = 'force-dynamic';

export async function GET(req) {
  const sp = new URL(req.url).searchParams;
  const url = sp.get('url') || '', seeker = (sp.get('seeker') || '').toLowerCase().replace(/^@/, '');
  try {
    let replies;
    const hn = url.match(/news\.ycombinator\.com\/item\?id=(\d+)/);
    const bs = url.match(/bsky\.app\/profile\/([^/]+)\/post\/([\w]+)/);
    const xs = url.match(/(?:x|twitter)\.com\/[^/]+\/status\/(\d+)/);
    if (hn) {
      const d = await json(`https://hn.algolia.com/api/v1/items/${hn[1]}`);
      replies = (d.children || []).map(c => ({ author: c.author, at: c.created_at, text: strip(c.text).slice(0, 280) }));
    } else if (bs) {
      const did = bs[1].startsWith('did:') ? bs[1] : (await json(`https://api.bsky.app/xrpc/com.atproto.identity.resolveHandle?handle=${bs[1]}`)).did;
      const d = await json(`https://api.bsky.app/xrpc/app.bsky.feed.getPostThread?depth=1&uri=${encodeURIComponent(`at://${did}/app.bsky.feed.post/${bs[2]}`)}`);
      replies = (d.thread.replies || []).map(r => ({ author: r.post.author.handle, at: r.post.record.createdAt, text: (r.post.record.text || '').slice(0, 280) }));
    } else if (xs && process.env.X_BEARER_TOKEN) { // direct replies to our reply (recent search: last 7 days)
      const d = await json(`https://api.x.com/2/tweets/search/recent?max_results=25&tweet.fields=created_at,author_id&expansions=author_id&user.fields=username&query=${encodeURIComponent('in_reply_to_tweet_id:' + xs[1])}`,
        { authorization: `Bearer ${process.env.X_BEARER_TOKEN}` });
      const users = Object.fromEntries((d.includes?.users || []).map(u => [u.id, u.username]));
      replies = (d.data || []).map(t => ({ author: users[t.author_id] || '', at: t.created_at, text: (t.text || '').slice(0, 280) }));
    } else {
      return Response.json({ supported: false, note: xs ? 'Connect X (X_BEARER_TOKEN) to auto-check replies there; mark by hand until then.' : 'Instagram and LinkedIn APIs give no access to replies on other people\'s posts: mark replies by hand.' });
    }
    const theirs = seeker ? replies.filter(r => (r.author || '').toLowerCase().replace(/\.bsky\.social$/, '') === seeker.replace(/\.bsky\.social$/, '')) : [];
    return Response.json({ supported: true, count: replies.length, from_seeker: theirs.length, replies: replies.slice(0, 10) }, { headers: { 'cache-control': 'no-store' } });
  } catch (e) {
    return Response.json({ supported: true, error: e.message }, { status: 502 });
  }
}
