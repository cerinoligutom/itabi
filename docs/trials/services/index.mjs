// the only door to outside services. The rest of the server asks here, in Itabi’s own words, and cannot tell which company answers
import { readdirSync } from 'node:fs';
import { read } from './settings.mjs';
import { clean } from './list.mjs';
const kinds = { usage: {}, rates: {} };
for (const f of readdirSync(new URL('./adapters/', import.meta.url))) { const m = /^(usage|rates)\.([a-z]+)\.mjs$/.exec(f); if (m) kinds[m[1]][m[2]] = await import(new URL('./adapters/' + f, import.meta.url)); }
export { kinds };
export function open(env, http, wrap = (x) => x) {
  const { s, wrong } = read(env, kinds); if (wrong.length) throw new Error('The server cannot start: ' + wrong.join('; '));
  const usage = wrap(kinds.usage[s.TELEMETRY_PROVIDER].make({ key: s.TELEMETRY_KEY, host: s.TELEMETRY_HOST, http }), 'usage'), rates = wrap(kinds.rates[s.RATES_PROVIDER].make({ key: s.RATES_KEY, host: s.RATES_HOST, http }), 'rates');
  const kept = new Map(); // the rates seen so far, each with its source and its own day
  return {
    asks: usage.asks,
    report: async (events) => { const ok = clean(events); return ok.length ? usage.send(ok) : { taken: [], later: [], refused: [] }; },
    rate: async (day, base, quotes) => {
      const want = quotes.filter((q) => q !== base), got = want.length ? await rates.day(day, base, want) : null, out = {};
      for (const q of quotes) {
        if (q === base) { out[q] = { rate: 1, day, source: 'same' }; continue; }
        const r = got?.rates[q], k = base + q; if (r) { const x = { ...r, source: got.source }; if (!kept.has(k) || kept.get(k).day <= x.day) kept.set(k, x); out[q] = x; } else if (kept.has(k)) out[q] = { ...kept.get(k), old: true }; else out[q] = null; // null: the app asks the person, and never guesses
      }
      return out;
    },
  };
}
