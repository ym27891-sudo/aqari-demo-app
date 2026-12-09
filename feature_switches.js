// مفاتيح المميزات (تجريبي): للأدمن فقط. القفل بيمنع الكتابة والقراءة بتفضل. الرجوع بيرجع زي ما كان.
import { db, auth } from './firebase-config.js';
import { doc, getDoc, setDoc } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";
const FEATURES = [
  { key: 'installments', name: 'الأقساط', warn: 'لو اتقفل: إنشاء جدول أقساط جديد وحذف/إعادة جدولة الأقساط هيتمنع. تحصيل قسط موجود والقراءة بيفضلوا شغالين.' },
  { key: 'resale', name: 'إعادة البيع', warn: 'لو اتقفل: الإضافة والتعديل والحذف هيتمنعوا، والقراءة تفضل.' }
];
window.openFeatureSwitches = async () => {
  if (window.currentUserRole !== 'admin') return alert('للأدمن فقط.');
  let m = document.getElementById('featureSwitchesModal');
  if (!m) { m = document.createElement('div'); m.id = 'featureSwitchesModal'; document.body.appendChild(m); }
  m.style.cssText = 'position:fixed;inset:0;z-index:99998;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;direction:rtl;font-family:Cairo,Arial,sans-serif';
  let isOwner = false; try { isOwner = (await auth.currentUser.getIdTokenResult()).claims.owner === true; } catch (e) {}
  const snap = await getDoc(doc(db, 'settings', 'companyConfig')); const f = (snap.exists() && snap.data().features) || {};
  m.innerHTML = '<div style="background:#fff;border-radius:14px;padding:18px;width:min(480px,94vw)"><h3 style="font-weight:800;font-size:17px;margin-bottom:4px">مفاتيح المميزات (تجريبي)</h3><p style="font-size:12px;color:#777;margin-bottom:10px">شركة واحدة حاليًا. القفل مش بيدي صلاحية لحد، بيشيل بس. ومفيش حاجة بتتغير إلا لما تدوس حفظ.</p>' +
    FEATURES.map(x => `<label style="display:block;border-top:1px solid #eee;padding:10px 0"><input type="checkbox" data-k="${x.key}" ${f[x.key] === false ? '' : 'checked'} ${isOwner ? '' : 'disabled'}> <b>${x.name}</b> <span data-st style="color:#888;font-size:12px">${f[x.key]===false?'(مقفول)':'(شغال)'}</span><div style="font-size:12px;color:#a33;margin-top:3px">${x.warn}</div></label>`).join('') +
    '<div style="display:flex;gap:8px;margin-top:12px"><button id="fsSave" style="background:#1e2a44;color:#fff;border-radius:8px;padding:8px 16px;font-weight:700">حفظ</button><button id="fsClose" style="border:1px solid #ccc;border-radius:8px;padding:8px 16px">إغلاق</button></div><div id="fsMsg" style="font-size:12px;margin-top:8px"></div></div>';
  if (!isOwner) { document.getElementById('fsSave').style.display = 'none'; const n = document.createElement('div'); n.style.cssText = 'font-size:13px;font-weight:800;color:#a33;margin-bottom:8px'; n.innerText = 'عرض فقط: التحكم في المميزات عند مالك النظام.'; m.querySelector('h3').after(n); }
  m.querySelectorAll('input[data-k]').forEach(i => { i.onchange = () => { i.closest('label').querySelector('[data-st]').innerText = i.checked ? '(شغال)' : '(مقفول)'; }; });
  document.getElementById('fsClose').onclick = () => m.remove();
  document.getElementById('fsSave').onclick = async () => {
    const features = {}; m.querySelectorAll('input[data-k]').forEach(i => { features[i.dataset.k] = i.checked; });
    try { await setDoc(doc(db, 'settings', 'companyConfig'), { features }, { merge: true }); document.getElementById('fsMsg').innerText = 'اتحفظ.'; }
    catch (e) { document.getElementById('fsMsg').innerText = 'اترفض: ' + (e.code || 'error'); }
  };
};

// الزر مخفي افتراضيًا ويظهر للأدمن بس
const showBtn = () => { const b = document.getElementById('featureSwitchesBtn'); if (b && window.currentUserRole === 'admin') b.classList.remove('hidden'); };
showBtn(); setTimeout(showBtn, 1500);

// ===== تطبيق مفاتيح "من الشاشة": بيخفي أزرار حسب settings/companyConfig.features (من غير أي قراءة جديدة: auth.js بيقرا الوثيقة دي أصلًا) =====
const SCREEN_SELECTORS = {
  operations: ['[onclick*="operations.html"]'],
  finance: ['[onclick*="finance.html"]'],
  brokers: ['[onclick*="openBrokersPreview"]', 'a[href="broker.html"]'],
  map: ['[onclick*="map.html"]', '[onclick*="openMap()"]'],
  assistant: ['#assistantHeaderBtn', '#assistantCalcBtn'],
  resale: ['[onclick*="toggleResaleMenu"]', '[onclick*="toggleResaleAddForm"]', '[onclick*="toggleResaleAvailableFilter"]', '[onclick*="resaleExcelInput"]', '#resaleModal'],
  installments: ['[onclick*="saveInstallmentSchedule"]', '[onclick*="previewInstallmentSchedule"]', '[onclick*="openInstallmentsSheet"]'],
  stats: ['[onclick*="togglePulseDashboard"]'],
  analytics: ['[onclick*="tabAnalytics"]'], customers: ['[onclick*="tabCustomers"]'], contracts: ['[onclick*="tabContracts"]'],
  marketing: ['[onclick*="tabMarketing"]'], cs: ['[onclick*="tabCS"]'], complaints: ['[onclick*="tabComplaints"]'], board: ['[onclick*="tabBoard"]'],
  salesReport: ['[onclick*="openReportModal"]'], cancellations: ['[onclick*="cancellationsReportModal"]'], auditLog: ['[onclick*="openAuditLog"]'], lateInstallments: ['[onclick*="openLateInstallments"]'], paymentPlans: ['[onclick*="togglePaymentPlansModal"]'], salesTemplate: ['[onclick*="downloadSalesExcelTemplate"]'], bulkPrices: ['[onclick*="openBulkPriceModal"]'], buildingVisibility: ['[onclick*="toggleBuildingVisibility"]'], tabReorder: ['[onclick*="toggleTabReorderMode"]'], importUndo: ['[onclick*="openImportUndoPanel"]'], cleanDuplicates: ['[onclick*="cleanDuplicatePropertiesFromDB"]'], forceUpdate: ['[onclick*="triggerGlobalUpdate"]'], archive: ['[onclick*="tabArchive"]'], tlRequests: ['[onclick*="tabTLRequests"]']
};
window.applyFeatureSwitches = () => {
  const f = window.companyFeatures || {};
  for (const [k, sels] of Object.entries(SCREEN_SELECTORS)) {
    const off = f[k] === false;
    sels.forEach(s => document.querySelectorAll(s).forEach(el => {
      if (off) { el.style.setProperty('display', 'none', 'important'); el.dataset.fsOff = k; }
      else if (el.dataset.fsOff === k) { el.style.removeProperty('display'); delete el.dataset.fsOff; }
    }));
  }
};
window.applyFeatureSwitches();

// ===== تنبيه تجديد الاشتراك: للأدمن بس. قراءة واحدة لوثيقة support_billing/main لكل جلسة. مفيش قفل ومفيش مسح: تنبيه بس. =====
(() => {
  let tries = 0;
  const run = async () => {
    if (window.currentUserRole !== 'admin') { if (++tries < 20) setTimeout(run, 1500); return; }
    if (window.__subChecked) return; window.__subChecked = true;
    try {
      const d = await getDoc(doc(db, 'support_billing', 'main')); if (!d.exists()) return;
      const b = d.data(); if (!b.endsAt) return;
      const me = (auth.currentUser && auth.currentUser.email || '').toLowerCase();
      if (b.noticeEmail && b.noticeEmail !== me) return;
      const days = Math.ceil((new Date(b.endsAt + 'T23:59:59').getTime() - Date.now()) / 86400000);
      const warn = Number.isFinite(b.warnDays) ? b.warnDays : 7;
      if (days > warn) return;
      const el = document.createElement('div'); el.id = 'subNotice';
      el.style.cssText = 'position:fixed;bottom:70px;left:50%;transform:translateX(-50%);z-index:99990;background:#fbf0d9;border:1px solid #e6c97a;color:#5a4a1a;border-radius:12px;padding:10px 16px;font:700 13px Cairo,Arial,sans-serif;direction:rtl;box-shadow:0 4px 14px rgba(0,0,0,.12);display:flex;gap:12px;align-items:center';
      el.innerHTML = '<span>' + (days >= 0 ? 'الاشتراك ينتهي بعد ' + days + ' يوم (' + b.endsAt + ').' : 'الاشتراك منتهي من ' + b.endsAt + '. التطبيق شغال بالكامل.') + '</span><button style="font-weight:800;padding:2px 8px">إخفاء</button>';
      el.querySelector('button').onclick = () => el.remove(); document.body.appendChild(el);
    } catch (e) { /* مفيش صلاحية أو مفيش وثيقة: ولا حاجة تظهر */ }
  };
  setTimeout(run, 2500);
})();
