// put one fault at a time into a copy and see whether the checks notice
import { cpSync, rmSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os'; import { join, dirname } from 'node:path'; import { fileURLToPath, pathToFileURL } from 'node:url'; import { run } from './services.test.mjs';
const here = dirname(fileURLToPath(import.meta.url));
const PH = 'adapters/usage.posthog.mjs', MP = 'adapters/usage.mixpanel.mjs', FF = 'adapters/rates.frankfurter.mjs', OX = 'adapters/rates.openexchangerates.mjs';
const F = [
  ['the list lets any field through', 'list.mjs', 'Object.hasOwn(may, k) && may[k](v)', 'true'],
  ['the list lets any value through', 'list.mjs', '&& may[k](v))', ')'],
  ['the list lets any event through', 'list.mjs', 'if (!may || ', 'if ('],
  ['PostHog: a new number on each try', PH, 'uuid: e.id', 'uuid: crypto.randomUUID()'],
  ['PostHog: a failed delivery counts as done', PH, 'r.ok ? out.taken : r.again ? out.later', 'r.ok || r.again ? out.taken : r.again ? out.later'],
  ['PostHog: a refused delivery is tried for ever', PH, 'r.again ? out.later : out.refused', 'out.later'],
  ['PostHog: stops at the first page', PH, 'i += AT_ONCE) {', 'i += 1e9) {'],
  ['PostHog: loses whether a call failed', PH, '$mcp_is_error: w.failed', '$mcp_is_error: false'],
  ['PostHog: sends without a key', PH, 'if (!key) return { ...out, taken: events.map((e) => e.id) };', ''],
  ['PostHog: makes a profile of each person', PH, '$process_person_profile: false', '$process_person_profile: true'],
  ['PostHog: the time is when it was sent', PH, 'new Date(e.at)', 'new Date()'],
  ['PostHog: the call’s contents go along', PH, "$mcp_server_name: 'itabi',", "$mcp_server_name: 'itabi', $mcp_parameters: w,"],
  ['Mixpanel: no number, so repeats count twice', MP, '$insert_id: e.id', '$insert_id: crypto.randomUUID()'],
  ['Mixpanel: the key in the address', MP, "'/import?strict=1'", "'/import?strict=1&key=' + key"],
  ['Mixpanel: works out where the sender is', MP, ", ip: '0'", ''],
  ['Frankfurter: the wrong way round', FF, '{ rate: x.rate,', '{ rate: 1 / x.rate,'],
  ['Frankfurter: names the day that was asked for', FF, 'day: x.date', 'day'],
  ['Frankfurter: a missing currency counts as one to one', FF, 'if (!rows.length) return null;', "for (const q of quotes) if (!rows.some((x) => x.quote === q)) rows.push({ quote: q, rate: 1, date: day });"],
  ['Open Exchange Rates: forgets the base', OX, 'usd[q] / from', 'usd[q]'],
  ['Open Exchange Rates: rounds to four places', OX, '.toPrecision(10)', '.toFixed(4)'],
  ['Open Exchange Rates: does not say it needs a key', OX, 'needsKey = true', 'needsKey = false'],
  ['Open Exchange Rates: the key in the address', OX, '.json?symbols=', '.json?app_id=${key}&symbols='],
  ['the door: an old rate looks like a new one', 'index.mjs', ', old: true }', ' }'],
  ['the door: an old rate takes the day that was asked for', 'index.mjs', '{ ...kept.get(k), old: true }', '{ ...kept.get(k), day, old: true }'],
  ['the door: leaves out where a rate came from', 'index.mjs', '{ ...r, source: got.source }', '{ ...r }'],
  ['the door: starts with a service it does not have', 'settings.mjs', 'if (!kinds.usage[s.TELEMETRY_PROVIDER])', 'if (false)'],
  ['the way out: a busy service counts as a refusal', 'http.mjs', 'r.status >= 500', 'r.status >= 600'],
];
let noticed = 0;
for (const [name, file, a, b] of F) {
  const dir = mkdtempSync(join(tmpdir(), 'svcf-')); cpSync(here, dir, { recursive: true }); const p = join(dir, file), t = readFileSync(p, 'utf8'); if (t.split(a).length !== 2) { console.log('NOT FOUND ONCE', name); process.exitCode = 1; continue; } writeFileSync(p, t.replace(a, () => b));
  let r; try { const m = await import(pathToFileURL(join(dir, 'index.mjs'))), h = await import(pathToFileURL(join(dir, 'http.mjs'))); r = await run({ open: m.open, kinds: m.kinds, httpOver: h.httpOver, times: 25 }); } catch (e) { r = { n: 1, bad: ['stopped: ' + e.message] }; }
  if (r.n) noticed++; console.log((r.n ? 'noticed ' : 'MISSED  ') + name + (r.n ? ' · ' + r.bad[0] : '')); rmSync(dir, { recursive: true });
}
console.log(`${noticed} of ${F.length} noticed`);
