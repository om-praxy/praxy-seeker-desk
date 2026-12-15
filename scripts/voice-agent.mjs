// One-time setup for the voice call at /call: creates (or, with AGENT_ID set, updates) the ElevenLabs
// agent from lib/voice.js, so the call speaks from the same voice file as the reply and the DM.
// Reads ELEVENLABS_API_KEY from the environment and never prints it.
//   node scripts/voice-agent.mjs                    -> creates the agent and prints its id
//   AGENT_ID=agent_x node scripts/voice-agent.mjs   -> updates that agent in place
import { CALL, VOICE_ID } from '../lib/voice.js';

const KEY = process.env.ELEVENLABS_API_KEY;
if (!KEY) throw new Error('Set ELEVENLABS_API_KEY first');
const body = {
  name: 'Praxy Seeker Call',
  conversation_config: {
    agent: {
      first_message: CALL.first_message, language: 'en',
      prompt: { prompt: CALL.prompt, llm: 'gemini-2.5-flash', temperature: 0.4 },
      dynamic_variables: { dynamic_variable_placeholders: { name: 'there', roles: 'a new role', city: 'India', jobs: 'none shared yet', ref: '0' } },
    },
    tts: { voice_id: VOICE_ID, model_id: 'eleven_flash_v2_5' },
    conversation: { max_duration_seconds: 180 },
  },
  // Public agent, but only these sites may start a call, and every call stops at 3 minutes.
  platform_settings: { auth: { enable_auth: false, allowlist: [{ hostname: 'praxy-seeker-agent.vercel.app' }, { hostname: 'localhost' }] } },
};
const id = process.env.AGENT_ID;
const res = await fetch(`https://api.elevenlabs.io/v1/convai/agents/${id || 'create'}`, {
  method: id ? 'PATCH' : 'POST', headers: { 'xi-api-key': KEY, 'content-type': 'application/json' }, body: JSON.stringify(body),
});
const out = await res.json();
if (!res.ok) { console.error(res.status, JSON.stringify(out).slice(0, 800)); process.exit(1); }
console.log('agent_id', out.agent_id || id);
