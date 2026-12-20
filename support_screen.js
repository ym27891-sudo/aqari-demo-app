// لوحة تحكم الصيانة: مفاتيح المميزات + سجل الأخطاء الفنية. مفيش listener على المستخدمين أو الأقساط أو العملاء.
import { db, auth } from './firebase-config.js';
import { collection, getDocs, getDocFromServer, getDocsFromServer, setDoc, query, orderBy, limit, doc, onSnapshot as __rawOnSnapshot, updateDoc, deleteDoc } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";
const onSnapshot = (window.__aqariSnapWrap ? window.__aqariSnapWrap(__rawOnSnapshot, "support_screen") : __rawOnSnapshot);
import { signOut } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// نوع القفل: rules = بيتأكد منه السيرفر (قواعد Firebase). screen = بيختفي من الشاشة بس.
const FEATURES = [
  { key: 'installments', name: 'الأقساط', kind: 'rules', note: 'لو اتقفل: إنشاء وحذف الأقساط بيتمنع من السيرفر. تحصيل قسط موجود والقراءة بيفضلوا شغالين.' },
  { key: 'resale', name: 'إعادة البيع (الريسيل)', kind: 'rules', note: 'لو اتقفل: الإضافة والتعديل والحذف بيتمنعوا من السيرفر. القراءة تفضل.' },
  { key: 'operations', name: 'الأوبريشن', kind: 'screen', note: 'زر الأوبريشن بيختفي من القائمة.' },
  { key: 'finance', name: 'الإدارة المالية', kind: 'screen', note: 'زر الإدارة المالية بيختفي من القائمة.' },
  { key: 'brokers', name: 'الوسطاء (البروكر)', kind: 'screen', note: 'زر الوسطاء بيختفي من القائمة.' },
  { key: 'map', name: 'الخريطة', kind: 'screen', note: 'زرار الخريطة وإدارة الخريطة بيختفوا.' },
  { key: 'stats', name: 'الإحصائيات', kind: 'screen', note: 'زر الإحصائيات بيختفي.' },
  { key: 'assistant', name: 'المساعد', kind: 'screen', note: 'لو اتقفل: زرار المساعد بيختفي ونافذته بتتقفل لكل الأدوار. الصلاحية (مين يستخدمه) بتفضل زي ما هي وترجع تشتغل أول ما يتفتح.' },
  { key: 'analytics', name: 'تحليلات الأداء', kind: 'screen', note: 'تبويب التحليلات بيختفي من لوحة الإدارة.' },
  { key: 'customers', name: 'العملاء', kind: 'screen', note: 'تبويب العملاء بيختفي من لوحة الإدارة.' },
  { key: 'contracts', name: 'التعاقدات', kind: 'screen', note: 'تبويب التعاقدات بيختفي من لوحة الإدارة.' },
  { key: 'marketing', name: 'التسويق', kind: 'screen', note: 'تبويب التسويق بيختفي من لوحة الإدارة.' },
  { key: 'cs', name: 'خدمة العملاء', kind: 'screen', note: 'تبويب خدمة العملاء بيختفي من لوحة الإدارة.' },
  { key: 'complaints', name: 'سجل الشكاوى', kind: 'screen', note: 'تبويب الشكاوى بيختفي من لوحة الإدارة.' },
  { key: 'board', name: 'مجلس الإدارة', kind: 'screen', note: 'تبويب مجلس الإدارة بيختفي من لوحة الإدارة.' },
  { key: 'salesReport', name: 'التقرير الإداري الشامل (المبيعات)', kind: 'screen', grp: 'tools', note: 'زر التقرير بيختفي من تبويب التقارير.' },
  { key: 'cancellations', name: 'تقرير الإلغاءات والكنسلة', kind: 'screen', grp: 'tools', note: 'زر التقرير بيختفي.' },
  { key: 'auditLog', name: 'سجل الرقابة وحركة النظام', kind: 'screen', grp: 'tools', note: 'زر سجل الرقابة بيختفي.' },
  { key: 'lateInstallments', name: 'لوحة الأقساط المتأخرة (التحصيلات)', kind: 'screen', grp: 'tools', note: 'الزر بيختفي.' },
  { key: 'paymentPlans', name: 'أنظمة السداد', kind: 'screen', grp: 'tools', note: 'زر أنظمة السداد بيختفي من تبويب الأدوات.' },
  { key: 'salesTemplate', name: 'تيمبلت المبيعات', kind: 'screen', grp: 'tools', note: 'زر تحميل التيمبلت بيختفي.' },
  { key: 'bulkPrices', name: 'تحديث الأسعار (دفعة)', kind: 'screen', grp: 'tools', note: 'زر تحديث أسعار عمارة بيختفي.' },
  { key: 'buildingVisibility', name: 'إخفاء/إظهار العمارة للسيلز', kind: 'screen', grp: 'tools', note: 'الزر بيختفي.' },
  { key: 'tabReorder', name: 'ترتيب أماكن العمارات', kind: 'screen', grp: 'tools', note: 'الزر بيختفي.' },
  { key: 'importUndo', name: 'التراجع عن استيراد مبيعات', kind: 'screen', grp: 'tools', note: 'الزر بيختفي.' },
  { key: 'cleanDuplicates', name: 'تنظيف الوحدات المكررة', kind: 'screen', grp: 'tools', note: 'الزر بيختفي.' },
  { key: 'forceUpdate', name: 'تحديث إجباري لكل الأجهزة', kind: 'screen', grp: 'tools', note: 'الزر بيختفي.' },
  { key: 'archive', name: 'الأرشيف', kind: 'screen', grp: 'tools', note: 'تبويب الأرشيف بيختفي من لوحة الإدارة.' },
  { key: 'tlRequests', name: 'طلباتي (ليدر)', kind: 'screen', grp: 'tools', note: 'تبويب طلبات الليدر بيختفي.' }
];

const CSS = `#supportScreen{--ink:#1e2a44;--mut:#6b6f7a;--line:#e7e2d9}
#supportScreen *{box-sizing:border-box}
#supportScreen .sp-wrap{max-width:760px;margin:0 auto}
#supportScreen .sp-card{background:#fff;border:1px solid var(--line);border-radius:14px;padding:6px 16px}
#supportScreen .sp-tabs{display:flex;gap:8px;margin:14px 0}
#supportScreen .sp-tab{padding:8px 16px;border-radius:10px;border:1px solid var(--line);background:#fff;font-weight:700;color:var(--ink);cursor:pointer}
#supportScreen .sp-tab.on{background:var(--ink);color:#fff;border-color:var(--ink)}
#supportScreen .sp-row{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 0;border-top:1px solid var(--line)}
#supportScreen .sp-row:first-child{border-top:0}
#supportScreen .sp-name{font-weight:800;color:var(--ink);font-size:15px}
#supportScreen .sp-note{font-size:12px;color:var(--mut);margin-top:2px}
#supportScreen .sp-tag{display:inline-block;font-size:11px;font-weight:700;border-radius:6px;padding:1px 7px;margin-inline-start:6px}
#supportScreen .sp-tag.rules{background:#e5f0e8;color:#2f6b43}
#supportScreen .sp-tag.screen{background:#efe9dc;color:#7a6a45}
#supportScreen .sp-sw{position:relative;width:46px;height:26px;flex:none}
#supportScreen .sp-sw input{opacity:0;width:100%;height:100%;position:absolute;inset:0;margin:0;cursor:pointer;z-index:1}
#supportScreen .sp-sw i{position:absolute;inset:0;border-radius:99px;background:#c9c4b8;transition:.15s}
#supportScreen .sp-sw i:after{content:"";position:absolute;top:3px;inset-inline-start:3px;width:20px;height:20px;border-radius:50%;background:#fff;transition:.15s}
#supportScreen .sp-sw input:checked+i{background:#2f6b43}
#supportScreen .sp-sw input:checked+i:after{inset-inline-start:23px}
#supportScreen .sp-btn{padding:9px 18px;border-radius:10px;background:var(--ink);color:#fff;font-weight:800;border:0;cursor:pointer}
#supportScreen .sp-grp{font-weight:800;font-size:13px;color:var(--mut);padding:12px 0 2px}
#supportScreen .sp-in{border:1px solid #d3cfc6;border-radius:8px;padding:6px 9px;background:#faf8f3;font:inherit;width:130px;text-align:center}
#supportScreen .sp-btn.ghost{background:#fff;color:var(--ink);border:1px solid var(--line)}
#supportScreen .sp-btn[disabled]{opacity:.45;cursor:default}
#supportScreen .sp-e{border:1px solid var(--line);border-radius:12px;padding:10px 12px;margin-bottom:8px;background:#fff;cursor:pointer}
#supportScreen .sp-e:hover{border-color:#cfc7b6}
#supportScreen .sp-e-top{display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:12px;color:var(--mut)}
#supportScreen .sp-e-lab{font-weight:800;color:var(--ink);font-size:15px;margin-top:4px}
#supportScreen .sp-e-hap{font-size:13px;color:#3c4356;margin-top:2px;line-height:1.7}
#supportScreen .sp-e-meta{font-size:11px;color:var(--mut);margin-top:6px;display:flex;gap:10px;flex-wrap:wrap}
#supportScreen .sp-st{font-size:11px;font-weight:800;border-radius:6px;padding:2px 8px;white-space:nowrap}
#supportScreen .sp-st.new{background:#fdecec;color:#a52020}
#supportScreen .sp-st.fixed{background:#e5f0e8;color:#2f6b43}
#supportScreen .sp-st.old{background:#efe9dc;color:#7a6a45}
#supportScreen .sp-det2{border-top:1px dashed var(--line);margin-top:8px;padding-top:8px;font-size:13px;line-height:1.95;color:#3c4356;cursor:default}
#supportScreen .sp-det2 b{color:var(--ink)}
#supportScreen .sp-tech{margin-top:8px;font-size:12px;color:var(--mut)}
#supportScreen .sp-tech summary{cursor:pointer;font-weight:700;color:#4a5163}
#supportScreen .sp-tech div{margin-top:4px;direction:ltr;text-align:left;font-family:ui-monospace,Menlo,monospace;font-size:11px;background:#f7f5f0;border-radius:8px;padding:6px 8px;word-break:break-all}
#supportScreen .sp-acts{display:flex;gap:6px;align-items:center;margin-top:8px;flex-wrap:wrap;font-size:12px;font-weight:700}
#supportScreen .sp-acts button{border:1px solid var(--line);background:#fff;border-radius:8px;padding:5px 10px;font:inherit;font-size:12px;font-weight:700;cursor:pointer;color:var(--ink)}
#supportScreen .sp-acts button.on{background:var(--ink);color:#fff;border-color:var(--ink)}
#supportScreen .sp-hint{font-size:11px;color:var(--mut);font-weight:400}`;

window.showSupportScreen = async (user, opts) => {
  const adminMode = !!(opts && opts.admin);
  /* زرار قفل النظام: للأدمن أو لأي دور متاخد صلاحية canLockSystem */
  const canLockPanel = window.currentUserRole === 'admin' || !!(window.myPermissions && window.myPermissions.canLockSystem);
  user = user || auth.currentUser || { uid: window.loggedInUserDocId || '' };
  document.getElementById('initialLoader')?.style.setProperty('display', 'none');
  document.getElementById('loginSection')?.classList.add('hidden');
  document.getElementById('appSection')?.classList.add('hidden');
  let box = document.getElementById('supportScreen');
  if (!box) { box = document.createElement('div'); box.id = 'supportScreen'; document.body.appendChild(box); }
  box.style.cssText = 'position:fixed;inset:0;z-index:999999;background:#f6f3ee;overflow:auto;direction:rtl;font-family:Cairo,Arial,sans-serif;padding:20px';
  box.innerHTML = `<style>${CSS}</style><div class="sp-wrap">
    <div style="display:flex;justify-content:space-between;align-items:center;gap:10px"><div><h2 style="font-size:21px;font-weight:800;color:#1e2a44;margin:0">لوحة تحكم الصيانة</h2><p style="color:#6b6f7a;font-size:13px;margin:4px 0 0">تشغيل وإيقاف مميزات التطبيق، ومتابعة الأخطاء الفنية. مفيش بيانات عملاء أو مالية هنا.</p></div><button id="supportOut" class="sp-btn ghost">تسجيل خروج</button></div>
    <div class="sp-tabs"><button class="sp-tab on" data-t="feat">المميزات</button><button class="sp-tab" data-t="sub">الاشتراك والأسعار</button><button class="sp-tab" data-t="reads" title="عداد قراءات الفايربيز: كان في الهيدر، بقى هنا">القراءات</button><button class="sp-tab" data-t="err">سجل الأخطاء</button>${canLockPanel ? '<button class="sp-tab" data-t="lock" title="قفل النظام مؤقتاً لكل الموظفين ما عدا الأدمن، وفتحه بنفس الزرار">قفل النظام</button>' : ''}</div>
    <div id="spFeat"><div class="sp-card" id="spFeatList" style="padding:16px;color:#6b6f7a">جاري التحميل...</div>
      <div style="display:flex;align-items:center;gap:10px;margin-top:12px"><button id="spSave" class="sp-btn" disabled>حفظ التغييرات</button><span id="spMsg" style="font-size:13px;color:#6b6f7a"></span></div>
      <p style="font-size:12px;color:#6b6f7a;margin-top:10px">المميزات بعلامة "من السيرفر" بيتم منعها فعليًا في قواعد Firebase. اللي بعلامة "من الشاشة" بتختفي من الواجهة بس. التغيير بيظهر للمستخدمين في المرة الجاية اللي يفتحوا فيها التطبيق أو فورًا لو التطبيق مفتوح.</p></div>
    <div id="spSub" style="display:none"><div class="sp-card" id="spSubBox" style="padding:16px;color:#6b6f7a">جاري التحميل...</div>
      <div style="display:flex;align-items:center;gap:10px;margin-top:12px"><button id="spSubSave" class="sp-btn">حفظ الاشتراك</button><span id="spSubMsg" style="font-size:13px;color:#6b6f7a"></span></div>
      <p style="font-size:12px;color:#6b6f7a;margin-top:10px">البيانات دي في وثيقة منفصلة بيقراها الأدمن وحساب الصيانة بس. الموظفين مش بيشوفوها ولا بيوصلها. التنبيه بيظهر للأدمن بس. بعد الانتهاء التطبيق بيفضل شغال بالكامل، ومفيش حاجة بتتقفل أو بتتمسح.</p></div>
    <div id="spReads" style="display:none"><div class="sp-card" id="spReadsBox" style="padding:16px;color:#6b6f7a">جاري التحميل...</div></div>
    <div id="spErr" style="display:none"><div class="sp-card" id="supportList" style="padding:12px">جاري التحميل...</div></div>
    ${canLockPanel ? '<div id="spLock" style="display:none"><div class="sp-card" id="spLockBox" style="padding:16px;color:#6b6f7a">جاري التحميل...</div></div>' : ''}</div>`;
  document.getElementById('supportOut').onclick = adminMode
    ? () => { try { box.remove(); } catch (e) {} const a = document.getElementById('appSection'); if (a) a.classList.remove('hidden'); }
    : () => signOut(auth).then(() => location.reload());
  if (adminMode) { const out = document.getElementById('supportOut'); if (out) out.textContent = 'رجوع'; }

  // قفل لو الدور اتغير (حظر/إلغاء). أي فشل في القراءة = قفل.
  let locked = false;
  const lock = () => { if (locked) return; locked = true; box.innerHTML = '<div style="max-width:520px;margin:80px auto;text-align:center;font-weight:800;color:#b00">تم إيقاف الوصول لحساب الصيانة.</div>'; signOut(auth); };
  const check = async () => { if (adminMode) return; try { const d = await getDocFromServer(doc(db, 'users', user.uid)); if (!d.exists() || d.data().role !== 'support') lock(); } catch (e) { lock(); } };
  if (!adminMode && user && user.uid) { try { onSnapshot(doc(db, 'users', user.uid), (d) => { if (!d.exists() || d.data().role !== 'support') lock(); }, () => lock()); } catch (e) {} }
  let lastCheck = Date.now(); const guarded = () => { if (Date.now() - lastCheck < (window.__supportMinGap ?? 60000)) return; lastCheck = Date.now(); check(); };
  setInterval(() => { lastCheck = Date.now(); check(); }, window.__supportPollMs || 300000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) guarded(); }); window.addEventListener('focus', guarded);

  // تبويبات
  let errLoaded = false, subLoaded = false, lockLoaded = false;
  box.querySelectorAll('.sp-tab').forEach(b => b.onclick = () => {
    box.querySelectorAll('.sp-tab').forEach(x => x.classList.toggle('on', x === b));
    document.getElementById('spFeat').style.display = b.dataset.t === 'feat' ? '' : 'none';
    document.getElementById('spSub').style.display = b.dataset.t === 'sub' ? '' : 'none';
    if (b.dataset.t === 'sub' && !subLoaded) { subLoaded = true; loadSub(); }
    document.getElementById('spReads').style.display = b.dataset.t === 'reads' ? '' : 'none';
    if (b.dataset.t === 'reads') loadReads();
    document.getElementById('spErr').style.display = b.dataset.t === 'err' ? '' : 'none';
    if (b.dataset.t === 'err' && !errLoaded) { errLoaded = true; loadErrors(); }
    const lockPane = document.getElementById('spLock'); if (lockPane) lockPane.style.display = b.dataset.t === 'lock' ? '' : 'none';
    if (b.dataset.t === 'lock' && !lockLoaded) { lockLoaded = true; loadLock(); }
  });

  // المميزات: قراءة واحدة لوثيقة settings/companyConfig، والحفظ كتابة واحدة لمفتاح features بس
  const cfgRef = doc(db, 'settings', 'companyConfig');
  let saved = {}, staged = {};
  const featList = document.getElementById('spFeatList'), saveBtn = document.getElementById('spSave'), msg = document.getElementById('spMsg');
  const isOn = (o, k) => o[k] !== false;
  const render = () => {
    featList.style.cssText = ''; featList.className = 'sp-card';
    featList.innerHTML = FEATURES.map((f, i) => (i === 0 ? '<div class="sp-grp">أقسام التطبيق</div>' : '') + (f.grp === 'tools' && FEATURES[i - 1].grp !== 'tools' ? '<div class="sp-grp">أدوات لوحة الإدارة</div>' : '') + `<div class="sp-row"><div><div class="sp-name">${esc(f.name)}<span class="sp-tag ${f.kind}">${f.kind === 'rules' ? 'من السيرفر' : 'من الشاشة'}</span></div><div class="sp-note">${esc(f.note)}</div></div><label class="sp-sw"><input type="checkbox" data-k="${f.key}" ${isOn(staged, f.key) ? 'checked' : ''}><i></i></label></div>`).join('');
    featList.querySelectorAll('input[data-k]').forEach(i => i.onchange = () => { staged[i.dataset.k] = i.checked; msg.textContent = ''; const dirty = FEATURES.some(f => isOn(staged, f.key) !== isOn(saved, f.key)); saveBtn.disabled = !dirty; });
  };
  try {
    const s = await getDocFromServer(cfgRef); saved = (s.exists() && s.data().features) || {}; staged = { ...saved }; render();
  } catch (e) { featList.innerHTML = '<div style="padding:12px;color:#b00">ما قدرتش أقرا الإعدادات. (' + esc(e.code || 'error') + ')</div>'; }
  saveBtn.onclick = async () => {
    const changes = FEATURES.filter(f => isOn(staged, f.key) !== isOn(saved, f.key));
    if (!changes.length) return;
    if (!confirm('تأكيد التغيير:\n' + changes.map(f => (isOn(staged, f.key) ? 'تشغيل: ' : 'إيقاف: ') + f.name).join('\n'))) return;
    const features = {}; FEATURES.forEach(f => { features[f.key] = isOn(staged, f.key); });
    saveBtn.disabled = true; msg.textContent = 'جاري الحفظ...';
    try { await setDoc(cfgRef, { features }, { merge: true }); saved = { ...features }; staged = { ...features }; msg.style.color = '#2f6b43'; msg.textContent = 'اتحفظ.'; }
    catch (e) { msg.style.color = '#b00'; msg.textContent = 'اترفض: ' + (e.code || 'error'); saveBtn.disabled = false; }
  };


  // القراءات: عداد قراءات الفايربيز كان في هيدر الشاشات، وطلب يوسف (١٩/١٢) إنه يبقى هنا في اللوحة بس.
  // مفيش قراءة زيادة: الأرقام من الرادار المحلي (window._firestoreRadar) وعداد الجلسة (window.firestoreReadStats).
  function loadReads() {
    const box = document.getElementById('spReadsBox'); if (!box) return;
    const r = window._firestoreRadar || {};
    const session = (window.firestoreReadStats && window.firestoreReadStats.totalDocsRead) || 0;
    box.innerHTML =
      '<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">' +
        '<div style="background:#fdecec;border:1px solid #f3c7c7;border-radius:12px;padding:12px;text-align:center">' +
          '<div style="font-size:12px;font-weight:800;color:#a52020">قراءات فعلية من السيرفر اليوم</div>' +
          '<div id="spReadsTotal" style="font-size:26px;font-weight:900;color:#a52020;margin-top:4px">' + esc(r.totalReads || 0) + '</div>' +
        '</div>' +
        '<div style="background:#e5f0e8;border:1px solid #c3ddcb;border-radius:12px;padding:12px;text-align:center">' +
          '<div style="font-size:12px;font-weight:800;color:#2f6b43">قراءات وفرها الكاش (مجاناً)</div>' +
          '<div id="spReadsSaved" style="font-size:26px;font-weight:900;color:#2f6b43;margin-top:4px">' + esc(r.savedReads || 0) + '</div>' +
        '</div>' +
      '</div>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">' +
        '<button id="spReadsDetail" class="sp-btn">الرادار التفصيلي (الجداول والأجهزة)</button>' +
        '<button id="spReadsClear" class="sp-btn ghost">تفريغ الكاش ومزامنة شاملة</button>' +
        '<button id="spReadsReset" class="sp-btn ghost">تصفير عداد الرادار</button>' +
      '</div>' +
      '<p style="font-size:12px;color:#6b6f7a;margin-top:10px;line-height:1.8">قراءات الجلسة الحالية على الجهاز ده: <b id="spReadsSession">' + esc(session) + '</b> وثيقة. العداد ده مش بيظهر في أي شاشة عمل، ولا بيتبعت لحد.</p>';
    const det = document.getElementById('spReadsDetail');
    if (det) det.onclick = () => {
      try {
        if (typeof window.openFirestoreRadarModal === 'function') window.openFirestoreRadarModal();
        const m = document.getElementById('firestoreRadarModal');
        if (m) m.style.zIndex = '1000001'; /* يطلع فوق اللوحة */
      } catch (e) {}
    };
    const clr = document.getElementById('spReadsClear');
    if (clr) clr.onclick = () => { try { if (typeof window.forceClearFirestoreCacheNow === 'function') window.forceClearFirestoreCacheNow(); } catch (e) {} };
    const rst = document.getElementById('spReadsReset');
    if (rst) rst.onclick = () => { try { if (typeof window.resetFirestoreRadarState === 'function') window.resetFirestoreRadarState(); loadReads(); } catch (e) {} };
  }

  // الاشتراك والأسعار: وثيقة support_billing/main (الأدمن وحساب الصيانة بس). قراءة واحدة عند فتح التبويب، وكتابة واحدة عند الحفظ.
  const billRef = doc(db, 'support_billing', 'main');
  const addMonths = (iso, n) => { const d = new Date(iso + 'T00:00:00Z'); if (isNaN(d)) return ''; const day = d.getUTCDate(); d.setUTCMonth(d.getUTCMonth() + n); if (d.getUTCDate() !== day) d.setUTCDate(0); return d.toISOString().slice(0, 10); };
  // ===== قفل النظام المؤقت =====
  // العلم في settings/companyConfig.systemLock (وثيقة الإعدادات نفسها، من غير أي قراءة زيادة على الموظفين).
  // القفل مؤقت: بيتقفل من هنا وبيتفتح بنفس الزرار، ومفيش أي بيانات بتتمسح.
  async function loadLock() {
    const host = document.getElementById('spLockBox'); if (!host) return;
    let sl = window.__sysLockMod || null;
    if (!sl) {
      try { sl = await import('./system_lock.js?v=' + encodeURIComponent(window.__AQARI_BUILD || '1')); window.__sysLockMod = sl; }
      catch (e) { host.innerHTML = '<div style="padding:12px;color:#b00">ما قدرتش أحمّل وحدة القفل. (' + esc((e && (e.message || e.code)) || 'error') + ')</div>'; return; }
    }
    let st;
    try { st = await sl.readLock(true); }
    catch (e) { st = null; }
    if (!st) { host.innerHTML = '<div style="padding:12px;color:#b00">ما قدرتش أقرا حالة القفل دلوقتي. اقفل التبويب وافتحه تاني.</div>'; return; }
    renderLock(sl, st);
  }

  function renderLock(sl, st) {
    const host = document.getElementById('spLockBox'); if (!host) return;
    host.style.cssText = ''; host.className = 'sp-card';
    const on = !!st.locked;
    host.innerHTML =
      '<div class="sp-grp">قفل النظام مؤقتاً</div>' +
      '<div class="sp-row"><div>' +
        '<div class="sp-name">حالة النظام الآن <span class="sp-tag ' + (on ? 'rules' : 'screen') + '">' + (on ? 'مقفول' : 'مفتوح') + '</span></div>' +
        '<div class="sp-note">' + (on ? 'الموظفين كلهم واقفين على شاشة "النظام مقفول مؤقتاً". الأدمن وحساب الصيانة شغالين عادي.' : 'كل الموظفين بيدخلوا ويشتغلوا عادي.') + '</div>' +
        (on && st.by ? '<div class="sp-note">اتقفل بواسطة ' + esc(st.by) + (st.at ? ' · ' + esc(sl.formatLockTime(st.at)) : '') + '</div>' : '') +
        (on && st.note ? '<div class="sp-note">السبب اللي بيتعرض للموظف: ' + esc(st.note) + '</div>' : '') +
      '</div></div>' +
      '<div class="sp-row"><div><div class="sp-name">سبب القفل (اختياري)</div><div class="sp-note">لو كتبته بيظهر للموظف جوه شاشة القفل.</div></div><input class="sp-in" id="slNote" style="width:250px" value="' + esc(on ? st.note : '') + '" ' + (on ? 'disabled' : '') + '></div>' +
      '<div style="display:flex;align-items:center;gap:10px;margin:14px 0 2px">' +
        '<button id="slBtn" class="sp-btn">' + (on ? 'فتح النظام' : 'قفل النظام مؤقتاً') + '</button>' +
        '<span id="slMsg" style="font-size:13px;color:#6b6f7a"></span>' +
      '</div>' +
      '<p style="font-size:12px;color:#6b6f7a;margin-top:10px;line-height:1.8">القفل مؤقت ومش بيمسح أي حاجة: الموظفين بس اللي بيتقفلوا، والأدمن بيفضل شغال. نفس الزرار بيرجّع كل حاجة زي ما كانت. عشان تتأكد بنفسك: افتح النظام في متصفح تاني بحساب موظف.</p>';
    const btn = document.getElementById('slBtn'), msg = document.getElementById('slMsg');
    btn.onclick = async () => {
      const noteEl = document.getElementById('slNote');
      const note = noteEl ? noteEl.value : '';
      const ask = on ? 'فتح النظام لكل الموظفين تاني؟' : 'هيتقفل النظام على كل الموظفين لحد ما تفتحه من هنا. الأدمن بس اللي هيفضل شغال. تأكيد القفل المؤقت؟';
      if (!confirm(ask)) return;
      btn.disabled = true; msg.style.color = '#6b6f7a'; msg.textContent = 'جاري الحفظ...';
      try {
        const next = await sl.writeLock(!on, note);
        renderLock(sl, next);
        const m2 = document.getElementById('slMsg');
        if (m2) { m2.style.color = '#2f6b43'; m2.textContent = on ? 'اتفتح.' : 'اتقفل.'; }
      } catch (e) { msg.style.color = '#b00'; msg.textContent = 'اترفض: ' + ((e && (e.code || e.message)) || 'error'); btn.disabled = false; }
    };
  }

  async function loadSub() {
    const box2 = document.getElementById('spSubBox'), m2 = document.getElementById('spSubMsg'), btn = document.getElementById('spSubSave');
    let b = {};
    try { const d = await getDocFromServer(billRef); if (d.exists()) b = d.data(); } catch (e) { box2.innerHTML = '<div style="padding:12px;color:#b00">ما قدرتش أقرا الاشتراك. (' + esc(e.code || 'error') + ')</div>'; btn.disabled = true; return; }
    const pr = b.prices || {};
    box2.style.cssText = ''; box2.className = 'sp-card';
    box2.innerHTML = `<div class="sp-grp">الاشتراك</div>
      <div class="sp-row"><div class="sp-name">مدة التجديد (بالشهور)</div><input class="sp-in" id="sbMonths" type="number" min="1" max="120" value="${esc(b.months ?? '')}"></div>
      <div class="sp-row"><div class="sp-name">تاريخ البداية</div><input class="sp-in" id="sbStart" type="date" value="${esc(b.startDate ?? '')}"></div>
      <div class="sp-row"><div class="sp-name">ينتهي في</div><b id="sbEnd" style="color:#1e2a44">${esc(b.endsAt ?? '-')}</b></div>
      <div class="sp-row"><div><div class="sp-name">تنبيه قبل الانتهاء بـ (أيام)</div><div class="sp-note">يظهر للأدمن بس.</div></div><input class="sp-in" id="sbWarn" type="number" min="0" max="365" value="${esc(b.warnDays ?? 7)}"></div>
      <div class="sp-row"><div><div class="sp-name">إيميل الأدمن المسؤول (اختياري)</div><div class="sp-note">لو فاضي التنبيه يظهر لأي أدمن. لو مكتوب يظهر للإيميل ده بس.</div></div><input class="sp-in" id="sbMail" type="email" dir="ltr" style="width:220px" value="${esc(b.noticeEmail ?? '')}"></div>
      <div class="sp-grp">الأسعار (اختياري، فاضية لحد ما تكتبها)</div>
      ${FEATURES.map(f => `<div class="sp-row"><div class="sp-name" style="font-weight:700">${esc(f.name)}</div><input class="sp-in" data-p="${f.key}" type="number" min="0" value="${esc(pr[f.key] ?? '')}"></div>`).join('')}
      <div class="sp-row"><div class="sp-name">إجمالي المميزات الشغالة حاليًا</div><b id="sbTotal" style="color:#1e2a44">-</b></div>`;
    const recalc = () => {
      const st = document.getElementById('sbStart').value, mo = parseInt(document.getElementById('sbMonths').value, 10);
      document.getElementById('sbEnd').textContent = (st && mo > 0) ? addMonths(st, mo) : '-';
      let t = 0, any = false; FEATURES.forEach(f => { const v = document.querySelector('[data-p=' + f.key + ']').value; if (v !== '' && isOn(saved, f.key)) { t += Number(v); any = true; } });
      document.getElementById('sbTotal').textContent = any ? t.toLocaleString('en-US') : '-';
    };
    box2.querySelectorAll('input').forEach(i => i.oninput = recalc); recalc();
    btn.onclick = async () => {
      const st = document.getElementById('sbStart').value, mo = parseInt(document.getElementById('sbMonths').value, 10), wd = parseInt(document.getElementById('sbWarn').value, 10);
      const data = {};
      if (st && mo > 0) { data.startDate = st; data.months = mo; data.endsAt = addMonths(st, mo); }
      data.warnDays = Number.isFinite(wd) && wd >= 0 ? wd : 7;
      const mail = document.getElementById('sbMail').value.trim().toLowerCase(); if (mail) data.noticeEmail = mail;
      const prices = {}; FEATURES.forEach(f => { const v = document.querySelector('[data-p=' + f.key + ']').value; if (v !== '' && Number(v) >= 0) prices[f.key] = Number(v); }); data.prices = prices;
      data.updatedAt = new Date().toISOString();
      if (!confirm('حفظ بيانات الاشتراك والأسعار؟')) return;
      btn.disabled = true; m2.style.color = '#6b6f7a'; m2.textContent = 'جاري الحفظ...';
      try { await setDoc(billRef, data); m2.style.color = '#2f6b43'; m2.textContent = 'اتحفظ.'; }
      catch (e) { m2.style.color = '#b00'; m2.textContent = 'اترفض: ' + (e.code || 'error'); }
      btn.disabled = false;
    };
  }

  function screenName(f) {
    var M = { 'index.html': 'الشاشة الرئيسية (الوحدات والإدارة)', '': 'الشاشة الرئيسية (الوحدات والإدارة)', 'finance.html': 'الإدارة المالية', 'operations.html': 'الأوبريشن', 'broker.html': 'بوابة الوسطاء', 'map.html': 'الخريطة' };
    return M[String(f || '')] || (String(f || '').trim() || 'الشاشة الرئيسية');
  }
  function cairoTime(iso) { var d = new Date(iso); if (isNaN(d)) return String(iso || ''); try { return new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d).replace(',', ''); } catch (e) { return String(iso); } }

  var EX = window.__AQARI_EX || null;
  var _eeUrl = new URL('./error_explain.js', import.meta.url).href + '?v=' + encodeURIComponent(window.__AQARI_BUILD || '1');
  var exReady = EX ? Promise.resolve() : import(_eeUrl).then(function (m) { EX = m; window.__AQARI_EX = m; }).catch(function () { EX = null; });
  var ST_KEY = 'aqari_demo1e387::aqari_err_status_v1';
  function readOv() { try { return JSON.parse(localStorage.getItem(ST_KEY || 'aqari_demo1e387::aqari_err_status_v1') || '{}') || {}; } catch (e) { return {}; } }
  function writeOv(m) { try { localStorage.setItem(ST_KEY || 'aqari_demo1e387::aqari_err_status_v1', JSON.stringify(m)); } catch (e) {} }
  function sharedOf(r, ov) { return (r && (r.status === 'fixed' || r.status === 'new')) ? r.status : ((ov && ov[r.id]) || ''); }
  function isShared(r) { return !!(r && (r.status === 'fixed' || r.status === 'new')); }

  async function loadErrors() {
    const list = document.getElementById('supportList');
    try {
      await exReady;
      /* لو قاموس الشرح لسه ماجاش، بنستناه هنا قبل ما نرسم أي كارت.
         من غير السطر ده الكروت كانت بتترسم بالاحتياطي ("خطأ برمجي، بيتصلح من المطور")
         وعدد التكرار كان بيتحسب بكود الخطأ العريض بدل التصنيف الحقيقي. */
      if (!EX) { for (var _k = 0; _k < 3 && !EX; _k++) { try { EX = await import(_eeUrl + (_k ? '&r=' + _k : '')); window.__AQARI_EX = EX; } catch (e) { EX = null; await new Promise(function (r) { setTimeout(r, 250); }); } } }
      const snap = await getDocsFromServer(query(collection(db, 'tech_errors'), orderBy('at', 'desc'), limit(50)));
      if (snap.empty) { list.innerHTML = '<div style="padding:16px;color:#666">مفيش أخطاء متسجلة.</div>'; return; }
      const rows = snap.docs.map(d => Object.assign({ id: d.id }, d.data()));
      const build = window.__AQARI_BUILD || '';
      let ov = readOv();
      const groupKey = (r) => (EX ? EX.decode(r).cat : String(r.code || '')) + '|' + r.screen;
      const cnt = {}; rows.forEach(r => { const k = groupKey(r); cnt[k] = (cnt[k] || 0) + 1; });

      const render = () => {
        list.innerHTML = '<div style="padding:2px 4px 10px;color:#888;font-size:12px">آخر 50 خطأ. اضغط على أي خطأ تشوف السبب والحل ومين بيصلحه. الوقت بتوقيت القاهرة.</div>' +
          rows.map((r, i) => {
            const e = EX ? EX.explain(r, build, sharedOf(r, ov), isShared(r)) : { label: 'خطأ في الشاشة', happens: 'خطأ برمجي، بيتصلح من المطور.', status: { kind: 'new', text: 'جديد' }, cat: 'UNCLASSIFIED', file: '', line: '', build: '', cause: '', who: '', fix: '' };
            return '<div class="sp-e" data-i="' + i + '">' +
              '<div class="sp-e-top"><span>' + esc(cairoTime(r.at)) + '</span><span class="sp-st ' + esc(e.status.kind) + '">' + esc(e.status.text) + '</span></div>' +
              '<div class="sp-e-lab">' + esc(e.label) + '</div>' +
              '<div class="sp-e-hap">' + esc(e.happens) + '</div>' +
              '<div class="sp-e-meta"><span>' + esc(screenName(EX ? EX.screenOfRow(r) : r.screen)) + '</span><span>اتكرر ' + cnt[groupKey(r)] + ' مرة</span></div>' +
              '</div>';
          }).join('');
        list.querySelectorAll('.sp-e').forEach(card => card.addEventListener('click', (ev) => {
          if (ev.target.closest('.sp-acts') || ev.target.closest('.sp-tech')) return;
          const open = card.querySelector('.sp-det2');
          if (open) { open.remove(); return; }
          list.querySelectorAll('.sp-det2').forEach(x => x.remove());
          const i = Number(card.dataset.i), r = rows[i];
          const e = EX ? EX.explain(r, build, sharedOf(r, ov), isShared(r)) : { label: 'خطأ', happens: 'خطأ برمجي.', status: { kind: 'new', text: 'جديد' }, cat: 'UNCLASSIFIED', file: '', line: '', build: '', cause: 'غير معروف', who: 'المطور', fix: 'حدّث الصفحة وبلّغ الدعم.' };
          const det = document.createElement('div');
          det.className = 'sp-det2';
          const cur = sharedOf(r, ov);
          det.innerHTML =
            '<div><b>اللي الموظف شافه:</b> ' + esc(e.happens) + '</div>' +
            '<div><b>السبب:</b> ' + esc(e.cause) + '</div>' +
            '<div><b>مين بيصلحه:</b> ' + esc(e.who) + '</div>' +
            '<div><b>الحل:</b> ' + esc(e.fix) + '</div>' +
            (e.status.note ? '<div><b>ملاحظة:</b> ' + esc(e.status.note) + '</div>' : '') +
            '<div class="sp-acts">الحالة:' +
              '<button data-s="fixed" class="' + (cur === 'fixed' ? 'on' : '') + '">اتصلح</button>' +
              '<button data-s="new" class="' + (cur === 'new' ? 'on' : '') + '">لسه جديد</button>' +
              (window.currentUserRole === 'admin' ? '<button data-del="1" style="margin-inline-start:auto;background:#fff;border:1px solid #e0b4b4;color:#a33">حذف السجل</button>' : '') +
              '<span class="sp-hint">' + (r.__warn ? 'السيرفر رفض الحفظ، فالحالة اتحفظت على الجهاز ده بس.' : 'الحالة بتتحفظ في السجل وبتظهر لأي حد يفتحه.') + '</span>' +
            '</div>' +
            '<details class="sp-tech"><summary>تفاصيل فنية</summary>' +
              '<div>' + esc((e.file || 'ملف غير معروف') + (e.line ? ':' + e.line : '') + ' · ' + e.cat + ' · إصدار ' + (e.build || r.version || '؟')) + '</div>' +
              '<div>سجل رقم ' + esc(r.id) + '</div>' +
            '</details>';
          det.querySelectorAll('.sp-acts button').forEach(b => b.addEventListener('click', async (ev2) => {
            ev2.stopPropagation();
            if (b.dataset.del) {
              if (!confirm('حذف سجل الخطأ ده نهائياً من السجل؟')) return;
              b.disabled = true;
              try {
                await deleteDoc(doc(db, 'tech_errors', r.id));
                const ix = rows.findIndex(x => x.id === r.id);
                if (ix >= 0) rows.splice(ix, 1);
                render();
              } catch (err) {
                b.disabled = false;
                alert('ما قدرتش أحذف السجل: ' + ((err && (err.code || err.message)) || 'خطأ غير معروف'));
              }
              return;
            }
            const s2 = b.dataset.s;
            if (cur === s2) return;
            b.disabled = true;
            try {
              await updateDoc(doc(db, 'tech_errors', r.id), { status: s2 });
              r.status = s2;
              ov = readOv(); delete ov[r.id]; writeOv(ov);
            } catch (err) {
              r.__warn = true;
              ov = readOv(); ov[r.id] = s2; writeOv(ov);
            }
            render();
            const again = list.querySelector('.sp-e[data-i="' + i + '"]');
            if (again) again.click();
          }));
          card.after(det);
        }));
      };
      render();
    } catch (e) {
      const why = (e && (e.code || e.message)) ? String(e.code || '') + ' ' + String(e.message || '') : String(e);
      const where = (e && e.stack) ? String(e.stack).split('\n')[1] || '' : '';
      list.innerHTML = '<div style="padding:16px;color:#b00">ما قدرتش أقرا السجل. (' + esc(why.trim()) + ')' + (where ? '<div style="font-size:11px;color:#888;margin-top:6px">' + esc(where.trim().slice(0, 120)) + '</div>' : '') + '</div>';
    }
  }

};
