// all that Itabi knows about Frankfurter: one row for each pair, straight from the base that was asked for
const HOST = 'https://api.frankfurter.dev';
export const make = ({ host, http }) => ({
  async day(day, base, quotes) {
    const r = await http.get(`${host || HOST}/v2/rates?base=${base}&quotes=${quotes.join(',')}&date=${day}`); if (!r.ok || !Array.isArray(r.json) || !r.json.length) return null;
    const rows = r.json.filter((x) => x.base === base && quotes.includes(x.quote) && x.rate > 0); if (!rows.length) return null;
    return { source: 'frankfurter', base, rates: Object.fromEntries(rows.map((x) => [x.quote, { rate: x.rate, day: x.date }])) };
  },
});
