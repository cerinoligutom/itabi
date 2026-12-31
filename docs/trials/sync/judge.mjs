// break the rules on purpose, the same way on every device, and see whether the check at the end notices. node judge.mjs <histories> [first seed]
import fs from 'node:fs'; import { execFileSync } from 'node:child_process'; const N = process.argv[2] || 60, FIRST = process.argv[3] || 930001, src = fs.readFileSync('sim.mjs', 'utf8');
const M = [
 // the twelve from the QA review
 ['a moved due date: the first one stands, not the latest', "for (const e of vals(S.dues).sort((p, q) => before(p, q, on))) o[e.body.r", "for (const e of vals(S.dues).sort((p, q) => before(q, p, on))) o[e.body.r"],
 ['a moved due date is forgotten altogether', "for (const e of vals(S.dues).sort((p, q) => before(p, q, on))) o[e.body.r + ':' + e.body.from] = e.body.day; return o;", "return o;"],
 ['a category moves back to where it was first put', "parents(vals(S.moves).sort((p, q) => before(p, q, on)), on)", "parents(vals(S.moves).sort((p, q) => before(q, p, on)), on)"],
 ['every category move is forgotten', "const treeOf = (S, on) => parents(vals(S.moves).sort((p, q) => before(p, q, on)), on)", "const treeOf = (S, on) => parents([], on)"],
 ['an account that was opened again stays closed', "e = l[l.length - 1], wish = !!e && !!e.body.on", "e = l[l.length - 1], wish = l.some((y) => y.body.on)"],
 ['a new kind of entry never shows, even after the update', "else if (e.kind === 'new') { if (ver > 1) S.extra[e.id] = b.x;", "else if (e.kind === 'new') { if (0) S.extra[e.id] = b.x;"],
 ['the time zone of a purchase is lost', "zone: zone(), base:", "zone: 0, base:"],
 ['a corrected amount: the first one stands', "(!best || before(e, best, on) > 0)) best = e;", "(!best || before(e, best, on) < 0)) best = e;"],
 ['“this one only” on a repeating item changes all later ones too', "const f = c.filter((e) => !e.body.one && e.body.per <= p);", "const f = c.filter((e) => e.body.per <= p);"],
 ['a purchase in a removed category lands in no category at all', "while (k && up.$gone[k] && n++ < 20) k = up[k]; return k || null;", "return up.$gone[k] ? null : k;"],
 ['a repeating item, as shown: the first change stands', "const termsOf = (S, on) => { const l = vals(S.terms).sort((p, q) => before(p, q, on))", "const termsOf = (S, on) => { const l = vals(S.terms).sort((p, q) => before(q, p, on))"],
 ['a count is off by one centavo', "bal[a] = last[a].body.m; }", "bal[a] = last[a].body.m + (last[a].t > 0 ? 1 : 0); }"],
 // what came in since
 ['the second part of a card bill is taken for the first', "if (e.kind === 'made') x().made[e.id] = e;", "if (e.kind === 'made') { if (!(b.part && vals(S.tx).some((y) => vals(y.made).some((z) => z.body.part && z.body.part.k === b.part.k && z.id !== e.id)))) x().made[e.id] = e; }"],
 ['nobody is asked about two that look alike', "const k = [p, q].sort().join('+'); if (!S.seens['two:' + k]) o.push([p, q, k]);", ""],
 ['more may come back than was paid', "else if (l.amt > -p.amt) o.push(['too much back', id, -p.amt]);", ""],
 ['money back for a purchase that was removed', "if (!p) o.push(['nothing to refund', id]); else", "if (!p) ; else"],
 ['a transfer may go from an account to itself', "if (l.to && l.to === l.acct) o.push(['itself', id]);", ""],
 ['a payment stays planned on a closed account', "if (q && q.acct === 'old') o.push(['planned on a closed account', p]);", ""],
 ['the first role of an assistant stands', "top = l[l.length - 1], own =", "top = l[0], own ="],
 ['an entry in a category that nobody has is left out', " && (s.fee === undefined || whole(s.fee)); };", " && (!s.cat || CATS.includes(s.cat)) && (s.fee === undefined || whole(s.fee)); };"],
 ['an entry that cannot be right counts', "if (ON.sane && !sane(e)) { S.odd[e.id] = 1; return; }", ""],
 ['an older app says nothing about a part it does not know', "if (ON.must) { S.miss[e.id] = 1; return; }", ""],
 ['a double removed for one that is gone stays out', "const counted = (x, e) => !e.body.twin ||", "const counted = (x, e) => true ||"],
 ['the fee of a transfer or purchase is forgotten', "- (get('fee') || 0)", ""],
 ['nobody takes over the ringing', "saw('another phone rings from now on'); save(d, 'ring', { w: d.who });", ""],
 ['a change to something removed elsewhere is not pointed out', "return !!f && !S.seens['late:' + id + ':' + f.id]; }).sort();", "return false; }).sort();"],
 ['a taken-back count still counts', "const l = vals(S.counts).filter((c) => c.body.a === a && !S.undone[c.id])", "const l = vals(S.counts).filter((c) => c.body.a === a)"],
 ['a final amount is ignored', "ok = fin && fin.v &&", "ok = false && fin.v &&"],
 ['a changed note is lost', "note: get('note')", "note: m[0].body.set.note"],
];
const only = process.argv[4]; let seen = 0, missed = 0;
for (const [what, a, b] of M) { if (only && !what.includes(only)) continue; if (src.split(a).length !== 2) { console.log('??', src.split(a).length - 1, 'times', what); continue; } fs.writeFileSync('simx.mjs', src.replace(a, () => b)); fs.writeFileSync('runx.mjs', fs.readFileSync('run.mjs', 'utf8').replace('./sim.mjs', './simx.mjs')); const o = execFileSync('node', ['runx.mjs', String(N), 'all', String(FIRST)], { env: { ...process.env, CORES: '1' }, encoding: 'utf8' }).split('\n'), f = +o[0].match(/(\d+) failed/)[1], c = +o[0].match(/(\d+) crashed/)[1]; if (f + c) seen++; else missed++; console.log((f + c ? 'noticed ' : 'MISSED  ') + what.padEnd(62), f + c, 'of', N, o[1].slice(9, 170)); }
console.log(seen, 'noticed,', missed, 'missed'); fs.rmSync('simx.mjs', { force: true }); fs.rmSync('runx.mjs', { force: true });
