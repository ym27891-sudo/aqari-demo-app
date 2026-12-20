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
/* الموظف ممكن يكون مسجّل على الجهاز بأكتر من كود (صابع تاني أو تسجيل جديد).
   كود البصمة الأساسي في fpCode، والأكواد الزيادة في fpCodes. أي كود منهم بيطابق الموظف. */
const codesOf = (e) => {
  const out = [];
  const push = (c) => { const n = normCode(c); if (n && out.indexOf(n) < 0) out.push(n); };
  if (!e) return out;
  push(e.fpCode);
  if (Array.isArray(e.fpCodes)) e.fpCodes.forEach(push);
  return out;
};
const normCode = (c) => { const s = String(c === null || c === undefined ? '' : c).trim(); return /^\d+$/.test(s) ? String(Number(s)) : s; };
const num = (v) => '<span class="num">' + esc(v) + '</span>';
/* عرض الوقت بنظام ١٢ ساعة بأرقام عربية زي ما بيتكلم: ١١:٠٠ ص / ٧:٠٠ م.
   القيمة المخزنة تفضل 24 ساعة زي ما هي - ده عرض بس. */
const AR_DIGITS = ['٠','١','٢','٣','٤','٥','٦','٧','٨','٩'];
const arDig = (str) => String(str).replace(/[0-9]/g, (d) => AR_DIGITS[+d]);
const t12plain = (t) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(t || '').trim());
  if (!m) return '-';
  let h = Number(m[1]); const mi = m[2];
  const ap = h < 12 ? 'ص' : 'م';
  h = h % 12; if (h === 0) h = 12;
  return arDig(h + ':' + mi) + ' ' + ap;
};
const t12 = (t) => { const p = t12plain(t); return p === '-' ? '-' : '<span class="num">' + p.slice(0, p.lastIndexOf(' ')) + '</span> ' + p.slice(p.lastIndexOf(' ') + 1); };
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
  attEmp: '', attMonth: '', attEmpRows: null, attEmpErr: '',
  emps: [], leaves: [], unknown: [], settings: { grace: 0, weekend: [5] },
  att: {}, attMonths: {}, attDays: {}, // att: id -> record ; attMonths: ym -> true ; attDays: date -> true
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
  S.canProxyReception = !!perms.canProxyLeaveReception;   // طلب إجازة ريسبشن: بالنيابة عن موظفي الريسبشن بس
  S.isLeader = !!perms.isTeamLeader;
  S.userName = u.exists() ? String(u.data().name || '') : '';
  S.userPhone = u.exists() ? String(u.data().phone || '') : '';
  S.userUid = user.uid;
  S.roleName = rawRole;
}

/* مين يحق له يسجل إجازة بالنيابة، ولمين */
const normPhone = (p) => { const d = String(p === null || p === undefined ? '' : p).replace(/[^0-9]/g, '').replace(/^20/, '').replace(/^0/, ''); return d; };
const myEmp = () => { const p = normPhone(S.userPhone); return p ? S.emps.find((e) => normPhone(e.phone) === p) : null; };
const isReception = (e) => /ريسبشن|استقبال|reception/i.test(String(e.department || '') + ' ' + String(e.jobTitle || ''));
function lvScope() {
  const active = S.emps.filter((e) => e.status !== 'suspended');
  if (S.canHR) return { list: active, who: 'الموارد البشرية' };
  if (S.canProxyReception) return { list: active.filter(isReception), who: 'الريسبشن' };
  if (S.isLeader) { const me = myEmp(); if (me) return { list: active.filter((e) => e.teamLeaderId === me.id), who: 'فريقي' }; }
  return { list: [], who: '' };
}
const canProxyLeave = () => { const sc = lvScope(); return sc.list.length > 0; };

/* ---------- data ---------- */
async function loadCore() {
  const [e, l, un, st] = await Promise.all([
    getDocs(collection(db, 'hr_employees')), getDocs(collection(db, 'hr_leaves')),
    getDocs(collection(db, 'hr_unknown_codes')), getDoc(doc(db, 'hr_settings', 'main'))
  ]);
  S.emps = e.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => String(a.name).localeCompare(String(b.name), 'ar'));
  S.leaves = l.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => String(b.from).localeCompare(String(a.from)));
  S.unknown = un.docs.map((d) => ({ id: d.id, ...d.data() }));
  if (st.exists()) { const s = st.data(); S.settings = { grace: Number(s.grace) || 0, weekend: Array.isArray(s.weekend) ? s.weekend : [5], windowStart: s.windowStart || DEF_IN, windowEnd: s.windowEnd || DEF_WIN_END, workHours: Number(s.workHours) || 8 }; }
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
/* شاشة الحضور والانصراف بتعرض يوم واحد بس، فبتقرا اليوم ده لوحده بدل الشهر كله.
   نفس اليوم بيتقرا مرة واحدة في الجلسة. */
async function ensureDay(ds) {
  if (S.attDays[ds]) return;
  const snap = await getDocs(query(collection(db, 'hr_attendance'), where('date', '==', ds)));
  snap.docs.forEach((d) => { S.att[d.id] = { id: d.id, ...d.data() }; });
  S.attDays[ds] = true;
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
window.hrClose = () => { S.editDate = null; S.editSnap = null; S.editFrom = null; closeModal(); };

/* ---------- render ---------- */
function setAct() {
  const b = $('#mainAct');
  const lvLabel = S.canHR ? ['إضافة طلب إجازة', 'تسجيل طلب إجازة لموظف'] : ['تسجيل إجازة بالنيابة', 'تسجيل طلب إجازة لموظف من غير حساب دخول، بنفس الحالة ونفس الخصم من الرصيد'];
  const m = { emp: ['إضافة موظف', 'إضافة موظف جديد لملف الموظفين'], att: ['استيراد من جهاز البصمة', 'رفع ملف CSV أو Excel مُصدَّر من جهاز البصمة وتسجيل الحضور منه'], lv: lvLabel, pay: null }[S.tab];
  if (!m || (S.tab === 'lv' && !canProxyLeave())) { b.style.display = 'none'; return; }
  b.style.display = ''; b.textContent = m[0]; b.title = m[1];
}
function render() {
  document.querySelectorAll('#tabs .pill').forEach((p) => {
    if (!S.canHR) { const t = p.dataset.tab; p.style.display = (t === 'lv') ? '' : 'none'; }
    p.classList.toggle('on', p.dataset.tab === S.tab);
  });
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
  const pending = S.leaves.filter((l) => l.status === 'pending' || l.status === 'leader_approved').length;
  return '<div class="card strip">'
    + '<div class="cell" title="عدد الموظفين المسجلين في الملف"><span class="lbl">عدد الموظفين</span><span class="val">' + num(S.emps.length) + '</span></div>'
    + '<div class="cell" title="موظفين ليهم بصمة حضور النهاردة"><span class="lbl">حاضر اليوم</span><span class="val">' + num(present) + '</span></div>'
    + '<div class="cell" title="موظفين حالتهم في إجازة أو عندهم إجازة معتمدة تغطي النهاردة"><span class="lbl">في إجازة</span><span class="val">' + num(onLeave) + '</span></div>'
    + '<div class="cell" title="طلبات إجازة مستنية موافقة (تيم ليدر أو موارد بشرية)"><span class="lbl">إجازات مستنية</span><span class="val' + (pending ? ' warn' : '') + '">' + num(pending) + '</span></div></div>';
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
  const rows = filteredEmps().map((e) => ({ 'الاسم': e.name, 'الوظيفة': e.jobTitle || '', 'القسم': e.department || '', 'رقم الموبايل': e.phone || '', 'تاريخ التعيين': e.hireDate || '', 'كود البصمة': codesOf(e).join(' / '), 'الحالة': (STATUS[effStatus(e)] || ['نشط'])[0], 'رصيد الإجازات السنوي': e.annualBalance ?? 0, 'بداية الدوام': shiftOf(e).start, 'نهاية الدوام': shiftOf(e).end }));
  const ws = XLSX.utils.json_to_sheet(rows); const wb = XLSX.utils.book_new(); ws['!rtl'] = true; wb.Workbook = { Views: [{ RTL: true }] };
  XLSX.utils.book_append_sheet(wb, ws, 'الموظفين'); XLSX.writeFile(wb, 'الموظفين_' + todayStr() + '.xlsx');
};

/* ---------- employee form ---------- */
/* الوظيفة والقسم قوائم ثابتة بدل الكتابة الحرة. أي قيمة قديمة مش في القائمة بتظهر كاختيار زيادة
   عشان مفيش بيانات تتضيع وهي بتتصلح. */
const DEPTS = ['المبيعات', 'الأوبريشن', 'الموارد البشرية', 'التسويق', 'المحاسبة', 'الاستقبال', 'الإدارة'];
const JOBS = ['سيلز', 'تيم ليدر', 'أوبريشن', 'HR', 'محاسب', 'استقبال', 'مدير'];
function selOpts(list, cur) {
  const v = String(cur === null || cur === undefined ? '' : cur).trim();
  const extra = v && list.indexOf(v) < 0 ? '<option value="' + esc(v) + '" selected>' + esc(v) + '</option>' : '';
  return '<option value=""' + (v ? '' : ' selected') + '>—</option>' + extra
    + list.map((o) => '<option value="' + esc(o) + '"' + (v === o ? ' selected' : '') + '>' + esc(o) + '</option>').join('');
}
function empForm(e) {
  const x = e || {};
  const opt = (k, l) => '<option value="' + k + '"' + ((x.status || 'active') === k ? ' selected' : '') + '>' + l + '</option>';
  return '<h2><span>' + (e ? 'تعديل بيانات الموظف' : 'إضافة موظف') + '</span><button class="pill sm" onclick="hrClose()">إغلاق</button></h2>'
    + '<div class="grid2">'
    + '<div class="fld"><label>الاسم</label><input id="f_name" value="' + esc(x.name) + '"></div>'
    + '<div class="fld"><label>الوظيفة</label><select id="f_job">' + selOpts(JOBS, x.jobTitle) + '</select></div>'
    + '<div class="fld"><label>القسم</label><select id="f_dep">' + selOpts(DEPTS, x.department) + '</select></div>'
    + '<div class="fld"><label>رقم الموبايل</label><input id="f_phone" dir="ltr" value="' + esc(x.phone) + '"></div>'
    + '<div class="fld"><label>تاريخ التعيين</label><input id="f_hire" type="date" value="' + esc(x.hireDate) + '"></div>'
    + '<div class="fld"><label for="f_fp" title="رقم الموظف على جهاز البصمة. بنستخدمه عشان نطابق كل بصمة في ملف الحضور مع الموظف الصح.">كود البصمة <span title="رقم الموظف على جهاز البصمة. بنستخدمه عشان نطابق كل بصمة في ملف الحضور مع الموظف الصح." style="cursor:help;color:var(--acc)">؟</span></label><input id="f_fp" dir="ltr" title="رقم الموظف على جهاز البصمة. بنستخدمه عشان نطابق كل بصمة في ملف الحضور مع الموظف الصح." value="' + esc(x.fpCode) + '"></div>'
    + '<div class="fld"><label for="f_fp2" title="أكواد زيادة لنفس الموظف على الجهاز، لو اتسجل أكتر من مرة أو بصابعين مختلفين. اكتبهم بفاصلة.">أكواد بصمة إضافية <span title="أكواد زيادة لنفس الموظف على الجهاز، لو اتسجل أكتر من مرة أو بصابعين مختلفين. اكتبهم بفاصلة." style="cursor:help;color:var(--acc)">؟</span></label><input id="f_fp2" dir="ltr" title="أكواد زيادة لنفس الموظف على الجهاز، لو اتسجل أكتر من مرة أو بصابعين مختلفين. اكتبهم بفاصلة." placeholder="مثال: 51" value="' + esc((Array.isArray(x.fpCodes) ? x.fpCodes : []).join(', ')) + '"></div>'
    + '<div class="fld"><label>الحالة</label><select id="f_status">' + opt('active', 'نشط') + opt('leave', 'في إجازة') + opt('suspended', 'موقوف') + '</select></div>'
    + '<div class="fld"><label>التيم ليدر</label><select id="f_tl">' + tlOptions(x) + '</select><span class="hint">الموظف ده بيعتمد إجازات الموظف من شاشة «إجازاتي» قبل ما تروح للموارد البشرية.</span></div>'
    + '<div class="fld"><label>رصيد الإجازات السنوي (أيام)</label><input id="f_bal" type="number" min="0" step="0.5" value="' + esc(x.annualBalance ?? 21) + '"></div>'
    + '<div class="fld"><label>بداية الدوام</label><input id="f_sin" type="time" value="' + esc(x.shiftStart || S.settings.shiftStart || DEF_IN) + '" data-hint="h_sin" oninput="hrTimeHint(this)"><span class="hint" id="h_sin">' + t12plain(x.shiftStart || S.settings.shiftStart || DEF_IN) + '</span></div>'
    + '<div class="fld"><label>نهاية الدوام</label><input id="f_sout" type="time" value="' + esc(x.shiftEnd || S.settings.shiftEnd || DEF_OUT) + '" data-hint="h_sout" oninput="hrTimeHint(this)"><span class="hint" id="h_sout">' + t12plain(x.shiftEnd || S.settings.shiftEnd || DEF_OUT) + '</span></div>'
    + '<div class="fld"><label for="f_grace" title="الدقائق المسموحة قبل ما يتحسب تأخير">الوقت المسموح (دقيقة)</label><input id="f_grace" type="number" min="0" step="1" title="الدقائق المسموحة قبل ما يتحسب تأخير" value="' + esc(x.graceMin === undefined || x.graceMin === null || x.graceMin === '' ? (S.settings.grace || 0) : x.graceMin) + '"></div></div>'
    + '<div style="display:flex;gap:8px;margin-bottom:6px"><button type="button" class="pill sm" onclick="hrPreset(\'11:00\',\'19:00\')" title="دوام من 11 الصبح لـ 7 المغرب"><span>من <span class="num">11:00</span> إلى <span class="num">19:00</span></span></button><button type="button" class="pill sm" onclick="hrPreset(\'12:00\',\'20:00\')" title="دوام من 12 الضهر لـ 8 بالليل"><span>من <span class="num">12:00</span> إلى <span class="num">20:00</span></span></button></div>'
    + '<div class="mfoot"><button class="pill primary" onclick="hrSaveEmp(\'' + (e ? e.id : '') + '\')">حفظ</button>'
    + (e ? '<button class="pill danger" onclick="hrDelEmp(\'' + e.id + '\')" title="حذف الموظف مع حضوره وإجازاته نهائيًا">حذف الموظف</button>' : '') + '</div>';
}
/* التيم ليدر: حقل على ملف الموظف نفسه (teamLeaderId = رقم ملف الموظف اللي بيوافق + teamLeaderName للعرض).
   لو الموظف مالوش تيم ليدر، طلب الإجازة بيروح للموارد البشرية على طول. */
function tlOptions(x) {
  const cur = (x && x.teamLeaderId) || '', own = (x && x.id) || '';
  const isLead = (y) => String(y.jobTitle || '').trim() === 'تيم ليدر';
  const rows = S.emps.filter((y) => y.id !== own && isLead(y)).map((y) => '<option value="' + y.id + '"' + (cur === y.id ? ' selected' : '') + '>' + esc(y.name) + '</option>').join('');
  /* لو الموظف متسجل له تيم ليدر مش من التيم ليدرز (رتبة قديمة)، بنعرضه زي ما هو عشان ما يتمسحش من غير ما حد ياخد باله */
  const kept = cur && !S.emps.some((y) => y.id === cur && isLead(y))
    ? '<option value="' + cur + '" selected>' + esc((empById(cur) || {}).name || (x && x.teamLeaderName) || 'تيم ليدر غير مسجل') + ' (مش تيم ليدر حاليًا)</option>' : '';
  return '<option value=""' + (cur ? '' : ' selected') + '>بدون تيم ليدر (الطلب يروح للموارد البشرية على طول)</option>' + kept + rows;
}
function addEmp() { openModal(empForm(null)); }
window.hrTimeHint = (el) => { if (!el || !el.dataset) return; const sp = document.getElementById(el.dataset.hint); if (sp) sp.textContent = t12plain(el.value); };
window.hrPreset = (a, b) => { $('#f_sin').value = a; $('#f_sout').value = b; hrTimeHint($('#f_sin')); hrTimeHint($('#f_sout')); };
window.hrEditEmp = (id) => { const e = empById(id); if (e) openModal(empForm(e)); };
window.hrSaveEmp = async (id) => {
  const g = (i) => ($('#' + i).value || '').trim();
  const name = g('f_name'); if (!name) return toast('اكتب اسم الموظف', true);
  const fp = g('f_fp');
  const fpExtra = String(g('f_fp2') || '').split(/[,\s،]+/).map((c) => normCode(c)).filter(Boolean).filter((c) => c !== normCode(fp));
  const mine = [normCode(fp)].concat(fpExtra).filter(Boolean);
  if (new Set(mine).size !== mine.length) return toast('نفس الكود مكتوب مرتين في نفس الموظف', true);
  const clash = S.emps.find((e) => e.id !== id && codesOf(e).some((c) => mine.indexOf(c) > -1));
  if (clash) return toast('كود البصمة ده مستخدم لموظف تاني: ' + (clash.name || ''), true);
  const bal = Number(g('f_bal')); if (isNaN(bal) || bal < 0) return toast('رصيد الإجازات لازم يكون رقم', true);
  const tlId = g('f_tl'); const tl = tlId ? empById(tlId) : null;
  const data = { name, jobTitle: g('f_job'), department: g('f_dep'), phone: g('f_phone'), hireDate: g('f_hire'), fpCode: fp, fpCodes: fpExtra, status: g('f_status'), annualBalance: bal, shiftStart: g('f_sin') || DEF_IN, shiftEnd: g('f_sout') || DEF_OUT, graceMin: Math.max(0, Number(g('f_grace')) || 0), teamLeaderId: tlId || '', teamLeaderName: tl ? String(tl.name || '') : '', updatedAt: serverTimestamp() };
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
      /* إشعارات الموارد البشرية للإدارة فقط: الجرس بيخفي target='admin' عن أي حد مش أدمن */
      target: 'perm:canManageHR',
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
  const ym = monthOf(todayStr());
  openModal('<h2><span>' + esc(e.name) + '</span><button class="pill sm" onclick="hrClose()">إغلاق</button></h2>'
    + '<div class="kv"><div><span>الوظيفة</span><b style="font-size:14px">' + esc(e.jobTitle || '-') + '</b></div><div><span>القسم</span><b style="font-size:14px">' + esc(e.department || '-') + '</b></div><div><span>رقم الموبايل</span><b style="font-size:14px">' + num(e.phone || '-') + '</b></div><div><span>تاريخ التعيين</span><b style="font-size:14px">' + fmtDate(e.hireDate) + '</b></div><div><span>كود البصمة</span><b style="font-size:14px">' + num(codesOf(e).join(' / ') || '-') + '</b></div><div><span>الحالة</span><b style="font-size:14px">' + badge(effStatus(e)) + '</b></div><div><span>الدوام</span><b style="font-size:14px">' + shiftCell(e) + '</b></div></div>'
    + '<div class="fld" style="max-width:280px"><label>الشهر</label><select id="emp_ym" onchange="hrEmpMonth(\'' + id + '\', this.value)"><option value="' + ym + '">' + monthLabel(ym) + '</option></select></div>'
    + '<div id="empMonthBox"><div class="empty" style="padding:14px">جاري تحميل الشهر…</div></div>', true);
  hrEmpMonth(id, ym);
};
const MONTHS_FULL = ['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];
const monthLabel = (ym) => { const [y, m] = String(ym).split('-'); return MONTHS_FULL[Number(m) - 1] + ' ' + arDig(y); };
async function empAttRows(id) {
  S.empAtt = S.empAtt || {};
  if (S.empAtt[id]) return S.empAtt[id];
  const snap = await getDocs(query(collection(db, 'hr_attendance'), where('empId', '==', id)));
  S.empAtt[id] = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  return S.empAtt[id];
}
/* حساب وعرض شهر موظف واحد. نفس الأرقام والقواعد المستخدمة في ملف الموظف،
   ومستخدمة كمان في تبويب الحضور لما تختار موظف من القائمة. */
function empMonthParts(e, ym, rows, opts) {
  /* شكل شارة اليوم بيتحدد من اللي بينادي: ملف الموظف بيفضل على شكله القديم بالحرف،
     وشاشة الحضور بتستعمل شارات حالة اليوم (حاضر/متأخر/غائب/إجازة). الحساب واحد. */
  const badgeOf = (opts && opts.dayBadge) || lstat;
  /* تغطية الاستيراد: الشهر اللي مفيش استيراد بيغطيه مش بيتحسب غياب.
     undefined = محدش قال حاجة (السلوك القديم بالحرف)، null = مفيش تغطية، {from,to} = المدى المستورد. */
  const cov = (opts && opts.coverage !== undefined) ? opts.coverage : undefined;
  const inCov = (ds) => cov === undefined ? true : (!!cov && ds >= cov.from && ds <= cov.to);
  const hire = (e && e.hireDate) ? String(e.hireDate).slice(0, 10) : '';
  const beforeHire = (ds) => !!hire && ds < hire;
  const inMonth = rows.filter((r) => monthOf(r.date) === ym);
  /* موظف مالوش كود بصمة أصلاً: مفيش حضور مسجل ليه، وأيامه مش غياب. */
  const noDevice = codesOf(e).length === 0;
  const byDate = {}; inMonth.forEach((r) => { byDate[r.date] = r; });
  const lv = S.leaves.filter((l) => l.empId === e.id && l.status !== 'cancelled' && l.from <= ym + '-31' && l.to >= ym + '-01');
  const leaveOn = (d) => lv.find((l) => l.status === 'approved' && l.from <= d && l.to >= d);
  const pendingOn = (d) => lv.find((l) => (l.status === 'pending' || l.status === 'leader_approved') && l.from <= d && l.to >= d);
  const weekend = (Array.isArray(S.settings.weekend) ? S.settings.weekend : [5]);
  const [yy, mm] = ym.split('-').map(Number);
  const lastDay = new Date(yy, mm, 0).getDate();
  const today = todayStr();
  const body = [];
  let present = 0, hours = 0, lateMin = 0, extraMin = 0, leaveDays = 0, absent = 0;
  for (let d = 1; d <= lastDay; d++) {
    const ds = ym + '-' + pad(d);
    if (ds > today) break;
    const r = byDate[ds];
    const wd = new Date(yy, mm - 1, d).getDay();
    const isWk = weekend.indexOf(wd) > -1;
    /* اسم اليوم جنب التاريخ في نفس الخانة، ومعاه نفس wd اللي الحساب بيستعمله.
       ملف الموظف بيستعمل الشكل القديم من غير اسم اليوم. */
    const dl = (opts && opts.weekday) ? (DAYS[wd] + '، ' + fmtDate(ds)) : fmtDate(ds);
    /* زرار التعديل جوه خانة التاريخ: بيبعت اليوم معاه، وبيبان من غير تمرير على الموبايل. */
    const dlCell = '<td>' + dl + ((opts && opts.edit)
      ? ' <button class="pill sm" style="margin-inline-start:6px" onclick="hrEditDayOn(\'' + e.id + '\',\'' + ds + '\',\'month\')" title="صحّح وقت الحضور والانصراف أو حوّل الغياب لإجازة">تعديل</button>'
      : '') + '</td>';
    const ap = leaveOn(ds), pd = pendingOn(ds);
    if (r && r.checkIn) {
      present++; hours += Number(r.workedMin) || 0; lateMin += Number(r.lateMin) || 0; extraMin += Number(r.extraMin) || 0;
      body.push('<tr>' + dlCell + '<td>' + t12(r.checkIn) + '</td><td>' + (r.checkOut ? t12(r.checkOut) : '-') + '</td><td>' + num(Math.floor((r.workedMin || 0) / 60) + ':' + pad((r.workedMin || 0) % 60)) + '</td><td>' + num(r.lateMin || 0) + '</td><td>' + num(r.earlyMin || 0) + '</td><td>' + num(r.extraMin || 0) + '</td><td><span class="badge ' + badgeOf(r.dayStatus)[1] + '">' + badgeOf(r.dayStatus)[0] + '</span>' + (r.manual ? ' <span class="mini" style="font-size:11px;color:var(--mute)">يدوي</span>' : '') + '</td></tr>');
      continue;
    }
    if (ap) { leaveDays++; body.push('<tr>' + dlCell + '<td>-</td><td>-</td><td>-</td><td>-</td><td>-</td><td>-</td><td><span class="badge b-blue">إجازة</span></td></tr>'); continue; }
    if (isWk) {
      /* يوم راحة حسب إعداد الدوام: بيظهر بشارة راحة، ومش بيتحسب غياب ولا خصم.
         لو فيه بصمة مسجلة عليه، الفرع اللي فوق بيتعامل معاها قبل الوصول هنا. */
      if (opts && opts.weekendRows) body.push('<tr>' + dlCell + '<td>-</td><td>-</td><td>-</td><td>-</td><td>-</td><td>-</td><td><span class="badge b-gray">يوم راحة</span></td></tr>');
      continue;
    }
    if (r && r.dayStatus === 'leave') { leaveDays++; body.push('<tr>' + dlCell + '<td>-</td><td>-</td><td>-</td><td>-</td><td>-</td><td>-</td><td><span class="badge b-blue">إجازة</span></td></tr>'); continue; }
    if (pd) { body.push('<tr>' + dlCell + '<td>-</td><td>-</td><td>-</td><td>-</td><td>-</td><td>-</td><td><span class="badge b-amber">إجازة بانتظار الاعتماد</span></td></tr>'); continue; }
    if (!inCov(ds)) {
      /* برّه مدى الاستيراد: مفيش بيانات، وده مش غياب ومش بيتحسب في الإجمالي. */
      const lbl = beforeHire(ds) ? 'قبل التعيين' : 'لم يُستورد';
      body.push('<tr>' + dlCell + '<td>-</td><td>-</td><td>-</td><td>-</td><td>-</td><td>-</td><td><span class="badge b-gray">' + lbl + '</span></td></tr>');
      continue;
    }
    if (noDevice) continue;
    absent++;
    body.push('<tr>' + dlCell + '<td>-</td><td>-</td><td>-</td><td>-</td><td>-</td><td>-</td><td><span class="badge b-red">غائب</span></td></tr>');
  }
  const lvRows = lv.map((l) => '<tr><td>' + LTYPE[l.type] + '</td><td>' + fmtDate(l.from) + '</td><td>' + fmtDate(l.to) + '</td><td>' + num(l.days) + '</td><td><span class="badge ' + lstat(l.status)[1] + '">' + lstat(l.status)[0] + '</span></td></tr>').join('');
  const kv = '<div class="kv" style="margin-top:6px">'
    + '<div><span>أيام الحضور</span><b>' + num(present) + '</b></div>'
    + '<div><span>إجمالي الساعات</span><b>' + num(Math.floor(hours / 60) + ':' + pad(hours % 60)) + '</b></div>'
    + '<div><span>دقائق التأخير</span><b>' + num(lateMin) + '</b></div>'
    + '<div><span>دقائق الوقت الإضافي</span><b>' + num(extraMin) + '</b></div>'
    + '<div><span>أيام إجازة</span><b>' + num(leaveDays) + '</b></div>'
    + '<div><span>أيام غياب</span><b>' + num(absent) + '</b></div></div>';
  const wrapStyle = (!opts || opts.scroll !== false) ? ' style="max-height:320px;overflow:auto"' : '';
  const table = '<div class="tbl-wrap"' + wrapStyle + '><table class="t"><thead><tr><th>التاريخ</th><th>حضور</th><th>انصراف</th><th>ساعات العمل</th><th>تأخير (د)</th><th title="الخروج قبل ما يكمّل ٨ ساعات من وقت الحضور">نقص عن ٨ ساعات (د)</th><th>إضافي بعد 20:00 (د)</th><th>حالة اليوم</th></tr></thead><tbody>'
    + (body.join('') || '<tr><td colspan="8" class="empty">' + (noDevice ? 'مش على جهاز البصمة' : 'مفيش حركة في الشهر ده') + '</td></tr>') + '</tbody></table></div>';
  const leaves = '<div style="margin-top:10px;font-size:13px;font-weight:700">إجازات الشهر</div>'
    + '<table class="t"><thead><tr><th>النوع</th><th>من</th><th>إلى</th><th>أيام</th><th>الحالة</th></tr></thead><tbody>' + (lvRows || '<tr><td colspan="5" class="empty">مفيش إجازات في الشهر ده</td></tr>') + '</tbody></table>';
  const note = cov === undefined ? '' : (cov === null
    ? '<div class="note soft">بصمة الشهر ده لسه ما اترفعتش. البصمة بتتسحب آخر الشهر، فالأيام مش بتتحسب غياب. الأيام اللي عليها إجازة مسجلة بتظهر إجازة زي ما هي.</div>'
    : ((cov.from > ym + '-01' || cov.to < ym + '-' + pad(lastDay))
      ? '<div class="note soft">البصمة مستوردة من ' + fmtDate(cov.from) + ' إلى ' + fmtDate(cov.to) + '. الأيام اللي برّه المدى ده لسه ما اترفعتش، ومش بتتحسب غياب.</div>'
      : ''));
  const devNote = noDevice ? '<div class="note soft">مش على جهاز البصمة: الموظف ده مالوش كود على جهاز البصمة، فمفيش حضور مسجل ليه وأيام الشهر مش بتتحسب غياب. أول ما كوده يتضاف على الجهاز ويتعمل استيراد، الحضور هيظهر هنا.</div>' : '';
  return { kv: kv, table: table, leaves: leaves, note: devNote + note };
}

window.hrEmpMonth = async (id, ym) => {
  const e = empById(id), box = $('#empMonthBox'); if (!e || !box) return;
  box.innerHTML = '<div class="empty" style="padding:14px">جاري تحميل الشهر…</div>';
  try {
    const rows = await empAttRows(id);
    await ensureImpCov();
    const months = [...new Set(rows.map((r) => monthOf(r.date)))].sort().reverse();
    const cur = monthOf(todayStr());
    const opts = (months.indexOf(cur) < 0 ? [cur].concat(months) : months).map((m) => {
      const n = rows.filter((r) => monthOf(r.date) === m).length;
      return '<option value="' + m + '"' + (m === ym ? ' selected' : '') + '>' + monthLabel(m) + (n ? ' — ' + arDig(n) + ' يوم' : ' — مفيش بيانات') + '</option>';
    }).join('');
    const sel = $('#emp_ym'); if (sel) sel.innerHTML = opts;
    /* نفس تغطية الاستيراد اللي شاشة الحضور بتستعملها، عشان الشاشتين يقولوا نفس الكلام عن نفس اليوم. */
    const p = empMonthParts(e, ym, rows, { coverage: monthCoverage(ym) });
    box.innerHTML = (p.note || '') + p.kv + p.table + p.leaves;
  } catch (err) {
    box.innerHTML = '<div class="empty" style="padding:14px;color:#b00">مقدرتش أقرا حضور الموظف: ' + esc(String((err && (err.code || err.message)) || err)) + '</div>';
  }
};

/* ---------- attendance ---------- */
const DEF_IN = '11:00', DEF_OUT = '19:00';
const shiftOf = (e) => ({ start: (e && e.shiftStart) || DEF_IN, end: (e && e.shiftEnd) || DEF_OUT, dflt: !(e && e.shiftStart && e.shiftEnd) });
/* يوم العمل = ٨ ساعات من وقت الحضور الفعلي (مش من بداية ثابتة).
   نافذة البداية (11:00 - 12:00) والـ٨ ساعات إعدادات في شاشة إعدادات الدوام.
   التأخير = الحضور بعد (بداية دوام الموظف نفسه + الوقت المسموح بتاعه).
   نقص الساعات = الخروج قبل (الحضور + ٨ ساعات) — يعني اللي ناقص من يوم العمل، مش الفرق عن نهاية الدوام.
   الوقت الإضافي = أي دقيقة بعد إغلاق الشركة (نهاية النافذة + ٨ ساعات = 20:00). مش أوفرتايم ومش بيتصرف. */
const DEF_WIN_END = '12:00';
const winCfg = () => ({
  start: toMin(S.settings.windowStart || DEF_IN),
  end: toMin(S.settings.windowEnd || DEF_WIN_END),
  hours: Number(S.settings.workHours) || 8
});
const graceOf = (e) => { const g = e && e.graceMin; return Number(g === null || g === undefined || g === '' ? S.settings.grace : g) || 0; };
function calcDay(inT, outT, e) {
  const cfg = winCfg(), sh = shiftOf(e);
  const inMin = toMin(inT), outMin = toMin(outT);
  if (inMin === null) return { lateMin: 0, workedMin: 0, earlyMin: 0, extraMin: 0, overtimeMin: 0, dayStatus: 'present' };
  const startRef = toMin(sh.start);
  const lateMin = Math.max(0, inMin - (startRef + graceOf(e)));
  const expectedOut = inMin + cfg.hours * 60;
  const workedMin = outMin === null ? 0 : Math.max(0, outMin - inMin);
  const earlyMin = outMin === null ? 0 : Math.max(0, expectedOut - outMin);
  const extraMin = outMin === null ? 0 : Math.max(0, outMin - (cfg.end + cfg.hours * 60));
  return { lateMin, workedMin, earlyMin, extraMin, overtimeMin: 0, dayStatus: lateMin > 0 ? 'late' : 'present' };
}
const DSTAT = { present: ['حاضر', 'b-green'], late: ['متأخر', 'b-amber'], absent: ['غائب', 'b-red'], leave: ['إجازة', 'b-amber'] };
function shiftCell(e) { const x = shiftOf(e); return 'من ' + t12(x.start) + ' إلى ' + t12(x.end) + (x.dflt ? ' <span style="font-size:11px;color:var(--mute)">(افتراضي)</span>' : ''); }
/* اختيار موظف واحد من نفس شاشة الحضور: بيعرض شهره كله هنا بدل جدول اليوم */
function attEmpPicker() {
  if (!S.canHR) return '';   /* نفس صلاحية شاشة الحضور: canManageHR */
  const list = S.emps.filter((e) => e.status !== 'suspended');
  const opts = '<option value=""' + (S.attEmp ? '' : ' selected') + '>كل الموظفين</option>'
    + list.map((e) => '<option value="' + e.id + '"' + (S.attEmp === e.id ? ' selected' : '') + '>' + esc(e.name) + (e.department ? ' — ' + esc(e.department) : '') + '</option>').join('');
  return '<span style="font-weight:700;font-size:13px">الموظف:</span>'
    + '<select id="attEmp" onchange="hrAttPick(this.value)" title="اختار موظف لعرض شهره كله هنا، أو سيب «كل الموظفين» لعرض اليوم زي ما هو" style="background:var(--field);border:1px solid var(--line);border-radius:12px;padding:7px 10px;max-width:240px">' + opts + '</select>';
}
function viewAttMonth() {
  const e = empById(S.attEmp);
  if (!e) { S.attEmp = ''; return viewAtt(); }
  const ym = S.attMonth || monthOf(S.attDate);
  const sh = shiftOf(e);
  const head = '<div class="filters">'
    + '<span style="font-weight:700;font-size:13px">الشهر:</span><input type="month" id="attm" value="' + ym + '" onchange="hrAttMonth(this.value)" style="background:var(--field);border:1px solid var(--line);border-radius:12px;padding:7px 10px" title="الشهر المعروض">'
    + '<span style="color:var(--mute);font-weight:600;font-size:12px">' + monthLabel(ym) + '</span>'
    + attEmpPicker()
    + '<button class="pill sm" onclick="hrSettings()" style="margin-inline-start:auto" title="أيام الراحة الأسبوعية ودقائق السماح المستخدمة في حساب التأخير">إعدادات الدوام</button></div>';
  const title = '<div class="panel" style="padding-bottom:0"><h3>' + esc(e.name)
    + ' <span class="mini" style="font-size:12px;color:var(--mute);font-weight:600">' + (e.department ? esc(e.department) + ' · ' : '') + 'من ' + t12(sh.start) + ' إلى ' + t12(sh.end) + ' · سماح ' + num(graceOf(e)) + ' د</span></h3></div>';
  const foot = '<div class="tfoot"><span>نفس أرقام الشاشة: يوم العمل ' + num(winCfg().hours) + ' ساعات من وقت الحضور، والتأخير بعد بداية دوام الموظف + الوقت المسموح بتاعه. الشهر كله لموظف واحد من غير ما تفتح ملفه.</span><span>الجهاز هو مصدر الحضور. الشاشة للمراجعة والتصحيح.</span></div>';
  if (S.attEmpErr) return head + '<div class="card">' + title + '<div class="empty" style="padding:14px;color:#b00">مقدرتش أقرا حضور الموظف: ' + esc(String((S.attEmpErr && (S.attEmpErr.code || S.attEmpErr.message)) || S.attEmpErr)) + '</div></div>';
  if (!S.attEmpRows) return head + '<div class="card">' + title + '<div class="empty" style="padding:14px">جاري تحميل الشهر…</div></div>';
  const p = empMonthParts(e, ym, S.attEmpRows, { dayBadge: (k) => DSTAT[k] || DSTAT.present, scroll: false, weekday: true, weekendRows: true, edit: true, coverage: monthCoverage(ym) });
  return head + '<div class="card">' + title + (p.note || '') + p.kv + p.table + p.leaves + foot + '</div>';
}
/* تغطية الاستيراد: من hr_imports لو اتقرأ، وإلا من نفس إشارة تاب المرتبات (أي صف حضور في الشهر). */
let IMP_TRIED = false;
async function ensureImpCov() {
  if (IMP_TRIED) return;
  IMP_TRIED = true;
  try {
    const snap = await getDocs(collection(db, 'hr_imports'));
    S.impCov = snap.docs.map((d) => d.data()).filter((x) => x && x.from && x.to).map((x) => ({ from: String(x.from).slice(0, 10), to: String(x.to).slice(0, 10) }));
  } catch (e) { S.impCov = null; }
}
function monthCoverage(ym) {
  if (Array.isArray(S.impCov)) {
    const hit = S.impCov.filter((x) => x && x.from <= ym + '-31' && x.to >= ym + '-01');
    if (!hit.length) return null;
    let from = hit[0].from, to = hit[0].to;
    hit.forEach((x) => { if (x.from < from) from = x.from; if (x.to > to) to = x.to; });
    return { from: from, to: to };
  }
  if (S.impCov === null) {
    /* مقدرناش نقرا سجل الاستيراد: نرجع لإشارة تاب المرتبات */
    const has = Object.values(S.att).some((r) => r && monthOf(r.date) === ym);
    return has ? undefined : null;
  }
  return undefined;
}
window.hrAttPick = async (id) => {
  S.attEmp = id || ''; S.attEmpRows = null; S.attEmpErr = '';
  if (!S.attEmp) { render(); return; }
  if (!S.attMonth) S.attMonth = monthOf(S.attDate);
  render();
  try { S.attEmpRows = await empAttRows(S.attEmp); } catch (e) { S.attEmpErr = e; }
  await ensureImpCov();
  render();
};
window.hrAttMonth = async (ym) => {
  S.attMonth = ym || monthOf(S.attDate); S.attEmpRows = null; S.attEmpErr = ''; render();
  if (!S.attEmp) return;
  try { S.attEmpRows = await empAttRows(S.attEmp); } catch (e) { S.attEmpErr = e; }
  await ensureImpCov();
  render();
};

function viewAtt() {
  if (S.attEmp && S.canHR) return viewAttMonth();
  const d = S.attDate;
  const ym = monthOf(d);
  const loaded = !!S.attDays[d] || !!S.attMonths[ym];
  const dayHasData = S.emps.some((e) => S.att[e.id + '_' + d]);
  const rows = S.emps.filter((e) => e.status !== 'suspended' || S.att[e.id + '_' + d]).map((e) => {
    const r = S.att[e.id + '_' + d];
    let st;
    if (r) { const x = DSTAT[r.dayStatus] || DSTAT.present; st = '<span class="badge ' + x[1] + '">' + x[0] + (r.manual ? ' (يدوي)' : '') + '</span>'; }
    else if (approvedLeaveOn(e.id, d)) st = '<span class="badge b-amber">في إجازة</span>';
    else if (isWeekend(d)) st = '<span class="badge b-gray">راحة أسبوعية</span>';
    else if (!dayHasData) st = '<span class="badge b-gray">لم يُستورد</span>';
    else if (!codesOf(e).length) st = '<span class="badge b-gray">مش على جهاز البصمة</span>';
    else st = '<span class="badge b-red">لا توجد بصمة</span>';
    const hm = (m) => (m === null || m === undefined || m === '' ? '-' : Math.floor(Number(m) / 60) + ':' + pad(Number(m) % 60));
    const mins = (m) => (r && m !== null && m !== undefined ? num(m) : '-');
    return '<tr><td class="name">' + esc(e.name) + '</td><td>' + esc(e.department) + '</td><td>' + shiftCell(e) + '<div class="mini" style="font-size:11px;color:var(--mute)">سماح ' + num(graceOf(e)) + ' د' + (e.graceMin === undefined || e.graceMin === null || e.graceMin === '' ? ' <span style="font-size:10px;color:var(--mute)">(افتراضي)</span>' : '') + '</div></td><td>' + (r && r.checkIn ? t12(r.checkIn) : '-') + '</td><td>' + (r && r.checkOut ? t12(r.checkOut) : '-') + '</td><td>' + (r ? num(hm(r.workedMin)) : '-') + '</td><td>' + mins(r ? r.lateMin : null) + '</td><td>' + mins(r ? r.earlyMin : null) + '</td><td>' + mins(r ? r.extraMin : null) + '</td><td>' + st + '</td><td><button class="pill sm" onclick="hrEditDay(\'' + e.id + '\')" title="تصحيح حضور اليوم ده يدويًا">تعديل</button></td></tr>';
  }).join('');
  const unk = S.unknown.length ? '<div class="card panel"><h3 title="أكواد ظهرت في ملف البصمة ومش مربوطة بأي موظف. ضيف الكود في ملف الموظف وأعد الاستيراد.">غير معروف (' + S.unknown.length + ')</h3><table class="t"><thead><tr><th>الكود</th><th>الاسم في الملف</th><th>أيام</th><th>آخر ملف</th><th></th></tr></thead><tbody>'
    + S.unknown.map((u) => '<tr><td>' + num(u.code) + '</td><td>' + esc(u.name || '-') + '</td><td>' + num(u.days || 0) + '</td><td>' + esc(u.lastFile || '') + '</td><td><button class="pill sm" onclick="hrDropUnknown(\'' + esc(u.id) + '\')" title="شيل الكود من القائمة (هيظهر تاني لو اتكرر في ملف جديد)">حذف من القائمة</button></td></tr>').join('') + '</tbody></table></div>' : '';
  const li = S.lastImport ? '<div class="res">' + S.lastImport + '</div>' : '';
  const pend = S.pending ? pendingHtml() : '';
  return strip() + li + pend
    + '<div class="filters"><span style="font-weight:700;font-size:13px">اليوم:</span><input type="date" id="attd" value="' + d + '" onchange="hrAttDate(this.value)" style="background:var(--field);border:1px solid var(--line);border-radius:12px;padding:7px 10px" title="اختر اليوم لعرض حضوره">'
    + '<span style="color:var(--mute);font-weight:600;font-size:12px">' + DAYS[parseYmd(d).getDay()] + '</span>'
    + attEmpPicker()
    + '<button class="pill sm" onclick="hrSettings()" style="margin-inline-start:auto" title="أيام الراحة الأسبوعية ودقائق السماح المستخدمة في حساب التأخير">إعدادات الدوام</button></div>'
    + (loaded ? '' : '<div class="empty">جاري التحميل...</div>')
    + '<div class="card"><div class="tbl-wrap"><table class="t"><thead><tr><th>الموظف</th><th>القسم</th><th>الدوام والسماح</th><th>حضور</th><th>انصراف</th><th>ساعات العمل</th><th>تأخير (د)</th><th title="الخروج قبل ما يكمّل ٨ ساعات من وقت الحضور">نقص عن ٨ ساعات (د)</th><th>وقت إضافي بعد 20:00 (د)</th><th>حالة اليوم</th><th>إجراءات</th></tr></thead><tbody>' + (rows || '<tr><td colspan="11" class="empty">مفيش موظفين</td></tr>') + '</tbody></table></div>'
    + '<div class="tfoot"><span>يوم العمل ' + num(winCfg().hours) + ' ساعات من وقت الحضور. نافذة البداية ' + t12(S.settings.windowStart || DEF_IN) + ' إلى ' + t12(S.settings.windowEnd || DEF_WIN_END) + '. التأخير بعد بداية دوام الموظف + الوقت المسموح بتاعه. الوقت الإضافي بعد ' + t12(String(Math.floor((winCfg().end + winCfg().hours * 60) / 60)).padStart(2, '0') + ':' + pad((winCfg().end + winCfg().hours * 60) % 60)) + ' بيتسجل للعلم بس ومش بيتحول لأوفرتايم.</span><span>الجهاز هو مصدر الحضور. الشاشة للمراجعة والتصحيح.</span></div></div>' + unk;
}
window.hrAttDate = async (v) => { if (!parseYmd(v)) return; S.attDate = v; render(); await ensureDay(v); render(); };
window.hrDropUnknown = async (id) => { try { await deleteDoc(doc(db, 'hr_unknown_codes', id)); S.unknown = S.unknown.filter((u) => u.id !== id); render(); } catch (e) { toast('اترفض: ' + (e.code || e.message), true); } };
window.hrSettings = () => {
  const wk = (i) => '<label style="margin-inline-end:10px;font-weight:700"><input type="checkbox" class="wk" value="' + i + '"' + (S.settings.weekend.includes(i) ? ' checked' : '') + '> ' + DAYS[i] + '</label>';
  openModal('<h2><span>إعدادات الدوام</span><button class="pill sm" onclick="hrClose()">إغلاق</button></h2><div class="fld"><label>أيام الراحة الأسبوعية (مش بتتحسب في أيام الإجازة)</label><div>' + [6, 0, 1, 2, 3, 4, 5].map(wk).join('') + '</div></div><div class="grid2"><div class="fld"><label>بداية نافذة الحضور</label><input id="s_win_start" type="time" value="' + esc(S.settings.windowStart || DEF_IN) + '" data-hint="h_ws" oninput="hrTimeHint(this)"><span class="hint" id="h_ws">' + t12plain(S.settings.windowStart || DEF_IN) + ' — أول وقت يقدر الموظف يبدأ فيه.</span></div><div class="fld"><label>آخر بداية مسموحة</label><input id="s_win_end" type="time" value="' + esc(S.settings.windowEnd || DEF_WIN_END) + '" data-hint="h_we" oninput="hrTimeHint(this)"><span class="hint" id="h_we">' + t12plain(S.settings.windowEnd || DEF_WIN_END) + ' — اللي يبدأ في آخر النافذة يخلص بعدها بـ٨ ساعات.</span></div></div><div class="grid2"><div class="fld"><label>عدد ساعات يوم العمل</label><input id="s_hours" type="number" min="1" max="24" step="0.5" value="' + (Number(S.settings.workHours) || 8) + '"><span class="hint">بتتحسب من وقت الحضور الفعلي.</span></div><div class="fld"><label>الوقت المسموح الافتراضي (دقيقة)</label><input id="s_grace" type="number" min="0" step="1" value="' + (S.settings.grace || 0) + '"><span class="hint">بيتطبق على الموظف اللي مالهوش وقت مسموح في ملفه.</span></div></div><div class="hint" style="font-size:12px;color:var(--mute);font-weight:600">مواعيد الدوام بتتحدد لكل موظف في ملفه. التغيير بيأثر على الاستيرادات الجاية، مش على الأيام المسجلة.</div><div class="mfoot"><button class="pill primary" onclick="hrSaveSettings()">حفظ</button></div>');
};
window.hrSaveSettings = async () => {
  const s = { grace: Math.max(0, Number($('#s_grace').value) || 0), windowStart: $('#s_win_start').value || DEF_IN, windowEnd: $('#s_win_end').value || DEF_WIN_END, workHours: Math.max(1, Number($('#s_hours').value) || 8), weekend: [...document.querySelectorAll('.wk:checked')].map((c) => Number(c.value)) };
  try { await setDoc(doc(db, 'hr_settings', 'main'), s); S.settings = s; closeModal(); render(); toast('تم الحفظ'); } catch (e) { toast('اترفض: ' + (e.code || e.message), true); }
};
/* فتح تعديل اليوم على تاريخ محدد: الشهر بيبعت اليوم، واليومية بتبعت تاريخها. */
window.hrEditDayOn = (empId, date, from) => {
  if (!S.canHR) return toast('مالكش صلاحية تعديل الحضور', true);
  if (!parseYmd(date)) return;
  S.editDate = date; S.editFrom = from || 'day';
  /* الشهر بيحمّل صفوفه في كاش الشهر (S.attEmpRows)، مش في كاش اليومية (S.att).
     فبنقرا الصف من المكان اللي الشاشة اللي فتحت المودال بتقرا منه. */
  const id0 = empId + '_' + date;
  let row0 = S.att[id0] || null;
  if (!row0 && Array.isArray(S.attEmpRows)) row0 = S.attEmpRows.filter((x) => x && x.empId === empId && x.date === date)[0] || null;
  /* لقطة الصف وقت الفتح: الحفظ بيقارن بيها عشان ميكتبش فوق تعديل حد تاني. */
  S.editSnap = row0 ? JSON.parse(JSON.stringify(row0)) : null;
  const e = empById(empId), d = date, r = row0 || {};
  openModal('<h2><span>' + esc(e.name) + ' - ' + fmtDate(d) + '</span><button class="pill sm" onclick="hrClose()">إغلاق</button></h2><div class="grid2"><div class="fld"><label>حضور</label><input id="d_in" type="time" value="' + esc(r.checkIn || '') + '" data-hint="h_din" oninput="hrTimeHint(this)"><span class="hint" id="h_din">' + t12plain(r.checkIn || '') + '</span></div><div class="fld"><label>انصراف</label><input id="d_out" type="time" value="' + esc(r.checkOut || '') + '" data-hint="h_dout" oninput="hrTimeHint(this)"><span class="hint" id="h_dout">' + t12plain(r.checkOut || '') + '</span></div></div>'
    + '<div class="fld"><label>حالة اليوم</label><select id="d_st"><option value="auto">حضور (التأخير والإضافي من الأوقات)</option><option value="absent"' + (r.dayStatus === 'absent' ? ' selected' : '') + '>غائب</option><option value="leave"' + (r.dayStatus === 'leave' ? ' selected' : '') + '>إجازة (تسجيل في الحضور بس — مش طلب إجازة ولا خصم من الرصيد)</option></select></div>'
    + '<div class="hint" style="font-size:12px;color:var(--mute);font-weight:600">التعديل اليدوي بيتحمي: إعادة استيراد الملف مش هتكتب فوقه. «إجازة» هنا بتسجّل اليوم في الحضور بس، وطلب الإجازة ورصيد الموظف بيتظبطوا من تاب الإجازات.</div><div class="mfoot"><button class="pill primary" onclick="hrSaveDay(\'' + empId + '\')">حفظ</button>' + (r.id && S.editFrom !== 'month' ? '<button class="pill danger" onclick="hrDelDay(\'' + empId + '\')" title="مسح سجل اليوم ده">مسح السجل</button>' : '') + '</div>');
};
window.hrSaveDay = async (empId) => {
  const e = empById(empId), d = S.editDate || S.attDate, st = $('#d_st').value, inT = $('#d_in').value, outT = $('#d_out').value;
  let rec;
  if (st === 'auto') { if (!inT) return toast('اكتب وقت الحضور', true); rec = { checkIn: inT, checkOut: outT || '', ...calcDay(inT, outT, e) }; }
  else rec = { checkIn: inT || '', checkOut: outT || '', lateMin: 0, overtimeMin: 0, dayStatus: st };
  const id = empId + '_' + d;
  const sameVal = (a, b) => String(a === undefined || a === null ? '' : a) === String(b === undefined || b === null ? '' : b);
  let full = null;
  try {
    /* معاملة واحدة: بنقرا الصف الحالي، بنقارن باللي المستخدم شافه، وبعدين بنكتب.
       لو حد عدّل نفس اليوم في الوقت ده، الحفظ بيقف بدل ما يكتب فوقه. */
    await runTransaction(db, async (tx) => {
      const ref = doc(db, 'hr_attendance', id);
      const snap = await tx.get(ref);
      const cur = snap.exists() ? snap.data() : null;
      const seen = S.editSnap || null;
      if (!!cur !== !!seen || (cur && (!sameVal(cur.checkIn, seen.checkIn) || !sameVal(cur.checkOut, seen.checkOut) || !sameVal(cur.dayStatus, seen.dayStatus) || !!cur.manual !== !!seen.manual))) {
        const err = new Error('CHANGED'); throw err;
      }
      full = { empId, empName: e.name, date: d, ...rec, manual: true, source: 'manual', updatedAt: serverTimestamp() };
      /* البصمات وأول وقت مستورد بيتاخدوا من الصف الحالي، مش من لقطة قديمة. */
      const pun = (cur && cur.punches) || (seen && seen.punches);
      if (Array.isArray(pun) && pun.length) full.punches = pun;
      const ic = (cur && cur.importedCheckIn) || (seen && seen.importedCheckIn) || (cur && cur.source !== 'manual' ? cur.checkIn : '');
      const oc = (cur && cur.importedCheckOut) || (seen && seen.importedCheckOut) || (cur && cur.source !== 'manual' ? cur.checkOut : '');
      if (ic) full.importedCheckIn = ic;
      if (oc) full.importedCheckOut = oc;
      full.editedByUid = (S.user && S.user.uid) || ''; full.editedAtIso = new Date().toISOString();
      tx.set(ref, full);
    });
    S.att[id] = { id, ...full };
    /* نفس الصف بيتحدّث في كاش الشهر عشان الجدول يعرض القيمة الجديدة من غير إعادة تحميل. */
    if (S.editFrom === 'month' && Array.isArray(S.attEmpRows)) {
      const ix = S.attEmpRows.findIndex((x) => x && x.empId === empId && x.date === d);
      if (ix > -1) S.attEmpRows[ix] = { id, ...full }; else S.attEmpRows.push({ id, ...full });
    }
    S.editDate = null; S.editSnap = null; S.editFrom = null; closeModal(); render(); toast('تم الحفظ');
  } catch (er) {
    if (String(er && er.message) === 'CHANGED') return toast('اليوم ده اتغيّر بعد ما فتحت الشاشة. اقفل وافتحه تاني عشان تشوف آخر قيمة.', true);
    toast('اترفض: ' + (er.code || er.message), true);
  }
};
window.hrDelDay = async (empId) => { if (!S.canHR) return toast('مالكش صلاحية تعديل الحضور', true); const id = empId + '_' + (S.editDate || S.attDate); try { await deleteDoc(doc(db, 'hr_attendance', id)); delete S.att[id]; closeModal(); render(); } catch (e) { toast('اترفض: ' + (e.code || e.message), true); } };

window.hrEditDay = (empId) => window.hrEditDayOn(empId, S.attDate, 'day');

/* ---------- fingerprint import ---------- */
let DT_ORDER = null;
function detectOrder(rows) {
  for (let i = 0; i < Math.min(rows.length, 200); i++) {
    for (const v of (rows[i] || [])) {
      if (v === null || v === undefined) continue;
      const m = /^\s*(\d{1,2})[-\/.](\d{1,2})[-\/.]\d{2,4}/.exec(String(v));
      if (!m) continue;
      const a = +m[1], b = +m[2];
      if (a > 12 && b <= 12) { DT_ORDER = 'DMY'; return; }
      if (b > 12 && a <= 12) { DT_ORDER = 'MDY'; return; }
    }
  }
  DT_ORDER = DT_ORDER || 'DMY';
}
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
    /* ترتيب التاريخ بيتحدد من الملف نفسه (شهر/يوم/سنة ولا يوم/شهر/سنة) قبل ما نقرأ الصفوف */
    let dd, mm;
    if (DT_ORDER === 'MDY') { mm = a; dd = b; } else if (DT_ORDER === 'DMY') { dd = a; mm = b; }
    else { dd = a; mm = b; if (mm > 12 && dd <= 12) { dd = b; mm = a; } }
    date = y + '-' + pad(mm) + '-' + pad(dd);
  }
  const t = /(\d{1,2}):(\d{2})(?::\d{2})?\s*([AaPp][Mm]|[صم])?/.exec(s.replace(date ? /(\d{1,4}[-\/.]\d{1,2}[-\/.]\d{1,4})/ : /$^/, ''));
  if (t) { let h = +t[1]; const ap = (t[3] || '').toLowerCase(); if ((ap === 'pm' || ap === 'م') && h < 12) h += 12; if ((ap === 'am' || ap === 'ص') && h === 12) h = 0; time = pad(h) + ':' + t[2]; }
  if (!date && !time) return null;
  return { date, time };
}
/* الجهاز بيكتب عناوين الأعمدة بترميز قديم فبتوصل مشوّشة، فمش بنعتمد على اسم العمود:
   بنلاقي عمود التاريخ والوقت وعمود كود الموظف من محتواهم. */
function sniffCols(rows) {
  const body = rows.slice(0, 60).filter((r) => r && r.some((c) => c !== '' && c !== null && c !== undefined));
  if (body.length < 3) return null;
  const ncol = Math.max.apply(null, body.map((r) => r.length));
  const stats = [];
  for (let c = 0; c < ncol; c++) {
    let dtOk = 0, numOk = 0, filled = 0; const vals = new Set();
    body.forEach((r) => {
      const v = r[c]; if (v === '' || v === null || v === undefined) return;
      filled++;
      const t = String(v).trim();
      const d = parseDT(v);
      if (d && d.date && d.time) dtOk++;
      if (/^\d{1,4}(\.0+)?$/.test(t)) numOk++;
      vals.add(t);
    });
    stats.push({ c, filled, dtOk, numOk, distinct: vals.size });
  }
  const dtCol = stats.filter((x) => x.filled && x.dtOk / x.filled >= 0.6).sort((a, b) => b.dtOk - a.dtOk)[0];
  if (!dtCol) return null;
  const codeCol = stats.filter((x) => x.c !== dtCol.c && x.filled && x.numOk / x.filled >= 0.8 && x.distinct > 1 && x.distinct <= Math.max(3, Math.floor(x.filled * 0.5)))
    .sort((a, b) => b.distinct - a.distinct)[0];
  if (!codeCol) return null;
  const nameCol = stats.filter((x) => x.c !== dtCol.c && x.c !== codeCol.c && x.filled && x.distinct > 1 && x.numOk / x.filled < 0.5).sort((a, b) => b.distinct - a.distinct)[0];
  const hi = rows.findIndex((r) => r && r.some((c) => c !== '' && c !== null && c !== undefined));
  return { code: codeCol.c, name: nameCol ? nameCol.c : -1, dt: dtCol.c, date: -1, time: -1, inn: -1, out: -1, hi: Math.max(0, hi) };
}
function parseFile(rows) {
  detectOrder(rows);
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
  if (!map) map = sniffCols(rows);
  if (!map) return { error: 'مش قادر أتعرف على أعمدة الملف. لازم يكون فيه عمود لكود الموظف وعمود للتاريخ والوقت.' };
  const punches = []; let ignored = 0, total = 0;
  const startAt = (map.hi !== undefined && map.hi !== null ? map.hi : hi) + 1;
  for (let i = startAt; i < rows.length; i++) {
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
    /* كل البصمات محفوظة كدليل: الأولى حضور، الأخيرة انصراف، واللي في النص مش بيتحسب ومش بيضيع */
    return { code: x.code, name: x.name, date: x.date, checkIn: inT, checkOut: outT, punches: t };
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
    const byCode = {}; S.emps.forEach((e) => { codesOf(e).forEach((c) => { if (!byCode[c]) byCode[c] = e; }); });
    const stat = { rows: res.total, ignored: res.ignored, matchedRows: 0, unknownRows: 0, created: 0, changed: 0, same: 0, manual: 0 };
    const writes = [], unk = {}, matched = new Set();
    res.punches.forEach((p) => { if (byCode[p.code]) stat.matchedRows++; else stat.unknownRows++; });
    days.forEach((d) => {
      const e = byCode[d.code];
      if (!e) { const u = unk[d.code] = unk[d.code] || { code: d.code, name: '', days: 0, rows: 0 }; u.days++; if (d.name) u.name = d.name; return; }
      matched.add(d.code);
      const id = e.id + '_' + d.date, old = existing[id];
      const rec = { empId: e.id, empName: e.name, date: d.date, checkIn: d.checkIn, checkOut: d.checkOut, punches: d.punches || [], ...calcDay(d.checkIn, d.checkOut, e), manual: false, source: 'import', importFile: f.name };
      if (old && old.manual) { stat.manual++; return; }
      if (!old) { stat.created++; writes.push({ id, rec }); }
      else if (old.checkIn !== rec.checkIn || old.checkOut !== rec.checkOut || old.lateMin !== rec.lateMin || old.extraMin !== rec.extraMin || old.workedMin !== rec.workedMin || old.dayStatus !== rec.dayStatus) { stat.changed++; writes.push({ id, rec }); }
      else stat.same++;
    });
    res.punches.forEach((p) => { if (unk[p.code]) unk[p.code].rows++; });
    S.pending = { stat, writes, unk: Object.values(unk), matched: [...matched], file: f.name, from: dates[0], to: dates[dates.length - 1], base: existing };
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
    /* كل صف اتكتب معروف عندنا، والمدى اللي الملف بيغطيه اتقرا قبل الحفظ (p.base).
       فبنحدّث الكاش في الذاكرة بدل ما نعيد قراءة الشهور من السيرفر. */
    if (p.base) Object.keys(p.base).forEach((k) => { if (!S.att[k]) S.att[k] = p.base[k]; });
    for (let dd = new Date(parseYmd(p.from)); dd <= parseYmd(p.to); dd.setDate(dd.getDate() + 1)) { S.attDays[ymd(dd)] = true; }
    /* شهر اتغيّر فيه بيانات: تاب المرتبات يقراه من جديد لما يتفتح، مش دلوقتي. */
    delete S.attMonths[monthOf(p.from)]; delete S.attMonths[monthOf(p.to)];
    S.pending = null;
    /* الشهر اللي لسه اتستورد لازم يبان مستورد فورًا: بنقرا التغطية من جديد بدل الكاش القديم. */
    S.impCov = undefined; IMP_TRIED = false; await ensureImpCov();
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
    const behalf = l.onBehalf ? '<div class="mini" style="font-size:11px;color:var(--acc)">بالنيابة - سجّلها ' + esc(l.enteredByName || l.createdBy || '-') + '</div>' : '';
    return '<tr><td class="name">' + esc(l.empName) + behalf + '</td><td>' + (ld ? esc(ld) : '<span style="color:var(--mute)">—</span>') + '</td><td>' + LTYPE[l.type] + '</td><td>' + fmtDate(l.from) + '</td><td>' + fmtDate(l.to) + '</td><td>' + num(l.days) + '</td><td><span class="badge ' + lstat(l.status)[1] + '">' + lstat(l.status)[0] + '</span>' + who + '</td><td>' + a + '</td></tr>';
  }).join('');
  return '<div class="filters">' + pills + '</div><div class="card"><div class="tbl-wrap"><table class="t"><thead><tr><th>الموظف</th><th>التيم ليدر</th><th>النوع</th><th>من</th><th>إلى</th><th>أيام العمل</th><th>الحالة</th><th>إجراءات</th></tr></thead><tbody>' + (rows || '<tr><td colspan="8" class="empty">مفيش طلبات إجازة</td></tr>') + '</tbody></table></div>'
    + '<div class="tfoot"><span>الطلب بيمشي: الموظف من شاشة «إجازاتي» ← التيم ليدر بتاعه يوافق ← الموارد البشرية تعتمد. الرصيد بيتخصم بعد اعتماد الموارد البشرية بس. الإجازة السنوية بس هي اللي بتتخصم، والمرضي وبدون أجر من غير خصم، وأيام الراحة الأسبوعية مش بتتحسب.</span></div></div>';
}
window.hrLvFilter = (k) => { S.lvFilter = k; render(); };
function addLeave() {
  const sc = lvScope(), active = sc.list;
  if (!active.length) return toast('مفيش موظفين متاحين لك لتسجيل إجازة بالنيابة عنهم', true);
  const behalf = !S.canHR;
  openModal('<h2><span>' + (behalf ? 'تسجيل إجازة بالنيابة' : 'طلب إجازة') + '</span><button class="pill sm" onclick="hrClose()">إغلاق</button></h2>'
    + (behalf ? '<div class="note soft" style="margin-bottom:10px">بتسجل طلب باسم <b>' + esc(S.userName || '') + '</b> لموظفين ' + esc(sc.who) + ' بس. الطلب بيتسجل في نفس المكان وبيمشي على نفس الخطوات، ومكتوب عليه إنه اتسجل بالنيابة.</div>' : '')
    + '<div class="grid2"><div class="fld"><label>الموظف</label><select id="l_emp" onchange="hrLvCalc()">' + active.map((e) => '<option value="' + e.id + '">' + esc(e.name) + (e.department ? ' - ' + esc(e.department) : '') + '</option>').join('') + '</select></div><div class="fld"><label>النوع</label><select id="l_type" onchange="hrLvCalc()"><option value="annual">سنوي</option><option value="sick">مرضي</option><option value="unpaid">بدون أجر</option></select></div><div class="fld"><label>من</label><input type="date" id="l_from" value="' + todayStr() + '" onchange="hrLvCalc()"></div><div class="fld"><label>إلى</label><input type="date" id="l_to" value="' + todayStr() + '" onchange="hrLvCalc()"></div></div><div class="res" id="l_info"></div><div class="mfoot"><button class="pill primary" onclick="hrSaveLeave()">تسجيل الطلب</button></div>');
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
  const rec = { empId, empName: e.name, type, from, to, days, status: 'leader_approved', createdBy: S.userName || '', createdByHR: S.canHR, onBehalf: !S.canHR, enteredByName: S.userName || '', enteredByUid: S.userUid || '', createdAt: serverTimestamp() };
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
  Object.values(S.att).forEach((r) => { if (r.empId !== e.id || monthOf(r.date) !== ym) return; if (r.dayStatus === 'present' || r.dayStatus === 'late') present++; if (r.dayStatus === 'late') lateDays++; lateMin += r.lateMin || 0; otMin += r.extraMin || 0; });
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
    + '<div class="card"><div class="tbl-wrap"><table class="t"><thead><tr><th>الموظف</th><th>القسم</th><th>أيام الحضور</th><th>أيام التأخير</th><th>دقائق التأخير</th><th>وقت إضافي (د)</th><th>إجازة سنوي</th><th>إجازة مرضي</th><th>بدون أجر</th></tr></thead><tbody>' + (rows || '<tr><td colspan="9" class="empty">مفيش موظفين</td></tr>') + '</tbody></table></div></div>';
}
window.hrPayMonth = async (v) => { if (!/^\d{4}-\d{2}$/.test(v)) return; S.payMonth = v; await ensureMonth(v); render(); };

/* ---------- boot ---------- */
document.querySelectorAll('#tabs .pill').forEach((p) => p.addEventListener('click', async () => {
  S.tab = p.dataset.tab; render();
  if (S.tab === 'att') { await ensureDay(S.attDate); render(); }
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
  if (!S.canHR && !S.canProxyReception && !S.isLeader) { alert('عفواً، ليس لديك صلاحية دخول الموارد البشرية.'); window.location.replace('index.html'); return; }
  /* اللي جاي بصلاحية "طلب إجازة ريسبشن" أو كتيم ليدر بيشوف تبويب الإجازات بس */
  if (!S.canHR) S.tab = 'lv';
  try { await withRetry(function () { return withTimeout(coreOnce(), 12000); }); await ensureDay(todayStr()); }
  catch (e) { if (!__hrLeft && !__hrCancelled(e)) toast('تعذر تحميل البيانات: ' + ((e && (e.code || e.message)) || e), true); }
  if (__hrLeft) return;
  var ce = document.getElementById('bootErr'); if (ce) ce.remove();
  clearTimeout(hardTimer);
  document.body.style.visibility = 'visible';
  render();
});
