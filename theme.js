// 保存済みの明るさを描画前に当てる（ちらつきを防ぐ）。未設定なら黒、「自動」なら端末に合わせる
(function () {
  let ui = {};
  try { ui = JSON.parse(localStorage.getItem('gamble-tracker:ui')) || {}; } catch (e) { /* 読めなければ黒 */ }
  if (ui.theme !== 'system') document.documentElement.dataset.theme = ui.theme === 'light' ? 'light' : 'dark';
})();
