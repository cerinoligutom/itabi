// the same checks for every adapter of a kind, against stand-ins that answer the way each service really does
import { randomUUID, randomBytes, createHash } from 'node:crypto';
import { readdirSync, readFileSync, cpSync, rmSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { open, kinds } from './index.mjs';
import { httpOver } from './http.mjs';
const here = dirname(fileURLToPath(import.meta.url)), hex = () => randomBytes(16).toString('hex'), pick = (x) => x[Math.floor(Math.random() * x.length)], same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const sorted = (o) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1)));
const answer = (status, body) => ({ ok: status < 300, status, text: async () => (typeof body === 'string' ? body : JSON.stringify(body)) });
// ---- stand-ins. Each keeps what it was sent in its own words, once for each id, and can say what that was in Itabi’s words
const POST = { posthog: () => { const kept = new Map(); return { kept, host: 'eu.i.posthog.com', take(url, init) { const b = JSON.parse(init.body); if (!url.endsWith('/batch/') || b.api_key !== 'KEY-usage') return 401; for (const e of b.batch) { if (!e.uuid || !e.timestamp || !e.properties.distinct_id || e.properties.$process_person_profile !== false || e.properties.$geoip_disable !== true) return 400; kept.set(e.uuid, e); } return 200; },
    said: () => [...kept.values()].map((e) => { const p = e.properties; const name = { $exception: 'broke', $mcp_tool_call: 'assistant_call' }[e.event] || e.event;
      const what = name === 'broke' ? { code: p.$exception_list[0].type, place: p.place, app: p.app, ios: p.ios } : name === 'assistant_call' ? { tool: p.$mcp_tool_name, failed: p.$mcp_is_error, ...(p.$mcp_is_error ? { code: p.$mcp_error_type } : {}), ms: p.$mcp_duration_ms, client: p.$mcp_client_name } : Object.fromEntries(Object.entries(p).filter(([k]) => !k.startsWith('$') && k !== 'distinct_id'));
      return { id: e.uuid, name, who: p.distinct_id, at: +new Date(e.timestamp), what }; }) }; },
  mixpanel: () => { const kept = new Map(); return { kept, host: 'api-eu.mixpanel.com', take(url, init) { if (!url.includes('/import?strict=1') || init.headers.authorization !== 'Basic ' + Buffer.from('KEY-usage:').toString('base64')) return 401; const b = JSON.parse(init.body); if (b.length > 2000) return 413; for (const e of b) { if (!e.properties.$insert_id || !e.properties.time || !e.properties.distinct_id || e.properties.ip !== '0') return 400; kept.set(e.properties.$insert_id, e); } return 200; },
    said: () => [...kept.values()].map((e) => { const { time, distinct_id, $insert_id, ip, ...what } = e.properties; if (e.event === 'assistant_call' && !what.failed) delete what.code; return { id: $insert_id, name: e.event, who: distinct_id, at: time, what }; }) }; },
  none: () => ({ kept: new Map(), host: '', take: () => 500, said: () => [] }) };
// one made-up market for both rate services: a rate for each working day, none at weekends
const CUR = { USD: 1, PHP: 58.4, EUR: 0.9137, JPY: 151.3, GBP: 0.771, SGD: 1.302, KWD: 0.3071 }, back = (day) => { const d = new Date(day + 'T00:00:00Z'); while ([0, 6].includes(d.getUTCDay())) d.setUTCDate(d.getUTCDate() - 1); return d.toISOString().slice(0, 10); };
const usdRate = (c, day) => (c === 'USD' ? 1 : +(CUR[c] * (1 + 0.03 * Math.sin((createHash('md5').update(c + back(day)).digest().readUInt16BE() / 65535) * 6.28))).toFixed(7));
const RATES = { frankfurter: { host: 'api.frankfurter.dev', take(url) { const u = new URL(url), q = u.searchParams, base = q.get('base'), day = q.get('date'); if (u.pathname !== '/v2/rates') return [404, {}]; if (!CUR[base]) return [422, { message: 'invalid base' }]; return [200, q.get('quotes').split(',').filter((c) => CUR[c]).map((c) => ({ date: back(day), base, quote: c, rate: +(usdRate(c, day) / usdRate(base, day)).toPrecision(9) }))]; } },
  openexchangerates: { host: 'openexchangerates.org', take(url, init) { const u = new URL(url), m = /^\/api\/historical\/(\d{4}-\d\d-\d\d)\.json$/.exec(u.pathname); if (!m) return [404, {}]; if (init.headers.authorization !== 'Token KEY-rates') return [401, { error: true, message: 'invalid_app_id' }]; return [200, { timestamp: +new Date(back(m[1]) + 'T23:00:00Z') / 1000, base: 'USD', rates: Object.fromEntries(u.searchParams.get('symbols').split(',').filter((c) => CUR[c]).map((c) => [c, usdRate(c, m[1])])) }]; } },
  none: { host: '', take: () => [500, {}] } };
// ---- made-up events
const TOOLS = ['free_to_spend', 'entries', 'add_entry', 'reports'];
const event = () => { const name = pick(['saved', 'feature_used', 'broke', 'assistant_call']), failed = Math.random() < 0.3;
  const what = { saved: { took: pick(['0-5s', '5-15s']), how: pick(['typed', 'line']), offline: Math.random() < 0.5 }, feature_used: { feature: pick(['budgets', 'cards', 'reports']) }, broke: { code: 'sync.bad_signature', place: 'sync.pull', app: '1.4.2', ios: '27.1' }, assistant_call: { tool: pick(TOOLS), failed, ...(failed ? { code: pick(['not_allowed', 'too_many']) } : {}), ms: Math.floor(Math.random() * 3000), client: pick(['claude', 'chatgpt']) } }[name];
  return { id: randomUUID(), who: hex(), at: 1798700000000 + Math.floor(Math.random() * 1e6), name, what }; };
const SECRETS = ['Harbor Bakery', '12,345.67', 'rene@example.com', 'salary 90000', '203.0.113.9'];
const dirty = () => { const e = event(), s = pick(SECRETS); return pick([() => ({ ...e, what: { ...e.what, note: s } }), () => ({ ...e, what: { ...e.what, parameters: { amount: s }, response: s, intent: s } }), () => ({ ...e, name: s }), () => ({ ...e, who: s }), () => ({ ...e, id: s }), () => ({ ...e, ip: '203.0.113.9' }), () => ({ ...e, what: Object.fromEntries(Object.keys(e.what).map((k) => [k, s])) }), () => ({ ...e, name: pick(['constructor', '__proto__', 'toString']), what: { constructor: s } })])(); };
export async function run({ open, kinds, httpOver, wrap = (x) => x, quiet = false, times = 40 }) {
  let good = 0; const bad = [], ok = (c, say) => { c ? good++ : bad.push(say); };
  const attempt = async (say, f) => { try { await f(); } catch (e) { bad.push(say + ': ' + String(e.message).slice(0, 120)); } };
  const world = (kind, name, env = {}) => { const st = kind === 'usage' ? POST[name]() : RATES[name], sent = []; let mood = () => null;
    const fetch = async (url, init) => { sent.push(url + ' ' + JSON.stringify(init.headers) + ' ' + (init.body || '')); const m = mood(sent.length); if (m === 'dead') throw new TypeError('fetch failed'); if (typeof m === 'number') return answer(m, { error: 'x' }); if (m === 'odd') return answer(200, '<html>busy</html>'); if (!url.startsWith('https://' + st.host + '/')) throw new TypeError('wrong host ' + url); const r = st.take(url, init); return Array.isArray(r) ? answer(...r) : answer(r, {}); };
    const door = open({ ...(kind === 'usage' ? { TELEMETRY_PROVIDER: name, TELEMETRY_KEY: 'KEY-usage' } : { RATES_PROVIDER: name, RATES_KEY: kinds.rates[name].needsKey ? 'KEY-rates' : '' }), ...env }, httpOver(fetch, 200), wrap); return { st, sent, door, mood: (f) => { mood = f; } }; };
  for (const name of Object.keys(kinds.usage)) await attempt('usage.' + name, async () => { const T = (x) => `usage.${name}: ${x}`, on = name !== 'none';
    for (let i = 0; i < times; i++) {
      const w = world('usage', name), ev = Array.from({ length: pick([1, 7, 130, 260]) }, event), want = ev.map((e) => ({ ...e, what: sorted(e.what) })), said = () => w.st.said().map((e) => ({ ...e, what: sorted(e.what) }));
      const all = (r) => same([...r.taken, ...r.later, ...r.refused].sort(), ev.map((e) => e.id).sort()), arrived = () => { const a = new Map(said().map((e) => [e.id, e])); return a.size === ev.length && want.every((e) => same(sorted(a.get(e.id) || {}), sorted(e))); };
      ok(w.door.asks === on, T('says whether the app may ask'));
      const how = pick(['fine', 'twice', 'down', 'half', 'odd']);
      if (how === 'fine') { const r = await w.door.report(ev); ok(all(r) && r.taken.length === ev.length, T('takes all')); if (on) ok(arrived(), T('arrives as it was reported')); }
      if (how === 'twice') { await w.door.report(ev); await w.door.report(ev); if (on) ok(arrived(), T('counts a repeated report once')); }
      if (how === 'down') { w.mood(() => pick(['dead', 500, 503, 429])); const r = await w.door.report(ev); ok(all(r), T('loses no event when the service is down')); if (on) { ok(r.later.length === ev.length, T('says “later” when the service is down')); w.mood(() => null); await w.door.report(ev.filter((e) => r.later.includes(e.id))); ok(arrived(), T('delivers after a break')); } }
      if (how === 'half') { w.mood((n) => (n === 2 ? 'dead' : null)); const r = await w.door.report(ev); ok(all(r), T('accounts for each event when half of them fail')); w.mood(() => null); await w.door.report(ev.filter((e) => r.later.includes(e.id))); if (on) ok(arrived(), T('delivers the other half')); }
      if (how === 'odd' && on) { w.mood(() => 400); const r = await w.door.report(ev); ok(r.refused.length === ev.length && !r.later.length, T('does not retry what was refused')); }
      const d = world('usage', name), junk = Array.from({ length: 40 }, dirty); await d.door.report(junk); const out = d.sent.join('\n'); ok(!SECRETS.some((x) => out.includes(x)), T('never passes on what is not on the list')); ok(!/"\$mcp_(parameters|response|intent)"/.test(out), T('never passes on what was asked or answered')); ok(!d.sent.some((x) => x.split(' ')[0].includes('KEY')), T('keeps the key out of the address'));
    }
    const off = world('usage', name, { TELEMETRY_KEY: '' }); await off.door.report([event()]); ok(!off.door.asks && !off.sent.length, T('without a key, nothing leaves')); });
  const list = Object.keys(CUR);
  for (const name of Object.keys(kinds.rates)) await attempt('rates.' + name, async () => { const T = (x) => `rates.${name}: ${x}`, on = name !== 'none';
    for (let i = 0; i < times * 3; i++) {
      const w = world('rates', name), day = new Date(Date.UTC(2026, 0, 1 + Math.floor(Math.random() * 364))).toISOString().slice(0, 10), base = pick(list), quotes = [...new Set([pick(list), pick(list), pick(list)])];
      const r = await w.door.rate(day, base, quotes); ok(same(Object.keys(r), quotes), T('answers for each currency that was asked'));
      for (const q of quotes) { if (q === base) ok(r[q].rate === 1, T('one to one with itself')); else if (!on) ok(r[q] === null, T('no service, no guess')); else { const true_ = usdRate(q, day) / usdRate(base, day); ok(r[q] && Math.abs(r[q].rate / true_ - 1) < 1e-6, T('the market’s rate')); ok(r[q]?.day === back(day), T('names the day the rate is from')); ok(r[q]?.source === name, T('names its source')); } }
      const x = await w.door.rate(day, base === 'USD' ? 'PHP' : 'USD', ['XXX']), y = await w.door.rate(day, 'USD', ['XXX', 'EUR']); ok(x.XXX === null && y.XXX === null && (y.EUR !== null) === on, T('an unknown currency is asked for, not guessed'));
      const m = pick(['dead', 500, 'odd', 401]); w.mood(() => m); const o = await w.door.rate(day, base, quotes); for (const q of quotes) if (q !== base) ok(on ? o[q]?.old === true && o[q].rate === r[q].rate && o[q].day === r[q].day : o[q] === null, T('when the service is down, the last rate comes with its own day'));
      const n = world('rates', name); n.mood(() => m); const none = await n.door.rate(day, base, quotes); for (const q of quotes) if (q !== base) ok(none[q] === null, T('nothing known, so the app asks'));
      ok(!w.sent.some((x) => x.split(' ')[0].includes('KEY')), T('keeps the key out of the address'));
    } });
  // a switch in the middle of a year: entries keep the rate they were written with, its source and its day
  await attempt('switching', async () => { for (let i = 0; i < times; i++) { const book = []; let seen = null; const names = Object.keys(kinds.rates); for (let d = 0; d < 30; d++) { const name = pick(names), w = world('rates', name), day = new Date(Date.UTC(2026, 2, 1 + d * 3)).toISOString().slice(0, 10), r = (await w.door.rate(day, 'USD', ['PHP'])).PHP; if (seen) ok(same(book, JSON.parse(seen)), 'switching: earlier entries stay as written'); book.push({ day, usd: 1000 + d, rate: r ? r.rate : 60, from: r ? r.source : 'typed', on: r ? r.day : day }); seen = JSON.stringify(book); } const total = (b) => b.reduce((n, e) => n + Math.round(e.usd * e.rate), 0); ok(total(book) === total(JSON.parse(seen)), 'switching: totals stay'); } });
  // settings
  const refuses = (env, word) => { try { open(env, {}, wrap); return false; } catch (e) { return e.message.includes(word); } };
  ok(refuses({ TELEMETRY_PROVIDER: 'nobody' }, 'TELEMETRY_PROVIDER'), 'settings: an unknown service stops the start and names the setting'); ok(refuses({ RATES_PROVIDER: 'openexchangerates' }, 'RATES_KEY is required'), 'settings: a service that needs a key says so'); ok(!refuses({}, ''), 'settings: starts with nothing set');
  return { good, bad: [...new Set(bad)], n: bad.length };
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const r = await run({ open, kinds, httpOver, times: 120 }); console.log(`as written: ${r.good} right, ${r.n} wrong`); r.bad.forEach((b) => console.log('  wrong:', b));
  // no company’s name outside its own file, the settings and these checks
  const names = /posthog|mixpanel|frankfurter|open ?exchange ?rates/i, leaks = readdirSync(here).filter((f) => f.endsWith('.mjs') && !['settings.mjs', 'services.test.mjs'].includes(f)).filter((f) => names.test(readFileSync(join(here, f), 'utf8'))); console.log('names outside their own file:', leaks.length ? leaks.join(', ') : 'none');
  // each adapter’s file taken away: the rest works, and a server set to it says so at the start
  for (const f of readdirSync(join(here, 'adapters'))) { const dir = mkdtempSync(join(tmpdir(), 'svc-')); cpSync(here, dir, { recursive: true }); rmSync(join(dir, 'adapters', f)); const [kind, name] = f.split('.'); const m = await import(pathToFileURL(join(dir, 'index.mjs'))); let said = ''; const base = { TELEMETRY_PROVIDER: name === 'posthog' ? 'none' : 'posthog', RATES_PROVIDER: name === 'frankfurter' ? 'none' : 'frankfurter' };
    try { m.open({ ...base, [kind === 'usage' ? 'TELEMETRY_PROVIDER' : 'RATES_PROVIDER']: name, RATES_KEY: 'x' }, {}); } catch (e) { said = e.message; } const o2 = (env, http, w) => m.open({ ...base, ...env }, http, w); const q = await run({ open: o2, kinds: m.kinds, httpOver, times: 10 }); const wrong = q.bad.filter((b) => !b.startsWith('settings')); console.log(`without ${f}: ${q.good} right, ${wrong.length} wrong; set to it, the server says “${said.slice(0, 90)}”`); wrong.forEach((b) => console.log('  wrong:', b)); rmSync(dir, { recursive: true }); }
}
