const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../logic.js');
const e = (id, date, spent, returned) => ({ id, date, shop: '', pack: '', spent, returned, memo: '' });

test('金額：全角・カンマを読み、不正な値は弾く', () => {
  assert.equal(L.parseAmount('１２，３４５円'), 12345);
  assert.equal(L.parseAmount(' '), null);
  for (const s of ['-1', '1.5', 'abc', '1000000000']) assert.ok(Number.isNaN(L.parseAmount(s)), s);
});
test('月の移動は年をまたぐ', () => {
  assert.equal(L.shiftMonth('2026-12', 1), '2027-01');
  assert.equal(L.shiftMonth('2026-01', -1), '2025-12');
});
test('月別集計と累計', () => {
  const r = L.yearly([e('a', '2026-01-31', 1000, 0), e('b', '2026-03-01', 500, 2000), e('c', '2025-12-31', 9, 0)], 2026);
  assert.deepEqual(r.slice(0, 3).map((x) => [x.net, x.cumulative]), [[-1000, -1000], [0, -1000], [1500, 500]]);
});
test('上限の判定', () => {
  assert.equal(L.budgetState(1, null), null);
  assert.deepEqual([79, 80, 100, 101].map((s) => L.budgetState(s, 100).level), ['ok', 'near', 'near', 'over']);
  assert.equal(L.budgetState(1, 0).level, 'over');
});
test('目盛りは 0 を含み、値の範囲を覆う', () => {
  for (const [a, b] of [[0, 0], [-1, 0], [-12345, 6789], [0, 999999999]]) {
    const t = L.ticks(a, b);
    assert.ok(t.includes(0) && t[0] <= a && t.at(-1) >= b && t.length <= 7);
  }
});
test('保存データの往復・検査・合体', () => {
  const s = { budget: 5000, entries: [e('a', '2026-01-01', 1, 2)] };
  assert.deepEqual(L.parseData(L.serialize(s)), s);
  assert.throws(() => L.parseData('{}'));
  assert.throws(() => L.parseData(L.serialize({ budget: null, entries: [e('a', '2026-02-30', 1, 2)] })));
  const m = L.merge(s, { budget: 1, entries: [e('a', '2026-01-01', 9, 9), e('b', '2026-01-02', 1, 1)] });
  assert.deepEqual([m.budget, m.entries.length, m.entries[0].spent], [5000, 2, 9]);
});
