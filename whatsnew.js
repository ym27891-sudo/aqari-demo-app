/* ===== الجديد في النظام (whatsnew.js) =====
   كارت التحديثات + علامة صغيرة على الأزرار الجديدة تشرح وظيفتها.
   محلي بالكامل: مفيش أي قراءة ولا كتابة في فايربيز. الحالة محفوظة على الجهاز (localStorage).
   كل تحديث ليه صلاحية: بيظهر بس للي صلاحيته بتسمح. */
(function () {
  'use strict';
  if (window.__aqariWhatsNewLoaded) return;
  window.__aqariWhatsNewLoaded = true;

  /* الكارت بيظهر مرة واحدة لكل بناء جديد على الجهاز، وبعد كده يفضل مختفي.
     قبل كده كان فيه ثابت مكتوب بإيد (RELEASE) هو اللي بيحدد المفتاح، وأي نشر ما بيغيّرهوش
     كان بيسيب الحالة زي ما هي، وأي مسح للتخزين كان بيرجّع الكارت. دلوقتي رقم البناء نفسه
     هو اللي بيتسجل، والحالة بتتكتب في مكانين (التخزين + كوكي) عشان مسح الكاش ما يرجّعهاش. */
  /* للعرض بس: تاريخ التحديث اللي بيظهر في الكارت. مفيش أي مفتاح تخزين بيعتمد عليه. */
  var RELEASE = '2026-12-14a';
  var LS_KEY = 'aqari_demo1e387::aqari_whatsnew_seen_v3';
  var CK_NAME = 'aqari_demo1e387::aqari_wn_seen_v3';
  function buildId() {
    var b = '';
    try { b = String(window.__AQARI_BUILD || window.__aqariBuild || '').trim(); } catch (e) { b = ''; }
    return b || 'unknown';
  }
  function readCookie() {
    try {
      var m = document.cookie.match(new RegExp('(?:^|; )' + CK_NAME + '=([^;]*)'));
      return m ? decodeURIComponent(m[1]) : '';
    } catch (e) { return ''; }
  }
  function writeCookie(v) {
    try { document.cookie = CK_NAME + '=' + encodeURIComponent(v) + '; path=/; max-age=31536000; SameSite=Lax'; } catch (e) { }
  }
  var MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];

  /* ------- التحديثات -------
     perm: الصلاحية المطلوبة (فاضية = للكل)
     anchor: id الزرار اللي هياخد علامة صغيرة (اختياري)
     anchorNote: الشرح اللي يظهر لما تدوس على العلامة */
  var UPDATES = [
    {
      id: 'hr-no-device',
      title: 'الموظف اللي مالوش كود بصمة',
      desc: 'بيظهر «مش على جهاز البصمة» بدل ما الشهر كله يتحسب غياب. الأيام مش بتتخصم من حد.',
      thumb: 'numbers',
      perm: null
    },
    {
      id: 'hr-day-reads',
      title: 'شاشة الحضور بقت أخف',
      desc: 'بقت تقرا يوم واحد بدل الشهر كله، ونفس الأرقام ونفس التعديل.',
      thumb: 'numbers',
      perm: null
    },
    {
      id: 'pwa-install',
      title: 'ثبّت التطبيق على الموبايل والكمبيوتر',
      desc: 'زرار «تثبيت التطبيق» جوه البرنامج، بيفتح بأيقونته زي أي أبليكيشن.',
      thumb: 'card',
      perm: null
    },
    {
      id: 'commissions-unposted',
      title: 'العمولات بقت تجيب مبيعات كانت ناقصة',
      desc: 'بيجيب المبيعات المؤكدة اللي لسه ما اترحلتش في الدفاتر كمان.',
      thumb: 'numbers',
      perm: 'canManageCommissions'
    },
    {
      id: 'back-no-reload',
      title: 'الرجوع للقائمة بقى من غير تحميل',
      desc: 'بترجع زي ما سبتها بالظبط، من غير تحميل من الأول.',
      thumb: 'msg',
      perm: null
    },
    {
      id: 'approve-refresh',
      title: 'قبول وتفعيل بيحدّث القائمة على طول',
      desc: 'الاسم بيتحدّث في القائمة على طول، من غير ريفريش.',
      thumb: 'chat',
      perm: null
    },
    {
      id: 'assistant-memory',
      title: 'المساعد بيفتكر المحادثة',
      desc: 'بيكمّل على آخر 4 أسئلة، فتقدر تسأل عن نفس الشخص من غير ما تعيد اسمه.',
      thumb: 'chat',
      perm: 'canUseAssistant',
      anchor: 'assistantHeaderBtn',
      anchorNote: 'المساعد بقى يفتكر آخر 4 أسئلة، فتقدر تسأل عن نفس الشخص من غير ما تعيد اسمه. الإجابة محدودة باللي صلاحيتك بتشوفه.'
    },
    {
      id: 'assistant-numbers',
      title: 'الحجوزات والمعلقة في الأرقام',
      desc: 'إجابات المساعد بقت تشمل الوحدات المحجوزة والمعلقة لكل سيلز، مش البيوع بس.',
      thumb: 'numbers',
      perm: 'canUseAssistant',
      anchor: 'assistantHeaderBtn',
      anchorNote: 'لو سألت عن سيلز، المساعد بيقول المحجوز والمعلق كمان مش البيوع بس. الأرقام دي بتظهر للي صلاحيته بتشوف أرقام الشركة.'
    },
    {
      id: 'whatsnew-v1',
      title: 'الجديد في النظام',
      desc: 'الكارت ده بيظهر أول مرة بعد كل تحديث، والعلامة الصغيرة على أي زرار جديد بتشرح وظيفته.',
      thumb: 'card',
      perm: null
    }
  ];

  function logErr(e) {
    try { console.error('[whatsnew]', e); } catch (_) { }
    try { if (typeof window.logTechError === 'function') window.logTechError('whatsnew', String((e && e.message) || e)); } catch (_) { }
  }

  function esc(s) {
    return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /* ---------- الحالة على الجهاز ---------- */
  function getStore() {
    var raw = '';
    try { raw = localStorage.getItem(LS_KEY) || ''; } catch (e) { raw = ''; }
    if (!raw) { try { raw = sessionStorage.getItem(LS_KEY) || ''; } catch (e) { } }
    if (!raw) raw = readCookie();
    var o = {};
    try { o = JSON.parse(raw || '{}') || {}; } catch (e) { o = {}; }
    return {
      build: String(o.build || ''),
      card: Array.isArray(o.card) ? o.card : [],
      mark: Array.isArray(o.mark) ? o.mark : []
    };
  }
  function setStore(s) {
    var v = JSON.stringify(s);
    try { localStorage.setItem(LS_KEY, v); } catch (e) { }
    try { sessionStorage.setItem(LS_KEY, v); } catch (e) { }
    writeCookie(v);
  }
  function markSeen(kind, id) {
    var s = getStore();
    if (s[kind].indexOf(id) === -1) { s[kind].push(id); setStore(s); }
  }

  /* ---------- الصلاحيات ---------- */
  function canSee(it) {
    if (!it.perm) return true;
    if (window.currentUserRole === 'admin') return true;
    var p = window.myPermissions;
    return !!(p && p[it.perm]);
  }
  function visible() {
    var out = [];
    for (var i = 0; i < UPDATES.length; i++) { if (canSee(UPDATES[i])) out.push(UPDATES[i]); }
    return out;
  }
  /* بصمة التحديث نفسه: id + نسخته. بتتغير بس لما محتوى التحديث يتغير، مش لما رقم البناء يتغير،
     فأي نشر عادي ما يرجّعش الكارت، وأي تحديث جديد أو معدّل يظهر مرة واحدة. */
  /* أحدث رقم بناء نعرفه: نسأل version.json بنسخة مكسورة الكاش، لأن الصفحة نفسها ممكن تكون
     قديمة من كاش GitHub Pages (10 دقايق) ورقم البناء اللي جواها أقدم من الحقيقة. */
  function pageBuild() {
    try { return String(window.__AQARI_BUILD || window.__aqariBuild || '').trim() || 'unknown'; } catch (e) { return 'unknown'; }
  }
  function curBuild() {
    var v = '';
    try { v = String(window.__AQARI_LATEST_BUILD || '').trim(); } catch (e) { v = ''; }
    return v || pageBuild();
  }
  function refreshLatestBuild() {
    try {
      fetch('version.json?_t=' + Date.now(), { cache: 'no-store' })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (j) {
          if (j && j.build) {
            window.__AQARI_LATEST_BUILD = String(j.build);
            try { syncCard(); } catch (e) { }
          }
        })
        .catch(function () { });
    } catch (e) { }
  }
  refreshLatestBuild();

  function sigOf(it) {
    return String(it && it.id) + '@' + String((it && it.v) || 1);
  }

  /* ---------- ستايل ---------- */
  function injectCss() {
    if (document.getElementById('aqariWnCss')) return;
    var css = [
      '#aqariWnScrim{position:fixed;inset:0;z-index:2147483100;background:rgba(37,48,59,.24);display:flex;align-items:center;justify-content:center;padding:calc(16px + var(--awn-top,0px)) 16px 16px;font-family:inherit;direction:rtl;overflow:auto}',
      '#aqariWnScrim.awn-has-bar{padding-top:calc(16px + var(--awn-top,0px))}',
      '#aqariWnScrim.awn-has-bar #aqariWnCard{max-height:calc(100vh - 32px - var(--awn-top,0px));max-height:calc(100dvh - 32px - var(--awn-top,0px))}',
      '#aqariWnCard{width:100%;max-width:620px;max-height:calc(100vh - 32px - var(--awn-top,0px));max-height:calc(100dvh - 32px - var(--awn-top,0px));display:flex;flex-direction:column;overflow:hidden;background:#f1efe9;border:1px solid #d3cfc6;border-radius:18px;box-shadow:0 18px 48px rgba(37,48,59,.16);color:#25303b}',
      '.awn-strip{flex:0 0 auto;height:3px;background:#4f6f8f;opacity:.85}',
      '.awn-head{flex:0 0 auto;position:relative;z-index:3;display:flex;align-items:flex-start;justify-content:space-between;padding:16px 20px 10px;background:#f1efe9;border-bottom:1px solid #e2dfd8}',
      '.awn-eyebrow{font-size:10px;font-weight:800;color:#8d8578}',
      '.awn-title{font-size:19px;font-weight:900;color:#3d5a78;margin-top:4px}',
      '.awn-x{flex:0 0 auto;width:28px;height:28px;border-radius:9px;border:1px solid #d3cfc6;background:#e8e5df;color:#6b6357;font-size:16px;font-weight:900;line-height:1;cursor:pointer;font-family:inherit}',
      '.awn-items{flex:1 1 auto;min-height:0;overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;padding:10px 20px 6px}',
      '.awn-i{display:flex;gap:14px;align-items:center;padding:12px 0;border-top:1px solid #e2dfd8}',
      '.awn-i:first-child{border-top:none}',
      '.awn-tx{flex:1;min-width:0}',
      '.awn-it{font-size:13.5px;font-weight:900;color:#25303b;line-height:1.45}',
      '.awn-id{font-size:11.5px;font-weight:700;color:#5f594e;line-height:1.75;margin-top:3px}',
      '.awn-foot{flex:0 0 auto;display:flex;align-items:center;justify-content:space-between;gap:18px;padding:13px 20px 17px;padding-bottom:calc(17px + env(safe-area-inset-bottom));border-top:1px solid #e2dfd8;background:#e8e5df;position:relative;z-index:2}',
      '.awn-note{font-size:10px;font-weight:700;color:#8d8578;line-height:1.7;max-width:340px}',
      '.awn-btn{flex:0 0 auto;background:#4f6f8f;border:1px solid #3d5a78;color:#fff;border-radius:10px;padding:10px 26px;font-size:12.5px;font-weight:900;cursor:pointer;font-family:inherit}',
      /* العلامة على الزرار */
      '.awn-dot{position:absolute;top:-3px;left:-3px;width:9px;height:9px;border-radius:50%;background:#4f6f8f;box-shadow:0 0 0 3px rgba(79,111,143,.20);cursor:pointer;z-index:6;display:block}',
      /* الشرح */
      '#aqariWnTip{position:fixed;z-index:109995;width:280px;max-width:calc(100vw - 24px);background:#f1efe9;border:1px solid #d3cfc6;border-radius:14px;box-shadow:0 14px 34px rgba(37,48,59,.20);padding:12px 13px;direction:rtl;font-family:inherit}',
      '#aqariWnTip .awn-tip-t{font-size:12.5px;font-weight:900;color:#3d5a78}',
      '#aqariWnTip .awn-tip-d{font-size:11px;font-weight:700;color:#5f594e;line-height:1.8;margin-top:4px}',
      '#aqariWnTip .awn-tip-b{display:flex;justify-content:flex-start;margin-top:9px}',
      '#aqariWnTip .awn-tip-ok{background:#4f6f8f;border:1px solid #3d5a78;color:#fff;border-radius:9px;padding:7px 16px;font-size:11px;font-weight:900;cursor:pointer;font-family:inherit}',
      /* الصور الصغيرة */
      '.awn-thumb{position:relative;flex:0 0 auto;width:150px;height:90px;background:#faf9f6;border:1px solid #d3cfc6;border-radius:10px;overflow:hidden}',
      '.awn-thumb .tb{position:absolute;font-weight:800}',
      '.t-chat .b1,.t-chat .b2{border-radius:9px 9px 9px 3px;padding:6px 8px;font-size:9px;white-space:nowrap}',
      '.t-chat .b1{right:9px;top:13px;background:#e8e5df;border:1px solid #d3cfc6;color:#53606a;animation:awnIn1 2.6s infinite}',
      '.t-chat .b2{right:9px;top:39px;background:#eef1f4;border:1px solid #b9c8d5;color:#3d5a78;animation:awnIn2 2.6s infinite}',
      '.t-chat .chip{left:9px;top:64px;font-size:7.5px;font-weight:900;color:#3d5a78;background:#e6ebf0;border:1px solid #cfdae4;border-radius:6px;padding:2px 5px;animation:awnIn3 2.6s infinite}',
      '.t-num .n1,.t-num .n2{display:flex;align-items:center;gap:5px;font-size:8.5px;font-weight:900;color:#53606a;background:#e8e5df;border:1px solid #d3cfc6;border-radius:7px;padding:3px 6px}',
      '.t-num .n1{right:9px;top:13px;animation:awnIn2 2.6s infinite}',
      '.t-num .n2{right:9px;top:39px;animation:awnIn3 2.6s infinite}',
      '.t-num b{color:#25303b;font-size:10.5px}',
      '.t-num .tick{left:11px;top:60px;animation:awnFade 2.6s infinite}',
      '.t-num .tick path{stroke:#4f6f8f;stroke-width:2.4;fill:none;stroke-linecap:round;stroke-dasharray:22;stroke-dashoffset:22;animation:awnDraw 2.6s infinite}',
      '.t-msg .l{right:9px;height:4px;border-radius:2px;background:#d8d4cb}',
      '.t-msg .l1{top:16px;width:96px;animation:awnIn1 2.6s infinite}',
      '.t-msg .l2{top:27px;width:74px;animation:awnIn2 2.6s infinite}',
      '.t-msg .l3{top:38px;width:86px;animation:awnIn3 2.6s infinite}',
      '.t-msg .send{left:10px;top:58px;width:22px;height:22px;border-radius:7px;background:#eef1f4;border:1px solid #9fb2c4;display:flex;align-items:center;justify-content:center;animation:awnPulse 2.6s infinite}',
      '.t-card .mini{right:11px;left:11px;top:13px;height:46px;background:#f1efe9;border:1px solid #d3cfc6;border-radius:7px;overflow:hidden}',
      '.t-card .mini .ms{height:3px;background:#4f6f8f;opacity:.85}',
      '.t-card .mini .ml{height:3px;border-radius:2px;background:#d8d4cb;margin:7px 8px 0}',
      '.t-card .mini .ml2{width:54%;margin-top:5px}',
      '.t-card .mini .mb{position:absolute;left:8px;bottom:6px;width:26px;height:8px;border-radius:4px;background:#4f6f8f;animation:awnPulse 2.6s infinite}',
      '.t-card .glow{left:9px;bottom:14px;width:6px;height:6px;border-radius:50%;background:#4f6f8f;opacity:.25;animation:awnIn3 2.6s infinite}',
      '@keyframes awnIn1{0%{opacity:.72;transform:translateY(2px)}8%{opacity:1;transform:none}78%{opacity:1}92%{opacity:.72;transform:none}100%{opacity:.72;transform:translateY(2px)}}',
      '@keyframes awnIn2{0%,14%{opacity:.72;transform:translateY(2px)}24%{opacity:1;transform:none}78%{opacity:1}92%{opacity:.72;transform:none}100%{opacity:.72;transform:translateY(2px)}}',
      '@keyframes awnIn3{0%,34%{opacity:.72;transform:translateY(2px)}46%{opacity:1;transform:none}78%{opacity:1}92%{opacity:.72;transform:none}100%{opacity:.72;transform:translateY(2px)}}',
      '@keyframes awnDraw{0%,44%{stroke-dashoffset:0}66%,86%{stroke-dashoffset:0}100%{stroke-dashoffset:0}}',
      '@keyframes awnPulse{0%,16%{background-color:#eef1f4}30%,74%{background-color:#dfe7ee}90%,100%{background-color:#eef1f4}}',
      '@keyframes awnFade{0%,40%{opacity:.6}60%,86%{opacity:1}100%{opacity:.6}}',
      /* موبايل */
      '@media (max-width:640px){',
      '#aqariWnScrim{align-items:flex-end;padding:8px}',
      '#aqariWnScrim.awn-has-bar{padding-bottom:calc(8px + var(--awn-bar,0px))}',
      '.awn-head{padding:12px 14px 0}',
      '.awn-eyebrow{font-size:8.5px}',
      '.awn-title{font-size:15px}',
      '.awn-x{width:24px;height:24px;font-size:13px;border-radius:8px}',
      '.awn-items{padding:8px 12px 2px}',
      '.awn-i{gap:9px;padding:9px 0}',
      '.awn-thumb{width:96px;height:62px;border-radius:8px}',
      '.awn-it{font-size:10.5px}',
      '.awn-id{font-size:9px;line-height:1.7;margin-top:2px}',
      '.awn-foot{flex-direction:column;align-items:stretch;gap:7px;padding:9px 14px 12px}',
      '.awn-note{font-size:8.5px;max-width:none;line-height:1.6}',
      '.awn-btn{width:100%;padding:9px;font-size:11.5px}',
      '.t-chat .b1,.t-chat .b2{font-size:6px;padding:3px 5px;border-radius:7px 7px 7px 2px}',
      '.t-chat .b1{right:5px;top:8px}.t-chat .b2{right:5px;top:24px}',
      '.t-chat .chip{left:5px;top:39px;font-size:5.5px;padding:1px 4px}',
      '.t-num .n1{right:5px;top:8px;font-size:6px;padding:2px 4px}',
      '.t-num .n2{right:5px;top:24px;font-size:6px;padding:2px 4px}',
      '.t-num b{font-size:7px}',
      '.t-num .tick{left:6px;top:38px;transform:scale(.8);transform-origin:left top}',
      '.t-msg .l{right:5px;height:3px}',
      '.t-msg .l1{top:10px;width:62px}.t-msg .l2{top:18px;width:48px}.t-msg .l3{top:26px;width:56px}',
      '.t-msg .send{left:6px;top:38px;width:16px;height:16px;border-radius:5px}',
      '.t-msg .send svg{width:10px;height:10px}',
      '.t-card .mini{right:7px;left:7px;top:9px;height:32px}',
      '.t-card .mini .ml{height:2px;margin:5px 6px 0}',
      '.t-card .mini .mb{width:18px;height:6px;left:6px;bottom:4px}',
      '#aqariWnTip{width:auto;left:12px!important;right:12px!important;top:auto!important;bottom:12px!important;max-width:none}',
      '}',
      /* دارك مود */
      'html.dark #aqariWnCard{background:#1e293b;border-color:#334155;color:#e2e8f0}',
      'html.dark .awn-head{background:#1e293b;border-bottom-color:#334155}',
      'html.dark .awn-title{color:#c7d5e3}',
      'html.dark .awn-eyebrow,html.dark .awn-note{color:#94a3b8}',
      'html.dark .awn-i{border-top-color:#334155}',
      'html.dark .awn-it{color:#e2e8f0}',
      'html.dark .awn-id{color:#a8b3c0}',
      'html.dark .awn-x{background:#0f172a;border-color:#334155;color:#cbd5e1}',
      'html.dark .awn-foot{background:rgba(15,23,42,.35)}',
      'html.dark .awn-thumb{background:#0f172a;border-color:#334155}',
      'html.dark .t-chat .b1{background:#1e293b;border-color:#334155;color:#cbd5e1}',
      'html.dark .t-chat .b2{background:#26374d;border-color:#3f5670;color:#c7d5e3}',
      'html.dark .t-num .n1,html.dark .t-num .n2{background:#1e293b;border-color:#334155;color:#a8b3c0}',
      'html.dark .t-num b{color:#e2e8f0}',
      'html.dark .t-msg .l{background:#334155}',
      'html.dark .t-card .mini{background:#1e293b;border-color:#334155}',
      'html.dark .t-card .mini .ml{background:#334155}',
      'html.dark #aqariWnTip{background:#1e293b;border-color:#334155}',
      'html.dark #aqariWnTip .awn-tip-t{color:#c7d5e3}',
      'html.dark #aqariWnTip .awn-tip-d{color:#a8b3c0}'
    ].join('');
    var s = document.createElement('style');
    s.id = 'aqariWnCss';
    s.textContent = css;
    (document.head || document.documentElement).appendChild(s);
  }

  function dateLabel() {
    var p = String(RELEASE || '').split('-');
    var m = parseInt(p[1], 10) - 1;
    var d = parseInt(p[2], 10);
    if (!p[0] || isNaN(m) || isNaN(d)) return 'تحديث جديد';
    return 'تحديث ' + d + ' ' + (MONTHS[m] || '') + ' ' + p[0];
  }

  function thumbHtml(kind) {
    if (kind === 'chat') {
      return '<div class="awn-thumb t-chat"><div class="tb b1">مبيعات ابراهيم كام؟</div><div class="tb b2">وهو حجز حاجة؟</div><div class="tb chip">نفس الشخص</div></div>';
    }
    if (kind === 'numbers') {
      return '<div class="awn-thumb t-num"><div class="tb n1">محجوز <b>12</b></div><div class="tb n2">معلق <b>8</b></div>' +
        '<svg class="tb tick" width="20" height="16" viewBox="0 0 20 16"><path d="M2 9 L7 14 L18 3"/></svg></div>';
    }
    if (kind === 'msg') {
      return '<div class="awn-thumb t-msg"><div class="tb l l1"></div><div class="tb l l2"></div><div class="tb l l3"></div>' +
        '<div class="tb send"><svg width="13" height="13" viewBox="0 0 24 24" style="transform:scaleX(-1)"><path d="M2 21l20-9L2 3v7l14 2-14 2z" fill="#4f6f8f"/></svg></div></div>';
    }
    return '<div class="awn-thumb t-card"><div class="tb mini"><div class="ms"></div><div class="ml"></div><div class="ml ml2"></div><div class="mb"></div></div>' +
      '<div class="tb glow"></div></div>';
  }

  /* ---------- الكارت ---------- */
  var cardOpen = false;
  var renderedCount = 0;
  /* اتقفل في الجلسة دي: ما يترجعش يظهر تاني في نفس الفتحة مهما حصل */
  var dismissedThisLoad = false;

  /* لو الصلاحيات وصلت بعد ما الكارت ظهر، بنكبر الكارت بدل ما يفضل ناقص */
  function syncCard() {
    try {
      if (!cardOpen) return;
      if (visible().length <= renderedCount) return;
      var sc0 = document.getElementById('aqariWnScrim');
      if (sc0 && sc0.parentNode) sc0.parentNode.removeChild(sc0);
      cardOpen = false;
      /* مش force: لو الصلاحيات وصلت متأخرة نعرض بس اللي لسه ما اتشافش، مش القايمة كلها */
      showCard(false);
    } catch (e) { logErr(e); }
  }

  function dismissCard(ids) {
    /* بنسجل رقم البناء اللي اتشاف مع IDs التحديثات اللي اتقفلت */
    /* بنعلّم بس التحديثات اللي اتعرّضت فعلاً في الكارت، مش كل اللي صلاحيته بتسمح.
       عشان أي تحديث جديد يظهر لوحده بعد كده، والقديم ما يترجعش يتعرض. */
    var s0 = getStore();
    s0.build = curBuild();
    for (var i = 0; i < ids.length; i++) {
      var it = ids[i];
      var sg = (it && typeof it === 'object') ? sigOf(it) : String(it);
      var id = (it && typeof it === 'object') ? String(it.id) : String(it);
      if (s0.card.indexOf(sg) === -1) s0.card.push(sg);
      if (s0.card.indexOf(id) === -1) s0.card.push(id);
    }
    setStore(s0);
    dismissedThisLoad = true;
    var sc = document.getElementById('aqariWnScrim');
    if (sc && sc.parentNode) sc.parentNode.removeChild(sc);
    cardOpen = false;
  }


  /* أعلى حد مسموح للكارت: ما يغطيش شريط التحديث ولا رأس جدول ثابت ولا هيدر ثابت.
     المقاس بيتاخد وقت العرض، فلو الشريط ظهر أو اختفى الكارت بيتظبط معاه. */
  function topLimit() {
    var top = 0;
    try {
      var cand = document.querySelectorAll('#aqariUpdBar, thead, th, header, [class*="sticky"]');
      var vh = window.innerHeight || 800;
      var cap = vh * 0.3;
      for (var i = 0; i < cand.length; i++) {
        var el = cand[i];
        if (!el || el.id === 'aqariWnScrim' || el.id === 'aqariWnTip') continue;
        var cs;
        try { cs = window.getComputedStyle(el); } catch (e) { continue; }
        if (cs.position !== 'sticky' && cs.position !== 'fixed') continue;
        var r = el.getBoundingClientRect();
        if (r.height <= 0 || r.height > cap) continue;
        if (r.top > vh * 0.25) continue;
        if (r.bottom > top) top = Math.round(r.bottom);
      }
    } catch (e) { logErr(e); }
    return Math.max(0, top);
  }

  function showCard(force, explicit) {
    if (cardOpen) return;
    if (!document.body) return;
    /* لو قفله في الفتحة دي، ما يترجعش يظهر لوحده تاني؛ بس زرار «ما الجديد» يفتحه دايماً */
    if (dismissedThisLoad && !explicit) return;
    var st = getStore();
    var list = [];
    var all = visible();
    for (var i = 0; i < all.length; i++) {
      var sg = sigOf(all[i]);
      if (force || (st.card.indexOf(sg) === -1 && st.card.indexOf(all[i].id) === -1)) list.push(all[i]);
    }
    if (!list.length) return;

    injectCss();
    var rows = '';
    for (var j = 0; j < list.length; j++) {
      var it = list[j];
      rows += '<div class="awn-i">' + thumbHtml(it.thumb) +
        '<div class="awn-tx"><div class="awn-it">' + esc(it.title) + '</div><div class="awn-id">' + esc(it.desc) + '</div></div></div>';
    }

    var scrim = document.createElement('div');
    scrim.id = 'aqariWnScrim';
    scrim.innerHTML = '<div id="aqariWnCard" role="dialog" aria-modal="true" aria-labelledby="aqariWnTitle">' +
      '<div class="awn-strip"></div>' +
      '<div class="awn-head"><div><div class="awn-eyebrow">' + esc(dateLabel()) + '</div><div class="awn-title" id="aqariWnTitle">الجديد في النظام</div></div>' +
      '<button type="button" class="awn-x" title="إغلاق">×</button></div>' +
      '<div class="awn-items">' + rows + '</div>' +
      '<div class="awn-foot"><div class="awn-note">بتشوف التحديثات اللي تخص رتبتك بس، وبتظهر مرة واحدة بعد كل تحديث على الجهاز ده.</div>' +
      '<button type="button" class="awn-btn">تمام، فهمت</button></div></div>';
    /* لو شريط "يوجد تحديث جديد" ظاهر تحت الشاشة، الكارت بيقف فوقه:
       الشريط أعلى z-index من الكارت وكان بياخد الضغط على زرار الإغلاق. */
    var updBar = document.getElementById('aqariUpdBar');
    if (updBar) {
      var barH = Math.round(updBar.getBoundingClientRect().height) || 0;
      if (barH > 0) { scrim.style.setProperty('--awn-bar', barH + 'px'); scrim.className = 'awn-has-bar'; }
    }
    /* المساحة المحجوزة فوق الكارت: شريط التحديث + أي رأس ثابت في أعلى الصفحة */
    scrim.style.setProperty('--awn-top', topLimit() + 'px');
    var close = function () { dismissCard(list); };
    /* الأزرار بتتوصّل قبل ما الكارت يدخل الصفحة: لو حصل أي استثناء بعد الإضافة
       الكارت كان بيفضل على الشاشة من غير أي وسيلة إغلاق. */
    scrim.querySelector('.awn-x').onclick = close;
    scrim.querySelector('.awn-btn').onclick = close;
    scrim.addEventListener('click', function (ev) { if (ev.target === scrim) close(); });
    document.body.appendChild(scrim);
    cardOpen = true;
    renderedCount = list.length;
    document.addEventListener('keydown', function onEsc(ev) {
      if (ev.key === 'Escape' || ev.keyCode === 27) { document.removeEventListener('keydown', onEsc); close(); }
    });
  }

  /* ---------- علامات الأزرار ---------- */
  function closeTip() {
    var t = document.getElementById('aqariWnTip');
    if (t && t.parentNode) t.parentNode.removeChild(t);
  }

  function openTip(anchorEl, items, dot) {
    closeTip();
    injectCss();
    var body = '';
    for (var i = 0; i < items.length; i++) {
      body += '<div class="awn-tip-t"' + (i ? ' style="margin-top:9px"' : '') + '>' + esc(items[i].title) + '</div>' +
        '<div class="awn-tip-d">' + esc(items[i].anchorNote || items[i].desc) + '</div>';
    }
    var tip = document.createElement('div');
    tip.id = 'aqariWnTip';
    tip.innerHTML = body + '<div class="awn-tip-b"><button type="button" class="awn-tip-ok">تمام، فهمت</button></div>';
    document.body.appendChild(tip);

    if (window.innerWidth >= 640) {
      var r = anchorEl.getBoundingClientRect();
      var w = tip.offsetWidth || 280, h = tip.offsetHeight || 90;
      var left = r.left + (r.width / 2) - (w / 2);
      left = Math.max(12, Math.min(left, window.innerWidth - w - 12));
      var top = r.bottom + 10;
      if (top + h > window.innerHeight - 12) top = Math.max(12, r.top - h - 10);
      tip.style.left = left + 'px';
      tip.style.top = top + 'px';
    }

    tip.querySelector('.awn-tip-ok').onclick = function () {
      for (var i = 0; i < items.length; i++) markSeen('mark', items[i].id);
      if (dot && dot.parentNode) dot.parentNode.removeChild(dot);
      closeTip();
    };
    setTimeout(function () {
      document.addEventListener('click', function onDoc(ev) {
        if (!document.getElementById('aqariWnTip')) { document.removeEventListener('click', onDoc); return; }
        if (tip.contains(ev.target)) return;
        document.removeEventListener('click', onDoc);
        closeTip();
      }, true);
    }, 30);
  }

  function groupByAnchor() {
    var st = getStore();
    var map = {}, order = [];
    var list = visible();
    for (var i = 0; i < list.length; i++) {
      var it = list[i];
      if (!it.anchor) continue;
      if (st.mark.indexOf(it.id) > -1) continue;
      if (!map[it.anchor]) { map[it.anchor] = []; order.push(it.anchor); }
      map[it.anchor].push(it);
    }
    return { map: map, order: order };
  }

  function markAll() {
    var g = groupByAnchor();
    for (var k = 0; k < g.order.length; k++) {
      var anchorId = g.order[k], items = g.map[anchorId];
      var el = document.getElementById(anchorId);
      if (!el) continue;
      if (el.querySelector('.awn-dot')) continue;
      try {
        if (window.getComputedStyle(el).position === 'static') el.style.position = 'relative';
      } catch (e) { }
      var dot = document.createElement('span');
      dot.className = 'awn-dot';
      dot.setAttribute('data-wn', items[0].id);
      dot.setAttribute('title', 'الجديد هنا');
      dot.addEventListener('click', (function (anchorEl, group) {
        return function (ev) {
          ev.preventDefault();
          ev.stopPropagation();
          openTip(anchorEl, group, ev.currentTarget);
        };
      })(el, items), true);
      el.appendChild(dot);
      injectCss();
    }
  }

  /* ---------- التشغيل ---------- */
  function wrapApply() {
    if (window.__aqariWnWrapped) return;
    if (typeof window.applyPermissionsToUI !== 'function') return;
    var orig = window.applyPermissionsToUI;
    window.applyPermissionsToUI = function () {
      try { orig.apply(this, arguments); } catch (e) { logErr(e); }
      try { markAll(); } catch (e) { logErr(e); }
      try { syncCard(); } catch (e) { logErr(e); }
    };
    window.__aqariWnWrapped = true;
  }

  /* شاشة الدخول مالهاش كارت: بنستنى لحد ما البرنامج يفتح */
  function appReady() {
    try {
      var forms = document.querySelectorAll('.auth-form');
      for (var i = 0; i < forms.length; i++) {
        var f = forms[i];
        if (f.classList.contains('hidden')) continue;
        var st = window.getComputedStyle(f);
        if (st.display !== 'none' && st.visibility !== 'hidden' && f.offsetParent !== null) return false;
      }
      return true;
    } catch (e) { return true; }
  }

  var shownThisLoad = false;
  var ticks = 0;

  function boot() {
    var timer = setInterval(function () {
      ticks++;
      try {
        if (!window.myPermissions) { if (ticks > 200) clearInterval(timer); return; }
        wrapApply();
        markAll();
        if (!shownThisLoad && appReady()) {
          shownThisLoad = true;
          clearInterval(timer);
          setTimeout(function () {
            try { showCard(false); } catch (e) { logErr(e); }
            setTimeout(syncCard, 4000);
            setTimeout(syncCard, 12000);
          }, 1200);
        }
        /* لو الدخول اتأخر، بنكمل مراجعة كل ثانيتين لحد 20 دقيقة */
        if (ticks === 200) {
          clearInterval(timer);
          var slow = setInterval(function () {
            ticks++;
            try {
              if (shownThisLoad || ticks > 800) { clearInterval(slow); return; }
              if (!window.myPermissions || !appReady()) return;
              markAll();
              shownThisLoad = true;
              clearInterval(slow);
              setTimeout(function () {
            try { showCard(false); } catch (e) { logErr(e); }
            setTimeout(syncCard, 4000);
            setTimeout(syncCard, 12000);
          }, 1200);
            } catch (e) { logErr(e); clearInterval(slow); }
          }, 2000);
        }
      } catch (e) {
        logErr(e);
        clearInterval(timer);
      }
    }, 400);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }

  /* واجهة بسيطة لإعادة العرض أو التصفير (اختياري) */
  window.aqariWhatsNew = {
    show: function () { try { showCard(true, true); } catch (e) { logErr(e); } },
    hide: function () { var sc = document.getElementById('aqariWnScrim'); if (sc && sc.parentNode) sc.parentNode.removeChild(sc); cardOpen = false; },
    reset: function () { try { localStorage.removeItem(LS_KEY); } catch (e) { } try { sessionStorage.removeItem(LS_KEY); } catch (e) { } writeCookie(''); },
    items: UPDATES,
    visible: visible
  };
})();
