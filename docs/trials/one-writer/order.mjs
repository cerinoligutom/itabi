// Two ways to number entries, eight writers and one reader that remembers the last number it saw.
import pg from 'pg'; const cfg = { host: '127.0.0.1', port: 55432, user: 'postgres' }, wait = (ms) => new Promise((r) => setTimeout(r, ms));
const one = async (way, W = 8, each = 400) => {
  const a = new pg.Client(cfg); await a.connect(); await a.query('drop table if exists entry; drop table if exists book; create table book(id int primary key, head bigint not null default 0); insert into book values (1,0); create table entry(pos bigserial, id text primary key)');
  const seen = new Set(); let cur = 0, done = false, polls = 0; const rd = new pg.Client(cfg); await rd.connect();
  const reader = (async () => { for (;;) { const last = done; const r = await rd.query('select pos::int as pos, id from entry where pos > $1 order by pos', [cur]); polls++; for (const x of r.rows) { seen.add(x.id); cur = x.pos; } if (last && !r.rows.length) break; } })();
  const t0 = Date.now(); await Promise.all(Array.from({ length: W }, async (_, w) => { const c = new pg.Client(cfg); await c.connect(); for (let k = 0; k < each; k++) { await c.query('begin'); if (way === 'sequence') await c.query('insert into entry(id) values ($1)', [w + '-' + k]); else { const { rows } = await c.query('update book set head = head + 1 where id = 1 returning head'); await c.query('insert into entry(pos, id) values ($1, $2)', [rows[0].head, w + '-' + k]); } if (Math.random() < .1) await wait(1); await c.query('commit'); } await c.end(); }));
  const ms = Date.now() - t0; done = true; await reader; const n = +(await a.query('select count(*) from entry')).rows[0].count; await a.end(); await rd.end(); return { way, written: n, read: seen.size, never_seen: n - seen.size, polls, per_second: Math.round(n / ms * 1000) };
};
for (let i = 0; i < 3; i++) { console.log(JSON.stringify(await one('sequence'))); console.log(JSON.stringify(await one('one writer per book'))); }
