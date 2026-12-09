// كشف حساب الموظف (قراءة فقط، لا يكتب أي بيانات).
// المصادر الموجودة: users + finance_salaries (المرتب)، حاسبة العمولات المشتركة commission_effective.js على بيعات الشهر (العمولات بنفس أرقام تقرير العمولات)، finance_transactions (السلف والمصروفات من الخزينة).
import { db, auth } from './firebase-config.js';
import { collection, getDocs, query, where } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";
/* حساب فني مش شخص: الصفحة دي مش بتحمل auth.js، فبنعرّف نفس الفلتر محليًا.
   الحساب الفني (support) ممنوع يظهر في أي قايمة أشخاص: مرتبات، عمولات، كشوف، تيمات. */
if (typeof window.isTechAccount !== 'function') {
    window.isTechAccount = function (u) {
        if (!u) return false;
        if (u.isTechnicalAccount === true) return true;
        var r = String(u.role || '').trim().toLowerCase();
        var m = String(u.email || '').trim().toLowerCase();
        var n = String(u.username || '').trim().toLowerCase();
        return r === 'support' || m.indexOf('support@') === 0 || n === 'support';
    };
}
if (typeof window.onlyPeople !== 'function') {
    window.onlyPeople = function (arr) {
        return (Array.isArray(arr) ? arr : []).filter(function (u) { return !window.isTechAccount(u); });
    };
}

const esc = (v) => String(v === null || v === undefined ? '' : v).replace(/[&<>"'`]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '`': '&#96;' }[c]));
const fmt = (num) => { if (!num && num !== 0) return '-'; return new Intl.NumberFormat('en-US').format(Math.round(num)); };
const norm = (x) => String(x || '').toLowerCase().replace(/[\u064B-\u065F\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/\s+/g, ' ').trim();
const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const monthOf = (p) => String(p.statusDate || p.date || p.saleDate || '').slice(0, 7);
const safeKey = (x) => String(x).replace(/[^A-Za-z0-9_\-]/g, '_');

async function ensureUsers() {
    if (!Array.isArray(window.allUsersData) || !window.allUsersData.length) {
        const s = await getDocs(collection(db, 'users'));
        window.allUsersDataFull = s.docs.map(d => ({ id: d.id, ...d.data() }));
        window.allUsersData = (typeof window.onlyPeople === "function" ? window.onlyPeople(window.allUsersDataFull) : window.allUsersDataFull);
    }
    return window.allUsersData;
}
async function ensureTeams() {
    if (!Array.isArray(window.__finTeams)) {
        try { const s = await getDocs(collection(db, 'teams')); window.__finTeams = s.docs.map(d => ({ id: d.id, ...d.data() })); } catch (e) { window.__finTeams = []; }
    }
    return window.__finTeams;
}
async function readSoldProps() {
    const store = Array.isArray(window.dataStore) ? window.dataStore.filter(p => p.status === 'تم البيع') : [];
    if (store.length) return store;
    if (typeof window.__finReadSoldReserved === 'function') {
        const r = await window.__finReadSoldReserved(['تم البيع']);
        return r.docs.map(d => ({ id: d.id, ...d.data() }));
    }
    const s = await getDocs(query(collection(db, 'properties'), where('status', '==', 'تم البيع')));
    return s.docs.map(d => ({ id: d.id, ...d.data() }));
}

// نفس منطق تقرير العمولات في المالية (finance_app.js): نفس الحاسبة المشتركة ونفس حقول الصرف والسلف على الوحدة
function linesFor(p, ce, teamOf, tlFallback) {
    const lines = [];
    const indirect = p.commissionSource === 'indirect';
    if ((p.commissionSource === 'board' || p.commissionSource === 'target_only') && !(Number(p.commissionAmount) > 0) && !p.commissionLines) return lines;

    let calc = null;
    if (ce) {
        try {
            const r = ce.compute(p);
            if (r && !r.flags.some(f => f === 'NO_SOURCE' || f === 'NO_SOLD_DATE' || f === 'ZERO_BY_RULE' || f === 'UNKNOWN_SOURCE')) calc = r;
        } catch (e) {}
    }

    const paidLines = (p.commissionLines && typeof p.commissionLines === 'object') ? p.commissionLines : {};
    const advOf = (key) => { const a = p.commissionAdvances && typeof p.commissionAdvances === 'object' ? p.commissionAdvances[key] : null; return a && Array.isArray(a.payments) && a.payments.length ? a : null; };
    const advPaid = (a) => a ? round2(a.payments.reduce((s, x) => s + (Number(x.amount) || 0), 0)) : 0;

    // البند الرئيسي (سيلز البيعة، أو البروكر في بيعة بروكر) — البيعة المشتركة تنقسم على السيلز بنفس نسب الحاسبة
    const mainPaid = !!(p.isCommissionPaid || p.isCommPaid);
    const advM = advOf('main');
    let comm = Number(p.commissionAmount) || (indirect ? Number(p.brokerCommission) : Number(p.salesComm)) || 0;
    if (calc && !mainPaid && !indirect) { const sr = calc.rows.find(x => x.id === 'sales'); if (sr && sr.amount > 0) comm = sr.amount; }
    if (!mainPaid && advM) comm = Number(advM.total) || comm;
    if (calc && !indirect && Array.isArray(calc.allocation) && calc.allocation.length > 1) {
        calc.allocation.forEach(a => { if (a.name && a.amount > 0) lines.push({ key: 'main', role: 'سيلز', person: a.name, amount: a.amount, isPaid: mainPaid, paidAmt: mainPaid ? a.amount : 0, paidDate: p.commissionPaidDate || '', suggested: false }); });
    } else {
        lines.push({ key: 'main', role: indirect ? 'بروكر' : 'سيلز', person: indirect ? (p.brokerName || 'غير مسجل') : (p.salesName || 'غير مسجل'), amount: comm, isPaid: mainPaid, paidAmt: mainPaid ? comm : advPaid(advM), paidDate: p.commissionPaidDate || '', suggested: false });
    }

    if (calc) {
        const salesRow = calc.rows.find(x => x.id === 'sales'), tlRow = calc.rows.find(x => x.id === 'tl');
        if (indirect && salesRow && salesRow.amount > 0) lines.push({ key: 'sales', role: 'سيلز', person: (calc.allocation || []).map(a => a.name).filter(Boolean).join(' + ') || p.salesName || '', amount: salesRow.amount });
        if (tlRow && tlRow.amount > 0) {
            const parts = (calc.tlAllocation && calc.tlAllocation.parts) || [];
            if (parts.length) parts.forEach((a, i) => { if (a.amount > 0) lines.push({ key: 'tl' + i, role: 'تيم ليدر', person: a.team || tlFallback(p), amount: a.amount }); });
            else lines.push({ key: 'tl0', role: 'تيم ليدر', person: tlFallback(p), amount: tlRow.amount });
        }
        calc.rows.forEach(x => { if (x.id !== 'sales' && x.id !== 'tl' && x.amount > 0) lines.push({ key: 'row_' + safeKey(x.id), role: x.title || 'مستفيد', person: x.name || '', amount: x.amount }); });
        if (!indirect && calc.broker > 0) lines.push({ key: 'broker', role: 'بروكر', person: p.brokerName || '', amount: calc.broker });
        // بنود مقترحة من جدول العمولات الافتراضي (باقي الفريق) — نفس عرض شاشة الأوبريشن: مبدئية حتى تتأكد
        if (calc.rosterSource === 'unassigned' && globalThis.CommissionCore) {
            try {
                const vs = ce.state().versions, lv = vs[vs.length - 1];
                const col = p.commissionSource === 'personal' ? 'personal' : (indirect ? 'indirect' : 'company');
                const pr = Number(p.priceAtSale) || Number(p.price) || 0;
                (lv.rows || []).forEach(x => {
                    if (x.role === 'sales' || x.role === 'tl' || !x.active || !String(x.name || '').trim()) return;
                    lines.push({ key: 'row_' + safeKey(x.id), role: x.title || 'مستفيد', person: x.name, amount: globalThis.CommissionCore.amountFor(x[col], pr), suggested: true });
                });
            } catch (e) {}
        }
    }

    // دمج البنود المصروفة المحفوظة على الوحدة + حالة السلف لكل بند (نفس ترتيب تقرير العمولات)
    Object.keys(paidLines).forEach(k => { if (!lines.some(l => l.key === k)) lines.push({ key: k, role: paidLines[k].role || 'عمولة', person: paidLines[k].person || '', amount: Number(paidLines[k].amount) || 0 }); });
    lines.forEach(l => {
        if (l.key === 'main') return; // حالة البند الرئيسي محسوبة فوق
        const pd = paidLines[l.key] || null;
        const advL = advOf(l.key);
        l.isPaid = !!pd;
        l.amount = pd ? (Number(pd.amount) || 0) : (advL ? (Number(advL.total) || l.amount) : l.amount);
        l.person = pd ? (pd.person || l.person) : (advL ? (advL.person || l.person) : l.person);
        l.paidAmt = pd ? l.amount : advPaid(advL);
        l.paidDate = pd ? (pd.date || '') : '';
    });
    return lines.filter(l => l.amount > 0 || l.paidAmt > 0);
}

function card(title, inner) {
    return `<div style="background:#fff;border:1px solid #d3cfc6;border-radius:12px;padding:12px;margin-bottom:12px"><h3 style="margin:0 0 8px;font-weight:900;font-size:13px;color:#25303b">${title}</h3>${inner}</div>`;
}
function statBox(t, v, color) {
    return `<div style="background:#fff;border:2px solid ${color || '#d3cfc6'};border-radius:10px;padding:8px;text-align:center"><small style="display:block;color:#5b6670;font-size:11px">${t}</small><b class="eng-num" style="font-size:15px">${v}</b></div>`;
}

window.loadEmpStatement = async () => {
    try {
        const users = await ensureUsers();
        const dl = document.getElementById('empStmtNamesList');
        if (dl && !dl.options.length) {
            const names = users.filter(u => !['blocked', 'customer', 'client', 'pending'].includes(String(u.role || '').trim().toLowerCase())).map(u => String(u.name || '').trim()).filter(Boolean);
            dl.innerHTML = [...new Set(names)].sort((a, b) => a.localeCompare(b, 'ar')).map(n => `<option value="${esc(n)}">`).join('');
        }
        const mEl = document.getElementById('empStmtMonth');
        if (mEl && !mEl.value) {
            const now = new Date();
            mEl.value = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
        }
    } catch (e) { console.error(e); }
};

window.buildEmpStatement = async () => {
    const body = document.getElementById('empStmtBody');
    const name = String(document.getElementById('empStmtName')?.value || '').trim();
    const month = String(document.getElementById('empStmtMonth')?.value || '');
    if (!name) return alert('اكتب اسم الموظف الأول.');
    if (!/^\d{4}-\d{2}$/.test(month)) return alert('اختر الشهر.');
    body.innerHTML = `<div class="text-center text-slate-400 font-bold py-10 animate-pulse">جاري تجميع كشف الحساب...</div>`;

    try {
        const users = await ensureUsers();
        const teams = await ensureTeams();
        const target = norm(name);
        const userDoc = users.find(u => norm(u.name) === target) || null;
        const userTeam = userDoc && userDoc.teamId ? (teams.find(t => t.id === userDoc.teamId || t.name === userDoc.teamId) || null) : null;
        const userTeamName = userTeam ? String(userTeam.name || '') : '';
        const isLeader = !!(userDoc && (userDoc.isTeamLeader || String(userDoc.role || '').toLowerCase().includes('leader')));
        const empRole = !userDoc ? 'بدون حساب بالنظام' : (userDoc.role === 'sales' ? 'مبيعات' : (String(userDoc.role || '').toLowerCase().includes('leader') ? 'تيم ليدر' : userDoc.role));

        // 1) المرتب
        let sal = null;
        if (userDoc) {
            const salSnap = await getDocs(query(collection(db, 'finance_salaries'), where('userId', '==', userDoc.id), where('month', '==', month)));
            sal = salSnap.empty ? null : { id: salSnap.docs[0].id, ...salSnap.docs[0].data() };
        }
        const basic = sal ? Number(sal.basic) || 0 : (userDoc ? Number(userDoc.basicSalary) || 0 : 0);
        const bonus = sal ? Number(sal.bonus) || 0 : 0;
        const deduct = sal ? Number(sal.deduct) || 0 : 0;
        const netSal = basic + bonus - deduct;
        const salPaid = sal ? !!sal.isPaid : false;
        const salPaidDate = sal && sal.paidDate ? sal.paidDate : '-';

        // 2) عمولات بيعات الشهر (نفس حاسبة تقرير العمولات)
        const sold = (await readSoldProps()).filter(p => p.salePostedAt && monthOf(p) === month); // بوابة العمولة: مبيعات مؤكدة بس
        let ce = null;
        try {
            ce = (await import('./commission_effective.js')).default;
            await ce.load();
            const yrs = [...new Set(sold.map(p => monthOf(p).slice(0, 4)).filter(y => /^\d{4}$/.test(y)))];
            for (const y of yrs) await ce.ensureYear(y);
        } catch (e) { ce = null; }

        const teamOf = (nm) => {
            const n = String(nm || '').trim();
            if (!n || n === 'مجلس الإدارة') return '';
            const u = users.find(x => norm(x.name) === norm(n));
            if (!u || !u.teamId) return '';
            const t = teams.find(x => x.id === u.teamId || x.name === u.teamId);
            return t ? String(t.name || '') : '';
        };
        const tlFallback = (p) => {
            const names = String(p.salesName || '').split(/[\s]*[\+\/،,][\s]*|[\s]+و[\s]+/).map(n => n.trim()).filter(n => n);
            const out = [];
            names.forEach(n => { const t = teamOf(n); if (t && t !== 'بدون تيم' && !out.includes(t)) out.push(t); });
            return out.join(' + ') || p.dealTeamName || p.teamName || 'بدون تيم';
        };

        let commRows = [];
        sold.forEach(p => {
            linesFor(p, ce, teamOf, tlFallback).forEach(l => {
                const personN = norm(l.person);
                let mine = personN === target;
                // بند التيم ليدر بيتسجل باسم التيم: ينسب للموظف لو هو ليدر التيم ده
                if (!mine && isLeader && userTeamName && l.role === 'تيم ليدر' && personN === norm(userTeamName)) mine = true;
                if (!mine) return;
                commRows.push({
                    date: String(p.statusDate || p.date || p.saleDate || '-'),
                    code: p.code || '-', buyer: p.buyerName || '-', role: l.role,
                    amount: l.amount, isPaid: l.isPaid, paidAmt: l.paidAmt || 0, paidDate: l.paidDate || '-', suggested: !!l.suggested
                });
            });
        });
        commRows.sort((a, b) => a.date.localeCompare(b.date));
        const commTotal = round2(commRows.reduce((s, r) => s + r.amount, 0));
        const commPaidTotal = round2(commRows.reduce((s, r) => s + (r.isPaid ? r.amount : r.paidAmt), 0));

        // 3) السلف والمصروفات من الخزينة خلال الشهر (باسم الموظف مدين أو دائن)
        const tSnap = await getDocs(query(collection(db, 'finance_transactions'), where('date', '>=', month + '-01'), where('date', '<=', month + '-31')));
        const payRows = [];
        tSnap.docs.forEach(d => {
            const t = d.data();
            const dSub = norm(t.debitSub), cSub = norm(t.creditSub);
            if (t.type === 'expense' && dSub === target) payRows.push({ date: t.date || '-', desc: t.desc || '-', method: t.paymentMethod || '-', note: t.note || '', amount: Number(t.amount) || 0, dir: 'له' });
            else if (t.type === 'income' && cSub === target) payRows.push({ date: t.date || '-', desc: t.desc || '-', method: t.paymentMethod || '-', note: t.note || '', amount: -(Number(t.amount) || 0), dir: 'استرداد' });
        });
        payRows.sort((a, b) => a.date.localeCompare(b.date));
        const payTotal = round2(payRows.reduce((s, r) => s + r.amount, 0));

        // 4) الملخص
        const hasSal = !!userDoc;
        const dueTotal = round2((hasSal ? netSal : 0) + commTotal);
        const remain = round2(dueTotal - payTotal);

        let h = `<div style="max-width:1100px;margin:0 auto">`;
        h += card('بيانات الكشف', `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px">
            ${statBox('الموظف', esc(name))}
            ${statBox('الوظيفة', esc(empRole))}
            ${statBox('التيم', esc(userTeamName || '-'))}
            ${statBox('الشهر', esc(month.split('-').reverse().join('-')))}
        </div>`);

        h += `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:8px;margin-bottom:12px">
            ${statBox('صافي المرتب المستحق', fmt(netSal) + ' ج')}
            ${statBox('عمولات الشهر المستحقة', fmt(commTotal) + ' ج', '#4b6580')}
            ${statBox('إجمالي المصروف والسلف في الشهر', fmt(payTotal) + ' ج', '#b7791f')}
            ${statBox(remain >= 0 ? 'المتبقي له' : 'المتبقي عليه', fmt(Math.abs(remain)) + ' ج', remain >= 0 ? '#2f6f4f' : '#a33b3b')}
        </div>`;

        // المرتب
        if (!userDoc) {
            h += card('المرتب', `<div style="font-size:12px;color:#6b5b1b">مفيش حساب موظف بالنظام بالاسم ده، فقسم المرتب غير متاح. العمولات والخزينة بتتطابق بالاسم فقط.</div>`);
        } else {
            h += card('المرتب عن الشهر', `<table class="excel-table" style="width:100%"><thead><tr><th>الأساسي</th><th>مكافآت/بدلات</th><th>سبب المكافأة</th><th>سلف/خصم</th><th>سبب الخصم</th><th>الصافي</th><th>حالة الصرف</th><th>تاريخ الصرف</th></tr></thead><tbody><tr>
                <td class="eng-num text-center">${fmt(basic)}</td>
                <td class="eng-num text-center">${fmt(bonus)}</td>
                <td class="text-center">${esc(sal ? (sal.bonusReason || '-') : '-')}</td>
                <td class="eng-num text-center">${fmt(deduct)}</td>
                <td class="text-center">${esc(sal ? (sal.deductReason || '-') : '-')}</td>
                <td class="eng-num text-center" style="font-weight:900">${fmt(netSal)}</td>
                <td class="text-center">${salPaid ? '<span style="color:#2f6f4f;font-weight:900">تم الصرف</span>' : '<span style="color:#a33b3b;font-weight:900">لم تصرف</span>'}</td>
                <td class="eng-num text-center">${esc(salPaidDate)}</td>
            </tr></tbody></table>${!sal ? '<div style="font-size:11px;color:#6b5b1b;margin-top:6px">مفيش سجل مرتب محفوظ للشهر ده؛ الأساسي معروض من ملف الموظف.</div>' : ''}`);
        }

        // العمولات
        let commHtml = '';
        if (!commRows.length) commHtml = '<div style="font-size:12px;color:#5b6670">مفيش عمولات مستحقة له على بيعات الشهر ده.</div>';
        else {
            commHtml = `<table class="excel-table" style="width:100%"><thead><tr><th>التاريخ</th><th>الوحدة</th><th>العميل</th><th>الدور</th><th>المبلغ</th><th>الحالة</th><th>تاريخ الصرف</th></tr></thead><tbody>`;
            commRows.forEach(r => {
                const st = r.isPaid ? '<span style="color:#2f6f4f;font-weight:900">تم الصرف</span>'
                    : (r.paidAmt > 0 ? `<span style="color:#b7791f;font-weight:900">مصروف ${fmt(r.paidAmt)} / متبقي ${fmt(Math.max(0, round2(r.amount - r.paidAmt)))}</span>`
                    : (r.suggested ? '<span style="color:#b7791f;font-weight:900">مقترح (يتأكد من الأوبريشن)</span>' : '<span style="color:#a33b3b;font-weight:900">لم تصرف</span>'));
                commHtml += `<tr><td class="eng-num text-center">${esc(r.date)}</td><td class="eng-num text-center" style="font-weight:900">${esc(r.code)}</td><td class="text-center">${esc(r.buyer)}</td><td class="text-center">${esc(r.role)}</td><td class="eng-num text-center" style="font-weight:900">${fmt(r.amount)}</td><td class="text-center">${st}</td><td class="eng-num text-center">${esc(r.isPaid ? r.paidDate : '-')}</td></tr>`;
            });
            commHtml += `</tbody><tfoot><tr><td colspan="4" style="font-weight:900">الإجمالي</td><td class="eng-num text-center" style="font-weight:900">${fmt(commTotal)}</td><td class="text-center" style="font-weight:900">مصروف ${fmt(commPaidTotal)} / متبقي ${fmt(Math.max(0, round2(commTotal - commPaidTotal)))}</td><td></td></tr></tfoot></table>`;
        }
        h += card('عمولات بيعات الشهر (نفس أرقام تقرير العمولات)', commHtml);

        // الخزينة
        let payHtml = '';
        if (!payRows.length) payHtml = '<div style="font-size:12px;color:#5b6670">مفيش سلف أو مصروفات مسجلة له في الخزينة خلال الشهر ده.</div>';
        else {
            payHtml = `<table class="excel-table" style="width:100%"><thead><tr><th>التاريخ</th><th>البيان</th><th>المبلغ</th><th>طريقة السداد</th><th>ملاحظات</th></tr></thead><tbody>`;
            payRows.forEach(r => {
                payHtml += `<tr><td class="eng-num text-center">${esc(r.date)}</td><td class="text-center">${esc(r.desc)}</td><td class="eng-num text-center" style="font-weight:900;color:${r.amount < 0 ? '#a33b3b' : '#25303b'}">${fmt(r.amount)}</td><td class="text-center">${esc(r.method)}</td><td class="text-center" style="font-size:11px">${esc(r.note || '-')}</td></tr>`;
            });
            payHtml += `</tbody><tfoot><tr><td colspan="2" style="font-weight:900">الإجمالي</td><td class="eng-num text-center" style="font-weight:900">${fmt(payTotal)}</td><td colspan="2"></td></tr></tfoot></table>`;
        }
        h += card('السلف والمصروفات من الخزينة خلال الشهر', payHtml + '<div style="font-size:11px;color:#6b5b1b;margin-top:6px">المصروف في الشهر ممكن يكون تسوية لمستحقات شهور سابقة (عمولة أو مرتب قديم).</div>');

        h += card('الملخص', `<table class="excel-table" style="width:100%"><tbody>
            <tr><td style="font-weight:900">صافي المرتب المستحق</td><td class="eng-num text-center">${fmt(netSal)}</td></tr>
            <tr><td style="font-weight:900">عمولات الشهر المستحقة</td><td class="eng-num text-center">${fmt(commTotal)}</td></tr>
            <tr><td style="font-weight:900">إجمالي المستحق للموظف</td><td class="eng-num text-center" style="font-weight:900">${fmt(dueTotal)}</td></tr>
            <tr><td style="font-weight:900">إجمالي المصروف والسلف في الشهر</td><td class="eng-num text-center">${fmt(payTotal)}</td></tr>
            <tr><td style="font-weight:900">${remain >= 0 ? 'المتبقي للموظف' : 'المتبقي على الموظف'}</td><td class="eng-num text-center" style="font-weight:900;color:${remain >= 0 ? '#2f6f4f' : '#a33b3b'}">${fmt(Math.abs(remain))}</td></tr>
        </tbody></table>`);

        h += '</div>';
        body.innerHTML = h;
    } catch (e) {
        console.error(e);
        body.innerHTML = `<div class="text-center text-red-500 font-bold py-10">حدث خطأ أثناء تجميع الكشف. حدّث الصفحة وحاول مرة أخرى.</div>`;
    }
};

window.printEmpStatement = () => {
    const el = document.getElementById('empStmtBody');
    if (!el || !el.innerText.trim() || el.innerText.includes('اختر الموظف')) return alert('اعرض الكشف الأول ثم اطبع.');
    const name = String(document.getElementById('empStmtName')?.value || '').trim();
    const w = window.open('', '_blank');
    if (!w) return;
    w.document.write('<!doctype html><html dir="rtl"><head><meta charset="utf-8"><title>كشف حساب موظف - ' + esc(name) + '</title><style>body{font-family:Cairo,Segoe UI,Tahoma,sans-serif;padding:16px;color:#25303b}table{width:100%;border-collapse:collapse;font-size:12px;margin-bottom:8px}th,td{border:1px solid #bbb;padding:5px;text-align:center}th{background:#e6e3dc}.eng-num{direction:ltr;unicode-bidi:embed}h3{margin:0 0 6px}button{display:none}small{display:block}</style></head><body><h2>كشف حساب الموظف</h2>' + el.innerHTML + '</body></html>');
    w.document.close();
    setTimeout(() => { try { w.print(); } catch (e) {} }, 400);
};
