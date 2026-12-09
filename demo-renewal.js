/* demo-renewal.js — نافذة طلب تجديد التجربة (نسخة تجريبية فقط) */
(function () {
  var PALETTE = { page: '#f1efe9', border: '#d3cfc6', accent: '#4f6f8f', text: '#2f2b26', muted: '#8d897f' };

  var WA_NUMBER = '201121148954';
  function waNumber() { return WA_NUMBER; }

  function buildModal() {
    if (document.getElementById('aqari-renewal-modal')) return document.getElementById('aqari-renewal-modal');

    var wrap = document.createElement('div');
    wrap.id = 'aqari-renewal-modal';
    wrap.style.cssText = 'position:fixed;inset:0;z-index:2147483600;display:flex;align-items:center;justify-content:center;background:rgba(28,26,22,.45);direction:rtl;font-family:Cairo,system-ui,sans-serif';

    var card = document.createElement('div');
    card.style.cssText = 'width:min(420px,92vw);background:' + PALETTE.page + ';border:1px solid ' + PALETTE.border + ';border-radius:16px;box-shadow:0 18px 40px rgba(0,0,0,.22);padding:18px 18px 14px';

    card.innerHTML =
      '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px">' +
        '<h3 style="margin:0;font-size:15px;font-weight:800;color:' + PALETTE.text + '">طلب تجديد الاشتراك</h3>' +
        '<button id="aqari-renewal-x" aria-label="إغلاق" style="border:0;background:transparent;color:' + PALETTE.muted + ';font-size:18px;cursor:pointer;line-height:1">×</button>' +
      '</div>' +
      '<p style="margin:0 0 12px;font-size:12px;color:' + PALETTE.muted + '">اختر مدة التجديد وسيتواصل معك فريق عقاري لتأكيد الاشتراك.</p>' +
      '<div id="aqari-renewal-durations" style="display:flex;gap:8px;margin-bottom:12px"></div>' +
      '<label style="display:block;font-size:12px;color:' + PALETTE.muted + ';margin-bottom:4px">ملاحظة (اختياري)</label>' +
      '<textarea id="aqari-renewal-note" rows="2" style="width:100%;box-sizing:border-box;border:1px solid ' + PALETTE.border + ';border-radius:10px;background:#fff;padding:8px;font-family:inherit;font-size:12.5px;color:' + PALETTE.text + ';resize:vertical"></textarea>' +
      '<div style="display:flex;gap:8px;margin-top:14px">' +
        '<button id="aqari-renewal-send" style="flex:1;border:0;border-radius:10px;background:' + PALETTE.accent + ';color:#fff;font-weight:700;font-size:13px;padding:10px 12px;cursor:pointer;font-family:inherit">إرسال طلب التجديد</button>' +
      '</div>' +
      '<div id="aqari-renewal-ok" style="display:none;margin-top:10px;font-size:12.5px;font-weight:700;color:' + PALETTE.accent + '"></div>';

    wrap.appendChild(card);
    document.body.appendChild(wrap);

    var months = 3;
    var box = card.querySelector('#aqari-renewal-durations');
    [1, 3, 6, 12].forEach(function (m) {
      var b = document.createElement('button');
      b.type = 'button';
      b.dataset.months = m;
      b.textContent = m + ' شهر';
      b.style.cssText = 'flex:1;border-radius:10px;padding:8px 4px;font-size:12.5px;font-weight:700;cursor:pointer;font-family:inherit;border:1px solid ' + PALETTE.border + ';background:#fff;color:' + PALETTE.text;
      b.addEventListener('click', function () {
        months = m;
        Array.prototype.forEach.call(box.children, function (c) {
          var on = c === b;
          c.style.background = on ? PALETTE.accent : '#fff';
          c.style.color = on ? '#fff' : PALETTE.text;
          c.style.borderColor = on ? PALETTE.accent : PALETTE.border;
        });
      });
      box.appendChild(b);
      if (m === months) b.click();
    });

    function close() { wrap.remove(); }
    card.querySelector('#aqari-renewal-x').addEventListener('click', close);
    wrap.addEventListener('click', function (e) { if (e.target === wrap) close(); });

    function message() {
      var note = (card.querySelector('#aqari-renewal-note').value || '').trim();
      var email = '';
      try { email = (localStorage.getItem('demoUserEmail') || ''); } catch (e) {}
      return 'طلب تجديد نسخة عقاري' + '\nالمدة: ' + months + ' شهر' + (email ? '\nالحساب: ' + email : '') + (note ? '\nملاحظة: ' + note : '');
    }

    card.querySelector('#aqari-renewal-send').addEventListener('click', function () {
      var note = (card.querySelector('#aqari-renewal-note').value || '').trim();
      document.dispatchEvent(new CustomEvent('aqari-renewal-request', { detail: { months: months, note: note } }));
      try {
        if (typeof window.logSecretAudit === 'function') {
          window.logSecretAudit('طلب تجديد اشتراك', 'المدة: ' + months + ' شهر' + (note ? ' — ملاحظة: ' + note : ''));
        }
      } catch (e) {}
      try {
        import('./firebase-config.js').then(function (m) {
          return import('https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js').then(function (fs) {
            return fs.addDoc(fs.collection(m.db, 'board_requests'), {
              type: 'renewal', months: months, note: note || '', status: 'جديد',
              demo: true, createdAt: Date.now()
            });
          });
        }).catch(function () {});
      } catch (e) {}
      window.open('https://wa.me/' + waNumber() + '?text=' + encodeURIComponent(message()), '_blank');
      var ok = card.querySelector('#aqari-renewal-ok');
      ok.style.display = 'block';
      ok.textContent = 'تم إرسال طلب التجديد لمدة ' + months + ' شهر — فريق عقاري سيتواصل معك.';
      card.querySelector('#aqari-renewal-send').disabled = true;
      card.querySelector('#aqari-renewal-send').style.opacity = '.6';
    });

    return wrap;
  }

  window.aqariOpenRenewal = function () { buildModal(); };
})();

/* شريط الاشتراك (صف 83): العد التنازلي في الشريط العلوي، تحذير عند 7 أيام أو أقل، ظاهر لكل الصلاحيات،
   وزر التجديد بيفتح نفس نافذة طلب التجديد ويحدّث تاريخ الانتهاء. بيانات وهمية بالكامل. */
(function () {
  var INK = '#3b3a36', MUT = '#6b6862', BRD = '#d3cfc6', BG = '#f7f5ef';
  var WARN_BG = '#fbf3e6', WARN_BRD = '#c98a3f', WARN_INK = '#8a5a1f';
  var pill = null, daysLeft = 5, fixedMode = false;

  function css() {
    if (document.getElementById('aqari-sub-css')) return;
    var st = document.createElement('style');
    st.id = 'aqari-sub-css';
    st.textContent =
      '#aqari-sub-pill{display:inline-flex;align-items:center;gap:8px;background:' + BG + ';border:1px solid ' + BRD + ';border-radius:999px;padding:4px 10px;font-family:Cairo,system-ui,sans-serif;direction:rtl;font-size:11.5px;font-weight:700;color:' + INK + ';line-height:1.6;white-space:nowrap}' +
      '#aqari-sub-pill .dot{width:7px;height:7px;border-radius:50%;background:#7f9a83;flex:0 0 auto}' +
      '#aqari-sub-pill.warn{background:' + WARN_BG + ';border-color:' + WARN_BRD + ';color:' + WARN_INK + '}' +
      '#aqari-sub-pill.warn .dot{background:' + WARN_BRD + '}' +
      '#aqari-sub-pill .rbtn{border:1px solid ' + BRD + ';background:#fff;border-radius:999px;padding:2px 9px;font-family:inherit;font-size:11px;font-weight:800;color:' + INK + ';cursor:pointer}' +
      '#aqari-sub-pill.warn .rbtn{border-color:' + WARN_BRD + ';color:' + WARN_INK + '}' +
      '#aqari-sub-pill .rbtn:hover{background:#f0ece2}';
    document.head.appendChild(st);
  }

  function mount() {
    if (pill) return pill;
    css();
    pill = document.createElement('div');
    pill.id = 'aqari-sub-pill';
    pill.setAttribute('role', 'status');
    var host = document.getElementById('aqTrialHost') || document.getElementById('aqSideTop') || document.getElementById('aqariSubChip');
    if (!host) {
      var cands = ['header', '#finHeader', '[id*="Header"]', '[class*="topbar"]', '[class*="TopBar"]'];
      for (var i = 0; i < cands.length && !host; i++) {
        var el = document.querySelector(cands[i]);
        if (el && el.offsetHeight > 0 && el.offsetHeight < 140) host = el;
      }
    }
    if (host && !fixedMode) {
      pill.style.marginInlineStart = '8px';
      host.appendChild(pill);
    } else {
      pill.style.position = 'fixed';
      pill.style.bottom = '42px';
      pill.style.insetInlineEnd = '14px';
      pill.style.zIndex = '2147482400';
      pill.style.boxShadow = '0 2px 8px rgba(0,0,0,.06)';
      document.body.appendChild(pill);
    }
    return pill;
  }

  function allowed() {
    try {
      if (window.currentUserRole === 'admin') return true;
      var rs = window.rolesStore || [];
      for (var i = 0; i < rs.length; i++) {
        var r = rs[i];
        if (r && r.name === window.currentUserRole && r.perms && ('canViewSubscription' in r.perms)) return !!r.perms.canViewSubscription;
      }
    } catch (e) {}
    return true;
  }

  function draw() {
    var p = mount();
    if (daysLeft === null) { p.style.display = 'none'; return; }
    if (!allowed()) { p.style.display = 'none'; return; }
    p.style.display = 'inline-flex';
    var warn = daysLeft <= 7;
    p.className = warn ? 'warn' : '';
    var label;
    if (daysLeft < 0) label = 'التجربة انتهت';
    else if (daysLeft === 0) label = 'التجربة تنتهي النهاردة';
    else label = 'متبقي ' + daysLeft + ' يوم في التجربة';
    p.title = 'اشتراك النسخة التجريبية: العد التنازلي للعرض فقط على بيانات وهمية. التحذير يظهر عند 7 أيام أو أقل، والتجديد متاح لكل المستخدمين.';
    p.innerHTML = '<span class="dot"></span><span class="txt">' + label + '</span>' +
      '<button class="rbtn" type="button" title="تجديد الاشتراك: يفتح طلب تجديد ويحدّث تاريخ الانتهاء">تجديد</button>';
    p.querySelector('.rbtn').addEventListener('click', function () {
      if (typeof window.aqariOpenRenewal === 'function') window.aqariOpenRenewal();
    });
  }

  function days(endsAt) {
    var t = typeof endsAt === 'number' ? endsAt : Date.parse(endsAt);
    if (!t || isNaN(t)) return null;
    return Math.ceil((t - Date.now()) / 86400000);
  }

  function load() {
    try {
      import('./firebase-config.js').then(function (m) {
        return import('https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js').then(function (fsm) {
          return fsm.getDoc(fsm.doc(m.db, 'settings', 'subscription')).then(function (snap) {
            if (!snap.exists()) return;
            var d = snap.data() || {};
            daysLeft = days(d.endsAt);
            draw();
          });
        });
      }).catch(function () {});
    } catch (e) {}
  }

  function extend(months) {
    var add = Math.round((Number(months) || 1) * 30) * 86400000;
    try {
      import('./firebase-config.js').then(function (m) {
        return import('https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js').then(function (fsm) {
          return fsm.getDoc(fsm.doc(m.db, 'settings', 'subscription')).then(function (snap) {
            var base = Date.now();
            if (snap.exists()) {
              var cur = snap.data().endsAt;
              var ct = typeof cur === 'number' ? cur : Date.parse(cur);
              if (ct && ct > base) base = ct;
            }
            var next = base + add;
            return fsm.setDoc(fsm.doc(m.db, 'settings', 'subscription'), {
              plan: 'trial', endsAt: next, renewedAt: Date.now(), renewedMonths: Number(months) || 1, demo: true
            }, { merge: true }).then(function () {
              daysLeft = days(next);
              draw();
            });
          });
        });
      }).catch(function () {});
    } catch (e) {}
  }

  /* بعض الشاشات (زي الأوبريشن) بتعيد رسم الهيدر، فالشرطة بتتشال معاه.
     بنعيد تركيبها مرة تانية في الوضع الثابت عشان تفضل ظاهرة على كل الشاشات. */
  function ensure() {
    try {
      if (pill && document.body && document.body.contains(pill)) return;
      pill = null; fixedMode = true; draw();
    } catch (e) {}
  }
  setInterval(ensure, 2500);

  document.addEventListener('aqari-renewal-request', function (e) {
    extend(e && e.detail ? e.detail.months : 1);
  });

  if (document.body) { mount(); draw(); load(); }
  else document.addEventListener('DOMContentLoaded', function () { mount(); draw(); load(); });
})();
