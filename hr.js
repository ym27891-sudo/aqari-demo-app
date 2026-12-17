import { db, auth } from './firebase-config.js';
import { collection, getDocs, getDoc, doc, setDoc, addDoc, updateDoc, deleteDoc, query, where, writeBatch, runTransaction, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";

/* ---------- helpers ---------- */
const $ = (s, r) => (r || document).querySelector(s);
const esc = (v) => String(v === null || v === undefined ? '' : v).replace(/[&<>"'`]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '`': '&#96;' }[c]));
const pad = (n) => String(n).padStart(2, '0');
const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const ymd = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const parseYmd = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; };
const fmtDate = (s) => { const d = parseYmd(s); return d ? pad(d.getDate()) + ' ' + MONTHS[d.getMonth()] + ' ' + d.getFullYear() : '-'; };
const todayStr = () => ymd(new Date());
const monthOf = (s) => s.slice(0, 7);
const monthRange = (ym) => { const [y, m] = ym.split('-').map(Number); const last = new Date(y, m, 0).getDate(); return [ym + '-01', ym + '-' + pad(last)]; };
const toMin = (t) => { const m = /^(\d{1,2}):(\d{2})/.exec(t || ''); return m ? (+m[1]) * 60 + (+m[2]) : null; };
const normCode = (c) => { const s = String(c === null || c === undefined ? '' : c).trim(); return /^\d+$/.test(s) ? String(Number(s)) : s; };
const num = (v) => '<span class="num">' + esc(v) + '</span>';
/* مكتبة الإكسل بتتحمل عند الحاجة بس (زر التصدير أو قراءة ملف الاستيراد).
   قبل كده كانت سكريبت عادي في الهيد، وأي تعطيل من الـ CDN كان بيوقف الصفحة كلها قبل ما تترسم. */
var XLSX_URL = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';
var XLSX_SRI = 'sha384-vtjasyidUo0kW94K5MXDXntzOJpQgBKXmE7e2Ga4LG0skTTLeBi97eFAXsqewJjw';
var xlsxPromise = null;
function loadXLSX() {
  if (window.XLSX) return Promise.resolve(window.XLSX);
  if (xlsxPromise) return xlsxPromise;
  xlsxPromise = new Promise(function (resolve, reject) {
    var s = document.createElement('script');
    s.src = XLSX_URL; s.integrity = XLSX_SRI; s.crossOrigin = 'anonymous';
    s.onload = function () { if (window.XLSX) resolve(window.XLSX); else { xlsxPromise = null; reject(new Error('XLSX_EMPTY')); } };
    s.onerror = function () { xlsxPromise = null; reject(new Error('XLSX_LOAD')); };
    document.head.appendChild(s);
  });
  return xlsxPromise;
}
function toast(msg, err) { const t = document.createElement('div'); t.className = 'toast' + (err ? ' err' : ''); t.textContent = msg; document.body.appendChild(t); setTimeout(() => t.remove(), 3500); }

/* ---------- state ---------- */
const S = {
  tab: 'emp', isAdmin: false, canHR: false, user: null,
  emps: [], leaves: [], unknown: [], settings: { grace: 0, weekend: [5] },
  att: {}, attMonths: {}, // att: id -> record ; attMonths: ym -> true
  q: '', statusFilter: 'all', shown: 10,
  attDate: todayStr(), lvFilter: 'all', payMonth: monthOf(todayStr()), lastImport: null, pending: null
};
const STATUS = { active: ['نشط', 'b-green'], leave: ['في إجازة', 'b-amber'], suspended: ['موقوف', 'b-red'] };
const LTYPE = { annual: 'سنوي', sick: 'مرضي', unpaid: 'بدون أجر' };
const LSTAT = { pending: ['بانتظار التيم ليدر', 'b-amber'], leader_approved: ['بانتظار الموارد البشرية', 'b-blue'], approved: ['معتمدة', 'b-green'], rejected: ['مرفوضة', 'b-red'], cancelled: ['ملغاة', 'b-gray'] };
const lstat = (k) => LSTAT[k] || ['قيد المراجعة', 'b-amber'];

/* ---------- access ---------- */
async function resolveAccess(user) {
  const u = await getDoc(doc(db, 'users', user.uid));
  const rawRole = u.exists() ? (u.data().role || 'pending') : 'pending';
  const norm = String(rawRole).trim().toLowerCase();
  S.isAdmin = norm === 'admin' || (user.email || '').toLowerCase() === 'ym27891@gmail.com';
  let perms = {};
  if (!S.isAdmin && !['customer', 'client', 'blocked', 'pending'].includes(norm)) {
    const rs = await getDocs(query(collection(db, 'roles'), where('name', '==', rawRole)));
    if (!rs.empty) perms = rs.docs[0].data().perms || {};
  }
  S.canHR = S.isAdmin || !!perms.canManageHR;
  S.userName = u.exists() ? String(u.data().name || '') : '';
  S.roleName = rawRole;
}

/* ---------- data ---------- */
async function loadCore() {
  const [e, l, un, st] = await Promise.all([
    getDocs(collection(db, 'hr_employees')), getDocs(collection(db, 'hr_leaves')),
    getDocs(collection(db, 'hr_unknown_codes')), getDoc(doc(db, 'hr_settings', 'main'))
  ]);
  S.emps = e.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => String(a.name).localeCompare(String(b.name), 'ar'));
  S.leaves = l.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => String(b.from).localeCompare(String(a.from)));
  S.unknown = un.docs.map((d) => ({ id: d.id, ...d.data() }));
  if (st.exists()) { const s = st.data(); S.settings = { grace: Number(s.grace) || 0, weekend: Array.isArray(s.weekend) ? s.weekend : [5] }; }
}
async function loadAttRange(from, to) {
  const snap = await getDocs(query(collection(db, 'hr_attendance'), where('date', '>=', from), where('date', '<=', to)));
  const out = {};
  snap.docs.forEach((d) => { out[d.id] = { id: d.id, ...d.data() }; });
  return out;
}
async function ensureMonth(ym) {
  if (S.attMonths[ym]) return;
  const [a, b] = monthRange(ym);
  const r = await loadAttRange(a, b);
  Object.assign(S.att, r);
  S.attMonths[ym] = true;
}
const empById = (id) => S.emps.find((e) => e.id === id);
const isWeekend = (s) => { const d = parseYmd(s); return !!d && S.settings.weekend.includes(d.getDay()); };
function workingDays(from, to) {
  const a = parseYmd(from), b = parseYmd(to); if (!a || !b || b < a) return 0;
  let n = 0; for (let d = new Date(a); d <= b; d.setDate(d.getDate() + 1)) { if (!S.settings.weekend.includes(d.getDay())) n++; }
  return n;
}
const approvedLeaveOn = (empId, date) => S.leaves.find((l) => l.empId === empId && l.status === 'approved' && l.from <= date && l.to >= date);
function effStatus(e) { if (e.status === 'active' && approvedLeaveOn(e.id, todayStr())) return 'leave'; return e.status || 'active'; }
const badge = (key) => { const x = STATUS[key] || STATUS.active; return '<span class="badge ' + x[1] + '">' + x[0] + '</span>'; };

/* ---------- modal ---------- */
function openModal(html, wide) {
  closeModal();
  const ov = document.createElement('div'); ov.className = 'ov'; ov.id = 'ov';
  ov.innerHTML = '<div class="modal' + (wide ? ' wide' : '') + '">' + html + '</div>';
  ov.addEventListener('mousedown', (e) => { if (e.target === ov) closeModal(); });
  $('#mroot').appendChild(ov);
  return ov;
}
function closeModal() { const o = $('#ov'); if (o) o.remove(); }
window.hrClose = closeModal;

/* ---------- render ---------- */
function setAct() {
  const b = $('#mainAct');
  const m = { emp: ['إضافة موظف', 'إضافة موظف جديد لملف الموظفين'], att: ['استيراد من جهاز البصمة', 'رفع ملف CSV أو Excel مُصدَّر من جهاز البصمة وتسجيل الحضور منه'], lv: ['إضافة طلب إجازة', 'تسجيل طلب إجازة لموظف'], pay: null }[S.tab];
  if (!m) { b.style.display = 'none'; return; }
  b.style.display = ''; b.textContent = m[0]; b.title = m[1];
}
function render() {
  document.querySelectorAll('#tabs .pill').forEach((p) => p.classList.toggle('on', p.dataset.tab === S.tab));
  setAct();
  const v = $('#view');
  if (S.tab === 'emp') v.innerHTML = viewEmp();
  else if (S.tab === 'att') v.innerHTML = viewAtt();
  else if (S.tab === 'lv') v.innerHTML = viewLv();
  else v.innerHTML = viewPay();
}

function strip() {
  const t = todayStr();
  const present = S.emps.filter((e) => { const r = S.att[e.id + '_' + t]; return r && r.checkIn; }).length;
  const onLeave = S.emps.filter((e) => effStatus(e) === 'leave').length;
  const soon = new Date(); soon.setDate(soon.getDate() + 30); const soonS = ymd(soon);
  const ending = S.emps.filter((e) => e.contractEnd && e.contractEnd >= t && e.contractEnd <= soonS && e.status !== 'suspended').length;
  return '<div class="card strip">'
    + '<div class="cell" title="عدد الموظفين المسجلين في الملف"><span class="lbl">عدد الموظفين</span><span class="val">' + num(S.emps.length) + '</span></div>'
    + '<div class="cell" title="موظفين ليهم بصمة حضور النهاردة"><span class="lbl">حاضر اليوم</span><span class="val">' + num(present) + '</span></div>'
    + '<div class="cell" title="موظفين حالتهم في إجازة أو عندهم إجازة معتمدة تغطي النهاردة"><span class="lbl">في إجازة</span><span class="val">' + num(onLeave) + '</span></div>'
    + '<div class="cell" title="عقود تنتهي خلال 30 يوم (من تاريخ انتهاء العقد في ملف الموظف)"><span class="lbl">عقود قربت تخلص</span><span class="val' + (ending ? ' warn' : '') + '">' + num(ending) + '</span></div></div>';
}
const searchIcon = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#8A949E" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>';

function filteredEmps() {
  const q = S.q.trim().toLowerCase();
  return S.emps.filter((e) => {
    if (S.statusFilter !== 'all' && effStatus(e) !== S.statusFilter) return false;
    if (!q) return true;
    return [e.name, e.phone, e.department, e.jobTitle].some((x) => String(x || '').toLowerCase().includes(q));
  });
}
function viewEmp() {
  const list = filteredEmps();
  const shown = list.slice(0, S.shown);
  const pills = [['all', 'الكل'], ['active', 'نشط'], ['leave', 'في إجازة'], ['suspended', 'موقوف']]
    .map(([k, l]) => '<button class="pill sm' + (S.statusFilter === k ? ' on' : '') + '" onclick="hrSetStatus(\'' + k + '\')" title="عرض ' + l + ' فقط">' + l + '</button>').join('');
  const rows = shown.map((e) => '<tr><td class="name">' + esc(e.name) + '</td><td>' + esc(e.jobTitle) + '</td><td>' + esc(e.department) + '</td><td>' + num(e.phone || '') + '</td><td>' + fmtDate(e.hireDate) + '</td><td>' + badge(effStatus(e)) + '</td>'
    + '<td><button class="pill sm" onclick="hrFile(\'' + e.id + '\')" title="فتح ملف الموظف: بياناته ورصيده وحضوره وإجازاته">ملف</button> <button class="pill sm" onclick="hrEditEmp(\'' + e.id + '\')" title="تعديل بيانات الموظف">تعديل</button></td></tr>').join('');
  return strip()
    + '<div class="filters"><div class="search">' + searchIcon + '<input id="q" placeholder="ابحث بالاسم أو رقم الموبايل أو القسم..." value="' + esc(S.q) + '" oninput="hrSearch(this.value)"></div>' + pills
    + '<button class="pill sm green" onclick="hrExport()" title="تنزيل الجدول الحالي كملف Excel">شيت Excel</button><button class="pill sm" onclick="window.print()" title="طباعة الجدول">طباعة</button></div>'
    + '<div class="card"><div class="tbl-wrap"><table class="t"><thead><tr><th>الاسم</th><th>الوظيفة</th><th>القسم</th><th>رقم الموبايل</th><th>تاريخ التعيين</th><th>الحالة</th><th>إجراءات</th></tr></thead><tbody>'
    + (rows || '<tr><td colspan="7" class="empty">لا يوجد موظفين مطابقين</td></tr>') + '</tbody></table></div>'
    + '<div class="tfoot"><span>عرض ' + num(shown.length) + ' من ' + num(list.length) + ' موظف</span>'
    + (list.length > shown.length ? '<button class="pill sm" onclick="hrMore()" title="عرض 10 موظفين إضافيين">عرض المزيد</button>' : '') + '</div></div>';
}
window.hrSearch = (v) => { S.q = v; S.shown = 10; const pos = v.length; render(); const i = $('#q'); if (i) { i.focus(); i.setSelectionRange(pos, pos); } };
window.hrSetStatus = (k) => { S.statusFilter = k; S.shown = 10; render(); };
window.hrMore = () => { S.shown += 10; render(); };
window.hrExport = async () => {
  try { await loadXLSX(); } catch (e) { return toast('تعذر تحميل مكتبة الإكسل. اتأكد من النت وحاول تاني.', true); }
  const rows = filteredEmps().map((e) => ({ 'الاسم': e.name, 'الوظيفة': e.jobTitle || '', 'القسم': e.department || '', 'رقم الموبايل': e.phone || '', 'تاريخ التعيين': e.hireDate || '', 'كود البصمة': e.fpCode || '', 'الحالة': (STATUS[effStatus(e)] || ['نشط'])[0], 'رصيد الإجازات السنوي': e.annualBalance ?? 0, 'تاريخ انتهاء العقد': e.contractEnd || '', 'بداية الدوام': shiftOf(e).start, 'نهاية الدوام': shiftOf(e).end }));
  const ws = XLSX.utils.json_to_sheet(rows); const wb = XLSX.utils.book_new(); ws['!rtl'] = true; wb.Workbook = { Views: [{ RTL: true }] };
  XLSX.utils.book_append_sheet(wb, ws, 'الموظفين'); XLSX.writeFile(wb, 'الموظفين_' + todayStr() + '.xlsx');
};

/* ---------- employee form ---------- */
function empForm(e) {
  const x = e || {};
  const opt = (k, l) => '<option value="' + k + '"' + ((x.status || 'active') === k ? ' selected' : '') + '>' + l + '</option>';
  return '<h2><span>' + (e ? 'تعديل بيانات الموظف' : 'إضافة موظف') + '</span><button class="pill sm" onclick="hrClose()">إغلاق</button></h2>'
    + '<div class="grid2">'
    + '<div class="fld"><label>الاسم</label><input id="f_name" value="' + esc(x.name) + '"></div>'
    + '<div class="fld"><label>الوظيفة</label><input id="f_job" value="' + esc(x.jobTitle) + '"></div>'
    + '<div class="fld"><label>القسم</label><input id="f_dep" value="' + esc(x.department) + '"></div>'
    + '<div class="fld"><label>رقم الموبايل</label><input id="f_phone" dir="ltr" value="' + esc(x.phone) + '"></div>'
    + '<div class="fld"><label>تاريخ التعيين</label><input id="f_hire" type="date" value="' + esc(x.hireDate) + '"></div>'
    + '<div class="fld"><label>كود البصمة</label><input id="f_fp" dir="ltr" value="' + esc(x.fpCode) + '"><span class="hint">نفس رقم الموظف على جهاز البصمة. بيربط ملف الجهاز بالموظف.</span></div>'
    + '<div class="fld"><label>الحالة</label><select id="f_status">' + opt('active', 'نشط') + opt('leave', 'في إجازة') + opt('suspended', 'موقوف') + '</select></div>'
    + '<div class="fld"><label>التيم ليدر</label><select id="f_tl">' + tlOptions(x) + '</select><span class="hint">الموظف ده بيعتمد إجازات الموظف من شاشة «إجازاتي» قبل ما تروح للموارد البشرية.</span></div>'
    + '<div class="fld"><label>رصيد الإجازات السنوي (أيام)</label><input id="f_bal" type="number" min="0" step="0.5" value="' + esc(x.annualBalance ?? 21) + '"></div>'
    + '<div class="fld"><label>تاريخ انتهاء العقد (اختياري)</label><input id="f_end" type="date" value="' + esc(x.contractEnd) + '"></div>'
    + '<div class="fld"><label>بداية الدوام</label><input id="f_sin" type="time" value="' + esc(x.shiftStart || DEF_IN) + '"></div>'
    + '<div class="fld"><label>نهاية الدوام</label><input id="f_sout" type="time" value="' + esc(x.shiftEnd || DEF_OUT) + '"></div></div>'
    + '<div style="display:flex;gap:8px;margin-bottom:6px"><button type="button" class="pill sm" onclick="hrPreset(\'11:00\',\'19:00\')" title="دوام من 11 الصبح لـ 7 المغرب"><span>من <span class="num">11:00</span> إلى <span class="num">19:00</span></span></button><button type="button" class="pill sm" onclick="hrPreset(\'12:00\',\'20:00\')" title="دوام من 12 الضهر لـ 8 بالليل"><span>من <span class="num">12:00</span> إلى <span class="num">20:00</span></span></button></div>'
    + '<div class="mfoot"><button class="pill primary" onclick="hrSaveEmp(\'' + (e ? e.id : '') + '\')">حفظ</button>'
    + (e ? '<button class="pill danger" onclick="hrDelEmp(\'' + e.id + '\')" title="حذف الموظف مع حضوره وإجازاته نهائيًا">حذف الموظف</button>' : '') + '</div>';
}
/* التيم ليدر: حقل على ملف الموظف نفسه (teamLeaderId = رقم ملف الموظف اللي بيوافق + teamLeaderName للعرض).
   لو الموظف مالوش تيم ليدر، طلب الإجازة بيروح للموارد البشرية على طول. */
function tlOptions(x) {
  const cur = (x && x.teamLeaderId) || '', own = (x && x.id) || '';
  const rows = S.emps.filter((y) => y.id !== own).map((y) => '<option value="' + y.id + '"' + (cur === y.id ? ' selected' : '') + '>' + esc(y.name) + (y.jobTitle ? ' — ' + esc(y.jobTitle) : '') + '</option>').join('');
  const missing = cur && !S.emps.some((y) => y.id === cur) ? '<option value="' + cur + '" selected>' + esc((x && x.teamLeaderName) || 'تيم ليدر محذوف') + '</option>' : '';
  return '<option value=""' + (cur ? '' : ' selected') + '>بدون تيم ليدر (الطلب يروح للموارد البشرية على طول)</option>' + missing + rows;
}
function addEmp() { openModal(empForm(null)); }
window.hrPreset = (a, b) => { $('#f_sin').value = a; $('#f_sout').value = b; };
window.hrEditEmp = (id) => { const e = empById(id); if (e) openModal(empForm(e)); };
window.hrSaveEmp = async (id) => {
  const g = (i) => ($('#' + i).value || '').trim();
  const name = g('f_name'); if (!name) return toast('اكتب اسم الموظف', true);
  const fp = g('f_fp');
  if (fp && S.emps.some((e) => e.id !== id && normCode(e.fpCode) === normCode(fp))) return toast('كود البصمة ده مستخدم لموظف تاني', true);
  const bal = Number(g('f_bal')); if (isNaN(bal) || bal < 0) return toast('رصيد الإجازات لازم يكون رقم', true);
  const tlId = g('f_tl'); const tl = tlId ? empById(tlId) : null;
  const data = { name, jobTitle: g('f_job'), department: g('f_dep'), phone: g('f_phone'), hireDate: g('f_hire'), fpCode: fp, status: g('f_status'), annualBalance: bal, contractEnd: g('f_end'), shiftStart: g('f_sin') || DEF_IN, shiftEnd: g('f_sout') || DEF_OUT, teamLeaderId: tlId || '', teamLeaderName: tl ? String(tl.name || '') : '', updatedAt: serverTimestamp() };
  try {
    if (id) { await updateDoc(doc(db, 'hr_employees', id), data); Object.assign(empById(id), data, { updatedAt: null }); }
    else { data.createdAt = serverTimestamp(); const r = await addDoc(collection(db, 'hr_employees'), data); S.emps.push({ id: r.id, ...data }); S.emps.sort((a, b) => String(a.name).localeCompare(String(b.name), 'ar')); }
    closeModal(); render(); toast('تم الحفظ');
  } catch (e) { toast('الحفظ اترفض: ' + (e.code || e.message), true); }
};
/* سجل الحذف: شاشة HR صفحة مستقلة مش بتحمل features.js، فـ window.addLog مش موجود فيها.
   بنكتب في نفس مكان سجل النظام (notifications/slot_N بنفس الشكل) عشان الحدث يبان في جرس الإشعارات
   ومعاه اسم اللي عمله ورتبته والوقت. لو الكتابة نفسها فشلت مش بنمنع الحذف. */
async function logHR(msg) {
  try {
    var who = S.userName || (S.user && S.user.email) || '';
    var slot = Math.floor(Date.now() / 1000) % 10;
    await setDoc(doc(db, 'notifications', 'slot_' + slot), {
      message: msg,
      target: 'all',
      actor: who,
      actorRole: S.isAdmin ? 'admin' : (S.roleName || ''),
      createdAtIso: new Date().toISOString(),
      time: serverTimestamp()
    });
  } catch (err) { console.error('hr log', err); }
}
window.hrDelEmp = async (id) => {
  const e = empById(id); if (!e) return;
  if (!confirm('حذف ' + e.name + ' نهائيًا مع كل حضوره وإجازاته؟ مفيش رجوع.')) return;
  try {
    const [a, l] = await Promise.all([getDocs(query(collection(db, 'hr_attendance'), where('empId', '==', id))), getDocs(query(collection(db, 'hr_leaves'), where('empId', '==', id)))]);
    const refs = [...a.docs, ...l.docs].map((d) => d.ref); refs.push(doc(db, 'hr_employees', id));
    for (let i = 0; i < refs.length; i += 400) { const b = writeBatch(db); refs.slice(i, i + 400).forEach((r) => b.delete(r)); await b.commit(); }
    S.emps = S.emps.filter((x) => x.id !== id); S.leaves = S.leaves.filter((x) => x.empId !== id);
    Object.keys(S.att).forEach((k) => { if (S.att[k].empId === id) delete S.att[k]; });
    await logHR('حذف موظف من الموارد البشرية: ' + e.name + ' (كود البصمة: ' + (e.fpCode || '-') + ')');
    closeModal(); render(); toast('تم الحذف');
  } catch (er) { toast('الحذف اترفض: ' + (er.code || er.message), true); }
};
window.hrFile = async (id) => {
  const e = empById(id); if (!e) return;
  const ym = monthOf(todayStr()); await ensureMonth(ym);
  const sm = monthSummary(e, ym);
  const lv = S.leaves.filter((l) => l.empId === id).slice(0, 8).map((l) => '<tr><td>' + LTYPE[l.type] + '</td><td>' + fmtDate(l.from) + '</td><td>' + fmtDate(l.to) + '</td><td>' + num(l.days) + '</td><td><span class="badge ' + lstat(l.status)[1] + '">' + lstat(l.status)[0] + '</span></td></tr>').join('');
  openModal('<h2><span>' + esc(e.name) + '</span><button class="pill sm" onclick="hrClose()">إغلاق</button></h2>'
    + '<div class="kv"><div><span>الوظيفة</span><b style="font-size:14px">' + esc(e.jobTitle || '-') + '</b></div><div><span>القسم</span><b style="font-size:14px">' + esc(e.department || '-') + '</b></div><div><span>رقم الموبايل</span><b style="font-size:14px">' + num(e.phone || '-') + '</b></div><div><span>تاريخ التعيين</span><b style="font-size:14px">' + fmtDate(e.hireDate) + '</b></div><div><span>كود البصمة</span><b style="font-size:14px">' + num(e.fpCode || '-') + '</b></div><div><span>الحالة</span><b style="font-size:14px">' + badge(effStatus(e)) + '</b></div><div><span>الدوام</span><b style="font-size:14px">' + shiftCell(e) + '</b></div></div>'
    + '<div class="kv"><div><span>رصيد الإجازات السنوي</span><b>' + num(e.annualBalance ?? 0) + '</b></div><div><span>أيام الحضور هذا الشهر</span><b>' + num(sm.present) + '</b></div><div><span>أيام التأخير</span><b>' + num(sm.lateDays) + '</b></div><div><span>دقائق التأخير</span><b>' + num(sm.lateMin) + '</b></div><div><span>دقائق الإضافي</span><b>' + num(sm.otMin) + '</b></div></div>'
    + '<div class="card" style="margin-top:8px"><table class="t"><thead><tr><th>النوع</th><th>من</th><th>إلى</th><th>أيام</th><th>الحالة</th></tr></thead><tbody>' + (lv || '<tr><td colspan="5" class="empty">مفيش إجازات</td></tr>') + '</tbody></table></div>', true);
};

/* ---------- attendance ---------- */
const DEF_IN = '11:00', DEF_OUT = '19:00';
const shiftOf = (e) => ({ start: (e && e.shiftStart) || DEF_IN, end: (e && e.shiftEnd) || DEF_OUT, dflt: !(e && e.shiftStart && e.shiftEnd) });
function calcDay(inT, outT, e) {
  const sh = shiftOf(e), s = toMin(sh.start), en = toMin(sh.end), g = Number(S.settings.grace) || 0;
  let late = inT && toMin(inT) !== null ? Math.max(0, toMin(inT) - s) : 0; if (late <= g) late = 0;
  const ot = outT && toMin(outT) !== null ? Math.max(0, toMin(outT) - en) : 0;
  return { lateMin: late, overtimeMin: ot, dayStatus: late > 0 ? 'late' : 'present' };
}
const DSTAT = { present: ['حاضر', 'b-green'], late: ['متأخر', 'b-amber'], absent: ['غائب', 'b-red'], leave: ['إجازة', 'b-amber'] };
function shiftCell(e) { const x = shiftOf(e); return 'من ' + num(x.start) + ' إلى ' + num(x.end) + (x.dflt ? ' <span style="font-size:11px;color:var(--mute)">(افتراضي)</span>' : ''); }
function viewAtt() {
  const d = S.attDate;
  const ym = monthOf(d);
  const loaded = !!S.attMonths[ym];
  const dayHasData = S.emps.some((e) => S.att[e.id + '_' + d]);
  const rows = S.emps.filter((e) => e.status !== 'suspended' || S.att[e.id + '_' + d]).map((e) => {
    const r = S.att[e.id + '_' + d];
    let st;
    if (r) { const x = DSTAT[r.dayStatus] || DSTAT.present; st = '<span class="badge ' + x[1] + '">' + x[0] + (r.manual ? ' (يدوي)' : '') + '</span>'; }
    else if (approvedLeaveOn(e.id, d)) st = '<span class="badge b-amber">في إجازة</span>';
    else if (isWeekend(d)) st = '<span class="badge b-gray">راحة أسبوعية</span>';
    else if (!dayHasData) st = '<span class="badge b-gray">لم يُستورد</span>';
    else st = '<span class="badge b-red">لا توجد بصمة</span>';
    return '<tr><td class="name">' + esc(e.name) + '</td><td>' + esc(e.department) + '</td><td>' + shiftCell(e) + '</td><td>' + num(r && r.checkIn || '-') + '</td><td>' + num(r && r.checkOut || '-') + '</td><td>' + num(r ? r.lateMin : '-') + '</td><td>' + num(r ? r.overtimeMin : '-') + '</td><td>' + st + '</td><td><button class="pill sm" onclick="hrEditDay(\'' + e.id + '\')" title="تصحيح حضور اليوم ده يدويًا">تعديل</button></td></tr>';
  }).join('');
  const unk = S.unknown.length ? '<div class="card panel"><h3 title="أكواد ظهرت في ملف البصمة ومش مربوطة بأي موظف. ضيف الكود في ملف الموظف وأعد الاستيراد.">غير معروف (' + S.unknown.length + ')</h3><table class="t"><thead><tr><th>الكود</th><th>الاسم في الملف</th><th>أيام</th><th>آخر ملف</th><th></th></tr></thead><tbody>'
    + S.unknown.map((u) => '<tr><td>' + num(u.code) + '</td><td>' + esc(u.name || '-') + '</td><td>' + num(u.days || 0) + '</td><td>' + esc(u.lastFile || '') + '</td><td><button class="pill sm" onclick="hrDropUnknown(\'' + esc(u.id) + '\')" title="شيل الكود من القائمة (هيظهر تاني لو اتكرر في ملف جديد)">حذف من القائمة</button></td></tr>').join('') + '</tbody></table></div>' : '';
  const li = S.lastImport ? '<div class="res">' + S.lastImport + '</div>' : '';
  const pend = S.pending ? pendingHtml() : '';
  return strip() + li + pend
    + '<div class="filters"><span style="font-weight:700;font-size:13px">اليوم:</span><input type="date" id="attd" value="' + d + '" onchange="hrAttDate(this.value)" style="background:var(--field);border:1px solid var(--line);border-radius:12px;padding:7px 10px" title="اختر اليوم لعرض حضوره">'
    + '<span style="color:var(--mute);font-weight:600;font-size:12px">' + DAYS[parseYmd(d).getDay()] + '</span>'
    + '<button class="pill sm" onclick="hrSettings()" style="margin-inline-start:auto" title="أيام الراحة الأسبوعية ودقائق السماح المستخدمة في حساب التأخير">إعدادات الدوام</button></div>'
    + (loaded ? '' : '<div class="empty">جاري التحميل...</div>')
    + '<div class="card"><div class="tbl-wrap"><table class="t"><thead><tr><th>الموظف</th><th>القسم</th><th>الدوام</th><th>حضور</th><th>انصراف</th><th>تأخير (د)</th><th>إضافي (د)</th><th>حالة اليوم</th><th>إجراءات</th></tr></thead><tbody>' + (rows || '<tr><td colspan="9" class="empty">مفيش موظفين</td></tr>') + '</tbody></table></div>'
    + '<div class="tfoot"><span>التأخير والإضافي بيتحسبوا على دوام كل موظف' + (S.settings.grace ? ' (سماح ' + S.settings.grace + ' دقيقة)' : '') + '. اللي مالوش دوام محدد بيتحسب على 11:00 إلى 19:00.</span><span>الجهاز هو مصدر الحضور. الشاشة للمراجعة والتصحيح.</span></div></div>' + unk;
}
window.hrAttDate = async (v) => { if (!parseYmd(v)) return; S.attDate = v; render(); await ensureMonth(monthOf(v)); render(); };
window.hrDropUnknown = async (id) => { try { await deleteDoc(doc(db, 'hr_unknown_codes', id)); S.unknown = S.unknown.filter((u) => u.id !== id); render(); } catch (e) { toast('اترفض: ' + (e.code || e.message), true); } };
window.hrSettings = () => {
  const wk = (i) => '<label style="margin-inline-end:10px;font-weight:700"><input type="checkbox" class="wk" value="' + i + '"' + (S.settings.weekend.includes(i) ? ' checked' : '') + '> ' + DAYS[i] + '</label>';
  openModal('<h2><span>إعدادات الدوام</span><button class="pill sm" onclick="hrClose()">إغلاق</button></h2><div class="fld"><label>أيام الراحة الأسبوعية (مش بتتحسب في أيام الإجازة)</label><div>' + [6, 0, 1, 2, 3, 4, 5].map(wk).join('') + '</div></div><div class="fld"><label>دقائق السماح للتأخير</label><input id="s_grace" type="number" min="0" step="1" value="' + (S.settings.grace || 0) + '"><span class="hint">الحضور خلال دقائق السماح مش بيتحسب تأخير.</span></div><div class="hint" style="font-size:12px;color:var(--mute);font-weight:600">مواعيد الدوام بتتحدد لكل موظف في ملفه. التغيير بيأثر على الاستيرادات الجاية، مش على الأيام المسجلة.</div><div class="mfoot"><button class="pill primary" onclick="hrSaveSettings()">حفظ</button></div>');
};
window.hrSaveSettings = async () => {
  const s = { grace: Math.max(0, Number($('#s_grace').value) || 0), weekend: [...document.querySelectorAll('.wk:checked')].map((c) => Number(c.value)) };
  try { await setDoc(doc(db, 'hr_settings', 'main'), s); S.settings = s; closeModal(); render(); toast('تم الحفظ'); } catch (e) { toast('اترفض: ' + (e.code || e.message), true); }
};
window.hrEditDay = (empId) => {
  const e = empById(empId), d = S.attDate, r = S.att[empId + '_' + d] || {};
  openModal('<h2><span>' + esc(e.name) + ' - ' + fmtDate(d) + '</span><button class="pill sm" onclick="hrClose()">إغلاق</button></h2><div class="grid2"><div class="fld"><label>حضور</label><input id="d_in" type="time" value="' + esc(r.checkIn || '') + '"></div><div class="fld"><label>انصراف</label><input id="d_out" type="time" value="' + esc(r.checkOut || '') + '"></div></div>'
    + '<div class="fld"><label>حالة اليوم</label><select id="d_st"><option value="auto">حضور (التأخير والإضافي من الأوقات)</option><option value="absent"' + (r.dayStatus === 'absent' ? ' selected' : '') + '>غائب</option><option value="leave"' + (r.dayStatus === 'leave' ? ' selected' : '') + '>إجازة</option></select></div>'
    + '<div class="hint" style="font-size:12px;color:var(--mute);font-weight:600">التعديل اليدوي بيتحمي: إعادة استيراد الملف مش هتكتب فوقه.</div><div class="mfoot"><button class="pill primary" onclick="hrSaveDay(\'' + empId + '\')">حفظ</button>' + (r.id ? '<button class="pill danger" onclick="hrDelDay(\'' + empId + '\')" title="مسح سجل اليوم ده">مسح السجل</button>' : '') + '</div>');
};
window.hrSaveDay = async (empId) => {
  const e = empById(empId), d = S.attDate, st = $('#d_st').value, inT = $('#d_in').value, outT = $('#d_out').value;
  let rec;
  if (st === 'auto') { if (!inT) return toast('اكتب وقت الحضور', true); rec = { checkIn: inT, checkOut: outT || '', ...calcDay(inT, outT, e) }; }
  else rec = { checkIn: inT || '', checkOut: outT || '', lateMin: 0, overtimeMin: 0, dayStatus: st };
  const id = empId + '_' + d; const full = { empId, empName: e.name, date: d, ...rec, manual: true, source: 'manual', updatedAt: serverTimestamp() };
  try { await setDoc(doc(db, 'hr_attendance', id), full); S.att[id] = { id, ...full }; closeModal(); render(); toast('تم الحفظ'); } catch (er) { toast('اترفض: ' + (er.code || er.message), true); }
};
window.hrDelDay = async (empId) => { const id = empId + '_' + S.attDate; try { await deleteDoc(doc(db, 'hr_attendance', id)); delete S.att[id]; closeModal(); render(); } catch (e) { toast('اترفض: ' + (e.code || e.message), true); } };

/* ---------- fingerprint import ---------- */
function parseDT(v) {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') {
    const whole = Math.floor(v), tot = Math.round((v - whole) * 1440);
    const hasDate = v >= 1; const dt = new Date(Date.UTC(1899, 11, 30) + whole * 86400000);
    const time = tot > 0 ? pad(Math.floor(tot / 60)) + ':' + pad(tot % 60) : (hasDate ? null : '00:00');
    return { date: hasDate ? dt.getUTCFullYear() + '-' + pad(dt.getUTCMonth() + 1) + '-' + pad(dt.getUTCDate()) : null, time };
  }
  const s = String(v).trim(); let date = null, time = null;
  let m = /(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})/.exec(s);
  if (m) date = m[1] + '-' + pad(m[2]) + '-' + pad(m[3]);
  else if ((m = /(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{2,4})/.exec(s))) {
    let a = +m[1], b = +m[2], y = +m[3]; if (y < 100) y += 2000;
    let dd = a, mm = b; if (mm > 12 && dd <= 12) { dd = b; mm = a; }
    date = y + '-' + pad(mm) + '-' + pad(dd);
  }
  const t = /(\d{1,2}):(\d{2})(?::\d{2})?\s*([AaPp][Mm]|[صم])?/.exec(s.replace(date ? /(\d{1,4}[-\/.]\d{1,2}[-\/.]\d{1,4})/ : /$^/, ''));
  if (t) { let h = +t[1]; const ap = (t[3] || '').toLowerCase(); if ((ap === 'pm' || ap === 'م') && h < 12) h += 12; if ((ap === 'am' || ap === 'ص') && h === 12) h = 0; time = pad(h) + ':' + t[2]; }
  if (!date && !time) return null;
  return { date, time };
}
function parseFile(rows) {
  const pats = {
    code: [/^(user\s*id|userid|employee\s*id|emp\s*id|emp\s*no|ac-?\s*no|person\s*id|badge)/i, /^(id|no\.?)$/i, /(كود|رقم الموظف|رقم البصمة|الرقم)/],
    name: [/name/i, /(الاسم|اسم)/], dt: [/date\s*\/?\s*time|datetime|punch/i, /(التاريخ والوقت|الوقت والتاريخ)/],
    date: [/^date$/i, /(^التاريخ$|^تاريخ$)/], time: [/^time$/i, /(^الوقت$|^وقت$)/],
    inn: [/(first\s*in|check[\s-]*in|clock[\s-]*in|time[\s-]*in|^in$|on[\s-]*duty)/i, /(حضور|دخول)/], out: [/(last\s*out|check[\s-]*out|clock[\s-]*out|time[\s-]*out|^out$|off[\s-]*duty)/i, /(انصراف|خروج)/]
  };
  let hi = -1, map = null;
  for (let i = 0; i < Math.min(rows.length, 12); i++) {
    const hs = rows[i].map((c) => String(c === null || c === undefined ? '' : c).trim());
    const find = (ps, skip) => { for (const p of ps) { const j = hs.findIndex((h, ix) => h && !(skip || []).includes(ix) && p.test(h)); if (j >= 0) return j; } return -1; };
    const dt = find(pats.dt), code = find(pats.code, [dt]);
    if (code < 0) continue;
    const used = [code, dt];
    const name = find(pats.name, used), date = find(pats.date, used), time = find(pats.time, used), inn = find(pats.inn, used), out = find(pats.out, used);
    if (dt >= 0 || (date >= 0 && (time >= 0 || (inn >= 0 && out >= 0))) || (date >= 0)) { hi = i; map = { code, name, dt, date, time, inn, out }; break; }
  }
  if (!map) return { error: 'مش قادر أتعرف على أعمدة الملف. لازم يكون فيه عمود لكود الموظف وعمود للتاريخ والوقت.' };
  const punches = []; let ignored = 0, total = 0;
  for (let i = hi + 1; i < rows.length; i++) {
    const r = rows[i]; if (!r || r.every((c) => c === '' || c === null || c === undefined)) continue;
    total++;
    const code = normCode(r[map.code]); if (!code) { ignored++; continue; }
    const name = map.name >= 0 ? String(r[map.name] || '').trim() : '';
    if (map.inn >= 0 && map.out >= 0 && map.date >= 0 && map.dt < 0) {
      const dd = parseDT(r[map.date]); const a = parseDT(r[map.inn]), b = parseDT(r[map.out]);
      const date = dd && dd.date || (a && a.date) || null; if (!date) { ignored++; continue; }
      punches.push({ code, name, date, time: a && a.time || null, out: b && b.time || null, daily: true }); continue;
    }
    let date = null, time = null;
    if (map.dt >= 0) { const x = parseDT(r[map.dt]); if (x) { date = x.date; time = x.time; } }
    else {
      const a = map.date >= 0 ? parseDT(r[map.date]) : null, b = map.time >= 0 ? parseDT(r[map.time]) : null;
      date = a && a.date; time = (b && b.time) || (a && a.time) || null;
    }
    if (!date) { ignored++; continue; }
    punches.push({ code, name, date, time });
  }
  return { punches, ignored, total };
}
function buildDays(punches) {
  const g = {};
  punches.forEach((p) => { const k = p.code + '|' + p.date; (g[k] = g[k] || { code: p.code, name: p.name, date: p.date, times: [] }); if (p.name) g[k].name = p.name; if (p.time) g[k].times.push(p.time); if (p.out) g[k].times.push(p.out); });
  return Object.values(g).map((x) => {
    const t = x.times.filter((a) => toMin(a) !== null).sort((a, b) => toMin(a) - toMin(b));
    const inT = t[0] || '', last = t[t.length - 1] || '';
    const outT = t.length > 1 && toMin(last) - toMin(inT) >= 30 ? last : '';
    return { code: x.code, name: x.name, date: x.date, checkIn: inT, checkOut: outT };
  });
}
function openImport() {
  openModal('<h2><span>استيراد من جهاز البصمة</span><button class="pill sm" onclick="hrClose()">إغلاق</button></h2><div class="fld"><label>ملف CSV أو Excel المُصدَّر من الجهاز</label><input type="file" id="impf" accept=".csv,.xls,.xlsx,.txt"></div><div style="font-size:12px;color:var(--mute);font-weight:600;line-height:1.9">الشاشة بتقرأ الملف وتفرض كل صف على الموظف بكود البصمة. قبل ما تكتب أي حاجة هتشوفلك ملخص: كام يوم جديد وكام اتعدل وكام كود غير معروف. استيراد نفس الملف تاني مش بيكرر الصفوف.</div><div class="mfoot"><button class="pill primary" onclick="hrReadFile()">قراءة الملف</button></div>');
}
window.hrReadFile = async () => {
  const f = $('#impf') && $('#impf').files[0]; if (!f) return toast('اختار الملف الأول', true);
  try { await loadXLSX(); } catch (e) { return toast('تعذر تحميل مكتبة الإكسل. اتأكد من النت وحاول تاني.', true); }
  try {
    const buf = await f.arrayBuffer();
    const isCsv = /\.(csv|txt)$/i.test(f.name);
    const wb = isCsv ? XLSX.read(new TextDecoder('utf-8').decode(buf), { type: 'string', raw: true }) : XLSX.read(buf, { type: 'array' });
    const ws = wb.Sheets[wb.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '' });
    const res = parseFile(rows); if (res.error) return toast(res.error, true);
    if (!res.punches.length) return toast('مفيش صفوف حضور في الملف', true);
    const days = buildDays(res.punches);
    const dates = days.map((d) => d.date).sort();
    const existing = await loadAttRange(dates[0], dates[dates.length - 1]);
    const byCode = {}; S.emps.forEach((e) => { if (e.fpCode) byCode[normCode(e.fpCode)] = e; });
    const stat = { rows: res.total, ignored: res.ignored, matchedRows: 0, unknownRows: 0, created: 0, changed: 0, same: 0, manual: 0 };
    const writes = [], unk = {}, matched = new Set();
    res.punches.forEach((p) => { if (byCode[p.code]) stat.matchedRows++; else stat.unknownRows++; });
    days.forEach((d) => {
      const e = byCode[d.code];
      if (!e) { const u = unk[d.code] = unk[d.code] || { code: d.code, name: '', days: 0, rows: 0 }; u.days++; if (d.name) u.name = d.name; return; }
      matched.add(d.code);
      const id = e.id + '_' + d.date, old = existing[id];
      const rec = { empId: e.id, empName: e.name, date: d.date, checkIn: d.checkIn, checkOut: d.checkOut, ...calcDay(d.checkIn, d.checkOut, e), manual: false, source: 'import', importFile: f.name };
      if (old && old.manual) { stat.manual++; return; }
      if (!old) { stat.created++; writes.push({ id, rec }); }
      else if (old.checkIn !== rec.checkIn || old.checkOut !== rec.checkOut || old.lateMin !== rec.lateMin || old.overtimeMin !== rec.overtimeMin || old.dayStatus !== rec.dayStatus) { stat.changed++; writes.push({ id, rec }); }
      else stat.same++;
    });
    res.punches.forEach((p) => { if (unk[p.code]) unk[p.code].rows++; });
    S.pending = { stat, writes, unk: Object.values(unk), matched: [...matched], file: f.name, from: dates[0], to: dates[dates.length - 1] };
    closeModal(); render();
  } catch (e) { toast('مقدرتش أقرأ الملف: ' + (e.message || e), true); }
};
function pendingHtml() {
  const p = S.pending, s = p.stat;
  return '<div class="res"><b>ملخص قبل الحفظ</b> - الملف: ' + esc(p.file) + ' (من ' + fmtDate(p.from) + ' إلى ' + fmtDate(p.to) + ')<br>'
    + 'صفوف في الملف: <b>' + num(s.rows) + '</b> | اتربطت بموظفين: <b>' + num(s.matchedRows) + '</b> | كود غير معروف: <b>' + num(s.unknownRows) + '</b> صف (' + num(p.unk.length) + ' كود) | صفوف اتجاهلت: <b>' + num(s.ignored) + '</b><br>'
    + 'أيام جديدة: <b>' + num(s.created) + '</b> | أيام هتتعدل: <b>' + num(s.changed) + '</b> | أيام زي ما هي: <b>' + num(s.same) + '</b> | أيام معدلة يدويًا هتتسابها: <b>' + num(s.manual) + '</b><br>'
    + '<button class="pill primary sm" onclick="hrConfirmImport()" title="حفظ الأيام الجديدة والمتعدلة وقائمة غير معروف">تأكيد الحفظ</button> <button class="pill sm" onclick="hrCancelImport()">إلغاء</button></div>';
}
window.hrCancelImport = () => { S.pending = null; render(); };
window.hrConfirmImport = async () => {
  const p = S.pending; if (!p) return;
  try {
    const ops = [];
    p.writes.forEach((w) => ops.push((b) => b.set(doc(db, 'hr_attendance', w.id), { ...w.rec, updatedAt: serverTimestamp() })));
    p.unk.forEach((u) => ops.push((b) => b.set(doc(db, 'hr_unknown_codes', u.code), { code: u.code, name: u.name, days: u.days, rows: u.rows, lastFile: p.file, updatedAt: serverTimestamp() })));
    p.matched.forEach((c) => { if (S.unknown.some((u) => u.id === c)) ops.push((b) => b.delete(doc(db, 'hr_unknown_codes', c))); });
    for (let i = 0; i < ops.length; i += 400) { const b = writeBatch(db); ops.slice(i, i + 400).forEach((o) => o(b)); await b.commit(); }
    await addDoc(collection(db, 'hr_imports'), { file: p.file, at: serverTimestamp(), by: S.userName || (S.user && S.user.email) || '', from: p.from, to: p.to, ...p.stat, unknownCodes: p.unk.length });
    p.writes.forEach((w) => { S.att[w.id] = { id: w.id, ...w.rec }; });
    const un = await getDocs(collection(db, 'hr_unknown_codes')); S.unknown = un.docs.map((d) => ({ id: d.id, ...d.data() }));
    const s = p.stat;
    S.lastImport = '<b>تم الاستيراد</b> - ' + esc(p.file) + '<br>أيام جديدة: <b>' + num(s.created) + '</b> | اتعدلت: <b>' + num(s.changed) + '</b> | زي ما هي: <b>' + num(s.same) + '</b> | معدلة يدويًا اتسابت: <b>' + num(s.manual) + '</b> | كود غير معروف: <b>' + num(p.unk.length) + '</b> (' + num(s.unknownRows) + ' صف، موجودين في قائمة غير معروف تحت)';
    S.pending = null; S.attMonths = {}; S.att = {};
    await ensureMonth(monthOf(todayStr())); await ensureMonth(monthOf(S.attDate));
    render();
  } catch (e) { toast('الحفظ اترفض: ' + (e.code || e.message), true); }
};

/* ---------- leaves ---------- */
// اسم التيم ليدر اللي على ملف الموظف وقت الطلب (من بيانات الموظف نفسه)
function leaderOf(empId) { const e = empById(empId); if (!e) return ''; const t = e.teamLeaderId ? empById(e.teamLeaderId) : null; return t ? String(t.name || '') : String(e.teamLeaderName || ''); }
function viewLv() {
  const f = S.lvFilter;
  const pills = [['all', 'الكل'], ['pending', 'بانتظار التيم ليدر'], ['leader_approved', 'بانتظار الموارد البشرية'], ['approved', 'معتمدة'], ['rejected', 'مرفوضة']].map(([k, l]) => '<button class="pill sm' + (f === k ? ' on' : '') + '" onclick="hrLvFilter(\'' + k + '\')">' + l + '</button>').join('');
  const list = S.leaves.filter((l) => f === 'all' || l.status === f);
  const rows = list.map((l) => {
    let a = '';
    if (l.status === 'pending') a = '<button class="pill sm" onclick="hrLvDecide(\'' + l.id + '\',\'approved\')" title="اعتماد الإجازة من الموارد البشرية، وللسنوي بيتخصم من رصيد الموظف">اعتماد</button> <button class="pill sm danger" onclick="hrLvDecide(\'' + l.id + '\',\'rejected\')" title="رفض الطلب">رفض</button>';
    else if (l.status === 'leader_approved') a = '<button class="pill sm" onclick="hrLvDecide(\'' + l.id + '\',\'approved\')" title="اعتماد الإجازة بعد موافقة التيم ليدر، وللسنوي بيتخصم من رصيد الموظف">اعتماد</button> <button class="pill sm danger" onclick="hrLvDecide(\'' + l.id + '\',\'rejected\')" title="رفض الطلب">رفض</button>';
    else if (l.status === 'approved') a = '<button class="pill sm danger" onclick="hrLvDecide(\'' + l.id + '\',\'cancelled\')" title="إلغاء الإجازة المعتمدة وإرجاع الرصيد">إلغاء</button>';
    const ld = leaderOf(l.empId) || (l.leaderName || '');
    const who = l.status === 'pending' ? '' : (l.leaderDecidedBy ? '<div class="mini" style="font-size:11px;color:var(--mute)">موافقة التيم ليدر: ' + esc(l.leaderDecidedBy) + '</div>' : '');
    return '<tr><td class="name">' + esc(l.empName) + '</td><td>' + (ld ? esc(ld) : '<span style="color:var(--mute)">—</span>') + '</td><td>' + LTYPE[l.type] + '</td><td>' + fmtDate(l.from) + '</td><td>' + fmtDate(l.to) + '</td><td>' + num(l.days) + '</td><td><span class="badge ' + lstat(l.status)[1] + '">' + lstat(l.status)[0] + '</span>' + who + '</td><td>' + a + '</td></tr>';
  }).join('');
  return '<div class="filters">' + pills + '</div><div class="card"><div class="tbl-wrap"><table class="t"><thead><tr><th>الموظف</th><th>التيم ليدر</th><th>النوع</th><th>من</th><th>إلى</th><th>أيام العمل</th><th>الحالة</th><th>إجراءات</th></tr></thead><tbody>' + (rows || '<tr><td colspan="8" class="empty">مفيش طلبات إجازة</td></tr>') + '</tbody></table></div>'
    + '<div class="tfoot"><span>الطلب بيمشي: الموظف من شاشة «إجازاتي» ← التيم ليدر بتاعه يوافق ← الموارد البشرية تعتمد. الرصيد بيتخصم بعد اعتماد الموارد البشرية بس. الإجازة السنوية بس هي اللي بتتخصم، والمرضي وبدون أجر من غير خصم، وأيام الراحة الأسبوعية مش بتتحسب.</span></div></div>';
}
window.hrLvFilter = (k) => { S.lvFilter = k; render(); };
function addLeave() {
  const active = S.emps.filter((e) => e.status !== 'suspended');
  openModal('<h2><span>طلب إجازة</span><button class="pill sm" onclick="hrClose()">إغلاق</button></h2><div class="grid2"><div class="fld"><label>الموظف</label><select id="l_emp" onchange="hrLvCalc()">' + active.map((e) => '<option value="' + e.id + '">' + esc(e.name) + '</option>').join('') + '</select></div><div class="fld"><label>النوع</label><select id="l_type" onchange="hrLvCalc()"><option value="annual">سنوي</option><option value="sick">مرضي</option><option value="unpaid">بدون أجر</option></select></div><div class="fld"><label>من</label><input type="date" id="l_from" value="' + todayStr() + '" onchange="hrLvCalc()"></div><div class="fld"><label>إلى</label><input type="date" id="l_to" value="' + todayStr() + '" onchange="hrLvCalc()"></div></div><div class="res" id="l_info"></div><div class="mfoot"><button class="pill primary" onclick="hrSaveLeave()">تسجيل الطلب</button></div>');
  hrLvCalc();
}
window.hrLvCalc = () => {
  const e = empById($('#l_emp').value), a = $('#l_from').value, b = $('#l_to').value, t = $('#l_type').value; if (!e) return;
  const d = workingDays(a, b);
  $('#l_info').innerHTML = 'أيام العمل: <b>' + num(d) + '</b> | رصيد السنوي الحالي: <b>' + num(e.annualBalance ?? 0) + '</b>' + (t === 'annual' ? ' | بعد الاعتماد: <b>' + num((e.annualBalance ?? 0) - d) + '</b>' : '');
};
window.hrSaveLeave = async () => {
  const empId = $('#l_emp').value, e = empById(empId), type = $('#l_type').value, from = $('#l_from').value, to = $('#l_to').value;
  if (!e) return toast('اختار موظف', true); if (!parseYmd(from) || !parseYmd(to) || to < from) return toast('التواريخ مش صحيحة', true);
  const days = workingDays(from, to); if (days <= 0) return toast('الفترة كلها أيام راحة، مفيش أيام عمل', true);
  if (S.leaves.some((l) => l.empId === empId && (l.status === 'approved' || l.status === 'pending' || l.status === 'leader_approved') && l.from <= to && l.to >= from)) return toast('الموظف عنده إجازة تانية متداخلة مع الفترة دي', true);
  // الموارد البشرية بتسجل الطلب بنفسها، فمفيش داعي يستنى التيم ليدر: بيروح على طول لاعتماد الموارد البشرية.
  const rec = { empId, empName: e.name, type, from, to, days, status: 'leader_approved', createdBy: S.userName || '', createdByHR: true, createdAt: serverTimestamp() };
  try { const r = await addDoc(collection(db, 'hr_leaves'), rec); S.leaves.unshift({ id: r.id, ...rec }); closeModal(); render(); toast('تم تسجيل الطلب'); } catch (er) { toast('اترفض: ' + (er.code || er.message), true); }
};
window.hrLvDecide = async (id, to) => {
  const l = S.leaves.find((x) => x.id === id); if (!l) return;
  if (to === 'cancelled' && !confirm('إلغاء الإجازة المعتمدة؟ لو سنوية الرصيد هيرجع.')) return;
  try {
    await runTransaction(db, async (tx) => {
      const lr = doc(db, 'hr_leaves', id), er = doc(db, 'hr_employees', l.empId);
      const ls = await tx.get(lr), es = await tx.get(er);
      if (!ls.exists() || !es.exists()) throw new Error('بيانات ناقصة');
      const cur = ls.data(), bal = Number(es.data().annualBalance || 0);
      if (to === 'approved' || to === 'rejected') { if (cur.status !== 'pending' && cur.status !== 'leader_approved') throw new Error('الطلب اتغير حالته، حدّث الصفحة'); }
      if (to === 'cancelled' && cur.status !== 'approved') throw new Error('الإجازة مش معتمدة');
      if (to === 'approved' && cur.type === 'annual') { if (cur.days > bal) throw new Error('الرصيد (' + bal + ') أقل من أيام الإجازة (' + cur.days + ')'); tx.update(er, { annualBalance: bal - cur.days }); tx.update(lr, { status: 'approved', deducted: cur.days, decidedAt: serverTimestamp(), decidedBy: S.userName || '' }); }
      else if (to === 'cancelled' && cur.deducted) { tx.update(er, { annualBalance: bal + cur.deducted }); tx.update(lr, { status: 'cancelled', decidedAt: serverTimestamp(), decidedBy: S.userName || '' }); }
      else tx.update(lr, { status: to, decidedAt: serverTimestamp(), decidedBy: S.userName || '' });
    });
    const [ls, es] = await Promise.all([getDoc(doc(db, 'hr_leaves', id)), getDoc(doc(db, 'hr_employees', l.empId))]);
    Object.assign(l, ls.data(), { decidedAt: null, createdAt: null }); const e = empById(l.empId); if (e && es.exists()) e.annualBalance = es.data().annualBalance;
    render(); toast('تم');
  } catch (e) { toast(e.message || 'اترفض', true); }
};

/* ---------- payroll tab (summary only, no money) ---------- */
function monthSummary(e, ym) {
  let present = 0, lateDays = 0, lateMin = 0, otMin = 0;
  Object.values(S.att).forEach((r) => { if (r.empId !== e.id || monthOf(r.date) !== ym) return; if (r.dayStatus === 'present' || r.dayStatus === 'late') present++; if (r.dayStatus === 'late') lateDays++; lateMin += r.lateMin || 0; otMin += r.overtimeMin || 0; });
  return { present, lateDays, lateMin, otMin };
}
function leaveDaysIn(e, ym) {
  const [a, b] = monthRange(ym); const out = { annual: 0, sick: 0, unpaid: 0 };
  S.leaves.filter((l) => l.empId === e.id && l.status === 'approved' && l.from <= b && l.to >= a).forEach((l) => { out[l.type] += workingDays(l.from < a ? a : l.from, l.to > b ? b : l.to); });
  return out;
}
function viewPay() {
  const ym = S.payMonth, has = Object.values(S.att).some((r) => monthOf(r.date) === ym);
  const rows = S.emps.map((e) => {
    const s = monthSummary(e, ym), lv = leaveDaysIn(e, ym);
    return '<tr><td class="name">' + esc(e.name) + '</td><td>' + esc(e.department) + '</td><td>' + num(has ? s.present : '-') + '</td><td>' + num(has ? s.lateDays : '-') + '</td><td>' + num(has ? s.lateMin : '-') + '</td><td>' + num(has ? s.otMin : '-') + '</td><td>' + num(lv.annual) + '</td><td>' + num(lv.sick) + '</td><td>' + num(lv.unpaid) + '</td></tr>';
  }).join('');
  return '<div class="note soft">ربط المرتبات بالإدارة المالية هيتم في مرحلة لاحقة. الشاشة دي بتعرض ملخص الحضور والإجازات لكل موظف في الشهر المختار بس، ومش بتحسب أي مبالغ ولا بتخصم أو تصرف حاجة.</div>'
    + '<div class="filters"><span style="font-weight:700;font-size:13px">الشهر:</span><input type="month" id="paym" value="' + ym + '" onchange="hrPayMonth(this.value)" style="background:var(--field);border:1px solid var(--line);border-radius:12px;padding:7px 10px" title="اختر الشهر لعرض ملخصه"></div>'
    + (has ? '' : '<div class="note soft">مفيش حضور مستورد للشهر ده. استورد ملف البصمة من تبويب الحضور والانصراف عشان الأرقام تظهر.</div>')
    + '<div class="card"><div class="tbl-wrap"><table class="t"><thead><tr><th>الموظف</th><th>القسم</th><th>أيام الحضور</th><th>أيام التأخير</th><th>دقائق التأخير</th><th>دقائق الإضافي</th><th>إجازة سنوي</th><th>إجازة مرضي</th><th>بدون أجر</th></tr></thead><tbody>' + (rows || '<tr><td colspan="9" class="empty">مفيش موظفين</td></tr>') + '</tbody></table></div></div>';
}
window.hrPayMonth = async (v) => { if (!/^\d{4}-\d{2}$/.test(v)) return; S.payMonth = v; await ensureMonth(v); render(); };

/* ---------- boot ---------- */
document.querySelectorAll('#tabs .pill').forEach((p) => p.addEventListener('click', async () => {
  S.tab = p.dataset.tab; render();
  if (S.tab === 'att') { await ensureMonth(monthOf(S.attDate)); render(); }
  if (S.tab === 'pay') { await ensureMonth(S.payMonth); render(); }
}));
$('#mainAct').addEventListener('click', () => { if (S.tab === 'emp') addEmp(); else if (S.tab === 'att') openImport(); else if (S.tab === 'lv') addLeave(); });

function isTransient(e) { var c = String((e && e.code) || ''); return /unavailable|deadline-exceeded|internal|resource-exhausted|cancelled/.test(c); }
async function withRetry(fn, delays) { delays = delays || [1200, 2000, 3000, 5000, 8000]; var last; for (var i = 0; i <= delays.length; i++) { if (__hrLeft) throw new Error('cancelled'); try { return await fn(); } catch (e) { last = e; if (__hrLeft) throw e; if (!isTransient(e)) throw e; if (i < delays.length) await new Promise(function (r) { setTimeout(r, delays[i]); }); } } throw last; }

/* ===== محاولة واحدة بس في الهوا في أي لحظة =====
   كل المحاولات بتشترك في نفس الـpromise، فالقراءة اللي لسه شغالة ما بتتكررش:
   لو المحاولة اتأخرت عن السقف، اللي بعدها بتستنى نفس القراءة بدل ما تفتح قراءة جديدة.
   ولو الصفحة اتقفلت، السلسلة بتقف وما فيش أي retry بيكمل في الخلفية. */
var __hrLeft = false;
var __hrStats = { accessCalls: 0, coreCalls: 0, inflight: 0, peakInflight: 0 };
window.__hrStats = __hrStats;
var __accessInflight = null, __coreInflight = null;
function __hrTrackStart() { __hrStats.inflight++; if (__hrStats.inflight > __hrStats.peakInflight) __hrStats.peakInflight = __hrStats.inflight; }
function __hrTrackEnd() { __hrStats.inflight = Math.max(0, __hrStats.inflight - 1); }
function accessOnce(user) {
  if (!__accessInflight) { __hrStats.accessCalls++; __hrTrackStart(); __accessInflight = resolveAccess(user).finally(function () { __accessInflight = null; __hrTrackEnd(); }); }
  return __accessInflight;
}
function coreOnce() {
  if (!__coreInflight) { __hrStats.coreCalls++; __hrTrackStart(); __coreInflight = loadCore().finally(function () { __coreInflight = null; __hrTrackEnd(); }); }
  return __coreInflight;
}
try {
  window.addEventListener('pagehide', function () { __hrLeft = true; });
  window.addEventListener('beforeunload', function () { __hrLeft = true; });
  /* الرجوع من الـbfcache بيرجّع نفس الصفحة بنفس المتغيرات: لو العلم فضل مرفوع،
     السلسلة هتعتبر نفسها «الصفحة اتسابت» وترمي cancelled، والكاش هيحوّله لرفض صلاحية.
     بنصفّره أول ما الصفحة ترجع تظهر. */
  window.addEventListener('pageshow', function () { __hrLeft = false; });
} catch (e) {}

/* الإلغاء المتعمد مش فشل شبكة ومش رفض صلاحية: هو قرار إحنا اللي خدناه.
   بيتنهي بهدوء ويسيب الصفحة زي ما هي. */
function __hrCancelled(e) {
  var m = String((e && e.message) || '');
  var c = String((e && e.code) || '');
  return m === 'cancelled' || c === 'cancelled' || m === 'hr-cancelled';
}
function bootBox() {
  document.body.style.visibility = 'visible';
  var box = document.getElementById('bootErr');
  if (!box) { box = document.createElement('div'); box.id = 'bootErr'; document.body.appendChild(box); }
  box.style.cssText = 'max-width:520px;margin:70px auto;background:#fff;border:1px solid #e2e0da;border-radius:14px;padding:22px;text-align:center;font-size:14px;color:#5b5b57;line-height:1.9';
  return box;
}
function connecting() {
  var box = bootBox();
  if (box.getAttribute('data-hard')) return;
  box.innerHTML = '\u062c\u0627\u0631\u064a \u0627\u0644\u0627\u062a\u0635\u0627\u0644 \u0628\u0627\u0644\u0633\u064a\u0631\u0641\u0631...';
}
/* سقف صارم: لو أول قراءة ما ردتش في 12 ثانية، بنقول للمستخدم بصراحة ونديله زرار إعادة محاولة.
   المحاولات بتكمل في الخلفية، ولو نجحت الشاشة بترسم لوحدها. */
function hardFail() {
  var box = bootBox();
  box.setAttribute('data-hard', '1');
  box.innerHTML = '<b style="display:block;margin-bottom:6px;color:#2b2b28;font-size:15px">\u062a\u0639\u0630\u0631 \u0627\u0644\u0627\u062a\u0635\u0627\u0644 \u0628\u0627\u0644\u0633\u064a\u0631\u0641\u0631</b>\u0627\u0644\u0635\u0641\u062d\u0629 \u0645\u062d\u062a\u0627\u062c\u0629 \u0627\u062a\u0635\u0627\u0644 \u0628\u0642\u0627\u0639\u062f\u0629 \u0627\u0644\u0628\u064a\u0627\u0646\u0627\u062a. \u0627\u062a\u0623\u0643\u062f \u0645\u0646 \u0627\u0644\u0646\u062a \u0648\u0627\u0636\u063a\u0637 \u0625\u0639\u0627\u062f\u0629 \u0627\u0644\u0645\u062d\u0627\u0648\u0644\u0629.<div style="margin-top:12px"><button class="pill primary" onclick="window.location.reload()">\u0625\u0639\u0627\u062f\u0629 \u0627\u0644\u0645\u062d\u0627\u0648\u0644\u0629</button></div>';
}
function withTimeout(p, ms) {
  return Promise.race([p, new Promise(function (_, rej) { setTimeout(function () { var e = new Error('timeout'); e.code = 'deadline-exceeded'; rej(e); }, ms); })]);
}
function bootError(e) {
  document.body.style.visibility = 'visible';
  var box = document.getElementById('bootErr');
  if (!box) { box = document.createElement('div'); box.id = 'bootErr'; document.body.appendChild(box); }
  box.style.cssText = 'max-width:520px;margin:70px auto;background:#fff;border:1px solid #e2e0da;border-radius:14px;padding:22px;text-align:center;font-size:14px;color:#5b5b57;line-height:1.9';
  box.innerHTML = '<b style="display:block;margin-bottom:6px;color:#2b2b28;font-size:15px">تعذر الاتصال بالسيرفر</b>الصفحة محتاجة اتصال بقاعدة البيانات. اتأكد من النت وحدّث الصفحة.<div style="margin-top:10px;font-size:11px;color:#8a8a84">' + esc(String((e && (e.code || e.message)) || e)) + '</div>';
}

onAuthStateChanged(auth, async (user) => {
  if (!user) { window.location.replace('index.html'); return; }
  S.user = user;
  var connTimer = setTimeout(connecting, 1800);
  var hardTimer = setTimeout(hardFail, 12000);
  try { await withRetry(function () { return withTimeout(accessOnce(user), 12000); }); }
  catch (e) { console.error('hr access', e); if (__hrCancelled(e)) return; if (isTransient(e)) { bootError(e); return; } S.canHR = false; }
  clearTimeout(connTimer);
  if (!S.canHR) { alert('عفواً، ليس لديك صلاحية دخول الموارد البشرية.'); window.location.replace('index.html'); return; }
  try { await withRetry(function () { return withTimeout(coreOnce(), 12000); }); await ensureMonth(monthOf(todayStr())); }
  catch (e) { if (!__hrLeft && !__hrCancelled(e)) toast('تعذر تحميل البيانات: ' + ((e && (e.code || e.message)) || e), true); }
  if (__hrLeft) return;
  var ce = document.getElementById('bootErr'); if (ce) ce.remove();
  clearTimeout(hardTimer);
  document.body.style.visibility = 'visible';
  render();
});
