// Text → MP3 in the Praxy voice, for the DM's voice note. Links are swapped for "the link below".
// Needs ELEVENLABS_API_KEY (added by the owner in Vercel); without it, says so with 409 like the connectors.
import { VOICE_ID } from '@/lib/voice';

export const dynamic = 'force-dynamic';
let recent = []; // shortcut: per-instance cap, not global; enough to stop one page looping on paid audio

export async function POST(req) {
  const key = process.env.ELEVENLABS_API_KEY;
  if (!key) return Response.json({ error: "Voice isn't connected yet: add ELEVENLABS_API_KEY in Vercel (see Connectors)" }, { status: 409 });
  const { text = '' } = await req.json().catch(() => ({}));
  const spoken = text.replace(/https?:\/\/\S+/g, 'the link below').replace(/\s+\n/g, '\n').trim();
  if (!spoken || spoken.length > 900) return Response.json({ error: 'Send the DM text, up to 900 characters' }, { status: 400 });
  const now = Date.now(); recent = recent.filter((t) => now - t < 600_000);
  if (recent.length >= 30) return Response.json({ error: 'At most 30 voice notes every 10 minutes' }, { status: 429 });
  recent.push(now);
  const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${VOICE_ID}?output_format=mp3_44100_64`, {
    method: 'POST', headers: { 'xi-api-key': key, 'content-type': 'application/json', accept: 'audio/mpeg' },
    body: JSON.stringify({ text: spoken, model_id: 'eleven_flash_v2_5', voice_settings: { stability: 0.5, similarity_boost: 0.8 } }),
  });
  if (!r.ok) return Response.json({ error: `Voice provider said ${r.status}` }, { status: 502 });
  return new Response(r.body, { headers: { 'content-type': 'audio/mpeg', 'cache-control': 'no-store' } });
}
