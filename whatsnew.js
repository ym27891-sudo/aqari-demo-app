/* ===== الجديد في النظام (whatsnew.js) =====
   كارت التحديثات + علامة صغيرة على الأزرار الجديدة تشرح وظيفتها.
   محلي بالكامل: مفيش أي قراءة ولا كتابة في فايربيز. الحالة محفوظة على الجهاز (localStorage).
   كل تحديث ليه صلاحية: بيظهر بس للي صلاحيته بتسمح. */
(function () {
  'use strict';
  if (window.__aqariWhatsNewLoaded) return;
  window.__aqariWhatsNewLoaded = true;

  var RELEASE = '2026-12-06a';
  var LS_KEY = 'aqari_whatsnew_' + RELEASE;
  var MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];

  /* ------- التحديثات -------
     perm: الصلاحية المطلوبة (فاضية = للكل)
     anchor: id الزرار اللي هياخد علامة صغيرة (اختياري)
     anchorNote: الشرح اللي يظهر لما تدوس على العلامة */
  var UPDATES = [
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
    try {
      var o = JSON.parse(localStorage.getItem(LS_KEY) || '{}') || {};
      return { card: Array.isArray(o.card) ? o.card : [], mark: Array.isArray(o.mark) ? o.mark : [] };
    } catch (e) { return { card: [], mark: [] }; }
  }
  function setStore(s) {
    try { localStorage.setItem(LS_KEY, JSON.stringify(s)); } catch (e) { }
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

  /* ---------- ستايل ---------- */
  function injectCss() {
    if (document.getElementById('aqariWnCss')) return;
    var css = [
      '#aqariWnScrim{position:fixed;inset:0;z-index:109990;background:rgba(37,48,59,.24);display:flex;align-items:center;justify-content:center;padding:16px;font-family:inherit;direction:rtl}',
      '#aqariWnCard{width:100%;max-width:620px;max-height:calc(100vh - 32px);overflow:auto;background:#f1efe9;border:1px solid #d3cfc6;border-radius:18px;box-shadow:0 18px 48px rgba(37,48,59,.16);color:#25303b}',
      '.awn-strip{height:3px;background:#4f6f8f;opacity:.85}',
      '.awn-head{display:flex;align-items:flex-start;justify-content:space-between;padding:16px 20px 0}',
      '.awn-eyebrow{font-size:10px;font-weight:800;color:#8d8578}',
      '.awn-title{font-size:19px;font-weight:900;color:#3d5a78;margin-top:4px}',
      '.awn-x{flex:0 0 auto;width:28px;height:28px;border-radius:9px;border:1px solid #d3cfc6;background:#e8e5df;color:#6b6357;font-size:16px;font-weight:900;line-height:1;cursor:pointer;font-family:inherit}',
      '.awn-items{padding:10px 20px 6px}',
      '.awn-i{display:flex;gap:14px;align-items:center;padding:12px 0;border-top:1px solid #e2dfd8}',
      '.awn-i:first-child{border-top:none}',
      '.awn-tx{flex:1;min-width:0}',
      '.awn-it{font-size:13.5px;font-weight:900;color:#25303b;line-height:1.45}',
      '.awn-id{font-size:11.5px;font-weight:700;color:#5f594e;line-height:1.75;margin-top:3px}',
      '.awn-foot{display:flex;align-items:center;justify-content:space-between;gap:18px;padding:13px 20px 17px;border-top:1px solid #e2dfd8;background:rgba(232,229,223,.45)}',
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
      '@keyframes awnIn1{0%{opacity:0;transform:translateY(3px)}8%{opacity:1;transform:none}78%{opacity:1}92%{opacity:0}100%{opacity:0}}',
      '@keyframes awnIn2{0%,14%{opacity:0;transform:translateY(3px)}24%{opacity:1;transform:none}78%{opacity:1}92%{opacity:0}100%{opacity:0}}',
      '@keyframes awnIn3{0%,34%{opacity:0;transform:translateY(3px)}46%{opacity:1;transform:none}78%{opacity:1}92%{opacity:0}100%{opacity:0}}',
      '@keyframes awnDraw{0%,44%{stroke-dashoffset:22}66%,86%{stroke-dashoffset:0}100%{stroke-dashoffset:22}}',
      '@keyframes awnPulse{0%,16%{background-color:#eef1f4}30%,74%{background-color:#dfe7ee}90%,100%{background-color:#eef1f4}}',
      '@keyframes awnFade{0%,40%{opacity:0}60%,86%{opacity:1}100%{opacity:0}}',
      /* موبايل */
      '@media (max-width:640px){',
      '#aqariWnScrim{align-items:flex-end;padding:8px}',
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
    var p = String(RELEASE).split('-');
    var m = parseInt(p[1], 10) - 1;
    return 'تحديث ' + parseInt(p[2], 10) + ' ' + (MONTHS[m] || '') + ' ' + p[0];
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

  /* لو الصلاحيات وصلت بعد ما الكارت ظهر، بنكبر الكارت بدل ما يفضل ناقص */
  function syncCard() {
    try {
      if (!cardOpen) return;
      if (visible().length <= renderedCount) return;
      var sc0 = document.getElementById('aqariWnScrim');
      if (sc0 && sc0.parentNode) sc0.parentNode.removeChild(sc0);
      cardOpen = false;
      showCard(true);
    } catch (e) { logErr(e); }
  }

  function dismissCard(ids) {
    for (var i = 0; i < ids.length; i++) markSeen('card', ids[i]);
    var sc = document.getElementById('aqariWnScrim');
    if (sc && sc.parentNode) sc.parentNode.removeChild(sc);
    cardOpen = false;
  }

  function showCard(force) {
    if (cardOpen) return;
    if (!document.body) return;
    var st = getStore();
    var list = [];
    var all = visible();
    for (var i = 0; i < all.length; i++) {
      if (force || st.card.indexOf(all[i].id) === -1) list.push(all[i]);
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
    document.body.appendChild(scrim);
    cardOpen = true;
    renderedCount = list.length;

    var ids = [];
    for (var k = 0; k < list.length; k++) ids.push(list[k].id);
    var close = function () { dismissCard(ids); };
    scrim.querySelector('.awn-x').onclick = close;
    scrim.querySelector('.awn-btn').onclick = close;
    scrim.addEventListener('click', function (ev) { if (ev.target === scrim) close(); });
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

  /* زرار صغير في أعلى القائمة الجانبية بيفتح الكارت عند الطلب — عشان الكارت ما يغطيش جدول الوحدات أول ما الصفحة تفتح */
  function mountBtn() {
    try {
      if (document.getElementById('aqariWnBtn')) return;
      var vis = visible();
      if (!vis.length) return;
      var host = document.getElementById('aqWnHost') || document.getElementById('aqSideTop');
      var b = document.createElement('button');
      b.id = 'aqariWnBtn';
      b.type = 'button';
      b.title = 'الجديد في النظام — آخر التحديثات وشرح الأزرار الجديدة';
      b.textContent = 'الجديد';
      b.onclick = function () { try { showCard(true); } catch (e) { logErr(e); } };
      b.style.cssText = 'display:inline-flex;align-items:center;gap:6px;background:#f7f5ef;border:1px solid #d3cfc6;border-radius:999px;padding:4px 10px;font-family:Cairo,system-ui,sans-serif;font-size:11.5px;font-weight:700;color:#3b3a36;cursor:pointer;white-space:nowrap;line-height:1.6';
      if (host) host.appendChild(b);
      else {
        b.style.position = 'fixed'; b.style.bottom = '86px'; b.style.insetInlineEnd = '14px'; b.style.zIndex = '2147482400';
        document.body.appendChild(b);
      }
    } catch (e) { logErr(e); }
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
        if (appReady()) mountBtn();
        if (!shownThisLoad && appReady()) {
          shownThisLoad = true;
          clearInterval(timer);
          setTimeout(function () {
            try { /* demo: card stays closed so it never covers the units table */ } catch (e) { logErr(e); }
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
              if (appReady()) mountBtn();
              shownThisLoad = true;
              clearInterval(slow);
              setTimeout(function () {
            try { /* demo: card stays closed so it never covers the units table */ } catch (e) { logErr(e); }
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
    show: function () { try { showCard(true); } catch (e) { logErr(e); } },
    hide: function () { var sc = document.getElementById('aqariWnScrim'); if (sc && sc.parentNode) sc.parentNode.removeChild(sc); cardOpen = false; },
    reset: function () { try { localStorage.removeItem(LS_KEY); } catch (e) { } },
    items: UPDATES,
    visible: visible
  };
})();
