// One level for the whole app, chosen on the start page.
const KEY = 'rc-simulator-web.level';
export const LEVELS = {
  kid: { name: 'Little kids', note: 'Just hold go. It helps you steer, and nothing can go wrong.' },
  easy: { name: 'Easy', note: 'Slower and steadier. You do the driving.' },
  real: { name: 'Real', note: 'Full power and real physics. You can crash.' },
};
export function getLevel() { try { const l = localStorage.getItem(KEY); return LEVELS[l] ? l : 'real'; } catch { return 'real'; } }
export function setLevel(l) { try { localStorage.setItem(KEY, l); } catch { /* private window */ } }
