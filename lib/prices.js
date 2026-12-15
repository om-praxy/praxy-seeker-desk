// USD per 1M tokens [input, output], Google paid-tier list price (matches the AI Gateway list, 12 Dec 2026).
// Thinking tokens bill as output. A free-tier Gemini key pays $0 within its limits.
export const PRICES = {
  'gemini-3.8-flash': [0.75, 3.75],
  'gemini-3.7-flash': [0.75, 3.75],
  'gemini-3.6-flash': [0.75, 3.75],
  'gemini-3.5-flash': [1.5, 9],
  'gemini-3.5-flash-lite': [0.3, 2.5],
  'gemini-3-flash': [0.5, 3],
  'gemini-3.1-flash-lite': [0.25, 1.5],
  'anthropic/claude-haiku-5.5': [1, 5],
  'anthropic/claude-sonnet-5.5': [3, 15],
};
export const MODELS = Object.keys(PRICES).filter((m) => m.startsWith('gemini-'));
