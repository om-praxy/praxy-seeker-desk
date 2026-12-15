import { runAgent } from '@/lib/agent';

export const maxDuration = 120;

// POST {post?, url?} → NDJSON stream, one line per pipeline step.
export async function POST(req) {
  const input = await req.json();
  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(c) {
      for await (const ev of runAgent(input)) c.enqueue(enc.encode(JSON.stringify(ev) + '\n'));
      c.close();
    },
  });
  return new Response(stream, { headers: { 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-store' } });
}
