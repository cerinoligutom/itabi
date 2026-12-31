// every setting of the server that has to do with an outside service, in one file. `required` is always written out
export const SETTINGS = {
  TELEMETRY_PROVIDER: { required: () => false, fallback: 'posthog' },
  TELEMETRY_KEY: { required: () => false, fallback: '' }, // empty: no reports at all, and the app never asks
  TELEMETRY_HOST: { required: () => false, fallback: '' }, // empty: the service’s own address in the EU
  RATES_PROVIDER: { required: () => false, fallback: 'frankfurter' },
  RATES_KEY: { required: (s, kinds) => !!kinds.rates[s.RATES_PROVIDER]?.needsKey, fallback: '' },
  RATES_HOST: { required: () => false, fallback: '' },
};
export function read(env, kinds) {
  const s = {}, wrong = [];
  for (const [k, d] of Object.entries(SETTINGS)) s[k] = env[k] || d.fallback;
  if (!kinds.usage[s.TELEMETRY_PROVIDER]) wrong.push(`TELEMETRY_PROVIDER: “${s.TELEMETRY_PROVIDER}” is not one of ${Object.keys(kinds.usage).join(', ')}`);
  if (!kinds.rates[s.RATES_PROVIDER]) wrong.push(`RATES_PROVIDER: “${s.RATES_PROVIDER}” is not one of ${Object.keys(kinds.rates).join(', ')}`);
  for (const [k, d] of Object.entries(SETTINGS)) if (d.required(s, kinds) && !s[k]) wrong.push(`${k} is required`);
  return { s, wrong };
}
