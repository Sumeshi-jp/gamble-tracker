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
test('12か月の集計と累計', () => {
  const r = L.trailing([e('a', '2026-01-31', 1000, 0), e('b', '2026-03-01', 500, 2000), e('c', '2025-03-31', 9, 0)], '2026-03');
  assert.equal(r.length, 12);
  assert.equal(r[0].month, '2025-04');
  assert.deepEqual(r.slice(-3).map((x) => [x.net, x.cumulative]), [[-1000, -1000], [0, -1000], [1500, 500]]);
});
test('店別は使った額の多い順、日別は新しい順', () => {
  const x = [{ ...e('a', '2026-01-01', 100, 0), shop: 'A' }, { ...e('b', '2026-01-02', 300, 50), shop: 'B' }, { ...e('c', '2026-01-02', 50, 0), shop: 'A' }];
  assert.deepEqual(L.byShop(x).map((g) => [g.name, g.net]), [['B', -250], ['A', -150]]);
  assert.deepEqual(L.byDay(x).map((g) => [g.name, g.list.map((i) => i.id)]), [['2026-01-02', ['c', 'b']], ['2026-01-01', ['a']]]);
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
test('仮の記録も合計に入れ、件数を別に数える。仮の印は保存で失われない', () => {
  const x = [e('a', '2026-01-01', 1000, 3000), { ...e('b', '2026-01-02', 500, 900), pending: true }];
  assert.deepEqual(L.total(x), { spent: 1500, returned: 3900, net: 2400, count: 2, pendingCount: 1 });
  assert.equal(L.trailing(x, '2026-01').at(-1).cumulative, 2400);
  assert.deepEqual(L.parseData(L.serialize({ budget: null, entries: x })).entries, x);
});
test('日別の集計は末日まであり、累計は月の中で数える', () => {
  const r = L.daily([e('a', '2028-02-02', 1000, 0), e('b', '2028-02-29', 0, 3000), e('c', '2028-01-31', 9, 0)], '2028-02');
  assert.equal(r.length, 29);
  assert.deepEqual([r[0], r[1], r[28]].map((x) => [x.date, x.net, x.cumulative]), [['2028-02-01', 0, 0], ['2028-02-02', -1000, -1000], ['2028-02-29', 3000, 2000]]);
});
