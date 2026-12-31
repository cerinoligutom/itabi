// all that Itabi knows about PostHog
const HOST = 'https://eu.i.posthog.com', AT_ONCE = 100;
const NAMES = { broke: '$exception', assistant_call: '$mcp_tool_call' };
const fields = {
  broke: (w) => ({ $exception_list: [{ type: w.code, value: w.code, mechanism: { handled: true, synthetic: false } }], $exception_fingerprint: `${w.code}@${w.place}`, place: w.place, app: w.app, ios: w.ios }),
  assistant_call: (w, e) => ({ $mcp_source: 'posthog_mcp_analytics', $mcp_server_name: 'itabi', $mcp_tool_name: w.tool, $mcp_is_error: w.failed, $mcp_duration_ms: w.ms, $mcp_client_name: w.client, $session_id: e.who, ...(w.failed ? { $mcp_error_type: w.code, $mcp_error_message: w.code } : {}) }),
};
export const make = ({ key, host, http }) => ({
  asks: !!key,
  async send(events) {
    const out = { taken: [], later: [], refused: [] }; if (!key) return { ...out, taken: events.map((e) => e.id) };
    for (let i = 0; i < events.length; i += AT_ONCE) {
      const some = events.slice(i, i + AT_ONCE), ids = some.map((e) => e.id);
      const batch = some.map((e) => ({ event: NAMES[e.name] || e.name, uuid: e.id, distinct_id: e.who, timestamp: new Date(e.at).toISOString(), properties: { ...(fields[e.name] || ((w) => w))(e.what, e), distinct_id: e.who, $process_person_profile: false, $geoip_disable: true } }));
      const r = await http.post((host || HOST) + '/batch/', { json: { api_key: key, batch } });
      (r.ok ? out.taken : r.again ? out.later : out.refused).push(...ids);
    }
    return out;
  },
});
