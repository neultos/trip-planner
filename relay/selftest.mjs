// Self-check: `node selftest.mjs` — fake upstream + local HTTP proxy, then calls the handler.
import http from 'node:http';
import net from 'node:net';
import assert from 'node:assert';

const up = http.createServer((q, s) => {
  s.setHeader('content-type', 'application/json');
  s.end(JSON.stringify({ path: q.url, auth: q.headers.authorization || null }));
}).listen(0, '127.0.0.1');

let tunnels = 0;
const proxy = http.createServer((q, s) => { s.statusCode = 405; s.end(); });
proxy.on('connect', (q, sock, head) => {
  tunnels++;
  const [h, p] = q.url.split(':');
  const c = net.connect(+p, h, () => {
    sock.write('HTTP/1.1 200 Connection Established\r\n\r\n');
    if (head?.length) c.write(head);
    c.pipe(sock); sock.pipe(c);
  });
}).listen(0, '127.0.0.1');

await new Promise((r) => setTimeout(r, 100));
process.env.FIXIE_URL = `http://127.0.0.1:${proxy.address().port}`;
process.env.RELAY_TOKEN = 't';
process.env.MRT_API_KEY = 'k';
process.env.MRT_API_BASE = `http://127.0.0.1:${up.address().port}`;
const { default: handler } = await import('./netlify/functions/mrt.mjs');

const ok = await handler(new Request('http://x/mrt/v1/links?a=1', { headers: { 'x-relay-token': 't', authorization: 'Bearer spoof' } }));
const body = await ok.json();
assert.equal(ok.status, 200);
assert.deepEqual(body, { path: '/v1/links?a=1', auth: 'Bearer k' });
assert.ok(tunnels > 0, 'went through proxy');
assert.equal((await handler(new Request('http://x/mrt/v1', { headers: { 'x-relay-token': 'no' } }))).status, 403);
assert.equal((await handler(new Request('http://x/mrt//evil.com/x', { headers: { 'x-relay-token': 't' } }))).status, 400);
console.log('selftest ok');
process.exit(0);
