// Which social connectors are configured. Returns booleans only, never a key.
export const dynamic = 'force-dynamic';
const has = (...k) => k.every(x => !!process.env[x]);
export function GET() {
  return Response.json({
    hn: true,
    bluesky: true,
    reddit: has('REDDIT_CLIENT_ID', 'REDDIT_CLIENT_SECRET'),
    x: has('X_BEARER_TOKEN'),
    linkedin: has('LINKEDIN_ACCESS_TOKEN'),
    instagram: has('INSTAGRAM_ACCESS_TOKEN', 'INSTAGRAM_USER_ID'),
    leadocean: has('LEADOCEAN_API_KEY'),
    gemini: has('GOOGLE_GENERATIVE_AI_API_KEY'),
  }, { headers: { 'cache-control': 'no-store' } });
}
