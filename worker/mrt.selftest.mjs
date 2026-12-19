// Self-check: `node mrt.selftest.mjs` — /mrt 경로를 가짜 fetch로 확인 (실제 중계·파이어베이스 안 부름)
import assert from 'node:assert';
import { generateKeyPairSync } from 'node:crypto';
const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
const store = {}, calls = [];
globalThis.fetch = async (u, o = {}) => {
  u = String(u); calls.push(u);
  if (u.includes('oauth2')) return Response.json({ access_token: 'g', expires_in: 3600 });
  if (u.includes('/mylinks/')) {
    const id = u.split('/mylinks/')[1].split('?')[0];
    if (o.method === 'PATCH') { store[id] = JSON.parse(o.body).fields; return new Response('{}'); }
    return store[id] ? Response.json({ fields: { link: store[id].link } }) : new Response('', { status: 404 });
  }
  if (u.includes('netlify')) { assert.equal(o.headers['x-relay-token'], 'r'); return Response.json({ data: { mylink: 'https://myrealt.rip/abc', mylinkId: 1 } }, { status: 201 }); }
  throw new Error('unexpected ' + u);
};
const { default: w } = await import('./kakao-auth.js');
const env = { FIREBASE_SA: JSON.stringify({ client_email: 'a@b', private_key: privateKey, project_id: 'p' }), RELAY_TOKEN: 'r' };
const go = u => w.fetch(new Request('https://x/mrt?u=' + encodeURIComponent(u)), env);
const t = 'https://www.myrealtrip.com/search?q=' + encodeURIComponent('도쿄');
let r = await go(t);
assert.equal(r.status, 302); assert.equal(r.headers.get('location'), 'https://myrealt.rip/abc');
const relayed = calls.filter(c => c.includes('netlify')).length;
r = await go(t); // 두 번째는 저장된 링크 재사용
assert.equal(r.headers.get('location'), 'https://myrealt.rip/abc');
assert.equal(calls.filter(c => c.includes('netlify')).length, relayed, 'reused, no 2nd relay call');
assert.equal((await go('https://evil.com/search?q=a')).status, 400);
assert.equal((await go('https://www.myrealtrip.com/offers/1')).status, 400);
assert.equal((await go(t + '&x=1')).status, 400);
// 토큰 없으면 원래 주소로
r = await w.fetch(new Request('https://x/mrt?u=' + encodeURIComponent('https://www.myrealtrip.com/search?q=os')), { ...env, RELAY_TOKEN: '' });
assert.equal(r.headers.get('location'), 'https://www.myrealtrip.com/search?q=os');
console.log('mrt selftest ok');
