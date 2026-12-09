/* accounting_link.js — الربط مع برنامج محاسبة خارجي (نسخة تجريبية).
   كارت في الإدارة المالية: حالة الربط، تصدير اليومية، وخريطة الحسابات. كله عرض وهمي. */
(function () {
  if (window.aqariAccountingLink) return;
  var BRD = '#d3cfc6', MUT = '#6b6862', INK = '#3b3a36', ACC = '#4f6f8f';
  function can() {
    if (window.currentUserRole === 'admin') return true;
    try {
      var rs = window.rolesStore || [];
      for (var i = 0; i < rs.length; i++) {
        var r = rs[i];
        if (r && r.name === window.currentUserRole && r.perms && ('canManageAccountingLink' in r.perms)) return !!r.perms.canManageAccountingLink;
      }
    } catch (e) {}
    return false;
  }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); }

  function build() {
    var el = document.createElement('div');
    el.id = 'aqAccCard';
    el.style.cssText = 'background:#fff;border:1px solid ' + BRD + ';border-radius:12px;padding:12px 14px;margin:10px 0;font-family:Cairo,system-ui,sans-serif;direction:rtl';
    el.innerHTML =
      '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">' +
        '<div><div style="font-size:12px;font-weight:800;color:' + INK + '">الربط مع برنامج محاسبة</div>' +
        '<div style="font-size:10.5px;color:' + MUT + ';font-weight:700;margin-top:2px">تصدير اليومية والقيود لأي برنامج محاسبة، وخريطة حسابات جاهزة.</div></div>' +
        '<span style="font-size:10.5px;font-weight:800;border:1px solid #b9cdba;background:#eef4ee;color:#40634a;border-radius:999px;padding:2px 10px">مربوط (عرض تجريبي)</span>' +
      '</div>' +
      '<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:10px">' +
        '<button id="accCsv" style="border:1px solid ' + BRD + ';background:#fff;border-radius:9px;padding:6px 11px;font-family:inherit;font-size:12px;font-weight:800;color:' + INK + ';cursor:pointer" title="تنزيل اليومية بصيغة CSV تفتح في أي برنامج محاسبة">تصدير اليومية CSV</button>' +
        '<button id="accMap" style="border:1px solid ' + BRD + ';background:#fff;border-radius:9px;padding:6px 11px;font-family:inherit;font-size:12px;font-weight:800;color:' + INK + ';cursor:pointer" title="خريطة الحسابات بين النظام وبرنامج المحاسبة">خريطة الحسابات</button>' +
        '<button id="accSync" style="border:0;background:' + ACC + ';color:#fff;border-radius:9px;padding:6px 12px;font-family:inherit;font-size:12px;font-weight:800;cursor:pointer" title="مزامنة آخر القيود (عرض تجريبي)">مزامنة الآن</button>' +
      '</div>' +
      '<div id="accOut" style="font-size:11px;color:' + MUT + ';font-weight:700;margin-top:8px;min-height:16px"></div>';
    return el;
  }

  function mount() {
    if (location.pathname.indexOf('finance') < 0) return;
    if (document.getElementById('aqAccCard')) return;
    var host = document.getElementById('finHeader') || document.querySelector('header') || document.querySelector('main');
    if (!host) return;
    var el = build();
    if (host.id === 'finHeader') host.parentNode.insertBefore(el, host.nextSibling);
    else host.appendChild(el);
    el.querySelector('#accCsv').onclick = function () {
      if (!can()) { el.querySelector('#accOut').textContent = 'التصدير للمدير أو اللي عنده صلاحية الربط المحاسبي.'; return; }
      var rows = [['التاريخ', 'البيان', 'الحساب', 'مدين', 'دائن']];
      (Array.isArray(window.financeTransactionsStore) ? window.financeTransactionsStore : []).slice(0, 200).forEach(function (t) {
        rows.push([t.date || '', t.description || t.title || '', t.category || '', t.amount || 0, '']);
      });
      if (rows.length === 1) { rows.push(['', 'لا توجد قيود في الدورة الحالية', '', '', '']); }
      var csv = '\uFEFF' + rows.map(function (r) { return r.join(','); }).join('\n');
      var a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
      a.download = 'journal-demo.csv'; a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 3000);
      el.querySelector('#accOut').textContent = 'اتنزلت اليومية — ' + (rows.length - 1) + ' قيد.';
    };
    el.querySelector('#accMap').onclick = function () {
      el.querySelector('#accOut').innerHTML = 'خريطة الحسابات: إيراد مبيعات ← ٤١٠٠ · عمولات ← ٥٢٠٠ · مصاريف ← ٦١٠٠ · خزنة ← ١٠١٠ · عملاء ← ١٢٠٠';
    };
    el.querySelector('#accSync').onclick = function () {
      if (!can()) { el.querySelector('#accOut').textContent = 'المزامنة للمدير أو اللي عنده صلاحية الربط المحاسبي.'; return; }
      el.querySelector('#accOut').textContent = 'اتزامن آخر ١٢ قيد مع برنامج المحاسبة (عرض تجريبي).';
    };
  }
  window.aqariAccountingLink = mount;
  setTimeout(mount, 2600);
})();
