import Call from "./call";
import { callData, connected, getProfile } from "@/lib/memory";

// The page a seeker opens from the DM. ?c= carries the draft number plus display facts from their own post; the call
// itself takes only the draft number and reads everything else from seeker memory. It starts only on a button press.
export const metadata = { title: "Talk to Praxy", description: "A 2-minute call with Praxy's AI assistant about your job search.", robots: { index: false } };

function read(c) {
  try {
    const x = JSON.parse(Buffer.from(String(c || ""), "base64url").toString("utf8"));
    const s = (v, n) => String(v || "").slice(0, n);
    return { ref: /^\d{6,16}$/.test(x.r) ? x.r : "", name: s(x.n, 40), roles: s(x.ro, 80), city: s(x.ci, 40), jobs: (Array.isArray(x.j) ? x.j : []).slice(0, 3).map(([t, o]) => [s(t, 80), s(o, 60)]) };
  } catch { return { ref: "", name: "", roles: "", city: "", jobs: [] }; }
}

export default async function Page({ searchParams }) {
  const { c, ref } = await searchParams;
  const ctx = read(c);
  if (!ctx.ref && /^\d{6,16}$/.test(ref || "")) ctx.ref = ref; // /call?ref=<draft> works too
  // Memory wins over the link: the page needs only the draft number.
  const prof = ctx.ref && connected() ? await getProfile(ctx.ref).catch(() => null) : null;
  if (prof?.found) {
    const d = callData(prof);
    Object.assign(ctx, { name: d.name === "there" ? "" : d.name, city: prof.slots.city, jobs: [[d.job1, d.org1], [d.job2, d.org2], [d.job3, d.org3]].filter(([t]) => t) });
  }
  return <Call ctx={ctx} />;
}
