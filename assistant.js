/* المساعد — سؤال وجواب بأرقام السيستم + كتابة رسالة للعميل
   كل اللي بيتبعت لجوجل أرقام مجمعة، ومفيش أسماء عملاء ولا أرقام تليفونات.
   الصلاحية: canUseAssistant (شاشة الرتب). الإجابة محدودة باللي الرتبة شايفاه في السيستم. */
(function () {
  if (window.AqariAssistant) return;

  var PANEL_ID = 'aqariAssistantPanel';
  var state = { open: false, busy: false, key: null, lastReq: 0, log: [], sold: null, history: [], person: null, people: null, ctl: null };
  var MODELS = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-2.5-flash-lite'];

  function P() { return window.myPermissions || {}; }
  function isAdmin() { return window.currentUserRole === 'admin'; }
  function canUse() { if (window.companyFeatures && window.companyFeatures.assistant === false) return false; return isAdmin() || !!P().canUseAssistant; }
  function canSeeCompany() {
    return isAdmin() || !!(P().canViewSalesReports || P().canManageCommissions || P().canViewAnalytics || P().canManageOperations);
  }
  function isTL() { return !!(P().isTeamLeader); }

  function units() { return Array.isArray(window.dataStore) ? window.dataStore : []; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); }
  function norm(s) { return String(s || '').trim().toLowerCase().replace(/\s+/g, ' '); }
  function splitNames(s) { return String(s || '').split(/[\s]*[+\/،,][\s]*|[\s]+و[\s]+/).map(function (x) { return x.trim(); }).filter(Boolean); }
  function me() { return String(window.currentAgentName || window.currentUserName || '').trim(); }
  function unitPerson(p) {
    if (!p) return '';
    var r = p.reservationData || {};
    return String(p.salesName || r.salesName || p.agentName || '').trim();
  }

  function monthKey(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); }
  function dateKey(raw) {
    if (!raw) return '';
    if (typeof raw === 'object' && raw.toDate) { try { return monthKey(raw.toDate()); } catch (e) { return ''; } }
    var s = String(raw).trim();
    var m = s.match(/^(\d{4})-(\d{1,2})/);
    if (m) return m[1] + '-' + String(m[2]).padStart(2, '0');
    m = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/);
    if (m) return m[3] + '-' + String(m[2]).padStart(2, '0');
    var d = new Date(s);
    return isNaN(d.getTime()) ? '' : monthKey(d);
  }

  /* ===== الوحدات المبيعة: مش في الذاكرة، بنقراها مرة واحدة في الجلسة ===== */
  async function loadSold() {
    if (state.sold) return state.sold;
    var inMem = units().filter(function (p) { return p && p.status === 'تم البيع'; });
    if (inMem.length) { state.sold = inMem; return inMem; }
    try {
      var cfg = await import('./firebase-config.js');
      var fs = await import('https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js');
      var q = fs.query(fs.collection(cfg.db, 'properties'), fs.where('status', '==', 'تم البيع'));
      var snap = await fs.getDocs(q);
      var list = [];
      snap.forEach(function (d) { var v = d.data() || {}; v.id = v.id || d.id; list.push(v); });
      state.sold = list;
      return list;
    } catch (e) {
      state.sold = inMem;
      return inMem;
    }
  }

  /* ===== البيانات اللي المساعد بيشوفها (محدودة بصلاحيات الرتبة) ===== */
  function buildSummary(soldList) {
    var us = units(), out = {};
    var thisMonth = monthKey(new Date());
    var available = us.filter(function (p) { return p && p.status === 'متاح'; });

    var byBuilding = {};
    available.forEach(function (p) {
      var b = String(p.area || 'غير محدد').trim();
      var rec = byBuilding[b] || (byBuilding[b] = { متاح: 0, اقل_سعر: null, اعلى_سعر: null });
      rec.متاح++;
      var pr = Number(p.price) || 0;
      if (pr > 0) {
        if (rec.اقل_سعر === null || pr < rec.اقل_سعر) rec.اقل_سعر = pr;
        if (rec.اعلى_سعر === null || pr > rec.اعلى_سعر) rec.اعلى_سعر = pr;
      }
    });
    var totalAvailValue = available.reduce(function (s, p) { return s + (Number(p.price) || 0); }, 0);
    out['المخزون'] = {
      'عدد الوحدات المتاحة': available.length,
      'قيمة المتاح الإجمالية': totalAvailValue,
      'المتاح لكل عمارة': byBuilding
    };

    var sold = (soldList && soldList.length)
      ? soldList
      : us.filter(function (p) { return p && p.status === 'تم البيع'; });
    var named = sold.filter(function (p) { return p && p.salesName; });
    var myName = me();
    var mine = named.filter(function (p) { return splitNames(p.salesName).some(function (n) { return norm(n) === norm(myName); }); });
    var reserved = us.filter(function (p) { return p && p.status === 'تم الحجز'; });
    var pending = us.filter(function (p) { return p && p.status === 'معلق'; });
    function personMap(list) {
      var acc = {};
      list.forEach(function (p) {
        var n = unitPerson(p);
        if (!n) return;
        splitNames(n).forEach(function (x) {
          var r = acc[x] || (acc[x] = { عدد: 0, قيمة: 0 });
          r.عدد++; r.قيمة += Number(p.price) || 0;
        });
      });
      return acc;
    }
    function mineCount(list) {
      var n = 0, v = 0;
      if (!myName) return { عدد: 0, قيمة: 0 };
      list.forEach(function (p) {
        if (splitNames(unitPerson(p)).some(function (x) { return norm(x) === norm(myName); })) { n++; v += Number(p.price) || 0; }
      });
      return { عدد: n, قيمة: v };
    }
    function sum(list) { return list.reduce(function (s, p) { return s + (Number(p.price) || 0); }, 0); }
    function monthList(list, mk) { return list.filter(function (p) { return dateKey(p.saleDate || p.contractDate) === mk; }); }

    var MONTH_NAMES = ['يناير', 'فبراير', 'مارس', 'ابريل', 'مايو', 'يونيو', 'يوليو', 'اغسطس', 'سبتمبر', 'اكتوبر', 'نوفمبر', 'ديسمبر'];
    function monthLabel(mk) {
      var m = parseInt(String(mk).split('-')[1], 10);
      return mk + ' (' + (MONTH_NAMES[m - 1] || '') + ')';
    }
    function monthMap(list) {
      var acc = {};
      list.forEach(function (p) {
        var mk = dateKey(p.saleDate || p.contractDate);
        if (!mk) return;
        var rec = acc[mk] || (acc[mk] = { عدد: 0, قيمة: 0, لكل_سيلز: {} });
        rec.عدد++; rec.قيمة += Number(p.price) || 0;
        splitNames(p.salesName).forEach(function (n) {
          var r2 = rec.لكل_سيلز[n] || (rec.لكل_سيلز[n] = { عدد: 0, قيمة: 0 });
          r2.عدد++; r2.قيمة += Number(p.price) || 0;
        });
      });
      var res = {};
      Object.keys(acc).sort().slice(-12).forEach(function (mk) { res[monthLabel(mk)] = acc[mk]; });
      var noDate = list.filter(function (p) { return !dateKey(p.saleDate || p.contractDate); });
      if (noDate.length) res['بدون تاريخ مسجل'] = { عدد: noDate.length, قيمة: sum(noDate) };
      return res;
    }
    function totalsByPerson(list) {
      var acc = {};
      list.forEach(function (p) {
        splitNames(p.salesName).forEach(function (n) {
          var r = acc[n] || (acc[n] = { عدد: 0, قيمة: 0 });
          r.عدد++; r.قيمة += Number(p.price) || 0;
        });
      });
      return acc;
    }

    var mineMonth = monthList(mine, thisMonth);
    out['ارقامي'] = {
      'اجمالي مبيعاتي (كل الفترات)': mine.length,
      'قيمة مبيعاتي (كل الفترات)': sum(mine),
      'مبيعاتي الشهر ده': mineMonth.length,
      'قيمة مبيعاتي الشهر ده': sum(mineMonth),
      'مبيعاتي بالشهور': monthMap(mine),
      'وحداتي المحجوزة': mineCount(reserved)
    };

    var resMap = personMap(reserved);
    out['الحجوزات'] = {
      'عدد الوحدات المحجوزة': reserved.length,
      'قيمة المحجوزات': sum(reserved),
      'محجوزات من غير سيلز متسجل': reserved.filter(function (p) { return !unitPerson(p); }).length
    };
    if (canSeeCompany()) out['الحجوزات']['محجوزات لكل سيلز'] = resMap;
    var penMap = personMap(pending);
    out['المعلقة'] = {
      'عدد الوحدات المعلقة': pending.length,
      'قيمة المعلقة': sum(pending)
    };
    if (canSeeCompany() && Object.keys(penMap).length) out['المعلقة']['معلقة لكل سيلز'] = penMap;
    if (pending.length && !Object.keys(penMap).length) out['المعلقة']['ملاحظة'] = 'الوحدات المعلقة مش متسجل عليها اسم سيلز في السيستم';

    if (isTL() && window.currentUserTeamName) {
      var tName = norm(window.currentUserTeamName);
      var teamDeals = named.filter(function (p) {
        return norm(p.dealTeamName || p.teamName) === tName || norm(p.secondDealTeamName) === tName;
      });
      var teamMonth = monthList(teamDeals, thisMonth);
      out['ارقام الفريق'] = {
        'اسم الفريق': window.currentUserTeamName,
        'مبيعات الفريق الشهر ده': teamMonth.length,
        'قيمة مبيعات الفريق الشهر ده': sum(teamMonth),
        'اجمالي مبيعات الفريق': teamDeals.length,
        'كل سيلز الفريق (كل الفترات)': totalsByPerson(teamDeals),
        'مبيعات شهور الفريق': monthMap(teamDeals),
        'محجوزات الفريق': (function () {
          var acc = {};
          reserved.forEach(function (p) {
            var tn = norm(p.dealTeamName || p.teamName);
            if (tn !== tName && norm(p.secondDealTeamName) !== tName) return;
            var n = unitPerson(p) || 'من غير سيلز';
            var r = acc[n] || (acc[n] = { عدد: 0, قيمة: 0 });
            r.عدد++; r.قيمة += Number(p.price) || 0;
          });
          return acc;
        })()
      };
    }

    if (canSeeCompany()) {
      var monthDeals = monthList(sold, thisMonth);
      var byPerson = {};
      monthDeals.forEach(function (p) {
        splitNames(p.salesName).forEach(function (n) { byPerson[n] = (byPerson[n] || 0) + 1; });
      });
      var top = Object.keys(byPerson).map(function (n) { return { name: n, count: byPerson[n] }; })
        .sort(function (a, b) { return b.count - a.count; }).slice(0, 5);
      out['الشركة'] = {
        'مبيعات الشركة الشهر ده': monthDeals.length,
        'قيمة مبيعات الشركة الشهر ده': sum(monthDeals),
        'متوسط سعر البيعة الشهر ده': monthDeals.length ? Math.round(sum(monthDeals) / monthDeals.length) : 0,
        'اعلى السيلز الشهر ده': top,
        'اجمالي الوحدات المباعة': sold.length,
        'كل السيلز (كل الفترات)': totalsByPerson(named),
        'مبيعات الشهور': monthMap(sold)
      };
    }
    return out;
  }

  var SYS = [
    'انت المساعد الداخلي لنظام عقاري ERP لشركة عقارات مصرية.',
    'بتتكلم مصري بسيط وقصير، من غير ايموجي، ومن غير مقدمات.',
    'قواعد صارمة:',
    '1) جاوب بس من بيانات السيستم اللي هتوصلك. لو الرقم مش موجود خالص متخمنش وقول مش موجود في البيانات.',
    '2) متذكرش اسماء عملاء ولا ارقام تليفونات ولا بيانات شخصية. اسماء السيلز مسموحة بس لو موجودة في البيانات.',
    '3) متقولش انك شفت حاجة مش موجودة في البيانات.',
    '4) خلي الاجابة في 3 سطور كحد اقصى، وبالارقام الانجليزية زي السيستم.',
    '5) الشهور في البيانات مكتوبة بالشكل "2026-08 (اغسطس)". لو المستخدم قال "شهر 8" اقصد اغسطس. الشهور: 1 يناير، 2 فبراير، 3 مارس، 4 ابريل، 5 مايو، 6 يونيو، 7 يوليو، 8 اغسطس، 9 سبتمبر، 10 اكتوبر، 11 نوفمبر، 12 ديسمبر.',
    '6) لو الشخص موجود في البيانات بس مفيهوش مبيعات في الشهر المطلوب، قول "مفيش مبيعات مسجلة له في الشهر ده" ومتقولش انها مسألة صلاحية.',
    '7) قول "مش متاح لصلاحيتك" بس لو الشخص نفسه مش موجود خالص في البيانات اللي وصلتك.',
    '8) لو الشهر المطلوب مالوش مبيعات، قول "مفيش مبيعات مسجلة في الشهر ده"، ولو الشخص عنده مبيعات في شهور تانية اذكر اجماليه والشهور اللي فيها مبيعات في سطر واحد. ولو فيه بند "بدون تاريخ مسجل" اذكر إن فيه وحدات مبيعة من غير تاريخ.',
    '9) المحادثة متصلة: لو السؤال ملوش اسم شخص، اعتبره عن نفس الشخص اللي اتكلمنا عنه قبل كده في نفس المحادثة، ولو وصلّك سطر "الشخص اللي السؤال عنه" استخدمه ومتسألش مين.',
    '10) اسئلة الحجز والتحجيز تتجاوب من بند "الحجوزات" (وحدات تم الحجز) مش من المبيعات. والوحدات المعلقة من بند "المعلقة".',
    '11) لو سأل "هو حجز حاجة؟" جاوب بعدد وحداته المحجوزة وقيمتها، ولو صفر قول "مفيش حجوزات مسجلة باسمه".',
    '12) لو البيانات ناقصة قول الناقص بالظبط: "الوحدات دي مش متسجل عليها سيلز" او "مفيش تاريخ مسجل للبيعة"، ومتقولش "مش موجود" وبس من غير توضيح.',
    '13) خلي الرد قصير: سطرين او تلاتة، عامي مصري بسيط، من غير نقاط كتير ولا شرح زيادة.'
  ].join('\n');

  /* ===== المفتاح ===== */
  async function loadKey() {
    if (state.key) return state.key;
    try {
      var cfg = await import('./firebase-config.js');
      var fs = await import('https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js');
      var snap = await fs.getDoc(fs.doc(cfg.db, 'settings', 'ai_assistant'));
      if (snap.exists()) {
        var k = snap.data() && snap.data().geminiKey;
        if (k) { state.key = String(k).trim(); return state.key; }
      }
    } catch (e) { }
    return null;
  }
  async function saveKey(key) {
    var cfg = await import('./firebase-config.js');
    var fs = await import('https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js');
    await fs.setDoc(fs.doc(cfg.db, 'settings', 'ai_assistant'), { geminiKey: String(key).trim(), updatedAt: new Date().toISOString(), updatedBy: me() }, { merge: true });
    state.key = String(key).trim();
  }

  /* ===== نداء جوجل ===== */
  async function callGemini(systemText, contents) {
    var key = await loadKey();
    if (!key) throw new Error('NO_KEY');
    var now = Date.now();
    if (now - state.lastReq < 2500) await new Promise(function (r) { setTimeout(r, 2500 - (now - state.lastReq)); });
    state.lastReq = Date.now();
    var lastErr = null;
    for (var i = 0; i < MODELS.length; i++) {
      var res;
      try {
        res = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + MODELS[i] + ':generateContent?key=' + encodeURIComponent(key), {
          method: 'POST',
          signal: state.ctl ? state.ctl.signal : undefined,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            system_instruction: { parts: [{ text: systemText }] },
            contents: contents,
            generationConfig: { temperature: 0.2, maxOutputTokens: 500 }
          })
        });
      } catch (netErr) {
        if (netErr && netErr.name === 'AbortError') throw new Error('STOPPED');
        throw new Error('NETWORK ' + String(netErr && netErr.message || netErr).slice(0, 120));
      }
      if (res.ok) {
        var j = await res.json();
        var cand = (j.candidates && j.candidates[0]) || null;
        var parts = cand && cand.content && cand.content.parts || [];
        var text = parts.map(function (p) { return p.text || ''; }).join('').trim();
        if (!text) throw new Error('EMPTY');
        return text;
      }
      var t = ''; try { t = await res.text(); } catch (e) { }
      lastErr = new Error('HTTP ' + res.status + ' ' + t.slice(0, 300));
      if (res.status === 404 || res.status === 503 || (res.status === 400 && /not found|not supported|does not exist/i.test(t))) continue;
      throw lastErr;
    }
    throw lastErr || new Error('EMPTY');
  }

  /* ===== الواجهة ===== */
  function css() {
    if (document.getElementById('aqariAssistantCss')) return;
    var s = document.createElement('style'); s.id = 'aqariAssistantCss';
    s.textContent = [
      '#aqariAssistantPanel{position:fixed;inset:0;z-index:109999;background:#e8e5df;color:#25303b;display:none;flex-direction:column;font-family:inherit}',
      '#aqariAssistantPanel.on{display:flex}',
      '#aqariAssistantPanel .aa-bar{display:flex;align-items:center;gap:10px;padding:10px 12px;background:#f1efe9;border-bottom:1px solid #d3cfc6}',
      '#aqariAssistantPanel .aa-title{font-size:16px;font-weight:900;color:#3d5a78}',
      '#aqariAssistantPanel .aa-sub{font-size:10px;font-weight:700;color:#8d8578}',
      '#aqariAssistantPanel .aa-close{margin-inline-start:auto;width:36px;height:36px;border-radius:10px;border:1px solid #d3cfc6;background:#e8e5df;font-size:20px;font-weight:900;color:#53606a}',
      '#aqariAssistantPanel .aa-body{flex:1;overflow-y:auto;padding:12px;display:flex;flex-direction:column;gap:10px}',
      '#aqariAssistantPanel .aa-chips{display:flex;gap:6px;flex-wrap:wrap}',
      '#aqariAssistantPanel .aa-chip{font-size:11px;font-weight:800;color:#53606a;background:#f1efe9;border:1px solid #cfcbc2;border-radius:10px;padding:6px 10px}',
      '#aqariAssistantPanel .aa-q{align-self:flex-start;max-width:85%;background:#e2dfd8;border:1px solid #d3cfc6;border-radius:12px 12px 12px 4px;padding:8px 11px;font-size:13px;font-weight:700;line-height:1.7}',
      '#aqariAssistantPanel .aa-a{align-self:stretch;background:#f7f5f0;border:1px solid #d3cfc6;border-radius:14px;padding:10px 12px;font-size:13px;font-weight:700;line-height:1.85;white-space:pre-wrap}',
      '#aqariAssistantPanel .aa-who{font-size:10px;font-weight:900;color:#4f6f8f;margin-bottom:5px}',
      '#aqariAssistantPanel .aa-src{margin-top:7px;padding-top:6px;border-top:1px solid #e2dfd8;font-size:10px;font-weight:700;color:#9a958a}',
      '#aqariAssistantPanel .aa-foot{display:flex;gap:8px;padding:10px;background:#f1efe9;border-top:1px solid #d3cfc6}',
      '#aqariAssistantPanel .aa-in{box-sizing:border-box;flex:1;border:1px solid #a9a79f;border-radius:10px;padding:10px;font-size:13px;font-weight:700;background:#faf9f6;outline:none;font-family:inherit}',
      '#aqariAssistantPanel .aa-send{border:0;border-radius:10px;background:#4f6f8f;color:#fff;font-size:13px;font-weight:900;padding:0 16px;font-family:inherit}',
      '#aqariAssistantPanel .aa-note{font-size:10px;font-weight:700;color:#8d8578;background:#f1efe9;border:1px solid #d3cfc6;border-radius:10px;padding:8px 10px;line-height:1.7}',
      '#aqariAssistantPanel .aa-key{display:flex;gap:6px;margin-top:6px}',
      '#aqariAssistantPanel .aa-key input{box-sizing:border-box;flex:1;border:1px solid #a9a79f;border-radius:9px;padding:8px;font-size:12px;background:#faf9f6;font-family:inherit}',
      '#aqariAssistantPanel .aa-key button{border:0;border-radius:9px;background:#4f6f8f;color:#fff;font-size:11px;font-weight:900;padding:0 12px;font-family:inherit}',
      '#aqariMsgModal{position:fixed;inset:0;z-index:110000;background:rgba(37,48,59,.35);display:none;align-items:flex-end;padding:12px;font-family:inherit}',
      '#aqariMsgModal.on{display:flex}',
      '#aqariMsgModal .am-card{box-sizing:border-box;width:100%;max-width:560px;margin:0 auto;background:#f1efe9;border:1px solid #d3cfc6;border-radius:16px;padding:12px}',
      '#aqariMsgModal .am-t{font-size:14px;font-weight:900;color:#3d5a78;margin-bottom:8px}',
      '#aqariMsgModal textarea{box-sizing:border-box;width:100%;min-height:150px;border:1px solid #d3cfc6;border-radius:10px;padding:10px;font-size:13px;font-weight:700;line-height:1.9;background:#faf9f6;font-family:inherit;resize:vertical}',
      '#aqariMsgModal .am-b{display:flex;gap:8px;margin-top:8px}',
      '#aqariMsgModal .am-b button{flex:1;border-radius:10px;padding:10px;font-size:12px;font-weight:900;border:1px solid #cfcbc2;background:#e8e5df;color:#25303b;font-family:inherit}',
      '#aqariMsgModal .am-b button.p{background:#4f6f8f;border-color:#3d5a78;color:#fff}',
      '@media(min-width:900px){#aqariAssistantPanel{inset:auto 24px 24px auto;width:420px;height:70vh;border:1px solid #d3cfc6;border-radius:16px;box-shadow:0 20px 50px -20px rgba(15,23,42,.35);overflow:hidden}}'
    ].join('\n');
    document.head.appendChild(s);
  }

  function panel() {
    var el = document.getElementById(PANEL_ID);
    if (el) return el;
    css();
    el = document.createElement('div'); el.id = PANEL_ID;
    el.innerHTML =
      '<div class="aa-bar"><div><div class="aa-title">المساعد</div><div class="aa-sub">أرقام من السيستم حسب صلاحية رتبتك</div></div>' +
      '<button class="aa-close" type="button" aria-label="إغلاق">&times;</button></div>' +
      '<div class="aa-body"><div class="aa-note">المساعد بيجاوب من أرقام المخزون والمبيعات اللي رتبتك شايفاها. مفيش أسماء عملاء ولا أرقام تليفونات بتتبعت.</div>' +
      '<div class="aa-chips"></div></div>' +
      '<div class="aa-foot"><input class="aa-in" type="text" placeholder="اسأل عن أرقام السيستم…"><button class="aa-send" type="button">اسأل</button></div>';
    document.body.appendChild(el);
    el.querySelector('.aa-close').onclick = close;
    var input = el.querySelector('.aa-in');
    var send = el.querySelector('.aa-send');
    send.onclick = function () { if (state.busy) stop(); else ask(input.value); };
    input.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); ask(input.value); } });
    renderChips();
    return el;
  }

  function renderChips() {
    var el = document.getElementById(PANEL_ID); if (!el) return;
    var box = el.querySelector('.aa-chips');
    var chips = ['كام وحدة متاحة في كل عمارة؟', 'مبيعات الشهر ده؟', 'أرقامي أنا إيه؟', 'متوسط سعر المتر المتاح؟'];
    if (canSeeCompany()) chips.splice(2, 0, 'مين أعلى سيلز الشهر ده؟');
    box.innerHTML = chips.map(function (c) { return '<button class="aa-chip" type="button">' + esc(c) + '</button>'; }).join('');
    Array.prototype.forEach.call(box.querySelectorAll('.aa-chip'), function (b) {
      b.onclick = function () { ask(b.textContent); };
    });
  }

  function bubble(cls, who, text, src) {
    var el = document.getElementById(PANEL_ID); if (!el) return null;
    var body = el.querySelector('.aa-body');
    var d = document.createElement('div');
    d.className = cls;
    d.innerHTML = (who ? '<div class="aa-who">' + esc(who) + '</div>' : '') + esc(text) + (src ? '<div class="aa-src">' + esc(src) + '</div>' : '');
    body.appendChild(d);
    body.scrollTop = body.scrollHeight;
    return d;
  }

  function open() {
    if (!canUse()) { close(); if (window.showToast) window.showToast('مفيش صلاحية للمساعد في رتبتك', 'error'); else alert('مفيش صلاحية للمساعد في رتبتك'); return; }
    var el = panel(); el.classList.add('on'); state.open = true;
    setTimeout(function () { var i = el.querySelector('.aa-in'); if (i) i.focus(); }, 60);
  }
  function close() {
    var el = document.getElementById(PANEL_ID); if (el) el.classList.remove('on');
    state.open = false;
  }

  function roleLabel() { return isAdmin() ? 'مدير' : ('رتبة: ' + (window.currentUserRole || '')); }

  function collectPeople(soldList) {
    var set = {};
    function add(v) { splitNames(v).forEach(function (n) { if (n && n.length > 2) set[n] = 1; }); }
    units().forEach(function (p) { add(unitPerson(p)); add(p.salesName); });
    (soldList || []).forEach(function (p) { add(p.salesName); add(unitPerson(p)); });
    state.people = Object.keys(set);
    return state.people;
  }

  function detectPerson(question) {
    var q = norm(question);
    var people = state.people || [];
    var hit = '';
    for (var i = 0; i < people.length; i++) {
      var n = norm(people[i]);
      if (!n) continue;
      if (q.indexOf(n) >= 0) { hit = people[i]; break; }
      var toks = n.split(' ').filter(function (t) { return t.length > 2; });
      if (toks.length > 1 && q.indexOf(toks[0] + ' ' + toks[1]) >= 0) { hit = people[i]; break; }
    }
    if (hit) state.person = hit;
    if (/(^|\s)(أنا|انا|مبيعاتي|ارقامي|أرقامي|عندي|ليا|بتاعي|بحالي|نفسي)/.test(String(question || ''))) return '';
    return state.person || '';
  }

  function buildContents(summary, question, person) {
    var head = 'بيانات السيستم المتاحة لصلاحية المستخدم (' + roleLabel() + '):\n' + JSON.stringify(summary, null, 1) +
      '\n\nاستخدم الارقام دي بس. المحادثة اللي بعد كده متصلة، ولو سؤال ملوش اسم ارجع لآخر شخص اتكلمنا عنه.';
    var contents = [{ role: 'user', parts: [{ text: head }] }, { role: 'model', parts: [{ text: 'تمام، البيانات وصلت.' }] }];
    (state.history || []).slice(-4).forEach(function (t) {
      contents.push({ role: 'user', parts: [{ text: t.q }] });
      contents.push({ role: 'model', parts: [{ text: t.a }] });
    });
    var last = question;
    if (person) last = 'الشخص اللي السؤال عنه: ' + person + '\nالسؤال: ' + question;
    contents.push({ role: 'user', parts: [{ text: last }] });
    return contents;
  }

  function setSendLabel() {
    var b = document.querySelector('#' + PANEL_ID + ' .aa-send'); if (!b) return;
    b.textContent = state.busy ? 'إيقاف' : 'اسأل';
    b.title = state.busy ? 'إيقاف الإجابة الحالية' : 'إرسال السؤال';
  }
  function stop() { if (state.busy && state.ctl) { try { state.ctl.abort(); } catch (e) { } } }

  async function ask(question) {
    question = String(question || '').trim();
    if (!question || state.busy) return;
    var el = panel();
    var input = el.querySelector('.aa-in');
    if (input) input.value = '';
    bubble('aa-q', '', question);
    var thinking = bubble('aa-a', 'المساعد', 'بيفكر…');
    state.busy = true;
    state.ctl = (typeof AbortController === 'function') ? new AbortController() : null;
    setSendLabel();
    try {
      await loadSold();
      if (state.ctl && state.ctl.signal.aborted) throw new Error('STOPPED');
      collectPeople(state.sold);
      var summary = buildSummary(state.sold);
      var person = detectPerson(question);
      var ans = await callGemini(SYS, buildContents(summary, question, person));
      if (state.ctl && state.ctl.signal.aborted) throw new Error('STOPPED');
      state.history.push({ q: question, a: ans });
      if (state.history.length > 4) state.history = state.history.slice(-4);
      if (thinking) thinking.remove();
      bubble('aa-a', 'المساعد', ans, 'من بيانات السيستم — أرقام مجمعة');
    } catch (e) {
      if (thinking) thinking.remove();
      var msg = String(e && e.message || e);
      if (msg === 'STOPPED') {
        bubble('aa-a', 'المساعد', 'اتوقف. اسأل سؤال تاني وقت ما تحب.');
      } else if (msg === 'NO_KEY') {
        showKeyRequest();
      } else if (/HTTP 429/.test(msg)) {
        bubble('aa-a', 'المساعد', 'الحد اليومي المجاني خلص. جرّب تاني بعد شوية.');
      } else {
        var code = msg.split(' ').slice(0, 2).join(' ');
        var human = 'حصل خطأ في الاتصال. جرّب تاني.';
        if (/HTTP 400|HTTP 403/.test(msg)) human = 'جوجل رفضت المفتاح. اتأكد إنه مفتاح Gemini API من AI Studio.';
        else if (/HTTP 404/.test(msg)) human = 'الموديل مش متاح للمفتاح ده.';
        else if (/NETWORK/.test(msg)) human = 'المتصفح مش قادر يوصل لجوجل. اتأكد من النت وجرّب تاني.';
        else if (/EMPTY/.test(msg)) human = 'جوجل رجّعت رد فاضي. جرّب صيغة تانية للسؤال.';
        bubble('aa-a', 'المساعد', human + '\n(' + code + ')');
        if (window.__aqariLog) window.__aqariLog('AI_ASSISTANT_ERROR', { msg: msg });
      }
    } finally { state.busy = false; state.ctl = null; setSendLabel(); }
  }

  function showKeyRequest() {
    var el = document.getElementById(PANEL_ID); if (!el) return;
    var body = el.querySelector('.aa-body');
    var d = document.createElement('div'); d.className = 'aa-a';
    if (!isAdmin()) {
      d.textContent = 'المساعد لسه مش متفعل. كلّم المدير يشغّله.';
      body.appendChild(d); return;
    }
    d.innerHTML = '<div class="aa-who">تشغيل المساعد (مرة واحدة)</div>الصق مفتاح Gemini المجاني هنا. المفتاح بيتخزن في إعدادات السيستم ومش بيظهر في الكود.' +
      '<div class="aa-key"><input type="password" placeholder="Gemini API key"><button type="button">حفظ</button></div>';
    body.appendChild(d);
    var inp = d.querySelector('input'), btn = d.querySelector('button');
    btn.onclick = async function () {
      var k = inp.value.trim(); if (!k) return;
      btn.disabled = true; btn.textContent = 'بيحفظ…';
      try { await saveKey(k); btn.textContent = 'تم'; bubble('aa-a', 'المساعد', 'المساعد اتفعل. اسأل براحتك.'); }
      catch (err) { btn.disabled = false; btn.textContent = 'حفظ'; bubble('aa-a', 'المساعد', 'مقدرتش أحفظ المفتاح. جرّب تاني.'); }
    };
  }

  /* ===== كتابة رسالة للعميل من شاشة الحاسبة ===== */
  function calcData() {
    function val(id) { var e = document.getElementById(id); return e ? String(e.value || '').trim() : ''; }
    function txt(id) { var e = document.getElementById(id); return e ? String(e.textContent || '').trim() : ''; }
    return {
      code: txt('m_code'),
      size: val('m_size'),
      total: val('m_total'),
      down: val('m_down'),
      months: val('m_months'),
      monthly: val('res_monthly_input')
    };
  }

  function msgModal() {
    var el = document.getElementById('aqariMsgModal');
    if (el) return el;
    css();
    el = document.createElement('div'); el.id = 'aqariMsgModal';
    el.innerHTML = '<div class="am-card"><div class="am-t">رسالة للعميل</div><textarea></textarea>' +
      '<div class="am-b"><button type="button" data-a="copy">نسخ الرسالة</button><button type="button" class="p" data-a="wa">فتح واتساب</button></div></div>';
    document.body.appendChild(el);
    el.addEventListener('click', function (e) { if (e.target === el) el.classList.remove('on'); });
    el.querySelector('[data-a="copy"]').onclick = function () {
      var ta = el.querySelector('textarea'); ta.select();
      try { document.execCommand('copy'); if (window.showToast) window.showToast('الرسالة اتنسخت'); } catch (err) { }
    };
    el.querySelector('[data-a="wa"]').onclick = function () {
      var t = el.querySelector('textarea').value;
      window.open('https://wa.me/?text=' + encodeURIComponent(t), '_blank');
    };
    return el;
  }

  function fallbackMessage(d) {
    var lines = [];
    lines.push('أهلاً، تحية طيبة.');
    lines.push('وحدة ' + (d.code || '') + (d.size ? '، مساحة ' + d.size + ' م' : '') + (d.total ? '، سعرها ' + d.total + ' ج' : '') + '.');
    if (d.down || d.months || d.monthly) {
      lines.push('خطة السداد: ' + (d.down ? 'مقدم ' + d.down + ' ج' : '') + (d.months ? '، والباقي على ' + d.months + ' قسط' : '') + (d.monthly ? '، القسط ' + d.monthly + ' ج شهرياً' : '') + '.');
    }
    lines.push('الوحدة متاحة، ونقدر نحدد معاينة في أي وقت يناسبك.');
    return lines.join('\n');
  }

  async function draftFromCalc() {
    if (!canUse()) return;
    var d = calcData();
    if (!d.code && !d.total) { if (window.showToast) window.showToast('افتح الحاسبة الأول', 'error'); return; }
    var el = msgModal();
    var ta = el.querySelector('textarea');
    el.classList.add('on');
    ta.value = 'بيكتب…';
    var prompt = 'اكتب رسالة واتساب قصيرة لعميل عن وحدة عقارية:\n' +
      'الكود: ' + (d.code || '') + '\nالمساحة: ' + (d.size || '') + ' م\nالسعر الإجمالي: ' + (d.total || '') + ' ج\n' +
      'المقدم: ' + (d.down || '') + ' ج\nعدد الشهور: ' + (d.months || '') + '\nالقسط الشهري: ' + (d.monthly || '') + ' ج\n' +
      'المطلوب: 3 لـ 4 سطور، مصري بسيط ومهذب، من غير اسم العميل ومن غير إيموجي، وتنتهي بعرض معاينة في أي وقت.';
    try {
      var txt = await callGemini('إنت سيلز محترم في شركة عقارات مصرية. بتكتب رسائل واتساب قصيرة ومحترمة بالمصري، من غير إيموجي ومن غير مبالغة.', prompt);
      ta.value = txt;
    } catch (e) {
      ta.value = fallbackMessage(d);
      if (String(e && e.message) === 'NO_KEY' && window.showToast) window.showToast('المساعد مش متفعل — دي رسالة جاهزة بالتيمبليت', 'error');
    }
  }

  /* ===== الصلاحية من الرتبة + حقن الأزرار ===== */
  function syncPermFromRole() {
    try {
      var p = window.myPermissions || (window.myPermissions = {});
      var role = window.currentUserRole;
      if (role === 'admin') { p.canUseAssistant = true; return; }
      var r = (window.rolesStore || []).find(function (x) { return x && x.name === role; });
      p.canUseAssistant = !!(r && r.perms && r.perms.canUseAssistant);
    } catch (e) { }
  }

  function injectUi() {
    try {
      window.ROLE_PERMISSION_MAP = window.ROLE_PERMISSION_MAP || {};
      window.ROLE_PERMISSION_MAP.chk_ai_assistant = 'canUseAssistant';
      var anchor = document.getElementById('perm_canManageRoles');
      if (anchor && !document.getElementById('chk_ai_assistant')) {
        var label = document.createElement('label');
        label.className = 'flex items-center gap-2 cursor-pointer hover:bg-white p-1.5 rounded transition';
        label.title = 'المساعد: سؤال وجواب بأرقام السيستم وكتابة رسالة للعميل (الإجابة محدودة بصلاحيات الرتبة)';
        label.innerHTML = '<input type="checkbox" id="chk_ai_assistant" class="role-chk"> المساعد (أرقام السيستم + رسالة للعميل)';
        var wrap = anchor.closest('label') || anchor;
        if (wrap.parentNode) wrap.parentNode.insertBefore(label, wrap);
      }
      if (!document.getElementById('assistantHeaderBtn')) {
        var printBtn = document.querySelector('header button[onclick*="window.print"]');
        if (printBtn && printBtn.parentNode) {
          var b = document.createElement('button');
          b.id = 'assistantHeaderBtn'; b.type = 'button';
          b.className = 'hidden erp-nav-btn';
          b.title = 'المساعد: اسأل عن أرقام السيستم';
          b.textContent = 'المساعد';
          b.onclick = function () { open(); };
          printBtn.parentNode.insertBefore(b, printBtn.nextSibling);
        }
      }
    } catch (e) { }
  }

  function refreshButtons() {
    syncPermFromRole();
    injectUi();
    var ok = canUse();
    if (!ok && state.open) close();
    ['assistantHeaderBtn', 'assistantCalcBtn'].forEach(function (id) {
      var b = document.getElementById(id);
      if (b) b.classList.toggle('hidden', !ok);
    });
  }
  function boot() {
    refreshButtons();
    var n = 0;
    var t = setInterval(function () { refreshButtons(); if (++n > 400) clearInterval(t); }, 1500);
    window.addEventListener('load', refreshButtons);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();

  window.AqariAssistant = {
    open: open, close: close, ask: ask,
    draftFromCalc: draftFromCalc,
    buildSummary: buildSummary,
    buildContents: buildContents,
    detectPerson: detectPerson,
    collectPeople: collectPeople,
    canUse: canUse,
    stop: stop,
    _state: state
  };
})();
