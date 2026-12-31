import { sum } from './core.mjs';
// ---- commitments: only labels and wording. Without the feature, its items stay what they are: the core's
export const installments = { name: 'installments', build: (l) => l.map((e) => e.body.item), plugs: { reports: (o, s) => o.map((i) => ({ what: s.items[i].name, left: -sum(s.flow(0).filter((f) => f.what === i), (f) => f.amount) })) } };
export const repeating = { name: 'repeating' }, income = { name: 'income', build: (l) => l.map((e) => e.body.item) }, loans = { name: 'loans', build: (l) => l.map((e) => e.body.item) };
export const preorders = { name: 'preorders', build: (l) => l.map((e) => e.body.item), plugs: { remind: (o, s) => s.flow(9999).filter((f) => o.includes(f.what)).map((f) => ({ day: f.day - 7, text: f.name })) } };
// ---- what counts as spending, and which accounts are left out
export const exclude = { name: 'exclude', build: (l) => { const o = new Set(); for (const e of l) e.kind === 'exclude/on' ? o.add(e.body.what) : o.delete(e.body.what); return o; }, plugs: { hide: (o) => [...o].map((id) => ({ id })), spending: (o, s, x) => o.has(x.id) ? { none: 1 } : null } };
export const tags = { name: 'tags', build: (l) => l.map((e) => e.body) };
// ---- categories, and budgets that cover everything inside them. A budget comes after the list of what is still to come, and holds the bills inside it
const up = (o, c) => { const l = []; for (let k = c; k && l.length < 5; k = o[k]?.up) l.push(k); return l; };
export const categories = { name: 'categories', build: (l) => Object.fromEntries(l.map((e) => [e.body.id, e.body])) };
export const budgets = { name: 'budgets', needs: ['categories'], build: (l) => Object.fromEntries(l.filter((e) => e.body.amount).map((e) => [e.body.category, e.body])),
  plugs: { over: (o, s, h) => { const t = s.need('categories'), roots = Object.values(o).filter((b) => !up(t, b.category).slice(1).some((k) => o[k])).map((b) => ({ ...b, amount: s.worth(b.amount, b.cur) })), inside = (b, c) => up(t, c).includes(b.category), out = [];
    h.days.forEach((from, k) => { const to = h.days[k + 1] ?? Infinity; for (const b of roots) { const used = k ? 0 : sum(Object.values(s.entries).filter((x) => x.day >= h.began && x.day <= h.today).map(s.spending).filter((r) => r && inside(b, r.category)), (r) => r.amount), bills = -sum(h.list.filter((f) => f.amount < 0 && !f.to && f.aside && inside(b, f.category) && (k ? f.day >= from : true) && f.day < to), (f) => f.amount);
      out.push({ what: b.category, period: k, day: from, left: Math.max(0, b.amount - used), amount: Math.max(0, b.amount - used - bills) }); } });
    let gap = -sum(h.list.filter((f) => f.gap), (f) => f.amount); for (const x of out.filter((y) => !y.period)) { const t1 = Math.min(x.amount, Math.max(0, gap)); x.amount -= t1; x.left -= t1; gap -= t1; } return out; } } }; // what nobody can explain was most likely everyday spending, so budgets give way first
// ---- cards. The rule for which statement a purchase lands on lives here. A statement that was paid is written down, with its dates, its total and what was in it, and no later rule touches it
export const cardsWith = (lands) => ({ name: 'cards',
  build: (l) => { const o = { terms: {}, due: {}, closed: {}, total: {} }; for (const e of l) { const b = e.body, k = (b.card || b.account) + ':' + b.no; if (e.kind === 'cards/due') o.due[k] = b.day; else if (e.kind === 'cards/closed') o.closed[k] = b; else if (e.kind === 'cards/total') o.total[k] = b.amount; else o.terms[b.account] = b; } return o; },
  plugs: { leaves: (o, s, r) => { const t = o.terms[r.account]; if (!t) return null; const p = lands(t, r.day), k = t.account + ':' + p; return { day: o.closed[k]?.due ?? o.due[k] ?? p * 30 + t.cut + 21 }; },
    flow: (o, s) => cardsWith(lands).views.bills(o, s).filter((b) => b.gap && !b.closed).map((b) => ({ what: 'gap-' + b.card, no: b.no, name: 'Not explained', day: b.due, aside: 0, account: b.card, amount: -b.gap, gap: true })) },
  views: { bills: (o, s) => Object.values(o.terms).flatMap((t) => { const by = {}, key = (p) => t.account + ':' + p, at = (p) => by[p] ??= { card: t.account, no: p, logged: 0, paid: 0, due: o.closed[key(p)]?.due ?? o.due[key(p)] ?? p * 30 + t.cut + 21, ids: [], parts: Object.values(s.parts).filter((q) => q.what === 'bill-' + t.account && q.no === p) };
    const held = {}; for (const c of Object.values(o.closed)) if (c.card === t.account) for (const id of c.ids) held[id] = c.no;
    for (const x of Object.values(s.entries)) { if (x.account === t.account) { let p = held[x.id] ?? lands(t, x.day); if (held[x.id] === undefined && o.closed[key(p)] && o.total[key(p)] === undefined) while (o.closed[key(p)]) p++; at(p).logged -= x.amount - (x.fee || 0); at(p).ids.push(x.id); } for (const y of x.settles || []) if (y.what === 'bill-' + t.account) at(y.no).paid += y.amount; }
    return Object.values(by).map((b) => { const c = o.closed[key(b.no)], typed = o.total[key(b.no)], owed = typed ?? (c ? c.owed : b.logged); return { ...b, owed, gap: typed === undefined ? 0 : typed - b.logged, rest: owed - b.paid, closed: !!c }; }); }) } });
export const cards = cardsWith((t, day) => Math.ceil((day - t.cut) / 30));
// ---- free to spend. It names no feature
export const free = { name: 'free', views: { now: (_, s, today) => {
  const until = today + 90, hidden = new Set(s.ask('hide').map((x) => x.id)), seen = (a) => a && s.accounts[a] && !hidden.has(a), open = Object.keys(s.accounts).filter(seen);
  const list = s.flow(until).filter((f) => seen(f.account) && !(f.to && seen(f.to))), hand = sum(open, (a) => s.conv(s.balance(a, today) - (s.accounts[a].keep || 0), a)) + sum(Object.values(s.entries).filter((x) => x.estimate && seen(x.account) && seen(x.to)), (x) => s.conv(x.arrives, x.to));
  const st = s.starts(today - 60, until, today), days = [today, ...st.filter((d) => d > today)], began = st.filter((d) => d <= today).pop() ?? today - 30, bud = s.ask('over', { today, began, days, list });
  const at = days.map((d, k) => hand + sum(list.filter((f) => f.amount > 0 && f.day > today && f.day <= d), (f) => s.conv(f.amount, f.account)) + sum(list.filter((f) => f.amount < 0 && f.aside < (days[k + 1] ?? until)), (f) => s.conv(f.amount, f.account)) - sum(bud.filter((b) => b.period <= k), (b) => b.amount));
  return { free: Math.min(...at), missing: s.missing, days, at, bud, began }; } } };
export const reports = { name: 'reports', views: { month: (_, s, today) => ({ spent: sum(Object.values(s.entries).filter((x) => x.day > today - 30 && x.day <= today).map(s.spending).filter(Boolean), (r) => r.amount) }) } };
export const upcoming = { name: 'upcoming', views: { list: (_, s, today) => s.flow(today + 450) } };
export const search = { name: 'search', views: { find: (_, s, w) => Object.values(s.entries).filter((x) => x.name.toLowerCase().includes(w)).length } };
export const ALL = [installments, repeating, income, loans, preorders, exclude, tags, categories, budgets, cards, free, reports, upcoming, search];
