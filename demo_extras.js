/* demo_extras.js — إحصائية المشاريع بالنسبة (بتفتح من لوحة الإدارة ← أدوات) وسجل الشيكات.
   كل شاشة ليها صلاحية لوحدها في شاشة الرتب (الأدمن دايماً يشوفها) وتلميح عند الوقوف على الزرار. بتقرا من بيانات الشاشة الحالية، مفيش قراءة جديدة من السيرفر. */
(function () {
  if (window.AqariExtras) return;
  var PERMS = { stats: 'canViewProjectStats', cheques: 'canManageCheques' };
  var GROUPS = [
    { key: 'avail', label: 'متاح', color: '#cfe0d3', ink: '#2f5a3c' },
    { key: 'pend', label: 'معلق', color: '#d5dde8', ink: '#3b4f68' },
    { key: 'res', label: 'محجوز', color: '#efdfb8', ink: '#6b5415' },
    { key: 'sold', label: 'مباع / متعاقد', color: '#e6c9c4', ink: '#6e3a33' }
  ];
  function isAdmin() { return window.currentUserRole === 'admin'; }
  function can(k) {
    if (isAdmin()) return true;
    try {
      var role = window.currentUserRole;
      var r = (window.rolesStore || []).find(function (x) { return x && x.name === role; });
      return !!(r && r.perms && r.perms[PERMS[k]]);
    } catch (e) { return false; }
  }
  function units() { return Array.isArray(window.dataStore) ? window.dataStore : []; }
  function grp(u) {
    var s = String(u && u.status || '').trim();
    if (s === 'متاح') return 'avail';
    if (s === 'معلق') return 'pend';
    if (s === 'محجوز' || s === 'تم الحجز') return 'res';
    if (s === 'تم البيع' || s === 'مباع' || s === 'تم التعاقد') return 'sold';
    return 'avail' === s ? 'avail' : 'other';
  }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); }
  function css() {
    if (document.getElementById('aqExtrasCss')) return;
    var st = document.createElement('style'); st.id = 'aqExtrasCss';
    st.textContent = '#aqExtrasModal{position:fixed;inset:0;z-index:99990;background:rgba(37,48,59,.45);display:flex;align-items:center;justify-content:center;direction:rtl;font-family:inherit}' +
      '#aqExtrasModal .bx{background:#faf8f3;border:1px solid #ddd6c8;border-radius:14px;width:min(920px,94vw);max-height:88vh;overflow:auto;padding:18px 20px;color:#2b3440}' +
      '#aqExtrasModal h3{margin:0;font-size:18px;font-weight:900;color:#2f4a63}' +
      '#aqExtrasModal .hd{display:flex;justify-content:space-between;align-items:center;margin-bottom:12px}' +
      '#aqExtrasModal .x{border:0;background:#ece7db;border-radius:8px;width:32px;height:32px;font-size:18px;cursor:pointer}' +
      '#aqExtrasModal table{width:100%;border-collapse:collapse;font-size:13px}' +
      '#aqExtrasModal th,#aqExtrasModal td{padding:8px 10px;border-bottom:1px solid #e4ddcf;text-align:right}' +
      '#aqExtrasModal th{background:#ece7db;font-weight:900}' +
      '#aqExtrasModal td.n{text-align:center;font-variant-numeric:tabular-nums}' +
      '#aqExtrasModal .pc{display:block;font-size:11px;color:#6a7480}' +
      '#aqExtrasModal .lg{display:flex;gap:14px;flex-wrap:wrap;margin:8px 0 12px;font-size:12px}' +
      '#aqExtrasModal .lg i{display:inline-block;width:14px;height:14px;border-radius:4px;vertical-align:middle;margin-left:5px}' +
      '#aqExtrasModal .fl{display:flex;align-items:flex-start;gap:10px;padding:8px 0;border-bottom:1px solid #e4ddcf}' +
      '#aqExtrasModal .fl b{min-width:70px;font-size:13px;padding-top:6px}' +
      '#aqExtrasModal .cs{display:flex;flex-wrap:wrap;gap:6px}' +
      '#aqExtrasModal .ch{border-radius:8px;padding:5px 9px;font-size:12px;font-weight:800;min-width:64px;text-align:center}' +
      '#aqExtrasModal select{border:1px solid #ddd6c8;border-radius:8px;padding:6px 10px;background:#fff;font-family:inherit;font-size:13px}';
    document.head.appendChild(st);
  }
  function close() { var m = document.getElementById('aqExtrasModal'); if (m) m.remove(); }
  function shell(title, body) {
    css(); close();
    var m = document.createElement('div'); m.id = 'aqExtrasModal';
    m.innerHTML = '<div class="bx"><div class="hd"><h3>' + esc(title) + '</h3><button class="x" type="button" aria-label="إغلاق">&times;</button></div>' + body + '</div>';
    m.addEventListener('click', function (e) { if (e.target === m) close(); });
    m.querySelector('.x').onclick = close;
    document.body.appendChild(m);
    return m;
  }
  function pct(a, t) { return t ? Math.round(a * 1000 / t) / 10 : 0; }
  function stats() {
    if (!can('stats')) return;
    var by = {};
    units().forEach(function (u) {
      var a = String(u.area || u.project || 'بدون مشروع');
      var o = by[a] || (by[a] = { avail: 0, pend: 0, res: 0, sold: 0, other: 0, t: 0 });
      o[grp(u)]++; o.t++;
    });
    var names = Object.keys(by).sort();
    var tot = { avail: 0, pend: 0, res: 0, sold: 0, other: 0, t: 0 };
    var rows = names.map(function (n) {
      var o = by[n]; Object.keys(tot).forEach(function (k) { tot[k] += o[k]; });
      return '<tr><td>' + esc(n) + '</td><td class="n">' + o.t + '</td>' + GROUPS.map(function (g) { return '<td class="n">' + o[g.key] + '<span class="pc">' + pct(o[g.key], o.t) + '%</span></td>'; }).join('') + '</tr>';
    }).join('');
    var foot = '<tr style="font-weight:900;background:#f1ede2"><td>الإجمالي</td><td class="n">' + tot.t + '</td>' + GROUPS.map(function (g) { return '<td class="n">' + tot[g.key] + '<span class="pc">' + pct(tot[g.key], tot.t) + '%</span></td>'; }).join('') + '</tr>';
    var note = tot.other ? '<div style="font-size:12px;color:#6a7480;margin-top:8px">' + tot.other + ' وحدة بحالة تانية مش داخلة في الأعمدة دي.</div>' : '';
    shell('إحصائية المشاريع: متاح / معلق / محجوز / مباع', '<table><thead><tr><th>المشروع</th><th>الوحدات</th>' + GROUPS.map(function (g) { return '<th>' + g.label + '</th>'; }).join('') + '</tr></thead><tbody>' + (rows || '<tr><td colspan="6">مفيش وحدات محملة</td></tr>') + foot + '</tbody></table>' + note);
  }
  function injectRoles() {
    try {
      window.ROLE_PERMISSION_MAP = window.ROLE_PERMISSION_MAP || {};
      window.ROLE_PERMISSION_MAP.chk_proj_stats = PERMS.stats; window.ROLE_PERMISSION_MAP.chk_cheques = PERMS.cheques;
      var anchor = document.getElementById('perm_canManageRoles');
      var wrap = anchor && (anchor.closest('label') || anchor);
      if (!wrap || !wrap.parentNode) return;
      [['chk_proj_stats', 'إحصائية المشاريع (متاح/محجوز/مباع بالنسبة)', 'يظهر زرار إحصائية المشاريع في شاشة المخزون'], ['chk_cheques', 'سجل الشيكات (الإدارة المالية)', 'يظهر زرار سجل الشيكات في تبويب الأقساط وتقدر تسجل شيك وتغير حالته']].forEach(function (x) {
        if (document.getElementById(x[0])) return;
        var label = document.createElement('label'); label.className = 'flex items-center gap-2 cursor-pointer hover:bg-white p-1.5 rounded transition'; label.title = x[2];
        label.innerHTML = '<input type="checkbox" id="' + x[0] + '" class="role-chk"> ' + x[1];
        wrap.parentNode.insertBefore(label, wrap);
      });
    } catch (e) { }
  }
  function refresh() {
    injectRoles();
    var b = document.getElementById('sidebarBtnProjStats');
    if (b) b.classList.toggle('hidden', !can('stats'));
  }
  function boot() { refresh(); var n = 0, t = setInterval(function () { refresh(); if (++n > 400) clearInterval(t); }, 1500); }
  window.AqariExtras = { stats: stats, close: close };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
