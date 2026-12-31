// one way out to the internet for every adapter: what went well, what is worth trying again, what is not
export const httpOver = (fetch, wait = 10000) => {
  const go = async (url, init) => {
    try { const r = await fetch(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(wait) }), text = await r.text(); let json = null; try { json = JSON.parse(text); } catch {} return { ok: r.ok, again: !r.ok && (r.status === 408 || r.status === 429 || r.status >= 500), json }; } catch { return { ok: false, again: true, json: null }; }
  };
  return { post: (url, { json, user }) => go(url, { method: 'POST', headers: { 'content-type': 'application/json', ...(user ? { authorization: 'Basic ' + Buffer.from(user + ':').toString('base64') } : {}) }, body: JSON.stringify(json) }), get: (url, { bearer } = {}) => go(url, { method: 'GET', headers: bearer ? { authorization: 'Token ' + bearer } : {} }) };
};
