(function () {
  'use strict';
  const L = globalThis.Logic;
  const KEY = 'gamble-tracker:v1';
  const $ = (id) => document.getElementById(id);

  const now = () => { const d = new Date(); return L.toKey(d.getFullYear(), d.getMonth() + 1, d.getDate()); };
  const num = (n) => n.toLocaleString('ja-JP');
  const yen = (n) => num(n) + '円';
  const sign = (n) => (n > 0 ? '+' : n < 0 ? '−' : '');
  const signed = (n) => sign(n) + yen(Math.abs(n));
  const compact = (n) => {
    const a = Math.abs(n);
    if (a >= 1e8) return sign(n) + +(a / 1e8).toFixed(1) + '億';
    if (a >= 1e4) return sign(n) + (a >= 1e6 ? num(Math.round(a / 1e4)) : +(a / 1e4).toFixed(1)) + '万';
    return sign(n) + num(a);
  };
  const tone = (n) => (n > 0 ? 'plus' : n < 0 ? 'minus' : '');

  function el(tag, props, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (k in e) e[k] = v; else e.setAttribute(k, v);
    }
    e.append(...kids);
    return e;
  }
  function svg(tag, attrs, ...kids) {
    const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [k, v] of Object.entries(attrs || {})) e.setAttribute(k, v);
    e.append(...kids);
    return e;
  }

  // ---- 保存 ----
  let state = { budget: null, entries: [] };
  let month = now().slice(0, 7);
  let day = null;
  let editing = null;

  function notice(msg) { $('notice').textContent = msg; $('notice').hidden = !msg; }

  function load() {
    let raw = null;
    try {
      raw = localStorage.getItem(KEY);
      state = raw ? L.parseData(raw) : { budget: null, entries: [] };
    } catch (err) {
      state = { budget: null, entries: [] };
      if (raw === null) return notice('このブラウザでは記録を保存できません。プライベートモードなどの設定を確認してください。');
      // 壊れたデータを上書きで失わないよう、別名で残しておく
      try { localStorage.setItem(KEY + ':broken', raw); } catch (e) { /* 残せなくても表示は続ける */ }
      notice('保存データを読み込めませんでした。バックアップがあれば、設定から読み込んでください。');
    }
  }

  function save(next) {
    try { localStorage.setItem(KEY, L.serialize(next)); } catch (err) { return false; }
    state = next;
    render();
    return true;
  }
  const SAVE_ERROR = '保存できませんでした。ブラウザの空き容量や設定を確認してください。';

  // ---- 表示 ----
  function render() {
    const [y, m] = month.split('-').map(Number);
    const entries = L.inPeriod(state.entries, month + '-');
    const t = L.total(entries);
    const all = L.total(state.entries);
    $('month-title').textContent = `${y}年${m}月`;
    $('net').textContent = signed(t.net);
    $('net').className = tone(t.net);
    $('spent').textContent = yen(t.spent);
    $('returned').textContent = yen(t.returned);
    $('rate').textContent = t.spent ? Math.round((t.returned / t.spent) * 100) + '%' : '—';
    $('all-net').textContent = signed(all.net);
    $('all-net').className = tone(all.net);
    renderBudget(t.spent);
    renderCalendar(y, m);
    renderList(entries, m);
    renderYear(y);
  }

  function renderBudget(spent) {
    const box = $('budget');
    const b = L.budgetState(spent, state.budget);
    if (!b) {
      const btn = el('button', { type: 'button', className: 'btn small', textContent: '月の上限を決める' });
      btn.onclick = openSettings;
      return box.replaceChildren(btn);
    }
    const msg = { ok: `あと${yen(b.left)}`, near: `⚠ 上限が近づいています。あと${yen(b.left)}`, over: `✕ 上限を${yen(-b.left)}超えています` }[b.level];
    const bar = el('div', { className: 'fill ' + b.level });
    bar.style.width = Math.min(100, b.ratio * 100) + '%';
    box.replaceChildren(
      el('div', { className: 'budget-text' }, el('span', {}, `上限 ${yen(state.budget)}`), el('strong', {}, msg)),
      el('div', { className: 'track', 'aria-hidden': 'true' }, bar));
  }

  function renderCalendar(y, m) {
    const focused = document.activeElement?.dataset?.date;
    const first = new Date(y, m - 1, 1).getDay();
    const days = new Date(y, m, 0).getDate();
    const cells = ['日', '月', '火', '水', '木', '金', '土'].map((w) => el('span', { className: 'dow', 'aria-hidden': 'true' }, w));
    for (let i = 0; i < first; i++) cells.push(el('span'));
    for (let d = 1; d <= days; d++) {
      const date = L.toKey(y, m, d);
      const t = L.total(L.inPeriod(state.entries, date));
      const b = el('button', {
        type: 'button', className: 'day ' + (t.count ? tone(t.net) || 'even' : '') + (date === now() ? ' today' : ''),
        'aria-pressed': String(date === day),
        'aria-label': `${m}月${d}日 ${t.count ? `${t.count}件 収支${signed(t.net)}` : '記録なし'}`,
      }, el('span', {}, String(d)), el('span', { className: 'amt' }, t.count ? compact(t.net) || '0' : ''));
      b.dataset.date = date;
      b.onclick = () => { day = day === date ? null : date; render(); };
      cells.push(b);
    }
    $('calendar').replaceChildren(...cells);
    if (focused) $('calendar').querySelector(`[data-date="${focused}"]`)?.focus();
  }

  function renderList(entries, m) {
    $('list-h').textContent = day ? `${m}月${+day.slice(8)}日の記録` : `${m}月の記録`;
    $('clear-day').hidden = !day;
    const shown = entries.filter((e) => !day || e.date === day)
      .map((e, i) => [e, i]).sort(([a, i], [b, j]) => b.date.localeCompare(a.date) || j - i).map(([e]) => e);
    if (!shown.length) {
      const btn = el('button', { type: 'button', className: 'btn', textContent: '記録を追加' });
      btn.onclick = () => openEntry(null);
      return $('list').replaceChildren(el('li', { className: 'empty' }, el('p', {}, 'まだ記録がありません。'), btn));
    }
    $('list').replaceChildren(...shown.map((e) => {
      const net = e.returned - e.spent;
      const b = el('button', { type: 'button', className: 'row' },
        el('span', { className: 'row-main' },
          el('span', { className: 'row-name' }, e.pack || e.shop || '名前なし'),
          el('span', { className: 'row-sub' }, [`${+e.date.slice(5, 7)}/${+e.date.slice(8)}`, e.pack && e.shop, e.memo].filter(Boolean).join('・'))),
        el('span', { className: 'row-num' },
          el('strong', { className: tone(net) }, signed(net)),
          el('span', { className: 'row-sub' }, `${num(e.spent)} → ${num(e.returned)}`)));
      b.onclick = () => openEntry(e);
      return el('li', {}, b);
    }));
  }

  function renderYear(y) {
    const rows = L.yearly(state.entries, y);
    const sum = L.total(L.inPeriod(state.entries, y + '-'));
    $('year-h').textContent = `${y}年の推移`;
    const cell = (n) => el('td', { className: tone(n) }, sign(n) + num(Math.abs(n)));
    $('year-rows').replaceChildren(...rows.map((r) => el('tr', {},
      el('th', { scope: 'row' }, r.month + '月'), el('td', {}, num(r.spent)), el('td', {}, num(r.returned)), cell(r.net), cell(r.cumulative))));
    $('year-foot').replaceChildren(el('tr', {},
      el('th', { scope: 'row' }, '合計'), el('td', {}, num(sum.spent)), el('td', {}, num(sum.returned)), cell(sum.net), el('td')));
    // 累計の線は、今月か最後の記録がある月までで止める
    const [cy, cm] = now().split('-').map(Number);
    const last = rows.reduce((a, r) => (r.count ? r.month : a), 0);
    const until = y < cy ? 12 : Math.max(last, y === cy ? cm : 0);
    drawChart($('bars'), rows, 'net', 'bar', sum.count);
    drawChart($('line'), rows.slice(0, until), 'cumulative', 'line', sum.count);
  }

  function drawChart(box, rows, field, kind, count) {
    if (!count) return box.replaceChildren(el('p', { className: 'empty' }, 'この年の記録を付けるとグラフが出ます。'));
    const W = Math.max(260, box.clientWidth), H = 220, left = 52, right = 14, top = 14, bottom = 26;
    const values = rows.map((r) => r[field]);
    const tk = L.ticks(Math.min(...values), Math.max(...values));
    const lo = tk[0], hi = tk[tk.length - 1];
    const Y = (v) => top + ((hi - v) / (hi - lo)) * (H - top - bottom);
    const band = (W - left - right) / 12;
    const X = (i) => left + band * (i + 0.5);
    const s = svg('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, 'aria-hidden': 'true' });
    for (const v of tk) {
      s.append(svg('line', { x1: left, x2: W - right, y1: Y(v), y2: Y(v), class: v === 0 ? 'base' : 'grid' }),
        svg('text', { x: left - 8, y: Y(v) + 4, 'text-anchor': 'end' }, compact(v) || '0'));
    }
    for (let i = 0; i < 12; i++) s.append(svg('text', { x: X(i), y: H - 6, 'text-anchor': 'middle' }, String(i + 1)));
    const cursor = svg('line', { y1: top, y2: H - bottom, class: 'cursor', visibility: 'hidden' });
    s.append(cursor);
    if (kind === 'bar') {
      const w = Math.min(24, band * 0.62);
      rows.forEach((r, i) => {
        if (!r.net) return;
        const x = X(i) - w / 2, y0 = Y(0), y1 = Y(r.net), dir = r.net > 0 ? 1 : -1;
        const q = Math.min(4, Math.abs(y0 - y1), w / 2);
        s.append(svg('path', {
          class: tone(r.net),
          d: `M${x} ${y0}V${y1 + dir * q}Q${x} ${y1} ${x + q} ${y1}H${x + w - q}Q${x + w} ${y1} ${x + w} ${y1 + dir * q}V${y0}Z`,
        }));
      });
    } else {
      s.append(svg('polyline', { class: 'series', points: rows.map((r, i) => `${X(i)},${Y(r.cumulative)}`).join(' ') }));
      const i = rows.length - 1;
      s.append(svg('circle', { class: 'dot', r: 5, cx: X(i), cy: Y(rows[i].cumulative) }));
    }
    const tip = el('div', { className: 'tip', hidden: true });
    const hide = () => { tip.hidden = true; cursor.setAttribute('visibility', 'hidden'); };
    const move = (ev) => {
      const i = Math.floor((ev.clientX - s.getBoundingClientRect().left - left) / band);
      const r = rows[i];
      if (!r) return hide();
      cursor.setAttribute('x1', X(i)); cursor.setAttribute('x2', X(i)); cursor.setAttribute('visibility', 'visible');
      tip.replaceChildren(el('span', {}, r.month + '月'), el('strong', {}, signed(r[field])));
      tip.hidden = false;
      tip.style.left = Math.min(W - tip.offsetWidth, Math.max(0, X(i) - tip.offsetWidth / 2)) + 'px';
    };
    s.addEventListener('pointermove', move);
    s.addEventListener('pointerdown', move);
    s.addEventListener('pointerleave', hide);
    box.replaceChildren(s, tip);
  }

  // ---- 記録の入力 ----
  const form = $('entry-form');
  const f = form.elements;

  function openEntry(entry) {
    editing = entry;
    $('entry-h').textContent = entry ? '記録を編集' : 'オリパを記録';
    $('delete').hidden = !entry;
    $('entry-error').textContent = '';
    const today = now();
    const date = day || (month === today.slice(0, 7) ? today : month + '-01');
    const v = entry || { date, shop: '', pack: '', spent: '', returned: '', memo: '' };
    for (const k of ['date', 'shop', 'pack', 'spent', 'returned', 'memo']) f[k].value = v[k];
    $('shops').replaceChildren(...[...new Set(state.entries.map((e) => e.shop).filter(Boolean))].map((s) => el('option', { value: s })));
    entryBudget();
    $('entry').showModal();
  }

  function entryBudget() {
    const spent = L.parseAmount(f.spent.value);
    const date = f.date.value;
    let msg = '';
    if (state.budget !== null && L.isDate(date) && !Number.isNaN(spent)) {
      const others = L.inPeriod(state.entries, date.slice(0, 8)).filter((e) => e !== editing);
      const b = L.budgetState(L.total(others).spent + (spent || 0), state.budget);
      msg = b.left < 0 ? `✕ 保存すると、${+date.slice(5, 7)}月の上限を${yen(-b.left)}超えます。` : `保存後の${+date.slice(5, 7)}月の残り：${yen(b.left)}`;
    }
    $('entry-budget').textContent = msg;
  }
  form.addEventListener('input', entryBudget);

  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const fail = (msg, input) => { $('entry-error').textContent = msg; input?.focus(); };
    const date = f.date.value;
    if (!L.isDate(date)) return fail('日付を入れてください。', f.date);
    const spent = L.parseAmount(f.spent.value), returned = L.parseAmount(f.returned.value);
    if (Number.isNaN(spent)) return fail('使った額は、10億円未満の整数で入れてください。', f.spent);
    if (Number.isNaN(returned)) return fail('戻った額は、10億円未満の整数で入れてください。', f.returned);
    if (!spent && !returned) return fail('使った額か戻った額を入れてください。', f.spent);
    const id = editing?.id || Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
    const entry = { id, date, shop: f.shop.value.trim(), pack: f.pack.value.trim(), spent: spent || 0, returned: returned || 0, memo: f.memo.value.trim() };
    const entries = editing ? state.entries.map((e) => (e.id === id ? entry : e)) : [...state.entries, entry];
    const before = [month, day];
    month = date.slice(0, 7);
    if (day && day !== date) day = null;
    if (!save({ ...state, entries })) { [month, day] = before; return fail(SAVE_ERROR); }
    $('entry').close();
  });

  $('delete').onclick = () => {
    $('confirm-p').textContent = `${editing.date.replaceAll('-', '/')} ${editing.pack || editing.shop || '名前なし'}（${signed(editing.returned - editing.spent)}）。元に戻せません。`;
    $('confirm').showModal();
  };
  $('confirm-delete').onclick = () => {
    $('confirm').close();
    if (!save({ ...state, entries: state.entries.filter((e) => e.id !== editing.id) })) { $('entry-error').textContent = SAVE_ERROR; return; }
    $('entry').close();
  };

  // ---- 設定 ----
  const bf = $('budget-form');
  function openSettings() {
    bf.elements.budget.value = state.budget ?? '';
    $('budget-error').textContent = '';
    $('backup-status').textContent = '';
    $('settings').showModal();
  }
  bf.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const budget = L.parseAmount(bf.elements.budget.value);
    if (Number.isNaN(budget)) { $('budget-error').textContent = '上限は、10億円未満の整数で入れてください。'; return; }
    if (!save({ ...state, budget })) { $('budget-error').textContent = SAVE_ERROR; return; }
    $('settings').close();
  });

  $('export').onclick = () => {
    const url = URL.createObjectURL(new Blob([L.serialize(state)], { type: 'application/json' }));
    el('a', { href: url, download: `oripa-ledger-${now()}.json` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    $('backup-status').textContent = `${state.entries.length}件を書き出しました。`;
  };
  $('import').onclick = () => $('file').click();
  $('file').onchange = async () => {
    const file = $('file').files[0];
    $('file').value = '';
    if (!file) return;
    let incoming;
    try { incoming = L.parseData(await file.text()); } catch (err) {
      $('backup-status').textContent = '読み込めませんでした。このアプリで書き出したファイルを選んでください。';
      return;
    }
    if (!save(L.merge(state, incoming))) { $('backup-status').textContent = SAVE_ERROR; return; }
    notice('');
    bf.elements.budget.value = state.budget ?? '';
    $('backup-status').textContent = `${incoming.entries.length}件を読み込みました。元の記録も残しています。`;
  };

  // ---- 操作 ----
  const go = (ym) => { month = ym; day = null; render(); };
  $('prev').onclick = () => go(L.shiftMonth(month, -1));
  $('next').onclick = () => go(L.shiftMonth(month, 1));
  $('today').onclick = () => go(now().slice(0, 7));
  $('clear-day').onclick = () => { day = null; render(); };
  $('add').onclick = () => openEntry(null);
  $('open-settings').onclick = openSettings;
  for (const b of document.querySelectorAll('[data-close]')) b.onclick = () => b.closest('dialog').close();
  // 別のタブで更新されたら読み直す
  addEventListener('storage', (ev) => { if (ev.key === KEY || ev.key === null) { load(); render(); } });
  let width = innerWidth;
  addEventListener('resize', () => { if (innerWidth !== width) { width = innerWidth; renderYear(+month.slice(0, 4)); } });

  load();
  render();
})();
