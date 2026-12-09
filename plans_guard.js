// حارس أنظمة السداد: كتابة آمنة + سجل نسخ احتياطية حقيقي (آخر 15 نسخة) + تسجيل كل إضافة وحذف.
// بيحل محل add/delete القديمة: دايماً بيقرأ الأنظمة من السيرفر قبل أي كتابة، ومبيكتبش فوق قايمة أقدم.
import { db } from './firebase-config.js';
import { doc, getDocFromServer, updateDoc } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";

const PLANS_REF = () => doc(db, 'settings', 'paymentPlans');
const CFG_REF = () => doc(db, 'settings', 'companyConfig');
const HISTORY_MAX = 15;
let busy = false;

async function serverPlans() {
    const snap = await getDocFromServer(PLANS_REF());
    if (!snap.exists()) throw new Error('ملف أنظمة السداد مش موجود على السيرفر');
    const d = snap.data() || {};
    return Array.isArray(d.plans) ? d.plans : [];
}

function actor() {
    return window.currentAgentName || window.currentUserEmail || 'مستخدم النظام';
}

async function audit(title, details) {
    try { if (typeof window.logSecretAudit === 'function') await window.logSecretAudit(title, details); } catch (e) {}
}

// نسخة في السجل: بتضيف نسخة جديدة بس لو القايمة اتغيرت، ومبتمسحش غير أقدم نسخة بعد 15.
async function pushHistory(plans, action) {
    try {
        if (!Array.isArray(plans) || plans.length === 0) return;
        const snap = await getDocFromServer(CFG_REF());
        const data = snap.exists() ? snap.data() : {};
        const hist = Array.isArray(data.paymentPlansHistory) ? data.paymentPlansHistory.slice() : [];
        const sig = JSON.stringify(plans);
        if (hist.length && JSON.stringify(hist[hist.length - 1].plans) === sig) return;
        hist.push({ at: new Date().toISOString(), by: actor(), action: String(action || ''), count: plans.length, plans });
        while (hist.length > HISTORY_MAX) hist.shift();
        const oldBackup = Array.isArray(data.paymentPlansBackup) ? data.paymentPlansBackup : [];
        const upd = { paymentPlansHistory: hist, paymentPlansBackupUpdatedAt: new Date().toISOString() };
        // النسخة الكبيرة متتبدلش بنسخة أصغر
        if (plans.length >= oldBackup.length) upd.paymentPlansBackup = plans;
        await updateDoc(CFG_REF(), upd);
    } catch (e) { console.warn('plans history warning', e); }
}

// قديم: كان بيكتب نسخة من اللي في الشاشة (ممكن تبقى قديمة). دلوقتي مبيعملش حاجة.
window.backupPaymentPlansNow = async () => {};

function canManage() {
    return window.currentUserRole === 'admin' || !!(window.myPermissions && window.myPermissions.canManagePlans);
}

const safeAdd = async () => {
    if (!canManage()) return alert('عفواً، مفيش عندك صلاحية تعديل أنظمة السداد.');
    if (busy) return;
    const name = (document.getElementById('admin_plan_name')?.value || '').trim();
    const down = parseFloat(document.getElementById('admin_plan_down')?.value) || 0;
    const months = parseInt(document.getElementById('admin_plan_months')?.value) || 0;
    if (!name) return alert('أدخل اسم النظام');
    const periodic = [];
    document.querySelectorAll('.admin-periodic-row').forEach(row => {
        const pct = parseFloat(row.querySelector('.admin-pay-pct')?.value) || 0;
        const afterMonths = parseInt(row.querySelector('.admin-pay-months')?.value) || 0;
        if (pct > 0 && afterMonths > 0) periodic.push({ pct, afterMonths });
    });
    busy = true;
    try {
        const fresh = await serverPlans();
        const newPlan = { id: Date.now().toString(), name, downPct: down, months, periodic };
        await pushHistory(fresh, 'قبل إضافة: ' + name);
        const list = [...fresh, newPlan];
        await updateDoc(PLANS_REF(), { plans: list });
        ['admin_plan_name', 'admin_plan_down', 'admin_plan_months'].forEach(id => { const e = document.getElementById(id); if (e) e.value = ''; });
        const pl = document.getElementById('admin_plan_periodic_list'); if (pl) pl.innerHTML = '';
        await pushHistory(list, 'إضافة: ' + name);
        await audit('إضافة نظام سداد 💳', `إضافة نظام سداد: (${name} - مقدم ${down}% - ${months} شهر - ${periodic.length} دفعات استثنائية) - الإجمالي بعد الإضافة ${list.length}`);
    } catch (e) {
        alert('مقدرتش أحفظ النظام (مفيش اتصال مؤكد بالسيرفر). متغيرش حاجة. جرب تاني. ' + (e && e.message ? e.message : ''));
    } finally { busy = false; }
};
safeAdd._wrappedAudit = true; safeAdd._guard = true;

const safeDelete = async (id) => {
    if (!canManage()) return alert('عفواً، مفيش عندك صلاحية تعديل أنظمة السداد.');
    if (busy) return;
    if (!confirm('متأكد من حذف النظام ده؟')) return;
    busy = true;
    try {
        const fresh = await serverPlans();
        const target = fresh.find(p => p.id === id);
        if (!target) return alert('النظام ده مش موجود على السيرفر (يمكن اتحذف قبل كده). حدّث الصفحة.');
        const list = fresh.filter(p => p.id !== id);
        if (list.length === 0 && !confirm('ده آخر نظام سداد. لو حذفته مش هيفضل أي نظام. تكمل؟')) return;
        await pushHistory(fresh, 'قبل حذف: ' + target.name);
        await updateDoc(PLANS_REF(), { plans: list });
        await pushHistory(list, 'حذف: ' + target.name);
        await audit('حذف نظام سداد 🗑️', `حذف نظام السداد: (${target.name} - ${target.downPct}% - ${target.months} شهر) - المتبقي ${list.length}`);
    } catch (e) {
        alert('مقدرتش أحذف (مفيش اتصال مؤكد بالسيرفر). متغيرش حاجة. ' + (e && e.message ? e.message : ''));
    } finally { busy = false; }
};
safeDelete._wrappedAudit = true; safeDelete._guard = true;

// زرار "استرجاع وتأمين الأنظمة المفقودة": بيضيف للأنظمة الموجودة أي نظام ناقص من سجل النسخ (مش بيمسح حاجة)
const safeRecover = async () => {
    if (!canManage()) return alert('عفواً، مفيش عندك صلاحية.');
    if (busy) return;
    busy = true;
    try {
        const fresh = await serverPlans();
        const names = new Set(fresh.map(p => String(p.name || '').trim()));
        const cfg = await getDocFromServer(CFG_REF());
        const data = cfg.exists() ? cfg.data() : {};
        const sources = [];
        (Array.isArray(data.paymentPlansHistory) ? data.paymentPlansHistory : []).slice().reverse().forEach(h => sources.push(...(Array.isArray(h.plans) ? h.plans : [])));
        sources.push(...(Array.isArray(data.paymentPlansBackup) ? data.paymentPlansBackup : []));
        const missing = [];
        sources.forEach(p => {
            const n = String((p && p.name) || '').trim();
            if (n && !names.has(n)) { names.add(n); missing.push(p); }
        });
        if (!missing.length) return alert('ℹ️ مفيش أنظمة ناقصة في سجل النسخ الاحتياطية.');
        if (!confirm(`هيتم إرجاع ${missing.length} نظام ناقص: \n` + missing.map(p => p.name).join('\n') + '\nتكمل؟')) return;
        const list = [...fresh, ...missing];
        await pushHistory(fresh, 'قبل الاسترجاع');
        await updateDoc(PLANS_REF(), { plans: list });
        await pushHistory(list, 'استرجاع ' + missing.length + ' نظام');
        await audit('استرجاع أنظمة السداد 🛡️', `تم استرجاع (${missing.length}) نظام سداد من سجل النسخ: ${missing.map(p => p.name).join(' | ')}`);
        alert(`✅ تم استرجاع ${missing.length} نظام.`);
    } catch (e) {
        alert('حدث خطأ أثناء الاسترجاع: ' + (e && e.message ? e.message : e));
    } finally { busy = false; }
};
safeRecover._guard = true;

// لما تفتح شاشة أنظمة السداد: نحدّث القايمة من السيرفر (الكاش ممكن يكون قديم لحد 6 ساعات)
const origToggle = window.togglePaymentPlansModal;
window.togglePaymentPlansModal = function (...a) {
    const r = origToggle ? origToggle.apply(this, a) : undefined;
    (async () => {
        try {
            const snap = await getDocFromServer(PLANS_REF());
            if (!snap.exists()) return;
            const d = snap.data() || {};
            window.paymentPlansStore = Array.isArray(d.plans) ? d.plans : [];
            if (d.cashDiscount !== undefined) window.cashDiscountStore = d.cashDiscount;
            if (typeof window.renderPaymentPlansAdmin === 'function') window.renderPaymentPlansAdmin();
            if (typeof window.populateCalculatorPlans === 'function') window.populateCalculatorPlans();
        } catch (e) {}
    })();
    return r;
};

function install() {
    window.addPaymentPlan = safeAdd;
    window.deletePaymentPlan = safeDelete;
    window.recoverAndBackupPaymentPlans = safeRecover;
    window.backupPaymentPlansNow = async () => {};
}
install();
// لو ملف تاني (features.js) غلّف الدوال بعد تحميله، نرجّعها تاني مرة واحدة
window.addEventListener('load', () => { setTimeout(install, 2500); });
