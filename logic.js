// 画面に依存しない計算処理（tests/logic.test.js から検証する）
(function (root) {
  'use strict';
  const MAX = 999999999;

  // 全角数字・カンマ・円記号を許して整数にする。空欄は null、読めなければ NaN
  function parseAmount(text) {
    const s = String(text).normalize('NFKC').replace(/[,\s¥\\円]/g, '');
    if (s === '') return null;
    if (!/^\d+$/.test(s)) return NaN;
    const n = Number(s);
    return n <= MAX ? n : NaN;
  }

  function isDate(s) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
    if (!m) return false;
    const d = new Date(Date.UTC(+m[1], m[2] - 1, +m[3]));
    return d.toISOString().slice(0, 10) === s;
  }

  const toKey = (y, m, d) =>
    String(y).padStart(4, '0') + '-' + String(m).padStart(2, '0') + (d ? '-' + String(d).padStart(2, '0') : '');

  function shiftMonth(ym, by) {
    const [y, m] = ym.split('-').map(Number);
    const t = y * 12 + (m - 1) + by;
    return toKey(Math.floor(t / 12), (t % 12) + 1);
  }

  // 仮の記録も合計に入れる。画面で「仮を含む」と書けるよう、仮の件数も返す
  function total(entries) {
    let spent = 0, returned = 0, pendingCount = 0;
    for (const e of entries) { spent += e.spent; returned += e.returned; if (e.pending) pendingCount++; }
    return { spent, returned, net: returned - spent, count: entries.length, pendingCount };
  }

  const inPeriod = (entries, prefix) => entries.filter((e) => e.date.startsWith(prefix));

  // end の月までの12か月。累計はこの12か月の中で数える
  function trailing(entries, end) {
    let cumulative = 0;
    return Array.from({ length: 12 }, (_, i) => {
      const month = shiftMonth(end, i - 11);
      const t = total(inPeriod(entries, month + '-'));
      cumulative += t.net;
      return { month, ...t, cumulative };
    });
  }

  // その月の1日から末日まで。累計はその月の中で数える
  function daily(entries, ym) {
    const [y, m] = ym.split('-').map(Number);
    let cumulative = 0;
    return Array.from({ length: new Date(Date.UTC(y, m, 0)).getUTCDate() }, (_, i) => {
      const date = toKey(y, m, i + 1);
      const t = total(inPeriod(entries, date));
      cumulative += t.net;
      return { date, ...t, cumulative };
    });
  }

  function groupBy(entries, key) {
    const map = new Map();
    for (const e of entries) map.set(e[key], [...(map.get(e[key]) || []), e]);
    return [...map].map(([name, list]) => ({ name, list, ...total(list) }));
  }
  // 使った額の多い順
  const byShop = (entries) => groupBy(entries, 'shop').sort((a, b) => b.spent - a.spent);
  // 新しい日が先。同じ日の中では後から入れたものが先
  const byDay = (entries) => groupBy([...entries].reverse(), 'date').sort((a, b) => b.name.localeCompare(a.name));

  function budgetState(spent, budget) {
    if (budget === null) return null;
    const ratio = budget === 0 ? (spent > 0 ? Infinity : 0) : spent / budget;
    return { ratio, left: budget - spent, level: spent > budget ? 'over' : ratio >= 0.8 ? 'near' : 'ok' };
  }

  // 0 を必ず含む、きりのよい目盛り
  function ticks(min, max) {
    min = Math.min(0, min); max = Math.max(0, max);
    if (min === max) max = 1000;
    const raw = (max - min) / 4;
    const p = 10 ** Math.floor(Math.log10(raw));
    const step = Math.max(1, [1, 2, 5, 10].find((k) => k * p >= raw) * p);
    const out = [];
    for (let v = Math.floor(min / step); v <= Math.ceil(max / step); v++) out.push(v * step);
    return out;
  }

  const text = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
  const amount = (v) => Number.isInteger(v) && v >= 0 && v <= MAX;

  // 保存データ・バックアップの中身を検査する。壊れた記録があれば例外にする
  function parseData(json) {
    const d = JSON.parse(json);
    if (!d || d.app !== 'oripa-ledger' || !Array.isArray(d.entries)) throw new Error('形式が違います');
    const entries = d.entries.map((e) => {
      if (!e || typeof e.id !== 'string' || !e.id || !isDate(e.date) || !amount(e.spent) || !amount(e.returned)) {
        throw new Error('読めない記録があります');
      }
      return { id: e.id, date: e.date, shop: text(e.shop, 60), pack: text(e.pack, 80), spent: e.spent, returned: e.returned, memo: text(e.memo, 300), ...(e.pending === true && { pending: true }) };
    });
    return { budget: amount(d.budget) ? d.budget : null, entries };
  }

  const serialize = (s) => JSON.stringify({ app: 'oripa-ledger', version: 1, budget: s.budget, entries: s.entries });

  // 同じ記録は読み込んだ側で上書きし、それ以外は両方残す
  function merge(current, incoming) {
    const map = new Map(current.entries.map((e) => [e.id, e]));
    for (const e of incoming.entries) map.set(e.id, e);
    return { budget: current.budget ?? incoming.budget, entries: [...map.values()] };
  }

  const api = { parseAmount, isDate, toKey, shiftMonth, total, inPeriod, trailing, daily, byShop, byDay, budgetState, ticks, parseData, serialize, merge };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Logic = api;
})(globalThis);
