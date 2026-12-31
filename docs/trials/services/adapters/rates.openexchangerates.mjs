// all that Itabi knows about Open Exchange Rates: everything against the dollar, so other pairs are worked out here
const HOST = 'https://openexchangerates.org';
export const needsKey = true;
export const make = ({ key, host, http }) => ({
  async day(day, base, quotes) {
    const r = await http.get(`${host || HOST}/api/historical/${day}.json?symbols=${[...new Set([base, ...quotes])].sort().join(',')}`, { bearer: key }); if (!r.ok || !r.json?.rates) return null;
    const usd = { ...r.json.rates, USD: 1 }, from = usd[base]; if (!(from > 0)) return null;
    const got = quotes.filter((q) => usd[q] > 0), on = new Date(r.json.timestamp * 1000).toISOString().slice(0, 10);
    return got.length ? { source: 'openexchangerates', base, rates: Object.fromEntries(got.map((q) => [q, { rate: +(usd[q] / from).toPrecision(10), day: on }])) } : null;
  },
});
