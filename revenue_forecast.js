/* revenue_forecast.js — إيراد متوقع جنب الإيراد المحقق (نسخة تجريبية).
   بيضيف كارت في شاشة الإدارة المالية: المحقق + المتوقع من الوحدات المحجوزة والمتاحة. */
(function () {
  if (window.aqariRevenueCard) return;
  var BRD = '#d3cfc6', MUT = '#6b6862', INK = '#3b3a36';
  function n(v) { return Number(v) || 0; }
  function money(v) { return n(v).toLocaleString('en-US'); }
  var fetched = null;
  function units() {
    if (fetched && fetched.length) return fetched;
    if (Array.isArray(window.dataStore) && window.dataStore.length) return window.dataStore;
    return [];
  }
  async function loadUnits() {
    try {
      var cfg = await import('./firebase-config.js');
      var m = await import('https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js');
      var snap = await m.getDocs(m.collection(cfg.db, 'properties'));
      var out = [];
      snap.forEach(function (d) { out.push(d.data()); });
      fetched = out;
    } catch (e) { fetched = []; }
  }
  function st(u) { return String(u.status || '').trim(); }

  function calc() {
    var list = units();
    var sold = list.filter(function (u) { return st(u) === 'تم البيع'; });
    var res = list.filter(function (u) { return st(u) === 'محجوز' || st(u) === 'تم الحجز'; });
    var avail = list.filter(function (u) { return st(u) === 'متاح'; });
    var achieved = sold.reduce(function (s, u) { return s + n(u.price || u.priceAtSale); }, 0);
    var expected = res.reduce(function (s, u) { return s + n(u.price); }, 0);
    var pipeline = Math.round(avail.reduce(function (s, u) { return s + n(u.price); }, 0) * 0.35);
    return { achieved: achieved, expected: expected, pipeline: pipeline, total: achieved + expected + pipeline };
  }

  function card() {
    var c = calc();
    var el = document.createElement('div');
    el.id = 'aqRevCard';
    el.style.cssText = 'background:#fff;border:1px solid ' + BRD + ';border-radius:12px;padding:12px 14px;margin:10px 0;font-family:Cairo,system-ui,sans-serif;direction:rtl';
    el.title = 'الإيراد المحقق من الوحدات المباعة، والمتوقع من المحجوزة، وتقدير من المتاح بنسبة تحويل ٣٥٪';
    el.innerHTML =
      '<div style="font-size:12px;font-weight:800;color:' + INK + ';margin-bottom:8px">الإيراد المتوقع جنب المحقق</div>' +
      '<div style="display:flex;gap:10px;flex-wrap:wrap">' +
        box('المحقق (مباع)', c.achieved, '#40634a') +
        box('متوقع (محجوز)', c.expected, '#3d5a76') +
        box('تقديري (متاح × ٣٥٪)', c.pipeline, '#8a5a1f') +
        box('الإجمالي المتوقع', c.total, INK) +
      '</div>' +
      '<div style="font-size:10.5px;color:' + MUT + ';font-weight:700;margin-top:8px">الأرقام من بيانات الديمو الوهمية.</div>';
    return el;
  }
  function box(l, v, color) {
    return '<div style="flex:1;min-width:140px;border:1px solid #ece7db;border-radius:10px;padding:8px 10px">' +
      '<div style="font-size:10.5px;color:' + MUT + ';font-weight:800">' + l + '</div>' +
      '<div style="font-size:15px;font-weight:800;color:' + color + ';margin-top:2px">' + money(v) + '</div></div>';
  }

  async function mount() {
    if (location.pathname.indexOf('finance') < 0) return;
    if (document.getElementById('aqRevCard')) return;
    var host = document.getElementById('finHeader') || document.querySelector('header') || document.querySelector('main');
    if (!host) return;
    await loadUnits();
    var c = card();
    if (host.id === 'finHeader') host.parentNode.insertBefore(c, host.nextSibling);
    else host.appendChild(c);
  }
  window.aqariRevenueCard = mount;
  setTimeout(mount, 2500);
  setTimeout(mount, 5000);
})();
