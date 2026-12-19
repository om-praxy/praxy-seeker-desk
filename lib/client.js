// Browser-side storage shared by the Desk, Pricing and Settings pages. Everything lives in this browser.
const read = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } };
const write = (key, v) => { try { localStorage.setItem(key, JSON.stringify(v)); } catch {} };

export const box = (key) => ({ get: () => read(key, []), set: (v) => write(key, v) });
export const store = box('seekerQ'); // approval queue (mock CRM)
export const runLog = box('seekerRuns'); // every agent run: funnel + cost
export const seenBox = box('seekerSeen'); // live-feed posts already shown: never shown again

// One funnel for the Desk and the pitch. The top is posts the agent actually read;
// feed posts only shown on screen are "spotted" and sit outside the funnel until run.
const REACHED = { approved: 1, posted: 2, replied: 3, signed_up: 4 };
export function funnel(runs, queue, seen = []) {
  const trig = runs.filter((r) => r.via !== 'rewrite'); // a rewrite re-runs the same post: not a new trigger
  const at = (n) => queue.filter((x) => (REACHED[x.status] || 0) >= n).length;
  const ran = new Set(trig.filter((r) => r.via === 'feed').map((r) => r.url));
  return {
    trig,
    waiting: seen.filter((x) => !ran.has(x.url)).length,
    stages: [
      ['Read', trig.length, 'agent', 'Every post the agent read: feed picks, pastes and URLs'],
      ['Job seekers', trig.filter((r) => r.seeker).length, 'agent', 'Personally looking for work'],
      ['In ICP', trig.filter((r) => r.seeker && r.icp !== false && r.score >= 50).length, 'agent', 'Matches your ICP, fit 50+'],
      ['Drafted', trig.filter((r) => r.drafted).length, 'agent', 'Reply + DM + 3 live jobs'],
      ['Approved', at(1), 'human', 'A person signed off'],
      ['Posted', at(2), 'human', 'Reply live under the post'],
      ['Replied', at(3), 'human', 'They answered; DM sent'],
      ['Called', queue.filter((x) => x.called).length, 'human', 'Started a voice call from the DM link'],
      ['Signed up', at(4), 'human', 'Joined Praxy from the link'],
    ],
  };
}

export const DEFAULTS = {
  fast: 'gemini-3.5-flash-lite',
  writer: 'gemini-3.8-flash',
  signup: 'https://praxy.me/',
  campaign: 'seeker_agent',
  link_in_reply: false,
  min_fit: 0,
  icp: {
    families: ['software_engineering', 'data_ai_analytics', 'product_management', 'design_creative', 'marketing_communications', 'sales_business_development', 'finance_accounting'],
    levels: ['intern', 'fresher', 'junior', 'mid', 'senior', 'lead'],
    india: true,
    cities: [],
    remote: true,
  },
  icp_only: true,
  owner: 'Om',
  operator_key: '',
  minutes_per_post: 12,
  hourly_inr: 500,
  usd_inr: 85,
};
export const getSettings = () => ({ ...DEFAULTS, ...read('seekerSettings', {}) });
export const saveSettings = (v) => write('seekerSettings', v);

export const inr = (usd, rate) => {
  const v = usd * rate;
  return v === 0 ? '₹0' : v < 0.01 ? '<₹0.01' : v < 10 ? '₹' + v.toFixed(2) : '₹' + Math.round(v).toLocaleString('en-IN');
};
export const usd = (v) => (v === 0 ? '$0' : v < 0.0001 ? '<$0.0001' : '$' + v.toFixed(v < 0.01 ? 4 : 3));

export const FAMILY_LIST = ['software_engineering', 'data_ai_analytics', 'product_management', 'design_creative', 'marketing_communications', 'sales_business_development', 'finance_accounting', 'consulting_strategy_pmo', 'people_talent', 'it_infrastructure_security', 'customer_service_support', 'administration', 'legal_compliance', 'banking_insurance'];
export const LEVELS = ['intern', 'fresher', 'junior', 'mid', 'senior', 'lead'];
const LABEL = { data_ai_analytics: 'Data & AI', it_infrastructure_security: 'IT & security', consulting_strategy_pmo: 'Consulting & PMO', sales_business_development: 'Sales & BD', marketing_communications: 'Marketing', design_creative: 'Design', finance_accounting: 'Finance', people_talent: 'HR & talent', customer_service_support: 'Customer support', legal_compliance: 'Legal', banking_insurance: 'Banking & insurance', software_engineering: 'Software engineering', product_management: 'Product' };
export const nice = (f) => LABEL[f] || f.replace(/_/g, ' ').replace(/\b\w/, (c) => c.toUpperCase());
