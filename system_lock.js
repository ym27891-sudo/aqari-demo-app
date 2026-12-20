// system_lock.js — القفل المؤقت للنظام (بيتفتح ويتقفل من لوحة الصيانة).
// العلم بيتخزن في وثيقة الإعدادات: settings/companyConfig.systemLock = { locked, at, by, note }
// الأدمن وحساب الصيانة مش بيتقفلوا. أي دور تاني بيشوف شاشة "النظام مقفول مؤقتاً" ومش بيكمل للبرنامج.
// ملاحظة: القفل من الشاشة (client-side). قواعد Firebase مش بتتغير هنا، فالمنع الفعلي للسيرفر مش جزء من النسخة دي.
import { db, auth } from './firebase-config.js';
import { doc, getDoc, getDocFromServer, onSnapshot as __rawOnSnapshot, setDoc } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";
const onSnapshot = (window.__aqariSnapWrap ? window.__aqariSnapWrap(__rawOnSnapshot, "system_lock") : __rawOnSnapshot);
import { signOut } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";

const OVERLAY_ID = 'systemLockScreen';
const cfgRef = () => doc(db, 'settings', 'companyConfig');
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const normLock = (data) => {
  const l = (data && data.systemLock) || {};
  return { locked: l.locked === true, at: l.at || '', by: l.by || '', note: l.note || '' };
};

export const formatLockTime = (iso) => {
  if (!iso) return '';
  try {
    return new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso));
  } catch (e) { return String(iso); }
};

// قراءة حالة القفل. fromServer = true بتقرا من السيرفر الأول (عشان كاش المتصفح ميقولش مفتوح وهو مقفول).
export async function readLock(fromServer) {
  if (fromServer) {
    try {
      // قراءة السيرفر بمهلة: قناة Firestore في بعض المتصفحات بتعلّق القراءة المباشرة من السيرفر،
      // ومن غير المهلة دي شاشة الصيانة كانت تفضل على "جاري التحميل" ومسار الدخول يتأخر.
      const s = await Promise.race([
        getDocFromServer(cfgRef()),
        new Promise((_, rej) => setTimeout(() => rej(new Error('aqari/lock-timeout')), 4000))
      ]);
      return normLock(s.exists() ? s.data() : null);
    } catch (e) { /* ماردش في الوقت أو أوفلاين: نكمل بالقراءة العادية */ }
  }
  try { const s = await getDoc(cfgRef()); return normLock(s.exists() ? s.data() : null); }
  catch (e) { return null; }
}

// كتابة القفل أو فتحه. مفتاح واحد بس بيتكتب، وباقي وثيقة الإعدادات زي ما هي.
export async function writeLock(locked, note) {
  const me = (auth.currentUser && auth.currentUser.email) || window.currentUserName || '';
  const systemLock = { locked: !!locked, at: new Date().toISOString(), by: me, note: locked ? String(note || '').trim().slice(0, 200) : '' };
  await setDoc(cfgRef(), { systemLock }, { merge: true });
  return normLock({ systemLock });
}

function hideAppBehindLock() {
  const app = document.getElementById('appSection'); if (app) app.classList.add('hidden');
  const login = document.getElementById('loginSection'); if (login) { login.classList.add('hidden'); login.classList.remove('flex'); }
  const loader = document.getElementById('initialLoader'); if (loader) loader.style.display = 'none';
}

export function showLockScreen(info) {
  window.__sysLockShown = true;
  hideAppBehindLock();
  let el = document.getElementById(OVERLAY_ID);
  if (!el) { el = document.createElement('div'); el.id = OVERLAY_ID; document.body.appendChild(el); }
  el.style.cssText = 'position:fixed;inset:0;z-index:2147483600;background:#f4f1ea;display:flex;align-items:center;justify-content:center;padding:22px;direction:rtl;font-family:Cairo,system-ui,Arial,sans-serif';
  el.innerHTML = '<div style="max-width:560px;width:100%;text-align:center;background:#fff;border:1px solid #e7e2d9;border-radius:18px;padding:32px 26px;box-shadow:0 12px 34px rgba(30,42,68,.10)">' +
    '<div style="font-size:44px;line-height:1">\uD83D\uDD12</div>' +
    '<h1 style="font-size:23px;font-weight:800;color:#1e2a44;margin:14px 0 8px">النظام مقفول مؤقتاً</h1>' +
    '<p style="font-size:15px;color:#3c4356;line-height:1.9;margin:0 0 8px">الإدارة قفلت النظام شوية. كل البيانات محفوظة زي ما هي، ومفيش حاجة اتغيرت أو اتمسحت.</p>' +
    '<p style="font-size:14px;color:#6b6f7a;line-height:1.9;margin:0">جرّب تدخل تاني بعد شوية، أو كلّم الإدارة لو محتاج تشتغل دلوقتي.</p>' +
    (info.note ? '<div style="margin-top:16px;background:#fbf0d9;border:1px solid #e6c97a;color:#5a4a1a;border-radius:12px;padding:10px 14px;font-size:13.5px;line-height:1.8;text-align:start"><b>السبب:</b> ' + esc(info.note) + '</div>' : '') +
    '<div style="font-size:12px;color:#8d897f;margin-top:18px">' + 'اتقفل بواسطة الإدارة' + (info.at ? ' · ' + esc(formatLockTime(info.at)) : '') + '</div>' +
    '<div style="display:flex;gap:10px;justify-content:center;margin-top:20px;flex-wrap:wrap">' +
      '<button id="slRetry" style="border:0;border-radius:10px;background:#1e2a44;color:#fff;font:800 14px Cairo,system-ui;padding:10px 20px;cursor:pointer">جرّب تاني</button>' +
      '<button id="slOut" style="border:1px solid #d3cfc6;border-radius:10px;background:#fff;color:#1e2a44;font:800 14px Cairo,system-ui;padding:10px 20px;cursor:pointer">تسجيل خروج</button>' +
    '</div>' +
    '<div style="font-size:11.5px;color:#a8a49a;margin-top:14px">الموظفين بس اللي بيتقفلوا. الأدمن وحساب الصيانة بيفضلوا شغالين.</div>' +
  '</div>';
  try { document.documentElement.style.overflow = 'hidden'; } catch (e) {}
  const retry = el.querySelector('#slRetry'); if (retry) retry.onclick = () => location.reload();
  const out = el.querySelector('#slOut');
  if (out) out.onclick = () => { out.disabled = true; out.textContent = '...'; signOut(auth).then(() => location.reload()).catch(() => location.reload()); };
  // الشاشة مش بتتقفل: لو اتشالت من الصفحة بترجع تاني
  if (window.__sysLockKeep) { try { clearInterval(window.__sysLockKeep); } catch (e) {} }
  window.__sysLockKeep = setInterval(() => { if (window.__sysLockShown && !document.getElementById(OVERLAY_ID)) showLockScreen(info); }, 4000);
}

export function hideLockScreen() {
  window.__sysLockShown = false;
  if (window.__sysLockKeep) { try { clearInterval(window.__sysLockKeep); } catch (e) {} window.__sysLockKeep = null; }
  const el = document.getElementById(OVERLAY_ID); if (el) el.remove();
  try { document.documentElement.style.overflow = ''; } catch (e) {}
}

// بيتنادى من مسار الدخول قبل ما البرنامج يظهر. بيرجع true لو الدور ده متقفول عليه النظام.
export async function armSystemLock(role) {
  const r = String(role || window.currentUserRole || '').trim().toLowerCase();
  if (r === 'admin' || r === 'support' || r === 'maint') return false;
  let info = null;
  try { info = await readLock(true); } catch (e) { info = null; }
  // مراقبة مستمرة: القفل بيتفتح من لوحة الصيانة فيتفتح عند الموظف من غير ما يعمل حاجة
  try {
    if (window.__sysLockUnsub) { try { window.__sysLockUnsub(); } catch (e) {} }
    window.__sysLockUnsub = onSnapshot(cfgRef(), (snap) => {
      const next = normLock(snap.exists() ? snap.data() : null);
      if (next.locked && !window.__sysLockShown) showLockScreen(next);
      else if (!next.locked && window.__sysLockShown) { window.__sysLockShown = false; location.reload(); }
    }, () => {});
  } catch (e) {}
  if (info && info.locked) { showLockScreen(info); return true; }
  return false;
}
