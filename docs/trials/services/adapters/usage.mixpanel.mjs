// all that Itabi knows about Mixpanel
const HOST = 'https://api-eu.mixpanel.com', AT_ONCE = 2000;
export const make = ({ key, host, http }) => ({
  asks: !!key,
  async send(events) {
    const out = { taken: [], later: [], refused: [] }; if (!key) return { ...out, taken: events.map((e) => e.id) };
    for (let i = 0; i < events.length; i += AT_ONCE) {
      const some = events.slice(i, i + AT_ONCE), ids = some.map((e) => e.id);
      const r = await http.post((host || HOST) + '/import?strict=1', { user: key, json: some.map((e) => ({ event: e.name, properties: { ...e.what, time: e.at, distinct_id: e.who, $insert_id: e.id, ip: '0' } })) });
      (r.ok ? out.taken : r.again ? out.later : out.refused).push(...ids);
    }
    return out;
  },
});
