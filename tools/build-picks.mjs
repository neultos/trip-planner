// 큐레이션 추천 일정 만들기 → picks.json (홈 추천 일정, '내 여행으로 가져오기'에서 씀)
// 일정·메모는 위트립이 직접 쓴 것. 좌표만 위키데이터(CC0)에서, 위키 문서가 없는 곳은 OpenStreetMap(ODbL, 출처 표시)에서 받음. 구글 장소 정보는 저장하지 않음.
// 장소 형식은 cleanTrip()이 받는 백업 형식과 같음 → 가져올 때 start만 정해서 cleanTrip({...pick, start})
// 실행: node tools/build-picks.mjs
import { writeFileSync } from 'node:fs';

const UA = { 'User-Agent': 'wetrip-picks-builder/1.0 (travel itinerary app)' };
// [이름, 위키백과 제목(en: 또는 ko:) 또는 osm:검색어, 종류, 시간, 이동, 메모]
const PICKS = [
  { id: 'hk-first', city: '홍콩', country: '홍콩', abroad: 1, title: '홍콩 첫 여행 3박 4일', line: '야경·피크·딤섬, 처음이면 이 순서', tags: ['도시 산책', '맛있는 여행'], best: [10, 11, 12, 1, 2, 3, 4],
    center: [22.30, 114.17], days: [
    [['침사추이 시계탑', 'en:Clock Tower, Hong Kong', '명소', '15:00', '', '공항에서 AEL·버스로 와서 짐 풀고 가볍게 시작해요'],
     ['스타의 거리', 'en:Avenue of Stars, Hong Kong', '명소', '17:30', '도보', '해 질 녘 홍콩섬 스카이라인이 가장 예뻐요'],
     ['심포니 오브 라이트', 'en:A Symphony of Lights', '명소', '20:00', '도보', '매일 밤 8시 빛 쇼. 스타의 거리 바닷가에서 봐요'],
     ['템플 스트리트 야시장', 'en:Temple Street, Hong Kong', '쇼핑', '21:00', '지하철', '야시장 구경하고 길거리 음식으로 야식']],
    [['피크트램', 'en:Peak Tram', '이동', '09:00', '지하철', '아침 일찍 가야 줄이 짧아요. 오른쪽 자리가 전망 좋아요'],
     ['빅토리아 피크', 'en:Victoria Peak', '명소', '09:30', '', '스카이테라스428 전망대. 맑은 오전이 사진 잘 나와요'],
     ['미드레벨 에스컬레이터', 'en:Central–Mid-Levels escalator', '명소', '12:00', '버스', '세계에서 가장 긴 야외 에스컬레이터, 소호 골목 구경'],
     ['타이쿤', 'en:Tai Kwun', '명소', '14:00', '도보', '옛 경찰서를 고친 복합 문화 공간, 무료 전시'],
     ['스타페리', 'osm:Star Ferry Pier, Tsim Sha Tsui', '이동', '17:00', '도보', '센트럴 부두에서 타고 침사추이에 내려요. 10분, 가장 싸고 낭만적인 바다 건너기']],
    [['옹핑 360 케이블카', 'en:Ngong Ping 360', '이동', '09:30', '지하철', '퉁청역에서 타요. 바닥이 투명한 크리스털 캐빈도 있어요'],
     ['천단대불', 'en:Tian Tan Buddha', '명소', '10:30', '', '268계단 올라 대불 앞에서 란타우 섬 전망'],
     ['타이오 어촌', 'en:Tai O', '명소', '13:30', '버스', '수상가옥 마을, 운 좋으면 분홍 돌고래 보트 투어']],
    [['몽콕 여인가', "en:Ladies' Market", '쇼핑', '10:00', '지하철', '기념품·잡화 거리. 가격은 흥정해도 돼요'],
     ['홍콩국제공항', 'en:Hong Kong International Airport', '항공', '15:00', '지하철', 'AEL 타면 시내에서 25분 안팎']]] },

  { id: 'osaka-kyoto', city: '오사카', country: '일본', abroad: 1, title: '오사카·교토 3박 4일', line: '먹방 도시와 천년 고도를 한 번에', tags: ['도시 산책', '맛있는 여행'], best: [3, 4, 5, 10, 11, 12],
    center: [34.69, 135.50], days: [
    [['구로몬 시장', 'osm:Kuromon Ichiba Market, Osaka', '식당', '13:00', '지하철', '오사카의 부엌. 해산물 꼬치·과일로 점심'],
     ['도톤보리', 'en:Dōtonbori', '명소', '17:00', '도보', '글리코 간판 앞 사진, 타코야키·오코노미야키 거리'],
     ['신사이바시스지 상점가', 'osm:Shinsaibashisuji Shopping Street', '쇼핑', '19:30', '도보', '지붕 덮인 쇼핑 거리라 비 와도 괜찮아요']],
    [['오사카성', 'en:Osaka Castle', '명소', '09:30', '지하철', '천수각 전망대, 공원 산책까지 2시간'],
     ['우메다 스카이빌딩', 'en:Umeda Sky Building', '명소', '17:00', '지하철', '공중정원 전망대에서 노을과 야경']],
    [['후시미 이나리 신사', 'en:Fushimi Inari-taisha', '명소', '08:30', '기차', '천 개의 도리이. 아침 일찍이 사람 적어요'],
     ['기요미즈데라', 'en:Kiyomizu-dera', '명소', '11:30', '버스', '나무 무대에서 교토 시내 전망, 니넨자카·산넨자카 골목'],
     ['기온 하나미코지', 'en:Gion', '명소', '16:00', '도보', '옛 찻집 거리, 해 질 무렵 분위기가 좋아요']],
    [['신세카이·츠텐카쿠', 'en:Tsūtenkaku', '명소', '10:00', '지하철', '레트로 거리에서 쿠시카츠로 마지막 식사'],
     ['간사이 국제공항', 'en:Kansai International Airport', '항공', '15:00', '기차', '난카이 특급 라피트로 40분 안팎']]] },

  { id: 'tokyo-first', city: '도쿄', country: '일본', abroad: 1, title: '도쿄 첫 여행 3박 4일', line: '옛 도쿄와 요즘 도쿄를 고루', tags: ['도시 산책'], best: [3, 4, 5, 10, 11, 12],
    center: [35.68, 139.76], days: [
    [['센소지', 'en:Sensō-ji', '명소', '14:00', '지하철', '가미나리몬과 나카미세 거리 간식'],
     ['도쿄 스카이트리', 'en:Tokyo Skytree', '명소', '17:00', '도보', '해 지기 전에 올라가면 낮·노을·야경을 다 봐요']],
    [['메이지 신궁', 'en:Meiji Shrine', '명소', '09:00', '지하철', '도심 속 큰 숲길 산책'],
     ['다케시타 거리', 'en:Takeshita Street', '쇼핑', '11:00', '도보', '하라주쿠 길거리 간식과 소품 가게'],
     ['오모테산도', 'en:Omotesandō', '쇼핑', '13:00', '도보', '건축이 멋진 명품 거리, 골목 카페'],
     ['시부야 스크램블 교차로', 'en:Shibuya Crossing', '명소', '17:00', '도보', '세계에서 가장 붐비는 횡단보도'],
     ['시부야 스카이', 'en:Shibuya Scramble Square', '명소', '18:00', '도보', '옥상 전망대 야경, 예약하고 가요']],
    [['쓰키지 장외시장', 'osm:Tsukiji Outer Market, Tokyo', '식당', '08:30', '지하철', '아침으로 초밥·계란말이'],
     ['긴자', 'en:Ginza', '쇼핑', '11:00', '도보', '백화점과 큰 매장이 모인 쇼핑 거리'],
     ['오다이바', 'osm:Odaiba Seaside Park', '명소', '16:00', '기차', '레인보우 브리지 야경, 유리카모메 타고 가요']],
    [['우에노 공원', 'en:Ueno Park', '명소', '09:30', '지하철', '박물관·동물원이 모인 공원'],
     ['아메요코 시장', 'en:Ameya-Yokochō', '쇼핑', '11:00', '도보', '과자·약·잡화 기념품 사기 좋아요'],
     ['나리타 국제공항', 'en:Narita International Airport', '항공', '15:00', '기차', '우에노에서 스카이라이너로 40분 안팎']]] },

  { id: 'taipei-first', city: '타이베이', country: '대만', abroad: 1, title: '타이베이·지우펀 3박 4일', line: '야시장과 근교 소도시까지', tags: ['도시 산책', '맛있는 여행'], best: [10, 11, 12, 1, 2, 3, 4],
    center: [25.05, 121.53], days: [
    [['중정기념당', 'en:Chiang Kai-shek Memorial Hall', '명소', '14:00', '지하철', '정각마다 근위병 교대식'],
     ['융캉제', 'osm:Yongkang Street, Taipei', '식당', '16:00', '도보', '망고빙수·우육면·딤섬 맛집 거리'],
     ['스린 야시장', 'en:Shilin Night Market', '식당', '19:00', '지하철', '타이베이에서 가장 큰 야시장']],
    [['예류 지질공원', 'en:Yehliu', '명소', '09:30', '버스', '여왕머리 바위. 근교 투어 버스로 묶어 가면 편해요'],
     ['스펀', 'osm:Shifen Old Street', '명소', '13:00', '버스', '기찻길 위에서 천등 날리기'],
     ['지우펀', 'en:Jiufen', '명소', '16:30', '버스', '홍등 켜지는 해 질 녘이 가장 예뻐요']],
    [['국립고궁박물원', 'en:National Palace Museum', '명소', '09:30', '버스', '중국 황실 보물, 2~3시간 잡아요'],
     ['샹산', 'osm:Xiangshan, Taipei', '명소', '16:30', '지하철', '20분 계단 오르면 타이베이 101 정면 노을'],
     ['타이베이 101', 'en:Taipei 101', '명소', '19:00', '도보', '전망대 야경, 지하 푸드코트에 딘타이펑']],
    [['룽산쓰', 'en:Lungshan Temple (Taipei)', '명소', '10:00', '지하철', '타이베이에서 가장 오래된 사원'],
     ['시먼딩', 'en:Ximending', '쇼핑', '11:30', '도보', '마지막 쇼핑과 간식'],
     ['타오위안 국제공항', 'en:Taoyuan International Airport', '항공', '15:00', '지하철', '공항철도 직행으로 40분 안팎']]] },

  { id: 'danang-hoian', city: '다낭', country: '베트남', abroad: 1, title: '다낭·호이안 3박 4일', line: '바다에서 쉬고 등불 마을 산책', tags: ['휴양과 쉼', '자연 속으로'], best: [2, 3, 4, 5, 6, 7, 8],
    center: [16.05, 108.22], days: [
    [['미케 비치', 'osm:My Khe Beach, Da Nang', '명소', '15:00', '택시', '숙소 근처 해변에서 쉬며 시작'],
     ['한 시장', 'osm:Han Market, Da Nang', '쇼핑', '18:00', '택시', '과일·커피·기념품'],
     ['용다리', 'en:Dragon Bridge (Da Nang)', '명소', '21:00', '도보', '주말(토·일) 밤 9시 용이 불과 물을 뿜어요']],
    [['바나힐', 'en:Bà Nà Hills', '명소', '09:00', '택시', '거대한 손 골든 브리지와 케이블카. 하루 코스예요']],
    [['오행산', 'osm:Marble Mountains, Da Nang', '명소', '09:00', '택시', '동굴 사원과 정상 전망'],
     ['호이안 구시가지', 'osm:Hoi An Ancient Town', '명소', '15:00', '택시', '노란 벽 골목, 저녁엔 등불이 켜져요'],
     ['내원교', 'en:Japanese Covered Bridge', '명소', '17:00', '도보', '호이안 상징, 베트남 지폐 속 다리'],
     ['투본강 소원등', 'osm:Hoi An Night Market', '명소', '19:00', '도보', '야시장 앞 강가에서 배 타고 소원등 띄우기']],
    [['영응사', 'osm:Linh Ung Pagoda, Son Tra', '명소', '09:00', '택시', '선짜 반도의 큰 해수관음상과 바다 전망'],
     ['다낭 대성당', 'osm:Da Nang Cathedral', '명소', '11:00', '택시', '분홍 성당 앞 사진'],
     ['다낭 국제공항', 'en:Da Nang International Airport', '항공', '14:00', '택시', '시내에서 10분 거리라 여유 있어요']]] },

  { id: 'jeju-east-west', city: '제주', country: '대한민국', abroad: 0, title: '제주 동쪽·서쪽 2박 3일', line: '렌터카로 해안 따라 한 바퀴', tags: ['휴양과 쉼', '자연 속으로'], best: [4, 5, 6, 9, 10, 11],
    center: [33.38, 126.55], days: [
    [['성산일출봉', 'ko:성산일출봉', '명소', '11:00', '택시', '공항에서 렌터카로 1시간, 정상까지 30분'],
     ['섭지코지', 'osm:섭지코지', '명소', '14:00', '택시', '바다 절벽 산책길'],
     ['월정리 해변', 'osm:월정리 해수욕장', '카페', '16:30', '택시', '에메랄드빛 바다 앞 카페 거리']],
    [['사려니숲길', 'osm:사려니숲길', '명소', '09:30', '택시', '삼나무 숲길 산책, 비 오는 날도 좋아요'],
     ['천지연폭포', 'ko:천지연폭포', '명소', '13:00', '택시', '서귀포 시내 가까운 폭포'],
     ['주상절리대', 'osm:Jusangjeolli Cliff', '명소', '15:00', '택시', '육각 기둥 바위 해안']],
    [['오설록 티 뮤지엄', 'osm:Osulloc Tea Museum', '카페', '10:00', '택시', '녹차밭과 녹차 디저트'],
     ['협재해수욕장', 'ko:협재해수욕장', '명소', '12:30', '택시', '비양도가 보이는 맑은 바다'],
     ['제주국제공항', 'ko:제주국제공항', '항공', '16:00', '택시', '렌터카 반납 시간 넉넉히 잡아요']]] },

  { id: 'busan-sea', city: '부산', country: '대한민국', abroad: 0, title: '부산 바다 2박 3일', line: '해변·시장·골목 마을을 걸어서', tags: ['맛있는 여행'], best: [4, 5, 6, 9, 10, 11],
    center: [35.14, 129.08], days: [
    [['해운대 해수욕장', 'ko:해운대해수욕장', '명소', '13:00', '지하철', '바닷가 산책으로 시작'],
     ['해운대 블루라인파크', 'osm:미포정거장', '명소', '15:00', '도보', '해변열차 타고 청사포까지 바다 따라'],
     ['광안리 해수욕장', 'ko:광안리해수욕장', '명소', '19:00', '지하철', '광안대교 야경 보며 저녁']],
    [['감천문화마을', 'ko:감천문화마을', '명소', '10:00', '버스', '알록달록 계단 마을, 어린왕자 포토존'],
     ['자갈치시장', 'ko:자갈치시장', '식당', '13:00', '버스', '회·생선구이로 점심'],
     ['국제시장', 'ko:국제시장', '쇼핑', '15:00', '도보', '깡통시장·BIFF 광장 길거리 간식 이어서'],
     ['부산타워', 'ko:용두산공원', '명소', '18:00', '도보', '용두산공원 위 전망대 야경']],
    [['흰여울문화마을', 'osm:흰여울문화마을', '명소', '10:00', '버스', '영도 바다 절벽 위 골목 마을'],
     ['해동용궁사', 'ko:해동용궁사', '명소', '13:30', '택시', '바닷가 바위 위 절'],
     ['부산역', 'ko:부산역', '이동', '17:00', '택시', 'KTX로 서울까지 2시간 30분 안팎']]] },
];

// 너무 자주 요청하면 위키 쪽이 거절함 → 기다렸다 다시
async function getJson(u) {
  for (let i = 0; ; i++) {
    const t = await (await fetch(u, { headers: UA })).text();
    try { return JSON.parse(t); } catch { if (i > 4) throw new Error(t.slice(0, 80)); await new Promise(r => setTimeout(r, 10000 * (i + 1))); }
  }
}
const hav = (a, b) => { const r = Math.PI / 180, x = Math.sin((b[0] - a[0]) * r / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin((b[1] - a[1]) * r / 2) ** 2; return 12742 * Math.asin(Math.sqrt(x)); };
// 위키백과 제목 → 위키데이터 항목 → 좌표(P625)
async function coords(lang, titles) {
  const u = `https://${lang}.wikipedia.org/w/api.php?action=query&format=json&redirects=1&prop=pageprops&ppprop=wikibase_item&titles=` + encodeURIComponent(titles.join('|'));
  const j = await getJson(u), qid = {}, map = {};
  const back = t => { for (const r of [...(j.query.normalized || []), ...(j.query.redirects || [])]) if (r.to === t) t = back(r.from); return t; };
  for (const p of Object.values(j.query.pages)) if (p.pageprops?.wikibase_item) qid[p.pageprops.wikibase_item] = back(p.title);
  const ids = Object.keys(qid);
  if (!ids.length) return map;
  const w = await getJson('https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&props=claims&ids=' + ids.join('|'));
  for (const [id, e] of Object.entries(w.entities)) {
    const v = e.claims?.P625?.[0]?.mainsnak?.datavalue?.value;
    if (v) map[qid[id]] = [+v.latitude.toFixed(5), +v.longitude.toFixed(5)];
  }
  return map;
}
const all = PICKS.flatMap(p => p.days.flat().map(r => r[1]));
const pos = {};
for (const lang of ['en', 'ko']) {
  const ts = [...new Set(all.filter(t => t.startsWith(lang + ':')).map(t => t.slice(3)))];
  for (let i = 0; i < ts.length; i += 45) { for (const [k, v] of Object.entries(await coords(lang, ts.slice(i, i + 45)))) pos[lang + ':' + k] = v; await new Promise(r => setTimeout(r, 800)); }
}
// 위키에 없는 곳: OpenStreetMap 검색 (이용 규칙상 1초에 한 번)
for (const t of new Set(all.filter(t => t.startsWith('osm:')))) {
  const j = await getJson('https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=' + encodeURIComponent(t.slice(4)));
  if (j[0]) pos[t] = [+(+j[0].lat).toFixed(5), +(+j[0].lon).toFixed(5)];
  await new Promise(r => setTimeout(r, 1100));
}
// 좌표가 안 나오거나, 도시에서 너무 먼(엉뚱한 문서) 곳은 멈춤 → 제목을 고치고 다시 실행
const MAX_KM = { 제주: 45, 다낭: 45, 오사카: 60, 도쿄: 70, 타이베이: 50, 홍콩: 40, 부산: 30 };
const bad = [];
const out = PICKS.map(({ center, days, ...p }) => ({ ...p, nights: days.length - 1, days: days.map(d => d.map(([name, t, type, time, move, memo]) => {
  const ll = pos[t];
  if (!ll) bad.push(`좌표 없음: ${p.city} ${name} (${t})`);
  else if (hav(center, ll) > MAX_KM[p.city]) bad.push(`너무 멂 ${Math.round(hav(center, ll))}km: ${p.city} ${name} (${t})`);
  return { name, type, time, move, memo, ...(ll ? { lat: ll[0], lng: ll[1] } : {}) };
})) }));
if (bad.length) { console.log(bad.join('\n')); process.exit(1); }
writeFileSync(new URL('../picks.json', import.meta.url), JSON.stringify({ v: 1, src: '일정·메모: 위트립 / 좌표: Wikidata, © OpenStreetMap contributors', picks: out }));
console.log('ok', out.length, 'picks,', out.reduce((n, p) => n + p.days.flat().length, 0), 'places');
