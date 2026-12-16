import { db, auth } from './firebase-config.js';
window.__invalidatePropsMemo = invalidatePropsMemo;
window.__finReadSoldReserved = (...a) => readSoldReservedProps(...a);
// وحدة "لها بيانات بيع" لو عندها أي أثر للتعاقد أو الحجز (عميل/سيلز/تاريخ/سعر بيع/مقدم/جدول أقساط). الوحدات القديمة المتسجلة مباعة من غير أي بيانات بتتخفى من شاشات السجلات.
const finHasSaleData = (p) => !!(p && (String(p.buyerName || '').trim() || String(p.salesName || '').trim() || p.priceAtSale || p.statusDate || p.saleDate || p.contractDate || (Number(p.downPaymentReceived) > 0) || (Array.isArray(p.installmentsSchedule) && p.installmentsSchedule.length > 0)));
window.__finHasSaleData = finHasSaleData;
import { collection, getDocs, getDoc, query, where, addDoc, updateDoc, deleteDoc, doc, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";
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

const formatMoney = (num) => {
    if (!num && num !== 0) return '-';
    return new Intl.NumberFormat('en-US').format(Math.round(num));
};

const esc = (v) => String(v === null || v === undefined ? '' : v).replace(/[&<>"'`]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '`': '&#96;' }[c]));

const unformatMoney = (str) => {
    if(!str) return 0;
    return parseFloat(str.toString().replace(/,/g, '').replace(/[^0-9\.\-]/g, '')) || 0;
};

const getMillis = (t) => {
    if (!t) return 0;
    if (typeof t.toMillis === 'function') return t.toMillis();
    if (t instanceof Date) return t.getTime();
    if (typeof t === 'string' || typeof t === 'number') return new Date(t).getTime();
    return 0;
};

// reads-reduction: one shared read of sold + reserved properties per page visit (3 min max, dropped after any property write on this page)
let _propsMemo = null;
function invalidatePropsMemo() { _propsMemo = null; }
async function readSoldReservedProps(statusList) {
    const now = Date.now();
    if (!_propsMemo || now - _propsMemo.t > 180000) {
        const p = getDocs(query(collection(db, 'properties'), where('status', 'in', ['تم البيع', 'تم الحجز'])));
        _propsMemo = { t: now, p };
        p.catch(() => { if (_propsMemo && _propsMemo.p === p) _propsMemo = null; });
    }
    const snap = await _propsMemo.p;
    const docs = snap.docs.filter(d => statusList.includes((d.data() || {}).status));
    return { docs };
}

let allSalesData = [];
let allTreasuryData = [];

async function logAudit(action, details) {
    try {
        const userEmail = auth.currentUser?.email || 'محاسب الإدارة المالية';
        await addDoc(collection(db, 'audit_logs'), {
            agentName: userEmail, action: action, details: details, time: serverTimestamp()
        });
    } catch (e) { console.error("Audit Error:", e); }
}

const getCurrentMonthString = () => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
};

// أحدث شهر موجود في الصفوف المحملة بالفعل (بدون أي قراءة إضافية من فايربيز).
// الشهر بيتكوّن من أجزاء التاريخ المحلية، مش من toISOString، عشان ما يزحفش يوم مع فرق التوقيت.
const monthOfNewestRow = (rows) => {
    let best = '';
    (Array.isArray(rows) ? rows : []).forEach(r => {
        const v = r && (r.date || r.statusDate || r.saleDate);
        let key = '';
        if (v && typeof v === 'object' && typeof v.toDate === 'function') {
            const dt = v.toDate(); if (dt && !isNaN(dt.getTime())) key = dt.getFullYear() + '-' + String(dt.getMonth() + 1).padStart(2, '0');
        } else if (v instanceof Date) {
            if (!isNaN(v.getTime())) key = v.getFullYear() + '-' + String(v.getMonth() + 1).padStart(2, '0');
        } else {
            const m = String(v || '').slice(0, 7);
            if (/^\d{4}-\d{2}$/.test(m)) key = m;
        }
        if (key && key > best) best = key;
    });
    return best;
};

// ==========================================
//  1. تقرير المبيعات 
// ==========================================
async function loadSalesReport() {
    const tbody = document.getElementById('salesTableBody');
    tbody.innerHTML = `<tr><td colspan="16" class="py-10 text-center text-slate-500 font-bold text-lg animate-pulse">جاري سحب تقرير المبيعات... </td></tr>`;

    try {
        const snap = await readSoldReservedProps(['تم البيع']);
        allSalesData = snap.docs.map(d => ({ id: d.id, ...d.data() }));
        allSalesData = allSalesData.filter(finHasSaleData); // إخفاء المباع قديماً بدون بيانات من سجل المبيعات وإجمالياته
        allSalesData.sort((a, b) => new Date(b.statusDate || 0) - new Date(a.statusDate || 0));
        
        document.getElementById('salesMonthFilter').value = monthOfNewestRow(allSalesData) || getCurrentMonthString();
        window.applyDateFilter('sales');

    } catch (error) {
        tbody.innerHTML = `<tr><td colspan="16" class="py-10 text-center text-red-500 font-bold">حدث خطأ أثناء تحميل المبيعات!</td></tr>`;
    }
}

function renderSalesTable(data) {
    const tbody = document.getElementById('salesTableBody');
    let html = '';
    let totalDown = 0, totalPrice = 0, totalRem = 0;

    data.forEach((p, index) => {
        let unitType = p.floor?.includes('محل') || p.floor?.includes('تجاري') ? 'محل تجاري' : (p.floor?.includes('إداري') || p.floor?.includes('مكتب') ? 'مكتب' : 'شقة');
        let unitNameDesc = `${unitType} ${p.size} م`;
        let saleType = p.commissionSource === 'indirect' ? 'بروكر' : 'فريق العمل';
        let brokerName = p.commissionSource === 'indirect' ? (p.brokerName || 'غير مسجل') : '-';
        
        let downPayment = Number(p.downPaymentReceived) || 0;
        let price = Number(p.priceAtSale) || Number(p.price) || 0;
        if (price === 0 && typeof p.price === 'string') price = Number(p.price.replace(/[^0-9\.]+/g, "")) || 0;

        let dpMethod = p.downPaymentMethod || 'كاش';
        if (dpMethod === 'تحويل بنكي' && p.bankName) dpMethod = `تحويل (${p.bankName})`;

        let paidInstallments = 0;
        let monthsCount = '-';
        if (p.installmentsSchedule && p.installmentsSchedule.length > 0) {
            monthsCount = p.installmentsSchedule.length;
            p.installmentsSchedule.forEach(inst => { if (inst.paid) paidInstallments += Number(inst.amount) || 0; });
        }
        let remaining = price - downPayment - paidInstallments;
        if (remaining < 0) remaining = 0;

        totalDown += downPayment;
        totalPrice += price;
        totalRem += remaining;

        html += `
        <tr id="saleRow_${esc(p.id)}" onkeydown="if(event.key === 'Enter') window.saveSalesExcelRow(${esc(JSON.stringify(String(p.id)))})">
            <td class="font-bold">${index + 1}</td>
            <td class="eng-num font-black text-navy" data-field="code">${esc(p.code || '-')}</td>
            <td>${esc(unitNameDesc)}</td>
            <td class="eng-num font-bold">${esc(p.area || '-')}</td>
            <td class="font-bold">${esc(p.officialFloor || p.floor || '-')}</td>
            <td>${unitType}</td>
            <td>${saleType}</td>
            <td class="editable-cell text-orange-600 font-bold" contenteditable="true" data-field="broker">${esc(brokerName)}</td>
            <td class="editable-cell eng-num text-emerald-700 font-black" contenteditable="true" data-field="downPayment">${downPayment > 0 ? formatMoney(downPayment) : '0'}</td>
            <td class="editable-cell font-bold" contenteditable="true" data-field="dpMethod">${esc(dpMethod)}</td>
            <td class="editable-cell eng-num text-slate-500 font-bold" contenteditable="true" data-field="saleDate">${esc(p.statusDate || p.date || '-')}</td>
            <td class="editable-cell eng-num text-blue-700 font-black" contenteditable="true" data-field="price">${formatMoney(price)}</td>
            <td class="eng-num font-bold">${monthsCount}</td>
            <td class="editable-cell text-navy font-bold" contenteditable="true" data-field="buyer">${esc(p.buyerName || '-')}</td>
            <td class="eng-num text-red-600 font-black" data-field="remaining">${formatMoney(remaining)}</td>
            <td class="no-print"><button onclick="window.saveSalesExcelRow(${esc(JSON.stringify(String(p.id)))})" class="action-btn-inline btn-save-inline" title="حفظ التعديلات">حفظ</button></td>
        </tr>`;
    });

    if (data.length === 0) html = `<tr><td colspan="16" class="py-10 text-center text-slate-500 font-bold text-lg">لا توجد مبيعات في هذه الفترة.</td></tr>`;
    tbody.innerHTML = html;

    const tfoot = document.getElementById('salesTableFoot');
    tfoot.innerHTML = `
    <tr>
        <td colspan="8" style="text-align: left; font-size: 14px; font-weight: 900;">الإجمالي</td>
        <td class="eng-num text-emerald-800">${formatMoney(totalDown)}</td>
        <td colspan="2"></td>
        <td class="eng-num text-blue-800">${formatMoney(totalPrice)}</td>
        <td colspan="2"></td>
        <td class="eng-num text-red-800">${formatMoney(totalRem)}</td>
        <td class="no-print"></td>
    </tr>`;
}

window.saveSalesExcelRow = async (propId) => {
    if(event) event.preventDefault();
    let tr = document.getElementById(`saleRow_${propId}`);
    if(!tr) return;

    let newBroker = tr.querySelector('[data-field="broker"]').innerText.trim();
    let newDownPayment = unformatMoney(tr.querySelector('[data-field="downPayment"]').innerText);
    let newDpMethod = tr.querySelector('[data-field="dpMethod"]').innerText.trim();
    let newDate = tr.querySelector('[data-field="saleDate"]').innerText.trim();
    let newPrice = unformatMoney(tr.querySelector('[data-field="price"]').innerText);
    let newBuyer = tr.querySelector('[data-field="buyer"]').innerText.trim();
    let code = tr.querySelector('[data-field="code"]').innerText.trim();

    let saveBtn = tr.querySelector('.btn-save-inline');
    let originalText = saveBtn.innerText;
    saveBtn.innerText = '...'; saveBtn.disabled = true;

    try {
        // منع تعديل السعر بعد ما اتعملت أقساط أو اتصرفت عمولة: التعديل ده كان بيسيب الأقساط والعمولة على السعر القديم
        {
            const _op = (typeof allSalesData !== 'undefined' && Array.isArray(allSalesData)) ? allSalesData.find(p => p.id === propId) : null;
            if (_op) {
                const _oldPrice = Number(_op.priceAtSale) || Number(_op.price) || 0;
                const _hasPlan = Array.isArray(_op.installmentsSchedule) && _op.installmentsSchedule.length > 0;
                const _commPaid = !!(_op.isCommissionPaid || _op.isCommPaid || _op.commissionLines || _op.commissionAdvances);
                if (newPrice !== _oldPrice && (_hasPlan || _commPaid)) {
                    saveBtn.innerText = originalText; saveBtn.disabled = false;
                    return alert('مينفعش تعدل السعر بعد ما اتعمل جدول أقساط أو اتصرفت عمولة، لأن الأقساط والعمولة هتفضل على السعر القديم.\nعدّل الباقي (المقدم، التاريخ، العميل) أو كلم الأدمن.');
                }
            }
        }
        let dpBankExtracted = newDpMethod.includes('تحويل') ? newDpMethod.replace('تحويل', '').replace(/[()]/g, '').trim() : '';
        let cleanMethod = newDpMethod.includes('تحويل') ? 'تحويل بنكي' : newDpMethod;

        invalidatePropsMemo();
        // تاريخ العربون ثابت: لو البيعة ما عندهاش تاريخ عربون متسجل بنثبّت التاريخ القديم قبل التعديل
        const prevSale = allSalesData.find(p => p.id === propId) || {};
        const depDate = prevSale.depositDate || prevSale.statusDate || prevSale.date || prevSale.saleDate || newDate;
        await updateDoc(doc(db, 'properties', propId), {
            depositDate: depDate,
            brokerName: newBroker === '0' || newBroker === '-' ? '' : newBroker,
            downPaymentReceived: newDownPayment,
            downPaymentMethod: cleanMethod,
            bankName: dpBankExtracted,
            statusDate: newDate,
            priceAtSale: newPrice,
            price: newPrice,
            buyerName: newBuyer
        });
        invalidatePropsMemo();

        let propData = allSalesData.find(p => p.id === propId);
        if(propData) {
            propData.brokerName = newBroker;
            propData.downPaymentReceived = newDownPayment;
            propData.downPaymentMethod = cleanMethod;
            propData.bankName = dpBankExtracted;
            propData.statusDate = newDate;
            propData.depositDate = depDate;
            propData.priceAtSale = newPrice;
            propData.buyerName = newBuyer;
        }

        logAudit('تعديل مبيعات ✏️', `تعديل بيانات الوحدة ${code} من خلال الإدارة المالية.`);

        let trIndex = allTreasuryData.findIndex(t => t.id === 'dp_' + propId);
        
        if (newDownPayment === 0 && trIndex > -1) {
            allTreasuryData.splice(trIndex, 1);
        } else if (trIndex > -1) {
            allTreasuryData[trIndex].amount = newDownPayment;
            allTreasuryData[trIndex].paymentMethod = newDpMethod;
            allTreasuryData[trIndex].date = depDate;
            allTreasuryData[trIndex].creditSub = newBuyer || 'غير مسجل';
        } else if (newDownPayment > 0) {
            allTreasuryData.push({
                id: 'dp_' + propId, isSystem: true, type: 'income', amount: newDownPayment,
                debitMain: 'الخزينة',
                debitSub: 'خزينة الرئيسية',
                creditMain: 'العملاء',
                creditSub: newBuyer || 'غير مسجل',
                desc: `مقدم تعاقد وحدة ${code}`,
                paymentMethod: newDpMethod, 
                note: `حجز آلي من المبيعات`,
                date: depDate, time: serverTimestamp(), addedBy: propData?.salesName || 'النظام'
            });
        }

        recalculateTreasuryBalances();
        if (document.getElementById('treasurySheet').classList.contains('flex')) {
            renderTreasuryTable(allTreasuryData);
        }

        saveBtn.innerText = 'تم';
        setTimeout(() => { saveBtn.innerText = originalText; saveBtn.disabled = false; window.applyDateFilter('sales'); }, 1000);

    } catch (e) {
        alert("حدث خطأ أثناء الحفظ!");
        saveBtn.innerText = originalText; saveBtn.disabled = false;
    }
};

// ==========================================
//  2. تقرير الخزينة اليومية
// ==========================================
async function loadTreasuryReportNow() {
    const tbody = document.getElementById('treasuryTableBody');
    tbody.innerHTML = `<tr><td colspan="12" class="py-10 text-center text-slate-500 font-bold text-lg animate-pulse">جاري إعداد قيود الخزينة... </td></tr>`;

    try {
        let transactions = [];
        const transSnap = await getDocs(collection(db, 'finance_transactions'));
        transSnap.docs.forEach(d => { transactions.push({ id: d.id, isSystem: false, ...d.data() }); });

        const propsSnap = await readSoldReservedProps(['تم البيع', 'تم الحجز']);
        propsSnap.docs.forEach(d => {
            let p = d.data();
            let dp = Number(p.downPaymentReceived) || 0;
            if (dp > 0) {
                let dpMethod = p.downPaymentMethod || 'كاش';
                if (dpMethod === 'تحويل بنكي' && p.bankName) dpMethod = `تحويل (${p.bankName})`;

                transactions.push({
                    id: 'dp_' + d.id, isSystem: true, type: 'income', amount: dp,
                    debitMain: 'الخزينة',
                    debitSub: 'خزينة الرئيسية',
                    creditMain: 'العملاء',
                    creditSub: p.buyerName || 'غير مسجل',
                    desc: `مقدم تعاقد وحدة ${p.code}`,
                    paymentMethod: dpMethod, 
                    note: `حجز آلي من المبيعات`,
                    date: p.depositDate || p.statusDate || p.date || p.saleDate || '', time: p.time || null, addedBy: p.salesName || 'النظام'
                });
            }
        });

        allTreasuryData = transactions;
        recalculateTreasuryBalances();
        document.getElementById('treasuryMonthFilter').value = monthOfNewestRow(allTreasuryData) || getCurrentMonthString();
        window.applyDateFilter('treasury');

    } catch (error) {
        tbody.innerHTML = `<tr><td colspan="12" class="py-10 text-center text-red-500 font-bold">حدث خطأ أثناء سحب الخزينة!</td></tr>`;
    }
}

// total ordering for the running balance: oldest day first; inside a day, entries with a resolved server time by time,
// then entries whose time is still pending (just created in this session), then entries with no time (system down-payment rows);
// ties by id. An empty or unparseable date counts as the oldest day (same as an empty date before).
const treasurySortKey = (t) => {
    let d = new Date(t.date || 0).getTime();
    if (!Number.isFinite(d)) d = 0;
    let cls = 2, ms = 0;
    if (t.time) {
        ms = getMillis(t.time);
        if (Number.isFinite(ms) && ms > 0) cls = 0; else { cls = 1; ms = 0; }
    }
    return { d, cls, ms, id: String(t.id == null ? '' : t.id) };
};
function recalculateTreasuryBalances() {
    //  الترتيب من الأقدم للأحدث بشكل قاطع (ترتيب كامل ثابت)
    const decorated = allTreasuryData.map(t => ({ t, k: treasurySortKey(t) }));
    decorated.sort((a, b) => (a.k.d - b.k.d) || (a.k.cls - b.k.cls) || (a.k.ms - b.k.ms) || (a.k.id < b.k.id ? -1 : (a.k.id > b.k.id ? 1 : 0)));
    decorated.forEach((x, i) => { allTreasuryData[i] = x.t; });

    let runningBalance = 0;
    allTreasuryData.forEach(t => {
        let amt = Number(t.amount) || 0;
        if (t.type === 'income') {
            runningBalance += amt; 
        } else {
            runningBalance -= amt; 
        }
        t.balanceAfter = runningBalance;
    });
}

window.handleMethodChange = (selectEl) => {
    if(selectEl.value === 'تحويل بنكي') {
        let bank = prompt("أدخل اسم البنك المحول منه (مثال: البنك الأهلي، CIB، إلخ):");
        if(bank && bank.trim() !== '') {
            let fullVal = `تحويل (${bank.trim()})`;
            let opt = new Option(fullVal, fullVal, true, true);
            selectEl.add(opt);
        } else {
            selectEl.value = 'كاش'; 
        }
    }
};

function renderTreasuryTable(data) {
    const tbody = document.getElementById('treasuryTableBody');
    let html = '';
    let totalDebit = 0, totalCredit = 0;

    const createRow = (t, isNew = false) => {
        let isIncome = t ? t.type === 'income' : false;
        let debitAmt = isIncome ? formatMoney(t.amount) : '';
        let creditAmt = (!isIncome && t && t.amount) ? formatMoney(t.amount) : '';
        
        if(t && isIncome) totalDebit += Number(t.amount);
        if(t && !isIncome) totalCredit += Number(t.amount);

        let debitMainAcc = t?.debitMain || (isIncome ? 'الخزينة' : (t?.category || ''));
        let debitSubAcc = t?.debitSub || (isIncome ? 'خزينة الرئيسية' : (t?.addedBy || ''));
        let creditMainAcc = t?.creditMain || (!isIncome ? 'الخزينة' : 'العملاء');
        let creditSubAcc = t?.creditSub || (!isIncome ? 'خزينة الرئيسية' : (t?.note?.includes('العميل:') ? t.note.split('العميل:')[1].trim() : ''));
        let descText = t?.desc || (t?.isSystem ? t?.category : '');

        let today = new Date().toISOString().split('T')[0];

        if (isNew) {
            return `
            <tr id="newRow" onkeydown="if(event.key === 'Enter') window.saveExcelRow('new')">
                <td class="editable-cell eng-num text-green-700 font-black text-center" contenteditable="true" data-field="debit"></td>
                <td class="editable-cell eng-num text-red-700 font-black text-center" contenteditable="true" data-field="credit"></td>
                <td class="eng-num text-slate-400 text-center">-</td>
                <td class="editable-cell font-bold text-center" contenteditable="true" data-field="debitMain">الخزينة</td>
                <td class="editable-cell text-center" contenteditable="true" data-field="debitSub">خزينة الرئيسية</td>
                <td class="editable-cell font-bold text-center" contenteditable="true" data-field="creditMain"></td>
                <td class="editable-cell text-center" contenteditable="true" data-field="creditSub"></td>
                <td class="editable-cell font-black text-navy text-center" contenteditable="true" data-field="desc"></td>
                
                <td class="text-center" data-field="method">
                    <select onchange="window.handleMethodChange(this)" class="bg-blue-50 text-blue-700 font-bold outline-none cursor-pointer w-full text-center p-1 rounded">
                        <option value="كاش">كاش</option>
                        <option value="شيك مصرفي">شيك مصرفي</option>
                        <option value="تحويل بنكي">تحويل بنكي</option>
                    </select>
</td>
                
                <td class="editable-cell text-center" contenteditable="true" data-field="note"></td>
                <td class="editable-cell eng-num font-bold text-center" contenteditable="true" data-field="date">${today}</td>
                <td class="no-print text-center"><button onclick="window.saveExcelRow('new')" class="action-btn-inline btn-save-inline" title="حفظ القيد">حفظ</button></td>
            </tr>`;
        } else {
            let editable = t.isSystem ? 'false' : 'true';
            
            let methodCellHtml = t.isSystem ? 
                `<span class="font-bold text-slate-600">${esc(t.paymentMethod || 'كاش')}</span>` : 
                `<select onchange="window.handleMethodChange(this)" class="bg-transparent text-blue-700 font-bold outline-none cursor-pointer w-full text-center">
                    <option value="${esc(t.paymentMethod || 'كاش')}" selected hidden>${esc(t.paymentMethod || 'كاش')}</option>
                    <option value="كاش">كاش</option>
                    <option value="شيك مصرفي">شيك مصرفي</option>
                    <option value="تحويل بنكي">تحويل بنكي</option>
                </select>`;

            return `
            <tr id="row_${esc(t.id)}" class="${t.isSystem?'bg-slate-50/50':''}" onkeydown="if(event.key === 'Enter') window.saveExcelRow(${esc(JSON.stringify(String(t.id)))})">
                <td class="${t.isSystem?'':'editable-cell'} eng-num text-green-700 font-black text-center" contenteditable="${editable}" data-field="debit">${debitAmt}</td>
                <td class="${t.isSystem?'':'editable-cell'} eng-num text-red-700 font-black text-center" contenteditable="${editable}" data-field="credit">${creditAmt}</td>
                <td class="eng-num text-blue-700 font-black text-center">${formatMoney(t.balanceAfter)}</td>
                <td class="${t.isSystem?'':'editable-cell'} font-bold text-center" contenteditable="${editable}" data-field="debitMain">${esc(debitMainAcc)}</td>
                <td class="${t.isSystem?'':'editable-cell'} text-center" contenteditable="${editable}" data-field="debitSub">${esc(debitSubAcc)}</td>
                <td class="${t.isSystem?'':'editable-cell'} font-bold text-center" contenteditable="${editable}" data-field="creditMain">${esc(creditMainAcc)}</td>
                <td class="${t.isSystem?'':'editable-cell'} text-center" contenteditable="${editable}" data-field="creditSub">${esc(creditSubAcc)}</td>
                <td class="${t.isSystem?'':'editable-cell'} font-black text-navy text-center" contenteditable="${editable}" data-field="desc">${esc(descText)}</td>
                
                <td class="text-center" data-field="method">${methodCellHtml}</td>
                
                <td class="${t.isSystem?'':'editable-cell'} text-center" contenteditable="${editable}" data-field="note">${esc(t.note || '')}</td>
                <td class="${t.isSystem?'':'editable-cell'} eng-num font-bold text-center" contenteditable="${editable}" data-field="date">${esc(t.date || '')}</td>
                <td class="no-print text-center">
                    ${!t.isSystem ? `<div class="flex gap-1 justify-center"><button onclick="window.saveExcelRow(${esc(JSON.stringify(String(t.id)))})" class="action-btn-inline btn-save-inline">حفظ</button><button onclick="window.deleteExcelRow(${esc(JSON.stringify(String(t.id)))})" class="action-btn-inline btn-delete-inline"></button></div>` : '<span class="text-[9px] text-slate-400 font-bold bg-slate-200 px-2 py-1 rounded">مربوط </span>'}
</td>
            </tr>`;
        }
    };

    html += createRow(null, true);
    data.forEach(t => { html += createRow(t); });

    if (data.length === 0) {
        // كام حركة موجودة بره الفترة المختارة؟ (من نفس البيانات المحملة، بدون أي قراءة إضافية)
        const fMonth = (document.getElementById('treasuryMonthFilter') || {}).value || '';
        const fFrom = (document.getElementById('treasuryFromDate') || {}).value || '';
        const fTo = (document.getElementById('treasuryToDate') || {}).value || '';
        const hasPeriod = !!(fMonth || fFrom || fTo);
        const outside = hasPeriod ? (allTreasuryData || []).filter(t => {
            const d = String(t.date || '');
            if (!d) return true;
            if (fMonth) return !d.startsWith(fMonth);
            if (fFrom && d < fFrom) return true;
            if (fTo && d > fTo) return true;
            return false;
        }).length : 0;
        html += `<tr><td colspan="12" class="py-10 text-center text-slate-500 font-bold text-lg">لا توجد حركات مالية مسجلة في هذه الفترة.</td></tr>`;
        if (outside > 0) {
            html += `<tr class="no-print"><td colspan="12" class="py-2 text-center">
                <div style="font-size:12px;font-weight:900;color:#b7791f;margin-bottom:8px">فيه ${outside} حركة مالية مسجلة في شهور تانية، مش ظاهرة في الفترة المختارة.</div>
                <button onclick="window.showAllTreasuryPeriod()" title="يعرض كل حركات الخزينة بدون فلتر الشهر" class="bg-slate-700 text-white px-4 py-1.5 rounded-lg text-xs font-black hover:bg-slate-800 transition shadow-sm">عرض كل الفترة</button>
            </td></tr>`;
        }
    }
    tbody.innerHTML = html;

    const finalBalance = totalDebit - totalCredit;
    const tfoot = document.getElementById('treasuryTableFoot');
    tfoot.innerHTML = `
    <tr>
        <td class="eng-num text-green-800 text-center" style="font-size: 14px; font-weight: 900;">${formatMoney(totalDebit)}</td>
        <td class="eng-num text-red-800 text-center" style="font-size: 14px; font-weight: 900;">${formatMoney(totalCredit)}</td>
        <td class="eng-num text-blue-800 text-center" style="font-size: 14px; font-weight: 900;">${formatMoney(finalBalance)}</td>
        <td colspan="9" style="text-align: right; font-size: 14px; padding-right: 15px; font-weight: 900;">الإجمالي للفترة المحددة</td>
    </tr>`;
}

window.saveExcelRow = async (rowId) => {
    if(event) event.preventDefault();
    let tr = rowId === 'new' ? document.getElementById('newRow') : document.getElementById(`row_${rowId}`);
    if(!tr) return;

    let debit = unformatMoney(tr.querySelector('[data-field="debit"]').innerText);
    let credit = unformatMoney(tr.querySelector('[data-field="credit"]').innerText);
    let debitMain = tr.querySelector('[data-field="debitMain"]').innerText.trim();
    let debitSub = tr.querySelector('[data-field="debitSub"]').innerText.trim();
    let creditMain = tr.querySelector('[data-field="creditMain"]').innerText.trim();
    let creditSub = tr.querySelector('[data-field="creditSub"]').innerText.trim();
    let desc = tr.querySelector('[data-field="desc"]').innerText.trim();
    
    let methodCell = tr.querySelector('[data-field="method"]');
    let methodSelect = methodCell.querySelector('select');
    let method = methodSelect ? methodSelect.value : methodCell.innerText.trim();
    
    let note = tr.querySelector('[data-field="note"]').innerText.trim();
    let dateStr = tr.querySelector('[data-field="date"]').innerText.trim();

    if(debit === 0 && credit === 0) return alert('لازم تدخل مبلغ في المدين أو الدائن!');
    if(debit > 0 && credit > 0) return alert('القيد مينفعش يكون مدين ودائن في نفس الوقت!');
    if(!dateStr) return alert('لازم تدخل التاريخ!');

    let isIncome = debit > 0;
    let amount = isIncome ? debit : credit;
    
    let transactionData = {
        type: isIncome ? 'income' : 'expense', 
        amount: amount, 
        debitMain: debitMain,
        debitSub: debitSub,
        creditMain: creditMain,
        creditSub: creditSub,
        desc: desc, 
        paymentMethod: method, 
        note: note, 
        date: dateStr, 
        time: serverTimestamp()
    };

    let saveBtn = tr.querySelector('.btn-save-inline');
    let originalText = saveBtn.innerText;
    saveBtn.innerText = '...'; saveBtn.disabled = true;

    try {
        if (rowId === 'new') {
            const docRef = await addDoc(collection(db, 'finance_transactions'), transactionData);
            allTreasuryData.push({ id: docRef.id, isSystem: false, ...transactionData });
            logAudit('قيد يدوي 💰', `تسجيل ${isIncome ? 'إيراد' : 'مصروف'} بقيمة ${amount} ج`);
            
            tr.querySelector('[data-field="debit"]').innerText = '';
            tr.querySelector('[data-field="credit"]').innerText = '';
            tr.querySelector('[data-field="creditMain"]').innerText = '';
            tr.querySelector('[data-field="creditSub"]').innerText = '';
            tr.querySelector('[data-field="desc"]').innerText = '';
            tr.querySelector('[data-field="note"]').innerText = '';
            if(methodSelect) methodSelect.value = 'كاش'; 
        } else {
            await updateDoc(doc(db, 'finance_transactions', rowId), transactionData);
            let index = allTreasuryData.findIndex(t => t.id === rowId);
            if (index > -1) allTreasuryData[index] = { ...allTreasuryData[index], ...transactionData };
            logAudit('تعديل قيد ✏️', `تعديل قيد الخزينة للمبلغ ${amount}`);
        }

        recalculateTreasuryBalances();
        window.applyDateFilter('treasury');

    } catch (e) {
        alert("حدث خطأ أثناء الحفظ!");
        saveBtn.innerText = originalText; saveBtn.disabled = false;
    }
};

window.deleteExcelRow = async (rowId) => {
            window.__cancelingTreasury = window.__cancelingTreasury || new Set();
            if (window.__cancelingTreasury.has(rowId)) return;
            const preDoc = allTreasuryData.find(t => t.id === rowId);
            if (preDoc && preDoc.isCanceled) return alert('هذا القيد ملغي بالفعل وله قيد عكسي. لا يمكن إلغاؤه مرة أخرى.');
            if(!confirm('متأكد من إلغاء هذا القيد وعمل قيد عكسي لتسوية الخزينة؟')) return;
            window.__cancelingTreasury.add(rowId);
            try {
                const canceledDoc = allTreasuryData.find(t => t.id === rowId);
                if(canceledDoc && canceledDoc.isCanceled) return alert('هذا القيد ملغي بالفعل وله قيد عكسي. لا يمكن إلغاؤه مرة أخرى.');
                if(canceledDoc) {
                    const { writeBatch, collection, doc, serverTimestamp } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");

                    // إنشاء القيد العكسي لضبط الميزانية
                    const reverseData = {
                        type: canceledDoc.type === 'income' ? 'expense' : 'income', // عكس النوع
                        amount: canceledDoc.amount,
                        debitMain: canceledDoc.creditMain || 'تسوية', // الدائن أصبح مدين
                        creditMain: canceledDoc.debitMain || 'تسوية', // المدين أصبح دائن
                        debitSub: canceledDoc.creditSub || '',
                        creditSub: canceledDoc.debitSub || '',
                        desc: `إلغاء قيد (${canceledDoc.desc || 'بدون بيان'})`,
                        paymentMethod: canceledDoc.paymentMethod || 'نقدي',
                        note: 'قيد عكسي لتسوية الإلغاء',
                        date: new Date().toISOString().split('T')[0],
                        time: serverTimestamp(),
                        addedBy: window.currentAgentName || 'النظام'
                    };

                    // القيد العكسي وعلامة الإلغاء على القيد الأصلي في كتابة واحدة ذرية: إما الاثنين أو لا شيء
                    const reverseRef = doc(collection(db, 'finance_transactions'));
                    const canceledNote = (canceledDoc.note || '') + ' (تم الإلغاء)';
                    const cancelBatch = writeBatch(db);
                    cancelBatch.set(reverseRef, reverseData);
                    cancelBatch.update(doc(db, 'finance_transactions', rowId), { 
                        isCanceled: true, 
                        note: canceledNote,
                        reversedBy: reverseRef.id
                    });
                    await cancelBatch.commit();
                    // الذاكرة تتحدث بعد نجاح الحفظ فقط
                    allTreasuryData.push({ id: reverseRef.id, isSystem: false, ...reverseData });
                    canceledDoc.isCanceled = true;
                    canceledDoc.note = canceledNote;
                    canceledDoc.reversedBy = reverseRef.id;

                    recalculateTreasuryBalances();
                    if(typeof logAudit === 'function') logAudit('قيد عكسي 🔄', `تم عمل قيد عكسي لتسوية الخزينة`);
                    window.applyDateFilter('treasury');
                    alert('تم عمل القيد العكسي وتسوية رصيد الخزنة بنجاح ');
                }
            } catch(e) { 
                console.error(e);
                alert("حدث خطأ أثناء الإلغاء والتسوية!"); 
            } finally { window.__cancelingTreasury.delete(rowId); }
        };

window.showAllTreasuryPeriod = () => {
    const m = document.getElementById('treasuryMonthFilter'); if (m) m.value = '';
    const f = document.getElementById('treasuryFromDate'); if (f) f.value = '';
    const t = document.getElementById('treasuryToDate'); if (t) t.value = '';
    window.applyDateFilter('treasury');
};

window.applyDateFilter = (type) => {
    const monthVal = document.getElementById(type + 'MonthFilter').value; 
    const fromD = document.getElementById(type + 'FromDate').value;
    const toD = document.getElementById(type + 'ToDate').value;
    const titleEl = document.getElementById(type + 'Title');
    
    let baseData = type === 'sales' ? allSalesData : allTreasuryData;

    let filtered = baseData.filter(item => {
        let d = item.date || item.statusDate || item.saleDate || '';
        
        if (monthVal) {
            if (!d) return false; 
            return d.startsWith(monthVal);
        }
        if (fromD || toD) {
            if (!d) return false; 
            if (fromD && d < fromD) return false;
            if (toD && d > toD) return false;
            return true;
        }
        return true;
    });
    
    if (monthVal) {
        let fmtMonth = monthVal.split('-').reverse().join('-'); 
        titleEl.innerText = (type === 'sales' ? 'تقرير الوحدات المباعة لشهر ' : 'دفتر الخزينة لشهر ') + fmtMonth;
    } else if(fromD && toD) {
        titleEl.innerText = (type === 'sales' ? 'مبيعات من ' : 'خزينة من ') + `(${fromD}) إلى (${toD})`;
    } else {
        titleEl.innerText = type === 'sales' ? 'سجل المبيعات الشامل' : 'دفتر الخزينة العام';
    }

    if (type === 'sales') renderSalesTable(filtered);
    else renderTreasuryTable(filtered);

    window.activeFilters[type + 'Table'] = {};
    document.querySelectorAll(`#${type}Table .filter-icon`).forEach(i => i.classList.remove('filtered'));
};

// ==========================================
//  3. تقرير العمولات (محدث بالتاريخ والإجماليات)
// ==========================================
// ===== سلفة / دفعة على العمولة (صرف جزئي) =====
// التخزين: commissionAdvances.<key> = { total, person, role, payments: [{date, amount, note, by}] } على وثيقة البيعة. key = main (سيلز البيعة) أو مفتاح البند.
// لما المتبقي يبقى صفر نفس خطوات "تم الصرف" القديمة بتتكتب (commissionLines.<key> أو isCommissionPaid) فباقي الشاشات تشوف البند مصروف.
const finR2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const finAdvOf = (p, key) => { const a = p && p.commissionAdvances && typeof p.commissionAdvances === 'object' ? p.commissionAdvances[key] : null; return a && Array.isArray(a.payments) && a.payments.length ? a : null; };
const finAdvPaid = (a) => a ? finR2(a.payments.reduce((s, x) => s + (Number(x.amount) || 0), 0)) : 0;
const finAdvDetails = (a) => !a ? '' : `<details style="font-size:11px;margin-top:2px"><summary style="cursor:pointer;color:#4b6580">الدفعات (${a.payments.length})</summary>${a.payments.map(x => `<div>${esc(x.date || '-')}: ${formatMoney(Number(x.amount) || 0)}${x.note ? ' (' + esc(x.note) + ')' : ''}</div>`).join('')}</details>`;
const finAdvCell = (a, total) => { const paid = finAdvPaid(a); const rem = Math.max(0, finR2(total - paid)); return `<span style="color:#b7791f;font-weight:700">مصروف جزئي</span><div style="font-size:11px;line-height:1.5">مصروف ${formatMoney(paid)} / متبقي ${formatMoney(rem)}</div>${finAdvDetails(a)}`; };
const finPayoutBtn = (pid, key, adv, total) => {
    const rem = adv ? Math.max(0, finR2(total - finAdvPaid(adv))) : finR2(total);
    if (!(rem > 0)) return '';
    if (adv) return finHas('canAdvanceCommissions') ? `<button onclick="window.advanceCommission(${esc(JSON.stringify(String(pid)))}, ${esc(JSON.stringify(String(key)))})" class="bg-emerald-600 text-white px-3 py-1 rounded text-xs font-bold hover:bg-emerald-700">صرف المتبقي</button>` : '';
    return key === 'main'
        ? `<button onclick="window.payCommission(${esc(JSON.stringify(String(pid)))})" class="bg-emerald-600 text-white px-3 py-1 rounded text-xs font-bold hover:bg-emerald-700">صرف</button>`
        : `<button onclick="window.payCommissionLine(${esc(JSON.stringify(String(pid)))}, ${esc(JSON.stringify(String(key)))})" class="bg-emerald-600 text-white px-3 py-1 rounded text-xs font-bold hover:bg-emerald-700">صرف</button>`;
};
const finAdvBtn = (pid, key) => finHas('canAdvanceCommissions') ? `<button onclick="window.advanceCommission(${esc(JSON.stringify(String(pid)))}, ${esc(JSON.stringify(String(key)))})" class="text-white px-3 py-1 rounded text-xs font-bold" style="background:#b7791f;margin-inline-end:4px">سلفة / دفعة</button>` : '';

window.loadCommissionsReport = async function() {
    const tbody = document.getElementById('commissionsTableBody');
    const tfoot = document.getElementById('commissionsTableFoot');
    if(tbody) tbody.innerHTML = `<tr><td colspan="13" class="py-10 text-center text-slate-500 font-bold text-lg animate-pulse">جاري سحب تقرير العمولات... </td></tr>`;
    if(tfoot) tfoot.innerHTML = '';

    try {
        let monthFilterEl = document.getElementById('commissionsMonthFilter');
        let fromD = document.getElementById('commissionsFromDate');
        let toD = document.getElementById('commissionsToDate');
        let selectedMonth = (monthFilterEl && monthFilterEl.value) ? monthFilterEl.value : getCurrentMonthString();
        if(monthFilterEl && !monthFilterEl.value) monthFilterEl.value = selectedMonth;

        const propertyStore = Array.isArray(window.dataStore) ? window.dataStore : [];
        let data = propertyStore.filter(p => p.status === 'تم البيع');

        if (data.length === 0) {
            const { collection, getDocs, query, where } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
            const snap = await readSoldReservedProps(['تم البيع']);
            data = snap.docs.map(d => ({ id: d.id, ...d.data() }));
            window.dataStore = Array.isArray(window.dataStore) ? [...window.dataStore, ...data.filter(item => !window.dataStore.some(existing => existing.id === item.id))] : data;
        }
        
        data = data.filter(p => {
            // بوابة العمولة: مبيعة مؤكدة (اترحل قيدها) أو مبيعة قديمة ليها تاريخ. القيد مش شرط (قرار ١٠ ديسمبر).
            if (!p.salePostedAt && !(p.statusDate || p.saleDate || p.contractDate || p.priceAtSale)) return false;
            let saleDate = p.statusDate || p.date || p.saleDate || '';
            if (!saleDate) return false;
            if (fromD && fromD.value || toD && toD.value) {
                if (fromD.value && saleDate < fromD.value) return false;
                if (toD.value && saleDate > toD.value) return false;
                return true;
            } else if (selectedMonth) {
                return saleDate.startsWith(selectedMonth);
            }
            return true;
        });
        
        let html = '';
        let totalSalesPrice = 0;
        let totalCommissions = 0;
        let totalPaid = 0;

        // نفس حاسبة العمولات المستخدمة في شاشة الأوبريشن (جدول العمولات + التعديلات على البيعة). لو ما اتحملتش بنعرض القيم المحفوظة بس ونقول ده.
        let ce = null;
        try {
            ce = (await import('./commission_effective.js')).default;
            await ce.load();
            const yrs = [...new Set(data.map(p => String(p.statusDate || p.date || p.saleDate || '').slice(0, 4)).filter(y => /^\d{4}$/.test(y)))];
            for (const y of yrs) await ce.ensureYear(y);
        } catch (e) { ce = null; }
        const ceReady = (p) => ce && ce.yearStatus(String(p.statusDate || p.date || p.saleDate || '').slice(0, 4)) === 'ready';
        const calcFor = (p) => {
            if (!ceReady(p)) return null;
            let r; try { r = ce.compute(p); } catch (e) { return null; }
            if (!r || r.flags.some(f => f === 'NO_SOURCE' || f === 'NO_SOLD_DATE' || f === 'ZERO_BY_RULE' || f === 'UNKNOWN_SOURCE')) return null;
            return r;
        };
        const safeKey = (x) => String(x).replace(/[^A-Za-z0-9_\-]/g, '_');
        const extraLinesFor = (p, r) => {
            const out = [];
            const indirect = p.commissionSource === 'indirect';
            const salesRow = r.rows.find(x => x.id === 'sales'), tlRow = r.rows.find(x => x.id === 'tl');
            if (indirect && salesRow && salesRow.amount > 0) out.push({ key: 'sales', role: 'سيلز', person: (r.allocation || []).map(a => a.name).filter(Boolean).join(' + ') || p.salesName || '', amount: salesRow.amount });
            if (tlRow && tlRow.amount > 0) {
                const parts = (r.tlAllocation && r.tlAllocation.parts) || [];
                if (parts.length) parts.forEach((a, i) => { if (a.amount > 0) out.push({ key: 'tl' + i, role: 'تيم ليدر', person: a.team || tlFallback(p), amount: a.amount }); });
                else out.push({ key: 'tl0', role: 'تيم ليدر', person: tlFallback(p), amount: tlRow.amount });
            }
            r.rows.forEach(x => { if (x.id !== 'sales' && x.id !== 'tl' && x.amount > 0) out.push({ key: 'row_' + safeKey(x.id), role: x.title || 'مستفيد', person: x.name || '', amount: x.amount }); });
            if (!indirect && r.broker > 0) out.push({ key: 'broker', role: 'بروكر', person: p.brokerName || '', amount: r.broker });
            // بيعات الأوبريشن بعتها للمالية من غير قائمة مستفيدين محفوظة: بنعرض باقي موظفي جدول العمولات كبنود عادية قابلة للصرف والتعديل قبل الصرف.
            if (r.rosterSource === 'unassigned' && globalThis.CommissionCore) {
                try {
                    const vs = ce.state().versions, lv = vs[vs.length - 1];
                    const col = p.commissionSource === 'personal' ? 'personal' : (indirect ? 'indirect' : 'company');
                    const pr = Number(p.priceAtSale) || Number(p.price) || 0;
                    (lv.rows || []).forEach(x => {
                        if (x.role === 'sales' || x.role === 'tl' || !x.active || !String(x.name || '').trim()) return;
                        out.push({ key: 'row_' + safeKey(x.id), role: x.title || 'مستفيد', person: x.name, amount: globalThis.CommissionCore.amountFor(x[col], pr) });
                    });
                } catch (e) {}
            }
            return out;
        };
        // تيم السيلز الحالي لو التيم مش مسجل على البيعة (نفس قاعدة شاشة الأوبريشن). قراءة مرة واحدة وبتتخزن.
        let teamOf = () => '';
        if (ce) {
            try {
                if (!window.__finAcct) {
                    const [us, ts] = await Promise.all([getDocs(collection(db, 'users')), getDocs(collection(db, 'teams'))]);
                    let alias = {};
                    try { const as = await getDoc(doc(db, 'settings', 'nameAliases')); if (as.exists()) alias = as.data().map || {}; } catch (e) {}
                    window.__finAcct = { users: window.onlyPeople(us.docs.map(d => ({ id: d.id, ...d.data() }))), teams: ts.docs.map(d => ({ id: d.id, ...d.data() })), alias };
                }
                const A = window.__finAcct;
                teamOf = (nm) => {
                    const n = String(nm || '').trim();
                    if (!n || n === 'مجلس الإدارة') return '';
                    const u = A.users.find(x => String(x.name || '').trim() === n);
                    if (!u || !u.teamId) return '';
                    const t = A.teams.find(x => x.id === u.teamId || x.name === u.teamId);
                    return t ? String(t.name || '') : '';
                };
            } catch (e) { teamOf = () => ''; }
        }
        const tlFallback = (p) => {
            const names = String(p.salesName || '').split(/[\s]*[\+\/،,][\s]*|[\s]+و[\s]+/).map(n => n.trim()).filter(Boolean);
            const out = [];
            names.forEach(n => { const t = teamOf(n); if (t && t !== 'بدون تيم' && !out.includes(t)) out.push(t); });
            return out.join(' + ');
        };
        let anyNotCalc = false;

        data.forEach(p => {
            if ((p.commissionSource === 'board' || p.commissionSource === 'target_only') && !(Number(p.commissionAmount) > 0) && !p.commissionLines) return;
            let saleHtml = '', saleTot = 0, salePaid = 0, saleN = 1;
            const calc = calcFor(p);
            if (!calc) anyNotCalc = true;
            let saleType = p.commissionSource === 'indirect' ? 'بروكر' : 'فريق العمل';
            let person = p.commissionSource === 'indirect' ? (p.brokerName || 'غير مسجل') : (p.salesName || 'غير مسجل');
            let price = Number(p.priceAtSale) || Number(p.price) || 0;
            const pctTxt = (v) => price > 0 ? (v / price * 100).toFixed(2) + '%' : '-';
            let comm = Number(p.commissionAmount) || (p.commissionSource === 'indirect' ? Number(p.brokerCommission) : Number(p.salesComm)) || 0;
            if (calc && !(p.isCommissionPaid || p.isCommPaid) && p.commissionSource !== 'indirect') {
                const sr = calc.rows.find(x => x.id === 'sales');
                if (sr && sr.amount > 0) comm = sr.amount;
            }
            
            totalSalesPrice += price;
            totalCommissions += comm;

            const commIsPaid = !!(p.isCommissionPaid || p.isCommPaid);
            const advM = finAdvOf(p, 'main');
            const advMPaid = (!commIsPaid && advM) ? finAdvPaid(advM) : 0;
            if (!commIsPaid && advM) { const prevComm = comm; comm = Number(advM.total) || comm; totalCommissions += comm - prevComm; }
            let isPaid = commIsPaid ? '<span class="text-green-600 font-bold">تم الصرف</span>' + finAdvDetails(advM) : (advM ? finAdvCell(advM, comm) : '<span class="text-red-600 font-bold animate-pulse">لم تصرف</span>');
            
            saleHtml += `
            <tr id="comm_${esc(p.id)}" class="cs-det" data-sale="${esc(p.id)}" data-prop="${esc(p.id)}" data-key="main" data-paidamt="${advMPaid}">
                <td class="text-center">${esc(p.buyerName || '-')}</td>
                <td class="eng-num text-center">${esc(p.statusDate || p.date || p.saleDate || '-')}</td>
                <td class="eng-num text-center">${esc(p.area || '-')}</td>
                <td class="eng-num text-center" data-field="unitCode">${esc(p.code || '-')}</td>
                <td class="eng-num text-center">${esc(p.size ? (String(p.size) + ' م²') : '-')}</td>
                <td class="eng-num text-blue-700 font-bold text-center">${formatMoney(price)}</td>
                <td class="text-center">${saleType}</td>
                <td class="editable-cell text-orange-600 font-bold text-center" contenteditable="${!commIsPaid && !advM}" data-field="commPerson" data-orig="${esc(person)}">${esc(finResolve(person))}</td>
                <td class="editable-cell eng-num text-fuchsia-700 font-black text-center" contenteditable="${!commIsPaid && !advM}" data-field="commAmt">${comm > 0 ? formatMoney(comm) : (p.commissionSource === 'indirect' && !commIsPaid ? 'غير مدخل' : '0')}</td>
                <td class="eng-num text-center text-slate-600">${pctTxt(comm)}</td>
                <td class="text-center">${isPaid}</td>
                <td class="eng-num text-slate-500 text-center">${esc(p.commissionPaidDate || '-')}</td>
                <td class="text-center no-print">
                    ${!commIsPaid ? (p.status !== 'تم البيع' ? '<span class="text-slate-500 text-[10px] font-bold">العمولة للوحدات المباعة فقط</span>' : `${advM ? '' : finAdvBtn(p.id, 'main')}${finPayoutBtn(p.id, 'main', advM, comm)}`) : 'تم'}${!commIsPaid && p.commissionSource === 'indirect' && finCanEditBrokerOn(p) ? ` <button onclick="window.openBrokerEdit(${esc(JSON.stringify(String(p.id)))})" title="تعديل اسم البروكر وعمولته على هذه البيعة" class="bg-slate-500 text-white px-3 py-1 rounded text-xs font-bold hover:bg-slate-600">تعديل البروكر</button>` : ''}
</td>
            </tr>`;
            totalPaid += commIsPaid ? comm : advMPaid;
            saleTot += comm; salePaid += commIsPaid ? comm : advMPaid;

            // بنود باقي المستلمين على نفس البيعة (تيم ليدر، بروكر، باقي الموظفين): كل بند ليه اسم ومبلغ وحالة صرف لوحده
            const paidLines = (p.commissionLines && typeof p.commissionLines === 'object') ? p.commissionLines : {};
            const lines = calc ? extraLinesFor(p, calc) : [];
            Object.keys(paidLines).forEach(k => { if (!lines.some(l => l.key === k)) lines.push({ key: k, role: paidLines[k].role || 'عمولة', person: paidLines[k].person || '', amount: Number(paidLines[k].amount) || 0 }); });
            lines.forEach(l => {
                const pd = paidLines[l.key] || null;
                const advL = finAdvOf(p, l.key);
                const advLPaid = (!pd && advL) ? finAdvPaid(advL) : 0;
                const amt = pd ? (Number(pd.amount) || 0) : (advL ? (Number(advL.total) || l.amount) : l.amount);
                const who = pd ? (pd.person || l.person) : (advL ? (advL.person || l.person) : l.person);
                if (!l.suggested) { totalCommissions += amt; totalPaid += pd ? amt : advLPaid; }
                saleTot += amt; saleN++; salePaid += pd ? amt : advLPaid;
                const sug = !!l.suggested && !pd;
                const priceTxt = price > 0 ? formatMoney(price) : '-';
                saleHtml += `
            <tr id="comm_${esc(p.id)}__${esc(l.key)}" ${sug ? 'data-suggested="1" ' : ''}class="cs-det" data-sale="${esc(p.id)}" data-commline="1" data-paidamt="${advLPaid}" data-prop="${esc(p.id)}" data-key="${esc(l.key)}" data-role="${esc(l.role)}" style="background:#faf9f6">
                <td class="text-center">${esc(p.buyerName || '-')}</td>
                <td class="eng-num text-center">${esc(p.statusDate || p.date || p.saleDate || '-')}</td>
                <td class="eng-num text-center">${esc(p.area || '-')}</td>
                <td class="eng-num text-center" data-field="unitCode">${esc(p.code || '-')}</td>
                <td class="eng-num text-center">${esc(p.size ? (String(p.size) + ' م²') : '-')}</td>
                <td class="eng-num text-slate-400 text-center">${priceTxt}</td>
                <td class="text-center">${esc(l.role)}</td>
                <td class="editable-cell text-orange-600 font-bold text-center" contenteditable="${!pd && !sug && !advL}" data-field="commPerson" data-orig="${esc(who || '')}">${esc(finResolve(who) || 'غير مسجل')}</td>
                <td class="editable-cell eng-num text-fuchsia-700 font-black text-center" contenteditable="${!pd && !sug && !advL}" data-field="commAmt">${amt > 0 ? formatMoney(amt) : '0'}</td>
                <td class="eng-num text-center text-slate-600">${pctTxt(amt)}</td>
                <td class="text-center">${pd ? '<span class="text-green-600 font-bold">تم الصرف</span>' + finAdvDetails(finAdvOf(p, l.key)) : (advL ? finAdvCell(advL, amt) : sug ? '<span class="text-amber-700 font-bold">مقترح، غير مؤكد</span>' : '<span class="text-red-600 font-bold">لم تصرف</span>')}</td>
                <td class="eng-num text-slate-500 text-center">${esc(pd ? (pd.date || '-') : '-')}</td>
                <td class="text-center no-print">${pd ? 'تم' : (sug ? '<span class="text-slate-500 text-xs">يتأكد من الأوبريشن</span>' : `${advL ? '' : finAdvBtn(p.id, l.key)}${finPayoutBtn(p.id, l.key, advL, amt)}`)}</td>
            </tr>`;
            });
            const openNow = !!(window.__finOpen && window.__finOpen.has(String(p.id)));
            const remain = Math.max(0, saleTot - salePaid);
            html += `
            <tr id="cs_${esc(p.id)}" class="cs-strip" data-open="${openNow ? 1 : 0}" style="background:#e9e6de;font-weight:800">
                <td class="text-center">${esc(p.buyerName || '-')}</td>
                <td class="eng-num text-center">${esc(p.statusDate || p.date || p.saleDate || '-')}</td>
                <td class="eng-num text-center">${esc(p.area || '-')}</td>
                <td class="eng-num text-center" data-field="unitCode">${esc(p.code || '-')}</td>
                <td class="eng-num text-center">${esc(p.size ? (String(p.size) + ' م²') : '-')}</td>
                <td class="eng-num text-blue-700 text-center">${formatMoney(price)}</td>
                <td class="text-center">${saleType}</td>
                <td class="text-center text-slate-600" style="font-size:11px;line-height:1.4">عدد المستفيدين: ${saleN}<br>إجمالي عمولاتهم: ${formatMoney(saleTot)} ج</td>
                <td class="eng-num text-fuchsia-700 font-black text-center">${formatMoney(saleTot)}</td>
                <td class="eng-num text-center text-slate-700">${pctTxt(saleTot)}</td>
                <td class="text-center" style="font-size:12px">${salePaid > 0 ? '<span class="text-green-600">مصروف ' + formatMoney(salePaid) + '</span> / ' : ''}<span class="text-red-600">${remain > 0 ? 'متبقي ' + formatMoney(remain) : 'تم صرف الكل'}</span></td>
                <td class="text-center text-slate-400">-</td>
                <td class="text-center no-print"><button onclick="window.finToggleSale(${esc(JSON.stringify(String(p.id)))})" class="px-3 py-1 rounded text-xs font-bold" style="background:#4b6580;color:#fff">${openNow ? 'إخفاء العمولات' : 'فتح العمولات'}</button></td>
            </tr>` + saleHtml;
        });

        if(tbody) tbody.innerHTML = html || `<tr><td colspan="13" class="py-10 text-center text-slate-500 font-bold text-lg">لا توجد مبيعات وعمولات في هذه الفترة.</td></tr>`;
        
        if(tfoot) {
            tfoot.innerHTML = `
            <tr>
                <td colspan="5" style="text-align: left; font-size: 14px; font-weight: 900;">الإجمالي للفترة المحددة</td>
                <td class="eng-num text-blue-800 text-center" style="font-size: 14px; font-weight: 900;">${formatMoney(totalSalesPrice)}</td>
                <td colspan="2"></td>
                <td class="eng-num text-fuchsia-800 text-center" style="font-size: 14px; font-weight: 900;">${formatMoney(totalCommissions)}</td>
                <td></td>
                <td colspan="3" class="no-print"></td>
            </tr>
            <tr>
                <td colspan="8" style="text-align: left; font-size: 14px; font-weight: 900;">نسبة العمولة من المبيعات (إجمالي العمولات ÷ إجمالي سعر البيع)</td>
                <td class="eng-num text-fuchsia-800 text-center" style="font-size: 14px; font-weight: 900;">${totalSalesPrice > 0 ? (totalCommissions / totalSalesPrice * 100).toFixed(2) + '%' : '-'}</td>
                <td colspan="4" class="no-print"></td>
            </tr>
            <tr>
                <td colspan="8" style="text-align: left; font-size: 14px; font-weight: 900;">المصروف من العمولات / المتبقي</td>
                <td class="eng-num text-center" style="font-size: 14px; font-weight: 900;">${formatMoney(totalPaid)} / ${formatMoney(Math.max(0, totalCommissions - totalPaid))}</td>
                <td colspan="4" class="no-print"></td>
            </tr>${anyNotCalc ? `
            <tr>
                <td colspan="13" style="text-align: center; font-size: 12px; font-weight: 700; color:#b45309">بعض الأرقام المعروضة هي القيم المحفوظة على البيعة فقط (جدول العمولات أو تعديلاتها لم تُحمّل أو البيعة بدون مصدر عمولة). بنود تيم ليدر وباقي المستلمين تظهر بعد تحميل الجدول.</td>
            </tr>` : ''}`;
        }
        finCaptureFoot('comm'); finApplyNameFilter('comm'); finCollapseSync(); finFillNameList('comm');
        { const ab = document.getElementById('finAliasBtn'); if (ab) ab.style.display = finIsAdmin ? '' : 'none'; }
    } catch(e) {
        if(tbody) tbody.innerHTML = `<tr><td colspan="13" class="py-10 text-center text-red-500 font-bold text-lg">حدث خطأ أثناء جلب العمولات.</td></tr>`;
    }
};

// ==========================================
//  بحث بالاسم داخل تقرير العمولات وتقرير المرتبات (كل بحث ليه صلاحية لوحده). بيفلتر الصفوف المعروضة بس، من غير قراءات زيادة. الشهر بيتحدد من نفس فلتر الشهر في التقرير.
// ==========================================
const FIN_NAME_SEARCH = {
    comm: { perm: 'canSearchCommissionsByName', input: 'commissionsNameSearch', body: 'commissionsTableBody', foot: 'commissionsTableFoot', month: 'commissionsMonthFilter', rows: 'tr[id^="comm_"]', name: '[data-field="commPerson"]', amt: '[data-field="commAmt"]', paid: 10, cols: 13 },
    sal: { perm: 'canSearchSalariesByName', input: 'salariesNameSearch', body: 'salariesTableBody', foot: 'salariesTableFoot', month: 'salariesMonthFilter', rows: 'tr[id^="sal_"]', name: '[data-field="empName"]', amt: '[data-field="net"]', paid: 8, cols: 11 }
};
const finNorm = (x) => String(x || '').toLowerCase().replace(/[\u064B-\u065F\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/\s+/g, ' ').trim();
const _finFoot = {};
function finResolve(name) {
    const A = window.__finAcct;
    const raw = String(name == null ? '' : name);
    if (!raw.trim() || !A) return raw;
    return raw.split(/(\s*[\+\/،,]\s*)/).map((part, i) => {
        if (i % 2) return part;
        const n = part.trim(); if (!n) return part;
        const k = finNorm(n);
        if (A.alias && A.alias[k]) return A.alias[k];
        const u = (A.users || []).find(x => finNorm(x.name) === k);
        return u ? String(u.name).trim() : part;
    }).join('');
}
function finCollapseSync(q) {
    const body = document.getElementById('commissionsTableBody'); if (!body) return;
    const all = [...body.querySelectorAll('tr.cs-det')];
    body.querySelectorAll('tr.cs-strip').forEach(st => {
        const id = st.id.slice(3);
        const det = all.filter(d => d.dataset.sale === id);
        if (q) { st.style.display = 'none'; }
        else {
            st.style.display = '';
            const open = st.dataset.open === '1';
            det.forEach(d => { d.style.display = open ? '' : 'none'; });
            const b = st.querySelector('button'); if (b) b.textContent = open ? 'إخفاء العمولات' : 'فتح العمولات';
        }
    });
}
window.finToggleSale = (id) => {
    const st = document.getElementById('cs_' + id); if (!st) return;
    if (!window.__finOpen) window.__finOpen = new Set();
    const open = st.dataset.open !== '1';
    st.dataset.open = open ? '1' : '0';
    if (open) window.__finOpen.add(String(id)); else window.__finOpen.delete(String(id));
    const inp = document.getElementById('commissionsNameSearch');
    finCollapseSync(inp && inp.value.trim() ? finNorm(inp.value) : '');
};
window.finExportWrap = (fn, ...args) => {
    const body = document.getElementById('commissionsTableBody');
    const strips = body ? [...body.querySelectorAll('tr.cs-strip')] : [];
    const dets = body ? [...body.querySelectorAll('tr.cs-det')] : [];
    const prev = strips.map(st => st.style.display), prevD = dets.map(d => d.style.display);
    const searching = !!((document.getElementById('commissionsNameSearch') || {}).value || '').trim();
    strips.forEach(st => { st.style.display = 'none'; });
    if (!searching) dets.forEach(d => { d.style.display = ''; });
    try { return window[fn](...args); } finally { strips.forEach((st, i) => { st.style.display = prev[i]; }); dets.forEach((d, i) => { d.style.display = prevD[i]; }); }
};
window.finAddAlias = async () => {
    if (!finIsAdmin) return alert('للمدير فقط.');
    const oldN = (prompt('الاسم القديم زي ما هو متسجل في البيعات:') || '').trim();
    if (!oldN) return;
    const newN = (prompt('الاسم الحالي الصحيح:') || '').trim();
    if (!newN) return;
    try {
        const { setDoc } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
        await setDoc(doc(db, 'settings', 'nameAliases'), { map: { [finNorm(oldN)]: newN } }, { merge: true });
        window.__finAcct = null;
        logAudit('اسم بديل', `ربط الاسم "${oldN}" بالاسم "${newN}" في تقارير المالية`);
        window.loadCommissionsReport();
    } catch (e) { alert('تعذر الحفظ: ' + (e && e.code ? e.code : '')); }
};
function finCaptureFoot(kind) { const f = document.getElementById(FIN_NAME_SEARCH[kind].foot); if (f) _finFoot[kind] = f.innerHTML; }
function finApplyNameFilter(kind) {
    const c = FIN_NAME_SEARCH[kind];
    const inp = document.getElementById(c.input), body = document.getElementById(c.body), foot = document.getElementById(c.foot);
    if (!body || !foot) return;
    const raw = (inp && finHas(c.perm)) ? inp.value.trim() : '';
    const q = finNorm(raw);
    const rows = [...body.querySelectorAll(c.rows)];
    const others = [...body.querySelectorAll('tr:not([id])')];
    if (!q) {
        rows.forEach(r => { r.style.display = ''; });
        others.forEach(r => { r.style.display = ''; });
        if (kind === 'comm') finCollapseSync();
        if (_finFoot[kind] !== undefined && foot.dataset.nameFiltered) { foot.innerHTML = _finFoot[kind]; delete foot.dataset.nameFiltered; }
        return;
    }
    let n = 0, tot = 0, paid = 0, sug = 0;
    rows.forEach(r => {
        const nm = r.querySelector(c.name);
        const hit = !!nm && finNorm(nm.innerText + ' ' + (nm.dataset.orig || '')).includes(q);
        r.style.display = hit ? '' : 'none';
        if (hit && r.dataset.suggested) { sug++; }
        else if (hit) {
            n++;
            const a = unformatMoney((r.querySelector(c.amt) || {}).innerText);
            tot += a;
            if (r.cells[c.paid] && /تم الصرف/.test(r.cells[c.paid].innerText)) paid += a; else if (Number(r.dataset.paidamt) > 0) paid += Math.min(a, Number(r.dataset.paidamt));
        }
    });
    others.forEach(r => { r.style.display = 'none'; });
    if (kind === 'comm') finCollapseSync(q);
    const m = (document.getElementById(c.month) || {}).value || '';
    foot.dataset.nameFiltered = '1';
    foot.innerHTML = (n || sug)
        ? `<tr><td colspan="${c.cols}" style="text-align:center;font-size:14px;font-weight:900;padding:10px">«${esc(raw)}» ${m ? 'عن شهر ' + esc(m) : 'عن الفترة المحددة'}: ${n ? n + ' بند، المجموع ' + formatMoney(tot) + ' ج، المصروف ' + formatMoney(paid) + ' ج، المتبقي ' + formatMoney(Math.max(0, tot - paid)) + ' ج' : 'مفيش بنود مؤكدة'}${sug ? ` | ${sug} بند مقترح غير مؤكد (مش داخل الإجمالي)` : ''}</td></tr>`
        : `<tr><td colspan="${c.cols}" style="text-align:center;font-size:13px;font-weight:700;padding:10px">مفيش نتائج باسم «${esc(raw)}» في الفترة دي.</td></tr>`;
}
window.finNameSearch = (kind) => finApplyNameFilter(kind);

// اقتراحات أسماء أثناء الكتابة في بحث العمولات والمرتبات (datalist من الأسماء المحملة أصلاً، بدون قراءات إضافية).
function finFillNameList(kind) {
    try {
        const c = FIN_NAME_SEARCH[kind];
        const dl = document.getElementById(kind === 'comm' ? 'commNamesList' : 'salNamesList');
        const body = document.getElementById(c.body);
        if (!dl || !body) return;
        const names = new Set();
        body.querySelectorAll(c.name).forEach(el => {
            [el.innerText, el.dataset.orig].forEach(v => {
                String(v || '').split(/[\+\/،,]/).forEach(part => { const t = part.trim(); if (t && t !== 'غير مسجل' && t !== '-') names.add(t); });
            });
        });
        dl.innerHTML = [...names].sort().map(nm => `<option value="${esc(nm)}"></option>`).join('');
    } catch(e) {}
}

// تعديل بيانات البروكر على البيعات غير المباشرة (صلاحيات canEditBrokerAll لكل البيعات / canEditBrokerOwn لبيعاتي فقط) - كتابة مستهدفة على وثيقة الوحدة فقط + سجل رقابة. لا قراءات إضافية: بيانات البيعة محملة أصلاً.
window.openBrokerEdit = (propId) => {
    const p = (Array.isArray(window.dataStore) ? window.dataStore : []).find(x => String(x.id) === String(propId));
    if (!p || p.commissionSource !== 'indirect') return;
    if (!finCanEditBrokerOn(p)) return;
    document.getElementById('brokerEditOverlay')?.remove();
    const price = Number(p.priceAtSale) || Number(p.price) || 0;
    const oldName = p.brokerName || '';
    const oldAmt = Number(p.brokerCommission) || 0;
    const oldPct = Number(p.brokerPct) || 0;
    const ov = document.createElement('div');
    ov.id = 'brokerEditOverlay';
    ov.style.cssText = 'position:fixed;inset:0;z-index:9999;background:rgba(37,48,59,.35);display:flex;align-items:center;justify-content:center;direction:rtl';
    ov.innerHTML = `
    <div style="width:420px;max-width:92vw;background:#f4f2ed;border:1px solid #d3cfc6;border-radius:14px;padding:18px;color:#25303b;box-shadow:0 10px 30px rgba(0,0,0,.18);font-size:13px">
        <div style="font-size:15px;font-weight:800;margin-bottom:10px">تعديل بيانات البروكر — بيعة ${esc(p.code || '')}</div>
        <div style="margin-bottom:10px"><div style="margin-bottom:3px">اسم البروكر</div><input id="be_name" value="${esc(oldName)}" placeholder="اكتب اسم البروكر" style="width:100%;padding:6px 8px;border:1px solid #d3cfc6;border-radius:8px;background:#faf9f6;box-sizing:border-box"></div>
        <div style="margin-bottom:10px"><div style="margin-bottom:3px">طريقة الحساب</div>
            <label style="display:block;margin-bottom:3px"><input type="radio" name="be_mode" value="pct" ${oldPct ? 'checked' : ''}> نسبة من سعر البيع</label>
            <label style="display:block"><input type="radio" name="be_mode" value="fixed" ${oldPct ? '' : 'checked'}> مبلغ ثابت</label></div>
        <div style="margin-bottom:10px;display:flex;gap:8px;align-items:center"><input id="be_value" type="number" min="0" step="any" value="${oldPct || oldAmt || ''}" style="width:110px;padding:6px 8px;border:1px solid #d3cfc6;border-radius:8px;background:#faf9f6;text-align:center"> <span id="be_unit"></span></div>
        <div id="be_preview" style="background:#e8e5df;border-radius:8px;padding:8px 10px;margin-bottom:10px"></div>
        <div style="font-size:11px;color:#6b7280;margin-bottom:12px;line-height:1.7">يُحفظ على البيعة نفسها (اسم البروكر + العمولة) ويظهر في هذا التقرير وصفحة العمليات. كل تعديل يُسجَّل في سجل الرقابة بالقيمة القديمة والجديدة والمستخدم والوقت.</div>
        <div style="display:flex;gap:8px"><button id="be_save" class="bg-emerald-600 text-white px-4 py-1.5 rounded text-xs font-bold hover:bg-emerald-700">حفظ</button><button id="be_cancel" style="padding:6px 14px;border:1px solid #d3cfc6;border-radius:8px;background:#faf9f6">إلغاء</button></div>
    </div>`;
    document.body.appendChild(ov);
    const calc = () => {
        const mode = ov.querySelector('input[name="be_mode"]:checked').value;
        const v = Number(ov.querySelector('#be_value').value) || 0;
        ov.querySelector('#be_unit').textContent = mode === 'pct' ? '% من ' + formatMoney(price) + ' ج' : 'ج (مبلغ ثابت)';
        const amt = mode === 'pct' ? Math.round(price * v / 100) : Math.round(v);
        ov.querySelector('#be_preview').innerHTML = 'عمولة البروكر: <b>' + formatMoney(amt) + ' ج</b>';
    };
    ov.querySelectorAll('input[name="be_mode"], #be_value').forEach(el => el.addEventListener('input', calc));
    ov.querySelector('#be_cancel').addEventListener('click', () => ov.remove());
    ov.querySelector('#be_save').addEventListener('click', () => {
        const mode = ov.querySelector('input[name="be_mode"]:checked').value;
        const v = Number(ov.querySelector('#be_value').value) || 0;
        const name = ov.querySelector('#be_name').value.trim();
        window.saveBrokerEdit(propId, name, mode, v, ov);
    });
    calc();
};

window.saveBrokerEdit = async (propId, name, mode, value, ov) => {
    const p = (Array.isArray(window.dataStore) ? window.dataStore : []).find(x => String(x.id) === String(propId));
    if (!p || p.commissionSource !== 'indirect') return;
    if (!finCanEditBrokerOn(p)) { alert('عفواً، لا تملك صلاحية تعديل البروكر على هذه البيعة.'); return; }
    if (p.isCommissionPaid || p.isCommPaid) { alert('تم صرف عمولة هذه البيعة بالفعل، لا يمكن تعديل بيانات البروكر.'); return; }
    const price = Number(p.priceAtSale) || Number(p.price) || 0;
    const amt = mode === 'pct' ? Math.round(price * (Number(value) || 0) / 100) : Math.round(Number(value) || 0);
    const oldName = p.brokerName || '';
    const oldAmt = Number(p.brokerCommission) || 0;
    if (!confirm('تأكيد حفظ بيانات البروكر للبيعة ' + (p.code || propId) + ':\nالاسم: "' + (oldName || '—') + '" ← "' + (name || '—') + '"\nالعمولة: ' + formatMoney(oldAmt) + ' ج ← ' + formatMoney(amt) + ' ج')) return;
    const payload = { brokerName: name, brokerCommission: amt, brokerPct: mode === 'pct' ? (Number(value) || 0) : null };
    await updateDoc(doc(db, 'properties', propId), payload);
    invalidatePropsMemo();
    await logAudit('تعديل بيانات البروكر', 'بيعة ' + (p.code || propId) + ': الاسم "' + (oldName || '—') + '" ← "' + (name || '—') + '"، العمولة ' + formatMoney(oldAmt) + ' ← ' + formatMoney(amt) + ' ج' + (mode === 'pct' ? ' (' + value + '%)' : ''));
    p.brokerName = name; p.brokerCommission = amt; p.brokerPct = payload.brokerPct;
    const tr = document.getElementById('comm_' + propId);
    if (tr) {
        const personCell = tr.querySelector('[data-field="commPerson"]');
        const amtCell = tr.querySelector('[data-field="commAmt"]');
        if (personCell) personCell.textContent = name || 'غير مسجل';
        if (amtCell) amtCell.textContent = amt > 0 ? formatMoney(amt) : '0';
    }
    if (ov) ov.remove();
};

window.payCommission = async (propId) => {
    let tr = document.getElementById(`comm_${propId}`);
    let commAmt = unformatMoney(tr.querySelector('[data-field="commAmt"]').innerText);
    let person = tr.querySelector('[data-field="commPerson"]').innerText.trim();
    let code = (tr.querySelector('[data-field="unitCode"]') || tr.cells[0]).innerText.trim(); //  هنسحب كود الوحدة عشان نكتبه في البروفايل

    if (commAmt <= 0) return alert('مفيش عمولة مكتوبة عشان تتصرف!');
    const _pSold = (Array.isArray(window.dataStore) ? window.dataStore : []).find(x => String(x.id) === String(propId));
    if (!_pSold || _pSold.status !== 'تم البيع') return alert('العمولة بتتصرف على الوحدات المباعة بس. الوحدة دي محجوزة أو مش متباعة، مفيش عمولة عليها.');
    if (!confirm(`هل أنت متأكد من صرف عمولة بقيمة ${formatMoney(commAmt)} لـ ${person}؟\n(المبلغ هيتخصم من الخزينة تلقائياً)`)) return;

    if (!window._payCommBusy) window._payCommBusy = new Set();
    if (window._payCommBusy.has(propId)) return;
    window._payCommBusy.add(propId);
    let commPaidCommitted = false;
    try {
        let today = new Date().toISOString().split('T')[0];
        
        // property update + treasury expense in ONE batch (same 2 writes, no extra reads)
        const { writeBatch } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
        const payBatch = writeBatch(db);
        payBatch.update(doc(db, 'properties', propId), {
            isCommissionPaid: true,
            isCommPaid: true,
            commissionPaidDate: today,
            commissionAmount: commAmt,
            commissionPerson: person
        });
        payBatch.set(doc(collection(db, 'finance_transactions')), {
            type: 'expense', amount: commAmt,
            debitMain: 'العمولات', debitSub: person,
            creditMain: 'الخزينة', creditSub: 'خزينة الرئيسية',
            desc: `صرف عمولة مبيعات`, paymentMethod: 'نقدي', note: `تم الصرف آلياً من شيت العمولات`,
            date: today, time: serverTimestamp()
        });
        invalidatePropsMemo();
        await payBatch.commit();
        invalidatePropsMemo();
        commPaidCommitted = true;
        let profileFailed = []; // names whose profile record was NOT written
        let profileNote = '';

       //  التسميع المباشر في بروفايل الموظف (السيلز والشركاء)
        try {
            const { getDocs, query, where, collection, doc, updateDoc, getDoc } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
            
            // دالة مساعدة لتسجيل المكافأة في البروفايل
            const logToProfile = async (empName, amt, noteDesc) => {
                if (!empName || amt <= 0) return; // nothing to record for this person (not a failure)
                const q = query(collection(db, 'users'), where('name', '==', empName.trim()));
                const snap = await getDocs(q);
                if (!snap.empty) {
                    let userDoc = snap.docs[0];
                    let userRecords = userDoc.data().records || [];
                    userRecords.push({
                        type: 'عمولة',
                        amount: amt,
                        note: noteDesc,
                        date: today,
                        addedBy: 'الإدارة المالية'
                    });
                    await updateDoc(doc(db, 'users', userDoc.id), { records: userRecords });
                } else {
                    throw new Error('profile not found');
                }
            };
            const tryLog = async (empName, amt, noteDesc) => {
                try { await logToProfile(empName, amt, noteDesc); }
                catch (e2) { console.error('profile record failed for', empName, e2); profileFailed.push(String(empName || '').trim() || '؟'); }
            };

            const propSnap = await getDoc(doc(db, 'properties', propId));

            // تسجيل للسيلز الأساسي
            const propData = propSnap.exists() ? propSnap.data() : null;
            if (!propData) throw new Error('unit not found');
            const salesCommStored = Number(propData.salesComm)||0;
            if (salesCommStored > 0 && salesCommStored !== commAmt) profileNote = `\nملاحظة: المبلغ المسجل في بروفايل ${person} (${formatMoney(salesCommStored)}) يختلف عن المبلغ المصروف (${formatMoney(commAmt)}).`;
            await tryLog(person, salesCommStored, `تم صرف عمولة مبيعات للوحدة كود: ${code}`);

            // تسجيل للشركاء (سورس / كلوزر / آخرين)
            if (propData.partners && propData.partners.length > 0) {
                 for (const pt of propData.partners) {
                     await tryLog(pt.name, Number(pt.value)||0, `تم صرف عمولة (${pt.role}) للوحدة كود: ${code}`);
                 }
            }

        } catch(err) { console.error("خطأ في التسميع في البروفايل:", err); profileFailed.push('(تعذر قراءة بيانات الوحدة للتسجيل في البروفايل)'); }
        logAudit('صرف عمولة 🤝', `صرف ${commAmt} لـ ${person}`);
        window.loadCommissionsReport();
        loadTreasuryReport();
        if (profileFailed.length === 0) alert('تم صرف العمولة وتسجيلها في الخزينة وعلى الوحدة.' + profileNote);
        else alert('تم صرف العمولة وتسجيلها في الخزينة وعلى الوحدة، ولا تصرفها مرة أخرى.\nلكن لم يُسجل في بروفايل: ' + profileFailed.join('، ') + profileNote);
    } catch(e) {
        if (commPaidCommitted) alert('تم صرف العمولة وتسجيلها في الخزينة بالفعل، ولا تصرفها مرة أخرى. حدث خطأ بعد الصرف أثناء تحديث الشاشة. حدّث الصفحة قبل أي إجراء آخر.');
        else alert('حدث خطأ!');
    } finally { if (!commPaidCommitted) window._payCommBusy.delete(propId); } // after a committed payout the unit stays locked until the page is reloaded
};

// صرف بند واحد (تيم ليدر / بروكر / باقي الموظفين / سيلز على بيعة بروكر): نفس خطوات صرف العمولة العادي (تحديث الوحدة + مصروف الخزينة في batch واحد) لكن الحالة بتتسجل على البند نفسه تحت commissionLines.
window.payCommissionLine = async (propId, key) => {
    const tr = [...document.querySelectorAll('tr[data-commline]')].find(t => t.dataset.prop === String(propId) && t.dataset.key === String(key));
    if (!tr) return;
    const amt = unformatMoney(tr.querySelector('[data-field="commAmt"]').innerText);
    const person = tr.querySelector('[data-field="commPerson"]').innerText.trim();
    const role = tr.dataset.role || 'عمولة';
    const code = (tr.querySelector('[data-field="unitCode"]') || tr.cells[0]).innerText.trim();
    if (!/^[A-Za-z0-9_\-]+$/.test(String(key))) return alert('حدث خطأ!');
    const _pSold2 = (Array.isArray(window.dataStore) ? window.dataStore : []).find(x => String(x.id) === String(propId));
    if (!_pSold2 || _pSold2.status !== 'تم البيع') return alert('العمولة بتتصرف على الوحدات المباعة بس. الوحدة دي محجوزة أو مش متباعة، مفيش عمولة عليها.');
    if (amt <= 0) return alert('مفيش عمولة مكتوبة عشان تتصرف!');
    if (!person || person === 'غير مسجل') return alert('اكتب اسم المستلم قبل الصرف.');
    const p = (Array.isArray(window.dataStore) ? window.dataStore : []).find(x => String(x.id) === String(propId));
    if (p && p.commissionLines && p.commissionLines[key]) return alert('تم صرف هذا البند بالفعل.');
    if (!confirm(`هل أنت متأكد من صرف عمولة (${role}) بقيمة ${formatMoney(amt)} لـ ${person}؟\n(المبلغ هيتخصم من الخزينة تلقائياً)`)) return;
    const busyKey = propId + '|' + key;
    if (!window._payCommBusy) window._payCommBusy = new Set();
    if (window._payCommBusy.has(busyKey)) return;
    window._payCommBusy.add(busyKey);
    let committed = false;
    try {
        const today = new Date().toISOString().split('T')[0];
        const { writeBatch } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
        const b = writeBatch(db);
        b.update(doc(db, 'properties', propId), { ['commissionLines.' + key]: { amount: amt, person, role, date: today } });
        b.set(doc(collection(db, 'finance_transactions')), {
            type: 'expense', amount: amt,
            debitMain: 'العمولات', debitSub: person,
            creditMain: 'الخزينة', creditSub: 'خزينة الرئيسية',
            desc: `صرف عمولة ${role}`, paymentMethod: 'نقدي', note: `تم الصرف آلياً من شيت العمولات (${role}، وحدة ${code})`,
            date: today, time: serverTimestamp()
        });
        invalidatePropsMemo();
        await b.commit();
        invalidatePropsMemo();
        committed = true;
        if (p) { p.commissionLines = Object.assign({}, p.commissionLines || {}, { [key]: { amount: amt, person, role, date: today } }); }
        let profileNote = '';
        if (key !== 'broker') {
            try {
                const { getDocs, query, where, updateDoc } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
                const snap = await getDocs(query(collection(db, 'users'), where('name', '==', person)));
                if (!snap.empty) {
                    const ud = snap.docs[0];
                    const recs = ud.data().records || [];
                    recs.push({ type: 'عمولة', amount: amt, note: `تم صرف عمولة (${role}) للوحدة كود: ${code}`, date: today, addedBy: 'الإدارة المالية' });
                    await updateDoc(doc(db, 'users', ud.id), { records: recs });
                } else profileNote = `\nملاحظة: مفيش حساب موظف باسم ${person}، فالمبلغ اتسجل في الخزينة والوحدة بس.`;
            } catch (e2) { profileNote = '\nملاحظة: تعذر تسجيل المبلغ في بروفايل الموظف.'; }
        }
        logAudit('صرف عمولة', `صرف ${amt} لـ ${person} (${role}) وحدة ${code}`);
        window.loadCommissionsReport();
        loadTreasuryReport();
        alert('تم صرف العمولة وتسجيلها في الخزينة وعلى الوحدة.' + profileNote);
    } catch (e) {
        if (committed) alert('تم صرف العمولة وتسجيلها في الخزينة بالفعل، ولا تصرفها مرة أخرى. حدث خطأ بعد الصرف أثناء تحديث الشاشة. حدّث الصفحة قبل أي إجراء آخر.');
        else alert('حدث خطأ!');
    } finally { if (!committed) window._payCommBusy.delete(busyKey); }
};

// تسجيل سلفة / دفعة على بند عمولة: المبلغ ما يعديش المتبقي من عمولة البند. معاملة واحدة (تحديث الوحدة + قيد الخزينة) بتتحقق من المتبقي الحقيقي وقت الحفظ.
window.advanceCommission = (propId, key) => {
    if (!finHas('canAdvanceCommissions')) return alert('مش من صلاحياتك صرف سلفة أو دفعة على العمولات.');
    if (!/^[A-Za-z0-9_\-]+$/.test(String(key))) return;
    const tr = [...document.querySelectorAll('tr[data-prop]')].find(t => t.dataset.prop === String(propId) && t.dataset.key === String(key));
    if (!tr) return;
    const p = (Array.isArray(window.dataStore) ? window.dataStore : []).find(x => String(x.id) === String(propId));
    if (!p || p.status !== 'تم البيع') return alert('العمولة بتتسجل على الوحدات المباعة بس. الوحدة دي محجوزة أو مش متباعة، مفيش عمولة عليها.');
    const adv0 = finAdvOf(p, key);
    const total = adv0 ? finR2(Number(adv0.total) || 0) : finR2(unformatMoney(tr.querySelector('[data-field="commAmt"]').innerText));
    const person = adv0 ? String(adv0.person || '').trim() : tr.querySelector('[data-field="commPerson"]').innerText.trim();
    const role = key === 'main' ? 'سيلز' : (tr.dataset.role || 'عمولة');
    const code = (tr.querySelector('[data-field="unitCode"]') || tr.cells[0]).innerText.trim();
    if (total <= 0) return alert('مفيش عمولة مكتوبة على البند ده.');
    if (!person || person === 'غير مسجل') return alert('اكتب اسم المستلم الأول.');
    const paid0 = finAdvPaid(adv0);
    const rem0 = Math.max(0, finR2(total - paid0));
    if (rem0 <= 0) return alert('البند ده اتصرف بالكامل.');
    document.getElementById('advCommOverlay')?.remove();
    const today = new Date().toISOString().split('T')[0];
    const ov = document.createElement('div');
    ov.id = 'advCommOverlay';
    ov.style.cssText = 'position:fixed;inset:0;background:rgba(30,36,44,.55);z-index:99999;display:flex;align-items:center;justify-content:center;font-family:Tahoma,Arial,sans-serif';
    ov.innerHTML = `<div dir="rtl" style="background:#f1efe9;border-radius:14px;padding:20px 22px;width:min(420px,92vw);color:#25303b;box-shadow:0 10px 40px rgba(0,0,0,.3)">
        <div style="font-size:16px;font-weight:800;margin-bottom:8px">سلفة / دفعة على العمولة</div>
        <div style="font-size:13px;line-height:1.9;margin-bottom:10px">المستلم: <b>${esc(person)}</b> (${esc(role)}) · وحدة <b>${esc(code)}</b><br>إجمالي العمولة: <b>${formatMoney(total)}</b> · اتصرف: <b>${formatMoney(paid0)}</b> · المتبقي: <b>${formatMoney(rem0)}</b></div>
        <label style="font-size:12px;font-weight:700">المبلغ (لحد ${formatMoney(rem0)})</label>
        <input id="advAmt" type="text" inputmode="decimal" value="${rem0}" style="width:100%;padding:8px;border:1px solid #cfcbc2;border-radius:8px;margin:4px 0 10px;background:#faf9f6">
        <label style="font-size:12px;font-weight:700">التاريخ</label>
        <input id="advDate" type="date" value="${today}" style="width:100%;padding:8px;border:1px solid #cfcbc2;border-radius:8px;margin:4px 0 10px;background:#faf9f6">
        <label style="font-size:12px;font-weight:700">ملاحظة (اختياري)</label>
        <input id="advNote" type="text" maxlength="120" style="width:100%;padding:8px;border:1px solid #cfcbc2;border-radius:8px;margin:4px 0 14px;background:#faf9f6">
        <div style="display:flex;gap:8px;justify-content:flex-end">
            <button id="advCancel" style="padding:8px 16px;border-radius:9px;border:1px solid #a9a79f;background:none;font-size:13px">إلغاء</button>
            <button id="advSave" style="padding:8px 18px;border-radius:9px;background:#4f6f8f;color:#fff;font-size:13px;font-weight:700">تسجيل</button>
        </div></div>`;
    document.body.appendChild(ov);
    const close = () => ov.remove();
    ov.querySelector('#advCancel').onclick = close;
    ov.querySelector('#advSave').onclick = async () => {
        const toEn = (v) => String(v || '').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[,\s]/g, '');
        const amount = finR2(Number(toEn(ov.querySelector('#advAmt').value)));
        const date = ov.querySelector('#advDate').value;
        const note = ov.querySelector('#advNote').value.trim().slice(0, 120);
        if (!(amount > 0)) return alert('اكتب مبلغ صحيح.');
        if (amount > rem0 + 0.001) return alert('المبلغ أكبر من المتبقي من العمولة (' + formatMoney(rem0) + ').');
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return alert('اختار التاريخ.');
        if (!confirm(`تأكيد تسجيل ${amount >= rem0 - 0.001 ? 'آخر دفعة' : 'سلفة / دفعة'} بقيمة ${formatMoney(amount)} لـ ${person}؟\n(المبلغ هيتخصم من الخزينة تلقائياً، والمتبقي بعدها ${formatMoney(Math.max(0, finR2(rem0 - amount)))})`)) return;
        const busyKey = 'adv|' + propId + '|' + key;
        if (!window._payCommBusy) window._payCommBusy = new Set();
        if (window._payCommBusy.has(busyKey)) return;
        window._payCommBusy.add(busyKey);
        const btn = ov.querySelector('#advSave'); btn.disabled = true; btn.textContent = '...';
        let committed = false, finalNow = false, newRec = null;
        try {
            const { runTransaction } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
            const ref = doc(db, 'properties', propId);
            const trRef = doc(collection(db, 'finance_transactions'));
            await runTransaction(db, async (tx) => {
                const snap = await tx.get(ref);
                if (!snap.exists()) throw new Error('NOT_FOUND');
                const d = snap.data();
                if (d.status !== 'تم البيع') throw new Error('NOT_SOLD');
                if (key === 'main' ? (d.isCommissionPaid || d.isCommPaid) : (d.commissionLines && d.commissionLines[key])) throw new Error('ALREADY_PAID');
                const cur = d.commissionAdvances && d.commissionAdvances[key] && Array.isArray(d.commissionAdvances[key].payments) ? d.commissionAdvances[key] : null;
                const tot = cur ? finR2(Number(cur.total) || 0) : total;
                const remNow = finR2(tot - (cur ? finAdvPaid(cur) : 0));
                if (amount > remNow + 0.001) throw new Error('OVER:' + remNow);
                const pays = (cur ? cur.payments : []).concat([{ date, amount, note, by: finUserName || '' }]);
                finalNow = finR2(remNow - amount) <= 0.001;
                newRec = { total: tot, person: cur ? (cur.person || person) : person, role: cur ? (cur.role || role) : role, payments: pays };
                const upd = { ['commissionAdvances.' + key]: newRec };
                if (finalNow) {
                    if (key === 'main') Object.assign(upd, { isCommissionPaid: true, isCommPaid: true, commissionPaidDate: date, commissionAmount: tot, commissionPerson: newRec.person });
                    else upd['commissionLines.' + key] = { amount: tot, person: newRec.person, role: newRec.role, date, viaAdvances: true };
                }
                tx.update(ref, upd);
                tx.set(trRef, {
                    type: 'expense', amount,
                    debitMain: 'العمولات', debitSub: newRec.person,
                    creditMain: 'الخزينة', creditSub: 'خزينة الرئيسية',
                    desc: finalNow ? `آخر دفعة عمولة ${newRec.role}` : `سلفة / دفعة عمولة ${newRec.role}`, paymentMethod: 'نقدي',
                    note: `سلفة على العمولة (${newRec.role}، وحدة ${code})${note ? ' | ' + note : ''}`,
                    date, time: serverTimestamp()
                });
            });
            committed = true;
            invalidatePropsMemo();
            if (p) {
                p.commissionAdvances = Object.assign({}, p.commissionAdvances || {}, { [key]: newRec });
                if (finalNow) {
                    if (key === 'main') Object.assign(p, { isCommissionPaid: true, isCommPaid: true, commissionPaidDate: date, commissionAmount: newRec.total, commissionPerson: newRec.person });
                    else p.commissionLines = Object.assign({}, p.commissionLines || {}, { [key]: { amount: newRec.total, person: newRec.person, role: newRec.role, date, viaAdvances: true } });
                }
            }
            close();
            let profileNote = '';
            if (key !== 'broker') {
                try {
                    const { getDocs, query, where, updateDoc } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
                    const us = await getDocs(query(collection(db, 'users'), where('name', '==', newRec.person)));
                    if (!us.empty) {
                        const ud = us.docs[0];
                        const recs = ud.data().records || [];
                        recs.push({ type: 'عمولة', amount, note: `${finalNow ? 'آخر دفعة' : 'سلفة / دفعة'} عمولة (${newRec.role}) للوحدة كود: ${code}`, date, addedBy: 'الإدارة المالية' });
                        await updateDoc(doc(db, 'users', ud.id), { records: recs });
                    } else profileNote = `\nملاحظة: مفيش حساب موظف باسم ${newRec.person}، فالمبلغ اتسجل في الخزينة والوحدة بس.`;
                } catch (e2) { profileNote = '\nملاحظة: تعذر تسجيل المبلغ في بروفايل الموظف.'; }
            }
            logAudit('سلفة عمولة', `سلفة / دفعة ${amount} لـ ${newRec.person} (${newRec.role}) وحدة ${code}${finalNow ? ' (آخر دفعة)' : ''}`);
            window.loadCommissionsReport();
            loadTreasuryReport();
            alert((finalNow ? 'اتسجلت آخر دفعة والبند بقى مصروف بالكامل.' : 'اتسجلت السلفة / الدفعة. المتبقي ' + formatMoney(Math.max(0, finR2(newRec.total - finAdvPaid(newRec)))) + '.') + profileNote);
        } catch (e) {
            const m = String(e && e.message || '');
            if (committed) alert('اتسجلت الدفعة بالفعل. حدث خطأ بعد الحفظ أثناء تحديث الشاشة، حدّث الصفحة قبل أي إجراء آخر.');
            else if (m.startsWith('OVER:')) alert('المبلغ أكبر من المتبقي الفعلي (' + formatMoney(Number(m.slice(5))) + '). حدّث الصفحة وجرب تاني.');
            else if (m === 'ALREADY_PAID') alert('البند ده اتصرف بالكامل بالفعل.');
            else if (m === 'NOT_SOLD') alert('العمولة بتتسجل على الوحدات المباعة بس. الوحدة دي مش مباعة، فما ينفعش يتسجل عليها عمولة ولا سلفة.');
            else alert('حدث خطأ، ما اتسجلش حاجة.');
            btn.disabled = false; btn.textContent = 'تسجيل';
        } finally { window._payCommBusy.delete(busyKey); }
    };
};

window.printTable = (tableId) => {
    let tableHtml = document.getElementById(tableId).outerHTML;
    let win = window.open('', '', 'height=700,width=900');
    win.document.write('<html dir="rtl"><head><title>طباعة التقرير</title>');
    win.document.write('<style>body{font-family: Arial; direction: rtl;} table {width: 100%; border-collapse: collapse;} th, td {border: 1px solid #cbd5e1; padding: 8px; text-align: center; font-weight: bold;} th {background-color: #fde047 !important; color: black !important;} .no-print{display: none !important;}</style>');
    win.document.write('</head><body>' + tableHtml + '</body></html>');
    win.document.close();
    win.print();
};

// ==========================================
//  4. تقرير المرتبات (محدث لدعم الفترات والإجماليات)
// ==========================================
window.loadSalariesReport = async () => {
    const tbody = document.getElementById('salariesTableBody');
    const tfoot = document.getElementById('salariesTableFoot');
    if(tbody) tbody.innerHTML = `<tr><td colspan="11" class="py-10 text-center animate-pulse font-bold text-lg text-slate-500">جاري سحب بيانات الموظفين... </td></tr>`;
    if(tfoot) tfoot.innerHTML = '';
    
    try {
        let fromM = document.getElementById('salariesFromMonthFilter')?.value;
        let toM = document.getElementById('salariesToMonthFilter')?.value;
        
        let targetMonths = [];
        if (fromM && toM) {
            let d1 = new Date(fromM + '-01');
            let d2 = new Date(toM + '-01');
            while(d1 <= d2) {
                targetMonths.push(`${d1.getFullYear()}-${String(d1.getMonth()+1).padStart(2,'0')}`);
                d1.setMonth(d1.getMonth() + 1);
            }
        } else {
            let singleM = document.getElementById('salariesMonthFilter')?.value || getCurrentMonthString();
            if(document.getElementById('salariesMonthFilter')) document.getElementById('salariesMonthFilter').value = singleM;
            targetMonths = [singleM];
        }

        let titleEl = document.querySelector('#salariesTable .excel-main-title');
        if(titleEl) {
            if (targetMonths.length > 1) {
                titleEl.innerText = `تقرير المرتبات والأجور من شهر (${fromM}) إلى (${toM})`;
            } else {
                titleEl.innerText = `تقرير المرتبات والأجور لشهر ${targetMonths[0].split('-').reverse().join('-')}`;
            }
        }

       const usersStore = Array.isArray(window.allUsersData) ? window.allUsersData : [];
        const { collection, getDocs } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");

        // نسحب الموظفين مرة واحدة في الذاكرة، ونسحب سجلات المرتبات لتكون محدثة دائماً بعد أي حفظ أو صرف
        if (usersStore.length === 0) {
            const usersSnap = await getDocs(collection(db, 'users'));
            window.allUsersDataFull = usersSnap.docs.map(d => ({ id: d.id, ...d.data() }));
            window.allUsersData = window.onlyPeople(window.allUsersDataFull);
        }
        const salSnap = targetMonths.length <= 30
            ? await getDocs(query(collection(db, 'finance_salaries'), where('month', 'in', targetMonths)))
            : await getDocs(collection(db, 'finance_salaries'));
        window.financeSalariesStore = salSnap.docs.map(d => ({ id: d.id, ...d.data() }));

        const usersList = window.allUsersData || [];
        const savedSalaries = window.financeSalariesStore || [];
        
        let html = '';
        let tBasic = 0, tBonus = 0, tDeduct = 0, tNet = 0;

        targetMonths.forEach(mStr => {
            if (targetMonths.length > 1) {
                html += `<tr><td colspan="11" class="bg-slate-200 font-black text-navy text-center py-2 text-sm border-y-2 border-slate-300">شهر ${esc(mStr)}</td></tr>`;
            }

            usersList.forEach(u => {
                const userDoc = { id: u.id };
                
                //  لو الموظف محظور، والشهر ده هو الشهر الحالي (وملوش مرتب متسجل)، متظهرهوش في القايمة
                let s = savedSalaries.find(sal => sal.userId === userDoc.id && sal.month === mStr);
                if (u.role === 'blocked' && !s && mStr === getCurrentMonthString()) return;

                let empName = u.name || u.email || 'بدون اسم';
                let empRole = u.role === 'sales' ? 'مبيعات' : (u.role === 'team leader' ? 'تيم ليدر' : (u.role === 'blocked' ? 'محظور' : u.role));
                
                if (!s && targetMonths.length > 1 && mStr !== getCurrentMonthString()) return;

                let rowId = s ? s.id : `new_${userDoc.id}_${mStr}`;
                let basicSal = s ? s.basic : (u.basicSalary || 0); 
                let bonus = s ? s.bonus : 0;
                let bonusReason = s ? s.bonusReason : '';
                let deduct = s ? s.deduct : 0;
                let deductReason = s ? s.deductReason : '';
                let isPaid = s ? s.isPaid : false;
                let paidDate = (s && s.paidDate) ? s.paidDate : '-';

                let net = (Number(basicSal) || 0) + (Number(bonus) || 0) - (Number(deduct) || 0);
                
                tBasic += Number(basicSal) || 0;
                tBonus += Number(bonus) || 0;
                tDeduct += Number(deduct) || 0;
                tNet += net;

                let statusHtml = isPaid ? '<span class="text-green-600 font-bold">تم الصرف</span>' : '<span class="text-red-600 font-bold animate-pulse">لم تصرف</span>';
                
                html += `
                <tr id="sal_${esc(rowId)}">
                    <td class="font-bold text-navy text-center" data-field="empName">${esc(empName)}</td>
                    <td class="text-center font-bold" data-field="empRole">${esc(empRole)}</td>
                    <td class="editable-cell eng-num text-center text-blue-700 font-bold bg-blue-50/50" contenteditable="${!isPaid}" data-field="basic">${formatMoney(basicSal)}</td>
                    
                    <td class="${!isPaid ? 'cursor-pointer hover:bg-emerald-100' : ''} eng-num text-center text-emerald-600 font-bold transition" ${!isPaid ? `onclick="window.addEmpTransaction(${esc(JSON.stringify(String(rowId)))}, ${esc(JSON.stringify(String(userDoc.id)))}, 'bonus', ${esc(JSON.stringify(String(empName)))}, ${esc(JSON.stringify(String(mStr)))})"` : ''} data-field="bonus" title="اضغط لإضافة مكافأة">${formatMoney(bonus)}</td>
                    <td class="text-center text-xs" data-field="bonusReason">${esc(bonusReason)}</td>
                    
                    <td class="${!isPaid ? 'cursor-pointer hover:bg-red-100' : ''} eng-num text-center text-red-600 font-bold transition" ${!isPaid ? `onclick="window.addEmpTransaction(${esc(JSON.stringify(String(rowId)))}, ${esc(JSON.stringify(String(userDoc.id)))}, 'deduct', ${esc(JSON.stringify(String(empName)))}, ${esc(JSON.stringify(String(mStr)))})"` : ''} data-field="deduct" title="اضغط لإضافة سلفة/خصم">${formatMoney(deduct)}</td>
                    <td class="text-center text-xs" data-field="deductReason">${esc(deductReason)}</td>
                    
                    <td class="eng-num text-center font-black text-purple-700" data-field="net">${formatMoney(net)}</td>
                    <td class="text-center">${statusHtml}</td>
                    <td class="eng-num text-center text-slate-500">${esc(paidDate)}</td>
                    <td class="no-print text-center">
                        ${!isPaid ? `<button onclick="window.saveSalary(${esc(JSON.stringify(String(rowId)))}, ${esc(JSON.stringify(String(userDoc.id)))}, ${esc(JSON.stringify(String(mStr)))})" class="bg-blue-600 text-white px-3 py-1 rounded text-xs font-bold hover:bg-blue-700 transition" title="حفظ الأساسي">حفظ </button>
                                     <button onclick="window.paySalary(${esc(JSON.stringify(String(rowId)))}, ${esc(JSON.stringify(String(userDoc.id)))})" class="bg-emerald-600 text-white px-3 py-1 rounded text-xs font-bold ml-1 hover:bg-emerald-700 transition">صرف </button>` 
                                  : `<div class="flex flex-col items-center justify-center gap-1">
                                        <span class="text-green-600 font-bold">تم</span>
                                        <button onclick="window.undoSalaryPayment(${esc(JSON.stringify(String(rowId)))}, ${esc(JSON.stringify(String(userDoc.id)))})" class="text-red-500 hover:text-red-700 underline text-[9px] transition font-bold">إلغاء الصرف</button>
</div>`}
</td>
                </tr>`;
            });
        });

        if(tbody) tbody.innerHTML = html || `<tr><td colspan="11" class="py-10 text-center text-slate-500">لا يوجد موظفين أو سجلات لهذه الفترة</td></tr>`;
        
        if(tfoot) {
            tfoot.innerHTML = `
            <tr>
                <td colspan="2" style="text-align: left; font-size: 14px; font-weight: 900;">الإجمالي للفترة</td>
                <td class="eng-num text-blue-800 text-center" style="font-size: 14px; font-weight: 900;">${formatMoney(tBasic)}</td>
                <td class="eng-num text-emerald-800 text-center" style="font-size: 14px; font-weight: 900;">${formatMoney(tBonus)}</td>
                <td></td>
                <td class="eng-num text-red-800 text-center" style="font-size: 14px; font-weight: 900;">${formatMoney(tDeduct)}</td>
                <td></td>
                <td class="eng-num text-purple-800 text-center" style="font-size: 14px; font-weight: 900;">${formatMoney(tNet)}</td>
                <td colspan="3" class="no-print"></td>
            </tr>`;
        }
        finCaptureFoot('sal'); finApplyNameFilter('sal'); finFillNameList('sal');
    } catch(e) { console.error(e); }
};

window.openBeautifulPrompt = (title, desc, isDeduct) => {
    return new Promise((resolve) => {
        document.getElementById('bpTitle').innerText = title;
        document.getElementById('bpDesc').innerText = desc;
        document.getElementById('bpAmount').value = '';
        document.getElementById('bpReason').value = '';
        document.getElementById('bpDate').value = new Date().toISOString().split('T')[0];

        const chkContainer = document.getElementById('bpAdvanceCheckContainer');
        if (isDeduct) {
            chkContainer.classList.remove('hidden');
            chkContainer.classList.add('flex');
            document.getElementById('bpIsAdvance').checked = true;
        } else {
            chkContainer.classList.remove('flex');
            chkContainer.classList.add('hidden');
        }

        const modal = document.getElementById('beautifulPrompt');
        const modalBox = modal.querySelector('.bg-white') || modal.children[0]; 

        //  حقن زرار الإلغاء بالقوة داخل المربع الأبيض
        let existingUndo = document.getElementById('bpUndoBtn');
        if(existingUndo) existingUndo.remove();
        
        let undoBtn = document.createElement('button');
        undoBtn.id = 'bpUndoBtn';
        undoBtn.innerHTML = 'إلغاء الخصم وتصفير القيمة ';
        undoBtn.className = 'w-full mt-3 bg-red-50 border-2 border-red-200 text-red-600 py-2 rounded-lg text-sm font-black hover:bg-red-100 transition';
        undoBtn.onclick = () => {
            modal.classList.add('hidden'); modal.classList.remove('flex');
            resolve({ action: 'undo' });
        };
        modalBox.appendChild(undoBtn);

        modal.classList.remove('hidden');
        modal.classList.add('flex');

        window.bpResolve = (isConfirmed) => {
            modal.classList.add('hidden');
            modal.classList.remove('flex');
            if (isConfirmed) {
                const amt = document.getElementById('bpAmount').value;
                if(isNaN(amt) || amt.trim() === '') { alert("برجاء إدخال مبلغ صحيح!"); resolve(null); return; }
                
                resolve({
                    action: 'save',
                    amount: unformatMoney(amt),
                    reason: document.getElementById('bpReason').value.trim(),
                    date: document.getElementById('bpDate').value,
                    isAdvance: document.getElementById('bpIsAdvance').checked
                });
            } else {
                resolve(null);
            }
        };
    });
};
//  دالة إضافة سلفة متكررة وتسميعها في الخزينة بالبوب أب الجديد (تدعم الاسترداد في المدين)
window.addEmpTransaction = async (rowId, userId, type, empName, monthStr) => {
    let isDeduct = type === 'deduct';
    let title = isDeduct ? 'إضافة سلفة أو خصم' : 'إضافة مكافأة أو بدل';
    let desc = `إضافة معاملة جديدة للموظف: ${empName}`;

   let result = await window.openBeautifulPrompt(title, desc, isDeduct);
    if (!result) return;

    try {
        let currentMonth = monthStr || getCurrentMonthString();
        let salData = { userId, empName, month: currentMonth };
        
        if (!rowId.startsWith('new_')) {
            let snap = await getDocs(query(collection(db, 'finance_salaries'), where('__name__', '==', rowId)));
            if(!snap.empty) salData = snap.docs[0].data();
        }

        //  لو المحاسب داس على زرار "إلغاء الخصم"
        if (result.action === 'undo') {
            if(!confirm(`هل أنت متأكد من تصفير وإلغاء هذه القيمة لـ ${empName}؟`)) return;
            salData[type] = 0;
            salData[type + 'Reason'] = '';
            
            if (!rowId.startsWith('new_')) {
                await updateDoc(doc(db, 'finance_salaries', rowId), salData);
            }
            alert('تم مسح القيمة بنجاح!');
            window.loadSalariesReport();
            return;
        }

        let { amount, reason, date, isAdvance } = result;
        //  شلنا سطر الإيرور بتاع "المبلغ غير صحيح" عشان يقبل الصفر والسالب عادي جداً
        
        if (!rowId.startsWith('new_')) {
            let snap = await getDocs(query(collection(db, 'finance_salaries'), where('__name__', '==', rowId)));
            if(!snap.empty) salData = snap.docs[0].data();
        }

        // بيجمع القيمة على القديم عشان الرصيد الكلي يفضل صح
        salData[type] = (Number(salData[type]) || 0) + amount; 
        
        //  كتابة آخر سبب فقط
        let actionWord = amount < 0 ? (isDeduct ? 'استرداد سلفة' : 'إلغاء مكافأة') : (isDeduct ? 'سلفة' : 'مكافأة');
        let finalReason = reason || `${actionWord} بتاريخ ${date}`;
        salData[type + 'Reason'] = finalReason;

        if (!rowId.startsWith('new_')) {
            await updateDoc(doc(db, 'finance_salaries', rowId), salData);
        } else {
            await addDoc(collection(db, 'finance_salaries'), { ...salData, isPaid: false });
        }

        // التسميع المالي في الخزنة
        if (isDeduct && isAdvance) {
            //  لو المبلغ سالب (يعني إرجاع سلفة)، نعكس القيد ونخليه إيراد (مدين)
            let transType = 'expense';
            let transAmount = amount;
            let debitM = 'سلف عاملين', debitS = empName;
            let creditM = 'الخزينة', creditS = 'خزينة الرئيسية';
            let descText = `سلفة نقدية للموظف ${empName}`;

            if (amount < 0) {
                transType = 'income'; // يتحول لإيراد عشان يظهر في المدين
                transAmount = Math.abs(amount); // نخليه موجب
                debitM = 'الخزينة'; debitS = 'خزينة الرئيسية'; // الفلوس دخلت الخزنة
                creditM = 'سلف عاملين'; creditS = empName; // الفلوس خرجت من حساب السلف
                descText = `استرداد سلفة من الموظف ${empName}`;
            }

            await addDoc(collection(db, 'finance_transactions'), {
                type: transType, amount: transAmount,
                debitMain: debitM, debitSub: debitS,
                creditMain: creditM, creditSub: creditS,
                desc: descText, paymentMethod: 'نقدي', note: finalReason,
                date: date || new Date().toISOString().split('T')[0], time: serverTimestamp()
            });
            if(typeof loadTreasuryReport === 'function') loadTreasuryReport();
        }
        
        // التسميع في بروفايل الانفنتوري للموظف
        try {
            const { getDoc } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
            const userRef = doc(db, 'users', userId);
            const uDoc = await getDoc(userRef);
            if (uDoc.exists()) {
                let userRecords = uDoc.data().records || [];
                //  لو بنرجع سلفة، هنسجلها كـ "مكافأة" وهمية في البروفايل عشان تتخصم من توتال خصوماته
                let profileType = isDeduct ? 'خصم' : 'مكافأة';
                
                userRecords.push({
                    type: profileType,
                    amount: amount,
                    note: finalReason,
                    date: date || new Date().toISOString().split('T')[0],
                    addedBy: 'الإدارة المالية'
                });
                await updateDoc(userRef, { records: userRecords });
            }
        } catch(err) {}

        alert(`تم العملية بنجاح وتحديث الصافي!`);
        window.loadSalariesReport();
    } catch(e) { alert('حدث خطأ أثناء الإضافة!'); }
};

//  دالة حفظ المرتب (محدثة لتدعم استرداد السلفة في المدين وإزالتها من البروفايل)
window.saveSalary = async (rowId, userId, monthStr) => {
    let tr = document.getElementById(`sal_${rowId}`);
    let empName = tr.querySelector('[data-field="empName"]').innerText.trim();
    let empRole = tr.querySelector('[data-field="empRole"]').innerText.trim();
    let basic = unformatMoney(tr.querySelector('[data-field="basic"]').innerText);
    let bonus = unformatMoney(tr.querySelector('[data-field="bonus"]').innerText);
    let bonusReason = tr.querySelector('[data-field="bonusReason"]').innerText.trim();
    let deduct = unformatMoney(tr.querySelector('[data-field="deduct"]').innerText);
    let deductReason = tr.querySelector('[data-field="deductReason"]').innerText.trim();
    
    let selectedMonth = monthStr || getCurrentMonthString();
    let data = { userId, empName, empRole, basic, bonus, bonusReason, deduct, deductReason, month: selectedMonth };

    try {
        try { await updateDoc(doc(db, 'users', userId), { basicSalary: basic }); } catch(err) {}
        
        let oldDeduct = 0;
        if(!rowId.startsWith('new_')) {
            const oldDocSnap = await getDocs(query(collection(db, 'finance_salaries'), where('__name__', '==', rowId)));
            if(!oldDocSnap.empty) oldDeduct = Number(oldDocSnap.docs[0].data().deduct) || 0;
        }

        if(rowId.startsWith('new_')) {
            await addDoc(collection(db, 'finance_salaries'), { ...data, isPaid: false });
        } else {
            await updateDoc(doc(db, 'finance_salaries', rowId), data);
        }

        // 1. في حالة زيادة الخصم (سلفة أو جزاء جديد)
        if (deduct > oldDeduct) {
            let diff = deduct - oldDeduct;
            let response = await window.openBeautifulPrompt("تأكيد السلفة", `المبلغ المخصوم زاد بقيمة ${formatMoney(diff)} ج.م. هل هذه سلفة نقدية؟`, true);
            
            if (response && response.isAdvance) {
                let today = response.date || new Date().toISOString().split('T')[0];
                await addDoc(collection(db, 'finance_transactions'), {
                    type: 'expense', amount: diff,
                    debitMain: 'سلف عاملين', debitSub: empName,
                    creditMain: 'الخزينة', creditSub: 'خزينة الرئيسية',
                    desc: `سلفة نقدية للموظف ${empName}`, paymentMethod: 'نقدي', note: response.reason || deductReason || `سلفة مسجلة من شيت المرتبات`,
                    date: today, time: serverTimestamp()
                });
                loadTreasuryReport(); 
                alert('تم الحفظ وسحب مبلغ الـ ' + formatMoney(diff) + ' من الخزينة بتاريخ ' + today);
            } else if (response) {
                alert('تم حفظ الخصم بنجاح (بدون التأثير على الخزينة).');
            }
            
            // إضافة الخصم للبروفايل
            try {
                const { getDoc } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
                const userRef = doc(db, 'users', userId);
                const uDoc = await getDoc(userRef);
                if (uDoc.exists()) {
                    let userRecords = uDoc.data().records || [];
                    userRecords.push({
                        type: 'خصم', amount: diff,
                        note: response ? response.reason : (deductReason || 'خصم/جزاء'),
                        date: (response && response.date) || new Date().toISOString().split('T')[0],
                        addedBy: 'الإدارة المالية'
                    });
                    await updateDoc(userRef, { records: userRecords });
                }
            } catch(err) {}
            
        } 
        // 2.  في حالة إرجاع/حذف خصم (المحاسب قلل مبلغ الخصم من الجدول نفسه)
        else if (deduct < oldDeduct) {
            let diff = oldDeduct - deduct; // ده المبلغ اللي الموظف رجعه
            
            let response = await window.openBeautifulPrompt("تأكيد استرداد سلفة", `تم تقليل الخصم بقيمة ${formatMoney(diff)} ج.م. هل قام الموظف برد هذا المبلغ للخزينة نقداً؟`, true);
            
            if (response && response.isAdvance) {
                let today = response.date || new Date().toISOString().split('T')[0];
                //  نرمي القيد في المدين (إيراد) لأن الفلوس رجعت الخزنة
                await addDoc(collection(db, 'finance_transactions'), {
                    type: 'income', amount: diff,
                    debitMain: 'الخزينة', debitSub: 'خزينة الرئيسية',
                    creditMain: 'سلف عاملين', creditSub: empName,
                    desc: `استرداد سلفة من الموظف ${empName}`, paymentMethod: 'نقدي', note: response.reason || deductReason || `إرجاع سلفة من شيت المرتبات`,
                    date: today, time: serverTimestamp()
                });
                loadTreasuryReport(); 
                alert('تم الحفظ وإيداع مبلغ الـ ' + formatMoney(diff) + ' في الخزينة (بالمدين) بتاريخ ' + today);
            } else if (response) {
                alert('تم تقليل الخصم بنجاح (بدون التأثير على الخزينة).');
            }

            // مسح الخصم من بروفايل الموظف
            try {
                const { getDoc } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
                const userRef = doc(db, 'users', userId);
                const uDoc = await getDoc(userRef);
                
                if (uDoc.exists()) {
                    let userRecords = uDoc.data().records || [];
                    
                    let foundIndex = -1;
                    for (let i = userRecords.length - 1; i >= 0; i--) {
                        if (userRecords[i].type === 'خصم' && Number(userRecords[i].amount) === diff) {
                            foundIndex = i; break;
                        }
                    }
                    if (foundIndex === -1) {
                        for (let i = userRecords.length - 1; i >= 0; i--) {
                            if (userRecords[i].type === 'خصم') { foundIndex = i; break; }
                        }
                    }
                    
                    if (foundIndex > -1) {
                        userRecords.splice(foundIndex, 1);
                        await updateDoc(userRef, { records: userRecords });
                    }
                }
            } catch(err) {}
        } 
        else {
            alert('تم الحفظ بنجاح!');
        }

        window.loadSalariesReport(); 
    } catch(e) { 
        console.error(e);
        alert('حدث خطأ في الحفظ!'); 
    }
};

//  دالة إلغاء صرف الراتب (تمسح أوتوماتيك من الخزنة وبروفايل الموظف)
window.undoSalaryPayment = async (rowId, userId) => {
    let tr = document.getElementById(`sal_${rowId}`);
    let empName = tr.querySelector('[data-field="empName"]').innerText.trim();
    let net = unformatMoney(tr.cells[7].innerText); // خانة الصافي

    if(!confirm(`هل أنت متأكد من إلغاء صرف راتب (${empName})؟\n\nسيتم إرجاع الراتب لحالة "لم يصرف" وسيتم مسحه تلقائياً من (الخزينة) ومن (بروفايل الموظف).`)) return;

    try {
        const { doc, getDoc, updateDoc, collection, query, where, getDocs, deleteDoc } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
        
        // 1. إرجاع حالة الراتب في الداتابيز لـ "لم يصرف"
        await updateDoc(doc(db, 'finance_salaries', rowId), { 
            isPaid: false, 
            paidDate: '' 
        });

        // 2. مسح القيد من بروفايل الموظف (الواجهة الرئيسية)
        if (userId) {
            const userRef = doc(db, 'users', userId);
            const uDoc = await getDoc(userRef);
            if (uDoc.exists()) {
                let userRecords = uDoc.data().records || [];
                // البحث عن سجل صرف الراتب ومسحه
                let foundIndex = -1;
                for (let i = userRecords.length - 1; i >= 0; i--) {
                    if (userRecords[i].type === 'راتب شهري') {
                        foundIndex = i; break;
                    }
                }
                if (foundIndex > -1) {
                    userRecords.splice(foundIndex, 1);
                    await updateDoc(userRef, { records: userRecords });
                }
            }
        }

        // 3. مسح قيد الخزينة أوتوماتيك
        const transQ = query(collection(db, 'finance_transactions'),
            where('type', '==', 'expense'),
            where('debitMain', '==', 'المرتبات والأجور'),
            where('debitSub', '==', empName)
        );
        const transSnap = await getDocs(transQ);
        
        if (!transSnap.empty) {
            // هنجيب كل قيود المرتبات للموظف ده، ونمسح الأحدث اللي بيطابق نفس مبلغ الصافي
            let docsToDelete = transSnap.docs.filter(d => Number(d.data().amount) === net);
            docsToDelete.sort((a,b) => (b.data().time?.toMillis() || 0) - (a.data().time?.toMillis() || 0));
            
            if (docsToDelete.length > 0) {
                await deleteDoc(doc(db, 'finance_transactions', docsToDelete[0].id));
            } else {
                // لو ملقاش نفس المبلغ بالظبط، بيمسح أحدث قيد مرتب نزل للموظف ده
                let allDocs = transSnap.docs.sort((a,b) => (b.data().time?.toMillis() || 0) - (a.data().time?.toMillis() || 0));
                await deleteDoc(doc(db, 'finance_transactions', allDocs[0].id));
            }
        }

        alert("تم إلغاء الصرف بنجاح، وتم تنظيف الخزينة وبروفايل الموظف أوتوماتيكياً.");
        window.loadSalariesReport(); 
        if(typeof loadTreasuryReport === 'function') loadTreasuryReport();

    } catch(e) {
        console.error(e);
        alert("حدث خطأ أثناء الإلغاء!");
    }
};

window.paySalary = async (rowId, userId) => {
    let tr = document.getElementById(`sal_${rowId}`);
    let empName = tr.querySelector('[data-field="empName"]').innerText.trim();
    let net = unformatMoney(tr.cells[7].innerText); 

    if(net <= 0) return alert('الصافي صفر أو أقل!');
    if(rowId.startsWith('new_')) return alert('يرجى الحفظ أولاً قبل الصرف!');
    if(!confirm(`تأكيد صرف مبلغ ${formatMoney(net)} للموظف ${empName}؟\n(المبلغ هيتخصم من الخزينة تلقائياً كمرتبات)`)) return;

    if (!window._paySalBusy) window._paySalBusy = new Set();
    if (window._paySalBusy.has(rowId)) return;
    window._paySalBusy.add(rowId);
    let salPaidCommitted = false;
    try {
        let today = new Date().toISOString().split('T')[0];
        // salary paid flag + treasury expense in ONE batch (same 2 writes, no extra reads)
        const { writeBatch } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
        const payBatch = writeBatch(db);
        payBatch.update(doc(db, 'finance_salaries', rowId), { isPaid: true, paidDate: today });
        payBatch.set(doc(collection(db, 'finance_transactions')), {
            type: 'expense', amount: net,
            debitMain: 'المرتبات والأجور', debitSub: empName,
            creditMain: 'الخزينة', creditSub: 'خزينة الرئيسية',
            desc: `صرف راتب الموظف ${empName}`, paymentMethod: 'نقدي', note: `تم الصرف آلياً من شيت المرتبات`,
            date: today, time: serverTimestamp()
        });
        await payBatch.commit();

        salPaidCommitted = true;
        let salProfileOk = false;
        //  التسميع المباشر في بروفايل الموظف (السيلز)
        try {
            const { getDoc } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
            const userRef = doc(db, 'users', userId);
            const uDoc = await getDoc(userRef);
            if (uDoc.exists()) {
                let userRecords = uDoc.data().records || [];
                let monthFilterEl = document.getElementById('salariesMonthFilter');
                let monthStr = monthFilterEl ? monthFilterEl.value : '';
                
                userRecords.push({
                    type: 'راتب شهري',
                    amount: net,
                    note: `تم صرف صافي الراتب ${monthStr ? 'لشهر ' + monthStr : ''}`,
                    date: today,
                    addedBy: 'الإدارة المالية'
                });
                await updateDoc(userRef, { records: userRecords });
                salProfileOk = true;
            }
        } catch(err) { console.error("خطأ في التسميع في البروفايل:", err); }

        logAudit('صرف راتب 👥', `صرف ${net} لـ ${empName}`);
        window.loadSalariesReport();
        loadTreasuryReport();
        if (salProfileOk) alert('تم صرف المرتب وتسجيله في الخزينة.');
        else alert('تم صرف المرتب وتسجيله في الخزينة، ولا تصرفه مرة أخرى.\nلكن لم يُسجل في بروفايل الموظف.');
    } catch(e) {
        console.error(e);
        if (salPaidCommitted) alert('تم صرف المرتب وتسجيله في الخزينة بالفعل، ولا تصرفه مرة أخرى. حدث خطأ بعد الصرف أثناء تحديث الشاشة. حدّث الصفحة قبل أي إجراء آخر.');
        else alert('حدث خطأ أثناء صرف المرتب! لم يتم تسجيل أي شيء.');
    }
    finally { if (!salPaidCommitted) window._paySalBusy.delete(rowId); } // after a committed payout the row stays locked until the page is reloaded
};

document.addEventListener('input', function(e) {
    if (e.target.isContentEditable && e.target.hasAttribute('data-field')) {
        let field = e.target.getAttribute('data-field');
        let numericFields = ['debit', 'credit', 'downPayment', 'price', 'commAmt', 'basic', 'bonus', 'deduct'];
        
        if (numericFields.includes(field)) {
            let rawVal = e.target.innerText.replace(/[^0-9]/g, ''); 
            if (rawVal) {
                let formatted = new Intl.NumberFormat('en-US').format(rawVal);
                if (e.target.innerText !== formatted) {
                    e.target.innerText = formatted;
                    let range = document.createRange();
                    let sel = window.getSelection();
                    range.selectNodeContents(e.target);
                    range.collapse(false);
                    sel.removeAllRanges();
                    sel.addRange(range);
                }
            }
        }
    }
});


// ====== توجيه زيادة التحصيل: لو العميل دفع أكتر من المستحق ======
const finRound2 = (x) => Math.round((Number(x) || 0) * 100) / 100;
// تاريخ اليوم بالتوقيت المحلي (finance_books بيعرّف todayStr في نفس الصفحة)
const finTodayStr = () => {
    try { if (typeof todayStr === 'function') return todayStr(); } catch (e) {}
    const d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
};
function finSurplusModes() {
    const modes = [];
    if (finHas('canManageCollectionSurplus')) { modes.push('next', 'num', 'last'); }
    if (finHas('canHoldCustomerCredit')) { modes.push('credit'); }
    return modes;
}
// بتسأل الزيادة تروح فين، وبترجع { mode, targetNum } أو null لو اتلغت
async function finAskSurplusDestination(prop, selectedIndexes, surplus) {
    const modes = finSurplusModes();
    if (!modes.length) { alert('المبلغ المستلم أكبر من المستحق بـ ' + formatMoney(surplus) + ' ج، ومفيش عندك صلاحية توجيه الزيادة. راجع المسؤول المالي.'); return null; }
    const sched = prop.installmentsSchedule || [];
    const taken = new Set(selectedIndexes.map(Number));
    const unpaidNums = sched.map((x, i) => ({ x: x, i: i })).filter(o => !o.x.paid && !taken.has(o.i)).map(o => o.x.num);
    const lines = []; const map = {}; let n = 1;
    if (modes.indexOf('next') >= 0) { map[n] = { mode: 'next' }; lines.push(n + ') القسط اللي بعده بالترتيب'); n++; }
    if (modes.indexOf('num') >= 0) { map[n] = { mode: 'num' }; lines.push(n + ') قسط معين (' + (unpaidNums.length ? 'المتاح: ' + unpaidNums.join(', ') : 'مفيش أقساط فاضلة') + ')'); n++; }
    if (modes.indexOf('last') >= 0) { map[n] = { mode: 'last' }; lines.push(n + ') آخر قسط'); n++; }
    if (modes.indexOf('credit') >= 0) { map[n] = { mode: 'credit' }; lines.push(n + ') تفضل رصيد للعميل'); n++; }
    const def = modes.indexOf('next') >= 0 ? '1' : String(Object.keys(map).find(k => map[k].mode === 'credit'));
    const ans = window.prompt('الزيادة ' + formatMoney(surplus) + ' ج تروح فين؟\n' + lines.join('\n'), def);
    if (ans === null) return null;
    const pick = map[String(ans).trim()] || map[def];
    if (!pick) return null;
    if (pick.mode === 'num') {
        if (!unpaidNums.length) { alert('مفيش أقساط غير محصلة تتحول عليها الزيادة.'); return null; }
        const numStr = window.prompt('اكتب رقم القسط اللي الزيادة تتحول عليه (' + unpaidNums.join(', ') + '):', String(unpaidNums[0]));
        if (numStr === null) return null;
        const target = unpaidNums.find(x => String(x) === String(numStr).trim());
        if (!target) { alert('رقم القسط مش موجود أو محصل بالفعل.'); return null; }
        return { mode: 'num', targetNum: target };
    }
    return { mode: pick.mode };
}
// يزامن علامة paid في مجموعة installments مع جدول الوحدة داخل نفس الـbatch (كتابة واحدة ذرية). بيكتب بس الأقساط اللي اتغيرت.
function finInstFlagSync(batch, docFn, dbRef, propId, oldS, newS) {
    (Array.isArray(newS) ? newS : []).forEach(n => {
        const o = (Array.isArray(oldS) ? oldS : []).find(x => String(x.num) === String(n.num));
        if (o && !!o.paid !== !!n.paid) {
            batch.set(docFn(dbRef, 'installments', propId + '_inst_' + n.num), n.paid ? { paid: true, paidDate: n.paidDate || '' } : { paid: false, paidDate: '' }, { merge: true });
        }
    });
}
// بتحط الزيادة على الجدول: بتقلل مبلغ الأقساط الجاية أو بتعلم اللي اتغطي بالكامل كمدفوع
function finApplySurplus(schedule, startIdx, cashNum, surplus, plan) {
    let left = finRound2(surplus);
    const alloc = []; const order = [];
    const paidDate = (schedule[startIdx] && schedule[startIdx].paidDate) || finTodayStr();
    if (plan.mode === 'num') {
        const i = schedule.findIndex((x, k) => k !== startIdx && !x.paid && String(x.num) === String(plan.targetNum));
        if (i >= 0) order.push(i);
    } else if (plan.mode === 'last') {
        for (let i = schedule.length - 1; i >= 0; i--) { if (i !== startIdx && !schedule[i].paid) order.push(i); }
    } else {
        for (let i = startIdx + 1; i < schedule.length; i++) { if (!schedule[i].paid) order.push(i); }
    }
    for (let k = 0; k < order.length; k++) {
        if (left <= 0.005) break;
        const i = order[k];
        const amt = finRound2(schedule[i].amount);
        if (amt <= 0) continue;
        if (left >= amt - 0.005) {
            schedule[i].paid = true;
            schedule[i].paidDate = paidDate;
            schedule[i].actualPaidAmount = 0;
            schedule[i].settledBySurplus = { fromNum: cashNum, amount: amt };
            alloc.push({ num: schedule[i].num, amount: amt, mode: 'full' });
            left = finRound2(left - amt);
        } else {
            schedule[i].amount = finRound2(amt - left);
            alloc.push({ num: schedule[i].num, amount: left, mode: 'partial' });
            left = 0;
        }
    }
    return { alloc: alloc, leftover: left };
}

// تم الإبقاء على النسخة المحدثة من دوال تحصيل الأقساط بالأسفل فقط

window.markInstallmentPaid = async (propId, idx) => {
    if (!window._instBusy) window._instBusy = new Set();
    if (!window._instStale) window._instStale = new Map(); // propId -> installment indexes collected, awaiting a verified refresh
    if (window._instBusy.has(propId)) return alert('جاري تنفيذ عملية تحصيل على هذه الوحدة، انتظر انتهاءها.');
    if (window._instStale.has(propId)) return alert('تم تحصيل قسط على هذه الوحدة. أعد فتح جدول الأقساط لتحديث البيانات قبل أي تحصيل آخر.');
    window._instBusy.add(propId);
    let instCommitted = false;
    try {
        const { doc, getDoc, updateDoc, writeBatch } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
        const propRef = doc(db, 'properties', propId);
        const propSnap = await getDoc(propRef);
        if(!propSnap.exists()) return;
        const prop = propSnap.data();
        
        const inst = prop.installmentsSchedule[idx];
        const originalAmount = Number(inst.amount) || 0;
        const instNum = inst.num;
        if (inst.paid) return alert('هذا القسط محصل بالفعل. حدّث الشاشة.');
        
        // هنا المحاسب بيعمل "تحصيل" ويدخل نسبة خصم لو العميل سدد بدري
        let response = await window.openBeautifulPrompt("تحصيل قسط وخصم تعجيل", `القسط المستحق: ${formatMoney(originalAmount)} ج.م\n\n- أدخل قيمة الخصم كنسبة مئوية أو مبلغ ثابت لو العميل دفع بدري.\n- لو مفيش خصم، اترك الخانة 0.`, true);
        
        if (!response || response.action === 'undo') return; 

        let customDiscount = Number(response.amount) || 0;
        if (customDiscount < 0 || customDiscount >= originalAmount) return alert("مبلغ الخصم غير منطقي!");

        let collectedAmount = originalAmount - customDiscount;
        let todayDateStr = response.date || finTodayStr();

        let _pmIn = window.prompt('طريقة الدفع (اكتب: نقدي أو تحويل بنكي)', 'نقدي');
        if (_pmIn === null) return;
        const _payMethod = /تحويل|بنك|بنكي/.test(_pmIn) ? 'تحويل بنكي' : 'نقدي';
        let updatedSchedule = prop.installmentsSchedule.map(x => ({ ...x }));
        updatedSchedule[idx].paid = true;
        updatedSchedule[idx].paidDate = todayDateStr;
        updatedSchedule[idx].paymentMethod = _payMethod;
        updatedSchedule[idx].actualPaidAmount = collectedAmount; 
        updatedSchedule[idx].discountGiven = customDiscount;

        let noteText = `تحصيل قسط رقم ${instNum} للوحدة ${prop.code} (العميل: ${prop.buyerName})`;
        if (customDiscount > 0) {
            noteText += ` | خصم تعجيل سداد: ${formatMoney(customDiscount)} ج`;
        }

        // schedule update + treasury income in ONE batch (same 2 writes, no extra reads)
        const collBatch = writeBatch(db);
        collBatch.update(propRef, { installmentsSchedule: updatedSchedule });
        collBatch.set(doc(collection(db, 'finance_transactions')), {
            type: 'income',
            amount: collectedAmount, 
            debitMain: 'الخزينة', debitSub: 'خزينة الرئيسية',
            creditMain: 'العملاء', creditSub: prop.buyerName || 'غير مسجل',
            desc: `تحصيل قسط`, paymentMethod: _payMethod, note: response.reason || noteText,
            date: todayDateStr, time: serverTimestamp(), addedBy: window.currentAgentName || 'الإدارة المالية'
        });
        invalidatePropsMemo();
        finInstFlagSync(collBatch, doc, db, propId, prop.installmentsSchedule, updatedSchedule);
        await collBatch.commit();
        invalidatePropsMemo();
        instCommitted = true;
        window._instStale.set(propId, [idx]);

        alert(`تم التحصيل بنجاح!\nالمبلغ المودع بالخزينة: ${formatMoney(collectedAmount)} ج\nالخصم الممنوح للعميل: ${formatMoney(customDiscount)} ج`);
        
        await window.openInstallmentsSheet(propId); 
        window.loadInstallmentsReport();
        if(typeof loadTreasuryReport === 'function') loadTreasuryReport();

    } catch (error) {
        if (instCommitted) alert('تم تحصيل القسط وتسجيله في الخزينة بالفعل، ولا تحصله مرة أخرى. حدث خطأ بعد التحصيل أثناء تحديث الشاشة. حدّث الصفحة قبل أي إجراء آخر.');
        else alert("حدث خطأ مالي: " + error.message);
    } finally { window._instBusy.delete(propId); } // stays in _instStale (blocked) after a commit until a verified refresh
};

// ==========================================
//  5. تقرير ومتابعة الأقساط وتحصيلها
// ==========================================
window.loadInstallmentsReport = async () => {
    const tbody = document.getElementById('financeInstallmentsTableBody');
    if(!tbody) return;
    tbody.innerHTML = `<tr><td colspan="9" class="py-10 text-center text-slate-500 font-bold text-lg animate-pulse">جاري سحب بيانات الأقساط... </td></tr>`;

    try {
        let monthFilter = document.getElementById('instMonthFilter') ? document.getElementById('instMonthFilter').value : '';
        // فلاتر على البيانات المحملة أصلاً: شهر الاستحقاق / شهر التحصيل / الحالة (بدون أي قراءة إضافية)
        const _dueM = document.getElementById('instDueFilter') ? document.getElementById('instDueFilter').value : '';
        const _collM = document.getElementById('instCollFilter') ? document.getElementById('instCollFilter').value : '';
        const _statF = document.getElementById('instStatusFilter') ? document.getElementById('instStatusFilter').value : 'all';
        const _filtersOn = !!(_dueM || _collM || (_statF && _statF !== 'all'));
        const _filterLabel = [_dueM ? ('استحقاق ' + _dueM) : '', _collM ? ('تحصيل ' + _collM) : '', (_statF === 'due' ? 'مستحق' : (_statF === 'paid' ? 'محصّل' : ''))].filter(Boolean).join(' + ');
        if(document.getElementById('instTableTitle')) {
            document.getElementById('instTableTitle').innerText = (monthFilter ? `سجل الأقساط والمطالبات (لتعاقدات شهر ${monthFilter})` : `سجل الأقساط والمطالبات الشامل`) + (_filterLabel ? ` — فلتر: ${_filterLabel}` : '');
        }

        const soldOrReserved = Array.isArray(window.dataStore)
            ? window.dataStore.filter(p => p.status === 'تم البيع' || p.status === 'تم الحجز')
            : [];

        let data = soldOrReserved.length > 0 ? soldOrReserved.slice() : [];
        if (data.length === 0) {
            const snap = await readSoldReservedProps(['تم البيع', 'تم الحجز']);
            data = snap.docs.map(d => ({ id: d.id, ...d.data() }));
            window.dataStore = Array.isArray(window.dataStore) ? [...window.dataStore, ...data.filter(item => !window.dataStore.some(existing => existing.id === item.id))] : data;
        }
        
        data = data.filter(finHasSaleData); // إخفاء المباع قديماً بدون بيانات من سجل الأقساط والمطالبات
        // تطبيق الفلتر بالشهر
        if (monthFilter) {
            data = data.filter(p => {
                let d = p.contractDate || p.statusDate || '';
                return d.startsWith(monthFilter);
            });
        }

        data.sort((a, b) => new Date(b.statusDate || 0) - new Date(a.statusDate || 0));

        let html = '';
        data.forEach(p => {
            const _sched = Array.isArray(p.installmentsSchedule) ? p.installmentsSchedule : [];
            const _matched = _filtersOn ? _sched.filter(inst => {
                if (_dueM && String(inst.date || '').slice(0, 7) !== _dueM) return false;
                if (_collM && String(inst.paidDate || '').slice(0, 7) !== _collM) return false;
                if (_statF === 'paid' && !inst.paid) return false;
                if (_statF === 'due' && inst.paid) return false;
                return true;
            }) : _sched;
            if (_filtersOn && _matched.length === 0) return;
            let downPayment = Number(p.downPaymentReceived) || 0;
            let price = Number(p.priceAtSale) || Number(p.price) || 0;
            if (price === 0 && typeof p.price === 'string') price = Number(p.price.replace(/[^0-9\.]+/g, "")) || 0;

            let paidInstTotal = 0, unpaidInstTotal = 0, schedTotal = 0;
            if(p.installmentsSchedule) {
                p.installmentsSchedule.forEach(i => {
                    const a = Number(i.amount) || 0;
                    schedTotal += a;
                    if (i.paid) paidInstTotal += Number(i.actualPaidAmount !== undefined && i.actualPaidAmount !== null && i.actualPaidAmount !== '' ? i.actualPaidAmount : i.amount);
                    else unpaidInstTotal += a;
                });
            }
            // المتبقي = الأقساط المستحقة + أي جزء من السعر مش مجدول − رصيد العميل غير الموزع
            const _gap = Math.max(0, price - downPayment - schedTotal);
            const _credit = Number(p.customerCredit) || 0;
            let remaining = unpaidInstTotal + _gap - _credit;
            if(remaining < 0) remaining = 0;

            if (_filtersOn) {
                _matched.forEach(inst => {
                    const _stTxt = inst.paid ? 'محصّل' : 'مستحق';
                    const _stCls = inst.paid ? 'text-emerald-600 bg-emerald-50' : 'text-amber-600 bg-amber-50';
                    const _cash = (inst.actualPaidAmount !== undefined && inst.actualPaidAmount !== null && inst.actualPaidAmount !== '') ? Number(inst.actualPaidAmount) : Number(inst.amount);
                    html += `
            <tr class="border-b text-center text-xs hover:bg-slate-50">
                <td class="p-3 font-bold text-navy">${esc(p.code || '-')}</td>
                <td class="p-3 font-bold text-slate-800">${esc(p.buyerName || '-')}</td>
                <td class="p-3 eng-num font-bold text-slate-500">${esc(p.buyerPhone || '-')}</td>
                <td class="p-3"><span class="px-2 py-0.5 rounded text-[10px] font-black block w-max mx-auto border ${_stCls}">${_stTxt}</span></td>
                <td class="p-3 eng-num font-bold text-slate-700">قسط ${esc(inst.num)} — ${formatMoney(inst.amount)} ج</td>
                <td class="p-3 eng-num font-black text-emerald-600">${inst.paid ? formatMoney(_cash) + ' ج' : '-'}</td>
                <td class="p-3 eng-num font-bold text-red-600">${inst.paid ? '-' : formatMoney(inst.amount) + ' ج'}</td>
                <td class="p-3 eng-num text-[10px] text-slate-500">${esc(inst.date || '-')}${inst.paid && inst.paidDate ? ' | دفع ' + esc(inst.paidDate) : ''}${inst.legacy ? ' | قديم' : ''}</td>
                <td class="p-3 no-print"><button onclick="window.openInstallmentsSheet(${esc(JSON.stringify(String(p.id)))})" class="text-white bg-indigo-600 px-3 py-1.5 rounded hover:bg-indigo-700 transition text-[10px] font-bold shadow-sm">جدول الأقساط</button></td>
            </tr>`;
                });
                return;
            }
            let statClass = p.status === 'تم البيع' ? 'text-green-600 bg-green-50' : 'text-amber-600 bg-amber-50';

            html += `
            <tr class="border-b text-center text-xs hover:bg-slate-50">
                <td class="p-3 font-bold text-navy">${esc(p.code || '-')}</td>
                <td class="p-3 font-bold text-slate-800">${esc(p.buyerName || '-')}</td>
                <td class="p-3 eng-num font-bold text-slate-500">${esc(p.buyerPhone || '-')}</td>
                <td class="p-3"><span class="px-2 py-0.5 rounded text-[10px] font-black block w-max mx-auto border ${statClass}">${esc(p.status)}</span></td>
                <td class="p-3 eng-num font-bold text-slate-700">${formatMoney(price)} ج</td>
                <td class="p-3 eng-num font-black text-emerald-600">${formatMoney(downPayment + paidInstTotal)} ج</td>
                <td class="p-3 eng-num font-bold text-red-600">${formatMoney(remaining)} ج</td>
                <td class="p-3 eng-num text-[10px] text-slate-500">${esc(p.contractDate ? String(p.contractDate).replace('T', ' ') : (p.statusDate || '-'))}</td>
                <td class="p-3 no-print">
                    <button onclick="window.openInstallmentsSheet(${esc(JSON.stringify(String(p.id)))})" class="text-white bg-indigo-600 px-3 py-1.5 rounded hover:bg-indigo-700 transition text-[10px] font-bold shadow-sm">جدول الأقساط </button>
</td>
            </tr>`;
        });

        const _fDue = document.getElementById('instDueFilter'), _fColl = document.getElementById('instCollFilter'), _fStat = document.getElementById('instStatusFilter');
        const _filterOn = !!((_fDue && _fDue.value) || (_fColl && _fColl.value) || (_fStat && _fStat.value && _fStat.value !== 'all'));
        tbody.innerHTML = html || `<tr><td colspan="9" class="py-10 text-center text-slate-500 font-bold text-lg">${_filterOn ? 'مفيش أقساط بالفلتر ده.' : 'لا توجد تعاقدات في هذا الشهر.'}</td></tr>`;
    } catch(e) {
        tbody.innerHTML = `<tr><td colspan="9" class="py-10 text-center text-red-500 font-bold text-lg">حدث خطأ أثناء سحب الأقساط.</td></tr>`;
    }
};

window.openInstallmentsSheet = async (propId) => {
    const { doc, getDoc } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
    const propSnap = await getDoc(doc(db, 'properties', propId));
    if(!propSnap.exists()) return alert('لم يتم العثور على بيانات الوحدة!');
    const prop = { id: propSnap.id, ...propSnap.data() };

    window.currentInstallmentProp = prop; 
    const _lpBtn = document.getElementById('legacyPayBtn');
    if (_lpBtn) _lpBtn.style.display = finHas('canAddLegacyPayments') ? 'inline-block' : 'none';
    document.getElementById('instModalCode').innerText = prop.code;
    document.getElementById('instModalBuyer').innerText = prop.buyerName || 'غير مسجل';
    
    const tbody = document.getElementById('instModalBody');
    let htmlBuffer = '';

    if(!prop.installmentsSchedule || prop.installmentsSchedule.length === 0) {
        htmlBuffer = `<tr><td colspan="5" class="text-center text-xs text-slate-400 py-6 italic">لا يوجد جدول أقساط محفوظ لهذه الوحدة.</td></tr>`;
    } else {
        let today = new Date();
        prop.installmentsSchedule.forEach((inst, idx) => {
            let instDate = new Date(inst.date);
            let isLate = !inst.paid && today > instDate;
            let lateDays = isLate ? Math.floor((today - instDate) / (1000 * 60 * 60 * 24)) : 0;
            
            let checkboxHtml = inst.paid ? `<span class="text-green-500">تم</span>` : `<input type="checkbox" class="inst-checkbox w-4 h-4 cursor-pointer" data-idx="${idx}" data-amount="${esc(inst.amount)}">`;

            const _cash = (inst.actualPaidAmount !== undefined && inst.actualPaidAmount !== null && inst.actualPaidAmount !== '') ? Number(inst.actualPaidAmount) : Number(inst.amount);
            const _cashTxt = (Math.abs(_cash - Number(inst.amount)) > 0.5) ? `<div class="text-[9px] text-slate-500 font-bold">المدفوع: ${formatMoney(_cash)} ج</div>` : '';
            const _cancelBtn = (inst.paid && !inst.settledBySurplus && !inst.settledByCredit && finHas('canCancelCollection'))
                ? `<button onclick="window.cancelInstallmentCollection(${esc(JSON.stringify(String(prop.id)))}, ${idx})" class="mt-1 bg-red-50 border border-red-200 text-red-600 px-2 py-0.5 rounded text-[9px] font-black hover:bg-red-100">إلغاء التحصيل</button>`
                : '';

            let statBadge = inst.paid 
                ? `<span class="text-green-600 font-bold text-[10px]">مُحصل (${esc(inst.paidDate)})</span>${_cashTxt}${_cancelBtn}` 
                : `<span class="bg-amber-100 text-amber-700 px-2 py-0.5 rounded text-[9px] font-bold">مستحق${isLate ? ` <span class="text-red-500">(تأخير ${lateDays} يوم)</span>` : ''}</span>`;

            htmlBuffer += `<tr class="border-b text-center text-[11px] hover:bg-slate-50">
                <td class="p-3">${checkboxHtml}</td>
                <td class="p-3 font-black text-slate-500">قسط ${esc(inst.num)}</td>
                <td class="p-3 eng-num font-bold text-navy">${esc(inst.date)}</td>
                <td class="p-3 eng-num font-black text-indigo-700">${formatMoney(inst.amount)} ج</td>
                <td class="p-3">${statBadge}</td>
            </tr>`;
        });
    }
    tbody.innerHTML = htmlBuffer;

    // بانر رصيد العميل اللي لسه مش موزع على الأقساط
    try {
        const scrollBox = tbody.closest('.overflow-y-auto');
        let banner = document.getElementById('instCreditBanner');
        if (!banner && scrollBox && scrollBox.parentElement) {
            banner = document.createElement('div');
            banner.id = 'instCreditBanner';
            scrollBox.parentElement.insertBefore(banner, scrollBox);
        }
        const creditNow = Number(prop.customerCredit) || 0;
        const allocLen = Array.isArray(prop.customerCreditAlloc) ? prop.customerCreditAlloc.length : 0;
        if (banner) {
            if (creditNow <= 0.005 && allocLen > 0 && finCreditOps()) {
                banner.className = 'mx-4 mt-3 bg-amber-50 border border-amber-300 text-amber-900 rounded-xl p-3 text-[11px] font-black flex justify-between items-center gap-2';
                banner.style.display = 'flex';
                banner.innerHTML = '<span>رصيد العميل اتوزع على الأقساط (مفيش رصيد متبقي)</span><button onclick="window.revertCustomerCredit(' + esc(JSON.stringify(String(prop.id))) + ')" class="bg-white border border-amber-400 text-amber-800 px-3 py-1.5 rounded-lg text-[10px] font-black hover:bg-amber-100 transition">إلغاء تطبيق الرصيد</button>';
            } else if (creditNow > 0.005) {
                banner.className = 'mx-4 mt-3 bg-amber-50 border border-amber-300 text-amber-900 rounded-xl p-3 text-[11px] font-black flex justify-between items-center gap-2';
                banner.style.display = 'flex';
                banner.innerHTML = '<span>رصيد للعميل لسه مش موزع على الأقساط: ' + formatMoney(creditNow) + ' ج</span>' + (finCreditOps() ? '<button onclick="window.applyCustomerCredit(' + esc(JSON.stringify(String(prop.id))) + ')" class="bg-amber-600 text-white px-3 py-1.5 rounded-lg text-[10px] font-black hover:bg-amber-700 transition">تطبيق الرصيد على الأقساط</button> <button onclick="window.revertCustomerCredit(' + esc(JSON.stringify(String(prop.id))) + ')" class="bg-white border border-amber-400 text-amber-800 px-3 py-1.5 rounded-lg text-[10px] font-black hover:bg-amber-100 transition">إلغاء تطبيق الرصيد</button>' : '');
            } else {
                banner.style.display = 'none';
                banner.innerHTML = '';
            }
        }
    } catch (e) { /* البانر مش أساسي */ }

    // بانر دفعات المقدم القديمة (مع إمكانية إلغائها)
    try {
        const scrollBox2 = tbody.closest('.overflow-y-auto');
        let lb = document.getElementById('instLegacyBanner');
        if (!lb && scrollBox2 && scrollBox2.parentElement) {
            lb = document.createElement('div');
            lb.id = 'instLegacyBanner';
            scrollBox2.parentElement.insertBefore(lb, scrollBox2);
        }
        const dl = Array.isArray(prop.legacyDownPayments) ? prop.legacyDownPayments : [];
        if (lb) {
            if (dl.length && finHas('canAddLegacyPayments')) {
                lb.className = 'mx-4 mt-3 bg-slate-50 border border-slate-300 text-slate-800 rounded-xl p-3 text-[11px] font-black flex flex-col gap-2';
                lb.style.display = 'flex';
                lb.innerHTML = dl.map((r, i) => '<div class="flex justify-between items-center gap-2"><span>مقدم/جدية قديم: ' + formatMoney(Number(r.amount) || 0) + ' ج بتاريخ ' + esc(String(r.date || '')) + (r.noTreasury ? ' (بدون قيد خزينة)' : '') + (r.note ? ' | ' + esc(String(r.note)) : '') + '</span><button onclick="window.cancelLegacyDownPayment(' + esc(JSON.stringify(String(prop.id))) + ', ' + i + ')" class="bg-white border border-red-300 text-red-600 px-2 py-0.5 rounded text-[10px] font-black hover:bg-red-50">إلغاء المقدم القديم</button></div>').join('');
            } else {
                lb.style.display = 'none';
                lb.innerHTML = '';
            }
        }
    } catch (e) { /* البانر مش أساسي */ }

    document.getElementById('installmentsModal').style.display = 'flex';
    // verified refresh: this schedule was just read from the server; release the post-collection block only if it shows every collected installment as paid
    if (window._instStale && window._instStale.has(propId)) {
        const expected = window._instStale.get(propId);
        const fresh = prop.installmentsSchedule || [];
        if (expected.every(i => fresh[i] && fresh[i].paid)) window._instStale.delete(propId);
        else alert('البيانات المعروضة لا تعكس التحصيل الأخير بعد. لا تحصل مرة أخرى، وأعد فتح جدول الأقساط بعد قليل.');
    }
};

// إظهار/إخفاء بيانات إنشاء الجدول حسب نوع الدفعة (مقدم مش محتاج جدول)
window.lpTypeChanged = () => {
    const t = document.getElementById('lpType');
    const box = document.getElementById('lpCreateSched');
    const instSel = document.getElementById('lpInstNum');
    const isDown = !!(t && t.value === 'down');
    if (box) box.style.display = (!isDown && box.dataset.need === '1') ? 'flex' : 'none';
    if (instSel) instSel.disabled = isDown;
};

// تسجيل دفعة قديمة اتدفعت قبل كده ومكانتش مسجلة (بتاريخها الحقيقي)
window.openLegacyPayment = () => {
    if (!finHas('canAddLegacyPayments')) return finDenied();
    const prop = window.currentInstallmentProp;
    if (!prop) return alert('افتح جدول أقساط الوحدة الأول.');
    const m = document.getElementById('legacyPayModal');
    if (!m) return alert('شاشة الدفعة القديمة مش محملة.');
    document.getElementById('lpUnitCode').innerText = prop.code || '';
    document.getElementById('lpAmount').value = '';
    document.getElementById('lpNote').value = '';
    document.getElementById('lpSkipTreasury').checked = false;
    document.getElementById('lpDate').value = finTodayStr();
    const sched = Array.isArray(prop.installmentsSchedule) ? prop.installmentsSchedule : [];
    const unpaid = sched.filter(i => !i.paid);
    const sel = document.getElementById('lpInstNum');
    sel.innerHTML = unpaid.length
        ? unpaid.map(i => '<option value="' + esc(String(i.num)) + '">قسط ' + esc(String(i.num)) + ' — ' + formatMoney(i.amount) + ' ج (' + esc(i.date) + ')</option>').join('')
        : '<option value="">مفيش أقساط غير محصلة</option>';
    const needSched = sched.length === 0;
    const _schedBox = document.getElementById('lpCreateSched');
    if (_schedBox) _schedBox.dataset.need = needSched ? '1' : '0';
    if (typeof window.lpTypeChanged === 'function') window.lpTypeChanged();
    else if (_schedBox) _schedBox.style.display = needSched ? 'flex' : 'none';
    if (needSched) {
        document.getElementById('lpTotal').value = '';
        document.getElementById('lpCount').value = '';
        document.getElementById('lpFirst').value = prop.statusDate || prop.contractDate || finTodayStr();
    }
    m.style.display = 'flex';
};

window.submitLegacyPayment = async () => {
    if (!finHas('canAddLegacyPayments')) return finDenied();
    const prop = window.currentInstallmentProp;
    if (!prop) return alert('افتح جدول أقساط الوحدة الأول.');
    const amount = unformatMoney(document.getElementById('lpAmount').value);
    if (!(amount > 0)) return alert('اكتب مبلغ صحيح.');
    const date = document.getElementById('lpDate').value || finTodayStr();
    const type = document.getElementById('lpType').value;
    const method = document.getElementById('lpMethod').value;
    const note = String(document.getElementById('lpNote').value || '').trim();
    const skipTreasury = document.getElementById('lpSkipTreasury').checked;

    let openDate = (typeof window.__bkOpeningDate === 'function') ? window.__bkOpeningDate() : '';
    if (!openDate && typeof window.__bkOpeningDateAsync === 'function') {
        try { openDate = (await window.__bkOpeningDateAsync()) || ''; } catch (e) { openDate = ''; }
    }
    if (openDate && date < openDate) {
        if (!confirm('التاريخ ' + date + ' قبل تاريخ الأرصدة الافتتاحية (' + openDate + ').\nالدفعة هتتسجل بتاريخها لكن ممكن تحتاج تسوية في الأرصدة الافتتاحية. نكمل؟')) return;
    }

    try {
        const { doc, getDoc, writeBatch } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
        const propRef = doc(db, 'properties', prop.id);
        const snap = await getDoc(propRef);
        if (!snap.exists()) return alert('الوحدة مش موجودة.');
        const fresh = snap.data();
        let sched = Array.isArray(fresh.installmentsSchedule) ? fresh.installmentsSchedule.map(x => ({ ...x })) : [];
        const patch = {};
        let desc = '';

        const txRef = skipTreasury ? null : doc(collection(db, 'finance_transactions'));
        if (type === 'down') {
            if (!confirm('تسجيل مقدم/جدية قديم بمبلغ ' + formatMoney(amount) + ' ج بتاريخ ' + date + '؟\nهيتضاف على المقدم المسجل للوحدة، وتقدر تلغيه بعد كده من شريط "مقدم/جدية قديم" في نفس الشاشة.')) return;
            const newDown = finRound2((Number(fresh.downPaymentReceived) || 0) + amount);
            patch.downPaymentReceived = newDown;
            const downList = Array.isArray(fresh.legacyDownPayments) ? fresh.legacyDownPayments.map(x => ({ ...x })) : [];
            downList.push({ amount: finRound2(amount), date: date, method: method, note: note || '', noTreasury: !!skipTreasury, txId: txRef ? txRef.id : '', by: window.currentAgentName || '', at: new Date().toISOString() });
            patch.legacyDownPayments = downList;
            desc = 'مقدم/جدية قديم للوحدة ' + (fresh.code || '');
        } else {
            if (!sched.length) {
                const total = unformatMoney(document.getElementById('lpTotal').value);
                const cnt = Number(document.getElementById('lpCount').value) || 0;
                const first = document.getElementById('lpFirst').value;
                if (!(total > 0) || cnt < 1 || !first) return alert('الوحدة ملهاش جدول أقساط. اكتب إجمالي التقسيط وعدد الأقساط وتاريخ أول قسط.');
                const each = finRound2(total / cnt);
                sched = [];
                for (let i = 0; i < cnt; i++) {
                    const d = new Date(first + 'T00:00:00');
                    d.setMonth(d.getMonth() + i);
                    sched.push({ num: i + 1, date: d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'), amount: each, paid: false });
                }
                // فرق التقريب على آخر قسط
                const diff = finRound2(total - each * cnt);
                if (Math.abs(diff) > 0.005) sched[cnt - 1].amount = finRound2(sched[cnt - 1].amount + diff);
            }
            const num = document.getElementById('lpInstNum').value;
            const idx = sched.findIndex(x => String(x.num) === String(num));
            if (idx < 0) return alert('اختار رقم القسط.');
            if (sched[idx].paid) return alert('القسط ده محصل بالفعل. حدّث الشاشة.');
            const _instAmt = finRound2(Number(sched[idx].amount) || 0);
            if (amount < _instAmt - 0.005) {
                return alert('المبلغ ' + formatMoney(amount) + ' ج أقل من قيمة القسط (' + formatMoney(_instAmt) + ' ج).\nالدفعة الجزئية مش بتتسجل من هنا — سجّل المبلغ كامل، أو عدّل قيمة القسط في الجدول الأول.');
            }
            const _surplus = finRound2(amount - _instAmt);
            if (_surplus > 0.005) {
                if (!confirm('المبلغ ' + formatMoney(amount) + ' ج أكبر من قيمة القسط (' + formatMoney(_instAmt) + ' ج).\nالزيادة ' + formatMoney(_surplus) + ' ج هتتوزع على الأقساط الجاية زي التحصيل العادي، ومش هتتحسب رصيد للعميل.\nنكمل؟')) return;
            }
            sched[idx].paid = true;
            sched[idx].paidDate = date;
            sched[idx].paymentMethod = method;
            sched[idx].actualPaidAmount = finRound2(amount);
            sched[idx].legacy = true;
            if (skipTreasury) sched[idx].legacyNoTreasury = true;
            if (note) sched[idx].legacyNote = note;
            if (_surplus > 0.005) {
                const _applied = finApplySurplus(sched, idx, sched[idx].num, _surplus, { mode: 'next' });
                if (_applied.leftover > 0.005) {
                    return alert('الزيادة ' + formatMoney(_applied.leftover) + ' ج أكبر من الأقساط المتاحة على الجدول. قلل المبلغ، أو سجّل الزيادة من التحصيل العادي.');
                }
                sched[idx].surplusAlloc = _applied.alloc;
            }
            patch.installmentsSchedule = sched;
            desc = 'قسط رقم ' + sched[idx].num + ' قديم للوحدة ' + (fresh.code || '');
        }

        const batch = writeBatch(db);
        batch.update(propRef, patch);
        if (!skipTreasury && txRef) {
            batch.set(txRef, {
                type: 'income',
                amount: finRound2(amount),
                debitMain: 'الخزينة', debitSub: 'خزينة الرئيسية',
                creditMain: 'العملاء', creditSub: fresh.buyerName || 'غير مسجل',
                desc: 'دفعة قديمة' + (type === 'down' ? ' (مقدم)' : ''),
                paymentMethod: method,
                note: desc + (note ? ' | ' + note : ''),
                date: date, time: serverTimestamp(), addedBy: window.currentAgentName || 'الإدارة المالية'
            });
        }
        invalidatePropsMemo();
        if (patch.installmentsSchedule) finInstFlagSync(batch, doc, db, prop.id, fresh.installmentsSchedule, sched);
        await batch.commit();
        invalidatePropsMemo();
        if (window._instStale) window._instStale.delete(prop.id);
        await logAudit('تسجيل دفعة قديمة', desc + ' | المبلغ ' + amount + ' ج | تاريخ ' + date + (skipTreasury ? ' | بدون قيد خزينة' : ''));
        document.getElementById('legacyPayModal').style.display = 'none';
        alert('اتسجلت الدفعة القديمة. المبلغ ' + formatMoney(amount) + ' ج بتاريخ ' + date + (skipTreasury ? ' (من غير قيد خزينة)' : ''));
        await window.openInstallmentsSheet(prop.id);
        window.loadInstallmentsReport();
        if (typeof loadTreasuryReport === 'function') loadTreasuryReport();
    } catch (e) {
        alert('حصل خطأ ولم يتم التسجيل: ' + e.message);
    }
};

//  التحصيل المجمع (أكتر من شهر مع خصم تعجيل)
window.processBulkCollection = async () => {
    let checkboxes = document.querySelectorAll('.inst-checkbox:checked');
    if (checkboxes.length === 0) return alert('يرجى تحديد قسط واحد على الأقل للتحصيل!');

    let totalAmount = 0;
    let selectedIndexes = [];
    checkboxes.forEach(cb => {
        totalAmount += Number(cb.getAttribute('data-amount'));
        selectedIndexes.push(Number(cb.getAttribute('data-idx')));
    });

    let prop = window.currentInstallmentProp;

    let response = await window.openBeautifulPrompt("تحصيل أقساط وخصم تعجيل", `إجمالي الأقساط المحددة: ${formatMoney(totalAmount)} ج.م\n\n- أدخل قيمة الخصم لو العميل سدد بدري (مبلغ ثابت).\n- لو مفيش خصم، اترك الخانة 0.`, true);
    if (!response || response.action === 'undo') return; // تراجع أو إلغاء

    let discount = Number(response.amount) || 0;
    if (discount < 0 || discount >= totalAmount) return alert("مبلغ الخصم غير منطقي!");

    let dueAmount = totalAmount - discount;
    let receivedStr = window.prompt('المبلغ الفعلي اللي اتدفع من العميل (المستحق: ' + formatMoney(dueAmount) + ' ج):', String(dueAmount));
    if (receivedStr === null) return;
    let receivedAmount = unformatMoney(receivedStr);
    if (!(receivedAmount > 0)) return alert('مبلغ غير صحيح!');
    if (receivedAmount < dueAmount - 0.005) return alert('المبلغ المستلم أقل من المستحق. لو ده خصم أو سداد جزئي، اكتب الفرق في خانة الخصم.');
    let surplusAmount = finRound2(receivedAmount - dueAmount);
    let todayDateStr = response.date || finTodayStr();

    if (!window._instBusy) window._instBusy = new Set();
    if (!window._instStale) window._instStale = new Map(); // propId -> installment indexes collected, awaiting a verified refresh
    if (window._instBusy.has(prop.id)) return alert('جاري تنفيذ عملية تحصيل على هذه الوحدة، انتظر انتهاءها.');
    if (window._instStale.has(prop.id)) return alert('تم تحصيل قسط على هذه الوحدة. أعد فتح جدول الأقساط لتحديث البيانات قبل أي تحصيل آخر.');
    window._instBusy.add(prop.id);
    let bulkCommitted = false;
    if (selectedIndexes.some(i => prop.installmentsSchedule[i] && prop.installmentsSchedule[i].paid)) { window._instBusy.delete(prop.id); return alert('أحد الأقساط المحددة محصل بالفعل. أعد فتح جدول الأقساط.'); }
    let surplusPlan = null;
    if (surplusAmount > 0.005) {
        surplusPlan = await finAskSurplusDestination(prop, selectedIndexes, surplusAmount);
        if (!surplusPlan) { window._instBusy.delete(prop.id); return; }
    }
    try {
        const { doc, getDoc, writeBatch } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
        let propRef = doc(db, 'properties', prop.id);

        // قراءة حديثة قبل الكتابة: لو محصل تاني حصل نفس الأقساط في النص، مانكتبش فوق شغله
        const freshSnap = await getDoc(propRef);
        if (!freshSnap.exists()) { window._instBusy.delete(prop.id); return alert('الوحدة مش موجودة. حدّث الصفحة.'); }
        const freshProp = freshSnap.data();
        const freshSched = Array.isArray(freshProp.installmentsSchedule) ? freshProp.installmentsSchedule : [];
        if (selectedIndexes.some(i => !freshSched[i] || freshSched[i].paid)) { window._instBusy.delete(prop.id); return alert('أحد الأقساط المحددة اتحصل أو اتغير من مستخدم تاني. أعد فتح جدول الأقساط قبل أي تحصيل.'); }
        let freshSelectedTotal = 0;
        selectedIndexes.forEach(i => { freshSelectedTotal += Number(freshSched[i].amount) || 0; });
        if (Math.abs(finRound2(freshSelectedTotal) - finRound2(totalAmount)) > 0.005) { window._instBusy.delete(prop.id); return alert('مبالغ الأقساط اتغيرت من حد تاني. أعد فتح جدول الأقساط.'); }
        prop = { id: prop.id, ...freshProp };
        window.currentInstallmentProp = prop;

        let updatedSchedule = freshSched.map(x => ({ ...x }));
        
        // تحديث حالة الأقساط المحددة (كل قسط بياخد المبلغ اللي اتدفع عليه، عشان إلغاء التحصيل يبقى مظبوط)
        selectedIndexes.forEach(idx => {
            updatedSchedule[idx].paid = true;
            updatedSchedule[idx].paidDate = todayDateStr;
            updatedSchedule[idx].actualPaidAmount = finRound2(updatedSchedule[idx].amount);
        });

        // نخصم الديسكونت من أول قسط فيهم كبيان مالي، والزيادة تتسجل على القسط اللي استلم الفلوس
        const cashIdx = selectedIndexes[0];
        const cashNum = updatedSchedule[cashIdx].num;
        updatedSchedule[cashIdx].discountGiven = discount;
        updatedSchedule[cashIdx].actualPaidAmount = finRound2(Number(updatedSchedule[cashIdx].amount) - discount + surplusAmount);

        // توجيه الزيادة (لو العميل دفع أكتر من المستحق)
        let surplusNote = '';
        let creditAdd = 0;
        if (surplusAmount > 0.005 && surplusPlan) {
            if (surplusPlan.mode === 'credit') {
                updatedSchedule[cashIdx].surplusToCredit = surplusAmount;
                creditAdd = surplusAmount;
                surplusNote = ` | زيادة ${formatMoney(surplusAmount)} ج اتحفظت رصيد للعميل`;
            } else {
                const applied = finApplySurplus(updatedSchedule, Math.max.apply(null, selectedIndexes), cashNum, surplusAmount, surplusPlan);
                updatedSchedule[cashIdx].surplusAlloc = applied.alloc;
                if (applied.leftover > 0.005 && !finHas('canHoldCustomerCredit')) {
                    window._instBusy.delete(prop.id);
                    return alert('الزيادة ' + formatMoney(applied.leftover) + ' ج أكبر من الأقساط المتاحة، ومفيش عندك صلاحية حفظ رصيد للعميل. قلل المبلغ المستلم أو اختار توزيع تاني.');
                }
                if (applied.leftover > 0.005) {
                    updatedSchedule[cashIdx].surplusToCredit = applied.leftover;
                    creditAdd = applied.leftover;
                    surplusNote = ` | زيادة ${formatMoney(surplusAmount)} ج: ${formatMoney(surplusAmount - applied.leftover)} ج على الأقساط و${formatMoney(applied.leftover)} ج رصيد للعميل`;
                } else {
                    const nums = applied.alloc.map(a => a.num).join(', ');
                    surplusNote = ` | زيادة ${formatMoney(surplusAmount)} ج اتحولت على الأقساط: ${nums}`;
                }
            }
        }

        // تسجيل الدخول في الخزينة
        let noteText = `تحصيل (${selectedIndexes.length}) أقساط للوحدة ${prop.code}`;
        if(discount > 0) noteText += ` | تم عمل خصم تعجيل: ${formatMoney(discount)} ج`;
        noteText += surplusNote;

        // schedule update + treasury income in ONE batch (same 2 writes, no extra reads)
        const bulkBatch = writeBatch(db);
        const propPatch = { installmentsSchedule: updatedSchedule };
        if (creditAdd > 0.005) propPatch.customerCredit = finRound2((Number(prop.customerCredit) || 0) + creditAdd);
        bulkBatch.update(propRef, propPatch);
        bulkBatch.set(doc(collection(db, 'finance_transactions')), {
            type: 'income',
            amount: receivedAmount, 
            debitMain: 'الخزينة', debitSub: 'خزينة الرئيسية',
            creditMain: 'العملاء', creditSub: prop.buyerName || 'غير مسجل',
            desc: `تحصيل أقساط مجمعة`, paymentMethod: 'نقدي', note: response.reason || noteText,
            date: todayDateStr, time: serverTimestamp(), addedBy: window.currentAgentName || 'الإدارة المالية'
        });
        invalidatePropsMemo();
        finInstFlagSync(bulkBatch, doc, db, prop.id, freshSched, updatedSchedule);
        await bulkBatch.commit();
        invalidatePropsMemo();
        bulkCommitted = true;
        window._instStale.set(prop.id, selectedIndexes.slice());
        prop.installmentsSchedule = updatedSchedule; // cached snapshot follows only after commit

        alert(`تم التحصيل بنجاح!\nالمبلغ المودع بالخزينة: ${formatMoney(receivedAmount)} ج\nالخصم: ${formatMoney(discount)} ج` + (surplusNote ? '\n' + surplusNote.replace(' | ', '') : ''));
        
        document.getElementById('installmentsModal').style.display = 'none';
        window.loadInstallmentsReport();
        if(typeof loadTreasuryReport === 'function') loadTreasuryReport();

    } catch (e) {
        if (bulkCommitted) alert('تم تحصيل الأقساط وتسجيلها في الخزينة بالفعل، ولا تحصلها مرة أخرى. حدث خطأ بعد التحصيل أثناء تحديث الشاشة. حدّث الصفحة قبل أي إجراء آخر.');
        else alert("حدث خطأ أثناء التحصيل!");
    } finally { window._instBusy.delete(prop.id); }
};

// ==========================================
//  إلغاء تحصيل قسط (بقيد عكسي في الخزينة + إرجاع الأقساط اللي اتغطت من الزيادة)
// ==========================================
window.cancelInstallmentCollection = async (propId, idx) => {
    const reason = window.prompt('سبب إلغاء التحصيل (مطلوب):', '');
    if (reason === null) return;
    if (!String(reason).trim()) return alert('لازم تكتب سبب الإلغاء.');
    if (!confirm('تأكيد إلغاء تحصيل القسط؟\nهيرجع القسط لحالة "مستحق"، وأي أقساط اتغطت من الزيادة هترجع زي ما كانت. ولو الدفعة مسجلة بقيد خزينة هيتسجل قيد عكسي.')) return;
    try {
        const { doc, getDoc, writeBatch } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
        const propRef = doc(db, 'properties', propId);
        const propSnap = await getDoc(propRef);
        if (!propSnap.exists()) return alert('لم يتم العثور على بيانات الوحدة!');
        const prop = propSnap.data();
        const sched = (prop.installmentsSchedule || []).map(x => ({ ...x }));
        const row = sched[idx];
        if (!row || !row.paid) return alert('القسط ده مش محصل. حدّث الشاشة.');
        if (row.settledByCredit) return alert('القسط ده اتغطى من رصيد العميل. ارجع الرصيد من زر "إلغاء تطبيق الرصيد" في بانر الرصيد.');
        if (row.settledBySurplus) return alert('القسط ده اتغطى من زيادة تحصيل، مش دفع مباشر. الغي التحصيل الأصلي اللي غطاه (القسط رقم ' + (row.settledBySurplus.fromNum || '') + ').');
        const cash = (row.actualPaidAmount !== undefined && row.actualPaidAmount !== null && row.actualPaidAmount !== '')
            ? Number(row.actualPaidAmount)
            : Math.max(0, Number(row.amount) - Number(row.discountGiven || 0));
        // لازم تتقرأ قبل التنضيف، لأن التنضيف بيمسح العلامة من الصف
        const _noTreasury = !!row.legacyNoTreasury;

        // رجّع الأقساط اللي اتغطت من زيادة التحصيل
        (row.surplusAlloc || []).forEach(a => {
            const t = sched.find(x => String(x.num) === String(a.num));
            if (!t) return;
            if (a.mode === 'full') { t.paid = false; delete t.paidDate; delete t.actualPaidAmount; delete t.settledBySurplus; }
            else if (a.mode === 'partial') { t.amount = finRound2((Number(t.amount) || 0) + Number(a.amount || 0)); }
        });

        const creditCut = Number(row.surplusToCredit) || 0;
        const creditNow = finRound2(Number(prop.customerCredit) || 0);
        const allocNow = Array.isArray(prop.customerCreditAlloc) ? prop.customerCreditAlloc.length : 0;
        if (creditCut > 0.005 && (allocNow > 0 || creditNow + 0.005 < creditCut)) {
            return alert('الزيادة بتاعة التحصيل ده اتحولت رصيد للعميل واتوزعت على أقساط. ارجع رصيد العميل الأول من زر "إلغاء تطبيق الرصيد" وبعدين الغي التحصيل.');
        }
        row.paid = false;
        delete row.paidDate; delete row.actualPaidAmount; delete row.discountGiven; delete row.paymentMethod;
        delete row.surplusAlloc; delete row.surplusToCredit;
        delete row.legacy; delete row.legacyNote; delete row.legacyNoTreasury;

        const patch = { installmentsSchedule: sched };
        if (creditCut > 0.005) patch.customerCredit = Math.max(0, finRound2((Number(prop.customerCredit) || 0) - creditCut));

        const batch = writeBatch(db);
        batch.update(propRef, patch);
        if (cash > 0.005 && !_noTreasury) {
            batch.set(doc(collection(db, 'finance_transactions')), {
                type: 'expense',
                amount: cash,
                debitMain: 'العملاء', debitSub: prop.buyerName || 'غير مسجل',
                creditMain: 'الخزينة', creditSub: 'خزينة الرئيسية',
                desc: 'إلغاء تحصيل قسط', paymentMethod: 'نقدي',
                note: 'إلغاء تحصيل قسط رقم ' + row.num + ' للوحدة ' + (prop.code || '') + ' | السبب: ' + String(reason).trim(),
                date: finTodayStr(), time: serverTimestamp(), addedBy: window.currentAgentName || 'الإدارة المالية'
            });
        }
        invalidatePropsMemo();
        finInstFlagSync(batch, doc, db, propId, prop.installmentsSchedule, sched);
        await batch.commit();
        invalidatePropsMemo();
        if (window._instStale) window._instStale.delete(propId);
        await logAudit('إلغاء تحصيل قسط', 'الوحدة ' + (prop.code || '') + ' | قسط ' + row.num + ' | المبلغ ' + cash + ' ج | السبب: ' + String(reason).trim());
        alert('تم إلغاء التحصيل.' + (_noTreasury ? ' (الدفعة دي كانت مسجلة من غير قيد خزينة، فمفيش قيد عكسي.)' : ' اتسجل قيد عكسي ' + formatMoney(cash) + ' ج في الخزينة.'));
        await window.openInstallmentsSheet(propId);
        window.loadInstallmentsReport();
        if (typeof loadTreasuryReport === 'function') loadTreasuryReport();
    } catch (e) {
        alert('حصل خطأ ولم يتم الإلغاء: ' + e.message);
    }
};

// إلغاء مقدم/جدية قديم (بيرجع المقدم المسجل وبيتسجل قيد عكسي لو كان فيه قيد خزينة)
window.cancelLegacyDownPayment = async (propId, idx) => {
    if (!finHas('canAddLegacyPayments')) return finDenied();
    const reason = window.prompt('سبب إلغاء المقدم/الجدية القديم (مطلوب):', '');
    if (reason === null) return;
    if (!String(reason).trim()) return alert('لازم تكتب سبب الإلغاء.');
    try {
        const { doc, getDoc, writeBatch } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
        const propRef = doc(db, 'properties', propId);
        const propSnap = await getDoc(propRef);
        if (!propSnap.exists()) return alert('لم يتم العثور على بيانات الوحدة!');
        const prop = propSnap.data();
        const list = Array.isArray(prop.legacyDownPayments) ? prop.legacyDownPayments.map(x => ({ ...x })) : [];
        const rec = list[idx];
        if (!rec) return alert('الدفعة مش موجودة. حدّث الشاشة.');
        const amount = finRound2(Number(rec.amount) || 0);
        if (!confirm('تأكيد إلغاء مقدم/جدية قديم بمبلغ ' + formatMoney(amount) + ' ج بتاريخ ' + rec.date + '؟\nهيتخصم من المقدم المسجل للوحدة' + (rec.noTreasury ? ' (الدفعة دي اتسجلت من غير قيد خزينة، فمفيش قيد عكسي).' : '، وهيتسجل قيد عكسي في الخزينة.'))) return;
        const newDown = Math.max(0, finRound2((Number(prop.downPaymentReceived) || 0) - amount));
        list.splice(idx, 1);
        const batch = writeBatch(db);
        batch.update(propRef, { downPaymentReceived: newDown, legacyDownPayments: list });
        if (!rec.noTreasury && amount > 0.005) {
            batch.set(doc(collection(db, 'finance_transactions')), {
                type: 'expense',
                amount: amount,
                debitMain: 'العملاء', debitSub: prop.buyerName || 'غير مسجل',
                creditMain: 'الخزينة', creditSub: 'خزينة الرئيسية',
                desc: 'إلغاء مقدم/جدية قديم', paymentMethod: rec.method || 'نقدي',
                note: 'إلغاء مقدم/جدية قديم للوحدة ' + (prop.code || '') + ' | تاريخ الدفعة ' + rec.date + ' | السبب: ' + String(reason).trim(),
                date: finTodayStr(), time: serverTimestamp(), addedBy: window.currentAgentName || 'الإدارة المالية'
            });
        }
        invalidatePropsMemo();
        await batch.commit();
        invalidatePropsMemo();
        if (window._instStale) window._instStale.delete(propId);
        await logAudit('إلغاء مقدم/جدية قديم', 'الوحدة ' + (prop.code || '') + ' | المبلغ ' + amount + ' ج | تاريخ الدفعة ' + rec.date + ' | السبب: ' + String(reason).trim() + (rec.noTreasury ? ' | بدون قيد خزينة' : ''));
        alert('تم إلغاء المقدم القديم. المقدم المسجل بقى ' + formatMoney(newDown) + ' ج.');
        await window.openInstallmentsSheet(propId);
        window.loadInstallmentsReport();
        if (typeof loadTreasuryReport === 'function') loadTreasuryReport();
    } catch (e) {
        alert('حصل خطأ ولم يتم الإلغاء: ' + e.message);
    }
};

// توزيع رصيد العميل (زيادة اتحفظت كرصيد) على أول الأقساط المستحقة
window.applyCustomerCredit = async (propId) => {
    if (!finCreditOps()) return finDenied();
    try {
        const { doc, getDoc, writeBatch } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
        const propRef = doc(db, 'properties', propId);
        const propSnap = await getDoc(propRef);
        if (!propSnap.exists()) return alert('لم يتم العثور على بيانات الوحدة!');
        const prop = propSnap.data();
        const credit = finRound2(Number(prop.customerCredit) || 0);
        if (credit <= 0.005) return alert('مفيش رصيد للعميل على الوحدة دي.');
        const sched = (prop.installmentsSchedule || []).map(x => ({ ...x }));
        const firstUnpaid = sched.findIndex(x => !x.paid);
        if (firstUnpaid < 0) return alert('كل الأقساط محصلة، مفيش قسط يتحول عليه الرصيد.');
        if (!confirm('تطبيق رصيد ' + formatMoney(credit) + ' ج على الأقساط المستحقة؟')) return;
        const res = finApplySurplus(sched, firstUnpaid - 1, sched[firstUnpaid].num, credit, { mode: 'next' });
        // بنسجل التوزيع على الوحدة وعلى الأقساط عشان يبقى قابل للرجوع وميسبش أقساط "مدفوعة" معلقة
        res.alloc.forEach(a2 => {
            const t = sched.find(x => String(x.num) === String(a2.num));
            if (!t) return;
            if (a2.mode === 'full') t.settledByCredit = { amount: a2.amount };
            else t.creditReduced = finRound2((Number(t.creditReduced) || 0) + Number(a2.amount || 0));
        });
        const allocAll = (Array.isArray(prop.customerCreditAlloc) ? prop.customerCreditAlloc : []).concat(res.alloc);
        const batch = writeBatch(db);
        batch.update(propRef, { installmentsSchedule: sched, customerCredit: res.leftover > 0.005 ? res.leftover : 0, customerCreditAlloc: allocAll });
        invalidatePropsMemo();
        finInstFlagSync(batch, doc, db, propId, prop.installmentsSchedule, sched);
        await batch.commit();
        invalidatePropsMemo();
        await logAudit('تطبيق رصيد العميل على الأقساط', 'الوحدة ' + (prop.code || '') + ' | الرصيد ' + credit + ' ج | اتوزع ' + (credit - res.leftover) + ' ج');
        alert('تم توزيع ' + formatMoney(credit - res.leftover) + ' ج من رصيد العميل على الأقساط.' + (res.leftover > 0.005 ? '\nباقي رصيد: ' + formatMoney(res.leftover) + ' ج' : ''));
        await window.openInstallmentsSheet(propId);
        window.loadInstallmentsReport();
    } catch (e) {
        alert('حصل خطأ: ' + e.message);
    }
};

// إرجاع رصيد العميل الموزّع على الأقساط (عكس تطبيق الرصيد)
window.revertCustomerCredit = async (propId) => {
    if (!finCreditOps()) return finDenied();
    try {
        const { doc, getDoc, writeBatch } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
        const propRef = doc(db, 'properties', propId);
        const propSnap = await getDoc(propRef);
        if (!propSnap.exists()) return alert('لم يتم العثور على بيانات الوحدة!');
        const prop = propSnap.data();
        const alloc = Array.isArray(prop.customerCreditAlloc) ? prop.customerCreditAlloc : [];
        if (!alloc.length) return alert('مفيش رصيد عميل متطبق على أقساط الوحدة دي.');
        if (!confirm('إلغاء تطبيق رصيد العميل؟ الأقساط اللي اتغطت من الرصيد هترجع مستحقة، والرصيد يرجع لرصيد العميل.')) return;
        const sched = (prop.installmentsSchedule || []).map(x => ({ ...x }));
        let back = 0;
        alloc.forEach(a2 => {
            const t = sched.find(x => String(x.num) === String(a2.num));
            if (!t) return;
            if (a2.mode === 'full') { t.paid = false; delete t.paidDate; delete t.actualPaidAmount; delete t.settledByCredit; back += Number(a2.amount) || 0; }
            else if (a2.mode === 'partial') { t.amount = finRound2((Number(t.amount) || 0) + Number(a2.amount || 0)); t.creditReduced = Math.max(0, finRound2((Number(t.creditReduced) || 0) - Number(a2.amount || 0))); if (!t.creditReduced) delete t.creditReduced; back += Number(a2.amount) || 0; }
        });
        const batch = writeBatch(db);
        batch.update(propRef, { installmentsSchedule: sched, customerCredit: finRound2((Number(prop.customerCredit) || 0) + back), customerCreditAlloc: [] });
        invalidatePropsMemo();
        finInstFlagSync(batch, doc, db, propId, prop.installmentsSchedule, sched);
        await batch.commit();
        invalidatePropsMemo();
        if (window._instStale) window._instStale.delete(propId);
        await logAudit('إلغاء تطبيق رصيد العميل', 'الوحدة ' + (prop.code || '') + ' | رجع رصيد ' + back + ' ج');
        alert('تم إلغاء تطبيق الرصيد. رجع ' + formatMoney(back) + ' ج لرصيد العميل.');
        await window.openInstallmentsSheet(propId);
        window.loadInstallmentsReport();
    } catch (e) {
        alert('حصل خطأ ولم يتم الرجوع: ' + e.message);
    }
};

//  نظام إرسال إنذارات الأقساط المتأخرة للواتساب
window.sendLateReminder = (buyerName, buyerPhone, amount, unitCode, lateDays) => {
    if (!buyerPhone || buyerPhone === '-') return alert("لا يوجد رقم موبايل مسجل لهذا العميل!");
    
    let formattedPhone = buyerPhone.trim();
    if (formattedPhone.startsWith('01')) formattedPhone = '20' + formattedPhone.substring(1);

    const message = `عناية الأستاذ/ة: ${buyerName}\nتحية طيبة من شركة عقاري اليوم 🏢\n\nيرجى العلم بأنه يوجد قسط متأخر مستحق الدفع للوحدة (كود ${unitCode}) بقيمة: *${Number(amount).toLocaleString('en-US')} ج.م*\nمدة التأخير: ${lateDays} يوم.\n\nبرجاء سرعة السداد لتجنب غرامات التأخير طبقاً للعقد المبرم.\n\nيسعدنا تواصلكم لأي استفسار. 💬`;
    
    const waUrl = `https://wa.me/${formattedPhone}?text=${encodeURIComponent(message)}`;
    window.open(waUrl, '_blank');
};

//  نظام توليد رابط بوابة العميل
window.copyCustomerPortalLink = (propId) => {
    const baseUrl = window.location.origin + window.location.pathname.replace('finance.html', 'index.html').replace('map.html', 'index.html');
    const link = baseUrl + '?portal=' + btoa(propId);
    navigator.clipboard.writeText(link).then(() => {
        alert('تم نسخ رابط كشف الحساب بنجاح!\nأرسله للعميل ليتمكن من متابعة أقساطه مباشرة.');
    }).catch(() => {
        alert('حدث خطأ أثناء النسخ. الرابط هو:\n' + link);
    });
};

window.openSmartConfirm = (amountStr) => {
    return new Promise((resolve) => {
        document.getElementById('smartPopupAmount').innerText = amountStr;
        let dateInput = document.getElementById('smartPopupDate');
        dateInput.value = new Date().toISOString().split('T')[0]; 
        
        const popup = document.getElementById('smartPopup');
        popup.classList.remove('hidden'); popup.classList.add('flex');

        window.smartPopupOk = () => {
            popup.classList.add('hidden'); popup.classList.remove('flex');
            resolve({ isAdvance: true, date: dateInput.value }); 
        };
        window.smartPopupCancel = () => {
            popup.classList.add('hidden'); popup.classList.remove('flex');
            resolve({ isAdvance: false }); 
        };
    });
};
window.openExcelFilter = function(e, colIndex, tableId) {
    const table = document.getElementById(tableId);
    if (!table) return;
    let tbody = table.querySelector('tbody');
    let rows = Array.from(tbody.querySelectorAll('tr'));
    
    // تحديد اتجاه الفرز (تصاعدي أو تنازلي)
    let isAsc = table.getAttribute('data-sort-dir') !== 'asc';
    table.setAttribute('data-sort-dir', isAsc ? 'asc' : 'desc');
    
    // عملية الفرز والترتيب
    rows.sort((a, b) => {
        let cellA = a.cells[colIndex].innerText.replace(/[^0-9\.-]+/g,"").trim();
        let cellB = b.cells[colIndex].innerText.replace(/[^0-9\.-]+/g,"").trim();
        
        // لو أرقام يرتبها كأرقام، لو نصوص يرتبها أبجدي
        if(cellA !== '' && cellB !== '' && !isNaN(cellA) && !isNaN(cellB)) {
            return isAsc ? Number(cellA) - Number(cellB) : Number(cellB) - Number(cellA);
        } else {
            let textA = a.cells[colIndex].innerText.trim();
            let textB = b.cells[colIndex].innerText.trim();
            return isAsc ? textA.localeCompare(textB) : textB.localeCompare(textA);
        }
    });
    
    // إعادة بناء الجدول بعد الترتيب
    rows.forEach(row => tbody.appendChild(row));
};

// ==========================================
// حماية الصفحة والصلاحيات (نفس نظام صلاحيات الرتب)
// ==========================================
const FIN_TAB_PERMS = {
    treasurySheet: ['canManageExpenses', 'canManageFinanceSettings'],
    salesSheet: ['canManageCommissions', 'canManageExpenses', 'canManageCollections'],
    commissionsSheet: ['canManageCommissions', 'canEditBrokerAll', 'canEditBrokerOwn'],
    salariesSheet: ['canManageSalaries'],
    empStmtSheet: ['canViewEmpStatement'],
    installmentsSheetTab: ['canManageCollections'],
    booksSheet: ['canManageExpenses','canManageFinanceSettings','canAccJournal','canAccLedger','canAccTB','canAccIS','canAccBS','canAccCF','canAccPending','canAccManual','canAccAudit','canAccCorrect','canAccSettings','canAccSalesConfirm']
};
const FIN_TAB_ORDER = ['booksSheet', 'salesSheet', 'commissionsSheet', 'salariesSheet', 'empStmtSheet', 'installmentsSheetTab'];
const FIN_WRITE_GUARDS = {
    saveSalesExcelRow: ['canManageExpenses'],
    saveExcelRow: ['canManageExpenses'],
    deleteExcelRow: ['canManageExpenses'],
    payCommission: ['canManageCommissions'],
    payCommissionLine: ['canManageCommissions'],
    advanceCommission: ['canAdvanceCommissions'],
    addEmpTransaction: ['canManageSalaries'],
    saveSalary: ['canManageSalaries'],
    undoSalaryPayment: ['canManageSalaries'],
    paySalary: ['canManageSalaries'],
    markInstallmentPaid: ['canManageCollections'],
    processBulkCollection: ['canManageCollections'],
    cancelInstallmentCollection: ['canCancelCollection'],
    applyCustomerCredit: ['canHoldCustomerCredit'],
    revertCustomerCredit: ['canHoldCustomerCredit'],
    openLegacyPayment: ['canAddLegacyPayments'],
    submitLegacyPayment: ['canAddLegacyPayments'],
    cancelLegacyDownPayment: ['canAddLegacyPayments']
};
let finIsAdmin = false;
let finPerms = {};
let finUserName = '';
let finReady = false;
const finHas = (k) => finIsAdmin || !!finPerms[k];
const finOwnSale = (p) => { const mine = String(finUserName || '').trim(); return !!mine && String(p.salesName || '').trim() === mine; };
const finCanEditBrokerOn = (p) => finHas('canEditBrokerAll') || (finHas('canEditBrokerOwn') && finOwnSale(p));
const finAny = (ks) => ks.some(finHas);
// عمليات رصيد العميل بتحرك أقساط (بتعلمها مدفوعة)، فمحتاجة صلاحية التحصيل كمان مش بس حفظ الرصيد
const finCreditOps = () => finHas('canHoldCustomerCredit') && finHas('canManageCollections');
const finCanOpen = (id) => finReady && finAny(FIN_TAB_PERMS[id] || []);
window.financeCan = (k) => finReady && finHas(k);

const loadedFinanceSheets = new Set();
window.__treasuryStale = false;

// بعد أي عملية حفظ: الخزينة تتحدث فوراً لو مفتوحة، وإلا تتحدث عند فتح تبويبها (بدون قراءة زيادة)
function loadTreasuryReport() {
    if (!loadedFinanceSheets.has('treasurySheet')) return Promise.resolve();
    const sh = document.getElementById('treasurySheet');
    if (sh && !sh.classList.contains('flex')) { window.__treasuryStale = true; return Promise.resolve(); }
    window.__treasuryStale = false;
    return loadTreasuryReportNow();
}

const FINANCE_SHEET_LOADERS = {
    treasurySheet: () => loadTreasuryReportNow(),
    salesSheet: () => loadSalesReport(),
    commissionsSheet: () => window.loadCommissionsReport && window.loadCommissionsReport(),
    salariesSheet: () => window.loadSalariesReport && window.loadSalariesReport(),
    empStmtSheet: () => window.loadEmpStatement && window.loadEmpStatement(),
    installmentsSheetTab: () => window.loadInstallmentsReport && window.loadInstallmentsReport(),
    booksSheet: () => window.__openBooks && window.__openBooks({ has: finHas, userName: () => finUserName, readProps: readSoldReservedProps })
};
window.ensureFinanceSheetLoaded = (sheetId) => {
    if (!finCanOpen(sheetId) || loadedFinanceSheets.has(sheetId)) return;
    const loader = FINANCE_SHEET_LOADERS[sheetId];
    if (loader) {
        loadedFinanceSheets.add(sheetId);
        try { loader(); } catch (_) {}
    }
};

window.switchFinanceSheet = (sheetId) => {
    if (!finCanOpen(sheetId)) { alert('لا تملك صلاحية فتح هذا التبويب.'); return; }
    document.querySelectorAll('.finance-sheet').forEach(el => { el.classList.remove('flex'); el.classList.add('hidden'); });
    document.querySelectorAll('.tab-btn').forEach(b => {
        b.classList.remove('active');
        if ((b.getAttribute('onclick') || '').includes("'" + sheetId + "'")) b.classList.add('active');
    });
    const sh = document.getElementById(sheetId);
    sh.classList.remove('hidden'); sh.classList.add('flex');
    if (typeof window.closeFilterMenu === 'function') window.closeFilterMenu();
    if (sheetId === 'treasurySheet' && window.__treasuryStale && loadedFinanceSheets.has('treasurySheet')) {
        window.__treasuryStale = false;
        loadTreasuryReportNow();
    }
    window.ensureFinanceSheetLoaded(sheetId);
};

// حراسة دوال الكتابة (بالإضافة لإخفاء الأزرار) + تأكيد قبل الحفظ
const finDenied = () => { alert('لا تملك صلاحية تنفيذ هذه العملية.'); };
const finRowNum = (tr, f) => { const c = tr && tr.querySelector('[data-field="' + f + '"]'); return c ? unformatMoney(c.innerText) : 0; };
const finRowTxt = (tr, f) => { const c = tr && tr.querySelector('[data-field="' + f + '"]'); return c ? c.innerText.trim() : ''; };
const FIN_CONFIRMS = {
    saveSalesExcelRow: (propId) => {
        const tr = document.getElementById('saleRow_' + propId);
        if (!tr) return true;
        return confirm('تأكيد حفظ تعديل بيانات الوحدة ' + finRowTxt(tr, 'code') + '؟\nالسعر: ' + formatMoney(finRowNum(tr, 'price')) + ' | المقدم: ' + formatMoney(finRowNum(tr, 'downPayment')) + ' | العميل: ' + finRowTxt(tr, 'buyer') + '\nالتعديل بيتكتب في بيانات الوحدة نفسها.');
    },
    saveExcelRow: (rowId) => {
        const tr = rowId === 'new' ? document.getElementById('newRow') : document.getElementById('row_' + rowId);
        if (!tr) return true;
        const d = finRowNum(tr, 'debit'), c = finRowNum(tr, 'credit');
        if ((d === 0 && c === 0) || (d > 0 && c > 0) || !finRowTxt(tr, 'date')) return true; // الدالة نفسها بتعرض رسالة الخطأ
        return confirm((rowId === 'new' ? 'تأكيد تسجيل قيد جديد' : 'تأكيد تعديل القيد') + ' بمبلغ ' + formatMoney(d > 0 ? d : c) + (d > 0 ? ' (مدين)' : ' (دائن)') + '؟\nالبيان: ' + finRowTxt(tr, 'desc') + '\nالتاريخ: ' + finRowTxt(tr, 'date'));
    },
    saveSalary: (rowId, userId, monthStr) => {
        const tr = document.getElementById('sal_' + rowId);
        if (!tr) return true;
        return confirm('تأكيد حفظ مرتب ' + finRowTxt(tr, 'empName') + ' لشهر ' + (monthStr || '') + '؟\nالأساسي: ' + formatMoney(finRowNum(tr, 'basic')) + '\nالراتب الأساسي هيتحدث كمان في ملف الموظف.');
    }
};
function installFinanceWriteGuards() {
    Object.keys(FIN_WRITE_GUARDS).forEach((fn) => {
        const orig = window[fn];
        if (typeof orig !== 'function' || orig.__finGuarded) return;
        const wrapped = function (...args) {
            if (!finAny(FIN_WRITE_GUARDS[fn])) return finDenied();
            if (FIN_CONFIRMS[fn] && !FIN_CONFIRMS[fn](...args)) return;
            return orig.apply(this, args);
        };
        wrapped.__finGuarded = true;
        window[fn] = wrapped;
    });
}

function applyFinanceAccess() {
    let css = '';
    if (!finHas('canManageExpenses')) {
        css += '#newRow{display:none !important}#salesTable td.no-print button,#treasuryTable td.no-print button{display:none !important}#salesTable .editable-cell,#treasuryTable .editable-cell{pointer-events:none}';
    }
    if (css) { const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st); }
    [['commissionsNameSearch', 'canSearchCommissionsByName'], ['salariesNameSearch', 'canSearchSalariesByName']].forEach(([id, k]) => { const el = document.getElementById(id); if (el) el.style.display = finHas(k) ? 'inline-block' : 'none'; });
    document.querySelectorAll('.tab-btn').forEach(btn => {
        const m = (btn.getAttribute('onclick') || '').match(/switchFinanceSheet\('([^']+)'\)/);
        if (m && !finCanOpen(m[1])) btn.style.display = 'none';
    });
    document.querySelectorAll('.finance-sheet').forEach(el => {
        if (!finCanOpen(el.id)) { el.classList.remove('flex'); el.classList.add('hidden'); }
    });
}

async function resolveFinanceAccess(user) {
    // قراءتين فقط: ملف المستخدم + رتبته (بدل قراءة كل المستخدمين والرتب)
    const uSnap = await getDoc(doc(db, 'users', user.uid));
    finUserName = uSnap.exists() ? String(uSnap.data().name || '').trim() : '';
    const rawRole = uSnap.exists() ? (uSnap.data().role || 'pending') : 'pending';
    const norm = String(rawRole).trim().toLowerCase();
    finIsAdmin = norm === 'admin' || (user.email || '').toLowerCase() === 'ym27891@gmail.com';
    finPerms = {};
    if (!finIsAdmin && !['customer', 'client', 'blocked', 'pending'].includes(norm)) {
        const rs = await getDocs(query(collection(db, 'roles'), where('name', '==', rawRole)));
        if (!rs.empty) finPerms = rs.docs[0].data().perms || {};
    }
    // معاينة رتبة: للأدمن فقط ويقلل الصلاحيات فقط (?preview=canManageCommissions,canManageSalaries)
    if (finIsAdmin) {
        const pv = new URLSearchParams(location.search).get('preview');
        if (pv !== null) { finIsAdmin = false; finPerms = {}; pv.split(',').map(s => s.trim()).filter(Boolean).forEach(k => { finPerms[k] = true; }); }
    }
}

/* فشل مؤقت (شبكة/مهلة/سيرفر مشغول) مش رفض صلاحية: كان أي إيرور هنا بيتحول لـ«مش أدمن»
   وبيطرده من الصفحة برسالة صلاحيات. نفس فكرة isTransient في hr.js. */
function finIsTransient(e) {
    const c = String((e && (e.code || e.message)) || '');
    return /unavailable|deadline-exceeded|internal|resource-exhausted|cancelled|network-request-failed|offline|timeout/i.test(c);
}
function finHideRetry() {
    const b = document.getElementById('finBootErr');
    if (b && b.parentNode) b.parentNode.removeChild(b);
}
function finShowRetry(e, user) {
    try { document.body.style.visibility = 'visible'; } catch (err) { }
    let box = document.getElementById('finBootErr');
    if (!box) {
        box = document.createElement('div');
        box.id = 'finBootErr';
        box.style.cssText = 'position:fixed;inset:0;z-index:99999;display:flex;align-items:center;justify-content:center;background:rgba(243,244,246,.96);direction:rtl;font-family:Cairo,system-ui,sans-serif;padding:16px';
        document.body.appendChild(box);
    }
    const code = String((e && (e.code || e.message)) || e).slice(0, 120);
    box.innerHTML = '<div style="max-width:460px;background:#fff;border:1px solid #e2e0da;border-radius:14px;padding:22px;text-align:center;color:#5b5b57;line-height:1.9">' +
        '<b style="display:block;margin-bottom:6px;color:#2b2b28;font-size:15px">تعذر الاتصال بالسيرفر</b>' +
        'الصفحة محتاجة اتصال بقاعدة البيانات. البيانات والصلاحيات ما اتقرتش، فمفيش أي حكم على صلاحيتك.' +
        '<details style="margin-top:10px;font-size:11px;color:#8a8a84"><summary style="cursor:pointer;outline:none">تفاصيل</summary><div style="margin-top:6px;direction:ltr">' + code + '</div></details>' +
        '<button type="button" id="finRetryBtn" style="margin-top:14px;background:#4f6f8f;color:#fff;border:1px solid #3d5a78;border-radius:10px;padding:9px 22px;font-size:13px;font-weight:700;cursor:pointer;font-family:inherit">إعادة المحاولة</button>' +
        '</div>';
    const btn = document.getElementById('finRetryBtn');
    if (btn) btn.onclick = function () { finHideRetry(); finBoot(user); };
}
async function finBoot(user) {
    try {
        await resolveFinanceAccess(user);
    } catch (e) {
        if (finIsTransient(e)) { finShowRetry(e, user); return; }
        console.error('finance access', e);
        finIsAdmin = false; finPerms = {};
    }
    finReady = true;
    const first = FIN_TAB_ORDER.find(finCanOpen);
    if (!first) {
        alert('عفواً، ليس لديك صلاحية دخول الإدارة المالية.');
        window.location.replace('index.html');
        return;
    }
    finHideRetry();
    installFinanceWriteGuards();
    applyFinanceAccess();
    document.body.style.visibility = 'visible';
    window.switchFinanceSheet(first);
}
onAuthStateChanged(auth, (user) => {
    if (!user) { window.location.replace('index.html'); return; }
    finBoot(user);
});


