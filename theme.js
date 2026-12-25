// 保存済みの明るさを描画前に当てる（白く光るのを防ぐ）
(function () {
  let ui = {};
  try { ui = JSON.parse(localStorage.getItem('gamble-tracker:ui')) || {}; } catch (e) { /* 読めなければ自動 */ }
  if (ui.theme === 'light' || ui.theme === 'dark') document.documentElement.dataset.theme = ui.theme;
})();
