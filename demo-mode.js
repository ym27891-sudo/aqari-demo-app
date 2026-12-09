// demo-mode.js — طبقة النسخة التجريبية: لافتة + إرجاع البيانات الوهمية لو اتمسحت
import { db, auth } from './firebase-config.js';
import { collection, getDocs, query, limit, doc, writeBatch, setDoc } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";
import { SEED, SETTINGS } from './demo-seed.js';

const CARD_ID = 'aqari-demo-badge';

function injectStyles() {
  if (document.getElementById('aqari-demo-style')) return;
  const st = document.createElement('style');
  st.id = 'aqari-demo-style';
  st.textContent = `
  #${CARD_ID}{position:fixed;bottom:12px;inset-inline-start:12px;z-index:2147483000;direction:rtl;
    font-family:'Cairo',system-ui,sans-serif;background:#f1efe9;border:1px solid #d3cfc6;
    border-inline-start:3px solid #4f6f8f;border-radius:10px;padding:7px 10px;max-width:250px;
    box-shadow:0 4px 14px rgba(0,0,0,.08);color:#3b3a36;line-height:1.4}
  #${CARD_ID} .aqd-title{font-weight:800;font-size:11.5px;color:#4f6f8f;margin-bottom:1px;padding-inline-end:14px}
  #${CARD_ID} .aqd-sub{font-size:10px;color:#6b6862}
  #${CARD_ID} .aqd-login{font-size:9.5px;margin-top:5px;padding-top:5px;border-top:1px solid #d3cfc6;
    font-family:ui-monospace,monospace;color:#3b3a36;direction:ltr;text-align:left;line-height:1.55;white-space:nowrap}
  #${CARD_ID} .aqd-roles{font-family:'Cairo',system-ui,sans-serif;color:#6b6862;direction:rtl}
  #${CARD_ID} .aqd-x{position:absolute;top:2px;inset-inline-end:4px;border:0;background:transparent;
    color:#8d897f;font-size:13px;cursor:pointer;line-height:1;padding:4px}
  #${CARD_ID}.aqd-mini{max-width:none;padding:6px 12px;border-radius:999px}
  #${CARD_ID}.aqd-mini .aqd-sub,#${CARD_ID}.aqd-mini .aqd-login{display:none}
  #${CARD_ID}.aqd-mini .aqd-title{margin:0;font-size:11.5px}`;
  document.head.appendChild(st);
}

const CLOSED_KEY = 'aqari_demo_badge_closed';
function isClosed() { try { return localStorage.getItem(CLOSED_KEY) === '1'; } catch (e) { return false; } }
function markClosed() { try { localStorage.setItem(CLOSED_KEY, '1'); } catch (e) {} }

function injectBadge() {
  if (document.getElementById(CARD_ID)) return;
  if (isClosed()) return; // المستخدم قفلها قبل كده على الجهاز ده — منرجعهاش تاني
  injectStyles();
  const el = document.createElement('div');
  el.id = CARD_ID;
  el.innerHTML = `<button class="aqd-x" title="إغلاق اللافتة (مش هترجع تاني على الجهاز ده)" aria-label="إغلاق اللافتة">×</button>
    <div class="aqd-title">نسخة تجريبية — بيانات وهمية</div>
    <div class="aqd-sub">كل الأسماء والأرقام والعقارات هنا وهمية للعرض فقط، وأي تعديل عليها لا يمس النظام الحقيقي.</div>
    <div class="aqd-login"><span class="aqd-roles">مدير / مبيعات / محاسب:</span><br>demo@aqari.app · AqariDemo2026<br>ahmed.demo@aqari.app · AqariDemo2026<br>hazem.demo@aqari.app · AqariDemo2026</div>`;
  el.querySelector('.aqd-x').addEventListener('click', () => { markClosed(); el.remove(); });
  document.body.appendChild(el);
}

let seeding = false;
async function ensureSeed(force) {
  if (seeding || !auth.currentUser) return;
  seeding = true;
  try {
    const snap = await getDocs(query(collection(db, 'properties'), limit(1)));
    if (snap.empty || force) {
      for (const [col, rows] of Object.entries(SEED)) {
        for (let i = 0; i < rows.length; i += 400) {
          const b = writeBatch(db);
          rows.slice(i, i + 400).forEach(r => { const { id, ...data } = r; b.set(doc(db, col, id), data, { merge: true }); });
          await b.commit();
        }
      }
      for (const [name, data] of Object.entries(SETTINGS)) {
        await setDoc(doc(db, 'settings', name), data, { merge: true });
      }
      console.info('[demo] تم إرجاع البيانات الوهمية');
    }
  } catch (e) {
    console.warn('[demo] تعذر تجهيز البيانات:', e && e.message);
  } finally {
    seeding = false;
  }
}

function boot() {
  if (document.body) injectBadge(); else document.addEventListener('DOMContentLoaded', injectBadge);
  try { document.title = document.title + ' — نسخة تجريبية'; } catch (e) {}
  const force = new URLSearchParams(location.search).get('reseed') === '1';
  onAuthStateChanged(auth, u => { if (u) ensureSeed(force); });
  if (auth.currentUser) ensureSeed(force);
}
boot();

/* شريط التجربة (العد التنازلي وزر التجديد) اتشال من الديمو عمداً: شركة بتقيّم النسخة ما تشوفش عد تنازلي للانتهاء. */

document.addEventListener('aqari-renewal-request', async function (e) {
  try {
    var d = (e && e.detail) || {};
    var email = '';
    try { email = localStorage.getItem('demoUserEmail') || ''; } catch (err) {}
    await setDoc(doc(collection(db, 'board_requests')), {
      type: 'renewal',
      months: d.months || 0,
      note: d.note || '',
      email: email,
      status: 'جديد',
      demo: true,
      createdAt: Date.now()
    });
  } catch (err) { console.warn('renewal request not saved', err); }
});
