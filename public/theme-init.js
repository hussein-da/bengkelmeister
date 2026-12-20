// läuft vor dem ersten Bild, damit die Seite nicht kurz hell aufblitzt: gewählte Darstellung (bm.theme) oder System
(function () {
  try {
    var t = localStorage.getItem('bm.theme');
    var dark = t === 'dark' || (t !== 'light' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.dataset.mode = dark ? 'dark' : 'light';
  } catch (e) {}
})();
