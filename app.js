(function () {
  'use strict';
  const L = globalThis.Logic;
  const KEY = 'gamble-tracker:v1';
  const UI_KEY = 'gamble-tracker:ui';
  const DRAFT_KEY = 'gamble-tracker:draft';
  const DRAFT_DAYS = 7;
  const SAVE_ERROR = '保存できませんでした。ブラウザの空き容量や設定を確認してください。';
  const PAGES = { home: 'ホーム', calendar: 'カレンダー', report: 'レポート', settings: '設定' };
  const WEEK = ['日', '月', '火', '水', '木', '金', '土'];
  const $ = (id) => document.getElementById(id);

  let state = { budget: null, entries: [] };
  let ui = { hidden: false, theme: 'dark' };
  let page = 'home';
  let month = now().slice(0, 7);
  let picked = null;
  let editing = null;

  function now() { const d = new Date(); return L.toKey(d.getFullYear(), d.getMonth() + 1, d.getDate()); }

  // ---- 書式。画面に出す金額は必ずここを通し、「隠す」をまとめて効かせる ----
  const num = (n) => n.toLocaleString('ja-JP');
  const sign = (n) => (n > 0 ? '+' : n < 0 ? '−' : '');
  const yen = (n) => (ui.hidden ? '¥•••••' : '¥' + num(n));
  const signed = (n) => (ui.hidden ? '¥•••••' : sign(n) + '¥' + num(Math.abs(n)));
  const compact = (n) => {
    if (ui.hidden) return '•••';
    const a = Math.abs(n);
    if (a >= 1e8) return sign(n) + +(a / 1e8).toFixed(1) + '億';
    if (a >= 1e4) return sign(n) + (a >= 1e6 ? num(Math.round(a / 1e4)) : +(a / 1e4).toFixed(1)) + '万';
    return sign(n) + num(a);
  };
  const tone = (n) => (ui.hidden ? '' : n > 0 ? 'plus' : n < 0 ? 'minus' : '');
  const percent = (t) => (t.spent ? Math.round((t.returned / t.spent) * 100) + '%' : '—');
  const dayName = (date) => {
    const [y, m, d] = date.split('-').map(Number);
    return `${m}月${d}日（${WEEK[new Date(y, m - 1, d).getDay()]}）`;
  };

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
  const icon = (name) => svg('svg', { class: 'ic', 'aria-hidden': 'true' }, svg('use', { href: '#i-' + name }));
  const put = (id, text, cls) => { $(id).textContent = text; if (cls !== undefined) $(id).className = cls; };

  // ---- 保存 ----
  function notice(msg) { put('notice', msg); $('notice').hidden = !msg; }
  let toastTimer;
  function toast(msg) {
    put('toast', msg);
    $('toast').hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { $('toast').hidden = true; }, 3000);
  }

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
  function loadUi() {
    try {
      const u = JSON.parse(localStorage.getItem(UI_KEY)) || {};
      ui = { hidden: u.hidden === true, theme: ['light', 'system'].includes(u.theme) ? u.theme : 'dark' };
    } catch (e) { /* 読めなければ初期値のまま */ }
  }
  function save(next) {
    try { localStorage.setItem(KEY, L.serialize(next)); } catch (err) { return false; }
    state = next;
    render();
    return true;
  }
  function setUi(change) {
    ui = { ...ui, ...change };
    try { localStorage.setItem(UI_KEY, JSON.stringify(ui)); } catch (e) { /* この表示の間だけ有効 */ }
    render();
  }

  // ---- 表示 ----
  const darkMedia = matchMedia('(prefers-color-scheme: dark)');
  const isDark = () => ui.theme === 'dark' || (ui.theme === 'system' && darkMedia.matches);

  function renderChrome() {
    if (ui.theme === 'system') delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = ui.theme;
    document.querySelector('meta[name="theme-color"]').content = isDark() ? '#0d0d0f' : '#f1f1f3';
    const setIcon = (id, name, label) => {
      $(id).querySelector('use').setAttribute('href', '#i-' + name);
      $(id).setAttribute('aria-label', label);
      $(id).title = label;
    };
    setIcon('theme-toggle', isDark() ? 'sun' : 'moon', isDark() ? 'ライトモードにする' : 'ダークモードにする');
    setIcon('hide-toggle', ui.hidden ? 'eye-off' : 'eye', ui.hidden ? '金額を表示する' : '金額を隠す');
    document.querySelector(`#theme [value="${ui.theme}"]`).checked = true;
    put('page-title', PAGES[page]);
    document.title = `${PAGES[page]}｜オリパ収支帳`;
    $('months').hidden = page === 'settings';
    for (const p of document.querySelectorAll('[data-page]')) p.hidden = p.dataset.page !== page;
    for (const a of document.querySelectorAll('[data-nav]')) {
      if (a.dataset.nav === page) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    }
    const [y, m] = month.split('-').map(Number);
    put('month-title', `${y}年${m}月`);
    $('today').hidden = month === now().slice(0, 7);
  }

  function render() {
    renderChrome();
    const entries = L.inPeriod(state.entries, month + '-');
    if (page === 'home') renderHome(entries);
    if (page === 'calendar') renderCalendar(entries);
    if (page === 'report') renderReport(entries);
  }

  function renderHome(entries) {
    const t = L.total(entries), all = L.total(state.entries);
    put('net', signed(t.net), 'net ' + tone(t.net));
    renderMini();
    put('returned', yen(t.returned));
    put('spent', yen(t.spent));
    put('rate', percent(t));
    put('all-net', signed(all.net), tone(all.net));
    put('count', `${t.count}件`);
    const waiting = state.entries.filter((e) => e.pending).sort((a, b) => a.date.localeCompare(b.date));
    const mark = (n) => (n ? '（仮を含む）' : '');
    put('with-pending', t.pendingCount ? `仮${t.pendingCount}件を含む` : '');
    put('rate-label', 'この月の回収率' + mark(t.pendingCount));
    put('all-label', '全期間の収支' + mark(all.pendingCount));
    $('pending').hidden = !waiting.length;
    put('pending-sum', `${waiting.length}件・見込み ${signed(L.total(waiting).net)}`);
    $('pending-list').replaceChildren(rows(waiting, false, true));
    renderBudget(t.spent, t.pendingCount);
    $('list').replaceChildren(...(t.count
      ? L.byDay(entries).map((g) => el('section', { className: 'day-group' },
        el('div', { className: 'day-head' }, el('h3', {}, dayName(g.name)), el('span', { className: tone(g.net) }, (g.pendingCount ? '仮 ' : '') + signed(g.net))),
        rows(g.list, false)))
      : [emptyMonth()]));
  }

  // 直近6か月の小さな棒グラフ。見ている月だけ色を付ける
  function renderMini() {
    const data = L.trailing(state.entries, month).slice(-6);
    $('mini').hidden = !data.some((r) => r.count);
    const hi = Math.max(0, ...data.map((r) => r.net)), range = hi - Math.min(0, ...data.map((r) => r.net)) || 1;
    $('mini').replaceChildren(...data.map((r) => {
      const bar = el('i', { className: tone(r.net) });
      bar.style.top = ((hi - Math.max(0, r.net)) / range) * 100 + '%';
      bar.style.height = (Math.abs(r.net) / range) * 100 + '%';
      const plot = el('div', { className: 'plot' }, ...(r.net ? [bar] : []));
      plot.style.setProperty('--zero', (hi / range) * 100 + '%');
      return el('div', { className: r.month === month ? 'now' : '' }, plot, `${+r.month.slice(5)}月`);
    }));
  }

  function emptyMonth() {
    const b = el('button', { type: 'button', className: 'btn' }, icon('plus'), 'オリパを記録');
    b.onclick = () => openEntry(null, defaultDate());
    return el('div', { className: 'empty' }, el('p', {}, 'この月の明細はまだありません。'), b);
  }

  function renderBudget(spent, pendingCount) {
    const b = L.budgetState(spent, state.budget);
    if (!b) return $('budget').replaceChildren(el('a', { href: '#/settings', className: 'btn' }, '月の上限を決める'));
    const msg = { ok: `残り ${yen(b.left)}`, near: `上限が近づいています。残り ${yen(b.left)}`, over: `${yen(-b.left)} 超過` }[b.level];
    const bar = el('div', { className: 'fill ' + b.level });
    bar.style.width = Math.min(100, b.ratio * 100) + '%';
    $('budget').replaceChildren(
      el('p', { className: 'between' }, el('span', {}, pendingCount ? '月の上限（仮を含む）' : '月の上限'), el('span', {}, el('strong', {}, yen(spent)), ` / ${yen(state.budget)}`)),
      el('div', { className: 'track', 'aria-hidden': 'true' }, bar),
      el('p', { className: 'budget-msg ' + b.level }, ...(b.level === 'ok' ? [] : [icon(b.level === 'near' ? 'warn' : 'over')]), msg));
  }

  // confirm を付けると、日付と「確定」ボタンも出す（仮収支の一覧用）
  function rows(list, showEmpty, confirm) {
    if (!list.length && showEmpty) return el('p', { className: 'empty' }, 'この日の明細はありません。');
    return el('ul', { className: 'list' }, ...list.map((e) => {
      const net = e.returned - e.spent;
      const b = el('button', { type: 'button', className: 'row' },
        el('span', { className: 'row-main' },
          el('span', { title: e.pack || e.shop }, e.pack || e.shop || '名前なし'),
          el('span', { className: 'sub' }, [confirm && dayName(e.date), e.pack && e.shop, e.memo].filter(Boolean).join('・'))),
        el('span', { className: 'row-num' },
          el('strong', { className: tone(net) }, ...(e.pending ? [el('span', { className: 'tag' }, '仮')] : []), signed(net)),
          el('span', { className: 'sub' }, `${yen(e.spent)} → ${yen(e.returned)}`)));
      b.onclick = () => openEntry(e);
      if (!confirm) return el('li', {}, b);
      const ok = el('button', { type: 'button', className: 'btn small', 'aria-label': `${e.pack || e.shop || '名前なし'}を確定` }, '確定');
      ok.onclick = () => { openEntry(e); f.status.value = 'fixed'; preview(); f.returned.focus(); f.returned.select(); };
      return el('li', { className: 'confirmable' }, b, ok);
    }));
  }

  // 表示中の月に無い日が選ばれていたら、今日（今月なら）か1日にする
  const selectedDay = () => (picked?.startsWith(month) ? picked : now().startsWith(month) ? now() : month + '-01');

  // 新しい記録の日付：カレンダーでは選択中の日、過去や先の月を見ているときはその月の1日
  const defaultDate = () => (page === 'calendar' ? selectedDay() : month !== now().slice(0, 7) && page !== 'settings' ? month + '-01' : undefined);

  function renderCalendar(entries) {
    const [y, m] = month.split('-').map(Number);
    const day = selectedDay();
    const focused = document.activeElement?.dataset?.date;
    const cells = WEEK.map((w) => el('span', { className: 'dow', 'aria-hidden': 'true' }, w));
    for (let i = new Date(y, m - 1, 1).getDay(); i > 0; i--) cells.push(el('span'));
    for (let d = 1, n = new Date(y, m, 0).getDate(); d <= n; d++) {
      const date = L.toKey(y, m, d);
      const t = L.total(L.inPeriod(entries, date));
      const b = el('button', {
        type: 'button', className: 'day' + (date === now() ? ' today' : ''), 'aria-pressed': String(date === day),
        'aria-label': `${dayName(date)} ${t.count ? `${t.count}件 ${t.pendingCount ? `仮${t.pendingCount}件を含む` : ''}収支${signed(t.net)}` : '記録なし'}`,
      }, el('span', {}, String(d)), ...(t.pendingCount ? [el('span', { className: 'pend' }, '仮')] : []),
      ...(t.count ? [el('span', { className: 'amt ' + tone(t.net) }, compact(t.net))] : []));
      b.dataset.date = date;
      b.onclick = () => { picked = date; render(); };
      cells.push(b);
    }
    $('calendar').replaceChildren(...cells);
    if (focused) $('calendar').querySelector(`[data-date="${focused}"]`)?.focus();
    put('day-title', dayName(day));
    $('day-list').replaceChildren(rows(entries.filter((e) => e.date === day).reverse(), true));
  }

  function renderReport(entries) {
    const byDay = document.querySelector('#unit :checked').value === 'day';
    const m = +month.slice(5);
    // label は横軸の文字（日別は混み合うので5日おき）、name は表と吹き出しに出す名前
    const series = byDay
      ? L.daily(entries, month).map((r, i) => ({ ...r, name: `${m}/${i + 1}`, label: i === 0 || (i + 1) % 5 === 0 ? String(i + 1) : '' }))
      : L.trailing(state.entries, month).map((r) => ({ ...r, name: r.month.replace('-', '/'), label: String(+r.month.slice(5)) }));
    put('bars-title', byDay ? `${m}月の日別収支` : '月別の収支');
    put('line-title', byDay ? `${m}月の累計` : '12か月の累計');
    put('table-title', byDay ? '日別の表' : '月別の表');
    put('unit-head', byDay ? '日' : '月');
    const count = series.reduce((s, r) => s + r.count, 0);
    put('report-note', series.some((r) => r.pendingCount) ? '仮の記録も見込み額で計算に入れています。下の表で「仮」の印がある行は、確定すると金額が変わることがあります。' : '');
    drawChart($('bars'), series, 'net', count);
    drawChart($('line'), series, 'cumulative', count);
    const scope = document.querySelector('#scope :checked').value;
    const shops = L.byShop(scope === 'all' ? state.entries : entries);
    $('shops-report').replaceChildren(shops.length
      ? el('ul', { className: 'list' }, ...shops.map((s) => el('li', { className: 'row' },
        el('span', { className: 'row-main' }, el('span', { title: s.name }, s.name || '未入力'), el('span', { className: 'sub' }, `${s.count}件${s.pendingCount ? `（仮${s.pendingCount}件）` : ''}・回収率 ${percent(s)}`)),
        el('span', { className: 'row-num' }, el('strong', { className: tone(s.net) }, signed(s.net)), el('span', { className: 'sub' }, `${yen(s.spent)} → ${yen(s.returned)}`)))))
      : el('p', { className: 'empty' }, 'この期間の記録はまだありません。'));
    const listed = [...series].reverse().filter((r) => !byDay || r.count);
    $('table').hidden = !listed.length;
    $('table-empty').hidden = !!listed.length;
    $('table-rows').replaceChildren(...listed.map((r) => el('tr', {},
      el('th', { scope: 'row' }, byDay ? dayName(r.date).replace(/^.*月/, '') : r.name, ...(r.pendingCount ? [el('span', { className: 'pend' }, '仮')] : [])), el('td', {}, yen(r.spent)), el('td', {}, yen(r.returned)), el('td', { className: tone(r.net) }, signed(r.net)))));
  }

  function drawChart(box, data, field, count) {
    if (!count) return box.replaceChildren(el('p', { className: 'empty' }, '記録を付けるとグラフが出ます。'));
    const W = Math.max(260, box.clientWidth), H = 220, left = 48, right = 6, top = 14, bottom = 26;
    const values = data.map((r) => r[field]);
    const tk = L.ticks(Math.min(...values), Math.max(...values));
    const lo = tk[0], hi = tk[tk.length - 1];
    const Y = (v) => top + ((hi - v) / (hi - lo)) * (H - top - bottom);
    const band = (W - left - right) / data.length;
    const X = (i) => left + band * (i + 0.5);
    const s = svg('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, 'aria-hidden': 'true' });
    for (const v of tk) {
      s.append(svg('line', { x1: left, x2: W - right, y1: Y(v), y2: Y(v), class: v === 0 ? 'base' : 'grid' }),
        svg('text', { x: left - 8, y: Y(v) + 4, 'text-anchor': 'end' }, compact(v)));
    }
    data.forEach((r, i) => s.append(svg('text', { x: X(i), y: H - 6, 'text-anchor': 'middle' }, r.label)));
    const cursor = svg('line', { y1: top, y2: H - bottom, class: 'cursor', visibility: 'hidden' });
    s.append(cursor);
    if (field === 'net') {
      const w = Math.min(18, band * 0.62);
      data.forEach((r, i) => {
        if (!r.net) return;
        const x = X(i) - w / 2, y0 = Y(0), y1 = Y(r.net);
        s.append(svg('path', {
          class: r.net > 0 ? 'plus' : 'minus',
          d: `M${x} ${y0}V${y1}H${x + w}V${y0}Z`,
        }));
      });
    } else {
      // 日別では、まだ来ていない日の線を引かない（先の日付の記録があればそこまで）
      const shown = data.filter((r, i) => !r.date || r.date <= now() || data.slice(i).some((x) => x.count));
      const last = shown.length - 1;
      s.append(svg('polyline', { class: 'series', points: shown.map((r, i) => `${X(i)},${Y(r.cumulative)}`).join(' ') }),
        svg('circle', { class: 'dot', r: 5, cx: X(last), cy: Y(shown[last].cumulative) }));
    }
    const tip = el('div', { className: 'tip', hidden: true });
    const hide = () => { tip.hidden = true; cursor.setAttribute('visibility', 'hidden'); };
    const move = (ev) => {
      const i = Math.floor((ev.clientX - s.getBoundingClientRect().left - left) / band);
      const r = data[i];
      if (!r) return hide();
      cursor.setAttribute('x1', X(i)); cursor.setAttribute('x2', X(i)); cursor.setAttribute('visibility', 'visible');
      tip.replaceChildren(el('span', {}, r.name), el('strong', {}, signed(r[field])));
      tip.hidden = false;
      tip.style.left = Math.min(W - tip.offsetWidth, Math.max(0, X(i) - tip.offsetWidth / 2)) + 'px';
    };
    s.addEventListener('pointermove', move);
    s.addEventListener('pointerdown', move);
    s.addEventListener('pointerleave', hide);
    box.replaceChildren(s, tip);
  }

  // ---- 金額欄：入力中は打った文字のまま、離れたらカンマ区切りにする ----
  for (const input of document.querySelectorAll('.yen input')) {
    input.addEventListener('blur', () => {
      const n = L.parseAmount(input.value);
      if (n !== null && !Number.isNaN(n)) input.value = num(n);
    });
  }

  // ---- 下書き：シートやアプリを閉じても入力途中の内容を残す ----
  const FIELDS = ['date', 'shop', 'pack', 'spent', 'returned', 'memo'];
  function loadDraft() {
    try {
      const d = JSON.parse(localStorage.getItem(DRAFT_KEY));
      if (d && Date.now() - d.savedAt < DRAFT_DAYS * 864e5 && FIELDS.every((k) => typeof d[k] === 'string')) return d;
    } catch (e) { /* 読めない下書きは使わない */ }
    return null;
  }
  function clearDraft() { try { localStorage.removeItem(DRAFT_KEY); } catch (e) { /* 何もしない */ } }
  function saveDraft() {
    if (editing) return;
    const d = Object.fromEntries(FIELDS.map((k) => [k, f[k].value]));
    d.pending = f.status.value === 'pending';
    if (!FIELDS.some((k) => k !== 'date' && d[k].trim())) return clearDraft();
    try { localStorage.setItem(DRAFT_KEY, JSON.stringify({ ...d, savedAt: Date.now() })); } catch (e) { /* 残せなくても入力は続ける */ }
  }

  // ---- 記録の入力 ----
  const form = $('entry-form');
  const f = form.elements;

  function openEntry(entry, date) {
    editing = entry;
    const draft = entry ? null : loadDraft();
    put('entry-h', entry ? '記録を編集' : 'オリパを記録');
    put('submit', entry ? '保存' : '追加');
    $('delete').hidden = !entry;
    fill(entry ? { ...entry, spent: num(entry.spent), returned: num(entry.returned) } : { ...draft, date: date || draft?.date || now() });
    $('draft').hidden = !draft;
    const recent = [...new Set([...state.entries].reverse().map((e) => e.shop).filter(Boolean))].slice(0, 6);
    $('chips').replaceChildren(...recent.map((s) => {
      const b = el('button', { type: 'button' }, s);
      b.onclick = () => { f.shop.value = s; markChip(); saveDraft(); };
      return b;
    }));
    markChip();
    $('entry').showModal();
    form.querySelector('.fields').scrollTop = 0;
  }
  const markChip = () => { for (const b of $('chips').children) b.setAttribute('aria-pressed', String(b.textContent === f.shop.value.trim())); };
  function clearErrors() {
    for (const id of ['amount-error', 'date-error', 'entry-error']) put(id, '');
    for (const k of FIELDS) f[k].removeAttribute('aria-invalid');
  }
  function fill(v) {
    for (const k of FIELDS) f[k].value = v[k] ?? '';
    f.status.value = v.pending === true ? 'pending' : 'fixed';
    clearErrors();
    preview();
  }
  $('discard').onclick = () => { clearDraft(); fill({ date: now() }); $('draft').hidden = true; f.spent.focus(); };

  // 保存する前に、この記録の収支と上限への影響を見せる
  function preview() {
    const pending = f.status.value === 'pending';
    put('returned-label', pending ? '今の見込み額' : '戻った額');
    put('entry-net-label', pending ? 'この記録の仮収支' : 'この記録の収支');
    put('ret-hint', pending ? '今の相場での見込みを入れます。この金額で収支に入り、「仮」と表示します。空欄は0円として計算します。' : '戻った額は、ポイント還元・売却額・手元に残したカードの相場の合計です。');
    const spent = L.parseAmount(f.spent.value), returned = L.parseAmount(f.returned.value);
    const net = (returned || 0) - (spent || 0);
    const ready = (spent !== null || returned !== null) && !Number.isNaN(spent) && !Number.isNaN(returned);
    put('entry-net', ready ? signed(net) : '—', ready ? tone(net) : '');
    const date = f.date.value;
    let msg = '';
    if (state.budget !== null && L.isDate(date) && !Number.isNaN(spent)) {
      const others = L.inPeriod(state.entries, date.slice(0, 8)).filter((e) => e !== editing);
      const b = L.budgetState(L.total(others).spent + (spent || 0), state.budget);
      msg = b.left < 0 ? `保存すると、${+date.slice(5, 7)}月の上限を${yen(-b.left)}超えます。` : `保存後の${+date.slice(5, 7)}月の残り：${yen(b.left)}`;
    }
    put('entry-budget', msg, msg.startsWith('保存すると') ? 'error' : 'hint');
  }
  form.addEventListener('input', () => { clearErrors(); preview(); markChip(); saveDraft(); });

  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    clearErrors();
    const fail = (msg, input) => {
      put(!input ? 'entry-error' : input === f.date ? 'date-error' : 'amount-error', msg);
      input?.setAttribute('aria-invalid', 'true');
      input?.focus();
    };
    const date = f.date.value;
    const spent = L.parseAmount(f.spent.value), returned = L.parseAmount(f.returned.value);
    if (Number.isNaN(spent)) return fail('使った額は、10億円未満の整数で入れてください。', f.spent);
    if (Number.isNaN(returned)) return fail('戻った額は、10億円未満の整数で入れてください。', f.returned);
    if (!spent && !returned) return fail('使った額か戻った額を入れてください。', f.spent);
    if (!L.isDate(date)) return fail('日付を入れてください。', f.date);
    const id = editing?.id || Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
    const pending = f.status.value === 'pending';
    const entry = { id, date, shop: f.shop.value.trim(), pack: f.pack.value.trim(), spent: spent || 0, returned: returned || 0, memo: f.memo.value.trim(), ...(pending && { pending }) };
    const entries = editing ? state.entries.map((e) => (e.id === id ? entry : e)) : [...state.entries, entry];
    const before = [month, picked];
    month = date.slice(0, 7);
    picked = date;
    if (!save({ ...state, entries })) { [month, picked] = before; return fail(SAVE_ERROR); }
    if (!editing) clearDraft();
    $('entry').close();
    toast(editing?.pending && !pending ? '確定しました' : editing ? '保存しました' : pending ? '仮収支に追加しました' : '追加しました');
  });

  $('delete').onclick = () => {
    put('confirm-p', `${dayName(editing.date)} ${editing.pack || editing.shop || '名前なし'}（${signed(editing.returned - editing.spent)}）。元に戻せません。`);
    $('confirm').showModal();
  };
  $('confirm-delete').onclick = () => {
    $('confirm').close();
    if (!save({ ...state, entries: state.entries.filter((e) => e.id !== editing.id) })) return put('entry-error', SAVE_ERROR);
    $('entry').close();
    toast('削除しました');
  };

  // ---- 設定 ----
  const bf = $('budget-form');
  const showBudget = () => { bf.elements.budget.value = state.budget === null ? '' : num(state.budget); put('budget-error', ''); };
  bf.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const budget = L.parseAmount(bf.elements.budget.value);
    if (Number.isNaN(budget)) return put('budget-error', '上限は、10億円未満の整数で入れてください。');
    if (!save({ ...state, budget })) return put('budget-error', SAVE_ERROR);
    showBudget();
    toast(budget === null ? '上限をなしにしました' : '上限を保存しました');
  });
  $('theme').addEventListener('change', (ev) => setUi({ theme: ev.target.value }));

  $('export').onclick = () => {
    const url = URL.createObjectURL(new Blob([L.serialize(state)], { type: 'application/json' }));
    el('a', { href: url, download: `oripa-ledger-${now()}.json` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    put('backup-status', `${state.entries.length}件を書き出しました。`);
  };
  $('import').onclick = () => $('file').click();
  $('file').onchange = async () => {
    const file = $('file').files[0];
    if (!file) return;
    let incoming;
    try { incoming = L.parseData(await file.text()); } catch (err) {
      return put('backup-status', '読み込めませんでした。このアプリで書き出したファイルを選んでください。');
    } finally { $('file').value = ''; }
    if (!save(L.merge(state, incoming))) return put('backup-status', SAVE_ERROR);
    notice('');
    showBudget();
    put('backup-status', `${incoming.entries.length}件を読み込みました。元の記録も残しています。`);
  };

  // ---- 操作 ----
  let started = false;
  function route() {
    if (location.hash === '#main') return;
    const next = location.hash.replace(/^#\/?/, '') || 'home';
    page = PAGES[next] ? next : 'home';
    if (page === 'settings') { showBudget(); put('backup-status', ''); }
    render();
    scrollTo(0, 0);
    // 画面が変わったことを読み上げにも伝える（最初の表示では動かさない）
    if (started) $('page-title').focus({ preventScroll: true });
    started = true;
  }
  addEventListener('hashchange', route);
  const go = (ym) => { month = ym; render(); };
  $('prev').onclick = () => go(L.shiftMonth(month, -1));
  $('next').onclick = () => go(L.shiftMonth(month, 1));
  $('today').onclick = () => go(now().slice(0, 7));

  // 設定以外の画面は、横スライドで月を変える（左へ＝次の月、右へ＝前の月）
  // 縦スクロール・2本指・画面の端から始まる「戻る」操作では動かさない
  // グラフはなぞると金額が出るので、さっと払ったときだけ月を変える
  const FLICK_MS = 300;
  let swipe = null;
  const main = $('main');
  main.addEventListener('touchstart', (ev) => {
    const t = ev.touches[0];
    const ok = page !== 'settings' && ev.touches.length === 1 && t.clientX > 24 && t.clientX < innerWidth - 24;
    swipe = ok ? { x: t.clientX, y: t.clientY, until: ev.target.closest('.chart') ? ev.timeStamp + FLICK_MS : Infinity } : null;
  }, { passive: true });
  main.addEventListener('touchcancel', () => { swipe = null; });
  main.addEventListener('touchend', (ev) => {
    if (!swipe) return;
    const t = ev.changedTouches[0], dx = t.clientX - swipe.x, dy = t.clientY - swipe.y;
    const late = ev.timeStamp > swipe.until;
    swipe = null;
    if (late || Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    const by = dx < 0 ? 1 : -1;
    go(L.shiftMonth(month, by));
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    document.querySelector(`[data-page="${page}"]`).animate(
      [{ transform: `translateX(${by * 32}px)`, opacity: 0.3 }, { transform: 'none', opacity: 1 }], { duration: 180, easing: 'ease-out' });
  });
  $('scope').addEventListener('change', render);
  $('unit').addEventListener('change', render);
  $('hide-toggle').onclick = () => setUi({ hidden: !ui.hidden });
  $('theme-toggle').onclick = () => setUi({ theme: isDark() ? 'light' : 'dark' });
  $('add-day').onclick = () => openEntry(null, selectedDay());
  for (const b of document.querySelectorAll('[data-add]')) b.onclick = () => openEntry(null, defaultDate());
  for (const b of document.querySelectorAll('[data-close]')) b.onclick = () => b.closest('dialog').close();
  // 新規入力は下書きが残るので、背景を押しても閉じられる。編集中は誤って消さないよう閉じない
  $('entry').addEventListener('click', (ev) => { if (ev.target === $('entry') && !editing) $('entry').close(); });
  darkMedia.addEventListener('change', render);
  // 別のタブで更新されたら読み直す
  addEventListener('storage', (ev) => { if (ev.key === KEY || ev.key === UI_KEY || ev.key === null) { load(); loadUi(); render(); } });
  let width = innerWidth;
  addEventListener('resize', () => { if (innerWidth !== width) { width = innerWidth; if (page === 'report') render(); } });

  load();
  loadUi();
  route();
})();
