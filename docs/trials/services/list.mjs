// the public list: what may be reported, and what each field may say. The server drops the rest before any service sees it
const oneOf = (...x) => (v) => x.includes(v), code = (v) => typeof v === 'string' && /^[a-z][a-z0-9_.-]{0,39}$/.test(v), whole = (max) => (v) => Number.isInteger(v) && v >= 0 && v <= max, yes = (v) => typeof v === 'boolean';
export const LIST = {
  saved: { took: oneOf('0-5s', '5-15s', '15-60s', 'longer'), how: oneOf('typed', 'repeated', 'line'), offline: yes },
  feature_used: { feature: code },
  broke: { code, place: code, app: (v) => /^\d+\.\d+\.\d+$/.test(v), ios: (v) => /^\d+(\.\d+)?$/.test(v) },
  assistant_call: { tool: code, failed: yes, code, ms: whole(600000), client: oneOf('claude', 'chatgpt', 'other') },
};
export const clean = (events) => events.flatMap((e) => {
  const may = Object.hasOwn(LIST, e.name) ? LIST[e.name] : null; if (!may || typeof e.id !== 'string' || !/^[0-9a-f-]{36}$/.test(e.id) || !/^[0-9a-f]{32}$/.test(e.who) || !Number.isInteger(e.at)) return [];
  return [{ id: e.id, name: e.name, who: e.who, at: e.at, what: Object.fromEntries(Object.entries(e.what || {}).filter(([k, v]) => Object.hasOwn(may, k) && may[k](v))) }];
});
