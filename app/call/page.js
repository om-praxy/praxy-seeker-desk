import Call from "./call";

// The page a seeker opens from the DM. ?c= carries the draft number, their handle, role, city and the 3 roles
// (public facts from their own post). The call itself starts only when they press the button.
export const metadata = { title: "Talk to Praxy", description: "A 3-minute call with Praxy's AI assistant about your job search.", robots: { index: false } };

function read(c) {
  try {
    const x = JSON.parse(Buffer.from(String(c || ""), "base64url").toString("utf8"));
    const s = (v, n) => String(v || "").slice(0, n);
    return { ref: /^\d{6,16}$/.test(x.r) ? x.r : "", name: s(x.n, 40), roles: s(x.ro, 80), city: s(x.ci, 40), jobs: (Array.isArray(x.j) ? x.j : []).slice(0, 3).map(([t, o]) => [s(t, 80), s(o, 60)]) };
  } catch { return { ref: "", name: "", roles: "", city: "", jobs: [] }; }
}

export default async function Page({ searchParams }) {
  const { c } = await searchParams;
  return <Call agentId={process.env.ELEVENLABS_AGENT_ID || ""} ctx={read(c)} />;
}
