// The trial's core, fourth form: also amounts that vary, days that Cards supplies, periods that can be taken back, and lines for currencies.
// It holds: kinds of money, accounts, entries, money still to come, budget periods, payments, and which features this book has switched off.
// It knows no feature by name. Features label what is here, ask for the list, or change one answer
export const KNOWS = new Set(['day', 'account', 'name', 'amount', 'category', 'to', 'arrives', 'estimate', 'settles', 'gives', 'first', 'every', 'times', 'aside', 'fee', 'varies', 'by']);
const FORM = 1, order = (a, b) => a.at - b.at || (a.id < b.id ? -1 : 1);
export const sum = (l, f = (x) => x) => l.reduce((t, x) => t + f(x), 0);
export const make = (features, knows = KNOWS) => {
  const by = Object.fromEntries(features.map((f) => [f.name, f])), names = features.map((f) => f.name);
  const usable = (on) => { const s = new Set(on); for (let go = true; go;) { go = false; for (const n of [...s]) if (!by[n] || (by[n].needs || []).some((k) => !s.has(k))) { s.delete(n); go = true; } } return s; };
  // entries can arrive in any order. They are put in order by their own time and ID first. Whatever was taken back counts as never said
  const open = (journal, on, rates = {}) => {
    const undone = new Set(journal.filter((e) => e.kind === 'remove').map((e) => e.body.of)), J = [...journal].sort(order).filter((e) => !undone.has(e.id)), s = usable(on), own = {}, sw = {}, st = { money: {}, accounts: {}, entries: {}, items: {}, changes: [], parts: {}, ended: {}, periods: [], starts: [], main: null, missing: 0, twice: [], odd: [] };
    for (const e of J) if (e.kind === 'switch') for (const n of e.body.features) sw[n] = e; // the last word on whether this book has a feature
    for (const e of J) if (!e.kind.includes('/') && e.kind !== 'switch') { if ((e.form || 1) > FORM || (e.body.must || []).some((k) => !knows.has(k))) st.missing++; else base(st, e); }
    for (const e of J) if (e.kind === 'fix' && !((e.body.must || []).some((k) => !knows.has(k)))) { const x = st.entries[e.body.of] || st.items[e.body.of] || st.parts[e.body.of]; if (x) Object.assign(x, e.body.set); }
    const wrong = (x) => !st.accounts[x.account] || x.to && !st.accounts[x.to] || !Number.isInteger(x.amount) || Math.abs(x.amount) > 1e15; // it cannot be right: kept, but it never counts
    for (const l of [st.entries, st.items]) for (const id in l) if (wrong(l[id])) { st.odd.push(id); delete l[id]; }
    // a feature's records count from the last time it was switched on. Switched off, none do, on any device, old ones never come back
    const counts = (n, e) => !sw[n] || sw[n].body.on && order(e, sw[n]) > 0, mine = (n) => J.filter((e) => e.kind.startsWith(n + '/') && counts(n, e)).filter((e) => { if ((e.form || 1) > (by[n].form || 1) || (e.body.must || []).some((k) => !(by[n].knows || []).includes(k))) { st.missing++; return false; } return true; });
    for (const e of J) { const n = e.kind.split('/')[0]; if (e.kind.includes('/') && e.counts && !s.has(n) && counts(n, e)) st.missing++; }
    // a payment lists what it settles: the item, the number in its row, its own part if there are several, and an amount or "the rest".
    // The same part twice is one payment, the first one counts. Different parts add up
    const first = {}, paid = {}; for (const x of Object.values(st.entries).sort(order)) { const k = (x.settles || []).filter((y) => y.part || y.amount === undefined).map((y) => y.what + ':' + y.no + ':' + (y.part || 'rest')); if (k.length && k.every((y) => first[y])) { st.twice.push(x.id); delete st.entries[x.id]; } else k.forEach((y) => { first[y] = 1; }); }
    for (const x of Object.values(st.entries)) for (const y of x.settles || []) { const k0 = y.what + ':' + y.no; for (const k of y.part ? [k0, k0 + ':' + y.part] : [k0]) paid[k] = (paid[k] || 0) + (y.amount ?? Infinity); } // a part counts for itself and for its bill
    st.periods = st.periods.filter((q) => !q.by || st.entries[q.by]).map((q) => (q.by ? st.entries[q.by].day : q.day));
    // amounts name a line in the book's list of currencies, never only a code. Without a rate, a kind of money stays out of the totals
    const worth = (m, c = st.main) => { const u = st.money; return c === st.main ? m : Math.round(m / 10 ** u[c].decimals * (rates[u[c].code] || 0) * 10 ** u[st.main].decimals); }, conv = (m, a) => worth(m, st.accounts[a].cur);
    // an amount that varies is the average of the last three bills that were paid in full, each with all its parts
    const usual = (i) => { if (!i.varies) return i.amount; const by = {}, l = [], avg = () => { const t = l.slice(-3); return t.length ? Math.round(sum(t, (m) => m) / t.length) : i.amount; }; for (const x of Object.values(st.entries)) for (const y of x.settles || []) if (y.what === i.id) { const b = (by[y.no] ||= { m: 0 }), s = Math.sign(x.amount); b.m += y.amount !== undefined ? s * y.amount : x.amount - s * sum(x.settles, (z) => z.amount || 0); if (y.amount === undefined) b.all = 1; } for (const n of Object.keys(by).sort((p, q) => p - q)) if (by[n].all || Math.abs(by[n].m) >= Math.abs(avg())) l.push(by[n].m); return avg(); };
    // an item's row: numbered payments. A change says from which number on it holds, and for which day that one is meant, or that it is for one number only
    const row = (i, until) => { const o = [], ch = st.changes.filter((c) => c.of === i.id), n = i.times ?? (i.every ? Infinity : 1); let d = i.first, now = { amount: usual(i), account: i.account, every: i.every || 0 }; for (let k = 0; k < n; k++) { if (k) d += now.every; for (const c of ch) if (!c.one && c.from === k) { now = { ...now, ...c.set }; if (c.day !== undefined) d = c.day; } if (d > until && i.aside !== 'now' || k > 5000) break; const one = ch.filter((c) => c.one && c.from === k).pop(); if (st.ended[i.id] !== undefined && k >= st.ended[i.id]) break; o.push({ no: k, day: one && one.day !== undefined ? one.day : d, ...now, ...(one ? one.set : {}) }); if (!now.every && n === Infinity) break; } return o; };
    // one list of what is still to come, for everyone who looks ahead. A feature may add what it works out, always in the same form
    const flow = (until) => { const o = []; for (const i of Object.values(st.items)) for (const r of row(i, until)) { const rest = Math.abs(r.amount) - (paid[i.id + ':' + r.no] || 0) - sum(Object.values(st.parts).filter((q) => q.what === i.id && q.no === r.no && st.ended[q.id] === undefined && !paid[`${q.what}:${q.no}:${q.part}`]), (q) => Math.abs(q.amount)); const leaves = ask('leaves', r).pop(); if (rest > 0) o.push({ what: i.id, no: r.no, name: i.name, day: r.day, aside: i.aside === 'now' ? 0 : leaves ? leaves.day : r.day, account: r.account, to: i.to, amount: Math.sign(r.amount) * rest, category: i.category }); }
      for (const q of Object.values(st.parts)) if (st.ended[q.id] === undefined && !paid[`${q.what}:${q.no}:${q.part}`]) o.push({ ...q, aside: q.day }); return [...o, ...ask('flow', o)].sort((a, b) => a.day - b.day || (a.what < b.what ? -1 : a.what > b.what ? 1 : a.no - b.no)); };
    // one answer to what an entry spent. A transfer or a gap spends nothing, a refund gives back where its purchase was, and a feature may say "nothing"
    const spending = (x) => { if (x.to) return null; const g = x.gives && st.entries[x.gives], r = { category: g ? g.category : x.category, amount: -conv(x.amount, x.account) }; if (x.amount > 0 && !g) return null; return ask('spending', x, r).some((y) => y.none) ? null : r; };
    // budget periods that have begun are written down and stay. Only the ones ahead are worked out, from the item. By the calendar (30 days here), each one starts by itself, for as long as that is the rule
    const starts = (from, to, today) => { const o = st.periods.filter((d) => d >= from && d <= to), all = st.starts.length ? st.starts : [{}], by1 = (w) => w.item && st.items[w.item], i = by1(all[all.length - 1]); all.forEach((w, k) => { if (by1(w)) return; const a = Math.max(from, w.day ?? Math.max(0, ...st.periods.filter((x) => x <= today))), b = Math.min(to, all[k + 1]?.day ?? to); for (let d = (Math.floor(a / 30) + 1) * 30; d <= b; d += 30) o.push(d); }); if (i) for (const r of row(i, to)) if (r.day > today && !paid[i.id + ':' + r.no]) o.push(r.day); return [...new Set(o)].sort((a, b) => a - b); };
    const balance = (a, day = Infinity) => (st.accounts[a].start || 0) + sum(Object.values(st.entries).filter((x) => x.day <= day), (x) => (x.account === a ? x.amount - (x.fee || 0) : 0) + (x.to === a && !x.estimate ? x.arrives ?? -x.amount : 0)); // money on its way is in neither account
    const line = [], add = (n) => { if (line.includes(n)) return; (by[n].needs || []).forEach(add); line.push(n); }; [...s].sort().forEach(add);
    const sees = (n) => ({ ...st, worth, conv, balance, flow, spending, starts, need: (k) => { if (!(by[n].needs || []).includes(k)) throw new Error(`${n} uses ${k} without saying so`); return own[k]; } });
    const ask = (plug, ...a) => line.flatMap((n) => { const f = own[n] !== undefined && by[n].plugs?.[plug]; return f ? [].concat(f(own[n], sees(n), ...a)).filter(Boolean) : []; }); // it does not say who gave which part
    for (const n of line) own[n] = by[n].build ? by[n].build(mine(n), sees(n)) : {};
    return { st, on: s, ask, flow, spending, starts, conv, balance, view: (n, v, ...a) => by[n].views[v](own[n], { ...sees(n), ask }, ...a) };
  };
  return { open, usable, names, by };
};
const base = (st, e) => { const { id, kind, at, body: b } = e;
  if (kind === 'money') { st.money[id] = b; if (b.main) st.main = id; } else if (kind === 'account') st.accounts[b.id] = { ...st.accounts[b.id], ...b }; else if (kind === 'entry') st.entries[id] = { id, at, ...b };
  else if (kind === 'item') st.items[id] = { id, aside: 'due', ...b }; else if (kind === 'change') st.changes.push(b); else if (kind === 'part') st.parts[id] = { id, ...b };
  else if (kind === 'period') st.periods.push(b); else if (kind === 'starts') st.starts.push(b); else if (kind === 'end') st.ended[b.of] = Math.min(st.ended[b.of] ?? Infinity, b.from ?? 0); else if (kind !== 'fix' && kind !== 'remove') st.missing++; };
