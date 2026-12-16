// مراسل الأخطاء الفنية V2: بيقرا سجل الإقلاع المحلي (اللي بيتكتب قبل تسجيل الدخول كمان)
// ويرفعه لـ tech_errors على دفعات صغيرة بعد الدخول، بنفس الحقول الخمسة المسموح بيها في القواعد:
//   code    = التصنيف العام (UNKNOWN / NETWORK / PERMISSION_DENIED / SAVE_FAILED / LOAD_FAILED)
//   screen  = الصفحة (أقصى 40 حرف)
//   version = رقم الإصدار + '/' + كود التصنيف التفصيلي (أقصى 20 حرف)
//   at / uid
// كل التفاصيل (الخطوة، المدة، الكود، الستاك، المتصفح، الشبكة) بتفضل محليًا وبتظهر في شاشة المشكلة.
// حد أقصى 6 تسجيلات في الجلسة، مفيش تكرار، وأي فشل بيتجاهل بصمت ومش بيأثر على التطبيق.
import { db, auth } from './firebase-config.js';
import { collection, addDoc } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";

const LOG_KEY = 'aqari_demo1e387::aqari_boot_log_v1';
const MAX_SEND = 6;

if (!window.__techErrorsOn) {
  window.__techErrorsOn = true;

  let EX = null;
  try { EX = await import('./error_explain.js?v=' + encodeURIComponent(window.__AQARI_BUILD || '1')); } catch (e) { EX = null; }

  let sending = false;
  let sentThisSession = 0;
  /* المحاولة اللي فشلت ما بتتحولش لـ«اتبعت»: بنسجل عدد المحاولات ووقت المحاولة الجاية
     (backoff)، والسجل بيفضل محلي وينفع يترفع في flush جاي. بعد 5 محاولات بنبطّل نحاول
     عليه (عشان ما يلفّش للأبد) وبيفضل ظاهر في شاشة الأخطاء على الجهاز. */
  const MAX_TRIES = 5;
  const BACKOFF_MS = [30000, 120000, 300000, 900000, 1800000];

  function readLog() { try { const a = JSON.parse(localStorage.getItem(LOG_KEY) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
  /* الحلقة المحلية ما ترميش سجل لسه ما اترفعش: بنشيل الأقدم اللي اترفع الأول،
     والسجلات اللي لسه مش مرفوعة بتفضل لحد سقف أعلى. */
  function writeLog(a) {
    try {
      var keep = Array.isArray(a) ? a.slice() : [];
      while (keep.length > 30) {
        var idx = -1;
        for (var i = 0; i < keep.length; i++) { if (keep[i] && keep[i].sent) { idx = i; break; } }
        if (idx === -1) break;
        keep.splice(idx, 1);
      }
      if (keep.length > 80) keep = keep.slice(-80);
      localStorage.setItem(LOG_KEY, JSON.stringify(keep));
    } catch (e) {}
  }

  // نوع المشكلة المحلي → تصنيف من قاموس الشروح (عشان تظهر في شاشة الأخطاء بشرح مفهوم)
  function catOf(rec) {
    const k = String((rec && rec.kind) || '');
    /* سجلات قياس البطء (build s): مش أخطاء، بتتحول لتصنيف SLOW عشان شاشة الأخطاء تفكها
       وتقول اسم الدالة والمدة بالعربي. */
    if (k === 'SLOW_CALL' || k === 'LONG_TASK' || k === 'FREEZE' || k === 'RENDER_RATE') return 'SLOW';
    if (k === 'IDB_UNAVAILABLE' || k === 'IDB_DELETE_BLOCKED' || k === 'AUTH_INIT_SLOW' || k === 'BOOT_HANG') return 'STORAGE';
    if (k === 'VERSION_RELOAD') return 'CHUNK';
    if (k === 'JS_ERROR' || k === 'PROMISE_ERROR') return EX ? EX.classify(rec.msg, rec.code) : 'UNCLASSIFIED';
    return EX ? EX.classify((rec && rec.msg) || '', rec && rec.code) : 'UNCLASSIFIED';
  }

  async function flush() {
    const u = auth.currentUser;
    if (!u || !u.uid) return;
    if (sending) return;
    sending = true;
    try {
      const all = readLog();
      let changed = false;
      for (let i = 0; i < all.length; i++) {
        const r = all[i];
        if (!r || r.sent) continue;
        if (sentThisSession >= MAX_SEND) break;
        const tries = Number(r.tries || 0);
        if (tries >= MAX_TRIES) continue;
        if (r.nextAt && Date.now() < Number(r.nextAt)) continue;
        const cat = catOf(r);
        /* في سجلات البطء حقل screen بيشيل اسم الدالة والمدة (renderTable_1780) بدل اسم الصفحة،
           عشان شاشة الأخطاء تقدر تقول الرقم بالظبط. */
        const perf = (cat === 'SLOW');
        /* الحقول الخمسة المسموح بيها في القواعد دلوقتي. */
        const base = {
          code: EX ? EX.broadOf(cat) : 'UNKNOWN',
          screen: perf ? String(r.step || 'perf').slice(0, 40)
                : (EX ? EX.screenOf(r.page || 'index.html', 0) : String(r.page || 'index.html').slice(0, 40)),
          version: EX ? EX.versionOf(window.__AQARI_BUILD, cat) : String(window.__AQARI_BUILD || 'unknown').slice(0, 10),
          at: r.t || new Date().toISOString(),
          uid: u.uid
        };
        /* الحقول التشخيصية: بتروح بس لو القواعد سمحت بيها. بنجرّب الأول بالحقول الكاملة،
           ولو اترفضت بنرجع للحقول الخمسة — فلما القواعد تتوسّع، البيانات بتبدأ توصل لوحدها
           من غير أي نشر جديد. */
        const full = Object.assign({}, base, {
          kind: String(r.kind || '').slice(0, 24),
          step: String(r.step || '').slice(0, 60),
          msg: String(r.msg || '').slice(0, 300),
          vis: String(r.vis || '').slice(0, 12),
          elapsed: (r.elapsed == null ? null : Number(r.elapsed))
        });
        /* منع التكرار بين التابات: مفتاح ثابت (وقت + نوع). بنحجزه بعد النجاح بس،
           عشان الفشل ما يقفلش السجل على التاب التانية. */
        const sid = 'aqari_demo1e387::aqari_te_sent_' + String(r.t || '') + '_' + String(r.kind || '').slice(0, 20);
        try {
          if (localStorage.getItem(sid)) { r.sent = true; changed = true; continue; }
        } catch (e) {}
        /* الحقول التشخيصية مش مفتوحة في القواعد لحد دلوقتي، فكل محاولة بالحقول الكاملة
           كانت بتضيف permission-denied في الكونسول. العلم ده مقفول افتراضيًا:
           بنبعت الخمسة حقول على طول، ولما القواعد تتوسّع بيتفتح بسطر واحد. */
        const ALLOW_DIAG = (window.__AQARI_TECH_FULL === true);
        let ok = false;
        if (ALLOW_DIAG) {
          try { await addDoc(collection(db, 'tech_errors'), full); ok = true; } catch (e1) { ok = false; }
        }
        if (!ok) {
          try { await addDoc(collection(db, 'tech_errors'), base); ok = true; } catch (e2) { ok = false; }
        }
        if (ok) {
          r.sent = true;
          delete r.tries; delete r.nextAt;
          try { localStorage.setItem(sid, '1'); } catch (e) {}
          sentThisSession++;
        } else {
          r.tries = tries + 1;
          r.nextAt = Date.now() + BACKOFF_MS[Math.min(tries, BACKOFF_MS.length - 1)];
        }
        changed = true;
        writeLog(all);
      }
      if (changed) writeLog(all);
    } finally { sending = false; }
  }

  window.__aqariReporterFlush = flush;
  try { auth.onAuthStateChanged(function (u) { if (u && u.uid) setTimeout(flush, 2500); }); } catch (e) {}
  setInterval(function () { if (document.visibilityState === 'visible') flush(); }, 120000);
  setTimeout(flush, 6000);
}
