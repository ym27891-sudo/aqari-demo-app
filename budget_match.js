/* budget_match.js — مطابقة وحدات لميزانية العميل (نسخة تجريبية).
   بتضيف زرار جنب البحث في الشاشة الرئيسية: تدخل الميزانية والمنطقة والنوع فتطلع الوحدات المناسبة. */
(function () {
  if (window.aqariBudgetMatch) return;
  var INK = '#3b3a36', MUT = '#6b6862', BRD = '#d3cfc6', BG = '#f7f5ef', ACC = '#4f6f8f';

  function can() {
    if (window.currentUserRole === 'admin') return true;
    try {
      var rs = window.rolesStore || [];
      for (var i = 0; i < rs.length; i++) {
        var r = rs[i];
        if (r && r.name === window.currentUserRole && r.perms && ('canMatchBudget' in r.perms)) return !!r.perms.canMatchBudget;
      }
    } catch (e) {}
    return false;
  }
  function n(v) { return Number(v) || 0; }
  function money(v) { return n(v).toLocaleString('en-US'); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); }
  function units() { return Array.isArray(window.dataStore) ? window.dataStore : []; }

  function open() {
    if (!can()) return;
    var w = document.createElement('div');
    w.style.cssText = 'position:fixed;inset:0;z-index:2147483000;background:rgba(35,32,28,.45);display:flex;align-items:center;justify-content:center;direction:rtl;font-family:Cairo,system-ui,sans-serif;padding:16px';
    w.innerHTML = '<div style="width:min(760px,96vw);max-height:88vh;overflow:auto;background:' + BG + ';border:1px solid ' + BRD + ';border-radius:14px;padding:16px">' +
      '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px"><b style="font-size:14px">مطابقة وحدات لميزانية العميل</b>' +
      '<button id="bmX" style="border:0;background:#ece7db;border-radius:8px;width:28px;height:28px;cursor:pointer" title="إغلاق">×</button></div>' +
      '<div style="font-size:11.5px;color:' + MUT + ';font-weight:600;margin-bottom:10px">اكتب ميزانية العميل والمنطقة، والشاشة تطلع الوحدات المتاحة اللي في حدودها.</div>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:8px">' +
        '<input id="bmBudget" type="number" placeholder="الميزانية بالجنيه" value="2500000" style="flex:1;min-width:170px;border:1px solid ' + BRD + ';border-radius:9px;padding:8px;font-family:inherit" title="ميزانية العميل">' +
        '<select id="bmType" style="border:1px solid ' + BRD + ';border-radius:9px;padding:8px;font-family:inherit" title="نوع الوحدة"><option value="">كل الأنواع</option><option>شقة</option><option>فيلا</option><option>مكتب</option></select>' +
        '<button id="bmGo" style="border:0;border-radius:9px;background:' + ACC + ';color:#fff;font-weight:800;padding:8px 16px;font-family:inherit;cursor:pointer" title="اعرض الوحدات المطابقة">مطابقة</button>' +
      '</div><div id="bmOut"></div></div>';
    document.body.appendChild(w);
    w.querySelector('#bmX').onclick = function () { w.remove(); };
    w.querySelector('#bmGo').onclick = function () { run(w); };
    run(w);
  }

  function run(w) {
    var budget = n(w.querySelector('#bmBudget').value) || 0;
    var type = w.querySelector('#bmType').value;
    var list = units().filter(function (u) {
      var st = String(u.status || '').trim();
      if (st !== 'متاح' && st !== 'معلق') return false;
      if (type && String(u.type || u.unitType || '').indexOf(type) < 0) return false;
      var price = n(u.price);
      return price > 0 && price <= budget * 1.05;
    }).sort(function (a, b) { return n(b.price) - n(a.price); }).slice(0, 12);
    var out = w.querySelector('#bmOut');
    if (!list.length) { out.innerHTML = '<div style="border:1px dashed #c9c4b7;border-radius:10px;padding:12px;font-size:12px;color:' + MUT + '">مفيش وحدة متاحة في الميزانية دي. جرب تزود الميزانية ١٠٪.</div>'; return; }
    out.innerHTML = '<table style="width:100%;border-collapse:collapse;font-size:12px;background:#fff;border:1px solid ' + BRD + ';border-radius:10px;overflow:hidden">' +
      '<thead><tr style="background:#f1efe9;color:' + MUT + ';font-size:10.5px"><th style="padding:6px;text-align:right">الوحدة</th><th style="padding:6px;text-align:right">العمارة</th><th style="padding:6px;text-align:right">النوع</th><th style="padding:6px;text-align:right">المساحة</th><th style="padding:6px;text-align:right">السعر</th><th style="padding:6px;text-align:right">فرق الميزانية</th></tr></thead><tbody>' +
      list.map(function (u) {
        var diff = budget - n(u.price);
        return '<tr><td style="padding:6px;border-top:1px solid #ece7db"><b>' + esc(u.name || u.unitName || u.unit || '—') + '</b></td>' +
          '<td style="padding:6px;border-top:1px solid #ece7db">' + esc(u.building || u.buildingName || '—') + '</td>' +
          '<td style="padding:6px;border-top:1px solid #ece7db">' + esc(u.type || u.unitType || '—') + '</td>' +
          '<td style="padding:6px;border-top:1px solid #ece7db">' + esc(u.area || u.size || '—') + '</td>' +
          '<td style="padding:6px;border-top:1px solid #ece7db">' + money(u.price) + '</td>' +
          '<td style="padding:6px;border-top:1px solid #ece7db;color:' + (diff >= 0 ? '#40634a' : '#8a5a1f') + '">' + (diff >= 0 ? 'متاح ' + money(diff) : 'زيادة ' + money(-diff)) + '</td></tr>';
      }).join('') + '</tbody></table><div style="font-size:11px;color:' + MUT + ';margin-top:6px;font-weight:600">الأرقام من بيانات الديمو الوهمية.</div>';
  }

  function mount() {
    if (!can()) return;
    if (document.getElementById('budgetMatchBtn')) return;
    /* الزرار بيقعد في نفس سطر البحث والفلاتر، بنفس ارتفاعهم، عشان ما يطفش فوق الجدول */
    var host = null, anchor = null;
    var af = document.getElementById('availableFilterBtn');
    var sm = document.getElementById('searchModeBtn');
    if (af && af.parentNode && af.offsetParent) { host = af.parentNode; anchor = af.nextSibling; }
    else if (sm && sm.parentNode && sm.offsetParent) { host = sm.parentNode; anchor = sm.nextSibling; }
    if (!host) {
      var inp = document.getElementById('searchBox');
      if (inp && inp.offsetParent) {
        var row = inp.closest('.flex.flex-wrap') || inp.parentElement.parentElement;
        if (row) host = row;
      }
    }
    if (!host) {
      var b0 = document.getElementById('viewToggleBtn') || document.getElementById('boardViewBtn');
      if (b0 && b0.offsetParent) { host = b0.parentNode; anchor = b0.nextSibling; }
    }
    if (!host) return;
    var b = document.createElement('button');
    b.id = 'budgetMatchBtn';
    b.type = 'button';
    b.className = 'erp-filter-btn !h-9 !px-3 !rounded-lg';
    b.textContent = 'مطابقة ميزانية';
    b.title = 'تدخل ميزانية العميل فتطلع الوحدات المناسبة';
    b.onclick = open;
    b.style.whiteSpace = 'nowrap';
    if (anchor) host.insertBefore(b, anchor); else host.appendChild(b);
  }
  window.aqariBudgetMatch = open;
  var tries = 0;
  function poll() { mount(); if (++tries < 20) setTimeout(poll, 1500); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(poll, 1500); });
  else setTimeout(poll, 1500);
  window.addEventListener('aqari-perms-ready', function () { tries = 0; setTimeout(poll, 500); });
})();
