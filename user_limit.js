/* ===== حد المستخدمين لكل شركة (user_limit.js) =====
   - حساب الصيانة (أو الأدمن) بيحدد أقصى عدد مستخدمين للشركة من لوحة الصيانة.
   - المنع من الشاشة بس: (1) طلب الانضمام بيترفض لو الشركة وصلت الحد، (2) موافقة الأدمن على طلب قديم بتترفض كمان.
   - مفيش أي تغيير في قواعد Firebase. الحد بيتخزن في settings/companyConfig مفتاح maxUsers (0 أو فاضي = بدون حد).
   - مالك الشركة (admin) وحساب الصيانة (support) مش بيتحسبوا في العدد.
   - قراءات: قراءة واحدة لإعدادات الشركة عند اللزوم + قراءة عدّ واحدة. لو قائمة المستخدمين محمّلة عند الأدمن بنستخدمها بدون أي قراءة. */
(function () {
  'use strict';
  if (window.__aqariUserLimitLoaded) return;
  window.__aqariUserLimitLoaded = true;

  var EXCLUDED = ['admin', 'support'];
  var CFG_CACHE_MS = 5 * 60 * 1000;

  var st = { fs: null, db: null, cfgRef: null, limit: null, limitAt: 0 };

  function logErr(e) {
    try { console.error('[userlimit]', e); } catch (_) { }
    try { if (typeof window.logTechError === 'function') window.logTechError('user_limit', String((e && e.message) || e)); } catch (_) { }
  }
  function toast(msg, type) {
    try { if (typeof window.showToast === 'function') { window.showToast(msg, type || 'error'); return; } } catch (e) { }
    try { console.warn('[userlimit]', msg); } catch (e) { }
  }

  async function sdk() {
    if (st.fs && st.db) return st;
    var cfg = await import('./firebase-config.js');
    var fs = await import('https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js');
    st.fs = fs;
    st.db = cfg.db;
    st.cfgRef = fs.doc(cfg.db, 'settings', 'companyConfig');
    return st;
  }

  function roleOf(u) { return String((u && u.role) || '').toLowerCase(); }
  function isExcluded(u) { return EXCLUDED.indexOf(roleOf(u)) > -1; }

  /* الحد الأقصى: 0 أو فاضي = بدون حد */
  async function getLimit(force) {
    if (!force && st.limit !== null && (Date.now() - st.limitAt) < CFG_CACHE_MS) return st.limit;
    var c = await sdk();
    var d = await c.fs.getDoc(c.cfgRef);
    var v = d.exists() ? d.data().maxUsers : null;
    st.limit = (v === null || v === undefined || v === '') ? 0 : Number(v) || 0;
    st.limitAt = Date.now();
    return st.limit;
  }

  /* عدد الحسابات المستخدمة (بدون الأدمن والصيانة وبدون الطلبات المعلقة) */
  async function usedCount() {
    if (Array.isArray(window.allUsersData) && window.allUsersData.length) {
      return window.allUsersData.filter(function (u) { return !isExcluded(u) && roleOf(u) !== 'pending'; }).length;
    }
    var c = await sdk();
    var q = c.fs.query(c.fs.collection(c.db, 'users'), c.fs.where('role', 'not-in', ['admin', 'support', 'pending']));
    var snap = await c.fs.getCountFromServer(q);
    return snap.data().count;
  }

  function pendingCount() {
    if (!Array.isArray(window.allUsersData)) return null;
    return window.allUsersData.filter(function (u) { return roleOf(u) === 'pending'; }).length;
  }

  /* ---------------- 1) منع طلب انضمام جديد عند الحد ---------------- */
  var checking = false;
  document.addEventListener('submit', function (ev) {
    var f = ev.target;
    if (!f || f.id !== 'form-register') return;
    if (window.__ulAllowSubmit) { window.__ulAllowSubmit = false; return; }
    if (checking) { ev.preventDefault(); ev.stopPropagation(); return; }
    ev.preventDefault();
    ev.stopPropagation();
    checking = true;
    (async function () {
      var blocked = false, lim = 0;
      try {
        lim = await getLimit(true);
        if (lim > 0) blocked = (await usedCount()) >= lim;
      } catch (e) { logErr(e); }
      checking = false;
      if (blocked) {
        toast('الشركة وصلت لحد المستخدمين (' + lim + '). مينفعش يتعمل حساب جديد دلوقتي. كلم مدير الشركة يرفع الحد أو يقفل حساب قديم.', 'error');
        var box = document.getElementById('ulRegNote');
        if (!box) {
          box = document.createElement('div');
          box.id = 'ulRegNote';
          box.style.cssText = 'margin-top:10px;background:#fdecec;border:1px solid #f3c9c9;color:#a52020;border-radius:10px;padding:9px 11px;font-size:12px;font-weight:800;line-height:1.7;text-align:center';
          f.appendChild(box);
        }
        box.textContent = 'الشركة وصلت لحد المستخدمين (' + lim + '). الحساب الجديد مش هيتفتح. كلم مدير الشركة.';
        return;
      }
      var note = document.getElementById('ulRegNote');
      if (note && note.parentNode) note.parentNode.removeChild(note);
      window.__ulAllowSubmit = true;
      try {
        if (typeof window.handleRegisterSubmit === 'function') window.handleRegisterSubmit(ev);
      } catch (e) { logErr(e); }
    })();
  }, true);

  /* ---------------- 2) منع الموافقة على طلب عند الحد ---------------- */
  function wrapUpdateRole() {
    if (window.__ulRoleWrapped || typeof window.updateUserRole !== 'function') return;
    var orig = window.updateUserRole;
    window.updateUserRole = async function (id, newRole) {
      try {
        var target = null;
        var list = Array.isArray(window.allUsersData) ? window.allUsersData : [];
        for (var i = 0; i < list.length; i++) { if (list[i].id === id) { target = list[i]; break; } }
        var activating = String(newRole || '') !== 'pending' && !(target && isExcluded(target));
        if (activating) {
          var lim = await getLimit(false);
          if (lim > 0) {
            var used = await usedCount();
            if (used >= lim) {
              toast('وصلتوا لحد المستخدمين (' + lim + '). ارفع الحد من لوحة الصيانة أو اقفل حساب قبل ما توافق على طلب جديد.', 'error');
              return;
            }
          }
        }
      } catch (e) { logErr(e); }
      return orig.apply(this, arguments);
    };
    window.__ulRoleWrapped = true;
  }

  /* ---------------- 3) كارت الحد في لوحة الصيانة ---------------- */
  var CSS = '#ulCard{--ink:#1e2a44;--mut:#6b6f7a;--line:#e7e2d9}';

  function injectCard() {
    var panel = document.getElementById('supportScreen');
    if (!panel) return;
    if (panel.querySelector('#ulCard')) return;
    var feat = document.getElementById('spFeatList');
    if (!feat || !feat.parentNode) return;

    var card = document.createElement('div');
    card.id = 'ulCard';
    card.className = 'sp-card';
    card.style.marginBottom = '14px';
    card.innerHTML = '<style>' + CSS + '</style>' +
      '<div class="sp-grp">حد المستخدمين (لكل شركة)</div>' +
      '<div class="sp-row"><div><div class="sp-name">أقصى عدد مستخدمين</div><div class="sp-note">0 أو فاضي = بدون حد. مالك الشركة وحساب الصيانة مش بيتحسبوا، والطلبات المعلقة مش بتتحسب.</div></div>' +
      '<input class="sp-in" id="ulMax" type="number" min="0" max="9999" inputmode="numeric" placeholder="بدون حد"></div>' +
      '<div class="sp-row"><div><div class="sp-name">المستخدمون الحاليون</div><div class="sp-note" id="ulUsedNote">بيتحسب من الحسابات المفعّلة.</div></div><b id="ulUsed" style="color:#1e2a44;font-size:15px">—</b></div>' +
      '<div class="sp-row"><div><div class="sp-name">طلبات بانتظار الموافقة</div><div class="sp-note">الطلبات دي مش بتتحول لحسابات وهي واقفة عند الحد.</div></div><b id="ulPending" style="color:#1e2a44;font-size:15px">—</b></div>' +
      '<div style="display:flex;align-items:center;gap:10px;padding:12px 0;border-top:1px solid #e7e2d9"><button class="sp-btn" id="ulSave">حفظ الحد</button><span id="ulMsg" style="font-size:12px;color:#6b6f7a"></span></div>';
    feat.parentNode.insertBefore(card, feat);

    var inp = card.querySelector('#ulMax');
    var msg = card.querySelector('#ulMsg');
    var usedEl = card.querySelector('#ulUsed');
    var pendEl = card.querySelector('#ulPending');

    getLimit(true).then(function (lim) {
      inp.value = lim > 0 ? String(lim) : '';
      var u = Array.isArray(window.allUsersData) ? (window.allUsersData.filter(function (x) { return !isExcluded(x) && roleOf(x) !== 'pending'; }).length) : null;
      var p = pendingCount();
      usedEl.textContent = (u === null) ? '—' : String(u);
      pendEl.textContent = (p === null) ? '—' : String(p);
      if (u === null) card.querySelector('#ulUsedNote').textContent = 'العدد بيبان لما تفتحها من حساب الأدمن (حساب الصيانة مش بيقرا المستخدمين).';
    }).catch(function (e) { logErr(e); msg.style.color = '#b00'; msg.textContent = 'ما قدرتش أقرا الإعدادات.'; });

    card.querySelector('#ulSave').onclick = async function () {
      var raw = String(inp.value || '').trim();
      var val = raw === '' ? 0 : parseInt(raw, 10);
      if (isNaN(val) || val < 0) { msg.style.color = '#b00'; msg.textContent = 'اكتب رقم صحيح (0 = بدون حد).'; return; }
      if (!confirm(val > 0 ? ('حفظ حد ' + val + ' مستخدم للشركة؟') : 'إلغاء الحد (بدون حد)؟')) return;
      msg.style.color = '#6b6f7a'; msg.textContent = 'جاري الحفظ...';
      try {
        var c = await sdk();
        await c.fs.setDoc(c.cfgRef, { maxUsers: val }, { merge: true });
        st.limit = val; st.limitAt = Date.now();
        msg.style.color = '#2f6b43'; msg.textContent = 'اتحفظ.';
      } catch (e) {
        logErr(e);
        msg.style.color = '#b00'; msg.textContent = 'اترفض: ' + (e.code || 'error');
      }
    };
  }

  function watchPanel() {
    try {
      var mo = new MutationObserver(function () { try { injectCard(); } catch (e) { logErr(e); } });
      mo.observe(document.body, { childList: true, subtree: true });
      injectCard();
    } catch (e) { logErr(e); }
  }

  /* ---------------- تشغيل ---------------- */
  var tries = 0;
  var timer = setInterval(function () {
    tries++;
    try {
      wrapUpdateRole();
      injectCard();
      if (tries > 600) clearInterval(timer);
    } catch (e) { logErr(e); }
  }, 1000);

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { try { watchPanel(); } catch (e) { logErr(e); } });
  } else {
    watchPanel();
  }

  window.companyUserLimit = {
    limit: function (force) { return getLimit(!!force); },
    used: usedCount,
    pending: pendingCount,
    isExcluded: isExcluded
  };
})();
