// Self-check: `node mrt.selftest.mjs` — /mrt 경로를 가짜 fetch로 확인 (실제 중계·파이어베이스 안 부름)
import assert from 'node:assert';
import { generateKeyPairSync } from 'node:crypto';
const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
const store = {}, calls = []; let tna = 0, tnaFail = false;
globalThis.fetch = async (u, o = {}) => {
  u = String(u); calls.push(u);
  if (u.includes('oauth2')) return Response.json({ access_token: 'g', expires_in: 3600 });
  const col = u.includes('/mylinks/') ? '/mylinks/' : u.includes('/tours/') ? '/tours/' : '';
  if (col) {
    const id = col + u.split(col)[1].split('?')[0];
    if (o.method === 'PATCH') { store[id] = JSON.parse(o.body).fields; return new Response('{}'); }
    return store[id] ? Response.json({ fields: store[id] }) : new Response('', { status: 404 });
  }
  if (u.includes('tna/search')) { tna++; if (tnaFail) return new Response('x', { status: 500 }); return Response.json({ data: { items: [
    { itemName: '스카이트리', category: '티켓', salePrice: 20000, reviewScore: 4.8, reviewCount: 10, imageUrl: 'https://img/x.jpg', productUrl: 'https://experiences.myrealtrip.com/products/123' },
    { itemName: 'bad', productUrl: 'https://evil.com/p' }] } }); }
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
// 투어 상품 주소도 마이링크로
assert.equal((await go('https://experiences.myrealtrip.com/products/123')).headers.get('location'), 'https://myrealt.rip/abc');
assert.equal((await go('https://experiences.myrealtrip.com/products/123?x=1')).status, 400);
// /tours: 첫 번은 받아 저장, 두 번째는 저장분, 오래되면 새로 받다가 실패해도 옛 목록
const tr = c => w.fetch(new Request('https://x/tours?city=' + encodeURIComponent(c), { headers: { Origin: 'https://neultos.github.io' } }), env);
let j = await (await tr('도쿄')).json();
assert.equal(j.items.length, 1); assert.equal(j.items[0].name, '스카이트리'); assert.equal(tna, 1);
await tr('도쿄'); assert.equal(tna, 1, 'cached');
const k = Object.keys(store).find(x => x.startsWith('/tours/')); store[k].at = { timestampValue: '2020-01-01T00:00:00Z' }; tnaFail = true;
j = await (await tr('도쿄')).json(); assert.equal(tna, 2); assert.equal(j.items[0].name, '스카이트리', 'stale on fail');
assert.equal((await tr('')).status, 400);
console.log('mrt selftest ok');
