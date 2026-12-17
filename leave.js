import { db, auth } from './firebase-config.js';
import { collection, getDocs, getDoc, doc, addDoc, runTransaction, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";

/* شاشة «إجازاتي»: الموظف بيطلب إجازة من ملفه، التيم ليدر بتاعه بيوافق، وبعدها الموارد البشرية تعتمد.
   الرصيد بيتخصم بعد اعتماد الموارد البشرية بس (الخصم في hr.js مش هنا). */

const $ = (s, r) => (r || document).querySelector(s);
const esc = (v) => String(v === null || v === undefined ? '' : v).replace(/[&<>"'`]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '`': '&#96;' }[c]));
const pad = (n) => String(n).padStart(2, '0');
const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const ymd = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const parseYmd = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; };
const fmtDate = (s) => { const d = parseYmd(s); return d ? pad(d.getDate()) + ' ' + MONTHS[d.getMonth()] + ' ' + d.getFullYear() : '-'; };
const todayStr = () => ymd(new Date());
const num = (v) => '<span class="num">' + esc(v) + '</span>';
const normPhone = (p) => String(p || '').replace(/[^0-9]/g, '').replace(/^20/, '').replace(/^0+/, '');
const normName = (n) => String(n || '').replace(/\s+/g, ' ').trim();

const LTYPE = { annual: 'سنوي', sick: 'مرضي', unpaid: 'بدون أجر' };
const LSTAT = {
  pending: ['بانتظار التيم ليدر', 'b-amber'],
  leader_approved: ['بانتظار الموارد البشرية', 'b-blue'],
  approved: ['معتمدة', 'b-green'],
  rejected: ['مرفوضة', 'b-red'],
  cancelled: ['ملغاة', 'b-gray']
};
const lstat = (k) => LSTAT[k] || ['قيد المراجعة', 'b-amber'];

const S = {
  user: null, userDoc: {}, role: '', perms: {},
  emps: [], leaves: [], settings: { weekend: [5] },
  me: null, previewId: '', tab: 'mine'
};

function toast(msg, err) {
  const t = document.createElement('div');
  t.className = 'toast' + (err ? ' err' : '');
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 4000);
}

const isWeekend = (s) => { const d = parseYmd(s); return !!d && S.settings.weekend.includes(d.getDay()); };
function workingDays(from, to) {
  const a = parseYmd(from), b = parseYmd(to); if (!a || !b || b < a) return 0;
  let n = 0;
  for (let d = new Date(a); d <= b; d.setDate(d.getDate() + 1)) { if (!S.settings.weekend.includes(d.getDay())) n++; }
  return n;
}

const empById = (id) => S.emps.find((e) => e.id === id) || null;

/* ربط حساب الموظف بملفه في الموارد البشرية:
   1) نفس رقم الموبايل (آخر ١٠ أرقام، بيتجاهل +٢٠ والصفر اللي في الأول)
   2) لو مفيش، نفس الاسم بالظبط.
   مفيش كتابة ولا تعديل على الملف من الشاشة دي. */
function findMyEmp() {
  const phone = normPhone(S.userDoc.phone || S.user.phoneNumber || '');
  const name = normName(S.userDoc.name || '');
  let e = null;
  if (phone) e = S.emps.find((x) => normPhone(x.phone) === phone) || null;
  if (!e && name) e = S.emps.find((x) => normName(x.name) === name) || null;
  return e;
}

async function resolveAccess(user) {
  const u = await getDoc(doc(db, 'users', user.uid));
  S.userDoc = u.exists() ? u.data() : {};
  S.role = String(S.userDoc.role || 'pending').trim();
  const norm = S.role.toLowerCase();
  S.isAdmin = norm === 'admin' || (user.email || '').toLowerCase() === 'ym27891@gmail.com';
  S.perms = {};
  if (!S.isAdmin && !['customer', 'client', 'blocked', 'pending'].includes(norm)) {
    const rs = await getDocs(collection(db, 'roles')).catch(() => null);
    if (rs) { const row = rs.docs.find((d) => String(d.data().name || '').trim() === S.role); if (row) S.perms = row.data().perms || {}; }
  }
  S.canHR = S.isAdmin || !!S.perms.canManageHR;
  // صلاحية طلب الإجازة: مفتوحة لكل الموظفين، وتتقفل من شاشة الرتب لو حبيت
  S.canRequest = S.isAdmin || S.perms.canRequestLeave !== false;
}

async function loadData() {
  const [e, l, st] = await Promise.all([
    getDocs(collection(db, 'hr_employees')),
    getDocs(collection(db, 'hr_leaves')),
    getDoc(doc(db, 'hr_settings', 'main'))
  ]);
  S.emps = e.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => String(a.name).localeCompare(String(b.name), 'ar'));
  S.leaves = l.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => String(b.from).localeCompare(String(a.from)));
  if (st.exists()) { const s = st.data(); S.settings = { grace: Number(s.grace) || 0, weekend: Array.isArray(s.weekend) ? s.weekend : [5] }; }
  S.me = findMyEmp();
}

function acting() { return S.previewId ? empById(S.previewId) : S.me; }
const actingName = () => (acting() || {}).name || S.userDoc.name || '';

/* ---------- render ---------- */
function render() {
  const v = $('#view');
  if (!S.canRequest && !S.canHR) {
    v.innerHTML = '<div class="card note">الشاشة دي لطلب الإجازات. حسابك مش مفعّل لطلب إجازة — كلم الموارد البشرية.</div>';
    return;
  }
  const e = acting();
  let html = '';
  if (S.canHR) html += previewBox();
  if (!e) {
    html += '<div class="card note soft">مفيش ملف موظف مربوط بحسابك في الموارد البشرية. اطلب من الموارد البشرية يضيفوك في شاشة الموظفين بنفس رقم الموبايل اللي على حسابك، وبعدها تقدر تطلب إجازة من هنا.</div>';
    v.innerHTML = html;
    return;
  }
  html += myCard(e);
  html += requestForm(e);
  html += myLeaves(e);
  const team = teamLeaves(e);
  if (team.length || leadsAnyone(e)) html += teamBox(e, team);
  v.innerHTML = html;
  if ($('#lv_from')) window.leaveCalc();
}

function previewBox() {
  const opts = S.emps.map((x) => '<option value="' + x.id + '"' + (S.previewId === x.id ? ' selected' : '') + '>' + esc(x.name) + (x.jobTitle ? ' — ' + esc(x.jobTitle) : '') + '</option>').join('');
  return '<div class="card panel" style="margin-bottom:12px"><h3>معاينة كموظف (للأدمن والموارد البشرية)</h3>'
    + '<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><select id="pv" style="background:var(--field);border:1px solid var(--line);border-radius:10px;padding:8px 10px;min-width:220px" onchange="leavePreview(this.value)">'
    + '<option value="">— حسابي —</option>' + opts + '</select>'
    + (S.previewId ? '<span class="badge b-amber">وضع المعاينة: أي إجراء هنا بيتسجل باسم الموظف اللي بتشوفه</span>' : '<span style="font-size:12px;color:var(--mute);font-weight:600">تشوف الشاشة زي ما الموظف بيشوفها.</span>')
    + '</div></div>';
}

function myCard(e) {
  const lead = e.teamLeaderId ? empById(e.teamLeaderId) : null;
  const leadName = lead ? lead.name : (e.teamLeaderName || '');
  const cell = (k, val) => '<div><span>' + k + '</span><b>' + val + '</b></div>';
  return '<div class="card panel" style="margin-bottom:12px"><h3>' + esc(e.name) + (S.previewId ? ' <span class="badge b-amber">معاينة</span>' : '') + '</h3>'
    + '<div class="kv">'
    + cell('الوظيفة', esc(e.jobTitle || '—'))
    + cell('القسم', esc(e.department || '—'))
    + cell('رصيد الإجازات السنوي', num(e.annualBalance ?? 0) + ' يوم')
    + cell('التيم ليدر', leadName ? esc(leadName) : 'بدون (الطلب يروح للموارد البشرية)')
    + '</div></div>';
}

function requestForm(e) {
  const lead = e.teamLeaderId ? empById(e.teamLeaderId) : null;
  const leadName = lead ? lead.name : (e.teamLeaderName || '');
  return '<div class="card panel" style="margin-bottom:12px"><h3>طلب إجازة جديد</h3>'
    + '<div class="lvrow">'
    + '<div class="fld"><label for="lv_type">النوع</label><select id="lv_type" onchange="leaveCalc()"><option value="annual">سنوي</option><option value="sick">مرضي</option><option value="unpaid">بدون أجر</option></select></div>'
    + '<div class="fld"><label for="lv_from">من</label><input type="date" id="lv_from" value="' + todayStr() + '" onchange="leaveCalc()"></div>'
    + '<div class="fld"><label for="lv_to">إلى</label><input type="date" id="lv_to" value="' + todayStr() + '" onchange="leaveCalc()"></div>'
    + '</div>'
    + '<div class="res" id="lv_info"></div>'
    + '<div class="mini" style="font-size:12px;color:var(--mute);font-weight:600;margin-bottom:10px">الطلب بيروح لـ <b>' + (leadName ? esc(leadName) + ' (التيم ليدر)</b> وبعد موافقته للموارد البشرية' : 'الموارد البشرية على طول (مالكش تيم ليدر مسجل)') + '. الرصيد بيتخصم بعد اعتماد الموارد البشرية بس.</div>'
    + '<button class="pill primary" id="lv_send">إرسال الطلب</button></div>';
}

function myLeaves(e) {
  const list = S.leaves.filter((l) => l.empId === e.id);
  const rows = list.map((l) => {
    let a = '';
    if (l.status === 'pending') a = '<button class="pill sm danger" data-cancel="' + l.id + '" title="إلغاء الطلب قبل ما يتعتمد">إلغاء الطلب</button>';
    return '<tr><td>' + LTYPE[l.type] + '</td><td>' + fmtDate(l.from) + '</td><td>' + fmtDate(l.to) + '</td><td>' + num(l.days) + '</td><td><span class="badge ' + lstat(l.status)[1] + '">' + lstat(l.status)[0] + '</span></td><td>' + a + '</td></tr>';
  }).join('');
  return '<div class="card" style="margin-bottom:12px"><div class="panel" style="padding-bottom:0"><h3>طلباتي</h3></div><div class="tbl-wrap"><table class="t"><thead><tr><th>النوع</th><th>من</th><th>إلى</th><th>أيام العمل</th><th>الحالة</th><th>إجراء</th></tr></thead><tbody>'
    + (rows || '<tr><td colspan="6" class="empty">مفيش طلبات لسه</td></tr>') + '</tbody></table></div></div>';
}

function leadsAnyone(e) { return S.emps.some((x) => x.id !== e.id && x.teamLeaderId === e.id); }

function teamLeaves(e) {
  const ids = S.emps.filter((x) => x.teamLeaderId === e.id).map((x) => x.id);
  return S.leaves.filter((l) => ids.includes(l.empId));
}

function teamBox(e, list) {
  const rows = list.map((l) => {
    let a = '';
    if (l.status === 'pending') a = '<button class="pill sm green" data-approve="' + l.id + '">اعتماد</button> <button class="pill sm danger" data-reject="' + l.id + '">رفض</button>';
    return '<tr><td class="name">' + esc(l.empName) + '</td><td>' + LTYPE[l.type] + '</td><td>' + fmtDate(l.from) + '</td><td>' + fmtDate(l.to) + '</td><td>' + num(l.days) + '</td><td><span class="badge ' + lstat(l.status)[1] + '">' + lstat(l.status)[0] + '</span></td><td>' + a + '</td></tr>';
  }).join('');
  return '<div class="card" style="margin-bottom:12px"><div class="panel" style="padding-bottom:0"><h3>طلبات فريقي (أنت التيم ليدر بتاعهم)</h3><div style="font-size:12px;color:var(--mute);font-weight:600">موافقتك هنا بترفع الطلب للموارد البشرية. الرصيد مش بيتخصم إلا لما الموارد البشرية تعتمد.</div></div><div class="tbl-wrap"><table class="t"><thead><tr><th>الموظف</th><th>النوع</th><th>من</th><th>إلى</th><th>أيام العمل</th><th>الحالة</th><th>إجراء</th></tr></thead><tbody>'
    + (rows || '<tr><td colspan="7" class="empty">مفيش طلبات من فريقك</td></tr>') + '</tbody></table></div></div>';
}

/* ---------- actions ---------- */
window.leavePreview = (id) => { S.previewId = id || ''; render(); };

window.leaveCalc = () => {
  const e = acting(); if (!e) return;
  const a = $('#lv_from').value, b = $('#lv_to').value, t = $('#lv_type').value;
  const d = workingDays(a, b);
  const bal = Number(e.annualBalance ?? 0);
  const box = $('#lv_info');
  if (!box) return;
  box.innerHTML = 'أيام العمل: <b>' + num(d) + '</b> | رصيد السنوي: <b>' + num(bal) + '</b>'
    + (t === 'annual' ? ' | بعد اعتماد الموارد البشرية: <b>' + num(bal - d) + '</b>' + (d > bal ? ' <span class="badge b-red">أيام الإجازة أكتر من الرصيد</span>' : '') : '');
};

async function sendLeave() {
  const e = acting(); if (!e) return toast('مفيش ملف موظف', true);
  const type = $('#lv_type').value, from = $('#lv_from').value, to = $('#lv_to').value;
  if (!parseYmd(from) || !parseYmd(to) || to < from) return toast('التواريخ مش صحيحة', true);
  const days = workingDays(from, to);
  if (days <= 0) return toast('الفترة كلها أيام راحة، مفيش أيام عمل', true);
  if (S.leaves.some((l) => l.empId === e.id && (l.status === 'approved' || l.status === 'pending' || l.status === 'leader_approved') && l.from <= to && l.to >= from)) return toast('عندك إجازة تانية متداخلة مع الفترة دي', true);
  if (type === 'annual' && days > Number(e.annualBalance ?? 0)) return toast('أيام الإجازة أكتر من رصيدك السنوي (' + (e.annualBalance ?? 0) + ' يوم)', true);
  const lead = e.teamLeaderId ? empById(e.teamLeaderId) : null;
  const rec = {
    empId: e.id, empName: e.name, type, from, to, days,
    status: lead ? 'pending' : 'leader_approved',
    leaderId: lead ? lead.id : '', leaderName: lead ? String(lead.name || '') : '',
    createdBy: S.userDoc.name || S.user.email || '', createdVia: 'employee',
    previewBy: S.previewId ? (S.userDoc.name || S.user.email || '') : '',
    createdAt: serverTimestamp()
  };
  const btn = $('#lv_send'); if (btn) { btn.disabled = true; btn.textContent = 'جاري الإرسال...'; }
  try {
    const r = await addDoc(collection(db, 'hr_leaves'), rec);
    S.leaves.unshift({ id: r.id, ...rec });
    toast(lead ? 'تم إرسال الطلب للتيم ليدر: ' + lead.name : 'تم إرسال الطلب للموارد البشرية');
    render();
  } catch (er) {
    if (btn) { btn.disabled = false; btn.textContent = 'إرسال الطلب'; }
    toast('الطلب اترفض: ' + (er.code || er.message), true);
  }
}

async function decideLeave(id, action) {
  const l = S.leaves.find((x) => x.id === id); if (!l) return;
  if (action === 'cancel' && !confirm('إلغاء الطلب؟')) return;
  if (action !== 'cancel' && S.previewId && !confirm('وضع المعاينة: هتوافق/ترفض الطلب كأنك ' + actingName() + '. تكمل؟')) return;
  const who = (S.userDoc.name || S.user.email || '') + (S.previewId ? ' (معاينة: ' + actingName() + ')' : '');
  try {
    await runTransaction(db, async (tx) => {
      const lr = doc(db, 'hr_leaves', id);
      const ls = await tx.get(lr);
      if (!ls.exists()) throw new Error('الطلب مش موجود');
      const cur = ls.data();
      if (cur.status !== 'pending') throw new Error('الطلب اتغير حالته، حدّث الصفحة');
      if (action === 'approve') tx.update(lr, { status: 'leader_approved', leaderDecidedBy: who, leaderDecidedAt: serverTimestamp() });
      else if (action === 'reject') tx.update(lr, { status: 'rejected', leaderDecidedBy: who, leaderDecidedAt: serverTimestamp(), rejectedBy: 'leader' });
      else tx.update(lr, { status: 'cancelled', cancelledBy: who, cancelledAt: serverTimestamp() });
    });
    const fresh = await getDoc(doc(db, 'hr_leaves', id));
    Object.assign(l, fresh.data(), { leaderDecidedAt: null, createdAt: null });
    toast(action === 'approve' ? 'تم اعتماد الطلب ورفعه للموارد البشرية' : action === 'reject' ? 'تم رفض الطلب' : 'تم إلغاء الطلب');
    render();
  } catch (e) { toast(e.message || 'اترفض', true); }
}

function bind() {
  document.addEventListener('click', (ev) => {
    const t = ev.target;
    if (t.id === 'lv_send') { sendLeave(); return; }
    const ap = t.getAttribute && t.getAttribute('data-approve');
    if (ap) { decideLeave(ap, 'approve'); return; }
    const rj = t.getAttribute && t.getAttribute('data-reject');
    if (rj) { decideLeave(rj, 'reject'); return; }
    const cn = t.getAttribute && t.getAttribute('data-cancel');
    if (cn) { decideLeave(cn, 'cancel'); return; }
  });
}

/* ---------- boot ---------- */
onAuthStateChanged(auth, async (user) => {
  if (!user) { window.location.replace('index.html'); return; }
  S.user = user;
  try {
    await resolveAccess(user);
    if (S.canHR) { const b = $('#hrBtn'); if (b) b.style.display = ''; }
    await loadData();
  } catch (e) {
    document.body.style.visibility = 'visible';
    $('#view').innerHTML = '<div class="card note">تعذر تحميل البيانات: ' + esc(e.code || e.message || e) + ' — اتأكد من النت وحدّث الصفحة.</div>';
    return;
  }
  bind();
  document.body.style.visibility = 'visible';
  render();
});
