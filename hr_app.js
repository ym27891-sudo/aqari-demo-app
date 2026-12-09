// hr_app.js: شاشة الموارد البشرية (نسخة تجريبية). بتقرا مستخدمين وشيت المرتبات الموجودين وبتضيف مجموعات hr_* بس.
import { db, auth } from './firebase-config.js';
import { collection, getDocs, getDoc, setDoc, addDoc, updateDoc, doc, query, where } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";

const $ = (id) => document.getElementById(id);
const esc = (v) => String(v == null ? '' : v).replace(/[&<>"'`]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '`': '&#96;' }[c]));
const money = (n) => new Intl.NumberFormat('en-US').format(Math.round(Number(n) || 0));
const N = (v) => Number(v) || 0;
const pad = (n) => String(n).padStart(2, '0');
const todayStr = () => { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
const monthNow = () => todayStr().slice(0, 7);
const prevMonth = (m) => { const [y, mo] = m.split('-').map(Number); const d = new Date(y, mo - 2, 1); return d.getFullYear() + '-' + pad(d.getMonth() + 1); };
const addMonths = (m, k) => { const [y, mo] = m.split('-').map(Number); const d = new Date(y, mo - 1 + k, 1); return d.getFullYear() + '-' + pad(d.getMonth() + 1); };
const nowHM = () => { const d = new Date(); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };

// الصلاحيات: كل شاشة وزرار ليهم مفتاح خاص
const PERMS = {
    canHrView: 'دخول شاشة الموارد البشرية وقراءة بطاقات الموظفين',
    canHrEmployeeEdit: 'تعديل بطاقة الموظف (المسمى، التعيين، الرقم القومي، الحساب، الحالة)',
    canHrSensitive: 'رؤية الرقم القومي وحساب الصرف',
    canHrAttendanceManage: 'تسجيل حضور وانصراف يدوي لأي موظف وتقرير الحضور',
    canHrSelfCheckin: 'تسجيل حضور وانصراف لنفسه من الموبايل',
    canHrAttendanceImport: 'استيراد تسجيلات الحضور من جهاز البصمة ومطابقة أكواد الموظفين',
    canHrLeaveRequest: 'تقديم طلب إجازة لنفسه',
    canHrLeaveApprove: 'الموافقة على الإجازات أو رفضها',
    canHrPayroll: 'شاشة مرتبات HR ونسخ مرتبات الشهر السابق',
    canHrPayslip: 'عرض قسيمة المرتب',
    canHrPayslipSend: 'إرسال قسيمة المرتب للموظف',
    canHrAdvances: 'سلف وتقسيطها',
    canHrEntries: 'جزاءات ومكافآت بسبب',
    canHrReports: 'تقارير HR (التكلفة والعدد ومتوسط المرتب)',
    canHrSettings: 'إعدادات HR (مفاتيح الإرسال وقاعدة التقسيط)'
};
let isAdmin = false, perms = {}, me = { uid: '', name: '' }, cfg = { payslipSend: true, advMaxMonths: 6, advMaxPct: 30, leaveDays: 21, workStart: '09:00', graceMin: 15 };
const has = (k) => isAdmin || !!perms[k];
let users = [], profiles = {}, teams = {};

function toast(t) { const e = $('toast'); e.textContent = t; e.style.opacity = 1; setTimeout(() => { e.style.opacity = 0; }, 3200); }
function modal(html) { $('mbody').innerHTML = html; $('modal').style.display = 'flex'; }
window.hrClose = () => { $('modal').style.display = 'none'; };
const gate = (k) => { if (!has(k)) { toast('مش من صلاحياتك: ' + PERMS[k]); return false; } return true; };
const btn = (label, k, onclick, tip, cls) => has(k) ? '<button class="b ' + (cls || '') + '" title="' + esc(tip) + '" onclick="' + onclick + '">' + esc(label) + '</button>' : '';
const people = () => users.filter((u) => !['customer', 'client', 'blocked', 'pending', 'support'].includes(String(u.role || '').toLowerCase()) && !/^support@/i.test(u.email || ''));
const prof = (uid) => profiles[uid] || {};
const uname = (uid) => (users.find((u) => u.id === uid) || {}).name || uid;
const STATUS = { active: 'شغال', suspended: 'موقوف', former: 'سابق' };

async function loadAll() {
    const [u, p, t] = await Promise.all([getDocs(collection(db, 'users')), getDocs(collection(db, 'hr_profiles')), getDocs(collection(db, 'teams'))]);
    users = u.docs.map((d) => ({ id: d.id, ...d.data() }));
    profiles = {}; p.docs.forEach((d) => { profiles[d.id] = d.data(); });
    teams = {}; t.docs.forEach((d) => { teams[d.id] = d.data().name || d.id; });
    try { const c = await getDoc(doc(db, 'settings', 'hrConfig')); if (c.exists()) cfg = Object.assign(cfg, c.data()); } catch (e) { /* default */ }
}

// ---------- 1-4 بطاقة الموظف ----------
function tabCards() {
    const rows = people().map((u) => { const p = prof(u.id); const st = p.status || 'active';
        return '<tr><td>' + esc(u.name) + '</td><td>' + esc(p.title || '-') + '</td><td>' + esc(teams[u.teamId] || '-') + '</td><td>' + esc(p.hireDate || '-') + '</td><td><span class="tag ' + st + '">' + STATUS[st] + '</span></td><td class="n">' + money(u.basicSalary) + '</td><td><button class="b" title="فتح بطاقة الموظف كاملة" onclick="hrCard(\'' + u.id + '\')">فتح البطاقة</button></td></tr>'; }).join('');
    return '<table class="t"><thead><tr><th>الاسم</th><th>المسمى</th><th>التيم</th><th>تاريخ التعيين</th><th>الحالة</th><th>المرتب الأساسي</th><th></th></tr></thead><tbody>' + rows + '</tbody></table>';
}
window.hrCard = (uid) => {
    const u = users.find((x) => x.id === uid); const p = prof(uid); const sens = has('canHrSensitive'); const ed = has('canHrEmployeeEdit');
    const f = (id, label, val, ph, locked) => '<label class="fr"><span>' + label + '</span><input id="' + id + '" value="' + esc(val || '') + '" placeholder="' + (ph || '') + '"' + (ed && !locked ? '' : ' disabled') + '></label>';
    modal('<h3>بطاقة الموظف: ' + esc(u.name) + '</h3><div class="grid2">'
        + '<div class="ro"><span>الإيميل</span><b>' + esc(u.email || '-') + '</b></div><div class="ro"><span>التليفون</span><b>' + esc(u.phone || '-') + '</b></div>'
        + '<div class="ro"><span>الرتبة</span><b>' + esc(u.role || '-') + '</b></div><div class="ro"><span>التيم</span><b>' + esc(teams[u.teamId] || '-') + '</b></div>'
        + '<div class="ro"><span>المرتب الأساسي</span><b>' + money(u.basicSalary) + '</b></div>'
        + f('c_title', 'المسمى الوظيفي', p.title) + '<label class="fr"><span>تاريخ التعيين</span><input id="c_hire" type="date" value="' + esc(p.hireDate || '') + '"' + (ed ? '' : ' disabled') + '></label>'
        + (sens ? f('c_nid', 'الرقم القومي', p.nationalId, '14 رقم') + f('c_bank', 'حساب البنك أو المحفظة للصرف', p.bankAcct) : '<div class="ro"><span>الرقم القومي والحساب</span><b>مخفي (محتاج صلاحية خاصة)</b></div>')
        + '<label class="fr"><span>الحالة</span><select id="c_status"' + (ed ? '' : ' disabled') + '>' + Object.keys(STATUS).map((k) => '<option value="' + k + '"' + ((p.status || 'active') === k ? ' selected' : '') + '>' + STATUS[k] + '</option>').join('') + '</select></label>'
        + '</div><div class="act">' + (ed ? '<button class="b pri" title="حفظ بيانات البطاقة" onclick="hrSaveCard(\'' + uid + '\')">حفظ</button>' : '') + '<button class="b" onclick="hrClose()">إغلاق</button></div>');
};
window.hrSaveCard = async (uid) => {
    if (!gate('canHrEmployeeEdit')) return;
    const g = (id) => ($(id) ? $(id).value.trim() : undefined);
    const nid = g('c_nid'); if (nid && !/^\d{14}$/.test(nid)) { toast('الرقم القومي لازم 14 رقم'); return; }
    const data = { title: g('c_title'), hireDate: g('c_hire'), status: g('c_status'), updatedBy: me.name, updatedAt: todayStr() };
    if (has('canHrSensitive')) { data.nationalId = nid; data.bankAcct = g('c_bank'); }
    await setDoc(doc(db, 'hr_profiles', uid), data, { merge: true });
    profiles[uid] = Object.assign(prof(uid), data); hrClose(); toast('اتحفظت البطاقة'); render();
};

// ---------- 5-7 الحضور ----------
let attMonth = monthNow();
async function attForMonth(m) { const s = await getDocs(query(collection(db, 'hr_attendance'), where('month', '==', m))); return s.docs.map((d) => ({ id: d.id, ...d.data() })); }
async function tabAttendance() {
    const rows = await attForMonth(attMonth);
    const mine = rows.find((r) => r.uid === me.uid && r.date === todayStr());
    let h = '<div class="bar"><label>الشهر <input type="month" id="attM" value="' + attMonth + '" onchange="hrAttM(this.value)"></label>';
    if (has('canHrSelfCheckin')) h += '<span class="self"><b>أنا اليوم:</b> ' + (mine ? 'حضور ' + esc(mine.in || '-') + (mine.out ? ' / انصراف ' + esc(mine.out) : '') : 'لسه ما سجلتش') + ' ' + (!mine ? '<button class="b pri" title="تسجيل حضورك دلوقتي" onclick="hrSelf(\'in\')">سجل حضوري</button>' : (!mine.out ? '<button class="b pri" title="تسجيل انصرافك دلوقتي" onclick="hrSelf(\'out\')">سجل انصرافي</button>' : '')) + '</span>';
    if (has('canHrAttendanceManage')) h += btn('تسجيل يدوي', 'canHrAttendanceManage', 'hrManual()', 'تسجيل حضور أو انصراف لأي موظف في أي يوم', 'pri');
    h += btn('استيراد بصمة', 'canHrAttendanceImport', 'hrFpOpen()', 'استيراد تسجيلات الحضور من ملف جهاز البصمة، مع مطابقة أكواد الموظفين قبل الحفظ', 'pri');
    h += '</div>';
    if (!has('canHrAttendanceManage')) return h + '<p class="mut">سجلك أنت بس: ' + rows.filter((r) => r.uid === me.uid).length + ' يوم حضور في الشهر ده.</p>';
    const wd = cfg.workStart.split(':').map(Number); const lim = wd[0] * 60 + wd[1] + N(cfg.graceMin);
    const days = (() => { const [y, mo] = attMonth.split('-').map(Number); const last = mo === +monthNow().slice(5) && y === +monthNow().slice(0, 4) ? new Date().getDate() : new Date(y, mo, 0).getDate(); let c = 0; for (let d = 1; d <= last; d++) { const w = new Date(y, mo - 1, d).getDay(); if (w !== 5) c++; } return c; })();
    const leaves = (await getDocs(query(collection(db, 'hr_leaves'), where('status', '==', 'approved')))).docs.map((d) => d.data());
    const body = people().filter((u) => (prof(u.id).status || 'active') === 'active').map((u) => {
        const mine2 = rows.filter((r) => r.uid === u.id); let late = 0, lateMin = 0;
        mine2.forEach((r) => { if (r.in) { const [a, b] = r.in.split(':').map(Number); const m = a * 60 + b; if (m > lim) { late++; lateMin += m - (wd[0] * 60 + wd[1]); } } });
        const lv = leaves.filter((l) => l.uid === u.id && String(l.from).slice(0, 7) === attMonth).reduce((s, l) => s + N(l.days), 0);
        const absent = Math.max(0, days - mine2.length - lv);
        return '<tr><td>' + esc(u.name) + '</td><td class="n">' + mine2.length + '</td><td class="n">' + late + '</td><td class="n">' + lateMin + '</td><td class="n">' + lv + '</td><td class="n ' + (absent ? 'warn' : '') + '">' + absent + '</td></tr>'; }).join('');
    return h + '<h4>تقرير التأخير والغياب (أيام العمل من السبت للخميس، الحضور بعد ' + esc(cfg.workStart) + ' + ' + N(cfg.graceMin) + ' دقيقة سماح يتحسب تأخير)</h4><table class="t"><thead><tr><th>الموظف</th><th>أيام الحضور</th><th>مرات التأخير</th><th>دقائق التأخير</th><th>أيام إجازة معتمدة</th><th>أيام الغياب</th></tr></thead><tbody>' + body + '</tbody></table>';
}
window.hrAttM = (v) => { attMonth = v || monthNow(); render(); };
window.hrSelf = async (kind) => {
    if (!gate('canHrSelfCheckin')) return; const d = todayStr(); const id = me.uid + '_' + d;
    const ref = doc(db, 'hr_attendance', id); const ex = await getDoc(ref);
    if (kind === 'in') { if (ex.exists()) { toast('سجلت حضورك قبل كده'); return; } await setDoc(ref, { uid: me.uid, name: me.name, date: d, month: d.slice(0, 7), in: nowHM(), source: 'self' }); toast('اتسجل حضورك'); }
    else { if (!ex.exists()) { toast('سجل حضورك الأول'); return; } await updateDoc(ref, { out: nowHM() }); toast('اتسجل انصرافك'); }
    render();
};
window.hrManual = () => {
    if (!gate('canHrAttendanceManage')) return;
    modal('<h3>تسجيل حضور يدوي</h3><div class="grid2"><label class="fr"><span>الموظف</span><select id="m_u">' + people().map((u) => '<option value="' + u.id + '">' + esc(u.name) + '</option>').join('') + '</select></label><label class="fr"><span>اليوم</span><input id="m_d" type="date" value="' + todayStr() + '"></label><label class="fr"><span>الحضور</span><input id="m_in" type="time" value="09:00"></label><label class="fr"><span>الانصراف</span><input id="m_out" type="time"></label></div><div class="act"><button class="b pri" title="حفظ التسجيل" onclick="hrManualSave()">حفظ</button><button class="b" onclick="hrClose()">إلغاء</button></div>');
};
window.hrManualSave = async () => {
    if (!gate('canHrAttendanceManage')) return; const uid = $('m_u').value, d = $('m_d').value; if (!d) { toast('اختار اليوم'); return; }
    const data = { uid, name: uname(uid), date: d, month: d.slice(0, 7), in: $('m_in').value || '', out: $('m_out').value || '', source: 'manual', by: me.name };
    await setDoc(doc(db, 'hr_attendance', uid + '_' + d), data, { merge: true }); hrClose(); toast('اتسجل'); render();
};

// ---------- بصمة الحضور (جهاز البصمة) ----------
/* الجهاز مش موجود في الديمو، فبنقرا ملف تصدير تجريبي بنفس شكل تصدير الأجهزة (كود الموظف، التاريخ، الوقت، نوع الحركة).
   المطابقة: كود الجهاز -> الموظف، والأكواد الغريبة بتظهر للمستخدم يربطها أو يستبعدها قبل الحفظ. */
const fpCodesRef = () => doc(db, 'settings', 'hrFingerprint');
let fpState = { codes: {}, rows: [], fileName: '' };

async function fpLoadCodes() {
    try {
        const snap = await getDoc(fpCodesRef());
        fpState.codes = snap.exists() ? (snap.data().codes || {}) : {};
    } catch (e) { fpState.codes = {}; }
    const active = people().filter((u) => (prof(u.id).status || 'active') === 'active');
    let changed = false;
    active.forEach((u, i) => {
        if (!fpState.codes[u.id]) { fpState.codes[u.id] = String(1001 + i); changed = true; }
    });
    if (changed) { try { await setDoc(fpCodesRef(), { codes: fpState.codes }, { merge: true }); } catch (e) { } }
    return active;
}

function fpSampleText() {
    const d = todayStr();
    const active = people().filter((u) => (prof(u.id).status || 'active') === 'active').slice(0, 3);
    const lines = ['code,date,time,type'];
    const times = [['09:02', 'in'], ['09:16', 'in'], ['08:57', 'in'], ['17:05', 'out'], ['16:42', 'out']];
    active.forEach((u, i) => {
        const c = fpState.codes[u.id];
        lines.push([c, d, times[i] ? times[i][0] : '09:05', 'in'].join(','));
        if (times[i + 3]) lines.push([c, d, times[i + 3][0], 'out'].join(','));
    });
    lines.push(['9999', d, '09:10', 'in']);
    return lines.join('\n');
}

function fpParse(text) {
    const out = [];
    String(text || '').split(/\r?\n/).forEach((ln) => {
        const p = ln.split(',').map((x) => x.trim());
        if (p.length < 4) return;
        if (/^code$/i.test(p[0])) return;
        if (!/^\d{1,2}:\d{2}$/.test(p[2])) return;
        out.push({ code: p[0], date: p[1], time: p[2], type: /out|انصراف/i.test(p[3]) ? 'out' : 'in' });
    });
    return out;
}

window.hrFpOpen = async () => {
    if (!gate('canHrAttendanceImport')) return;
    const active = await fpLoadCodes();
    fpState.rows = [];
    const who = active.map((u) => '<option value="' + u.id + '">' + esc(u.name) + ' — كود ' + esc(fpState.codes[u.id]) + '</option>').join('');
    modal('<h3>استيراد من جهاز البصمة</h3>' +
        '<p class="mut">الملف التجريبي بنفس شكل تصدير أجهزة البصمة. عدّل السطور لو حبيت، أو الصق تصدير تاني بنفس الأعمدة (كود، تاريخ، وقت، نوع الحركة).</p>' +
        '<label class="fr"><span>ملف التصدير</span><textarea id="fpTxt" rows="7" style="width:100%;font-family:ui-monospace,monospace;direction:ltr;text-align:left">' + esc(fpSampleText()) + '</textarea></label>' +
        '<div class="act"><button class="b pri" title="قراءة الملف ومطابقة الأكواد" onclick="hrFpRead()">قراءة ومطابقة</button><button class="b" onclick="hrClose()">إلغاء</button></div>' +
        '<div id="fpMatch"></div>' +
        '<input type="hidden" id="fpWho" value="' + esc(who) + '">');
};

window.hrFpRead = () => {
    const rows = fpParse($('fpTxt').value);
    if (!rows.length) { toast('الملف فاضي أو مش بصيغة التصدير'); return; }
    fpState.rows = rows;
    const byCode = {};
    Object.keys(fpState.codes).forEach((uid) => { byCode[fpState.codes[uid]] = uid; });
    const codes = [...new Set(rows.map((r) => r.code))];
    const who = people().filter((u) => (prof(u.id).status || 'active') === 'active');
    const opts = (sel) => who.map((u) => '<option value="' + u.id + '"' + (sel === u.id ? ' selected' : '') + '>' + esc(u.name) + '</option>').join('');
    const body = codes.map((c) => {
        const uid = byCode[c] || '';
        const n = rows.filter((r) => r.code === c).length;
        return '<tr><td class="n">' + esc(c) + '</td><td class="n">' + n + '</td><td>' +
            (uid ? '<b>' + esc(uname(uid)) + '</b> <span class="mut">(مطابقة)</span>' :
                '<select id="fpMap_' + esc(c) + '"><option value="">— كود غير معروف، اختار الموظف —</option>' + opts('') + '<option value="__skip">استبعاد الحركات دي</option></select>') +
            '</td></tr>';
    }).join('');
    $('fpMatch').innerHTML = '<h4>مطابقة أكواد الجهاز</h4><table class="t"><thead><tr><th>كود الجهاز</th><th>عدد الحركات</th><th>الموظف</th></tr></thead><tbody>' + body + '</tbody></table>' +
        '<div class="act"><button class="b pri" title="حفظ الحضور والانصراف من الحركات المطابقة" onclick="hrFpSave()">استيراد الحركات</button><button class="b" onclick="hrClose()">إلغاء</button></div>';
};

window.hrFpSave = async () => {
    if (!gate('canHrAttendanceImport')) return;
    const byCode = {};
    Object.keys(fpState.codes).forEach((uid) => { byCode[fpState.codes[uid]] = uid; });
    const extra = {};
    document.querySelectorAll('[id^="fpMap_"]').forEach((sel) => {
        const c = sel.id.slice(6);
        if (sel.value && sel.value !== '__skip') extra[c] = sel.value;
    });
    const map = Object.assign({}, byCode, extra);
    const skip = {};
    document.querySelectorAll('[id^="fpMap_"]').forEach((sel) => { if (sel.value === '__skip') skip[sel.id.slice(6)] = 1; });
    let saved = 0, skipped = 0;
    for (const r of fpState.rows) {
        const uid = map[r.code];
        if (!uid || skip[r.code]) { skipped++; continue; }
        const id = uid + '_' + r.date;
        const ref = doc(db, 'hr_attendance', id);
        const ex = await getDoc(ref);
        const base = ex.exists() ? ex.data() : { uid, name: uname(uid), date: r.date, month: r.date.slice(0, 7), in: '', out: '' };
        if (r.type === 'in') { if (!base.in) base.in = r.time; }
        else { base.out = r.time; }
        base.source = 'device'; base.deviceCode = r.code;
        await setDoc(ref, base, { merge: true });
        saved++;
    }
    try { await setDoc(fpCodesRef(), { codes: fpState.codes, lastImport: todayStr(), lastBy: me.name }, { merge: true }); } catch (e) { }
    hrClose();
    toast('اتستوردت ' + saved + ' حركة' + (skipped ? ' واتخطت ' + skipped : ''));
    render();
};

// ---------- 8 الإجازات ----------
async function tabLeaves() {
    const all = (await getDocs(collection(db, 'hr_leaves'))).docs.map((d) => ({ id: d.id, ...d.data() }));
    const year = todayStr().slice(0, 4);
    const used = (uid) => all.filter((l) => l.uid === uid && l.status === 'approved' && String(l.from).startsWith(year)).reduce((s, l) => s + N(l.days), 0);
    let h = '<div class="bar">' + (has('canHrLeaveRequest') ? '<button class="b pri" title="تقديم طلب إجازة جديد" onclick="hrLeaveNew()">طلب إجازة</button>' : '') + '<span class="mut">الرصيد السنوي ' + N(cfg.leaveDays) + ' يوم لكل موظف</span></div>';
    const list = has('canHrLeaveApprove') ? all : all.filter((l) => l.uid === me.uid);
    h += '<table class="t"><thead><tr><th>الموظف</th><th>من</th><th>إلى</th><th>الأيام</th><th>السبب</th><th>الحالة</th><th>الرصيد المتبقي</th><th></th></tr></thead><tbody>' + list.sort((a, b) => String(b.from).localeCompare(String(a.from))).map((l) => '<tr><td>' + esc(uname(l.uid)) + '</td><td>' + esc(l.from) + '</td><td>' + esc(l.to) + '</td><td class="n">' + N(l.days) + '</td><td>' + esc(l.reason || '') + '</td><td><span class="tag ' + l.status + '">' + ({ pending: 'منتظر', approved: 'موافق', rejected: 'مرفوض' }[l.status] || l.status) + '</span></td><td class="n">' + (N(cfg.leaveDays) - used(l.uid)) + '</td><td>' + (l.status === 'pending' ? btn('موافقة', 'canHrLeaveApprove', "hrLeaveSet('" + l.id + "','approved')", 'الموافقة على الإجازة وخصمها من الرصيد') + btn('رفض', 'canHrLeaveApprove', "hrLeaveSet('" + l.id + "','rejected')", 'رفض طلب الإجازة') : '') + '</td></tr>').join('') + '</tbody></table>';
    if (has('canHrLeaveApprove')) h += '<h4>أرصدة الإجازات</h4><table class="t"><thead><tr><th>الموظف</th><th>المستخدم</th><th>المتبقي</th></tr></thead><tbody>' + people().map((u) => '<tr><td>' + esc(u.name) + '</td><td class="n">' + used(u.id) + '</td><td class="n">' + (N(cfg.leaveDays) - used(u.id)) + '</td></tr>').join('') + '</tbody></table>';
    return h;
}
window.hrLeaveNew = () => { if (!gate('canHrLeaveRequest')) return; modal('<h3>طلب إجازة</h3><div class="grid2"><label class="fr"><span>من</span><input id="l_from" type="date" value="' + todayStr() + '"></label><label class="fr"><span>إلى</span><input id="l_to" type="date" value="' + todayStr() + '"></label><label class="fr" style="grid-column:1/3"><span>السبب</span><input id="l_reason"></label></div><div class="act"><button class="b pri" title="إرسال الطلب للموافقة" onclick="hrLeaveSave()">إرسال</button><button class="b" onclick="hrClose()">إلغاء</button></div>'); };
window.hrLeaveSave = async () => {
    if (!gate('canHrLeaveRequest')) return; const f = $('l_from').value, t = $('l_to').value; if (!f || !t || t < f) { toast('راجع التواريخ'); return; }
    const days = Math.round((new Date(t) - new Date(f)) / 86400000) + 1;
    await addDoc(collection(db, 'hr_leaves'), { uid: me.uid, from: f, to: t, days, reason: $('l_reason').value.trim(), status: 'pending', at: todayStr() }); hrClose(); toast('اتبعت الطلب'); render();
};
window.hrLeaveSet = async (id, st) => { if (!gate('canHrLeaveApprove')) return; await updateDoc(doc(db, 'hr_leaves', id), { status: st, decidedBy: me.name, decidedAt: todayStr() }); toast(st === 'approved' ? 'اتوافق' : 'اترفض'); render(); };

// ---------- 9-12 المرتبات والقسيمة ----------
let payMonth = monthNow();
async function salForMonth(m) { const s = await getDocs(query(collection(db, 'finance_salaries'), where('month', '==', m))); return s.docs.map((d) => ({ id: d.id, ...d.data() })); }
const entAdj = (ex, uid) => { const o = { b: 0, p: 0 }; (ex.entries || []).filter((e) => e.uid === uid).forEach((e) => { if (e.type === 'bonus') o.b += N(e.amount); else o.p += N(e.amount); }); return o; };
async function hrExtras(m) {
    const [en, ln] = await Promise.all([getDocs(query(collection(db, 'hr_entries'), where('month', '==', m))), getDocs(collection(db, 'hr_loans'))]);
    return { entries: en.docs.map((d) => ({ id: d.id, ...d.data() })), loans: ln.docs.map((d) => ({ id: d.id, ...d.data() })) };
}
const instOf = (l, m) => { if (l.status === 'stopped') return 0; const k = monthIdx(l.startMonth, m); return k >= 0 && k < N(l.months) ? Math.round(N(l.amount) / N(l.months)) : 0; };
const monthIdx = (a, b) => { const [y1, m1] = a.split('-').map(Number), [y2, m2] = b.split('-').map(Number); return (y2 - y1) * 12 + (m2 - m1); };
async function tabPayroll() {
    const [rows0, ex] = await Promise.all([salForMonth(payMonth), hrExtras(payMonth)]);
    const okIds = new Set(people().filter((u) => (prof(u.id).status || 'active') === 'active').map((u) => u.id)); const seenIds = new Set();
    const rows = rows0.filter((r) => { if (!okIds.has(r.userId) || seenIds.has(r.userId)) return false; seenIds.add(r.userId); return true; });
    let h = '<div class="bar"><label>الشهر <input type="month" value="' + payMonth + '" onchange="hrPayM(this.value)"></label>' + btn('نسخ مرتبات الشهر السابق', 'canHrPayroll', 'hrCopyPrev()', 'ينسخ الأساسي لكل الموظفين الشغالين من الشهر السابق للشهر ده (بدون مكافآت أو خصومات) ولا يلمس اللي موجود', '') + '</div>';
    if (!rows.length) return h + '<p class="mut">مفيش شيت مرتبات للشهر ده. استخدم نسخ مرتبات الشهر السابق أو افتحه من الإدارة المالية.</p>';
    return h + '<table class="t"><thead><tr><th>الموظف</th><th>الأساسي</th><th>مكافآت</th><th>خصومات</th><th>أقساط سلف</th><th>الصافي</th><th>الحالة</th><th></th></tr></thead><tbody>' + rows.map((r) => {
        const inst = ex.loans.filter((l) => l.uid === r.userId).reduce((s, l) => s + instOf(l, payMonth), 0);
        const ad = entAdj(ex, r.userId); const net = N(r.basic) + N(r.bonus) + ad.b - N(r.deduct) - ad.p - inst;
        return '<tr><td>' + esc(r.empName || uname(r.userId)) + '</td><td class="n">' + money(r.basic) + '</td><td class="n">' + money(N(r.bonus) + ad.b) + '</td><td class="n">' + money(N(r.deduct) + ad.p) + '</td><td class="n">' + money(inst) + '</td><td class="n"><b>' + money(net) + '</b></td><td>' + (r.isPaid ? '<span class="tag approved">اتصرف ' + esc(r.paidDate || '') + '</span>' : '<span class="tag pending">لسه</span>') + '</td><td>' + (has('canHrPayslip') ? '<button class="b" title="عرض قسيمة المرتب" onclick="hrSlip(\'' + r.id + '\')">قسيمة</button>' : '') + '</td></tr>'; }).join('') + '</tbody></table><p class="mut">الصرف وتاريخه بيتعملوا من الإدارة المالية، تقرير المرتبات، زي ما هو. الصافي هنا بعد أقساط السلف.</p>';
}
window.hrPayM = (v) => { payMonth = v || monthNow(); render(); };
window.hrCopyPrev = async () => {
    if (!gate('canHrPayroll')) return; const prev = prevMonth(payMonth); const [a, b] = await Promise.all([salForMonth(prev), salForMonth(payMonth)]);
    const have = new Set(b.map((r) => r.userId)); let n = 0;
    for (const r of a) { const u = users.find((x) => x.id === r.userId); if (!u || have.has(r.userId) || (prof(r.userId).status || 'active') !== 'active') continue; await addDoc(collection(db, 'finance_salaries'), { userId: r.userId, empName: r.empName || u.name, empRole: r.empRole || u.role, basic: N(r.basic), bonus: 0, bonusReason: '', deduct: 0, deductReason: '', isPaid: false, paidDate: '', month: payMonth, copiedFrom: prev }); n++; }
    toast(n ? 'اتنسخ مرتب ' + n + ' موظف من ' + prev : 'مفيش حاجة تتنسخ (موجود أو مفيش شغالين)'); render();
};
window.hrSlip = async (id) => {
    if (!gate('canHrPayslip')) return; const s = await getDoc(doc(db, 'finance_salaries', id)); const r = s.data(); const ex = await hrExtras(r.month);
    const loans = ex.loans.filter((l) => l.uid === r.userId && instOf(l, r.month) > 0); const inst = loans.reduce((a, l) => a + instOf(l, r.month), 0);
    const ents = ex.entries.filter((e) => e.uid === r.userId);
    const ad = entAdj(ex, r.userId); const net = N(r.basic) + N(r.bonus) + ad.b - N(r.deduct) - ad.p - inst;
    const line = (a, b, c) => '<tr class="' + (c || '') + '"><td>' + a + '</td><td class="n">' + b + '</td></tr>';
    const slip = '<div id="slip"><h3>قسيمة مرتب: ' + esc(r.empName || uname(r.userId)) + '</h3><p class="mut">شهر ' + esc(r.month) + ' - ' + esc(prof(r.userId).title || '') + '</p><table class="t">'
        + line('المرتب الأساسي', money(r.basic)) + line('مكافآت' + (r.bonusReason ? ' (' + esc(r.bonusReason) + ')' : ''), money(r.bonus)) + line('خصومات' + (r.deductReason ? ' (' + esc(r.deductReason) + ')' : ''), (N(r.deduct) > 0 ? '-' : '') + money(r.deduct))
        + loans.map((l) => line('قسط سلفة ' + (monthIdx(l.startMonth, r.month) + 1) + ' من ' + l.months, '-' + money(instOf(l, r.month)))).join('')
        + ents.map((e) => line((e.type === 'bonus' ? 'مكافأة إضافية (تضاف على المكافآت): ' : 'جزاء إضافي (يخصم زيادة على الخصومات): ') + esc(e.reason) + ' (' + esc(e.date) + ')', (e.type === 'bonus' ? '' : '-') + money(e.amount), 'ent')).join('')
        + line('<b>الصافي</b>', '<b>' + money(net) + '</b>', 'tot') + '</table><p class="mut">الحالة: ' + (r.isPaid ? 'اتصرف ' + esc(r.paidDate || '') : 'لسه ما اتصرفش') + '</p></div>';
    modal(slip + '<div class="act">' + (cfg.payslipSend ? btn('إرسال للموظف', 'canHrPayslipSend', "hrSend('" + id + "')", 'يبعت القسيمة لحساب الموظف جوه البرنامج (مفتاح الإرسال في الإعدادات)', 'pri') : '<span class="mut">إرسال القسيمة مقفول من الإعدادات</span>') + '<button class="b" title="طباعة القسيمة" onclick="window.print()">طباعة</button><button class="b" onclick="hrClose()">إغلاق</button></div>');
};
window.hrSend = async (id) => {
    if (!gate('canHrPayslipSend')) return; if (!cfg.payslipSend) { toast('إرسال القسيمة مقفول من الإعدادات'); return; }
    const s = await getDoc(doc(db, 'finance_salaries', id)); const r = s.data(); const ex = await hrExtras(r.month); const ad = entAdj(ex, r.userId); const inst = ex.loans.filter((l) => l.uid === r.userId).reduce((q, l) => q + instOf(l, r.month), 0);
    await addDoc(collection(db, 'hr_payslips'), { uid: r.userId, month: r.month, salaryId: id, sentBy: me.name, sentAt: todayStr(), net: N(r.basic) + N(r.bonus) + ad.b - N(r.deduct) - ad.p - inst }); hrClose(); toast('اتبعتت القسيمة للموظف');
};

// ---------- 13-16 المستحقات ----------
async function tabDues() {
    const ex = await hrExtras(monthNow()); const all = (await getDocs(collection(db, 'hr_entries'))).docs.map((d) => ({ id: d.id, ...d.data() }));
    let h = '<div class="bar">' + btn('سلفة جديدة', 'canHrAdvances', 'hrLoanNew()', 'تسجيل سلفة على المرتب مع عدد شهور التقسيط', 'pri') + btn('جزاء أو مكافأة', 'canHrEntries', 'hrEntryNew()', 'تسجيل جزاء أو مكافأة بسبب مكتوب وتاريخ', 'pri') + '</div>';
    if (has('canHrAdvances')) h += '<h4>السلف (القسط بيتخصم تلقائي في قسيمة كل شهر)</h4><table class="t"><thead><tr><th>الموظف</th><th>المبلغ</th><th>الشهور</th><th>القسط</th><th>البداية</th><th>اتخصم</th><th>المتبقي</th><th>الحالة</th><th></th></tr></thead><tbody>' + ex.loans.map((l) => { const done = Math.max(0, Math.min(N(l.months), monthIdx(l.startMonth, monthNow()) + 1)); const left = N(l.amount) - done * Math.round(N(l.amount) / N(l.months)); return '<tr><td>' + esc(uname(l.uid)) + '</td><td class="n">' + money(l.amount) + '</td><td class="n">' + l.months + '</td><td class="n">' + money(N(l.amount) / N(l.months)) + '</td><td>' + esc(l.startMonth) + '</td><td class="n">' + done + '</td><td class="n">' + money(Math.max(0, left)) + '</td><td><span class="tag ' + (l.status === 'stopped' || left <= 0 ? 'rejected' : 'active') + '">' + (l.status === 'stopped' ? 'موقوفة' : left <= 0 ? 'خلصت' : 'شغالة') + '</span></td><td>' + (l.status !== 'stopped' && left > 0 ? btn('إيقاف', 'canHrAdvances', "hrLoanStop('" + l.id + "')", 'إيقاف الخصم التلقائي لباقي السلفة') : '') + '</td></tr>'; }).join('') + '</tbody></table>';
    if (has('canHrEntries')) h += '<h4>جزاءات ومكافآت</h4><table class="t"><thead><tr><th>الموظف</th><th>النوع</th><th>المبلغ</th><th>السبب</th><th>التاريخ</th></tr></thead><tbody>' + all.sort((a, b) => String(b.date).localeCompare(String(a.date))).map((e) => '<tr><td>' + esc(uname(e.uid)) + '</td><td>' + (e.type === 'bonus' ? 'مكافأة' : 'جزاء') + '</td><td class="n">' + money(e.amount) + '</td><td>' + esc(e.reason) + '</td><td>' + esc(e.date) + '</td></tr>').join('') + '</tbody></table>';
    h += '<p class="mut">عمولات الموظف بتظهر في كشف حساب الموظف في الإدارة المالية وفي تقرير التكلفة هنا. الجزاءات والمكافآت المسجلة هنا بتظهر في قسيمة المرتب، والأرقام المتسجلة من لوحة الإدارة بتفضل زي ما هي في شيت المرتبات.</p>';
    return h;
}
const empSelect = (id) => '<select id="' + id + '">' + people().filter((u) => (prof(u.id).status || 'active') === 'active').map((u) => '<option value="' + u.id + '">' + esc(u.name) + '</option>').join('') + '</select>';
window.hrLoanNew = () => { if (!gate('canHrAdvances')) return; modal('<h3>سلفة جديدة</h3><p class="mut">القاعدة الحالية: أقصى ' + N(cfg.advMaxMonths) + ' شهور، والقسط الشهري لا يزيد عن ' + N(cfg.advMaxPct) + '% من المرتب الأساسي.</p><div class="grid2"><label class="fr"><span>الموظف</span>' + empSelect('a_u') + '</label><label class="fr"><span>المبلغ</span><input id="a_amt" type="number" min="1"></label><label class="fr"><span>عدد الشهور</span><input id="a_m" type="number" min="1" value="3"></label><label class="fr"><span>أول شهر خصم</span><input id="a_s" type="month" value="' + addMonths(monthNow(), 1) + '"></label></div><div class="act"><button class="b pri" title="تسجيل السلفة" onclick="hrLoanSave()">حفظ</button><button class="b" onclick="hrClose()">إلغاء</button></div>'); };
window.hrLoanSave = async () => {
    if (!gate('canHrAdvances')) return; const uid = $('a_u').value, amt = N($('a_amt').value), m = Math.round(N($('a_m').value)), s = $('a_s').value; const u = users.find((x) => x.id === uid);
    if (!(amt > 0) || !(m > 0) || !s) { toast('كمل البيانات'); return; }
    if (m > N(cfg.advMaxMonths)) { toast('أقصى عدد شهور ' + N(cfg.advMaxMonths)); return; }
    if (N(u.basicSalary) > 0 && amt / m > N(u.basicSalary) * N(cfg.advMaxPct) / 100) { toast('القسط أكبر من ' + N(cfg.advMaxPct) + '% من المرتب'); return; }
    await addDoc(collection(db, 'hr_loans'), { uid, amount: amt, months: m, startMonth: s, status: 'active', by: me.name, at: todayStr() }); hrClose(); toast('اتسجلت السلفة'); render();
};
window.hrLoanStop = async (id) => { if (!gate('canHrAdvances')) return; await updateDoc(doc(db, 'hr_loans', id), { status: 'stopped' }); toast('اتوقفت'); render(); };
window.hrEntryNew = () => { if (!gate('canHrEntries')) return; modal('<h3>جزاء أو مكافأة</h3><div class="grid2"><label class="fr"><span>الموظف</span>' + empSelect('e_u') + '</label><label class="fr"><span>النوع</span><select id="e_t"><option value="penalty">جزاء</option><option value="bonus">مكافأة</option></select></label><label class="fr"><span>المبلغ</span><input id="e_amt" type="number" min="1"></label><label class="fr"><span>التاريخ</span><input id="e_d" type="date" value="' + todayStr() + '"></label><label class="fr" style="grid-column:1/3"><span>السبب (إجباري)</span><input id="e_r"></label></div><div class="act"><button class="b pri" title="تسجيل" onclick="hrEntrySave()">حفظ</button><button class="b" onclick="hrClose()">إلغاء</button></div>'); };
window.hrEntrySave = async () => {
    if (!gate('canHrEntries')) return; const r = $('e_r').value.trim(), amt = N($('e_amt').value), d = $('e_d').value;
    if (!r) { toast('اكتب السبب'); return; } if (!(amt > 0) || !d) { toast('كمل البيانات'); return; }
    await addDoc(collection(db, 'hr_entries'), { uid: $('e_u').value, type: $('e_t').value, amount: amt, reason: r, date: d, month: d.slice(0, 7), by: me.name }); hrClose(); toast('اتسجل'); render();
};

// ---------- 19-21 التقارير ----------
let repMonth = monthNow();
async function tabReports() {
    const [sal, ex, props] = await Promise.all([salForMonth(repMonth), hrExtras(repMonth), getDocs(query(collection(db, 'properties'), where('status', '==', 'تم البيع')))]);
    const sold = props.docs.map((d) => d.data()).filter((p) => String(p.statusDate || p.saleDate || p.date || '').startsWith(repMonth) && p.salePostedAt);
    const commOf = (u) => sold.filter((p) => String(p.salesName || '').trim() === String(u.name || '').trim()).reduce((s, p) => s + N(p.salesComm || p.salesCommission || p.commission), 0);
    let tot = { s: 0, c: 0, a: 0 };
    const rows = people().filter((u) => (prof(u.id).status || 'active') === 'active').map((u) => {
        const r = sal.find((x) => x.userId === u.id); const ad = entAdj(ex, u.id); const s = r ? N(r.basic) + N(r.bonus) + ad.b - N(r.deduct) - ad.p : 0; const c = commOf(u);
        const a = ex.loans.filter((l) => l.uid === u.id).reduce((q, l) => q + instOf(l, repMonth), 0); tot.s += s; tot.c += c; tot.a += a;
        return '<tr><td>' + esc(u.name) + '</td><td class="n">' + money(s) + '</td><td class="n">' + money(c) + '</td><td class="n">' + money(a) + '</td></tr>'; }).join('');
    const act = people().filter((u) => (prof(u.id).status || 'active') === 'active');
    const byTeam = {}; act.forEach((u) => { const t = teams[u.teamId] || 'من غير تيم'; (byTeam[t] = byTeam[t] || []).push(N(u.basicSalary)); });
    const avg = act.length ? act.reduce((s, u) => s + N(u.basicSalary), 0) / act.length : 0;
    return '<div class="bar"><label>الشهر <input type="month" value="' + repMonth + '" onchange="hrRepM(this.value)"></label></div>'
        + '<h4>إجمالي تكلفة الموظفين الشهرية</h4><table class="t"><thead><tr><th>الموظف</th><th>المرتب الصافي (قبل السلف)</th><th>عمولات مؤكدة في الشهر</th><th>أقساط سلف الشهر</th></tr></thead><tbody>' + rows + '</tbody><tfoot><tr class="tot"><td>الإجمالي</td><td class="n">' + money(tot.s) + '</td><td class="n">' + money(tot.c) + '</td><td class="n">' + money(tot.a) + '</td></tr></tfoot></table><p class="mut">التكلفة الكلية = مرتبات + عمولات + سلف = <b>' + money(tot.s + tot.c + tot.a) + '</b> (العمولات المحسوبة هنا هي المبيعات المؤكدة بقيد، زي تقرير العمولات).</p>'
        + '<h4>عدد الموظفين لكل تيم ومتوسط المرتب</h4><table class="t"><thead><tr><th>التيم</th><th>العدد</th><th>متوسط المرتب الأساسي</th></tr></thead><tbody>' + Object.keys(byTeam).map((t) => '<tr><td>' + esc(t) + '</td><td class="n">' + byTeam[t].length + '</td><td class="n">' + money(byTeam[t].reduce((s, v) => s + v, 0) / byTeam[t].length) + '</td></tr>').join('') + '</tbody><tfoot><tr class="tot"><td>كل الموظفين الشغالين</td><td class="n">' + act.length + '</td><td class="n">' + money(avg) + '</td></tr></tfoot></table>'
        + '<h4>كشف حساب الموظف</h4><p class="mut">كشف الحساب التفصيلي (مرتب + عمولات + سلف) موجود في الإدارة المالية: <a href="finance.html" title="فتح كشف حساب الموظف في الإدارة المالية">الإدارة المالية، كشف حساب الموظف</a>.</p>';
}
window.hrRepM = (v) => { repMonth = v || monthNow(); render(); };

// ---------- إعدادات ----------
function tabSettings() {
    return '<div class="grid2" style="max-width:640px">'
        + '<label class="fr" title="لو مقفول، زرار إرسال القسيمة للموظف بيختفي"><span>إرسال قسيمة المرتب للموظف</span><select id="s_send"><option value="1"' + (cfg.payslipSend ? ' selected' : '') + '>مفتوح</option><option value="0"' + (!cfg.payslipSend ? ' selected' : '') + '>مقفول</option></select></label>'
        + '<label class="fr" title="أقصى عدد شهور لتقسيط السلفة"><span>أقصى شهور تقسيط السلفة</span><input id="s_mm" type="number" min="1" value="' + N(cfg.advMaxMonths) + '"></label>'
        + '<label class="fr" title="أقصى قسط شهري كنسبة من المرتب الأساسي"><span>أقصى قسط شهري (% من المرتب)</span><input id="s_pct" type="number" min="1" max="100" value="' + N(cfg.advMaxPct) + '"></label>'
        + '<label class="fr"><span>الرصيد السنوي للإجازات (أيام)</span><input id="s_lv" type="number" min="0" value="' + N(cfg.leaveDays) + '"></label>'
        + '<label class="fr"><span>بداية الدوام</span><input id="s_ws" type="time" value="' + esc(cfg.workStart) + '"></label>'
        + '<label class="fr"><span>دقائق السماح</span><input id="s_gr" type="number" min="0" value="' + N(cfg.graceMin) + '"></label></div>'
        + '<div class="act" style="justify-content:flex-start"><button class="b pri" title="حفظ الإعدادات" onclick="hrSaveCfg()">حفظ الإعدادات</button></div>'
        + '<p class="mut">القيم دي افتراضية للتجربة. الإرسال وقاعدة التقسيط قراره ليوسف قبل ما تنزل على النظام الحقيقي.</p>';
}
window.hrSaveCfg = async () => {
    if (!gate('canHrSettings')) return;
    cfg = Object.assign(cfg, { payslipSend: $('s_send').value === '1', advMaxMonths: N($('s_mm').value) || 6, advMaxPct: N($('s_pct').value) || 30, leaveDays: N($('s_lv').value), workStart: $('s_ws').value || '09:00', graceMin: N($('s_gr').value) });
    await setDoc(doc(db, 'settings', 'hrConfig'), cfg, { merge: true }); toast('اتحفظت الإعدادات'); render();
};

// ---------- الهيكل ----------
const TABS = [['cards', 'بطاقات الموظفين', 'canHrView', tabCards], ['att', 'الحضور والانصراف', null, tabAttendance, ['canHrAttendanceManage', 'canHrSelfCheckin']], ['leave', 'الإجازات', null, tabLeaves, ['canHrLeaveRequest', 'canHrLeaveApprove']], ['pay', 'المرتبات والقسيمة', null, tabPayroll, ['canHrPayroll', 'canHrPayslip']], ['dues', 'السلف والجزاءات', null, tabDues, ['canHrAdvances', 'canHrEntries']], ['rep', 'التقارير', 'canHrReports', tabReports], ['set', 'الإعدادات', 'canHrSettings', tabSettings]];
const canTab = (t) => t[2] ? has(t[2]) : (t[4] || []).some(has);
let cur = null;
async function render() {
    const tabs = TABS.filter(canTab); if (!cur || !tabs.find((t) => t[0] === cur)) cur = tabs[0][0];
    $('tabs').innerHTML = tabs.map((t) => '<button class="tb ' + (t[0] === cur ? 'on' : '') + '" onclick="hrTab(\'' + t[0] + '\')" title="' + esc(t[1]) + '">' + t[1] + '</button>').join('');
    $('view').innerHTML = '<p class="mut">لحظة...</p>';
    try { $('view').innerHTML = await TABS.find((t) => t[0] === cur)[3](); } catch (e) { console.error(e); $('view').innerHTML = '<p class="warn">حصلت مشكلة في تحميل الشاشة: ' + esc(e.message || e) + '</p>'; }
}
window.hrTab = (k) => { cur = k; render(); };

onAuthStateChanged(auth, async (user) => {
    if (!user) { window.location.replace('index.html'); return; }
    try {
    const uSnap = await getDoc(doc(db, 'users', user.uid)); const ud = uSnap.exists() ? uSnap.data() : {};
    me = { uid: user.uid, name: String(ud.name || '').trim() }; const raw = ud.role || 'pending'; const norm = String(raw).trim().toLowerCase();
    isAdmin = norm === 'admin';
    if (!isAdmin && !['customer', 'client', 'blocked', 'pending'].includes(norm)) { const rs = await getDocs(query(collection(db, 'roles'), where('name', '==', raw))); if (!rs.empty) perms = rs.docs[0].data().perms || {}; }
    if (isAdmin) { const pv = new URLSearchParams(location.search).get('preview'); if (pv !== null) { isAdmin = false; perms = {}; pv.split(',').map((s) => s.trim()).filter(Boolean).forEach((k) => { perms[k] = true; }); } }
    if (!TABS.some(canTab)) { alert('عفواً، ليس لديك صلاحية دخول الموارد البشرية.'); window.location.replace('index.html'); return; }
    try { await loadAll(); } catch (e) { console.error(e); toast('تعذر تحميل البيانات'); }
    render();
    } catch (e) {
        console.error('hr auth failed', e);
        try { document.getElementById('view').innerHTML = '<p class="warn">تعذر تحميل بيانات الموارد البشرية من السيرفر. <button class="b" onclick="location.reload()" title="إعادة تحميل الصفحة">إعادة المحاولة</button></p>'; } catch (_) {}
    } finally {
        document.body.style.visibility = 'visible';
    }
});

/* لو قراءة البيانات علّقت (مش رجعت بنجاح ولا بخطأ) منسيبش الشاشة مخفية */
setTimeout(function () {
    try {
        if (getComputedStyle(document.body).visibility === 'hidden') {
            document.body.style.visibility = 'visible';
            var v = document.getElementById('view');
            if (v) v.innerHTML = '<p class="warn">السيرفر بطيء في الرد. <button class="b" onclick="location.reload()" title="إعادة تحميل الصفحة">إعادة المحاولة</button></p>';
        }
    } catch (e) {}
}, 15000);
window.__HR_PERMS = PERMS;
