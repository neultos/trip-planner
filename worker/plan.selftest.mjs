// node worker/plan.selftest.mjs — /plan 입력·출력 정리 확인
import assert from 'node:assert';
import { planInput, planOutput } from './kakao-auth.js';
assert.equal(planInput({}), null);
assert.equal(planInput({ city: '<b>' }), null);
assert.deepEqual(planInput({ city: ' 오사카 ', days: 99, start: 'x' }), { city: '오사카', country: '', days: 10, start: '', note: '' });
const out = planOutput({ days: [{ places: [{ name: ' 도톤보리 ', time: '25:00', type: '이상' }, { name: '' }, null] }, { places: 'x' }, { places: [] }] }, 2);
assert.deepEqual(out, [[{ name: '도톤보리', query: ' 도톤보리 ', memo: '', time: '', type: '명소' }], []]);
assert.deepEqual(planOutput(null, 3), []);
console.log('plan selftest ok');
