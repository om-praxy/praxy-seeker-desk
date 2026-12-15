// Did this seeker start a voice call? Looks through the call agent's recent conversations for the draft's
// ref (sent as the call's user_id and as a dynamic variable). Needs ELEVENLABS_API_KEY and ELEVENLABS_AGENT_ID.
export const dynamic = 'force-dynamic';
const API = 'https://api.elevenlabs.io/v1/convai/conversations';

export async function GET(req) {
  const key = process.env.ELEVENLABS_API_KEY, agent = process.env.ELEVENLABS_AGENT_ID;
  if (!key || !agent) return Response.json({ supported: false, note: "Voice calls aren't connected yet: add ELEVENLABS_API_KEY and ELEVENLABS_AGENT_ID in Vercel" }, { status: 409 });
  const ref = new URL(req.url).searchParams.get('ref') || '';
  if (!/^\d{6,16}$/.test(ref)) return Response.json({ error: 'ref must be the draft number' }, { status: 400 });
  const h = { headers: { 'xi-api-key': key } };
  const list = await fetch(`${API}?agent_id=${agent}&page_size=30`, h).then((r) => r.ok ? r.json() : Promise.reject(new Error(`list ${r.status}`)));
  const convs = list.conversations || [];
  // The list row may carry user_id; when it doesn't, read details for the newest 15 only (bounded, sequential).
  let hit = convs.find((c) => String(c.user_id || '') === ref);
  for (const c of hit ? [] : convs.slice(0, 15)) {
    const d = await fetch(`${API}/${c.conversation_id}`, h).then((r) => r.ok ? r.json() : null);
    const vars = d?.conversation_initiation_client_data?.dynamic_variables || {};
    if (String(d?.user_id || vars.ref || '') === ref) { hit = { ...c, ...d }; break; }
  }
  if (!hit) return Response.json({ supported: true, called: false });
  return Response.json({ supported: true, called: true, at: new Date((hit.start_time_unix_secs || 0) * 1000).toISOString(), secs: hit.call_duration_secs ?? hit.metadata?.call_duration_secs ?? null, status: hit.status });
}
