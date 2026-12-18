// Relay: Worker -> this function -> Fixie (fixed IPs) -> Myrealtrip partner API.
// Env (set in Netlify UI, never in code): FIXIE_URL, RELAY_TOKEN, MRT_API_BASE, MRT_API_KEY.
import { fetch, ProxyAgent } from 'undici';

export const config = { path: '/mrt/*' };

export default async (req) => {
  const { FIXIE_URL, RELAY_TOKEN, MRT_API_BASE, MRT_API_KEY } = process.env;
  const missing = Object.entries({ FIXIE_URL, RELAY_TOKEN, MRT_API_BASE, MRT_API_KEY }).filter(([, v]) => !v).map(([k]) => k);
  if (missing.length) return new Response(`relay not configured: ${missing.join(',')}`, { status: 500 });
  if (req.headers.get('x-relay-token') !== RELAY_TOKEN) return new Response('forbidden', { status: 403 });

  const url = new URL(req.url);
  const target = new URL(url.pathname.replace(/^\/mrt/, '') + url.search, MRT_API_BASE);
  if (target.origin !== new URL(MRT_API_BASE).origin) return new Response('bad path', { status: 400 });

  const headers = { authorization: `Bearer ${MRT_API_KEY}` };
  for (const k of ['content-type', 'accept']) {
    const v = req.headers.get(k);
    if (v) headers[k] = v;
  }
  const body = ['GET', 'HEAD'].includes(req.method) ? undefined : await req.text();
  const res = await fetch(target, { method: req.method, headers, body, dispatcher: new ProxyAgent(FIXIE_URL) });
  return new Response(await res.text(), {
    status: res.status,
    headers: { 'content-type': res.headers.get('content-type') || 'application/json' },
  });
};
