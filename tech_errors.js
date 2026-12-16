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

  function readLog() { try { const a = JSON.parse(localStorage.getItem(LOG_KEY) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
  function writeLog(a) { try { localStorage.setItem(LOG_KEY, JSON.stringify(a.slice(-30))); } catch (e) {} }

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
        const cat = catOf(r);
        /* في سجلات البطء حقل screen بيشيل اسم الدالة والمدة (renderTable_1780) بدل اسم الصفحة،
           عشان شاشة الأخطاء تقدر تقول الرقم بالظبط. */
        const perf = (cat === 'SLOW');
        const payload = {
          code: EX ? EX.broadOf(cat) : 'UNKNOWN',
          screen: perf ? String(r.step || 'perf').slice(0, 40)
                : (EX ? EX.screenOf(r.page || 'index.html', 0) : String(r.page || 'index.html').slice(0, 40)),
          version: EX ? EX.versionOf(window.__AQARI_BUILD, cat) : String(window.__AQARI_BUILD || 'unknown').slice(0, 10),
          at: r.t || new Date().toISOString(),
          uid: u.uid
        };
        /* منع التكرار بين التابات: كل سجل له مفتاح ثابت (وقت + نوع) بنحجزه في localStorage
           قبل أي شبكة، فلو تاب تاني حاول يرفع نفس السجل بيلاقيه محجوز ويتخطاه.
           قبل كده نفس السجل اترفع ٣ مرات لأن كل تاب رفعه قبل ما علامة sent تتخزن. */
        const sid = 'aqari_demo1e387::aqari_te_sent_' + String(r.t || '') + '_' + String(r.kind || '').slice(0, 20);
        try {
          if (localStorage.getItem(sid)) { r.sent = true; changed = true; continue; }
          localStorage.setItem(sid, '1');
        } catch (e) {}
        r.sent = true;
        changed = true;
        writeLog(all); // بنثبت العلامة قبل الشبكة عشان التابات التانية تشوفها فورًا
        try {
          await addDoc(collection(db, 'tech_errors'), payload);
          sentThisSession++;
        } catch (e) { /* القواعد رفضت أو الشبكة وقعت: بنعلّم إنه اتحاول ومش بنعيد لانهائي */ }
      }
      if (changed) writeLog(all);
    } finally { sending = false; }
  }

  window.__aqariReporterFlush = flush;
  try { auth.onAuthStateChanged(function (u) { if (u && u.uid) setTimeout(flush, 2500); }); } catch (e) {}
  setInterval(function () { if (document.visibilityState === 'visible') flush(); }, 120000);
  setTimeout(flush, 6000);
}

