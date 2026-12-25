// 위트립 카카오 로그인 서버 (Cloudflare Workers 무료)
// 카카오 로그인 → 카카오에 사용자 확인 → 파이어베이스 로그인 표(custom token)를 만들어 앱으로 돌려보냄.
//
// Cloudflare 설정 > 변수 및 비밀(Secret)에 넣을 값 (코드나 대화창에 적지 말 것):
//   KAKAO_REST_KEY       카카오 REST API 키
//   KAKAO_CLIENT_SECRET  카카오 Client Secret (사용 안 하면 비워 둠)
//   FIREBASE_SA          파이어베이스 서비스 계정 키 JSON 파일 내용 전체
//   TP_TOKEN             Travelpayouts API 토큰 (항공권 참고 가격)
//   RELAY_TOKEN          마이리얼트립 중계 서버(Netlify) 토큰 (마이링크 발급)
//   OPENAI_API_KEY       OpenAI API 키 (AI 일정 짜기, 없으면 /plan 꺼짐)

const BACK = ['https://neultos.github.io/trip-planner/', 'http://localhost:5178/']; // 로그인 뒤 돌아갈 수 있는 주소만

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    try {
      if (url.pathname === '/kakao/start') return start(url, env);
      if (url.pathname === '/kakao/callback') return await callback(url, env);
      if (url.pathname === '/flights') return await flights(url, req, env);
      if (url.pathname === '/files') return await files(url, req, env);
      if (url.pathname === '/mrt') return await mrt(url, env);
      if (url.pathname === '/tours') return await tours(url, req, env);
      if (url.pathname === '/plan') return await plan(req, env);
      return new Response('wetrip auth', { status: 200 });
    } catch (e) {
      console.log('auth error', e && e.stack || e);
      if (url.pathname === '/files') return new Response('error', { status: 500, headers: { 'Access-Control-Allow-Origin': ALLOW.includes(req.headers.get('Origin')) ? req.headers.get('Origin') : ALLOW[0] } });
      const back = backOf(url.searchParams.get('state')) || BACK[0];
      return Response.redirect(back + '#kakaoerr=' + encodeURIComponent('server'), 302);
    }
  }
};

// state = 앱이 만든 무작위값 | 돌아갈 주소
function backOf(state) {
  const back = (state || '').split('|')[1] || '';
  return BACK.includes(back) ? back : '';
}

function start(url, env) {
  const state = url.searchParams.get('state') || '', back = url.searchParams.get('back') || '';
  if (!/^[a-z0-9]{16,64}$/.test(state) || !BACK.includes(back)) return new Response('bad request', { status: 400 });
  const q = new URLSearchParams({ client_id: env.KAKAO_REST_KEY, redirect_uri: url.origin + '/kakao/callback', response_type: 'code', state: state + '|' + back });
  return Response.redirect('https://kauth.kakao.com/oauth/authorize?' + q, 302);
}

async function callback(url, env) {
  const state = url.searchParams.get('state') || '', back = backOf(state), code = url.searchParams.get('code');
  if (!back) return new Response('bad request', { status: 400 });
  const nonce = state.split('|')[0];
  if (!code) return Response.redirect(back + '#kakaoerr=' + encodeURIComponent(url.searchParams.get('error') || 'cancel') + '&s=' + nonce, 302);

  // 1) 받은 코드로 카카오 접근 토큰 받기
  const form = { grant_type: 'authorization_code', client_id: env.KAKAO_REST_KEY, redirect_uri: url.origin + '/kakao/callback', code };
  if (env.KAKAO_CLIENT_SECRET) form.client_secret = env.KAKAO_CLIENT_SECRET;
  const tr = await fetch('https://kauth.kakao.com/oauth/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=utf-8' }, body: new URLSearchParams(form)
  });
  const tk = await tr.json();
  if (!tk.access_token) throw new Error('kakao token: ' + JSON.stringify(tk));

  // 2) 카카오에 사용자 확인 (회원번호·닉네임)
  const me = await (await fetch('https://kapi.kakao.com/v2/user/me', { headers: { Authorization: 'Bearer ' + tk.access_token } })).json();
  if (!me.id) throw new Error('kakao me: ' + JSON.stringify(me));
  const name = (me.kakao_account?.profile?.nickname || me.properties?.nickname || '').slice(0, 12);

  // 3) 파이어베이스 로그인 표 만들기 (1시간 유효, 앱이 바로 씀)
  const token = await customToken(JSON.parse(env.FIREBASE_SA), 'kakao:' + me.id);
  // # 뒤에 붙여서 돌려보냄: # 뒤는 서버로 전송되지 않음
  return Response.redirect(back + '#kakao=' + token + '&s=' + nonce + '&n=' + encodeURIComponent(name), 302);
}

const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const b64uJson = o => b64u(new TextEncoder().encode(JSON.stringify(o)));

async function customToken(sa, uid) {
  const now = Math.floor(Date.now() / 1000);
  const head = b64uJson({ alg: 'RS256', typ: 'JWT' });
  const body = b64uJson({
    iss: sa.client_email, sub: sa.client_email, uid, iat: now, exp: now + 3600,
    aud: 'https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit'
  });
  const der = Uint8Array.from(atob(sa.private_key.replace(/-----[^-]+-----|\s/g, '')), c => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(head + '.' + body));
  return head + '.' + body + '.' + b64u(sig);
}

// 항공권 참고 최저가 (Aviasales 데이터 API: 최근 검색된 가격을 모아 둔 것이라 실시간 아님)
// /flights?from=ICN&to=KIX&a=2026-12-01&b=2026-12-04  (b 없으면 편도)
const ALLOW = ['https://neultos.github.io', 'http://localhost:5178'];
async function flights(url, req, env) {
  const o = req.headers.get('Origin') || '';
  const h = { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': ALLOW.includes(o) ? o : ALLOW[0], 'Cache-Control': 'public, max-age=3600', Vary: 'Origin' };
  const q = url.searchParams, from = q.get('from') || '', to = q.get('to') || '', a = q.get('a') || '', b = q.get('b') || '';
  const iata = /^[A-Z]{3}$/, day = /^\d{4}-\d{2}-\d{2}$/;
  if (q.has('m')) return await calendar(q, h, env, iata); // 달력: 한 달 날짜별 최저 참고가
  if (!iata.test(from) || !iata.test(to) || !day.test(a) || (b && !day.test(b))) return new Response('{"error":"bad"}', { status: 400, headers: h });
  const ask = async (d1, d2, limit) => {
    const p = new URLSearchParams({ origin: from, destination: to, departure_at: d1, currency: 'krw', sorting: 'price', limit: String(limit), one_way: String(!d2) });
    if (d2) p.set('return_at', d2);
    const r = await fetch('https://api.travelpayouts.com/aviasales/v3/prices_for_dates?' + p, { headers: { 'X-Access-Token': env.TP_TOKEN }, cf: { cacheTtl: 3600, cacheEverything: true } });
    return (await r.json()).data || [];
  };
  const shift = (d, k) => { const t = new Date(d + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + k); return t.toISOString().slice(0, 10); };
  const nights = b ? Math.round((Date.parse(b) - Date.parse(a)) / 864e5) : 0;
  // 출발 앞뒤 3일이 걸친 달(최대 2개)을 한 번씩 받아서 날짜별·항공사별로 묶음
  const months = [...new Set([shift(a, -3), a, shift(a, 3)].map(d => d.slice(0, 7)))];
  const [exactList, ...monthLists] = await Promise.all([ask(a, b, 5), ...months.map(m => ask(m, b ? shift(m + '-15', nights).slice(0, 7) : '', 1000))]);
  const all = monthLists.flat();
  const item = x => ({ price: x.price, airline: x.airline, no: x.flight_number || '', transfers: x.transfers, back: x.return_transfers ?? null, duration: x.duration_to || x.duration || 0, durBack: x.duration_back || 0,
    depart: x.departure_at, ret: x.return_at || '', link: 'https://www.aviasales.com' + x.link + (x.link.includes('?') ? '&' : '?') + 'marker=605632' });
  const exact = !!exactList.length;
  const gap = x => Math.abs(Date.parse(x.departure_at.slice(0, 10)) - Date.parse(a)); // 고른 출발일에 가까운 편부터
  const list = (exact ? exactList : all.slice().sort((x, y) => gap(x) - gap(y) || x.price - y.price).slice(0, 5)).map(item);
  // 날짜별: 출발일마다 최저가 (왕복이면 같은 박수 우선, 없으면 귀국일 상관없이)
  const days = [-3, -2, -1, 0, 1, 2, 3].map(k => {
    const d = shift(a, k), on = all.filter(x => x.departure_at.slice(0, 10) === d);
    const same = b ? on.filter(x => x.return_at && x.return_at.slice(0, 10) === shift(d, nights)) : on;
    const best = (same.length ? same : on).sort((x, y) => x.price - y.price)[0];
    return { d, price: best ? best.price : null, same: !!same.length };
  });
  // 항공사별: 여행 날짜에 맞는 편이 있으면 그것, 없으면 그 달에서 항공사마다 최저가
  const pool = exact ? exactList.concat(all.filter(x => x.departure_at.slice(0, 10) === a)) : all, seen = new Map();
  for (const x of pool.slice().sort((x, y) => x.price - y.price)) if (!seen.has(x.airline)) seen.set(x.airline, x);
  const airlines = [...seen.values()].slice(0, 6).map(item);
  const out = { exact, list, days, airlines, ...(list[0] || { price: null }) }; // price 등은 옛 화면용
  return new Response(JSON.stringify(out), { headers: h });
}

// 일정 첨부 파일 (같은 여행 링크를 가진 사람끼리 공유)
// 앱이 파일을 700KB 조각(base64)으로 나눠 보내면 파이어베이스 tripfiles/{여행}_{파일}_{조각} 에 저장.
// tripfiles 는 앱(브라우저)에서 직접 못 읽게 규칙에 없음 → 이 서버(관리자 권한)만 읽고 씀.
// 여행 ID(32자, 추측 불가)를 아는 사람 = 그 여행을 열 수 있는 사람 = 첨부도 볼 수 있음.
let gTok = null;
async function gToken(sa) {
  if (gTok && gTok.exp > Date.now() + 60e3) return gTok.v;
  const now = Math.floor(Date.now() / 1000);
  const head = b64uJson({ alg: 'RS256', typ: 'JWT' });
  const body = b64uJson({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/datastore', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 });
  const der = Uint8Array.from(atob(sa.private_key.replace(/-----[^-]+-----|\s/g, '')), c => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(head + '.' + body));
  const r = await (await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: head + '.' + body + '.' + b64u(sig) }) })).json();
  if (!r.access_token) throw new Error('google token: ' + JSON.stringify(r));
  gTok = { v: r.access_token, exp: Date.now() + (r.expires_in || 3600) * 1000 };
  return gTok.v;
}
const tripOk = new Set(); // 이번 실행에서 있는 것으로 확인한 여행
async function files(url, req, env) {
  const o = req.headers.get('Origin') || '';
  const h = { 'Access-Control-Allow-Origin': ALLOW.includes(o) ? o : ALLOW[0], 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', Vary: 'Origin' };
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: h });
  const q = url.searchParams, trip = q.get('trip') || '', id = q.get('id') || '', i = +q.get('i'), act = q.get('a') || 'get';
  if (!/^[0-9a-f]{32}$/.test(trip) || !/^[0-9a-f]{16}$/.test(id) || !Number.isInteger(i) || i < 0 || i >= 20) return new Response('bad', { status: 400, headers: h });
  const sa = JSON.parse(env.FIREBASE_SA), tok = await gToken(sa);
  const base = `https://firestore.googleapis.com/v1/projects/${sa.project_id}/databases/default/documents/`;
  const doc = `${base}tripfiles/${trip}_${id}_${i}`, auth = { Authorization: 'Bearer ' + tok };
  if (act === 'get' && req.method === 'GET') {
    const r = await fetch(doc + '?mask.fieldPaths=data', { headers: auth });
    if (!r.ok) return new Response('not found', { status: 404, headers: h });
    // 파이어베이스 응답(JSON) 그대로 넘김: 큰 파일을 여기서 풀면 무료 CPU 한도를 넘을 수 있음
    return new Response(r.body, { headers: { ...h, 'Content-Type': 'application/json', 'Cache-Control': 'private, max-age=86400' } });
  }
  if (req.method !== 'POST') return new Response('bad', { status: 405, headers: h });
  if (!tripOk.has(trip)) {
    const r = await fetch(`${base}trips/${trip}?mask.fieldPaths=updated`, { headers: auth });
    if (!r.ok) return new Response('no trip ' + r.status, { status: 404, headers: h });
    tripOk.add(trip);
  }
  if (act === 'put') {
    const b64 = await req.text();
    if (!b64 || b64.length > 960000 || !/^[A-Za-z0-9+/]+=*$/.test(b64)) return new Response('bad body', { status: 400, headers: h });
    const r = await fetch(doc, { method: 'PATCH', headers: { ...auth, 'Content-Type': 'application/json' },
      body: JSON.stringify({ fields: { trip: { stringValue: trip }, data: { bytesValue: b64 } } }) });
    return new Response(r.ok ? 'ok' : 'fail', { status: r.ok ? 200 : 502, headers: h });
  }
  if (act === 'del') { // i = 조각 수
    await Promise.all(Array.from({ length: i }, (_, k) => fetch(`${base}tripfiles/${trip}_${id}_${k}`, { method: 'DELETE', headers: auth })));
    return new Response('ok', { headers: h });
  }
  return new Response('bad', { status: 400, headers: h });
}

// /flights?from=ICN&to=HKG&m=2026-12&n=5  (n 없으면 편도) → { days: { '2026-12-02': { p: 320000, same: true } } }
// 출발일마다 최저가. 왕복이면 같은 박수(n박) 값을 먼저, 없으면 박수가 다른 값(same:false)
async function calendar(q, h, env, iata) {
  const from = q.get('from') || '', to = q.get('to') || '', m = q.get('m') || '', n = q.get('n') || '';
  if (!iata.test(from) || !iata.test(to) || !/^\d{4}-\d{2}$/.test(m) || (n && !/^\d{1,2}$/.test(n))) return new Response('{"error":"bad"}', { status: 400, headers: h });
  const shift = (d, k) => { const t = new Date(d + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + k); return t.toISOString().slice(0, 10); };
  // 귀국이 다음 달로 넘어가는 표도 받도록 귀국 달은 두 개 물어봄
  const rets = n ? [...new Set([shift(m + '-01', +n), shift(m + '-28', +n)].map(d => d.slice(0, 7)))] : [''];
  const lists = await Promise.all(rets.map(async r => {
    const p = new URLSearchParams({ origin: from, destination: to, departure_at: m, currency: 'krw', sorting: 'price', limit: '1000', one_way: String(!n) });
    if (r) p.set('return_at', r);
    const res = await fetch('https://api.travelpayouts.com/aviasales/v3/prices_for_dates?' + p, { headers: { 'X-Access-Token': env.TP_TOKEN }, cf: { cacheTtl: 3600, cacheEverything: true } });
    return (await res.json()).data || [];
  }));
  const days = {};
  for (const x of lists.flat()) {
    const d = x.departure_at.slice(0, 10), same = !n || (x.return_at || '').slice(0, 10) === shift(d, +n), o = days[d];
    if (!o || (same && !o.same) || (same === o.same && x.price < o.p)) days[d] = { p: x.price, same };
  }
  return new Response(JSON.stringify({ days }), { headers: h });
}

// /mrt?u=https://www.myrealtrip.com/search?q=도쿄 → 마이링크(myrealt.rip)로 이동. 만든 링크는 파이어베이스 mylinks에 저장해 재사용
// 중계(Fixie 고정 IP)는 월 500회라 한 주소당 한 번만 발급. 실패하면 원래 주소로 보내 예약은 그대로 됨
const RELAY = 'https://trip-planner-7nkw.netlify.app/mrt';
async function mrt(url, env) {
  const u = url.searchParams.get('u') || '';
  let t;
  try { t = new URL(u); } catch { return new Response('bad', { status: 400 }); }
  // 도시 검색 주소와 투어 상품 주소만 받음: 아무 주소나 받으면 남이 발급 횟수를 써 버릴 수 있음
  const q = t.searchParams.get('q') || '';
  const search = t.origin === 'https://www.myrealtrip.com' && t.pathname === '/search' && [...t.searchParams.keys()].join() === 'q' && q && q.length <= 40;
  const product = t.origin === 'https://experiences.myrealtrip.com' && /^\/products\/\d{1,12}$/.test(t.pathname) && !t.search;
  if (!search && !product) return new Response('bad', { status: 400 });
  const target = t.href;
  try {
    const sa = JSON.parse(env.FIREBASE_SA), auth = { Authorization: 'Bearer ' + await gToken(sa) };
    const id = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(target)))].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
    const doc = `https://firestore.googleapis.com/v1/projects/${sa.project_id}/databases/default/documents/mylinks/${id}`;
    const got = await fetch(doc + '?mask.fieldPaths=link', { headers: auth });
    let link = got.ok ? (await got.json()).fields?.link?.stringValue : '';
    if (!link && env.RELAY_TOKEN) {
      const r = await fetch(RELAY + '/v1/mylink', { method: 'POST', headers: { 'x-relay-token': env.RELAY_TOKEN, 'content-type': 'application/json' }, body: JSON.stringify({ targetUrl: target }) });
      const m = r.ok ? (await r.json()).data?.mylink || '' : '';
      if (!m) console.log('mylink fail', r.status);
      if (/^https:\/\/myrealt\.rip\//.test(m)) {
        link = m;
        await fetch(doc, { method: 'PATCH', headers: { ...auth, 'Content-Type': 'application/json' },
          body: JSON.stringify({ fields: { u: { stringValue: target }, link: { stringValue: m }, at: { timestampValue: new Date().toISOString() } } }) });
      }
    }
    if (link) return Response.redirect(link, 302);
  } catch (e) { console.log('mrt error', e && e.stack || e); }
  return Response.redirect(target, 302);
}

// /tours?city=도쿄 → 마이리얼트립 인기 투어·티켓 6개. 도시마다 7일에 한 번만 새로 받아 파이어베이스 tours에 저장
// 새로 받기가 실패하면 저장해 둔 옛 목록을 그대로 줌
async function tours(url, req, env) {
  const o = req.headers.get('Origin') || '';
  const h = { 'Access-Control-Allow-Origin': ALLOW.includes(o) ? o : ALLOW[0], 'Content-Type': 'application/json', Vary: 'Origin' };
  const city = (url.searchParams.get('city') || '').trim();
  // shortcut: 아무 도시 이름이나 받음(발급 횟수 낭비 가능), 남용이 보이면 도시 목록으로 제한
  if (!city || city.length > 20 || /[<>"]/.test(city)) return new Response('{"items":[]}', { status: 400, headers: h });
  const sa = JSON.parse(env.FIREBASE_SA), auth = { Authorization: 'Bearer ' + await gToken(sa) };
  const id = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(city)))].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
  const doc = `https://firestore.googleapis.com/v1/projects/${sa.project_id}/databases/default/documents/tours/${id}`;
  const got = await fetch(doc + '?mask.fieldPaths=items&mask.fieldPaths=at', { headers: auth });
  const f = got.ok ? (await got.json()).fields || {} : {};
  const old = f.items?.stringValue || '', fresh = Date.now() - Date.parse(f.at?.timestampValue || 0) < 7 * 864e5;
  if (old && fresh) return new Response(old, { headers: { ...h, 'Cache-Control': 'public, max-age=3600' } });
  try {
    const r = await fetch(RELAY + '/v1/products/tna/search', { method: 'POST', headers: { 'x-relay-token': env.RELAY_TOKEN, 'content-type': 'application/json' },
      body: JSON.stringify({ keyword: city, sort: 'selling_count_desc', page: 1, size: 6 }) });
    if (!r.ok) throw new Error('tna ' + r.status);
    const items = ((await r.json()).data?.items || []).filter(x => /^https:\/\/experiences\.myrealtrip\.com\/products\/\d+$/.test(x.productUrl || '')).map(x => ({
      name: x.itemName, cat: x.category || '', price: x.salePrice || 0, score: x.reviewScore || 0, count: x.reviewCount || 0,
      img: /^https:\/\//.test(x.imageUrl || '') ? x.imageUrl : '', url: x.productUrl }));
    const body = JSON.stringify({ items });
    await fetch(doc, { method: 'PATCH', headers: { ...auth, 'Content-Type': 'application/json' },
      body: JSON.stringify({ fields: { city: { stringValue: city }, items: { stringValue: body }, at: { timestampValue: new Date().toISOString() } } }) });
    return new Response(body, { headers: { ...h, 'Cache-Control': 'public, max-age=3600' } });
  } catch (e) {
    console.log('tours fail', e && e.message || e);
    return new Response(old || '{"items":[]}', { headers: h });
  }
}

// /plan (POST {city, country, days, start, note}) → OpenAI가 짠 날짜별 장소 {days:[[{name, query, time, type, memo}]]}
// 크레딧 보호: 하루 전체 PLAN_DAILY_MAX번(기본 100)까지, 파이어베이스 aiplan/날짜 에 횟수 저장
export const planInput = b => {
  const city = String(b.city || '').trim().slice(0, 30), country = String(b.country || '').trim().slice(0, 30);
  const days = Math.min(Math.max(parseInt(b.days) || 0, 1), 10), note = String(b.note || '').trim().slice(0, 200);
  const start = /^\d{4}-\d{2}-\d{2}$/.test(b.start || '') ? b.start : '';
  if (!city && !country || /[<>]/.test(city + country)) return null;
  return { city, country, days, start, note };
};
export const planOutput = (j, days) => (Array.isArray(j?.days) ? j.days : []).slice(0, days).map(d => (Array.isArray(d?.places) ? d.places : []).slice(0, 7)
  .filter(x => x && typeof x.name === 'string' && x.name.trim()).map(x => ({
    name: x.name.trim().slice(0, 60), query: String(x.query || x.name).slice(0, 80), memo: String(x.memo || '').slice(0, 120),
    time: /^([01]\d|2[0-3]):[0-5]\d$/.test(x.time || '') ? x.time : '', type: ['명소', '식당', '카페', '쇼핑', '숙소', '기타'].includes(x.type) ? x.type : '명소' })));
async function plan(req, env) {
  const o = req.headers.get('Origin') || '';
  const h = { 'Access-Control-Allow-Origin': ALLOW.includes(o) ? o : ALLOW[0], 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Content-Type': 'application/json', Vary: 'Origin' };
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: h });
  if (req.method !== 'POST' || !ALLOW.includes(o)) return new Response('{"error":"bad"}', { status: 405, headers: h });
  if (!env.OPENAI_API_KEY) return new Response('{"error":"off"}', { status: 503, headers: h });
  const inp = planInput(await req.json().catch(() => ({})));
  if (!inp) return new Response('{"error":"bad"}', { status: 400, headers: h });
  const sa = JSON.parse(env.FIREBASE_SA), auth = { Authorization: 'Bearer ' + await gToken(sa) };
  const doc = `https://firestore.googleapis.com/v1/projects/${sa.project_id}/databases/default/documents/aiplan/${new Date().toISOString().slice(0, 10)}`;
  const got = await fetch(doc, { headers: auth }), n = got.ok ? +((await got.json()).fields?.n?.integerValue || 0) : 0;
  // shortcut: 읽고 쓰기 사이 경쟁은 막지 않음(몇 번 넘칠 수 있음), 많이 쓰이면 트랜잭션으로
  if (n >= (+env.PLAN_DAILY_MAX || 100)) return new Response('{"error":"limit"}', { status: 429, headers: h });
  await fetch(doc, { method: 'PATCH', headers: { ...auth, 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: { n: { integerValue: String(n + 1) } } }) });
  const where = [inp.city, inp.country].filter(Boolean).join(', ');
  const r = await fetch('https://api.openai.com/v1/chat/completions', { method: 'POST',
    headers: { Authorization: 'Bearer ' + env.OPENAI_API_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: env.OPENAI_MODEL || 'gpt-4o-mini', temperature: 0.7, max_tokens: 3000, response_format: { type: 'json_object' },
      messages: [{ role: 'system', content: '너는 한국인 여행자를 위한 여행 일정 전문가야. 실제로 있는 유명하고 평이 좋은 장소만 고르고, 하루 동선이 가깝게 이어지도록 순서를 정해. 하루 4~6곳(식사 포함). JSON으로만 답해: {"days":[{"places":[{"name":"한국어 장소 이름","query":"지도 검색용 현지어/영어 정식 이름","time":"HH:MM","type":"명소|식당|카페|쇼핑|기타","memo":"한 줄 팁"}]}]}' },
        { role: 'user', content: `여행지: ${where}
일수: ${inp.days}일${inp.start ? `
시작일: ${inp.start}` : ''}${inp.note ? `
요청: ${inp.note}` : ''}` }] }) });
  if (!r.ok) { console.log('plan openai', r.status, (await r.text()).slice(0, 300)); return new Response('{"error":"ai"}', { status: 502, headers: h }); }
  const j = JSON.parse((await r.json()).choices?.[0]?.message?.content || '{}');
  return new Response(JSON.stringify({ days: planOutput(j, inp.days) }), { headers: h });
}
