// admin.js

/* اسم الموظف في سجلات النشاطات: الوثائق القديمة فيها القيمة الحرفية "undefined" أو
   "undefined (employee)"، وساعات فاضية. بنعرضها "مجهول" بدل الكلمة نفسها.
   عرض بس — مفيش أي تعديل على الوثائق المخزنة. */
window.auditActorLabel = window.auditActorLabel || function (v) {
    var s = (v === null || v === undefined) ? '' : String(v).trim();
    if (!s) return 'مجهول';
    if (/^(undefined|null|nan)(\s*\([^)]*\))?$/i.test(s)) return 'مجهول';
    return s;
};

window.auditActorPick = window.auditActorPick || function () {
    for (var i = 0; i < arguments.length; i++) {
        var v = arguments[i];
        var s = (v === null || v === undefined) ? '' : String(v).trim();
        if (!s) continue;
        if (/^(undefined|null|nan)$/i.test(s)) continue;
        return s;
    }
    return '';
};
import('./commission_effective.js').catch(() => {});
import { db, auth } from './firebase-config.js';
import { collection, addDoc, updateDoc, doc, deleteDoc, serverTimestamp, query, orderBy, limit, onSnapshot as __rawOnSnapshot, where, writeBatch, getDocs, getDoc } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";
const onSnapshot = (window.__aqariSnapWrap ? window.__aqariSnapWrap(__rawOnSnapshot, "admin") : __rawOnSnapshot);

// 🧹 مصدر واحد لمسح بقايا البيعة من أي وحدة بتخرج من (تم البيع / تم الحجز): كل مسار بيكتب الحالة لازم يستخدمه.
// بيرجع قيم عادية بس (مفيش أي sentinel) عشان تتكتب في الفايربيز وتتحط في الذاكرة بنفس الشكل.
window.saleResiduePayload = () => {
    const p = {};
    ['saleDate', 'saleMonth', 'statusDate', 'statusMonth', 'date', 'month', 'statusDateTime',
     'buyerName', 'buyerPhone', 'salesName', 'agentName', 'teamName', 'commissionSource', 'commissionSourceLabel',
     'brokerName', 'contractDate'].forEach(k => { p[k] = ''; });
    ['salesComm', 'commission', 'salesCommission', 'agentCommission', 'comm', 'sComm',
     'tlComm', 'tlCommission', 'teamCommission', 'sales1Comm', 'sales2Comm', 'brokerCommission',
     'priceAtSale', 'statusTimestamp', 'downPaymentReceived'].forEach(k => { p[k] = 0; });
    return p;
};

const unformatMoney = window.unformatMoney;
const formatMoney = window.formatMoney;
const cleanToEngNum = window.cleanToEngNum;
const addLog = window.addLog;
const esc = (v) => (window.escapeHtml ? window.escapeHtml(v) : String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])));

// 🎯 [إدارة إعدادات الحساب والأمان - SaaS Profile Settings] 🎯
window.openProfileEdit = () => {
    document.getElementById('setupAgentNameInput').value = window.currentAgentName || '';
    document.getElementById('setupAgentPhoneInput').value = window.currentAgentPhone !== '01000000000' ? window.currentAgentPhone : '';
    document.getElementById('setupAgentWsInput').value = window.currentAgentWhatsapp !== '201000000000' ? window.currentAgentWhatsapp : '';
    
    // 💡 سحب الإيميل بشكل مؤكد وعرضه في الشاشة
    const emailInput = document.getElementById('setupAgentEmailInput');
    if (emailInput) {
        emailInput.value = (auth && auth.currentUser) ? auth.currentUser.email : (window.currentUserEmail || 'غير مسجل');
    }

    document.getElementById('newProfilePass').value = '';
    document.getElementById('twoFactorToggle').checked = false;
    document.getElementById('twoFactorSetupDiv').classList.add('hidden');

    document.getElementById('nameSetupModal').style.display = 'flex';
};

// 💡 تغيير الباسورد المباشر من الداخل مع دعم إعادة المصادقة الأمنية
window.changeAgentPassword = async () => {
    const newPass = document.getElementById('newProfilePass').value;
    if(newPass.length < 6) return window.showToast("كلمة المرور يجب أن تكون 6 أحرف أو أرقام على الأقل", "error");

    if(typeof window.showLoader === 'function') window.showLoader();
    try {
        const { updatePassword, EmailAuthProvider, reauthenticateWithCredential } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js");
        
        try {
            await updatePassword(auth.currentUser, newPass);
            window.showToast("✅ تم تغيير كلمة المرور بنجاح!", "success");
            document.getElementById('newProfilePass').value = '';
        } catch(e) {
            // 💡 حل ذكي: لو الجلسة قديمة، هيطلب الباسورد القديم في بوب-أب سريع ويأكد التغيير فوراً
            if(e.code === 'auth/requires-recent-login') {
                const oldPass = prompt("🔒 حماية النظام: يرجى إدخال كلمة المرور (الحالية) لتأكيد هويتك قبل التغيير:");
                if(oldPass) {
                    const credential = EmailAuthProvider.credential(auth.currentUser.email, oldPass);
                    await reauthenticateWithCredential(auth.currentUser, credential);
                    await updatePassword(auth.currentUser, newPass);
                    window.showToast("✅ تم تغيير كلمة المرور بنجاح!", "success");
                    document.getElementById('newProfilePass').value = '';
                } else {
                    window.showToast("تم إلغاء تغيير كلمة المرور", "error");
                }
            } else {
                throw e; // لو خطأ تاني يعرضه في הـ catch الأساسي
            }
        }
    } catch(e) {
        alert("حدث خطأ: " + e.message);
    } finally {
        if(typeof window.hideLoader === 'function') window.hideLoader();
    }
};
window.toggle2FA = async (checkbox) => {
    const div = document.getElementById('twoFactorSetupDiv');
    if(checkbox.checked) {
        div.classList.remove('hidden');
        
        // جلب الإيميل وعرضه في الشاشة
        const currentEmail = auth.currentUser ? auth.currentUser.email : (window.currentUserEmail || 'غير مسجل');
        document.getElementById('displayUserEmailForVerify').innerText = currentEmail;
        
        // التحقق الذكي: لو هو أصلًا موثق إيميله، هنقوله إن حسابك محمي خلاص ومش محتاج يبعت رسايل
        if (auth.currentUser && auth.currentUser.emailVerified) {
            document.getElementById('emailVerifyBox').innerHTML = `
            <div class="bg-emerald-50 dark:bg-emerald-900/20 p-4 rounded-xl border border-emerald-200 dark:border-emerald-800/50 text-center w-full shadow-sm">
                <span class="text-3xl block mb-2">🛡️</span>
                <p class="text-emerald-700 dark:text-emerald-400 font-black text-sm mb-1">حسابك موثق ومحمي بالفعل!</p>
                <p class="text-[10px] text-emerald-600 dark:text-emerald-500 font-bold">${currentEmail}</p>
            </div>`;
        }
    } else {
        div.classList.add('hidden');
    }
};

window.sendEmailVerificationLink = async () => {
    if(typeof window.showLoader === 'function') window.showLoader();
    try {
        const { sendEmailVerification } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js");
        
        if (auth.currentUser) {
            await sendEmailVerification(auth.currentUser);
            
            // تغيير شكل الشاشة بعد إرسال الرابط للعميل
            document.getElementById('emailVerifyBox').innerHTML = `
            <div class="bg-blue-50 dark:bg-blue-900/20 p-4 rounded-xl border border-blue-200 dark:border-blue-800/50 text-center w-full shadow-sm">
                <span class="text-3xl block mb-2">📩</span>
                <p class="text-blue-700 dark:text-blue-400 font-black text-sm mb-1">تم إرسال رابط التوثيق!</p>
                <p class="text-[10px] text-blue-600 dark:text-blue-500 font-bold leading-relaxed">افتح صندوق الوارد (أو مجلد الرسائل المزعجة Spam) في بريدك الإلكتروني، واضغط على الرابط لتوثيق وتأمين حسابك.</p>
            </div>`;
            window.showToast("تم إرسال الرابط إلى بريدك الإلكتروني بنجاح 📧", "success");
        } else {
            window.showToast("جلسة المستخدم غير صالحة، يرجى عمل Refresh للصفحة.", "error");
        }
    } catch(e) {
        console.error("Email Verify Error: ", e);
        if (e.code === 'auth/too-many-requests') {
            window.showToast("تم إرسال طلبات كثيرة، يرجى الانتظار قليلاً.", "error");
        } else {
            window.showToast("حدث خطأ أثناء الإرسال! " + e.message, "error");
        }
    } finally {
        if(typeof window.hideLoader === 'function') window.hideLoader();
    }
};

window.saveAgentNameSetup = async () => {
    const name = document.getElementById('setupAgentNameInput').value.trim();
    const phone = document.getElementById('setupAgentPhoneInput').value.trim();
    const ws = document.getElementById('setupAgentWsInput').value.trim();
    
    if(!name || !phone || !ws) { 
        if(typeof window.showToast === 'function') return window.showToast("برجاء استكمال بيانات التواصل الأساسية!", "error");
        else return alert("أدخل بياناتك كاملة!"); 
    }
    
    if (!auth || !auth.currentUser) {
        return alert("خطأ: الجلسة غير نشطة، برجاء عمل ريفريش للصفحة.");
    }

    if(typeof window.showLoader === 'function') window.showLoader();
    try {
        const { doc, updateDoc } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
        await updateDoc(doc(db, 'users', auth.currentUser.uid), { 
            name: name, 
            phone: phone, 
            whatsapp: ws 
        });
        
        window.currentAgentName = name;
        window.currentAgentPhone = phone;
        window.currentAgentWhatsapp = ws;
        
        document.getElementById('nameSetupModal').style.display = 'none';
        
        if(typeof window.showToast === 'function') window.showToast('✅ تم حفظ وتحديث بياناتك بنجاح!', 'success');
        
        if(document.getElementById('agentDashNameVIP')) {
            document.getElementById('agentDashNameVIP').innerText = name;
        }
    } catch (error) {
        console.error("Setup Error:", error);
        if(typeof window.showToast === 'function') window.showToast("حدث خطأ أثناء الحفظ!", "error");
    } finally {
        if(typeof window.hideLoader === 'function') window.hideLoader();
    }
};

window.openMap = () => {
    if(!window.currentAgentName || currentAgentPhone === "01000000000") {
        alert("برجاء إعداد بياناتك أولاً من زر 'بياناتي 👤' ليتم توليد اللينك باسمك!");
        window.openProfileEdit();
        return;
    }
    const mapPageUrl = "map.html"; 
    const params = { sn: window.currentAgentName, sp: currentAgentPhone, sw: currentAgentWhatsapp, mode: 'sales' };
    const encoded = btoa(unescape(encodeURIComponent(JSON.stringify(params))));
    const finalLink = `${mapPageUrl}?v=${encoded}`;
    window.location.href = finalLink;
};

window.togglePaymentPlansModal = () => {
    const m = document.getElementById('paymentPlansModal');
    if(m) m.style.display = (m.style.display === 'none' || m.style.display === '') ? 'flex' : 'none';
};

window.saveCashDiscount = async () => {
    let v = parseFloat(document.getElementById('admin_cash_discount').value) || 0;
    await updateDoc(doc(db, 'settings', 'paymentPlans'), { cashDiscount: v });
    if(window.addLog) window.addLog(`تعديل خصم الكاش إلى ${v}%`);
    alert('تم حفظ نسبة الخصم بنجاح!');
};

window.addAdminPlanPeriodicRow = () => {
    const container = document.getElementById('admin_plan_periodic_list');
    const rowId = 'admin_pay_' + Date.now();
    const html = `
    <div id="${rowId}" class="flex gap-1 items-center bg-white p-1.5 rounded border border-purple-100 admin-periodic-row">
        <input type="number" placeholder="النسبة %" class="admin-pay-pct w-1/2 border border-slate-200 p-1.5 rounded text-[10px] text-center outline-none focus:border-purple-500 eng-num">
        <input type="number" placeholder="بعد كام شهر؟" class="admin-pay-months w-1/2 border border-slate-200 p-1.5 rounded text-[10px] text-center outline-none focus:border-purple-500 eng-num">
        <button type="button" onclick="document.getElementById('${rowId}').remove()" class="text-red-500 hover:text-red-700 font-bold px-2">&times;</button>
    </div>`;
    container.insertAdjacentHTML('beforeend', html);
};

window.addPaymentPlan = async () => {
    let name = document.getElementById('admin_plan_name').value;
    let down = parseFloat(document.getElementById('admin_plan_down').value) || 0;
    let months = parseInt(document.getElementById('admin_plan_months').value) || 0;
    if(!name) return alert('أدخل اسم النظام');
    
    // تجميع الدفعات الاستثنائية
    let periodic = [];
    document.querySelectorAll('.admin-periodic-row').forEach(row => {
        let pct = parseFloat(row.querySelector('.admin-pay-pct').value) || 0;
        let afterMonths = parseInt(row.querySelector('.admin-pay-months').value) || 0;
        if (pct > 0 && afterMonths > 0) {
            periodic.push({ pct, afterMonths });
        }
    });

    let newPlans = [...paymentPlansStore, {id: Date.now().toString(), name, downPct: down, months, periodic}];
    await updateDoc(doc(db, 'settings', 'paymentPlans'), { plans: newPlans });
    
    if(document.getElementById('admin_plan_name')) document.getElementById('admin_plan_name').value = '';
    if(document.getElementById('admin_plan_down')) document.getElementById('admin_plan_down').value = '';
    if(document.getElementById('admin_plan_months')) document.getElementById('admin_plan_months').value = '';
    if(document.getElementById('admin_plan_periodic_list')) document.getElementById('admin_plan_periodic_list').innerHTML = '';
    
    if(window.addLog) window.addLog(`إضافة نظام سداد جديد: ${name}`);
};

window.deletePaymentPlan = async (id) => {
    if(confirm('متأكد من حذف النظام ده؟')) {
        let newPlans = paymentPlansStore.filter(p => p.id !== id);
        await updateDoc(doc(db, 'settings', 'paymentPlans'), { plans: newPlans });
    }
};

window.renderPaymentPlansAdmin = () => {
    if(!window.myPermissions.canManagePlans) return;
    if(document.getElementById('admin_cash_discount')) document.getElementById('admin_cash_discount').value = cashDiscountStore;
    const list = document.getElementById('admin_plans_list');
    if(!list) return;
    list.innerHTML = paymentPlansStore.map(p => {
        let periodicText = (p.periodic && p.periodic.length > 0) 
            ? `<br><span class="text-[9px] text-purple-600 block mt-0.5">➕ ${p.periodic.length} دفعات استثنائية ضمن النظام</span>` 
            : '';
        return `
        <div class="bg-purple-50 border border-purple-200 px-3 py-2 rounded-lg text-xs text-purple-900 flex items-center justify-between shadow-sm font-black w-full mb-1">
            <div class="flex-1">
                <span>📅 ${esc(p.name)} <span class="text-slate-500 font-normal ml-1">(${p.downPct}% مقدم - ${p.months} شهر)</span></span>
                ${periodicText}
            </div>
            <button onclick="window.deletePaymentPlan('${p.id}')" class="text-red-500 hover:text-red-700 bg-white border px-2 py-1 rounded text-[10px] shadow-sm ml-2">حذف</button>
        </div>`;
    }).join('');
};

window.handleStatusChangeTrigger = (id, value, code) => {
    const canChangeAny = (currentUserRole === 'admin' || window.myPermissions.canChangeStatus);
    if (!canChangeAny) return window.showToast('عفواً، لا تملك صلاحية تعديل هذه الحالة.', 'error');
    
    const propObj = (window.dataStore || []).find(p => p.id === id);
    const price = propObj ? (Number(propObj.priceAtSale) || Number(propObj.price) || 0) : 0;
    
    window.currentPendingStatus = { id, value, code, price, area: propObj ? propObj.area : '' };

  // 🌟 لو اختار "تم الحجز" -> نفتح استمارة الحجز الفخمة
        if (value === 'تم الحجز') {
            document.getElementById('res_propId').value = id;
            document.getElementById('res_code').innerText = code;
            document.getElementById('res_area').innerText = propObj ? propObj.area : '';
            document.getElementById('res_size').innerText = propObj ? propObj.size : '';
            document.getElementById('res_floor').innerText = propObj ? (propObj.officialFloor || propObj.floor) : '';
            document.getElementById('res_basePrice').innerText = window.formatMoney(price);
            document.getElementById('res_sales_name').value = window.currentAgentName || '';
            
            // إعادة تعيين الخانة الخاصة بمجلس الإدارة
            const isBoardChkRes = document.getElementById('isBoardDealRes');
            if(isBoardChkRes) {
                isBoardChkRes.checked = false;
                if(document.getElementById('resCustomerDataWrapper')) document.getElementById('resCustomerDataWrapper').style.display = 'grid';
                if(document.getElementById('resSalesNameWrapper')) document.getElementById('resSalesNameWrapper').style.display = 'block';
            }

            // تفريغ الخانات القديمة
            ['res_c_name', 'res_c_phone', 'res_c_job', 'res_c_address', 'res_c_nat', 'res_garage_price', 'res_garage_date', 'res_maint_price', 'res_maint_date', 'res_booking_amt', 'res_down_total'].forEach(id => {
                if(document.getElementById(id)) document.getElementById(id).value = '';
            });

            document.getElementById('reservationFormModal').style.display = 'flex';
        }
    // 🌟 لو اختار "تم البيع" -> نفتح شاشة البيع الكاملة ونسحب الداتا أوتوماتيك لو كان حاجز قبلها
    else if (value === 'تم البيع') {
        let savedBuyer = propObj && propObj.reservationData ? propObj.reservationData.clientName : (propObj?.buyerName || '');
        let savedPhone = propObj && propObj.reservationData ? propObj.reservationData.clientPhone : (propObj?.buyerPhone || '');
        let savedSales = propObj && propObj.reservationData ? propObj.reservationData.salesName : (propObj?.salesName || window.currentAgentName || '');
        let savedDown = propObj && propObj.reservationData ? propObj.reservationData.downTotal : (propObj?.downPaymentReceived || '');

        if (typeof window.openStatusModal === 'function') {
            window.openStatusModal(id, savedBuyer, savedPhone, savedSales);
        } else if (document.getElementById('statusDetailsModal')) {
            document.getElementById('statusDetailsModal').style.display = 'flex';
        }

        if(document.getElementById('downPaymentInput')) document.getElementById('downPaymentInput').value = savedDown ? window.formatMoney(savedDown) : '';
        if(document.getElementById('contractDateInput')) document.getElementById('contractDateInput').value = ''; 
        if(document.getElementById('sharedFirstPct')) document.getElementById('sharedFirstPct').value = '50'; 
        if(document.getElementById('sharedPercentageWrapper')) document.getElementById('sharedPercentageWrapper').style.display = 'none';
        if(document.getElementById('salePaymentsContainer')) document.getElementById('salePaymentsContainer').innerHTML = '';
        
        const commSourceWrapper = document.getElementById('commissionSourceWrapper');
        if (commSourceWrapper) commSourceWrapper.style.display = 'block';
        const contractWrapper = document.getElementById('contractDateWrapper');
        if(contractWrapper) contractWrapper.style.display = 'none';
        if(document.getElementById('downPaymentWrapper')) document.getElementById('downPaymentWrapper').style.display = 'block';
    } 
    else {
        // لو رجعها "متاح" أو "معلق": تنظيف كامل للوحدة (بيانات البيعة + أعلام العمولة + الأقساط اليتيمة) وتحديث فوري للذاكرة
        (async () => {
            try {
                const { doc, updateDoc, collection, query, where, getDocs, writeBatch } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
                const resetPayload = {
                    ...window.saleResiduePayload(), status: value, salesName: '', agentName: '', buyerName: '', buyerPhone: '', statusDate: '', teamName: '', commissionSource: '', salesComm: 0, commission: 0, tlComm: 0, sharedFirstPct: 50, contractDate: '', downPaymentReceived: 0, isCommPaid: false, isCommissionPaid: false, commissionCanceled: false, installmentsSchedule: [], reservationData: null, customerCredit: 0, customerCreditAlloc: []
                };
                // قاعدة يوسف: تأكيد قبل أي كتابة، وأقساط العميل تفضل زي ما هي لحد ما الوحدة تتباع تاني
                const _prev = (window.dataStore || []).find(x => x && x.id === id);
                const _wasSold = !!_prev && (_prev.status === 'تم البيع' || _prev.status === 'تم الحجز');
                if (_wasSold) {
                    if (!confirm(`⚠️ إرجاع الوحدة ${code} لـ (${value}) هيمسح بيانات البيع/الحجز من الوحدة ويسجلها في الإلغاءات.\nأقساط العميل في المالية مش هتتحذف، وهتفضل زي ما هي لحد ما الوحدة تتباع تاني.\n\nمتابعة؟`)) {
                        if (typeof window.renderTable === 'function') window.renderTable();
                        return;
                    }
                }
                const _rb = writeBatch(db);
                _rb.update(doc(db,'properties',id), resetPayload);
                if (_wasSold) {
                    _rb.set(doc(db, 'cancellations', 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8)), {
                        code: code || _prev.code || '',
                        area: _prev.area || '',
                        salesName: _prev.salesName || '',
                        buyerName: _prev.buyerName || '',
                        reason: 'إرجاع الوحدة لحالة (' + value + ') من شاشة تغيير الحالة',
                        previousStatus: _prev.status || '',
                        installmentsKept: true,
                        date: new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().split('T')[0]
                    });
                }
                await _rb.commit();
                if (_wasSold && typeof window.logSecretAudit === 'function') {
                    try { await window.logSecretAudit('إرجاع وحدة مباعة/محجوزة 🔄', `الوحدة ${code}: رجعت لـ ${value} مع الإبقاء على أقساط العميل في المالية لحد البيع التالي`); } catch (_) {}
                }

                // ⚡ تحديث الذاكرة المحلية وكاش المباع فوراً حتى تنعكس الحالة في نفس اللحظة
                if (Array.isArray(window.dataStore)) {
                    const p = window.dataStore.find(x => x && x.id === id);
                    if (p) Object.assign(p, resetPayload);
                }
                if (window.soldAndBookedCache instanceof Map) {
                    window.soldAndBookedCache.delete(id);
                    try {
                        localStorage.setItem('aqari_demo1e387::aqari_sold_booked_cache_v5', JSON.stringify(Array.from(window.soldAndBookedCache.values())));
                        localStorage.setItem('aqari_demo1e387::aqari_sold_booked_cache_ts_v5', String(Date.now()));
                    } catch (_) {}
                }
                try { sessionStorage.removeItem('aqari_demo1e387::realstate_properties_cache_v1'); } catch (_) {}
                if (typeof window.renderTable === 'function') window.renderTable();
                if (typeof window.updateDashboardPulse === 'function') window.updateDashboardPulse();
                if(window.addLog) window.addLog(`تحديث ${code} لـ ${value}`);
            } catch (err) {
                alert('حدث خطأ أثناء تحديث الحالة: ' + err.message);
            }
        })();
    }
};

window.addSalePaymentRow = () => {
    const container = document.getElementById('salePaymentsContainer');
    const rowId = 'pay_' + Date.now();
    const html = `
    <div id="${rowId}" class="flex gap-1 items-center bg-slate-50 p-1.5 rounded border border-slate-200 payment-row">
        <input type="number" placeholder="القيمة" class="pay-val w-1/3 border border-slate-200 p-1.5 rounded text-[10px] text-center outline-none focus:border-green-500 eng-num">
        <select class="pay-type w-1/4 border border-slate-200 p-1.5 rounded text-[10px] font-bold outline-none cursor-pointer">
            <option value="val">مبلغ</option>
            <option value="pct">%</option>
        </select>
        <input type="number" placeholder="بعد كام شهر؟" class="pay-months w-1/3 border border-slate-200 p-1.5 rounded text-[10px] text-center outline-none focus:border-green-500 eng-num">
        <button type="button" onclick="document.getElementById('${rowId}').remove()" class="text-red-500 hover:text-red-700 font-bold px-2">&times;</button>
    </div>`;
    container.insertAdjacentHTML('beforeend', html);
};
window.currentCancelId = null;
window.currentCancelCode = null;
window.currentCancelArea = null;
window.currentCancelSales = null;
window.currentCancelBuyer = null;

window.resetPropertyStatusFromReport = (id, code, area, sales, buyer) => {
    window.currentCancelId = id;
    window.currentCancelCode = code;
    window.currentCancelArea = area;
    window.currentCancelSales = sales;
    window.currentCancelBuyer = buyer;

    if(document.getElementById('cancelReasonInput')) {
        document.getElementById('cancelReasonInput').value = '';
    }
    
    const cancelModal = document.getElementById('cancelReasonModal');
    if(cancelModal) {
        cancelModal.style.display = 'flex';
        cancelModal.style.zIndex = '999999'; 
    }
};

window.editSalesNameByAdmin = async (id, currentName) => {
    if (window.currentUserRole !== 'admin' && !(window.myPermissions && window.myPermissions.canEditProp)) return window.showToast('عفواً، لا تملك صلاحية.', 'error');
    
    const newName = prompt("تعديل اسم السيلز لـ:", currentName);
    if (newName !== null && newName.trim() !== "") {
        await updateDoc(doc(db, 'properties', id), { salesName: newName.trim() });
        if(window.addLog) window.addLog(`تم تعديل اسم السيلز للوحدة من ${currentName} إلى ${newName}`);
        if(window.updateReportData) window.updateReportData();
        alert("تم تعديل الاسم بنجاح");
    }
};

window.confirmCancelStatus = async () => {
    if(!window.myPermissions.canCancelStatus) { alert('عفواً، لا تملك صلاحية إلغاء العمليات.'); return false; }
    const reason = document.getElementById('cancelReasonInput').value.trim();
    if(!reason) { alert('برجاء كتابة سبب الإلغاء للتوثيق في التقرير.'); return false; }

    // مسار الجدول يحدد currentCancelPropId فقط: نكمل بيانات الإلغاء من الذاكرة
    if (!window.currentCancelId && window.currentCancelPropId) {
        const _p = (window.dataStore || []).find(x => x.id === window.currentCancelPropId) || (window.soldAndBookedCache instanceof Map ? window.soldAndBookedCache.get(window.currentCancelPropId) : null) || {};
        window.currentCancelId = window.currentCancelPropId;
        window.currentCancelCode = _p.code || '';
        window.currentCancelArea = _p.area || '';
        window.currentCancelSales = _p.salesName || '';
        window.currentCancelBuyer = _p.buyerName || '';
    }

    if (window.currentCancelId) {
        // قبل الإلغاء: نقرأ الوحدة مرة واحدة عشان نعرف المبالغ المستلمة والعمولات المصروفة ونحذر ونمسح كل بيانات البيع
        let _refund = { down: 0, inst: 0, comm: 0, credit: 0 };
        let _clear = {};
        try {
            const _fs = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
            const _snap = await _fs.getDoc(doc(db, 'properties', window.currentCancelId));
            if (_snap.exists()) {
                const _d = _snap.data();
                _refund.down = Number(_d.downPaymentReceived) || 0;
                _refund.credit = Number(_d.customerCredit) || 0;
                (Array.isArray(_d.installmentsSchedule) ? _d.installmentsSchedule : []).forEach(i => { if (i && i.paid) _refund.inst += Number(i.actualPaidAmount !== undefined && i.actualPaidAmount !== null && i.actualPaidAmount !== '' ? i.actualPaidAmount : i.amount) || 0; });
                const _lines = _d.commissionLines && typeof _d.commissionLines === 'object' ? Object.values(_d.commissionLines) : [];
                if (_lines.length) _lines.forEach(l => { _refund.comm += Number(l && l.amount) || 0; });
                else if (_d.isCommissionPaid || _d.isCommPaid) _refund.comm += Number(_d.commissionAmount) || 0;
                Object.values(_d.commissionAdvances && typeof _d.commissionAdvances === 'object' ? _d.commissionAdvances : {}).forEach(a => (a && Array.isArray(a.payments) ? a.payments : []).forEach(p => { _refund.comm += Number(p && p.amount) || 0; }));
                const _df = _fs.deleteField;
                ['commissionLines', 'commissionAdvances', 'commissionAmount', 'commissionPerson', 'commissionPaidDate', 'priceAtSale', 'downPaymentMethod', 'bankName', 'brokerCommission', 'brokerName'].forEach(k => { if (k in _d) _clear[k] = _df(); });
                ['commission', 'salesCommission', 'agentCommission', 'comm', 'sComm', 'tlCommission', 'teamCommission'].forEach(k => { if (k in _d) _clear[k] = 0; });
            }
        } catch (e) { _clear = {}; _refund = { down: 0, inst: 0, comm: 0, credit: 0 }; }
        if (_refund.down + _refund.inst + _refund.comm + _refund.credit > 0) {
            const _f = (n) => Number(n).toLocaleString('en-US');
            if (!confirm('تنبيه: الوحدة دي عليها فلوس مستلمة (مقدم ' + _f(_refund.down) + ' + أقساط مدفوعة ' + _f(_refund.inst) + ') ورصيد عميل غير موزع ' + _f(_refund.credit) + ' وعمولات مصروفة ' + _f(_refund.comm) + '.\nالإلغاء هيرجّع الوحدة متاحة ويمسح بيانات البيع، لكن مش هيعمل قيد رد في الخزينة.\nالمحاسب لازم يسجل الرد أو التسوية بنفسه. المبالغ دي هتتسجل في سجل الإلغاء.\nنكمل الإلغاء؟')) return false;
        }
        // الأرشفة وتحديث الوحدة في عملية واحدة: يا الاتنين يتسجلوا يا ولا واحد
        const _cancelBatch = writeBatch(db);
        _cancelBatch.set(doc(db, 'cancellations', 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8)), {
            code: window.currentCancelCode || '',
            area: window.currentCancelArea || '',
            salesName: window.currentCancelSales || '',
            buyerName: window.currentCancelBuyer || '',
            reason: reason,
            ...((_refund.down + _refund.inst + _refund.comm + _refund.credit) > 0 ? { receivedDownPayment: _refund.down, receivedInstallments: _refund.inst, paidCommissions: _refund.comm, ...(_refund.credit > 0 ? { customerCredit: _refund.credit } : {}) } : {}),
            date: new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().split('T')[0]
        });

        _cancelBatch.update(doc(db, 'properties', window.currentCancelId), {
            ...window.saleResiduePayload(),
            ..._clear,
            customerCredit: 0, customerCreditAlloc: [],
            status: 'متاح',
            buyerName: '',
            buyerPhone: '',
            salesName: '',
            statusDate: '',
            teamName: '',
            commissionSource: '',
            salesComm: 0,
            tlComm: 0,
            sharedFirstPct: 50,
            contractDate: '',
            downPaymentReceived: 0,
            isCommPaid: false,
            isCommissionPaid: false,
            commissionCanceled: false,
            installmentsSchedule: []
        });
        try { await _cancelBatch.commit(); } catch (e) { alert('تعذر إتمام الإلغاء ولم يتم تغيير أي شيء: ' + (e && e.message ? e.message : e)); return false; }

        if(window.addLog) window.addLog(`تم إلغاء عملية كود ${window.currentCancelCode}. السبب: ${reason}`);
        if(document.getElementById('cancelReasonModal')) document.getElementById('cancelReasonModal').style.display = 'none';
        window.currentCancelId = null;
        window.currentCancelPropId = null;
        return true;
    }
    return false;
};

window.openReportModal = async () => {
    const reportModal = document.getElementById('adminReportModal');
    if(window.showLoader) window.showLoader();

    try {
        const { collection, getDocs, query, where } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
        
        // 💡 سحب المبيعات من الفايربيز (يقرأ من الكاش المحلي الذكي ويجلب أي بيعة جديدة فوراً)
        const q = query(collection(db, 'properties'), where('status', '==', 'تم البيع'));
        const querySnapshot = await getDocs(q);
        const soldProps = querySnapshot.docs.map(d => ({id: d.id, ...d.data()}));
        
        // 💡 دمج ذكي بالـ ID يمنع تكرار أي شقة نهائياً ويحافظ على البيعات الجديدة والقديمة
        const mergedMap = new Map();
        (window.dataStore || []).forEach(p => {
            if (p && p.id) mergedMap.set(p.id, p);
        });
        soldProps.forEach(sp => {
            if (sp && sp.id) mergedMap.set(sp.id, sp);
        });
        window.dataStore = Array.from(mergedMap.values());

        if(reportModal) {
            reportModal.style.display = 'flex';
            reportModal.style.zIndex = '10500'; 
        }

        if(window.populateMonthFilters) window.populateMonthFilters();
        if(window.updateReportData) window.updateReportData();

        // مطابقة صفقات الشهور المعروضة مع السيرفر (مرة كل ٥ دقايق للشهر لكل جهاز) عشان أي نسخة قديمة في الكاش تتصلح
        if (window.revalidateReportMonths && window.selectedArchiveYear === 'current') {
            await window.revalidateReportMonths(window.selectedMonthsForReport || []);
        }

    } catch (err) {
        console.error("خطأ أثناء جلب المبيعات للتقرير:", err);
        alert("حدث خطأ أثناء جلب التقرير، يرجى التأكد من اتصال الإنترنت.");
    } finally {
        if(window.hideLoader) window.hideLoader();
    }
};

window.renderCancellationsReport = () => {
    if(!window.myPermissions.canViewCancelReports) return;
    const tbody = document.getElementById('cancellationsItemsList');
    if(!tbody) return;
    let htmlBuffer = '';
    
    let isTLFilter = window.myPermissions.isTeamLeader && currentUserRole !== 'admin';
    let myTeamMembers = window.allUsersData ? window.allUsersData.filter(u => u.teamId === window.currentUserTeamId).map(u => u.name) : [];
    
    cancellationsStore.sort((a, b) => new Date(b.date) - new Date(a.date)).forEach(c => {
        if (isTLFilter && !myTeamMembers.includes(c.salesName)) return;

        htmlBuffer += `
        <tr class="border-b text-center text-xs text-slate-700 hover:bg-red-50">
            <td class="p-3 font-bold text-navy">${esc(c.code)}</td>
            <td class="p-3">${esc(c.area || '-')}</td>
            <td class="p-3 font-bold text-slate-700">${esc(c.salesName || '-')}</td>
            <td class="p-3">${esc(c.buyerName || '-')}</td>
            <td class="p-3 text-red-600 font-bold">${esc(c.reason)}</td>
            <td class="p-3 eng-num text-[10px] text-slate-500">${esc(c.date)}</td>
        </tr>`;
    });
    tbody.innerHTML = htmlBuffer;
};


window.auditLogUnsubscribe = null;

window.openAuditLog = () => {
    if(currentUserRole !== 'admin') return alert('عفواً، هذه الشاشة تخضع لرقابة الإدارة العليا فقط!');
    document.getElementById('auditLogModal').style.display = 'flex';
    if (typeof window.auditLogUnsubscribe === 'function') return; // لو المستمع شغال بالفعل لا تكرره

    const q = query(collection(db, 'audit_logs'), orderBy('time', 'desc'), limit(100));
    window.auditLogUnsubscribe = onSnapshot(q, (snapshot) => {
        let html = '';
        snapshot.forEach(doc => {
            const data = doc.data();
            const dateStr = data.time ? new Date(data.time.toDate()).toLocaleString('ar-EG', { hour12: true }) : 'الآن';
            html += `<tr class="border-b hover:bg-slate-50 transition">
                <td class="p-3 font-bold text-navy">${window.escapeHtml(window.auditActorLabel(data.agentName))}</td>
                <td class="p-3 font-black text-red-600">${data.action}</td>
                <td class="p-3 text-slate-600 font-bold">${window.escapeHtml(data.details)}</td>
                <td class="p-3 eng-num text-slate-400 text-[10px] text-left" dir="ltr">${dateStr}</td>
            </tr>`;
        });
        document.getElementById('auditLogTableBody').innerHTML = html;
    });
};

window.renderContractsTable = () => {
    if(!window.myPermissions.canManageContracts && currentUserRole !== 'admin') return;

    const tbody = document.getElementById('contractsTableBody');
    if(!tbody) return;

    let htmlBuffer = '';
    
    let targetProps = dataStore.filter(p => p.status === 'تم البيع' || p.status === 'تم الحجز');
    
    targetProps.sort((a, b) => new Date(b.statusDate || 0) - new Date(a.statusDate || 0));

    targetProps.forEach(p => {
        const price = Number(p.price) || 0;
        const displayPrice = price > 0 ? `${Math.round(price).toLocaleString('en-US')} ج` : 'غير محدد';
        const date = p.statusDate || p.date || p.saleDate || '-';
        const team = (typeof window.resolveDealTeamLabel === 'function' ? window.resolveDealTeamLabel(p) : (p.teamName || 'بدون تيم'));
        
        const statusClass = p.status === 'تم البيع' ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-700';

        // mobile card: paid / remaining, same rule the finance installments table uses
        const _paidInst = Array.isArray(p.installmentsSchedule)
            ? p.installmentsSchedule.reduce((s, i) => s + (i && i.paid ? (Number(i.amount) || 0) : 0), 0)
            : 0;
        const _paid = (Number(p.downPaymentReceived) || 0) + _paidInst;
        const _remaining = Math.max(0, price - _paid);
        const _money = (n) => `${Math.round(n).toLocaleString('en-US')} ج`;

        htmlBuffer += `
        <tr class="border-b border-slate-100 hover:bg-slate-50 transition">
            <td class="p-4 font-black text-navy" data-label="الكود">${esc(p.code || '-')}</td>
            <td class="p-4" data-label="العميل والموبايل">
                <div class="font-black text-slate-800">${esc(p.buyerName || 'غير مسجل')}</div>
                <div class="text-[10px] text-slate-500 eng-num mt-1">${esc(p.buyerPhone || '')}</div>
            </td>
            <td class="p-4" data-label="السيلز / التيم">
                <div class="font-bold text-slate-700">${esc(p.salesName || '-')}</div>
                <div class="text-[9px] text-slate-400 mt-1">(${esc(team)})</div>
            </td>
            <td class="p-4" data-label="الحالة">
                <span class="px-3 py-1 rounded-lg text-[10px] font-black ${statusClass}">${p.status}</span>
            </td>
            <td class="p-4 font-black text-indigo-700 eng-num" data-label="السعر الإجمالي">${displayPrice}<div class="mob-extra"><span>المدفوع: ${_money(_paid)}</span><span>المتبقي: ${_money(_remaining)}</span></div></td>
            <td class="p-4 text-xs text-slate-500 eng-num font-bold" data-label="تاريخ البيع/التعاقد">${date}</td>
            <td class="p-4 text-center" data-label="الإجراء">
                <button onclick="window.openContractGenerator('${esc(p.id)}')" class="bg-indigo-600 text-white px-4 py-2 rounded-lg text-[10px] font-black hover:bg-indigo-700 transition shadow-sm">
                    إصدار الجدول ⚙️
                </button>
            </td>
        </tr>`;
    });

    if(targetProps.length === 0) {
        htmlBuffer = `<tr><td colspan="7" class="p-8 text-center text-slate-400 font-bold text-sm">لا توجد تعاقدات أو حجوزات حالياً.</td></tr>`;
    }

    tbody.innerHTML = htmlBuffer;
};

// ==========================================
// 🛡️ نظام إدارة الرتب والصلاحيات (مؤمن بالكامل)
// ==========================================

window.ROLE_PERMISSION_MAP = {
    chk_prop_add: 'canAddProp',
    chk_prop_edit: 'canEditProp',
    chk_prop_price: 'canEditPrice',
    chk_prop_bulk: 'canBulkEdit',
    chk_prop_delete: 'canDeleteProp',
    chk_manage_plans: 'canManagePlans',
    chk_sales_sell: 'canChangeStatus',
    chk_sales_cancel: 'canCancelStatus',
    chk_sales_reopen: 'canReopenSoldUnit',
    chk_resale_view: 'canViewResale',
    chk_resale_add: 'canAddResale',
    chk_resale_delete: 'canDeleteResale',
    chk_resale_sell: 'canSellResale',
    chk_rep_sales: 'canViewSalesReports',
    chk_lock_system: 'canLockSystem',
    chk_sales_period: 'canSalesPeriod',
    chk_rep_cancel: 'canViewCancelReports',
    chk_fin_collections: 'canManageCollections',
    chk_fin_coll_surplus: 'canManageCollectionSurplus',
    chk_fin_coll_credit: 'canHoldCustomerCredit',
    chk_fin_coll_cancel: 'canCancelCollection',
    chk_fin_coll_legacy: 'canAddLegacyPayments',
    chk_fin_commissions: 'canManageCommissions',
    chk_fin_comm_search: 'canSearchCommissionsByName',
    chk_fin_sal_search: 'canSearchSalariesByName',
    chk_fin_salaries: 'canManageSalaries',
    chk_fin_emp_stmt: 'canViewEmpStatement',
    chk_fin_unit_extras: 'canConfirmUnitExtras',
    chk_fin_comm_advance: 'canAdvanceCommissions',
    chk_fin_expenses: 'canManageExpenses',
    chk_hr_teams: 'canManageTeams',
    chk_hr_users: 'canManageUsers',
    chk_hr_records: 'canManageRecords',
    chk_fin_export: 'canExportFinance',
    chk_fin_settings: 'canManageFinanceSettings',
    chk_fin_pay_methods: 'canManagePaymentMethods',
    chk_acc_journal: 'canAccJournal',
    chk_acc_ledger: 'canAccLedger',
    chk_acc_tb: 'canAccTB',
    chk_acc_is: 'canAccIS',
    chk_acc_bs: 'canAccBS',
    chk_acc_cf: 'canAccCF',
    chk_acc_pending: 'canAccPending',
    chk_acc_manual: 'canAccManual',
    chk_acc_audit: 'canAccAudit',
    chk_acc_correct: 'canAccCorrect',
    chk_acc_edit_rows: 'canEditCashRows',
    chk_acc_settings: 'canAccSettings',
    chk_acc_salesok: 'canAccSalesConfirm',
    chk_admin_contracts: 'canManageContracts',
    chk_admin_brokers: 'canManageBrokers',
    chk_manage_broker_portal: 'canManageBrokerPortal',
    chk_broker_edit_all: 'canEditBrokerAll',
    chk_broker_edit_own: 'canEditBrokerOwn',
    chk_admin_marketing: 'canManageMarketing',
    chk_admin_cs: 'canManageCS',
    chk_admin_complaints: 'canManageComplaints',
    chk_view_brokers: 'canViewBrokers',
    chk_add_brokers: 'canAddBrokers',
    chk_edit_brokers: 'canEditBrokers',
    chk_delete_brokers: 'canDeleteBrokers',
    chk_rep_analytics: 'canViewAnalytics',
    chk_crm_customers: 'canManageCustomers',
    chk_is_team_leader: 'isTeamLeader',
    chk_admin_support: 'canManageSupport',
    chk_board_manage: 'canManageBoardRequests',
    chk_board_view: 'canViewBoardRequests',
    perm_canManageRoles: 'canManageRoles',
   chk_hide_buildings: 'canHideBuildings',
    chk_map_edit: 'canManageMap',
    chk_hot_deal: 'canToggleHotDeal',
    chk_view_all_status: 'canViewAllStatus',
    chk_admin_operations: 'canManageOperations',
    chk_counter_view: 'canChangeCounterView'
};

window.getDefaultPermissions = () => ({
    canAddProp: false,
    canEditProp: false,
    canEditPrice: false,
    canBulkEdit: false,
    canDeleteProp: false,
    canManagePlans: false,
    canChangeStatus: false,
    canCancelStatus: false,
    canReopenSoldUnit: false,
    canViewResale: false,
    canAddResale: false,
    canDeleteResale: false,
    canSellResale: false,
    canViewSalesReports: false,
    canSalesPeriod: false,
    canViewCancelReports: false,
    canManageCollections: false,
    canManageCollectionSurplus: false,
    canHoldCustomerCredit: false,
    canCancelCollection: false,
    canAddLegacyPayments: false,
    canManageCommissions: false,
    canSearchCommissionsByName: false,
    canSearchSalariesByName: false,
    canManageSalaries: false,
    canViewEmpStatement: false,
    canConfirmUnitExtras: false,
    canAdvanceCommissions: false,
    canManageExpenses: false,
    canManageTeams: false,
    canManageUsers: false,
    canManageRoles: false,
    canManageRecords: false,
    canExportFinance: false,
    canManageFinanceSettings: false,
    canManagePaymentMethods: false,
    canAccJournal: false,
    canAccLedger: false,
    canAccTB: false,
    canAccIS: false,
    canAccBS: false,
    canAccCF: false,
    canAccPending: false,
    canAccManual: false,
    canAccAudit: false,
    canAccCorrect: false,
    canEditCashRows: false,
    canAccSettings: false,
    canAccSalesConfirm: false,
    canManageFinance: false,
    canManageContracts: false,
    canManageBrokers: false,
    canManageBrokerPortal: false,
    canEditBrokerAll: false,
    canEditBrokerOwn: false,
    canManageMarketing: false,
    canManageCS: false,
    canManageComplaints: false,
    canViewBrokers: false,
    canAddBrokers: false,
    canEditBrokers: false,
    canDeleteBrokers: false,
    canViewAnalytics: false,
    canManageCustomers: false,
    isTeamLeader: false,
    canManageSupport: false,
    canLockSystem: false,
    canManageBoardRequests: false,
    canViewBoardRequests: false,
    canManageMap: false,
    canViewAllStatus: false,
    canManageOperations: false,
    canToggleHotDeal: false,
    canChangeCounterView: false
});


// صلاحية «بيع وحدات الريسيل»: تغيير حالة وحدة ريسيل ونقلها للمخزون العام
(function addResaleSellCheck() {
    const run = () => {
        const base = document.getElementById('chk_resale_add');
        if (!base || document.getElementById('chk_resale_sell')) return;
        const lab = base.closest('label'); if (!lab) return;
        const l = document.createElement('label');
        l.className = lab.className;
        l.title = 'بيع وحدات الريسيل: تغيير حالتها ونقلها للمخزون العام';
        l.innerHTML = '<input type="checkbox" id="chk_resale_sell" class="role-chk"> بيع وحدات الريسيل (نقلها للمخزون)';
        lab.after(l);
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run); else run();
})();

// خانتين صلاحية جداد في شاشة الرتب: بحث بالاسم في تقرير العمولات وفي تقرير المرتبات (الإدارة المالية)
(function addFinanceSearchChecks() {
    const run = () => {
        const base = document.getElementById('chk_fin_commissions');
        if (!base || document.getElementById('chk_fin_comm_search')) return;
        const lab = base.closest('label'); if (!lab) return;
        const mk = (id, text, title) => { const l = document.createElement('label'); l.className = lab.className; l.title = title; l.innerHTML = '<input type="checkbox" id="' + id + '" class="role-chk"> ' + text; return l; };
        const a = mk('chk_fin_comm_search', 'بحث العمولات بالاسم والشهر', 'يظهر مربع بحث بالاسم في تقرير العمولات في الإدارة المالية');
        const b = mk('chk_fin_sal_search', 'بحث المرتبات بالاسم والشهر', 'يظهر مربع بحث بالاسم في تقرير المرتبات في الإدارة المالية');
        lab.after(a); a.after(b);
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run); else run();
})();

// خانات صلاحيات التحصيل: توجيه زيادة القسط، رصيد العميل، وإلغاء التحصيل
(function addCollectionExtraChecks() {
    const run = () => {
        const base = document.getElementById('chk_fin_collections');
        if (!base || document.getElementById('chk_fin_coll_surplus')) return;
        const lab = base.closest('label'); if (!lab) return;
        const mk = (id, text, title, cls) => {
            const l = document.createElement('label');
            l.className = lab.className + (cls ? ' ' + cls : '');
            l.title = title;
            l.innerHTML = '<input type="checkbox" id="' + id + '" class="role-chk"> ' + text;
            return l;
        };
        const a = mk('chk_fin_coll_surplus', 'توجيه زيادة التحصيل على الأقساط', 'لو العميل دفع أكتر من القسط المستحق: توجيه الزيادة على القسط اللي بعده أو قسط معين أو آخر قسط');
        const b = mk('chk_fin_coll_credit', 'ترحيل زيادة التحصيل رصيد للعميل', 'حفظ الزيادة كرصيد للعميل على الوحدة وتوزيعها على الأقساط بعد كده');
        const c = mk('chk_fin_coll_cancel', 'إلغاء تحصيل قسط', 'إلغاء تحصيل قسط بقيد عكسي في الخزينة وإرجاع القسط لحالة مستحق', 'text-red-500');
        const cL = mk('chk_fin_coll_legacy', 'تسجيل دفعة قديمة', 'تسجيل دفعة قديمة اتدفعت قبل كده بتاريخها الحقيقي (بتعدل حساب العميل والخزينة)', 'text-amber-600');
        lab.after(a); a.after(b); b.after(c); c.after(cL);
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run); else run();
})();

// خانة صلاحية: تعديل سطور اليومية (الخزينة) - منفصلة عن باقي الصلاحيات
(function addEditRowsCheck() {
    const run = () => {
        const base = document.getElementById('chk_acc_correct');
        if (!base || document.getElementById('chk_acc_edit_rows')) return;
        const lab = base.closest('label'); if (!lab) return;
        const l = document.createElement('label'); l.className = lab.className; l.title = 'المحاسبة: تعديل سطور اليومية العامة (الخزينة) مع تسجيل القديم في سجل التدقيق';
        l.innerHTML = '<input type="checkbox" id="chk_acc_edit_rows" class="role-chk"> المحاسبة: تعديل سطور اليومية (الخزينة)';
        lab.after(l);
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run); else run();
})();

// خانة صلاحية: إدارة طرق السداد (قائمة الشركة) - منفصلة عن باقي الصلاحيات
(function addPayMethodsCheck() {
    const run = () => {
        const base = document.getElementById('chk_fin_settings');
        if (!base || document.getElementById('chk_fin_pay_methods')) return;
        const lab = base.closest('label'); if (!lab) return;
        const l = document.createElement('label'); l.className = lab.className; l.title = 'المحاسبة: إضافة وتعديل وحذف طرق السداد وأسماء البنوك المتاحة في القوائم';
        l.innerHTML = '<input type="checkbox" id="chk_fin_pay_methods" class="role-chk"> المحاسبة: إدارة طرق السداد';
        lab.after(l);
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run); else run();
})();

// خانة صلاحية فلتر المدة في بروفايل السيلز (الشهر / ٣ شهور / ٦ شهور / السنة / مدى مخصص)
(function addSalesPeriodCheck() {
    const run = () => {
        const base = document.getElementById('chk_sales_sell');
        if (!base || document.getElementById('chk_sales_period')) return;
        const lab = base.closest('label'); if (!lab) return;
        const l = document.createElement('label');
        l.className = lab.className;
        l.title = 'فلتر المدة في بروفايل السيلز: يظهر جوه بروفايل الموظف اختيار (الشهر / آخر ٣ شهور / آخر ٦ شهور / هذه السنة / مدى مخصص) لعرض مبيعاته على مدى أطول. اختيار الشهر لوحده بيفضل شغال زي ما هو';
        l.innerHTML = '<input type="checkbox" id="chk_sales_period" class="role-chk" checked> فلتر المدة في بروفايل السيلز (شهر / ٣ شهور / سنة / مدى)';
        lab.after(l);
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run); else run();
})();

window.serializeRolePermissionsFromForm = () => {
    const perms = window.getDefaultPermissions();
    Object.entries(window.ROLE_PERMISSION_MAP || {}).forEach(([fieldId, permissionName]) => {
        const input = document.getElementById(fieldId);
        if (input) perms[permissionName] = !!input.checked;
    });
    return perms;
};

window.applyPermissionsToRoleForm = (perms = {}) => {
    const safePerms = { ...window.getDefaultPermissions(), ...(perms || {}) };
    Object.entries(window.ROLE_PERMISSION_MAP || {}).forEach(([fieldId, permissionName]) => {
        const input = document.getElementById(fieldId);
        if (input) input.checked = !!safePerms[permissionName];
    });
    // الرتب القديمة اللي اتعملت قبل صلاحية فلتر المدة: تفضل شغالة لحد ما حد يقفلها بنفسه
    const periodChk = document.getElementById('chk_sales_period');
    if (periodChk && perms && perms.canSalesPeriod === undefined) periodChk.checked = true;
    // صلاحيات الريسيل الأربعة بتتحل هنا بنفس قواعد auth.js بالحرف (نفس السطور اللي بتتحسب بيها
    // myPermissions وقت الدخول)، فاللي بيشوفه المستخدم في المربع هو اللي شغال فعلاً، والحفظ بيكتب
    // نفس القيمة من غير ما يقلبها. القيمة الافتراضية للرتبة بتيجي من getDefaultPermissions،
    // ودي مش بالضرورة اللي auth.js بيحسبها للمفاتيح اللي مش متخزنة.
    const storedResale = perms || {};
    const resaleEffective = {
        chk_resale_view: storedResale.canViewResale !== undefined ? !!storedResale.canViewResale : true,
        chk_resale_add: !!(storedResale.canAddResale || false),
        chk_resale_delete: !!(storedResale.canDeleteResale || false),
        chk_resale_sell: storedResale.canSellResale !== undefined ? !!storedResale.canSellResale : !!(storedResale.canAddResale || false)
    };
    Object.keys(resaleEffective).forEach((id) => {
        const el = document.getElementById(id);
        if (el) el.checked = resaleEffective[id];
    });
};

window.openEditRole = (roleId) => {
    const role = (window.rolesStore || []).find(r => r.id === roleId);
    if (!role) return;

    window.currentEditingRoleId = roleId;
    document.getElementById('newRoleName').value = role.name || '';
    window.applyPermissionsToRoleForm(role.perms || {});

    const saveBtn = document.getElementById('saveRoleBtn');
    if (saveBtn) {
        saveBtn.innerText = 'تحديث الرتبة وتطبيق الصلاحيات 🔄';
        saveBtn.classList.remove('bg-navy');
        saveBtn.classList.add('bg-orange-500');
    }
};

window.checkPermission = (permissionName, toastMessage = 'لا تملك صلاحية') => {
    if (window.currentUserRole === 'admin') return true;

    const aliasMap = {
        canManageFinance: ['canManageExpenses', 'canManageCollections', 'canManageCommissions', 'canManageFinanceSettings'],
        canManageBrokerPortal: ['canManageBrokers']
    };

    const permissionKeys = aliasMap[permissionName] || [permissionName];
    const allowed = permissionKeys.some(key => !!window.myPermissions?.[key]);

    if (!allowed && typeof window.showToast === 'function') {
        window.showToast(toastMessage, 'error');
    }
    return allowed;
};

window.createNewRole = async (e) => {
    e.preventDefault();

    if (!window.checkPermission('canManageRoles', 'لا تملك صلاحية إدارة الرتب')) {
        return;
    }

    const roleName = document.getElementById('newRoleName').value.trim();
    if (!roleName) return alert('الرجاء إدخال اسم الرتبة.');

    if (roleName.toLowerCase() === 'admin' || roleName === 'أدمن' || roleName === 'مدير') {
        return alert('🚫 تحذير أمني خطير: لا يمكنك إنشاء رتبة بهذه التسمية، فهي مقتصرة على النظام فقط.');
    }

    const perms = window.serializeRolePermissionsFromForm();

    try {
        if (window.currentEditingRoleId) {
            /* ملف الرتبة ومرآة الصلاحيات في نفس الـ batch: يا الاتنين يتكتبوا يا ولا واحد */
            /* الاسم القديم بنقراه من المستند نفسه مش من الذاكرة: لو الذاكرة لسه ما اتحملتش،
               المرآة القديمة كانت هتفضل مكانها وتفضل مختلفة عن الرتبة. */
            const _oldRoleSnap = await getDoc(doc(db, 'roles', window.currentEditingRoleId));
            const _oldRoleName = _oldRoleSnap.exists() ? String(_oldRoleSnap.data().name || '') : '';
            const _updBatch = writeBatch(db);
            _updBatch.update(doc(db, 'roles', window.currentEditingRoleId), {
                name: roleName,
                perms,
                updatedTime: serverTimestamp()
            });
            window.__roleMirrorWrite(_updBatch, roleName, perms, _oldRoleName);
            await _updBatch.commit();
            if (window.addLog) window.addLog(`تم تعديل رتبة: ${roleName}`);
            alert('✅ تم تحديث الرتبة وتطبيق صلاحياتها بنجاح!');
            window.currentEditingRoleId = null;
            const saveBtn = document.getElementById('saveRoleBtn');
            if (saveBtn) {
                saveBtn.innerText = 'حفظ الرتبة واعتمادها بصلاحياتها المخصصة';
                saveBtn.classList.remove('bg-orange-500');
                saveBtn.classList.add('bg-navy');
            }
        } else {
            /* معرّف الرتبة بيتولد هنا بنفس نمط باقي الكود، لأن doc(collection(...)) بيرمي خطأ في نسخة الـ SDK دي */
            const _newRoleId = 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
            const _newRoleRef = doc(db, 'roles', _newRoleId);
            const _newBatch = writeBatch(db);
            _newBatch.set(_newRoleRef, {
                name: roleName,
                perms,
                time: serverTimestamp()
            });
            window.__roleMirrorWrite(_newBatch, roleName, perms, null);
            await _newBatch.commit();
            if (window.addLog) window.addLog(`تم إنشاء رتبة جديدة: ${roleName}`);
            alert('✅ تم حفظ الرتبة واعتماد صلاحياتها بنجاح!');
        }

        e.target.reset();
        document.querySelectorAll('.role-chk').forEach((checkbox) => checkbox.checked = false);
    } catch (err) {
        alert('❌ حدث خطأ أثناء حفظ الرتبة: ' + err.message);
    }
};

window.__createNewRoleHandler = window.createNewRole;

// تم الاعتماد على دالة renderRolesManagement المحدثة في finance.js (تحتوي على تعديل وحذف وعرض الصلاحيات)

window.deleteRole = async (id, roleName) => {
    if (!window.myPermissions.canManageRoles && currentUserRole !== 'admin') {
        return alert("⚠️ لا تملك صلاحية لحذف الرتب.");
    }
    if (confirm(`هل أنت متأكد من حذف رتبة "${roleName}" نهائياً؟`)) {
        try {
            /* الرتبة ومرآتها في نفس الـ batch */
            const _delBatch = writeBatch(db);
            _delBatch.delete(doc(db, 'roles', id));
            if (String(roleName || '').trim()) _delBatch.delete(window.__rolePermsRef(roleName));
            await _delBatch.commit();
            if(window.addLog) window.addLog(`تم حذف الرتبة: ${roleName}`);
        } catch (err) {
            alert('❌ الرتبة ما اتحذفتش: ' + err.message);
        }
    }
};

window.updateUserRole = async (userId, newRole) => {
    // 1. حماية الصلاحية
    if (!window.myPermissions.canManageUsers && currentUserRole !== 'admin') {
        return alert("⚠️ اختراق مرفوض: لا تملك صلاحية لتعيين الرتب للموظفين.");
    }
    
    // 2. منع منح رتبة أدمن
    if (newRole === 'admin' && currentUserRole !== 'admin') {
        if(window.logSecretAudit) window.logSecretAudit('محاولة اختراق 🚨', `حاول الموظف ترفيع حساب إلى أدمن وتم حظره تلقائياً من النظام`);
        return alert("🚫 تحذير أمني خطير: لا يمكنك منح رتبة (Admin) لأي شخص.");
    }
    
    try {
        const { doc, getDoc, updateDoc } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
        
        // 🎯 3. حماية إضافية: منع سحب رتبة الأدمن إلا بواسطة أدمن آخر
        const targetUserSnap = await getDoc(doc(db, 'users', userId));
        if (targetUserSnap.exists()) {
            if (targetUserSnap.data().role === 'admin' && currentUserRole !== 'admin') {
                return alert("🛑 مرفوض: لا يمكنك تعديل أو سحب صلاحيات مدير نظام آخر. هذه الصلاحية للمديرين فقط.");
            }
        }

        await updateDoc(doc(db, 'users', userId), { role: newRole });
        
       if(window.addLog) window.addLog(`تنبيه: تم تغيير رتبتك وصلاحياتك في النظام إلى: ${newRole}`, userId);
        if(window.showToast) window.showToast("تم تحديث رتبة الموظف بنجاح ✅", "success");
    } catch(err) {
        alert("❌ حدث خطأ أثناء التحديث: " + err.message);
    }
};

window.updateUserTeam = async (userId, newTeamId) => {
    if (!window.myPermissions.canManageTeams && currentUserRole !== 'admin') {
        return alert("⚠️ لا تملك صلاحية لتعيين الفرق.");
    }
    try {
        await updateDoc(doc(db, 'users', userId), { teamId: newTeamId });
        if(window.showToast) window.showToast("تم تحديث فريق الموظف بنجاح 👥", "success");
    } catch(err) {
        alert("❌ حدث خطأ: " + err.message);
    }
};

window.createNewTeam = async (e) => {
    e.preventDefault();
    if (!window.myPermissions.canManageTeams && currentUserRole !== 'admin') return alert('ليس لديك صلاحية');
    
    const name = document.getElementById('newTeamNameInput').value.trim();
    if (!name) return;
    
    try {
        await addDoc(collection(db, 'teams'), { name: name });
        if(window.addLog) window.addLog(`تم إنشاء فريق جديد: ${name}`);
        document.getElementById('newTeamNameInput').value = '';
    } catch(err) {
        console.error(err);
    }
};

// 1️⃣ دالة جديدة: لما تدوس على التيم يفلتر الموظفين
window.currentTeamFilterId = null; // متغير يحفظ التيم المتحدد

window.showTeamMembers = (teamId) => {
    // لو داس على نفس التيم تاني، يلغي الفلتر ويظهر الكل
    if (window.currentTeamFilterId === teamId) {
        window.currentTeamFilterId = null;
    } else {
        window.currentTeamFilterId = teamId;
    }
    // نعيد رسم الشاشات عشان الفلتر يشتغل واللون يتغير
    window.renderTeamsManagementList();
    window.renderUnifiedUserList();
};

// متغير ذكي لحفظ حالة إخفاء أو إظهار الموظفين المحظورين
window.showBlockedUsersList = false;

// دالة لتشغيل زرار الإظهار والإخفاء عند الضغط عليه
window.toggleBlockedUsersList = () => {
    window.showBlockedUsersList = !window.showBlockedUsersList;
    window.renderUnifiedUserList(document.getElementById('empSearchBoxFullScreen')?.value || '');
};

// الدالة الموحدة الجديدة (بالشكل النظيف القديم 100% + صندوق الطلبات المعلقة)
window.renderUnifiedUserList = (searchTerm = '') => {
    const list = document.getElementById('fullScreenUsersList');
    if (!list) return;
    // صلاحية حذف أرشيف الأقساط: بنحمّل القايمة مرة واحدة للأدمن بس وبعدين نعيد الرسم
    if (window.currentUserRole === 'admin' && !window.__archiveGrantsReq) {
        window.__archiveGrantsReq = true;
        window.loadArchiveGrants().then(() => window.renderUnifiedUserList(searchTerm)).catch(() => { window.__archiveGrantsReq = false; });
    }

    if (!window.allUsersData || window.allUsersData.length === 0) {
        list.innerHTML = '<div class="col-span-full p-6 text-center text-slate-500 font-bold bg-slate-50 dark:bg-slate-800/50 rounded-xl">جاري تحميل بيانات الموظفين...</div>';
        return;
    }

    // تصفية المستخدمين
    let activeUsers = window.allUsersData.filter(u => u.role !== 'blocked' && u.role !== 'pending');
    let blockedUsers = window.allUsersData.filter(u => u.role === 'blocked');
    let pendingUsers = window.allUsersData.filter(u => u.role === 'pending');

    if (window.myPermissions && window.myPermissions.isTeamLeader && window.currentUserRole !== 'admin') {
        activeUsers = activeUsers.filter(u => u.teamId === window.currentUserTeamId);
    }
    if (window.currentTeamFilterId) {
        activeUsers = activeUsers.filter(u => u.teamId === window.currentTeamFilterId);
    }
    if (searchTerm) {
        activeUsers = activeUsers.filter(u => (u.name || '').toLowerCase().includes(searchTerm.toLowerCase()) || (u.email || '').toLowerCase().includes(searchTerm.toLowerCase()));
    }

    const generateCard = (u) => {
        let roleOptions = `<option value="sales" ${u.role === 'sales' ? 'selected' : ''}>سيلز (Sales)</option>`;
        if (typeof window.rolesStore !== 'undefined') {
            window.rolesStore.forEach(r => { roleOptions += `<option value="${esc(r.name)}" ${u.role === r.name ? 'selected' : ''}>${esc(r.name)}</option>`; });
        }
        // خيار ثابت لحساب الصيانة (شاشة سجل الأخطاء فقط): في الكود، مش معتمد على شاشة الأدوار
        if (u.role === 'support' || window.currentUserRole === 'admin') {
            const hasSupportRole = (window.rolesStore || []).some(r => r && r.name === 'support');
            if (!hasSupportRole) {
                roleOptions += `<option value="support" ${u.role === 'support' ? 'selected' : ''} ${window.currentUserRole === 'admin' ? '' : 'disabled'}>صيانة (Support)</option>`;
            }
        }
        if (window.currentUserRole === 'admin') {
             roleOptions += `<option value="admin" ${u.role === 'admin' ? 'selected' : ''}>مدير نظام (Admin)</option>`;
        } else if (u.role === 'admin') {
             roleOptions += `<option value="admin" selected disabled>مدير نظام 🔒</option>`;
        }
        if (u.role === 'blocked') {
            roleOptions = `<option value="blocked" selected disabled>محظور 🚫</option>`;
        }

        let teamOptions = `<option value="">بدون تيم</option>`;
        if (typeof window.teamsStore !== 'undefined') {
            window.teamsStore.forEach(t => { teamOptions += `<option value="${esc(t.id)}" ${u.teamId === t.id ? 'selected' : ''}>${esc(t.name)}</option>`; });
        }

        const isOnline = typeof window.onlineUsers !== 'undefined' && window.onlineUsers[u.id] && window.onlineUsers[u.id].online;
        const onlineIndicator = isOnline ? `<span class="w-2.5 h-2.5 bg-emerald-500 rounded-full inline-block shadow-sm"></span>` : `<span class="w-2.5 h-2.5 bg-slate-300 dark:bg-slate-600 rounded-full inline-block"></span>`;
        const finalName = u.name || 'مستخدم جديد';

       return `
        <div class="bg-white dark:bg-slate-800 p-3 rounded-xl border border-slate-200 dark:border-slate-700 items-center justify-between hover:shadow-md transition w-full mb-2 flex flex-col md:flex-row gap-4">
            <div class="flex items-center gap-3 w-full md:w-1/4">
                ${onlineIndicator}
                <div class="flex flex-col text-right">
                    <span onclick="window.openAgentDashboard('${esc(u.id)}')" class="text-xs font-black text-navy dark:text-white cursor-pointer hover:text-blue-600 transition">${esc(finalName)}</span>
                    <span class="text-[10px] text-slate-400 eng-num mt-1">${esc(u.email)}</span>
                </div>
            </div>
            <div class="w-full md:w-1/4">
                <select onchange="window.updateUserRole('${esc(u.id)}', this.value)" class="w-full border border-slate-200 dark:border-slate-600 p-2 rounded-lg text-xs bg-slate-50 dark:bg-slate-700 dark:text-white outline-none font-bold cursor-pointer" 
                    ${(!window.myPermissions || (!window.myPermissions.canManageUsers && window.currentUserRole !== 'admin')) || (u.role === 'admin' && window.currentUserRole !== 'admin') || u.role === 'blocked' ? 'disabled' : ''}>
                    ${roleOptions}
                </select>
            </div>
            <div class="w-full md:w-1/4">
                <select onchange="window.updateUserTeam('${esc(u.id)}', this.value)" class="w-full border border-slate-200 dark:border-slate-600 p-2 rounded-lg text-xs bg-slate-50 dark:bg-slate-700 dark:text-white outline-none font-bold cursor-pointer" 
                    ${(!window.myPermissions || (!window.myPermissions.canManageTeams && window.currentUserRole !== 'admin')) || u.role === 'blocked' ? 'disabled' : ''}>
                    ${teamOptions}
                </select>
            </div>
            ${(window.currentUserRole === 'admin' || (window.myPermissions && window.myPermissions.canManageUsers)) ? `
            <div class="w-full md:w-1/4 flex gap-2 justify-end">
                 <button type="button" onclick="window.toggleUserBlockStatus('${esc(u.id)}', '${u.role === 'blocked' ? 'blocked' : 'active'}')" class="text-red-500 hover:text-white hover:bg-red-500 text-[10px] px-3 py-2 bg-white dark:bg-slate-700 border border-red-200 dark:border-slate-600 rounded-lg transition font-bold flex-1">${u.role === 'blocked' ? '✅ فك الحظر' : '🚫 طرد'}</button>
                 ${window.currentUserRole === 'admin' ? `<button type="button" onclick="window.toggleArchiveGrant('${esc(u.id)}')" class="${(window.__archiveGrants || []).includes(u.id) ? 'bg-emerald-600 text-white border-emerald-700' : 'bg-white text-slate-600 border-slate-300'} px-2 py-1.5 rounded-lg text-[10px] font-black border transition shadow-sm" title="صلاحية عرض وحذف أرشيف الأقساط (الأدمن فقط يمنحها)">🗄️ ${(window.__archiveGrants || []).includes(u.id) ? 'صلاحية الأرشيف ✓' : 'صلاحية الأرشيف'}</button>` : ''}
                 <button onclick="window.deleteUserPermanently('${esc(u.id)}')" class="bg-red-600 text-white px-2 py-1.5 rounded-lg text-[10px] font-black hover:bg-red-700 transition shadow-sm border border-red-700 mr-1" title="حذف نهائي">🗑️ مسح</button>
                 <button type="button" onclick="window.adminResetUserPassword((window.allUsersData.find(x => x.id === '${esc(u.id)}') || {}).email)" class="bg-amber-500 hover:bg-amber-600 text-white px-3 py-2 rounded-lg text-[10px] font-black transition shadow-sm flex-1">🔑 باسورد</button>
            </div>
            ` : '<div class="w-full md:w-1/4 flex justify-end"><span class="text-[10px] text-slate-400 font-bold bg-slate-50 px-2 py-1 rounded">بدون صلاحية تعديل</span></div>'}
        </div>`;
    };

    let html = '';

    // 🚀 عرض صندوق طلبات الانضمام (سيظهر دائماً ليتأكد الأدمن من حالة الطلبات)
    if (window.currentUserRole === 'admin' || (window.myPermissions && window.myPermissions.canManageUsers)) {
        html += `<div class="w-full bg-amber-50 dark:bg-amber-900/20 border border-amber-300 dark:border-amber-700/50 p-4 rounded-xl mb-4 shadow-sm col-span-full">
            <h4 class="text-sm font-black text-amber-800 dark:text-amber-400 mb-3 flex items-center gap-2">⏳ طلبات انضمام بانتظار موافقتك (${pendingUsers.length}):</h4>
            <div class="grid grid-cols-1 gap-2">`;
        
        if (pendingUsers.length === 0) {
            html += `<div class="text-center p-3 text-amber-600 dark:text-amber-500 font-bold text-xs bg-white/50 dark:bg-slate-800/50 rounded-lg">لا توجد طلبات انضمام جديدة حالياً.</div>`;
        } else {
            pendingUsers.forEach(u => {
                html += `<div class="bg-white dark:bg-slate-800 p-3 rounded-xl border border-amber-200 dark:border-slate-600 flex flex-col md:flex-row items-center justify-between gap-3 shadow-sm">
                    <div class="flex flex-col w-full md:w-auto">
                        <span class="text-sm font-black text-navy dark:text-white mb-1">👤 ${esc(u.name || 'مستخدم جديد')}</span>
                        <span class="text-[11px] text-slate-500 dark:text-slate-400 eng-num font-bold">📞 ${esc(u.phone || '-')} | 📧 ${esc(u.email)}</span>
                    </div>
                    <div class="flex gap-2 w-full md:w-auto">
                        <button onclick="window.updateUserRole('${esc(u.id)}', 'sales')" class="flex-1 md:flex-none bg-emerald-500 hover:bg-emerald-600 text-white px-5 py-2.5 rounded-lg text-[11px] font-black shadow-sm transition">✅ قبول وتفعيل كـ سيلز</button>
                        <button onclick="window.toggleUserBlockStatus('${esc(u.id)}', 'pending')" class="flex-1 md:flex-none bg-red-50 hover:bg-red-500 hover:text-white text-red-600 dark:bg-slate-700 dark:text-red-400 border border-red-200 dark:border-slate-600 px-5 py-2.5 rounded-lg text-[11px] font-black transition">❌ رفض الطلب</button>
                    </div>
                </div>`;
            });
        }
        html += `</div></div>`;
    }

    // كروت الموظفين النشطين
    html += activeUsers.length > 0 
        ? activeUsers.map(u => generateCard(u)).join('') 
        : '<div class="col-span-full p-6 text-center text-slate-500 font-bold bg-slate-50 dark:bg-slate-800/50 rounded-xl border border-dashed border-slate-200 dark:border-slate-700 w-full mb-2">لا يوجد موظفين نشطين.</div>';

    // قسم المحظورين
    if (window.currentUserRole === 'admin' && blockedUsers.length > 0) {
        html += `
        <div class="col-span-full w-full flex flex-col items-center justify-center border-t border-dashed border-red-300 dark:border-red-900/50 pt-4 mt-2">
            <button type="button" onclick="window.toggleBlockedUsersList()" class="bg-white dark:bg-slate-800 border border-red-300 dark:border-red-800 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-slate-700 px-4 py-2 rounded-xl text-xs font-black shadow-sm transition flex items-center gap-2 mb-3">
                ${window.showBlockedUsersList ? '🔼 إخفاء الحسابات المحظورة' : '🔽 عرض الحسابات المحظورة والمطرودة'} (${blockedUsers.length})
            </button>
        </div>`;

        if (window.showBlockedUsersList) {
            html += blockedUsers.map(u => generateCard(u)).join('');
        }
    }

    list.innerHTML = html;
};

// 3️⃣ دالة التيمات بعد إصلاح (شكل التحديد + فلتر التيم ليدر)
window.renderTeamsManagementList = () => {
    const list = document.getElementById('fullScreenTeamsList');
    if (!list) return;
    
    // 💡 الإصلاح: التيم ليدر يشوف تيمه بس فوق
    let fTeams = teamsStore;
    if (window.myPermissions.isTeamLeader && currentUserRole !== 'admin') {
        fTeams = teamsStore.filter(t => t.id === window.currentUserTeamId);
    }

    /* فلتر الفرق: نفس صندوق البحث في الشاشة (#empSearchBoxFullScreen) بيفلتر الفرق كمان،
       والمسح بيرجّع القايمة كلها. قبل كده الدالة مكانتش بتقرأ أي قيمة بحث خالص. */
    const _teamQ = String((document.getElementById('empSearchBoxFullScreen') || {}).value || '').trim().toLowerCase();
    if (_teamQ) {
        const _teamsBefore = fTeams.length;
        fTeams = fTeams.filter(t => String((t && t.name) || '').toLowerCase().indexOf(_teamQ) !== -1);
        if (fTeams.length === 0) {
            list.innerHTML = '<div class="p-4 w-full text-center text-slate-500 font-bold bg-slate-100 rounded-xl border border-dashed">مفيش فريق فيه «' + esc(_teamQ) + '» من ' + _teamsBefore + ' فريق.</div>';
            return;
        }
    }

    if (typeof fTeams === 'undefined' || !fTeams || fTeams.length === 0) {
        list.innerHTML = '<div class="p-4 w-full text-center text-slate-500 font-bold bg-slate-100 rounded-xl border border-dashed">لا يوجد فرق مسجلة حتى الآن.</div>';
        return;
    }
    
    list.innerHTML = fTeams.map(t => {
        // 💡 تلوين التيم وحساب عدد أعضائه النشطين
        const isActive = window.currentTeamFilterId === t.id ? 'bg-blue-50 border-navy shadow-md ring-2 ring-blue-100' : 'bg-white border-slate-200 hover:border-navy hover:shadow-md';
        const membersCount = (window.allUsersData || []).filter(u => u.teamId === t.id && u.role !== 'blocked' && u.role !== 'pending').length;
        
        return `
        <div onclick="window.showTeamMembers('${esc(t.id)}')" class="cursor-pointer group flex justify-between items-center p-3.5 rounded-xl border w-full transition-all duration-200 ${isActive}">
            <div class="flex items-center gap-2 overflow-hidden">
                <span class="text-xs font-black text-navy group-hover:text-indigo-600 transition truncate">👥 ${esc(t.name)}</span>
                <span class="bg-indigo-100 text-indigo-800 dark:bg-indigo-900/50 dark:text-indigo-300 text-[10px] px-2 py-0.5 rounded-full font-black shrink-0 eng-num">${membersCount} عضو</span>
            </div>
            <button type="button" onclick="event.stopPropagation(); window.deleteTeam('${esc(t.id)}')" class="text-slate-400 hover:text-red-500 transition outline-none shrink-0 mr-2">
                <span class="text-xl">&times;</span>
            </button>
        </div>
        `;
    }).join('');
};

window.deleteTeam = async (id, teamNameArg) => {
    const teamName = ((window.teamsStore || []).find(t => t.id === id) || {}).name || teamNameArg || id;
    if (!window.myPermissions.canManageTeams && currentUserRole !== 'admin') return;
    if (confirm(`هل أنت متأكد من حذف فريق "${teamName}"؟`)) {
        await deleteDoc(doc(db, 'teams', id));
        if(window.addLog) window.addLog(`تم حذف الفريق: ${teamName}`);
    }
};
// ==========================================
// 👨‍💼 بروفايل الموظف الشامل VIP (المنطق البرمجي)
// ==========================================

window.currentDashboardAgentVIP = '';
window.currentDashboardAgentIdVIP = null;

// ==========================================
// 👨‍💼 بروفايل الموظف الشامل VIP (المنطق والصلاحيات)
// ==========================================

window.currentDashboardAgentVIP = '';
window.currentDashboardAgentIdVIP = null;

// ==========================================
// 🗓️ فلتر المدة في بروفايل السيلز: الشهر زي ما هو + مدى (٣ شهور / ٦ شهور / السنة / مدى مخصص)
// نفس بيانات الشهر ونفس الحسابات — الفرق بس في تحديد الفترة
// ==========================================
window.agentPeriodVIP = window.agentPeriodVIP || { mode: 'month' };

window.agentPeriodAllowedVIP = () => window.currentUserRole === 'admin' || !!(window.myPermissions && window.myPermissions.canSalesPeriod);

const __agentMonthNowVIP = () => { const n = new Date(); return n.getFullYear() + '-' + String(n.getMonth() + 1).padStart(2, '0'); };
const __agentBaseMonthVIP = () => { const mi = document.getElementById('agentMonthFilterVIP'); const v = mi ? String(mi.value || '') : ''; return /^\d{4}-\d{2}$/.test(v) ? v : __agentMonthNowVIP(); };
const __agentShiftMonthVIP = (m, delta) => { const parts = String(m).split('-'); const y = Number(parts[0]); const mo = Number(parts[1]); const d = new Date(y, (mo - 1) + delta, 1); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); };

// بيرجع {from,to} لو الفترة مش "الشهر" — وبيرجع null في وضع الشهر العادي
window.agentRangeVIP = () => {
    const mode = (window.agentPeriodVIP && window.agentPeriodVIP.mode) || 'month';
    if (mode === 'month' || !window.agentPeriodAllowedVIP()) return null;
    if (mode === 'custom') {
        const f = String((document.getElementById('agentRangeFromVIP') || {}).value || '');
        const t = String((document.getElementById('agentRangeToVIP') || {}).value || '');
        if (!/^\d{4}-\d{2}$/.test(f) || !/^\d{4}-\d{2}$/.test(t)) return null;
        return f <= t ? { from: f, to: t } : { from: t, to: f };
    }
    const base = __agentBaseMonthVIP();
    if (mode === '3') return { from: __agentShiftMonthVIP(base, -2), to: base };
    if (mode === '6') return { from: __agentShiftMonthVIP(base, -5), to: base };
    if (mode === 'year') return { from: base.slice(0, 4) + '-01', to: base };
    return null;
};

// نفس منطق فلتر الشهر الحالي بالحرف، بس على الفترة
window.agentInRangeVIP = (month) => {
    const r = window.agentRangeVIP();
    const m = String(month || '');
    if (!r) { const mi = document.getElementById('agentMonthFilterVIP'); const sel = mi ? String(mi.value || '') : ''; return !sel || m === sel; }
    return !!m && m >= r.from && m <= r.to;
};

window.agentRangeMonthsVIP = () => {
    const r = window.agentRangeVIP();
    if (!r) return 1;
    const f = r.from.split('-').map(Number), t = r.to.split('-').map(Number);
    return Math.max(1, (t[0] - f[0]) * 12 + (t[1] - f[1]) + 1);
};

// لو نسخة الصفحة القديمة مفيهاش مكان الفلتر، بنعمله بنفسه (مرة واحدة) — لما index.html يتحدث بيبقى موجود أصلاً
window.ensureAgentPeriodUIVIP = () => {
    const monthEl = document.getElementById('agentMonthFilterVIP');
    if (!monthEl || document.getElementById('agentPeriodRowVIP')) return;
    const header = monthEl.closest('div');
    if (!header) return;
    const wrap = document.createElement('div');
    wrap.innerHTML = '<div id="agentPeriodRowVIP" class="flex flex-wrap gap-1 mb-2"></div>' +
        '<div id="agentPeriodCustomVIP" style="display:none" class="items-center gap-1.5 mb-2 bg-slate-50 border border-slate-200 rounded-lg p-1.5">' +
        '<span class="text-[9px] text-slate-500 font-black">من</span>' +
        '<input id="agentRangeFromVIP" type="month" title="أول شهر في المدى" class="border border-slate-200 p-1 rounded-md outline-none text-[10px] eng-num focus:border-navy text-center bg-white flex-1 min-w-0">' +
        '<span class="text-[9px] text-slate-500 font-black">إلى</span>' +
        '<input id="agentRangeToVIP" type="month" title="آخر شهر في المدى" class="border border-slate-200 p-1 rounded-md outline-none text-[10px] eng-num focus:border-navy text-center bg-white flex-1 min-w-0">' +
        '</div>' +
        '<div id="agentPeriodLabelVIP" style="display:none" class="text-[9px] text-slate-500 font-black mb-2 eng-num text-center"></div>';
    Array.from(wrap.children).forEach(n => header.after(n));
    const f = document.getElementById('agentRangeFromVIP'); if (f) f.onchange = () => window.applyAgentRangeVIP();
    const t = document.getElementById('agentRangeToVIP'); if (t) t.onchange = () => window.applyAgentRangeVIP();
};

window.renderAgentPeriodUIVIP = () => {
    const row = document.getElementById('agentPeriodRowVIP');
    if (!row) return;
    const custom = document.getElementById('agentPeriodCustomVIP');
    const label = document.getElementById('agentPeriodLabelVIP');
    const allowed = window.agentPeriodAllowedVIP();
    row.style.display = allowed ? 'flex' : 'none';
    if (!allowed) {
        if (custom) custom.style.display = 'none';
        if (label) { label.style.display = 'none'; label.innerText = ''; }
        window.agentPeriodVIP = { mode: 'month' };
        return;
    }
    const mode = (window.agentPeriodVIP && window.agentPeriodVIP.mode) || 'month';
    const items = [
        { id: 'month', t: 'الشهر', tip: 'زي ما هو: مبيعات الشهر المكتوب في خانة الشهر' },
        { id: '3', t: 'آخر ٣ شهور', tip: 'مبيعات آخر ٣ شهور، تنتهي بالشهر المكتوب في خانة الشهر' },
        { id: '6', t: 'آخر ٦ شهور', tip: 'مبيعات آخر ٦ شهور، تنتهي بالشهر المكتوب في خانة الشهر' },
        { id: 'year', t: 'هذه السنة', tip: 'مبيعات من أول يناير لحد الشهر المكتوب في نفس السنة' },
        { id: 'custom', t: 'مدى مخصص', tip: 'اختار أول شهر وآخر شهر بنفسك' }
    ];
    row.innerHTML = items.map(it => {
        const on = mode === it.id;
        const cls = on ? 'bg-navy text-white border-navy shadow-sm' : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100';
        return '<button type="button" onclick="window.setAgentPeriodVIP(\'' + it.id + '\')" title="' + it.tip + '" class="border ' + cls + ' px-2 py-1 rounded-lg text-[9px] font-black transition whitespace-nowrap">' + it.t + '</button>';
    }).join('');
    if (custom) custom.style.display = (mode === 'custom') ? 'flex' : 'none';
    const r = window.agentRangeVIP();
    if (label) {
        if (r) { label.style.display = 'block'; label.innerText = 'الفترة: ' + r.from.split('-').reverse().join('-') + ' ← ' + r.to.split('-').reverse().join('-'); }
        else { label.style.display = 'none'; label.innerText = ''; }
    }
};

window.setAgentPeriodVIP = (mode) => {
    window.agentPeriodVIP = { mode: mode || 'month' };
    if (window.agentPeriodVIP.mode === 'custom') {
        const f = document.getElementById('agentRangeFromVIP');
        const t = document.getElementById('agentRangeToVIP');
        const base = __agentBaseMonthVIP();
        if (f && !f.value) f.value = __agentShiftMonthVIP(base, -2);
        if (t && !t.value) t.value = base;
    }
    window.renderAgentPeriodUIVIP();
    window.calculateAgentStatsVIP();
    window.loadAgentRecordsVIP();
};

window.applyAgentRangeVIP = () => {
    window.agentPeriodVIP = { mode: 'custom' };
    window.renderAgentPeriodUIVIP();
    window.calculateAgentStatsVIP();
    window.loadAgentRecordsVIP();
};

window.openAgentDashboard = (argId, argName) => {
    let finalAgentName = argName || ((argId && (window.allUsersData || []).find(u => u.id === argId) || {}).name) || window.currentAgentName;
    let finalAgentId = argId;

    if (!finalAgentId && window.allUsersData) {
        const me = window.allUsersData.find(u => u.name === finalAgentName || u.email === window.currentUserEmail);
        if (me) {
            finalAgentId = me.id;
            finalAgentName = me.name || finalAgentName;
        }
    }

    window.currentDashboardAgentVIP = finalAgentName || "الموظف الحالي";
    window.currentDashboardAgentIdVIP = finalAgentId;
    
    const oldModal = document.getElementById('agentDashboardModal');
    if (oldModal) oldModal.style.display = 'none';

    const modal = document.getElementById('premiumAgentDashboardModal');
    if (modal) {
        // 💡 الحل السحري: رفعنا مستوى الـ z-index برمجياً عشان تظهر فوق شاشة التيمات
        modal.style.zIndex = '10600'; 
        modal.style.display = 'flex';
        
        if(document.getElementById('agentDashNameVIP')) document.getElementById('agentDashNameVIP').innerText = window.currentDashboardAgentVIP;
        
        if (finalAgentId && window.allUsersData) {
            const agentData = window.allUsersData.find(u => u.id === finalAgentId);
            if (agentData) {
                if(document.getElementById('agentDashRoleVIP')) document.getElementById('agentDashRoleVIP').innerText = agentData.role || 'سيلز';
                if(document.getElementById('agentDashPhoneVIP')) document.getElementById('agentDashPhoneVIP').innerText = agentData.phone || 'رقم غير مسجل';
                
                let teamStr = 'بدون تيم';
                if (agentData.teamId && typeof teamsStore !== 'undefined') {
                    const t = teamsStore.find(x => x.id === agentData.teamId);
                    if(t) teamStr = t.name;
                }
                if(document.getElementById('agentDashTeamVIP')) document.getElementById('agentDashTeamVIP').innerText = teamStr;
                
                if(document.getElementById('agentTargetInputVIP')) {
                    document.getElementById('agentTargetInputVIP').value = agentData.target ? formatMoney(agentData.target) : '';
                }
            }
        }

        const isManager = currentUserRole === 'admin' || (window.myPermissions && window.myPermissions.canManageUsers);
        if(document.getElementById('adminTargetControlsVIP')) document.getElementById('adminTargetControlsVIP').style.display = isManager ? 'flex' : 'none';
        if(document.getElementById('adminHRControlsVIP')) document.getElementById('adminHRControlsVIP').style.display = isManager ? 'flex' : 'none';

        const monthInput = document.getElementById('agentMonthFilterVIP');
        if (monthInput && !monthInput.value) {
            const now = new Date();
            monthInput.value = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
        }

        window.ensureAgentPeriodUIVIP();
        if (document.getElementById('agentPeriodRowVIP')) window.renderAgentPeriodUIVIP();

        window.calculateAgentStatsVIP();
        window.loadAgentRecordsVIP();
    }
};

window.calculateAgentStatsVIP = async () => {
    let agentName = window.currentDashboardAgentVIP;
    if (!agentName) return;

    const tableBody = document.getElementById('agentSalesTableBodyVIP');
    if (tableBody) tableBody.innerHTML = '<tr><td colspan="4" class="p-5 text-center text-slate-500 font-bold">جاري حساب المبيعات والروابط... ⏳</td></tr>';

    try {
        // سحب بيانات الموظف لمعرفة ما إذا كان يمتلك فريقاً
        let agentData = window.allUsersData ? window.allUsersData.find(u => u.id === window.currentDashboardAgentIdVIP || u.name === agentName) : null;
        let isTeamLeader = agentData && agentData.role && agentData.role.includes('leader');
        let agentTeamName = '';
        if (agentData && agentData.teamId && window.teamsStore) {
            let t = window.teamsStore.find(x => x.id === agentData.teamId);
            if (t) agentTeamName = t.name;
        }

        // 💡 التوفير الذكي: سحب المبيعات من الفايربيز مرة واحدة فقط وحفظها في الذاكرة
        const alreadyHasSold = Array.isArray(window.dataStore) && window.dataStore.some(p => p.status === 'تم البيع');
        if (!alreadyHasSold) {
            const { collection, getDocs, query, where } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
            const q = query(collection(db, 'properties'), where('status', '==', 'تم البيع'));
            const querySnapshot = await getDocs(q);
            const soldProps = querySnapshot.docs.map(d => ({ id: d.id, ...d.data() }));
            const otherProps = window.dataStore ? window.dataStore.filter(p => p.status !== 'تم البيع') : [];
            window.dataStore = [...otherProps, ...soldProps];
        }

        const soldProperties = (window.dataStore || []).filter(p => p.status === 'تم البيع');
        
        let count = 0, volume = 0, totalComm = 0;
        let __commPend = null; const __markP = (c) => { if (c && c.pending) __commPend = (__commPend === 'loading' || c.state === 'loading') ? 'loading' : 'error'; };
        let tCount = 0, tVolume = 0, tComm = 0; // لبيانات فريق التيم ليدر
        let salesListHTML = '';
        
        const monthInput = document.getElementById('agentMonthFilterVIP');
        let selectedMonth = monthInput ? monthInput.value : '';
        const __rangeVIP = window.agentRangeVIP();

        soldProperties.forEach((data) => {
            const doc = { id: data.id };
            
            const _splitNames = String(data.salesName || '').split(/[\s]*[\+\/،,][\s]*|[\s]+و[\s]+/).map(n => n.trim()).filter(n => n.length > 0);
            let isDirectSale = _splitNames.includes(String(agentName).trim());
            let isTeamSale = isTeamLeader && agentTeamName && data.teamName === agentTeamName;
            let __isSecondTL = isTeamLeader && agentTeamName && data.secondDealTeamName === agentTeamName && data.teamName !== agentTeamName;

            // إذا لم يكن السيلز له علاقة بالبيعة يتخطاها
            if (!isDirectSale && !isTeamSale && !__isSecondTL) return; 

            let rawDate = data.statusDate || data.date || data.saleDate || '';
            let propMonth = rawDate.length >= 7 ? rawDate.substring(0, 7) : (data.month || data.statusMonth || '');
            if (!window.agentInRangeVIP(propMonth)) return;

            // second team's lead on a two-team sale: gets only his share of the TL commission (counts and volume stay as before)
            if (__isSecondTL) {
                let __raw2 = data.tlComm !== undefined ? data.tlComm : (data.teamCommission || 0);
                const __tf2 = window.__commEff && window.__commEff.tlFor ? window.__commEff.tlFor(data, agentTeamName, Number(__raw2) || 0) : null;
                if (__tf2) { __markP(__tf2); if (__tf2.split) tComm += __tf2.amount; } // only a real split gives the second lead anything; unallocated sales stay with the first team as before
            }
            if (!isDirectSale && !isTeamSale) return;

            let price = Number(data.priceAtSale) || Number(data.price) || 0;
            if (price === 0 && typeof data.price === 'string') {
                price = Number(data.price.replace(/[^0-9\.]+/g, "")) || 0;
            }

            // 👑 حسابات التيم ليدر (مبيعات فريقه)
            if (isTeamSale) {
                tCount++;
                tVolume += price;
                let rawTLComm = data.tlComm !== undefined ? data.tlComm : (data.teamCommission || 0);
                const __ceT = window.__commEff && window.__commEff.forSale ? window.__commEff.forSale(data) : null;
                __markP(__ceT);
                if (__ceT && !__ceT.pending) rawTLComm = __ceT.tl;
                { let __v = typeof rawTLComm === 'number' ? rawTLComm : Number(String(rawTLComm).replace(/[^0-9\.\-]/g, "")) || 0;
                  const __tf1 = window.__commEff && window.__commEff.tlFor ? window.__commEff.tlFor(data, agentTeamName, __v) : null;
                  tComm += __tf1 ? __tf1.amount : __v; }
            }

            // 👤 حسابات السيلز الشخصية (تدعم فصل نسبة التارجت عن نسبة العمولة)
            if (isDirectSale) {
                let names = data.salesName.split(/[\s]*[\+\/،,][\s]*|[\s]+و[\s]+/).map(n => n.trim()).filter(n => n.length > 0);
                let sharePct = 100;
                let commSharePct = 100;
                if (names.length === 2) {
                    let firstTargetPct = data.sharedFirstPct !== undefined ? parseFloat(data.sharedFirstPct) : 50;
                    let firstCommPct = data.sharedCommFirstPct !== undefined ? parseFloat(data.sharedCommFirstPct) : firstTargetPct;
                    sharePct = (names[0] === agentName) ? firstTargetPct : (100 - firstTargetPct);
                    commSharePct = (names[0] === agentName) ? firstCommPct : (100 - firstCommPct);
                } else if (names.length > 2) {
                    sharePct = 100 / names.length;
                    commSharePct = 100 / names.length;
                }
                let myVolume = price * (sharePct / 100);

                let rawComm = data.salesComm !== undefined ? data.salesComm : (data.commission || data.comm || 0);
                let totalUnitSalesComm = typeof rawComm === 'number' ? rawComm : Number(String(rawComm).replace(/[^0-9\.\-]/g, "")) || 0;
                const __ceS = window.__commEff && window.__commEff.forSale ? window.__commEff.forSale(data) : null;
                __markP(__ceS);
                if (__ceS && !__ceS.pending) totalUnitSalesComm = __ceS.sales;
                let comm = names.length > 1 ? Math.round(totalUnitSalesComm * (commSharePct / 100)) : totalUnitSalesComm;

                count++;
                volume += myVolume;
                totalComm += comm;
                
                salesListHTML += `
                    <tr class="border-b text-center text-[10px] hover:bg-slate-50 transition">
                        <td class="p-3 font-bold text-slate-700">${esc(data.code || doc.id)} <span class="block text-[8px] text-slate-400 mt-1">${esc(data.area || '')}</span></td>
                        <td class="p-3 text-emerald-600 font-black eng-num bg-emerald-50/30">${window.formatMoney(myVolume)} ج</td>
                        <td class="p-3 text-blue-600 font-black eng-num bg-blue-50/30">${__commPend === 'loading' ? '...' : window.formatMoney(comm) + ' ج'}</td>
                        <td class="p-3 text-[9px] text-slate-500 font-bold text-left eng-num">${rawDate}</td>
                    </tr>
                `;
            }
        });

        // إظهار أو إخفاء صندوق التيم ليدر
        const tlBox = document.getElementById('tlStatsBoxVIP');
        if (tlBox) {
            if (isTeamLeader) {
                tlBox.style.display = 'flex';
                if(document.getElementById('agentTeamVolumeVIP')) document.getElementById('agentTeamVolumeVIP').innerText = window.formatMoney(tVolume) + ' ج';
                if(document.getElementById('agentTeamSalesCountVIP')) document.getElementById('agentTeamSalesCountVIP').innerText = tCount;
                if(document.getElementById('agentTeamCommVIP')) document.getElementById('agentTeamCommVIP').innerHTML = __commPend === 'loading' ? 'جاري تحميل التعديلات...' : window.formatMoney(tComm) + ' ج' + (__commPend === 'error' ? ' <span style="color:#b00;font-size:10px">(بدون التعديلات، تعذر التحميل) <button onclick="window.__commEff.retry()">إعادة المحاولة</button></span>' : '');
            } else {
                tlBox.style.display = 'none';
            }
        }

        /* نفس العداد الصغير من مستند الموظف بدل agent_activity (اللي الـ shim بيوقفها) */
        let linksCount = 0;
        (function () {
            const u = (window.allUsersData || []).find(x => String(x.name || '').trim() === String(agentName || '').trim());
            const stats = (u && u.linkStats) || null;
            if (!stats) return;
            if (__rangeVIP) {
                Object.keys(stats || {}).forEach(k => { if (/^\d{4}-\d{2}$/.test(k) && k >= __rangeVIP.from && k <= __rangeVIP.to) linksCount += Number(stats[k] || 0) || 0; });
                return;
            }
            if (selectedMonth) { linksCount = Number(stats[selectedMonth] || 0); return; }
            const now = new Date();
            const monthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
            linksCount = Number(stats[monthKey] || 0);
        })();

        if(document.getElementById('agentTotalSalesCountVIP')) document.getElementById('agentTotalSalesCountVIP').innerText = `${count} بيعة`;
        if(document.getElementById('agentTotalSalesValueVIP')) document.getElementById('agentTotalSalesValueVIP').innerText = window.formatMoney(volume) + ' ج';
        if(document.getElementById('agentTotalCommVIP')) document.getElementById('agentTotalCommVIP').innerHTML = __commPend === 'loading' ? 'جاري تحميل التعديلات...' : window.formatMoney(totalComm) + ' ج' + (__commPend === 'error' ? ' <span style="color:#b00;font-size:10px">(بدون التعديلات، تعذر التحميل) <button onclick="window.__commEff.retry()">إعادة المحاولة</button></span>' : '');
        
        if(document.getElementById('agentLinksSentVIP')) document.getElementById('agentLinksSentVIP').innerText = `${linksCount} 🔗`;
        let convRate = linksCount > 0 ? ((count / linksCount) * 100).toFixed(1) : 0;
        if(document.getElementById('agentConversionRateVIP')) document.getElementById('agentConversionRateVIP').innerText = `تحويل ${convRate}%`;

        const __salesTitleVIP = document.getElementById('agentSalesTitleVIP');
        if (__salesTitleVIP) __salesTitleVIP.innerText = __rangeVIP ? 'تفاصيل مبيعات الفترة المحددة' : 'تفاصيل مبيعات الشهر المحدد';
        if (tableBody) {
            tableBody.innerHTML = salesListHTML || '<tr><td colspan="4" class="p-8 text-center text-slate-400 font-bold italic">' + (__rangeVIP ? 'لم يتم تسجيل أي مبيعات في هذه الفترة.' : 'لم يتم تسجيل أي مبيعات في هذا الشهر.') + '</td></tr>';
        }

        const targetInput = document.getElementById('agentTargetInputVIP');
        const targetLabel = document.getElementById('agentTargetLabelMainVIP');
        const targetBar = document.getElementById('agentTargetBarMainVIP');
        
        if (targetInput && targetLabel && targetBar) {
            let targetVal = Number(targetInput.value.replace(/[^0-9\.]+/g, "")) || 0;
            const __monthsVIP = window.agentRangeMonthsVIP();
            if (__rangeVIP && __monthsVIP > 1) targetVal = targetVal * __monthsVIP;
            const __targetNoteVIP = document.getElementById('agentTargetPeriodNoteVIP');
            if (__targetNoteVIP) {
                if (__rangeVIP && __monthsVIP > 1 && targetVal > 0) { __targetNoteVIP.style.display = 'block'; __targetNoteVIP.innerText = 'تارجت الفترة (' + __monthsVIP + ' شهور): ' + window.formatMoney(targetVal) + ' ج'; }
                else { __targetNoteVIP.style.display = 'none'; __targetNoteVIP.innerText = ''; }
            }
            if (targetVal > 0) {
                let pct = ((volume / targetVal) * 100).toFixed(1);
                targetLabel.innerText = `${pct}%`;
                targetBar.style.width = `${Math.min(pct, 100)}%`;
                
                if(pct < 50) targetBar.className = "h-full rounded-full transition-all duration-1000 bg-red-500";
                else if(pct < 100) targetBar.className = "h-full rounded-full transition-all duration-1000 bg-amber-500";
                else targetBar.className = "h-full rounded-full transition-all duration-1000 bg-emerald-500";
            } else {
                targetLabel.innerText = `0%`;
                targetBar.style.width = `0%`;
                targetBar.className = "h-full rounded-full transition-all duration-1000 bg-slate-300";
            }
        }

    } catch (error) {
        if (tableBody) tableBody.innerHTML = '<tr><td colspan="4" class="p-5 text-center text-red-500 font-bold">حدث خطأ أثناء جلب البيانات.</td></tr>';
    }
};

window.saveAgentTargetVIP = async () => {
    if (currentUserRole !== 'admin' && !(window.myPermissions && window.myPermissions.canManageUsers)) return;
    const val = unformatMoney(document.getElementById('agentTargetInputVIP').value);
    if (!window.currentDashboardAgentIdVIP) return;
    
    try {
        const { doc, updateDoc } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
        await updateDoc(doc(db, 'users', window.currentDashboardAgentIdVIP), { target: val });
        if(window.showToast) window.showToast("تم حفظ تارجت الموظف بنجاح 🎯", "success");
        window.calculateAgentStatsVIP();
    } catch(e) { alert("خطأ: " + e.message); }
};

// 🎯 دالة إضافة سلفة أو مكافأة من بروفايل السيلز (بتسمّع في المالية أوتوماتيك وتدعم الاسترداد)
window.addAgentRecordVIP = async () => {
    if (currentUserRole !== 'admin' && !(window.myPermissions && window.myPermissions.canManageUsers)) return;
  const type = document.getElementById('recordTypeVIP').value; // خصم أو مكافأة
const rawAmt = unformatMoney(document.getElementById('recordAmountVIP').value);
const amt = Math.abs(rawAmt); // لضمان قيمة موجبة دائماً في الحسابات
const note = document.getElementById('recordNoteVIP').value.trim();

if (rawAmt < 0) {
    alert("برجاء إدخال المبلغ كقيمة موجبة، واختيار نوع العملية الصحيح من القائمة بدلاً من كتابة سالب.");
    return;
}
if (amt === 0 || !note) return alert("أدخل المبلغ والسبب بشكل صحيح.");
    if (!window.currentDashboardAgentIdVIP) return;

    let isAdvance = false;
    if (type === 'خصم') {
        if (amt > 0) {
            isAdvance = confirm(`هل مبلغ الـ ${amt} ده (سلفة نقدية) استلمها الموظف في إيده وخرجت من الخزينة؟\n\n- اضغط OK لو سلفة نقدية.\n- اضغط Cancel لو مجرد جزاء أو خصم إداري.`);
        } else {
            isAdvance = confirm(`هل مبلغ الـ ${Math.abs(amt)} الذي تم كتابته بالسالب معناه أن الموظف (أرجع السلفة) للخزينة؟\n\n- اضغط OK لو الفلوس دخلت الخزنة.\n- اضغط Cancel لو مجرد تسوية.`);
        }
    }

    try {
        const { doc, getDoc, updateDoc, collection, addDoc, query, where, getDocs, serverTimestamp } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
        
        const userRef = doc(db, 'users', window.currentDashboardAgentIdVIP);
        const snap = await getDoc(userRef);
        if (!snap.exists()) return;
        
        let userData = snap.data();
        let recs = userData.records || [];
        let today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().split('T')[0];
        
        const monthInput = document.getElementById('agentMonthFilterVIP');
        let currentMonth = monthInput && monthInput.value ? monthInput.value : today.substring(0, 7);

       // تحديث بروفايل الموظف في الفايربيز وفي الذاكرة المحلية
        recs.push({
            type: type,
            amount: amt,
            note: note,
            date: today,
            addedBy: window.currentAgentName || 'الإدارة'
        });
        await updateDoc(userRef, { records: recs });
        if (Array.isArray(window.allUsersData)) {
            const cachedUser = window.allUsersData.find(u => u.id === window.currentDashboardAgentIdVIP);
            if (cachedUser) cachedUser.records = recs;
        }

        // التسميع أوتوماتيك في شيت المرتبات (المالية)
        const salQuery = query(collection(db, 'finance_salaries'), where('userId', '==', window.currentDashboardAgentIdVIP), where('month', '==', currentMonth));
        const salSnap = await getDocs(salQuery);
        
        let internalField = type === 'خصم' ? 'deduct' : 'bonus';
        let internalReasonField = type === 'خصم' ? 'deductReason' : 'bonusReason';

        if (!salSnap.empty) {
            let salDoc = salSnap.docs[0];
            let salData = salDoc.data();
            let newTotal = (Number(salData[internalField]) || 0) + amt;
            let oldReason = salData[internalReasonField] || '';
            let newReason = oldReason ? `${oldReason} | ${note}` : note;
            
            await updateDoc(doc(db, 'finance_salaries', salDoc.id), {
                [internalField]: newTotal,
                [internalReasonField]: newReason
            });
        } else {
            let newSal = {
                userId: window.currentDashboardAgentIdVIP,
                empName: userData.name || '',
                empRole: userData.role || 'sales',
                basic: Number(userData.basicSalary) || 0,
                bonus: type === 'مكافأة' ? amt : 0,
                bonusReason: type === 'مكافأة' ? note : '',
                deduct: type === 'خصم' ? amt : 0,
                deductReason: type === 'خصم' ? note : '',
                month: currentMonth,
                isPaid: false
            };
            await addDoc(collection(db, 'finance_salaries'), newSal);
        }

        // 🎯 لو سلفة نقدية، ارميها كقيد في الخزينة
        if (type === 'خصم' && isAdvance) {
            let transType = 'expense';
            let transAmount = amt;
            let debitM = 'سلف عاملين', debitS = userData.name || '';
            let creditM = 'الخزينة', creditS = 'خزينة الرئيسية';
            let descText = `سلفة نقدية للموظف ${userData.name || ''}`;

            // 🎯 لو المبلغ سالب (إرجاع سلفة)، نعكس القيد لـ إيراد (مدين)
            if (amt < 0) {
                transType = 'income';
                transAmount = Math.abs(amt);
                debitM = 'الخزينة'; debitS = 'خزينة الرئيسية';
                creditM = 'سلف عاملين'; creditS = userData.name || '';
                descText = `استرداد سلفة من الموظف ${userData.name || ''}`;
            }

            await addDoc(collection(db, 'finance_transactions'), {
                type: transType, amount: transAmount,
                debitMain: debitM, debitSub: debitS,
                creditMain: creditM, creditSub: creditS,
                desc: descText, paymentMethod: 'نقدي', note: note,
                date: today, time: serverTimestamp(), addedBy: window.currentAgentName || 'الإدارة'
            });
        }

        document.getElementById('recordAmountVIP').value = '';
        document.getElementById('recordNoteVIP').value = '';
        if(window.showToast) window.showToast("تم الإضافة والتسميع في قسم الحسابات بنجاح ⚖️", "success");
        
        window.loadAgentRecordsVIP();

    } catch(e) { alert("خطأ: " + e.message); }
};

// 🎯 دالة حذف سجل من بروفايل الموظف (بترد الفلوس للمالية أوتوماتيك)
window.deleteAgentRecordVIP = async (index, sig) => {
    if (currentUserRole !== 'admin' && !(window.myPermissions && window.myPermissions.canManageUsers)) return alert('عفواً، لا تملك صلاحية مسح السجلات.');
    if (!confirm('⚠️ هل أنت متأكد من مسح هذا السجل نهائياً؟ (سيتم تعديل رصيد المرتبات للموظف أوتوماتيكياً)')) return;
    if (!window.currentDashboardAgentIdVIP) return;

    try {
        const { doc, getDoc, updateDoc, collection, query, where, getDocs } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
        const userRef = doc(db, 'users', window.currentDashboardAgentIdVIP);
        const snap = await getDoc(userRef);
        if (!snap.exists()) return;
        
        let userData = snap.data();
        let recs = userData.records || [];
        
        if (index < 0 || index >= recs.length) return;

        // نتأكد أن السجل في هذا الموضع هو نفسه الذي ضغط عليه المستخدم (قد يضيف مدير آخر سجلات)
        const _same = (r) => r && sig && String(r.date||'') === sig.date && String(r.type||'') === sig.type && (Number(r.amount)||0) === sig.amount && String(r.note||'') === sig.note;
        if (sig && !_same(recs[index])) {
            const found = recs.findIndex(_same);
            if (found === -1) { alert('السجل تغيّر أو اتحذف بالفعل، افتح البروفايل تاني وراجع.'); window.loadAgentRecordsVIP(); return; }
            index = found;
        }
        let deletedRecord = recs[index];
        let recMonth = deletedRecord.date ? deletedRecord.date.substring(0, 7) : '';
        let type = deletedRecord.type;
        let amt = Number(deletedRecord.amount) || 0;

        // مسح السجل من البروفايل وتحديث الذاكرة
        recs.splice(index, 1);
        await updateDoc(userRef, { records: recs });
        if (Array.isArray(window.allUsersData)) {
            const cachedUser = window.allUsersData.find(u => u.id === window.currentDashboardAgentIdVIP);
            if (cachedUser) cachedUser.records = recs;
        }

        // رد الفلوس لشيت المرتبات في الشهر الخاص بالعملية
        if (recMonth) {
            const salQuery = query(collection(db, 'finance_salaries'), where('userId', '==', window.currentDashboardAgentIdVIP), where('month', '==', recMonth));
            const salSnap = await getDocs(salQuery);
            if (!salSnap.empty) {
                let salDoc = salSnap.docs[0];
                let salData = salDoc.data();
                let internalField = type === 'خصم' ? 'deduct' : (type === 'مكافأة' ? 'bonus' : null);
                
                if (internalField) {
                    let newTotal = (Number(salData[internalField]) || 0) - amt;
                    if (newTotal < 0) newTotal = 0; 
                    await updateDoc(doc(db, 'finance_salaries', salDoc.id), { [internalField]: newTotal });
                }
            }
        }

        if(window.showToast) window.showToast("تم مسح السجل وتحديث مرتب الموظف بنجاح 🗑️", "success");
        window.loadAgentRecordsVIP(); 
    } catch(e) { alert("خطأ أثناء المسح: " + e.message); }
};

// دالة عرض السجلات والحسابات المالية للموظف (تقرأ من الذاكرة أولاً لتوفير القراءات)
window.loadAgentRecordsVIP = async () => {
    const list = document.getElementById('agentRecordsListVIP');
    if (!list || !window.currentDashboardAgentIdVIP) return;
    
    list.innerHTML = '<div class="text-center text-[10px] text-slate-400 py-4">جاري التحميل... ⏳</div>';
    
    try {
        let userData = Array.isArray(window.allUsersData)
            ? window.allUsersData.find(u => u.id === window.currentDashboardAgentIdVIP)
            : null;

        if (!userData) {
            const { doc, getDoc } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
            const snap = await getDoc(doc(db, 'users', window.currentDashboardAgentIdVIP));
            if (!snap.exists()) return;
            userData = { id: snap.id, ...snap.data() };
        }
        const recs = userData.records || [];
        const __rangeVIP = window.agentRangeVIP();
        const __monthsVIP = window.agentRangeMonthsVIP();
        const basicSal = (Number(userData.basicSalary) || 0) * __monthsVIP;
        
        // 1. تحديد الشهر المفلتر
        const monthInput = document.getElementById('agentMonthFilterVIP');
        let selectedMonth = monthInput && monthInput.value ? monthInput.value : '';
        if (!selectedMonth) {
            const now = new Date();
            selectedMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
        }

        let totalBonus = 0;
        let totalDeduct = 0;
        let filteredRecsHTML = '';

        const isManager = currentUserRole === 'admin' || (window.myPermissions && window.myPermissions.canManageUsers);

        // 2. تصفية وعرض السجلات
        if (recs.length === 0) {
            filteredRecsHTML = '<div class="text-center text-[10px] text-slate-400 py-4 italic">سجل الموظف نظيف، لا توجد أي حركات مالية.</div>';
        } else {
            // بنعكس المصفوفة عشان الأحدث يظهر فوق
            recs.slice().reverse().forEach((r, revIndex) => {
                let recMonth = r.date ? r.date.substring(0, 7) : '';
                let originalIndex = recs.length - 1 - revIndex; 
                
                // تجميع حسابات الشهر المتحدد بس
                if (window.agentInRangeVIP(recMonth)) {
                    if (r.type === 'مكافأة') totalBonus += Number(r.amount) || 0;
                    if (r.type === 'خصم') totalDeduct += Number(r.amount) || 0;
                }

                // تظبيط شكل وتصميم كل حركة عشان تكون واضحة
                let isCurrentMonth = window.agentInRangeVIP(recMonth);
                let opacityClass = isCurrentMonth ? 'opacity-100' : 'opacity-50'; // بنبهت الشهور القديمة شوية

                let clr, icon, titleText;
                if (r.type === 'خصم') { clr = 'text-red-700 bg-red-50 border-red-200'; icon = '📉'; titleText = 'خصم / سلفة'; }
                else if (r.type === 'مكافأة') { clr = 'text-emerald-700 bg-emerald-50 border-emerald-200'; icon = '🎁'; titleText = 'مكافأة / بدل'; }
                else if (r.type === 'عمولة') { clr = 'text-purple-700 bg-purple-50 border-purple-200'; icon = '🤝'; titleText = 'صرف عمولة مبيعات'; }
                else if (r.type === 'راتب شهري') { clr = 'text-blue-700 bg-blue-50 border-blue-200'; icon = '💰'; titleText = 'صرف راتب شهري'; }
                else { clr = 'text-slate-700 bg-slate-50 border-slate-200'; icon = '📌'; titleText = r.type; }

                let addedName = (r.addedBy && r.addedBy !== "undefined") ? r.addedBy : "الإدارة المالية";
                let deleteBtn = isManager && (r.type === 'خصم' || r.type === 'مكافأة') 
                    ? `<button onclick="window.deleteAgentRecordVIP(${originalIndex}, ${esc(JSON.stringify({date:r.date||'',type:r.type||'',amount:Number(r.amount)||0,note:r.note||''}))})" class="absolute top-2 left-2 text-slate-400 hover:text-white hover:bg-red-500 transition text-[14px] bg-white border border-slate-200 rounded-md w-5 h-5 flex items-center justify-center shadow-sm z-10" title="مسح السجل">&times;</button>` 
                    : '';

                filteredRecsHTML += `
                <div class="p-2.5 rounded-xl border ${clr} shadow-sm flex flex-col gap-1 text-[10px] relative group overflow-hidden ${opacityClass} mb-2 transition-all hover:opacity-100">
                    ${deleteBtn}
                    <div class="flex justify-between items-center font-black pr-1">
                        <span>${icon} ${esc(titleText)}: <span class="eng-num text-[11px]">${formatMoney(r.amount)}</span> ج</span>
                        <span class="eng-num text-slate-500 font-bold ml-6 bg-white/60 px-1.5 py-0.5 rounded">${esc(r.date)}</span>
                    </div>
                    <div class="font-bold pr-1 mt-1 break-words opacity-90">السبب: ${esc(r.note)}</div>
                    <div class="text-[8px] mt-1 pr-1 opacity-60">بواسطة: ${esc(addedName)}</div>
                </div>`;
            });
        }

        // 3. كتابة الأرقام في المربع المالي
        const __salTitleVIP = document.getElementById('agentSalarySummaryTitleVIP');
        if (__salTitleVIP) __salTitleVIP.innerText = __rangeVIP ? 'ملخص مستحقات الفترة المالية' : 'ملخص مستحقات الشهر المالي';
        if (document.getElementById('profileBasicSalary')) document.getElementById('profileBasicSalary').innerText = formatMoney(basicSal) + ' ج';
        if (document.getElementById('profileTotalBonus')) document.getElementById('profileTotalBonus').innerText = formatMoney(totalBonus) + ' ج';
        if (document.getElementById('profileTotalDeduct')) document.getElementById('profileTotalDeduct').innerText = formatMoney(totalDeduct) + ' ج';
        
        let netSal = basicSal + totalBonus - totalDeduct;
        if (document.getElementById('profileNetSalary')) document.getElementById('profileNetSalary').innerText = formatMoney(netSal) + ' ج';

        list.innerHTML = filteredRecsHTML;

    } catch(e) {
        console.error("Error loading agent records:", e);
        list.innerHTML = '<div class="text-center text-[10px] text-red-500 py-4">حدث خطأ في جلب السجل.</div>';
    }
};
document.addEventListener('DOMContentLoaded', () => {
    const searchBox = document.getElementById('empSearchBoxFullScreen');
    if(searchBox) {
        searchBox.addEventListener('input', (e) => {
            window.renderUnifiedUserList(e.target.value);
        });
    }
});
// 💬 تم توحيد دوال الشات والدعم الفني في ملف features.js لمنع التكرار
// ==========================================
// 🖨️ نظام الطباعة الذكية (Smart Print System V4 - Iframe)
// ==========================================

// ==========================================
// 🖨️ نظام الطباعة الذكية (Smart Print System V5 - Perfect Layout)
// ==========================================

window.originalPrint = window.print;

const executeSmartPrint = (targetId) => {
    const targetEl = document.getElementById(targetId);
    if (!targetEl) return;

    const iframe = document.createElement('iframe');
    iframe.style.position = 'absolute';
    iframe.style.width = '0px';
    iframe.style.height = '0px';
    iframe.style.border = 'none';
    document.body.appendChild(iframe);

    const iframeDoc = iframe.contentWindow.document;
    const printContent = targetEl.innerHTML;

    iframeDoc.open();
    iframeDoc.write(`
        <html lang="ar" dir="rtl">
        <head>
            <title>طباعة التقرير - عقاري اليوم</title>
            <script src="https://cdn.tailwindcss.com"></script>
            <style>
                @page { size: landscape; margin: 10mm; }
                body { font-family: Tahoma, Arial, sans-serif; background-color: white; padding: 20px; direction: rtl; }
                
                /* 💡 إخفاء زراير التحكم فقط، بدون إخفاء الأسعار (cursor-pointer تم إزالته) */
                .no-print, button, input[type="text"], input[type="number"], select { display: none !important; }
                
                /* فك الشاشات بالكامل */
                div, section, main { 
                    overflow: visible !important; 
                    max-height: none !important; 
                    height: auto !important; 
                    position: static !important; 
                    transform: none !important;
                }
                
                /* تظبيط الجدول وتوسعة الخلايا */
                table { width: 100% !important; border-collapse: collapse !important; margin-top: 15px; }
                thead { display: table-header-group !important; }
                tr { page-break-inside: avoid !important; border-bottom: 1px solid #e2e8f0; }
                th, td { border: 1px solid #cbd5e1 !important; padding: 12px 8px !important; text-align: center !important; font-size: 13px !important; font-weight: bold; color: black !important; }
                
                /* الألوان الخلفية والحالات */
                .bg-green-100 { background-color: #dcfce7 !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
                .bg-amber-100 { background-color: #fef3c7 !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
                .bg-red-100 { background-color: #fee2e2 !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
                .bg-slate-50, .bg-slate-100, .bg-navy { background-color: #f8fafc !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; color: #000 !important; }
                
                /* تصحيح النصوص الملونة أو البيضاء لتظهر سوداء واضحة للطباعة */
                .text-white { color: #000 !important; }
            </style>
        </head>
        <body>
            <div style="text-align: center; margin-bottom: 20px; padding-bottom: 10px; border-bottom: 2px solid #cbd5e1;">
                <h2 style="color: #0f172a; font-size: 22px; font-weight: 900; margin: 0;">نظام إدارة المخزون والماليات - عقاري اليوم</h2>
                <p style="color: #64748b; font-size: 14px; margin-top: 5px;">تاريخ استخراج التقرير: ${new Date().toLocaleDateString('ar-EG')} | الوقت: ${new Date().toLocaleTimeString('ar-EG')}</p>
            </div>
            ${printContent}
        </body>
        </html>
    `);
    iframeDoc.close();

    setTimeout(() => {
        iframe.contentWindow.focus();
        iframe.contentWindow.print();
        setTimeout(() => { document.body.removeChild(iframe); }, 1000);
    }, 1000);
};

/* المرجع للطباعة الأصلية قبل أي override: بيستخدمه مسار استمارة الحجز اللي بيعتمد على CSS الصفحة */
const __aqariNativePrint = window.print.bind(window);
/* زرار جدول الأقساط: نفس بوابة الصلاحية اللي في features.js printSection (canExportFinance أو أدمن) */
window.printScheduleTable = () => {
    if (!(window.myPermissions && window.myPermissions.canExportFinance) && window.currentUserRole !== 'admin') {
        return alert('عفواً، لا تمتلك صلاحية طباعة التقارير.');
    }
    window.print('cgScheduleWrap');
};
window.print = window.printSection = window.printReceipt = (targetId) => {
    /* استمارة الحجز: الكلاس بيخلي CSS الطباعة يخفي كل حاجة إلا الورقة، فالطباعة الأصلية هي الصح */
    if (document.body && document.body.classList.contains('print-reservation')) {
        __aqariNativePrint();
        return;
    }
    /* عنصر محدد: نطبع العنصر نفسه لوحده (جدول الشاشة الحالية) */
    if (typeof targetId === 'string' && targetId && document.getElementById(targetId)) {
        executeSmartPrint(targetId);
        return;
    }
    if (document.getElementById('adminReportModal') && document.getElementById('adminReportModal').style.display !== 'none') {
        executeSmartPrint('adminReportModal');
    } 
    else if (document.getElementById('financeMasterModal') && document.getElementById('financeMasterModal').style.display !== 'none') {
        const _ft = document.getElementById('finTabTreasury'), _fi = document.getElementById('finTabInstallments'), _fc = document.getElementById('finTabCommissions');
        if (_ft && !_ft.classList.contains('hidden')) {
            executeSmartPrint('finTabTreasury'); 
        } else if (_fi && !_fi.classList.contains('hidden')) {
            executeSmartPrint('finTabInstallments'); 
        } else if (_fc && !_fc.classList.contains('hidden')) {
            executeSmartPrint('finTabCommissions'); 
        } else {
            executeSmartPrint('appSection');
        }
    }
    else {
        executeSmartPrint('appSection'); 
    }
};
// دالة ذكية لسحب تقرير الإلغاءات عند الضغط على الزرار فقط لتوفير الاستهلاك
// دالة الطرد اللحظي للموظف من المتصفح
/* قواعد الـ Realtime Database بتسمح لكل مستخدم يكتب/يمسح حالته هو بس
   (status/$uid: auth.uid === $uid)، فمحاولة مسح حالة موظف تاني بترجع permission_denied دايماً.
   الخطأ ده مش بنبلعه: الدالة بترجّع true/false عشان الشاشة تقول اللي حصل بصراحة. */
window.kickUser = async (uid) => {
    try {
        const { ref, remove } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-database.js");
        const { rtdb } = await import('./firebase-config.js');
        await remove(ref(rtdb, 'status/' + uid));
        return true;
    } catch(e) { return false; }
};

// دالة الحظر وفك الحظر الذكية
window.toggleUserBlockStatus = async (id, currentRole) => {
    if (window.currentUserRole !== 'admin' && !(window.myPermissions && window.myPermissions.canManageUsers)) return window.showToast('عفواً، لا تملك صلاحية.', 'error');
    
    const isBlocked = currentRole === 'blocked';
    // لو هو محظور هنرجعه سيلز، ولو مش محظور هنحظره
    const newRole = isBlocked ? 'sales' : 'blocked';
    const confirmMsg = isBlocked ? 'هل أنت متأكد من فك الحظر عن هذا الموظف وإرجاعه للعمل؟' : '⚠️ هل أنت متأكد من حظر وطرد هذا الموظف نهائياً من السيستم؟';
    
    if (confirm(confirmMsg)) {
        if(window.showLoader) window.showLoader();
        try {
            /* setDoc مع merge بدل updateDoc: نفس الكتابة على السيرفر بالظبط، لكن شيم الكاش
               بيحدّث نسخة المستخدمين المحلية ويبعت التحديث لباقي الأجهزة (updateDoc كان بيتخطى
               مجموعة users فالتغيير مكنش بيوصل لجهاز الموظف ولا لقوايم باقي الأدمن).
               النتيجة: حارس الجلسة في auth.js بيقرا الرتبة الجديدة ويقفل الحساب على جهازه. */
            const { doc, setDoc } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
            
            // تحديث الرتبة في قاعدة البيانات
            await setDoc(doc(db, 'users', id), { role: newRole }, { merge: true });
            
            // مسح حالة الاتصال (خطوة إضافية): قواعد فايربيز بترفضها لموظف تاني، فبنقول النتيجة بصراحة
            let presenceCleared = false;
            if (!isBlocked) {
                presenceCleared = window.kickUser ? await window.kickUser(id) : false;
            }
            
            // تسجيل العملية في سجل الرقابة السري
            if(window.logSecretAudit) window.logSecretAudit(isBlocked ? 'فك حظر موظف ✅' : 'طرد وحظر موظف 🚫', `تم ${isBlocked ? 'فك حظر' : 'حظر'} الموظف وتغيير رتبته إلى ${newRole}` + (isBlocked ? '' : (presenceCleared ? ' | اتمسحت حالة الاتصال' : ' | مسح حالة الاتصال مرفوض من قواعد فايربيز')));
            
            if (isBlocked) alert('تم فك الحظر عن الموظف بنجاح!');
            else if (presenceCleared) alert('تم حظر الموظف وطرده بنجاح!');
            else alert('تم حظر الموظف. حسابه هيتقفل على جهازه خلال لحظات لو كان فاتح النظام، وإلا أول ما يحاول يدخل تاني.\n\n(مسح حالة الاتصال اللحظي مرفوض من قواعد قاعدة البيانات، فمش بنقول إنه اتم.)');
        } catch(error) {
            alert("❌ خطأ أثناء تنفيذ العملية: " + error.message);
        } finally {
            if(window.hideLoader) window.hideLoader();
        }
    }
};
// ==========================================
// 🎯 نظام التحديد المجمع للشقق (Bulk Selection System)
// ==========================================

window.toggleAllProps = (source) => {
    const checkboxes = document.querySelectorAll('.prop-checkbox');
    checkboxes.forEach(chk => {
        // تحديد الشقق الظاهرة حالياً في الجدول فقط
        if (chk.closest('tr').style.display !== 'none') {
            chk.checked = source.checked;
        }
    });
    window.handleCheckboxSelection();
};

window.handleCheckboxSelection = () => {
    const checkedBoxes = document.querySelectorAll('.prop-checkbox:checked');
    const count = checkedBoxes.length;
    const bar = document.getElementById('bulkActionBar');

    if (count > 0) {
        document.getElementById('bulkSelectedCount').innerText = count;
        bar.classList.remove('translate-y-32', 'opacity-0');

        const btnPrice = document.getElementById('btnBulkActionPrice');
        if (btnPrice) {
            btnPrice.style.display = (currentUserRole === 'admin' || (window.myPermissions && window.myPermissions.canEditPrice)) ? 'block' : 'none';
        }

       const btnPlan = document.getElementById('btnBulkActionPlan');
        if (btnPlan) {
            btnPlan.style.display = (currentUserRole === 'admin' || (window.myPermissions && window.myPermissions.canManagePlans)) ? 'block' : 'none';
        }

        const btnBoardSale = document.getElementById('btnBulkActionBoardSale');
        if (btnBoardSale) {
            btnBoardSale.style.display = (currentUserRole === 'admin' || (window.myPermissions && window.myPermissions.canChangeStatus)) ? 'block' : 'none';
        }
    } else {
        bar.classList.add('translate-y-32', 'opacity-0');
        if(document.getElementById('selectAllProps')) document.getElementById('selectAllProps').checked = false;
    }
};
window.clearSelection = () => {
    document.querySelectorAll('.prop-checkbox').forEach(chk => chk.checked = false);
    if(document.getElementById('selectAllProps')) document.getElementById('selectAllProps').checked = false;
    window.handleCheckboxSelection();
};

// ==========================================
// 💰 منطق تعديل الأسعار للوحدات المحددة
// ==========================================
window.openSelectedBulkPriceModal = () => {
    const checkedBoxes = document.querySelectorAll('.prop-checkbox:checked');
    document.getElementById('sbpCount').innerText = checkedBoxes.length;
    document.getElementById('sbpAmount').value = '';
    document.getElementById('selectedBulkPriceModal').style.display = 'flex';
};

window.executeSelectedBulkPrice = async () => {
    const type = document.getElementById('sbpType').value;
    const amount = parseFloat(document.getElementById('sbpAmount').value);
    
    if (isNaN(amount)) return alert("برجاء إدخال القيمة بشكل صحيح!");

    const checkedBoxes = document.querySelectorAll('.prop-checkbox:checked');
    const ids = Array.from(checkedBoxes).map(cb => cb.value);

    if (!confirm(`⚠️ هل أنت متأكد من تطبيق هذا التعديل المالي على ${ids.length} وحدة؟`)) return;

    if (window.showLoader) window.showLoader();
    try {
        const { doc, writeBatch } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
        const batch = writeBatch(db);
        let skippedSold = 0;
        
        ids.forEach(id => {
            const prop = (window.dataStore || []).find(p => p.id === id);
            if (prop) {
                let newMeterPrice = Number(prop.unitPrice) || 0;
                let newTotalPrice = Number(prop.price) || 0;
                let propSize = Number(prop.size) || 1;

                if (type === 'add_meter') {
                    newMeterPrice = newMeterPrice + amount;
                    if (newMeterPrice < 0) newMeterPrice = 0; // منع الأسعار السالبة
                    newTotalPrice = newMeterPrice * propSize;
                } else if (type === 'fixed_meter') {
                    newMeterPrice = Math.abs(amount);
                    newTotalPrice = newMeterPrice * propSize;
                } else if (type === 'fixed_total') {
                    newTotalPrice = Math.abs(amount);
                    newMeterPrice = newTotalPrice / propSize;
                }

                const ref = doc(db, 'properties', id);
                // لا نغيّر سعر البيع المسجّل لوحدة مباعة أو محجوزة
                if (prop.status === 'تم البيع' || prop.status === 'تم الحجز') { skippedSold++; return; }
                batch.update(ref, { 
                    unitPrice: newMeterPrice, 
                    price: newTotalPrice,
                    priceAtSale: newTotalPrice
                });
            }
        });

        await batch.commit();
        if (window.addLog) window.addLog(`تعديل أسعار مجمع ومخصص لعدد ${ids.length} وحدة`);
        
        document.getElementById('selectedBulkPriceModal').style.display = 'none';
        window.clearSelection();
        alert("تم تحديث أسعار الشقق المحددة بنجاح! 💰✔️" + (skippedSold ? ` (تم تخطي ${skippedSold} وحدة مباعة/محجوزة)` : ''));
        
    } catch (e) {
        console.error(e);
        alert("حدث خطأ أثناء تعديل الأسعار.");
    } finally {
        if (window.hideLoader) window.hideLoader();
    }
};

// ==========================================
// 💳 منطق تطبيق نظام السداد للوحدات المحددة (يدعم اختيار أنظمة متعددة)
// ==========================================
window.openSelectedBulkPlanModal = () => {
    const checkedBoxes = document.querySelectorAll('.prop-checkbox:checked');
    document.getElementById('sblCount').innerText = checkedBoxes.length;
    
    const container = document.getElementById('sblPlanCheckboxes');
    
    // زرار ذكي لإزالة كل الأنظمة
    container.innerHTML = `
        <label class="flex items-center gap-2 p-2 hover:bg-red-50 rounded-lg cursor-pointer border-b border-slate-200 mb-2 transition">
            <input type="checkbox" id="sblNoPlanCheck" onchange="window.handleNoPlanCheck(this)" class="w-4 h-4 accent-red-600 rounded cursor-pointer">
            <span class="text-xs font-black text-red-600">إزالة جميع الأنظمة (بدون نظام)</span>
        </label>
    `;
    
    if (typeof paymentPlansStore !== 'undefined') {
        paymentPlansStore.forEach(p => {
            container.innerHTML += `
                <label class="flex items-center gap-2 p-2 hover:bg-white rounded-lg cursor-pointer transition border border-transparent hover:border-purple-200">
                    <input type="checkbox" value="${esc(p.name)}" class="sbl-plan-checkbox w-4 h-4 accent-purple-600 rounded cursor-pointer">
                    <span class="text-[10px] font-black text-navy">${esc(p.name)} <span class="text-slate-500 font-bold">(${p.downPct}% مقدم - ${p.months} شهر)</span></span>
                </label>
            `;
        });
    }
    
    document.getElementById('selectedBulkPlanModal').style.display = 'flex';
};

// دالة لتعطيل الخيارات لو اختار "إزالة جميع الأنظمة"
window.handleNoPlanCheck = (source) => {
    const checkboxes = document.querySelectorAll('.sbl-plan-checkbox');
    if (source.checked) {
        checkboxes.forEach(chk => { chk.checked = false; chk.disabled = true; chk.parentElement.style.opacity = '0.5'; });
    } else {
        checkboxes.forEach(chk => { chk.disabled = false; chk.parentElement.style.opacity = '1'; });
    }
};

window.executeSelectedBulkPlan = async () => {
    const isNoPlan = document.getElementById('sblNoPlanCheck').checked;
    let finalPlanString = "";
    
    if (!isNoPlan) {
        // سحب كل الأنظمة اللي تم تحديدها ودمجها بفاصل (+)
        const checkedPlans = Array.from(document.querySelectorAll('.sbl-plan-checkbox:checked')).map(cb => cb.value);
        if (checkedPlans.length === 0) return alert("يرجى تحديد نظام سداد واحد على الأقل، أو اختيار 'إزالة جميع الأنظمة'!");
        finalPlanString = checkedPlans.join(" + "); 
    }

    const checkedBoxes = document.querySelectorAll('.prop-checkbox:checked');
    const ids = Array.from(checkedBoxes).map(cb => cb.value);

    let confirmMsg = finalPlanString ? `هل أنت متأكد من تطبيق الأنظمة المحددة على ${ids.length} وحدة؟` : `هل أنت متأكد من إزالة أنظمة السداد من ${ids.length} وحدة؟`;
    if (!confirm(confirmMsg)) return;

    if (window.showLoader) window.showLoader();
    try {
        const { doc, writeBatch } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
        const batch = writeBatch(db);
        
        ids.forEach(id => {
            const ref = doc(db, 'properties', id);
            batch.update(ref, { paymentPlan: finalPlanString }); // بيحفظ كل الأنظمة المدمجة
        });

        await batch.commit();
        if (window.addLog) window.addLog(`تطبيق/تعديل نظام سداد مجمع لعدد ${ids.length} وحدة`);
        
        document.getElementById('selectedBulkPlanModal').style.display = 'none';
        window.clearSelection();
        alert("تم تعيين أنظمة السداد لجميع الشقق المحددة بنجاح! 💳✔️");
        
    } catch (e) {
        console.error(e);
        alert("حدث خطأ أثناء التطبيق.");
    } finally {
        if (window.hideLoader) window.hideLoader();
    }
};

// 👑 دالة البيع المجمع من خلال مجلس الإدارة (تُسجل كل وحدة كبيعة منفصلة بدون عمولات)
window.executeSelectedBulkBoardSale = async () => {
    if (window.currentUserRole !== 'admin' && !(window.myPermissions && window.myPermissions.canChangeStatus)) {
        return window.showToast('عفواً، لا تملك صلاحية تغيير حالة الوحدات.', 'error');
    }

    const checkedBoxes = document.querySelectorAll('.prop-checkbox:checked');
    const ids = Array.from(checkedBoxes).map(cb => cb.value);
    if (ids.length === 0) return;

    if (!confirm(`👑 هل أنت متأكد من تسجيل عدد (${ids.length}) وحدة كـ "تم البيع" من خلال مجلس الإدارة؟\n\nسيتم تسجيل كل وحدة كبيعة منفصلة في التقارير الإدارية بدون عمولات.`)) return;

    if (window.showLoader) window.showLoader();
    try {
        const { doc, writeBatch } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
        const batch = writeBatch(db);
        const now = new Date();
        const cleanDate = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
        const cleanMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

        let skippedBoard = 0;
        ids.forEach(id => {
            const prop = (window.dataStore || []).find(p => p.id === id);
            if (!prop || prop.status === 'تم البيع' || prop.status === 'تم الحجز') { skippedBoard++; return; }
            const unitPrice = prop ? (Number(prop.priceAtSale) || Number(prop.price) || 0) : 0;
            const payload = {
                status: 'تم البيع',
                buyerName: 'مجلس الإدارة',
                buyerPhone: '-',
                salesName: 'مجلس الإدارة',
                agentName: 'مجلس الإدارة',
                teamName: 'مجلس الإدارة',
                commissionSource: 'board',
                commissionSourceLabel: 'مجلس الإدارة (بدون عمولة)',
                statusDate: cleanDate,
                date: cleanDate,
                saleDate: cleanDate,
                statusMonth: cleanMonth,
                month: cleanMonth,
                saleMonth: cleanMonth,
                priceAtSale: unitPrice,
                downPaymentReceived: 0,
                downPaymentMethod: 'كاش',
                bankName: '',
                salesComm: 0,
                commission: 0,
                salesCommission: 0,
                agentCommission: 0,
                comm: 0,
                sComm: 0,
                tlComm: 0,
                tlCommission: 0,
                teamCommission: 0,
                brokerName: '',
                brokerCommission: 0,
                partners: [],
                isCommPaid: true,
                isCommissionPaid: true
            };

            batch.update(doc(db, 'properties', id), payload);
            if (prop) Object.assign(prop, payload);
        });

        await batch.commit();
        if (skippedBoard) window.showToast(`تم تخطي ${skippedBoard} وحدة مباعة أو محجوزة`, 'info');
        if (window.addLog) window.addLog(`تم تسجيل بيع مجمع لمجلس الإدارة لعدد (${ids.length}) وحدة`);
        if (window.logSecretAudit) window.logSecretAudit('بيع مجمع لمجلس الإدارة 👑', `تسجيل ${ids.length} وحدة كمبيعات لمجلس الإدارة`);

        window.clearSelection();
        if (window.renderTable) window.renderTable();
        if (window.updateReportData) window.updateReportData();
        window.showToast(`✅ تم تسجيل بيع (${ids.length}) وحدة باسم مجلس الإدارة بنجاح!`, 'success');
    } catch (e) {
        console.error(e);
        alert("حدث خطأ أثناء تنفيذ البيع المجمع: " + e.message);
    } finally {
        if (window.hideLoader) window.hideLoader();
    }
};
window.openBulkCalcModal = () => {
    const checkedBoxes = document.querySelectorAll('.prop-checkbox:checked');
    if(checkedBoxes.length === 0) return;
    
    document.getElementById('bcCount').innerText = checkedBoxes.length;
    const container = document.getElementById('bcPlanCheckboxes');
    if (!container) return;
    container.innerHTML = '';
    
    if (typeof paymentPlansStore !== 'undefined' && paymentPlansStore.length > 0) {
        paymentPlansStore.forEach(p => {
            container.innerHTML += `
                <label class="flex items-center justify-end gap-2 p-2 hover:bg-white rounded-lg cursor-pointer transition border border-transparent hover:border-blue-200">
                    <span class="text-[10px] font-black text-navy"><span class="text-slate-500 font-bold">(${p.downPct}% مقدم - ${p.months} شهر)</span> ${window.escapeHtml(p.name)}</span>
                    <input type="checkbox" value="${p.id}" class="bc-plan-checkbox w-4 h-4 accent-blue-600 rounded cursor-pointer">
                </label>
            `;
        });
    } else {
        container.innerHTML = '<p class="text-xs text-slate-500 text-center py-2">لا توجد أنظمة سداد محفوظة.</p>';
    }
    
    document.getElementById('bulkCalcModal').style.display = 'flex';
};

window.generateBulkWhatsAppMessage = () => {
    const checkedBoxes = document.querySelectorAll('.prop-checkbox:checked');
    const ids = Array.from(checkedBoxes).map(cb => cb.value);
    
    const checkedPlansIds = Array.from(document.querySelectorAll('.bc-plan-checkbox:checked')).map(cb => cb.value);
    const selectedPlans = (typeof paymentPlansStore !== 'undefined') ? paymentPlansStore.filter(p => checkedPlansIds.includes(p.id)) : [];
    
    const includeMap = document.getElementById('bcIncludeMapLink').checked;
    
    // تجميع الوحدات حسب العمارة لتجنب تكرار اسم العمارة
    let buildingsMap = {};
    ids.forEach(id => {
        const prop = (window.dataStore || []).find(p => p.id === id);
        if (!prop) return;
        let areaName = prop.area || 'أخرى';
        if (!buildingsMap[areaName]) buildingsMap[areaName] = [];
        buildingsMap[areaName].push(prop);
    });

    let msg = `أهلاً بك يا فندم،\nبناءً على طلبك، إليك تفاصيل الوحدات المتاحة:\n\n`;
    
    // المرور على كل عمارة مرة واحدة
    Object.keys(buildingsMap).forEach((areaName, areaIdx) => {
        msg += `📍 *عمارة (${areaName})*\n`;
        msg += `------------------\n`;
        
        buildingsMap[areaName].forEach((prop, pIdx) => {
            let uPrice = Number(prop.price) || 0;
            if (typeof prop.price === 'string') uPrice = Number(prop.price.replace(/[^0-9\.\-]/g, "")) || 0;
            
            let typeStr = prop.floor?.includes('محل') || prop.floor?.includes('تجار') ? 'محل تجاري' : (prop.floor?.includes('ادار') || prop.floor?.includes('مكتب') ? 'مكتب إداري' : 'شقة');
            
            msg += `🔹 *${typeStr} بمساحة ${prop.size} متر* (دور: ${prop.officialFloor || prop.floor || '-'})\n`;
            msg += `💰 السعر الإجمالي: *${window.formatMoney(uPrice)}* ج.م\n`;
            
            if (selectedPlans.length > 0) {
                msg += `💳 *أنظمة السداد المتاحة:*\n`;
                selectedPlans.forEach(plan => {
                    let downAmt = uPrice * (plan.downPct / 100);
                    let periodicTotal = 0;
                    let periodicMsg = "";
                    
                    if (plan.periodic && plan.periodic.length > 0) {
                        plan.periodic.forEach(per => {
                            let pAmt = uPrice * (per.pct / 100);
                            periodicTotal += pAmt;
                            periodicMsg += `    - دفعة ${per.pct}% (بعد ${per.afterMonths} شهر): ${window.formatMoney(pAmt)} ج\n`;
                        });
                    }

                    let remAmt = uPrice - downAmt - periodicTotal;
                    let moAmt = plan.months > 0 ? (remAmt / plan.months) : 0;
                    
                    msg += `  ▪️ ${plan.name}:\n`;
                    msg += `    - المقدم: ${window.formatMoney(downAmt)} ج\n`;
                    if (periodicMsg) msg += periodicMsg;
                    msg += `    - القسط: ${window.formatMoney(moAmt)} ج / شهر (على ${plan.months} شهر)\n`;
                });
            } else if (prop.paymentPlan) {
                msg += `💳 نظام السداد: ${prop.paymentPlan}\n`;
            }
            
           // الفاصل الشيك بين كل شقة والتانية
            if (pIdx < buildingsMap[areaName].length - 1) {
                msg += `\n➖➖➖➖➖➖➖➖➖➖\n\n`;
            }
        });

        // إضافة اللوكيشن الخاص بالعمارة مرة واحدة تحت عماراتها لو مفعيلها
        if (includeMap && typeof mapBuildings !== 'undefined') {
            const mapB = mapBuildings.find(b => b.name === areaName);
            if (mapB && mapB.coords) {
                msg += `🗺️ لوكيشن العمارة: https://maps.google.com/?q=${mapB.coords[0]},${mapB.coords[1]}\n`;
            }
        }

        if (areaIdx < Object.keys(buildingsMap).length - 1) {
            msg += `\n==================\n\n`;
        }
    });
    
    msg += `\n👨‍💼 للتواصل والاستفسار:\n`;
    msg += `المستشار العقاري: ${window.currentAgentName || ''}\n`;
    let pPhone = typeof currentAgentPhone !== 'undefined' && currentAgentPhone !== '01000000000' ? currentAgentPhone : '';
    if (pPhone) msg += `📞 موبايل: ${pPhone}\n`;
    
    // النسخ فقط بدون فتح واتساب تلقائياً
    navigator.clipboard.writeText(msg).then(() => {
        alert("✅ تمت وُلدت الرسالة ونسخها للحافظة بنجاح (جاهزة للـ Paste)! 📋");
        document.getElementById('bulkCalcModal').style.display = 'none';
        window.clearSelection();
    }).catch(err => {
        console.error(err);
        alert("حدث خطأ أثناء نسخ الرسالة.");
    });
};
// 🗑️ دالة حذف الموظف نهائياً من قاعدة البيانات
window.deleteUserPermanently = async (userId, userNameArg) => {
    const _u = (window.allUsersData || []).find(x => x.id === userId) || {};
    const userName = _u.name || _u.email || userNameArg || userId;
    if (window.currentUserRole !== 'admin' && !(window.myPermissions && window.myPermissions.canManageUsers)) return window.showToast("عفواً، لا تملك صلاحية.", 'error');
    
    if (!confirm(`⚠️ تحذير خطير: هل أنت متأكد من حذف حساب (${userName}) نهائياً؟\nسيتم مسح كل بياناته من السيستم ولا يمكن التراجع عن هذا الإجراء!`)) return;

    if (window.showLoader) window.showLoader();
    try {
        const { doc, deleteDoc } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
        const { db } = await import('./firebase-config.js');
        
        await deleteDoc(doc(db, 'users', userId));
        
        if (window.addLog) window.addLog(`تم حذف حساب الموظف ${userName} نهائياً`);
        alert('✅ تم مسح الحساب من السيستم بنجاح!');
        
        // تحديث القائمة بعد الحذف
        if (window.renderUnifiedUserList) window.renderUnifiedUserList();
    } catch (error) {
        alert('❌ حدث خطأ أثناء الحذف: ' + error.message);
    } finally {
        if (window.hideLoader) window.hideLoader();
    }
};
// ==========================================
// 👑 نظام طلبات مجلس الإدارة (Board Requests Workflow)
// ==========================================

// المتغير العام لحفظ مساحة الشقة للحسابات
window.currentReqPropSize = 1;

window.addReqPeriodicRow = () => {
    const list = document.getElementById('reqPeriodicList');
    const rowId = 'req_per_' + Date.now();
    list.insertAdjacentHTML('beforeend', `
        <div id="${rowId}" class="flex gap-3 items-center bg-slate-50 dark:bg-slate-900/50 p-3 rounded-xl border border-slate-200 dark:border-slate-700 req-periodic-row shadow-sm transition-all">
            <input type="text" placeholder="المبلغ (ج)" class="req-per-amt flex-1 border border-slate-300 dark:border-slate-600 p-2.5 rounded-lg text-sm eng-num outline-none focus:ring-2 focus:ring-amber-400 font-black text-amber-700 dark:text-amber-400 bg-white dark:bg-slate-800 text-center" oninput="window.runReqCalc()">
            <input type="number" placeholder="بعد كام شهر؟" class="req-per-months w-1/3 border border-slate-300 dark:border-slate-600 p-2.5 rounded-lg text-sm eng-num outline-none focus:ring-2 focus:ring-amber-400 font-bold bg-white dark:bg-slate-800 dark:text-white text-center">
            <button type="button" onclick="document.getElementById('${rowId}').remove(); window.runReqCalc();" class="text-red-500 hover:text-white hover:bg-red-500 font-black px-3 bg-red-50 dark:bg-red-900/30 border border-red-100 dark:border-red-800 rounded-lg py-2.5 transition" title="حذف">✕</button>
        </div>
    `);
};

window.runReqCalc = () => {
    let price = unformatMoney(cleanToEngNum(document.getElementById('reqPrice').value));
    let down = unformatMoney(cleanToEngNum(document.getElementById('reqDown').value));
    let months = parseInt(cleanToEngNum(document.getElementById('reqMonths').value)) || 0;

    // تنسيق الأرقام أثناء الكتابة
    document.getElementById('reqPrice').value = price > 0 ? formatMoney(price) : '';
    document.getElementById('reqDown').value = down > 0 ? formatMoney(down) : '';

    // حساب وعرض سعر المتر ديناميكياً
    let ppm = price / window.currentReqPropSize;
    document.getElementById('reqPricePerMeter').innerText = price > 0 ? formatMoney(ppm) + ' ج/م' : '0 ج/م';

    // جمع كل الدفعات الاستثنائية
    let periodicTotal = 0;
    document.querySelectorAll('.req-per-amt').forEach(input => {
        let val = unformatMoney(cleanToEngNum(input.value));
        input.value = val > 0 ? formatMoney(val) : '';
        periodicTotal += val;
    });

    // حساب المتبقي والقسط
    let rem = price - down - periodicTotal;
    if (rem > 0 && months > 0) {
        document.getElementById('reqMonthly').value = formatMoney(rem / months);
    } else {
        document.getElementById('reqMonthly').value = '0';
    }
};

window.openTLRequestModal = (id, code, currentPrice) => {
    // سحب بيانات الشقة من الـ dataStore عشان نجيب المساحة
    const prop = (window.dataStore || []).find(p => p.id === id);
    window.currentReqPropSize = prop ? (Number(prop.size) || 1) : 1;

    document.getElementById('reqPropId').value = id;
    document.getElementById('reqPropCode').innerText = code;
    document.getElementById('reqPrice').value = formatMoney(currentPrice);
    document.getElementById('reqDown').value = '';
    document.getElementById('reqMonths').value = '';
    document.getElementById('reqMonthly').value = '0';
    document.getElementById('reqNotes').value = '';
    document.getElementById('reqPeriodicList').innerHTML = ''; // تفريغ الدفعات السابقة
    
    window.runReqCalc(); // تشغيل الحسبة المبدئية لسعر المتر
    document.getElementById('tlRequestModal').style.display = 'flex';
};

window.submitBoardRequest = async () => {
    const submitButton = document.querySelector('#tlRequestModal button[onclick*="submitBoardRequest"]');
    if (submitButton?.disabled) return;

    const currentUser = auth?.currentUser;
    if (!currentUser) {
        window.showToast?.('انتهت جلسة الدخول. برجاء تسجيل الدخول ثم المحاولة مرة أخرى.', 'error');
        return;
    }

    const propId = document.getElementById('reqPropId').value;
    const propCode = document.getElementById('reqPropCode').innerText;
    const price = unformatMoney(cleanToEngNum(document.getElementById('reqPrice').value));
    const down = unformatMoney(cleanToEngNum(document.getElementById('reqDown').value));
    const months = parseInt(cleanToEngNum(document.getElementById('reqMonths').value)) || 0;
    const monthly = unformatMoney(cleanToEngNum(document.getElementById('reqMonthly').value));
    const notes = document.getElementById('reqNotes').value.trim();

    if (price <= 0) {
        window.showToast?.('يرجى إدخال السعر المقترح.', 'error');
        return;
    }

    if (submitButton) {
        submitButton.disabled = true;
        submitButton.textContent = 'جاري إرسال الطلب...';
    }

    // تجميع الدفعات الاستثنائية
    let periodicPayments = [];
    document.querySelectorAll('.req-periodic-row').forEach(row => {
        let amt = unformatMoney(row.querySelector('.req-per-amt').value);
        let m = parseInt(row.querySelector('.req-per-months').value) || 0;
        if (amt > 0 && m > 0) {
            periodicPayments.push({ amount: amt, afterMonths: m });
        }
    });

    if(window.showLoader) window.showLoader();
    try {
        const { collection, addDoc, serverTimestamp } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
        
        const deadline = new Date();
        deadline.setHours(23, 59, 59, 999);

        await addDoc(collection(db, 'board_requests'), {
            propId,
            propCode,
            tlName: window.currentAgentName || currentUser.displayName || 'غير مسجل',
            tlEmail: currentUser.email || 'no-email',
            createdBy: currentUser.uid,
            createdByRole: window.currentUserRole || 'unknown',
            price,
            downPayment: down,
            months,
            monthlyInstallment: monthly,
            periodicPayments,
            notes,
            status: 'pending',
            votes: [],
            createdAt: serverTimestamp(),
            deadlineMillis: deadline.getTime()
        });

        if (window.addLog) {
            void window.addLog(`تم إرسال طلب حجز استثنائي للوحدة ${propCode} للإدارة.`).catch((logError) => {
                console.warn('Board request notification was not saved:', logError);
            });
        }
        if(window.showToast) window.showToast("تم إرسال الطلب لمجلس الإدارة بنجاح 🚀", "success");
        document.getElementById('tlRequestModal').style.display = 'none';
    } catch(e) {
        console.error('Board request error:', e);
        const message = e?.code === 'permission-denied'
            ? 'ليس لديك صلاحية إرسال طلبات المجلس. اطلب تفعيل صلاحية «طلبات المجلس» من مدير النظام.'
            : 'تعذر إرسال الطلب الآن. تحقق من الاتصال وحاول مرة أخرى.';
        window.showToast?.(message, 'error');
    } finally {
        if (submitButton) {
            submitButton.disabled = false;
            submitButton.textContent = 'إرسال الطلب للمجلس 🚀';
        }
        if(window.hideLoader) window.hideLoader();
    }
};

// 3. الاستماع لطلبات المجلس (Real-time)
window.boardRequestsStore = [];
let boardRequestsUnsubscribe = null;
let boardRequestsListenerKey = '';

window.startBoardRequestsListener = async () => {
    if (!window.myPermissions || !auth.currentUser) return;
    const canManageBoard = window.myPermissions.canManageBoardRequests || window.myPermissions.canViewBoardRequests;
    const isTL = window.myPermissions.isTeamLeader;
    const listenerKey = `${auth.currentUser.uid}:${canManageBoard}:${isTL}`;

    if (!canManageBoard && !isTL) {
        if (boardRequestsUnsubscribe) boardRequestsUnsubscribe();
        boardRequestsUnsubscribe = null;
        boardRequestsListenerKey = '';
        window.boardRequestsStore = [];
        return;
    }
    if (listenerKey === boardRequestsListenerKey) return;

    if (boardRequestsUnsubscribe) boardRequestsUnsubscribe();
    boardRequestsListenerKey = listenerKey;

    const { collection, onSnapshot: __rawSnapBoard, query, orderBy, where } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
    const onSnapshot = (window.__aqariSnapWrap ? window.__aqariSnapWrap(__rawSnapBoard, "admin-board") : __rawSnapBoard);
    
    let q;
    if (canManageBoard) {
        // الإدارة بتشوف كل الطلبات بدون ترتيب يطلب Index
        q = query(collection(db, 'board_requests'));
    } else {
        // التيم ليدر بيشوف طلباته هو بس، بدون ترتيب يطلب Index
        q = query(collection(db, 'board_requests'), where('tlEmail', '==', auth.currentUser.email));
    }
    
    boardRequestsUnsubscribe = onSnapshot(q, (snap) => {
        const nextStore = Array.isArray(window.boardRequestsStore) ? [...window.boardRequestsStore] : [];

        snap.docChanges().forEach((change) => {
            const requestData = { id: change.doc.id, ...change.doc.data() };
            const index = nextStore.findIndex(item => item.id === requestData.id);

            if (change.type === 'removed') {
                if (index !== -1) nextStore.splice(index, 1);
                return;
            }

            if (index !== -1) {
                nextStore[index] = requestData;
            } else {
                nextStore.push(requestData);
            }
        });

        window.boardRequestsStore = nextStore.reverse();
        if (canManageBoard) window.renderBoardRequests();
        if (isTL) window.renderTLRequests();
    }, (error) => {
        console.error('Board requests listener error:', error);
    });
};

// دالة حساب الوقت المتبقي
const getTimeRemainingHtml = (deadlineMillis, status) => {
    if(status !== 'pending') return '<span class="text-slate-400">تم الرد</span>';
    
    let now = new Date().getTime();
    let diff = deadlineMillis - now;
    
    if (diff <= 0) {
        return '<span class="bg-red-100 text-red-700 px-2 py-1 rounded font-black animate-pulse">تأخير في الرد ⚠️</span>';
    }
    
    let hours = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
    let minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
    
    let color = hours < 2 ? 'text-red-600' : 'text-amber-600';
    return `<span class="eng-num font-black ${color}">${hours}h ${minutes}m</span>`;
};

window.boardRequestFilters = { board: 'all', tl: 'all' };
window.boardLateAlertsShown = window.boardLateAlertsShown || new Set();

const requestStatusMeta = {
    pending: { label: 'معلق', icon: '⏳', classes: 'bg-amber-100 text-amber-800 border-amber-200' },
    approved: { label: 'مقبول', icon: '✔️', classes: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
    rejected: { label: 'مرفوض', icon: '✕', classes: 'bg-rose-100 text-rose-800 border-rose-200' }
};

const requestStatusBadge = (status) => {
    const meta = requestStatusMeta[status] || requestStatusMeta.pending;
    return `<span class="inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-1 text-[10px] font-black ${meta.classes}">${meta.icon} ${meta.label}</span>`;
};

const requestFilterButtons = (target, requests, containerId, setFilterName) => {
    const container = document.getElementById(containerId);
    if (!container) return;
    const counts = { all: requests.length, pending: 0, approved: 0, rejected: 0 };
    requests.forEach(req => counts[req.status] = (counts[req.status] || 0) + 1);
    const labels = { all: 'الكل', pending: 'معلق ⏳', approved: 'مقبول ✔️', rejected: 'مرفوض ✕' };
    const colors = { all: 'slate', pending: 'amber', approved: 'emerald', rejected: 'rose' };
    container.innerHTML = Object.keys(labels).map(status => {
        const active = window.boardRequestFilters[target] === status;
        return `<button onclick="window.${setFilterName}('${status}')" class="inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-[10px] font-black transition ${active ? `bg-${colors[status]}-600 text-white border-${colors[status]}-600 shadow-md` : `bg-white text-${colors[status]}-700 border-${colors[status]}-200 hover:bg-${colors[status]}-50`}">${labels[status]} <b class="eng-num">${counts[status]}</b></button>`;
    }).join('');
};

const filteredRequests = (requests, target) => {
    const filter = window.boardRequestFilters[target];
    return filter === 'all' ? requests : requests.filter(req => req.status === filter);
};

const notifyLateBoardRequests = (requests) => {
    requests.filter(req => req.status === 'pending' && Number(req.deadlineMillis) <= Date.now()).forEach(req => {
        if (window.boardLateAlertsShown.has(req.id)) return;
        window.boardLateAlertsShown.add(req.id);
        window.showToast?.(`⚠️ تأخر رد الإدارة على طلب الوحدة ${req.propCode}`, 'error');
    });
};

window.setBoardRequestFilter = (status) => {
    window.boardRequestFilters.board = window.boardRequestFilters.board === status ? 'all' : status;
    window.renderBoardRequests();
};

window.setTLRequestFilter = (status) => {
    window.boardRequestFilters.tl = window.boardRequestFilters.tl === status ? 'all' : status;
    window.renderTLRequests();
};

window.renderBoardRequests = () => {
    const tbody = document.getElementById('boardRequestsBody');
    if (!tbody) return;
    const requests = window.boardRequestsStore || [];
    notifyLateBoardRequests(requests);
    requestFilterButtons('board', requests, 'boardRequestFilters', 'setBoardRequestFilter');
    const visibleRequests = filteredRequests(requests, 'board');
    const isReadonly = !window.myPermissions.canManageBoardRequests;

    tbody.innerHTML = visibleRequests.map(req => {
        const votes = Array.isArray(req.votes) ? req.votes : [];
        const myVote = votes.find(v => v.email === auth.currentUser.email);
     // تنسيق التصويتات بشكل احترافي وواضح بدون بهرجة
        const votesHtml = votes.length
            ? `<div class="flex flex-col gap-1.5 text-sm font-bold text-right">${votes.map(v => `<span class="${v.vote === 'approve' ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}">${v.vote === 'approve' ? '✓ موافقة' : '✕ رفض'} : <span class="text-slate-700 dark:text-slate-300 font-normal">${esc(v.voterName || 'عضو')}</span></span>`).join('')}</div>`
            : '<span class="text-slate-400 dark:text-slate-500 text-sm font-bold italic">لم يتم التصويت بعد</span>';

        const isLate = req.status === 'pending' && Number(req.deadlineMillis) <= Date.now();
        let actionHtml = isReadonly ? '<span class="text-slate-400 text-sm font-bold">للقراءة فقط</span>' : '<span class="text-slate-400 text-sm font-bold">الطلب مغلق</span>';
        
        if (!isReadonly && req.status === 'pending' && !myVote) {
            actionHtml = `<div class="flex flex-col gap-2">
                <button onclick="window.voteBoardRequest(${esc(JSON.stringify(String(req.id ?? '')))}, 'approve', ${esc(JSON.stringify(String(req.propCode ?? '')))})" class="w-full bg-navy text-white px-4 py-2.5 rounded-lg text-sm font-black hover:bg-blue-900 transition shadow-sm border border-transparent">موافقة ✓</button>
                <button onclick="window.voteBoardRequest(${esc(JSON.stringify(String(req.id ?? '')))}, 'reject', ${esc(JSON.stringify(String(req.propCode ?? '')))})" class="w-full bg-white dark:bg-slate-800 text-rose-600 px-4 py-2.5 rounded-lg text-sm font-black hover:bg-rose-50 dark:hover:bg-rose-900/20 transition shadow-sm border border-rose-200 dark:border-rose-800/50">رفض ✕</button>
            </div>`;
        } else if (myVote) {
            actionHtml = `<span class="text-blue-600 dark:text-blue-400 text-sm font-bold">قمت بالتصويت بـ ${myVote.vote === 'approve' ? 'الموافقة' : 'الرفض'}</span>`;
        }

        let reqDateStr = 'تاريخ غير مسجل';
        if (req.createdAt) {
            const dateObj = req.createdAt.seconds ? new Date(req.createdAt.seconds * 1000) : new Date(req.createdAt);
            reqDateStr = dateObj.toLocaleDateString('ar-EG', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
        }

        return `<tr class="border-b border-slate-200 dark:border-slate-700/50 align-top transition hover:bg-slate-50 dark:hover:bg-slate-800/50 ${isLate ? 'bg-rose-50/50 dark:bg-rose-900/10' : ''}">
            <td class="p-5">
                <div class="flex flex-col gap-2">
                    <div class="flex items-center gap-3">
                        <span class="font-black text-navy dark:text-white text-lg eng-num">${esc(req.propCode)}</span>
                        ${requestStatusBadge(req.status)}
                    </div>
                    <span class="text-xs font-bold text-slate-500 dark:text-slate-400 mt-1">${reqDateStr}</span>
                    ${isLate ? '<span class="text-xs font-black text-rose-600 dark:text-rose-400 mt-1">⚠️ متأخر عن الرد</span>' : ''}
                </div>
            </td>
            <td class="p-5">
                <div class="font-black text-slate-800 dark:text-slate-200 text-base mb-1">${esc(req.tlName || '-')}</div>
                <div class="text-xs text-slate-500 dark:text-slate-400 font-bold">${esc(req.tlEmail || '')}</div>
            </td>
            <td class="p-5">
                <div class="flex flex-col gap-2 text-right">
                    <div class="font-black text-indigo-700 dark:text-indigo-400 text-base eng-num">الإجمالي: ${formatMoney(req.price)} ج.م</div>
                    <div class="text-sm font-bold text-slate-600 dark:text-slate-300 eng-num border-r-2 border-slate-300 dark:border-slate-600 pr-3 my-1">
                        <span class="text-emerald-700 dark:text-emerald-400">المقدم: ${formatMoney(req.downPayment)} ج.م</span>
                        <span class="mx-2 text-slate-300 dark:text-slate-600">|</span> 
                        <span>القسط: ${formatMoney(req.monthlyInstallment)} × ${esc(req.months)} شهور</span>
                    </div>
                    ${req.notes ? `<div class="mt-2 text-sm text-slate-600 dark:text-slate-400 italic leading-relaxed max-w-md"><span class="font-bold text-slate-800 dark:text-slate-200">ملاحظة:</span> ${esc(req.notes)}</div>` : ''}
                </div>
            </td>
            <td class="p-5">${votesHtml}</td>
            <td class="p-5 text-center text-base">${getTimeRemainingHtml(req.deadlineMillis, req.status)}</td>
            <td class="p-5 no-print w-48">${actionHtml}</td>
        </tr>`;
    }).join('') || '<tr><td colspan="6" class="py-12 text-center text-slate-400 font-bold">لا توجد طلبات بهذه الحالة.</td></tr>';
};

window.renderTLRequests = () => {
    const tbody = document.getElementById('tlRequestsBody');
    if (!tbody || !auth.currentUser) return;
    const requests = (window.boardRequestsStore || []).filter(req => req.tlEmail === auth.currentUser.email);
    notifyLateBoardRequests(requests);
    const counts = { pending: 0, approved: 0, rejected: 0 };
    requests.forEach(req => counts[req.status]++);
    document.getElementById('tlReqPending').innerText = counts.pending;
    document.getElementById('tlReqApproved').innerText = counts.approved;
    document.getElementById('tlReqRejected').innerText = counts.rejected;
    requestFilterButtons('tl', requests, 'tlRequestFilters', 'setTLRequestFilter');
    const visibleRequests = filteredRequests(requests, 'tl');

    tbody.innerHTML = visibleRequests.map(req => {
      // تنسيق الردود بشكل احترافي وواضح
        const replies = (req.votes || []).map(v => 
            `<div class="${v.vote === 'approve' ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'} font-bold text-sm">
                ${v.vote === 'approve' ? '✓ موافقة' : '✕ رفض'} : <span class="text-slate-700 dark:text-slate-300 font-normal">${esc(v.voterName || 'عضو')}</span>
            </div>`
        ).join('');

        // سحب التاريخ
        let reqDateStr = 'تاريخ غير مسجل';
        if (req.createdAt) {
            const dateObj = req.createdAt.seconds ? new Date(req.createdAt.seconds * 1000) : new Date(req.createdAt);
            reqDateStr = dateObj.toLocaleDateString('ar-EG', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
        }

        const isLate = req.status === 'pending' && Number(req.deadlineMillis) <= Date.now();

        // التصميم الجديد للسطر (Premium Minimalist UI)
        return `<tr class="border-b border-slate-200 dark:border-slate-700/50 align-top transition hover:bg-slate-50 dark:hover:bg-slate-800/50 ${isLate ? 'bg-rose-50/50 dark:bg-rose-900/10' : ''}">
            <td class="p-5">
                <div class="flex flex-col gap-2">
                    <div class="font-black text-navy dark:text-white text-lg eng-num">${esc(req.propCode)}</div>
                    <span class="text-xs font-bold text-slate-500 dark:text-slate-400">${reqDateStr}</span>
                    ${isLate ? '<span class="text-xs font-black text-rose-600 dark:text-rose-400 mt-1">⚠️ تأخر الرد</span>' : ''}
                </div>
            </td>
            <td class="p-5 font-black text-indigo-700 dark:text-indigo-400 text-base eng-num align-top">
                ${formatMoney(req.price)} ج.م
            </td>
            <td class="p-5 align-top text-right">
                <div class="flex flex-col gap-1.5 text-sm font-bold text-slate-600 dark:text-slate-300 eng-num">
                    <div><span class="text-slate-400 dark:text-slate-500">المقدم:</span> <span class="text-emerald-700 dark:text-emerald-400">${formatMoney(req.downPayment)} ج.م</span></div>
                    <div><span class="text-slate-400 dark:text-slate-500">القسط:</span> ${formatMoney(req.monthlyInstallment)} ج.م × ${esc(req.months)} شهور</div>
                </div>
            </td>
            <td class="p-5 text-center align-top">${requestStatusBadge(req.status)}</td>
            <td class="p-5 align-top text-right">
                <div class="flex flex-col gap-1.5">
                    ${replies || '<span class="text-slate-400 dark:text-slate-500 text-sm font-bold italic">⏳ جاري مراجعة الطلب...</span>'}
                </div>
            </td>
        </tr>`;
    }).join('') || '<tr><td colspan="5" class="py-12 text-center text-slate-400 font-bold">لا توجد طلبات بهذه الحالة.</td></tr>';
};

window.voteBoardRequest = async (reqId, voteValue, propCode) => {
    if(!confirm(`هل أنت متأكد من التصويت بـ (${voteValue === 'approve' ? 'الموافقة' : 'الرفض'}) على هذا الطلب؟`)) return;

    if(window.showLoader) window.showLoader();
    try {
        const { doc, getDoc, updateDoc } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
        const reqRef = doc(db, 'board_requests', reqId);
        const reqSnap = await getDoc(reqRef);
        
        if(!reqSnap.exists()) return;
        let reqData = reqSnap.data();
        const existingVotes = Array.isArray(reqData.votes) ? reqData.votes : [];
        const currentEmail = auth?.currentUser?.email ? String(auth.currentUser.email).toLowerCase() : '';
        const alreadyVoted = existingVotes.some(v => String(v?.email || '').toLowerCase() === currentEmail);
        if (alreadyVoted) {
            if(window.showToast) window.showToast('لقد قمت بالتصويت على هذا الطلب مسبقاً.', 'error');
            return;
        }

        const newVotes = [...existingVotes, {
            voterName: window.currentAgentName || 'عضو المجلس',
            email: auth.currentUser.email,
            vote: voteValue
        }];

        let newStatus = 'pending';
        if (voteValue === 'reject') {
            newStatus = 'rejected';
        } else {
            const uniqueApprovers = [...new Set(newVotes.filter(v => v.vote === 'approve' && v.email).map(v => String(v.email).toLowerCase()))];
            if (uniqueApprovers.length >= 2) {
                newStatus = 'approved';
            }
        }

        await updateDoc(reqRef, {
            votes: newVotes,
            status: newStatus
        });

        if (newStatus === 'approved') {
            if(window.addLog) window.addLog(`مجلس الإدارة وافق رسمياً على طلب الاستثناء للوحدة ${propCode}.`);
        } else if (newStatus === 'rejected') {
            if(window.addLog) window.addLog(`تم رفض طلب الحجز الاستثنائي للوحدة ${propCode}.`);
        }

        if(window.showToast) window.showToast("تم تسجيل تصويتك بنجاح ⚖️", "success");
    } catch(e) {
        alert("حدث خطأ: " + e.message);
    } finally {
        if(window.hideLoader) window.hideLoader();
    }
};



window.printReservationForm = () => {
    // 1. نقل الداتا من الشاشة المرئية لورقة الطباعة المخفية
    const now = new Date();
    document.getElementById('pr_date').innerText = now.toLocaleDateString('ar-EG');
    document.getElementById('pr_time').innerText = now.toLocaleTimeString('ar-EG', {hour: '2-digit', minute:'2-digit'});
    
    document.getElementById('pr_c_name').innerText = document.getElementById('res_c_name').value;
    document.getElementById('pr_c_phone').innerText = document.getElementById('res_c_phone').value;
    document.getElementById('pr_c_nat').innerText = document.getElementById('res_c_nat').value;
    document.getElementById('pr_c_job').innerText = document.getElementById('res_c_job').value;
    document.getElementById('pr_c_address').innerText = document.getElementById('res_c_address').value;
    
    document.getElementById('pr_u_code').innerText = document.getElementById('res_code').innerText;
    document.getElementById('pr_u_area').innerText = document.getElementById('res_area').innerText;
    document.getElementById('pr_u_size').innerText = document.getElementById('res_size').innerText + ' م';
    document.getElementById('pr_u_floor').innerText = document.getElementById('res_floor').innerText;
    
    let uType = document.getElementById('res_floor').innerText.includes('محل') ? 'تجاري' : 'سكني';
    document.getElementById('pr_u_type').innerText = uType;
    document.getElementById('pr_u_price').innerText = document.getElementById('res_basePrice').innerText;
    
    // جلب نوع التشطيب من الداتابيز
    const propObj = (window.dataStore || []).find(p => p.id === document.getElementById('res_propId').value);
    document.getElementById('pr_u_finish').innerText = propObj ? propObj.finish : '-';
    
    let garage = document.getElementById('res_garage_price').value;
    document.getElementById('pr_garage_price').innerText = garage ? window.formatMoney(garage) + ' ج' : 'لا يوجد';
    document.getElementById('pr_garage_date').innerText = document.getElementById('res_garage_date').value || '-';
    
    let maint = document.getElementById('res_maint_price').value;
    document.getElementById('pr_maint_price').innerText = maint ? window.formatMoney(maint) + ' ج' : 'لا يوجد';
    document.getElementById('pr_maint_date').innerText = document.getElementById('res_maint_date').value || '-';
    
    let downTotal = document.getElementById('res_down_total').value;
    document.getElementById('pr_down_total').innerText = downTotal ? window.formatMoney(downTotal) + ' ج' : '-';
    
    let bookingAmt = document.getElementById('res_booking_amt').value;
    document.getElementById('pr_booking_amt').innerText = bookingAmt ? window.formatMoney(bookingAmt) : '0';
    document.getElementById('pr_booking_method').innerText = document.getElementById('res_booking_method').value;
    
    document.getElementById('pr_sales_name').innerText = document.getElementById('res_sales_name').value;

    // 2. الطباعة: الكلاس بيخلي CSS يخفي كل حاجة إلا الورقة، والمسح مضمون سواء afterprint اشتغلت أو لأ
    document.body.classList.add('print-reservation');
    let __prDone = false;
    const __prRestore = () => {
        if (__prDone) return;
        __prDone = true;
        document.body.classList.remove('print-reservation');
        window.removeEventListener('afterprint', __prRestore);
        window.removeEventListener('focus', __prFocus);
        clearTimeout(__prFallback);
    };
    const __prFocus = () => { setTimeout(__prRestore, 500); };
    window.addEventListener('afterprint', __prRestore);
    window.addEventListener('focus', __prFocus);
    const __prFallback = setTimeout(__prRestore, 15000);
    window.print();
};



// ==========================================
// 🗄️ أرشيف الأقساط المحذوفة (archived_installments): عرض + حذف بصلاحية + أثر في سجل الرقابة
// القراءة والحذف: الأدمن أو من منحه الأدمن الصلاحية في admin_grants/archiveDelete (الفيربيز ريولز هي اللي بتفرض ده)
// ==========================================
window.__archiveGrants = window.__archiveGrants || [];
// السبب الحقيقي للفشل بكلام مفهوم + تسجيله في سجل الأخطاء الفنية (مش رسالة "فاضي" كاذبة)
window.__archiveErrText = (e) => {
    const c = String((e && e.code) || '').toLowerCase(), m = String((e && e.message) || e || '');
    if (c.includes('permission') || /permission|insufficient/i.test(m)) return 'الصلاحيات رفضت العملية (قواعد الحماية)';
    if (c.includes('unavailable') || /offline|unavailable|network|failed to get/i.test(m)) return 'مفيش اتصال بقاعدة البيانات دلوقتي، جرب تاني';
    return 'خطأ غير متوقع: ' + m.slice(0, 120);
};
window.__archiveReportErr = (step, e) => {
    try { if (typeof window.__aqariLog === 'function') window.__aqariLog('LOAD_FAILED', { step: 'archive:' + step, msg: String((e && e.message) || e || ''), code: String((e && e.code) || ''), stack: String((e && e.stack) || '') }); } catch (_) {}
};
window.loadArchiveGrants = async () => {
    try {
        const fs = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
        const snap = await fs.getDocFromServer(doc(db, 'admin_grants', 'archiveDelete'));
        window.__archiveGrants = snap.exists() && Array.isArray(snap.data().uids) ? snap.data().uids : [];
        window.__archiveGrantsOk = true;
    } catch (e) { window.__archiveGrantsOk = false; window.__archiveReportErr('grants-load', e); throw e; }
    return window.__archiveGrants;
};

window.toggleArchiveGrant = async (uid) => {
    if (window.currentUserRole !== 'admin') return window.showToast ? window.showToast('الأدمن فقط يمنح هذه الصلاحية.', 'error') : alert('الأدمن فقط يمنح هذه الصلاحية.');
    const u = (window.allUsersData || []).find(x => x.id === uid);
    const name = (u && (u.name || u.email)) || uid;
    // لو قايمة الصلاحيات ماتحمّلتش بنجاح مانكملش على قايمة قديمة/فاضية: نحمّلها أو نظهر السبب الحقيقي
    if (!window.__archiveGrantsOk) {
        try { await window.loadArchiveGrants(); } catch (e) { return alert('تعذر قراءة قايمة الصلاحيات: ' + window.__archiveErrText(e)); }
    }
    const has = (window.__archiveGrants || []).includes(uid);
    if (!confirm(has ? `سحب صلاحية عرض وحذف أرشيف الأقساط من (${name})؟` : `منح (${name}) صلاحية عرض وحذف أرشيف الأقساط؟\nهيقدر يشوف بيانات العملاء المؤرشفة ويحذفها نهائياً.`)) return;
    try {
        const fs = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
        await fs.setDoc(doc(db, 'admin_grants', 'archiveDelete'), {
            uids: has ? fs.arrayRemove(uid) : fs.arrayUnion(uid),
            updatedAt: serverTimestamp(),
            updatedBy: window.currentAgentName || window.currentUserEmail || 'admin'
        }, { merge: true });
        await window.loadArchiveGrants();
        if (typeof window.logSecretAudit === 'function') { try { await window.logSecretAudit(has ? 'سحب صلاحية أرشيف الأقساط 🗄️' : 'منح صلاحية أرشيف الأقساط 🗄️', `${has ? 'سحب من' : 'منح'} الموظف ${name} صلاحية عرض وحذف أقساط العملاء المؤرشفة`); } catch (_) {} }
        window.renderUnifiedUserList();
    } catch (e) {
        window.__archiveReportErr('grant-save', e);
        alert('تعذر حفظ الصلاحية: ' + window.__archiveErrText(e));
    }
};

window.hasArchiveAccess = async () => {
    if (window.currentUserRole === 'admin') return true;
    if (window.__archiveAccess !== undefined) return window.__archiveAccess;
    const uids = await window.loadArchiveGrants(); // لو فشل بيرمي الخطأ للمستدعي (مش بنخزن "مفيش صلاحية" غلط)
    window.__archiveAccess = !!(auth.currentUser && uids.includes(auth.currentUser.uid));
    return window.__archiveAccess;
};

window.__archGroups = {};
window.loadArchivedInstallments = async () => {
    const box = document.getElementById('archivedInstList');
    if (!box) return;
    box.innerHTML = '<div class="p-3 text-center text-[10px] font-bold text-slate-400">جاري التحميل...</div>';
    try {
        if (!(await window.hasArchiveAccess())) { box.innerHTML = '<div class="p-3 text-center text-[10px] font-bold text-red-500">لا تملك صلاحية عرض الأرشيف.</div>'; return; }
        const fs = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
        const snap = await fs.getDocsFromServer(query(collection(db, 'archived_installments'), limit(500)));
        const groups = {};
        snap.docs.forEach(d => {
            const x = d.data() || {};
            const stamp = String(d.id).split('__')[1] || '';
            const key = (x.unitCode || x.propId || '?') + '|' + (x.buyerName || '') + '|' + stamp;
            (groups[key] = groups[key] || { key, unit: x.unitCode || x.propId || '-', buyer: x.buyerName || '-', phone: x.buyerPhone || '', reason: x.archiveReason || '', by: x.cancelledBy || x.archivedBy || '-', date: x.cancelledDate || '', at: x.archivedAt && x.archivedAt.toDate ? x.archivedAt.toDate().getTime() : 0, rows: [] }).rows.push({ id: d.id, d: x });
        });
        window.__archGroups = groups;
        const list = Object.values(groups).sort((p, q) => q.at - p.at);
        if (!list.length) { box.innerHTML = '<div class="p-3 text-center text-[10px] font-bold text-slate-400">الأرشيف فاضي.</div>'; return; }
        box.innerHTML = '<div class="max-h-64 overflow-y-auto custom-scrollbar"><table class="w-full text-[10px] text-right"><thead class="sticky top-0 bg-slate-100"><tr><th class="p-1.5">الوحدة</th><th class="p-1.5">العميل</th><th class="p-1.5">أقساط</th><th class="p-1.5">الإجمالي</th><th class="p-1.5">أُلغي بواسطة / تاريخ</th><th class="p-1.5"></th></tr></thead><tbody>' +
            list.map(g => {
                const total = g.rows.reduce((s, r) => s + (Number(r.d.amount) || 0), 0);
                return `<tr class="border-t border-slate-100"><td class="p-1.5 font-black">${esc(g.unit)}</td><td class="p-1.5">${esc(g.buyer)}</td><td class="p-1.5 eng-num">${g.rows.length}</td><td class="p-1.5 eng-num">${Number(total).toLocaleString('en-US')}</td><td class="p-1.5">${esc(g.by)}<br><span class="eng-num text-slate-400">${esc(g.date || (g.at ? new Date(g.at - new Date().getTimezoneOffset() * 60000).toISOString().split('T')[0] : ''))}</span></td><td class="p-1.5"><button type="button" onclick="window.deleteArchivedGroup(decodeURIComponent('${encodeURIComponent(g.key)}'))" class="bg-red-600 text-white px-2 py-1 rounded text-[9px] font-black">🗑️ حذف</button></td></tr>`;
            }).join('') + '</tbody></table></div>' + (snap.docs.length >= 500 ? '<div class="p-1 text-[9px] text-amber-600 font-bold">تم عرض أول 500 قسط فقط.</div>' : '');
    } catch (e) {
        window.__archiveReportErr('list-load', e);
        box.innerHTML = '<div class="p-3 text-center text-[10px] font-bold text-red-500">تعذر تحميل الأرشيف: ' + esc(window.__archiveErrText(e)) + ' <button type="button" onclick="window.loadArchivedInstallments()" class="underline">إعادة المحاولة</button></div>';
    }
};

window.deleteArchivedGroup = async (key) => {
    const g = (window.__archGroups || {})[key];
    if (!g) return;
    let _okAcc = false;
    try { _okAcc = await window.hasArchiveAccess(); } catch (e) { window.__archiveReportErr('access-check', e); return alert('تعذر التأكد من صلاحيتك: ' + window.__archiveErrText(e)); }
    if (!_okAcc) return alert('لا تملك صلاحية حذف الأرشيف.');
    const total = g.rows.reduce((s, r) => s + (Number(r.d.amount) || 0), 0);
    if (!confirm(`⚠️ حذف نهائي لأرشيف أقساط الوحدة ${g.unit} (العميل: ${g.buyer})\n${g.rows.length} قسط بإجمالي ${Number(total).toLocaleString('en-US')} ج.\nالحذف مش قابل للاسترجاع وهيتسجل في سجل الرقابة.\n\nمتابعة؟`)) return;
    try {
        // نسجّل في سجل الرقابة الأول (بنسخة كاملة من البيانات)، ولو فشل التسجيل ما نحذفش
        const snapshot = g.rows.map(r => `#${r.d.installmentNum != null ? r.d.installmentNum : '?'} ${r.d.date || ''} ${Number(r.d.amount) || 0}${r.d.paid ? ' (مدفوع ' + (r.d.actualPaidAmount != null ? r.d.actualPaidAmount : (r.d.amount || 0)) + ' ' + (r.d.paidDate || '') + ')' : ''}`).join(' | ');
        await addDoc(collection(db, 'audit_logs'), {
            agentName: `${window.auditActorPick(window.currentAgentName, window.currentUserEmail) || 'مستخدم'} (${window.currentUserRole || ''})`,
            action: 'حذف نهائي لأرشيف أقساط عميل 🗑️',
            details: `الوحدة ${g.unit} | العميل ${g.buyer}${g.phone ? ' ' + g.phone : ''} | ${g.rows.length} قسط بإجمالي ${total} ج | ${snapshot}`.slice(0, 9000),
            time: serverTimestamp(),
            isoTime: new Date().toISOString()
        });
        // نفس الأثر في سجل التدقيق المالي (شاشة مراقبة المالية): fin_audit، ولو فشل ما نحذفش
        await addDoc(collection(db, 'fin_audit'), {
            what: 'حذف نهائي لأرشيف أقساط عميل 🗑️', from: `الوحدة ${g.unit} | العميل ${g.buyer}${g.phone ? ' ' + g.phone : ''} | ${g.rows.length} قسط`,
            to: `إجمالي ${total} ج | ${snapshot}`.slice(0, 9000),
            by: auth.currentUser ? auth.currentUser.uid : '', byName: window.currentAgentName || window.currentUserEmail || (auth.currentUser && auth.currentUser.email) || '',
            at: serverTimestamp()
        });
        for (let i = 0; i < g.rows.length; i += 400) {
            const b = writeBatch(db);
            g.rows.slice(i, i + 400).forEach(r => b.delete(doc(db, 'archived_installments', r.id)));
            await b.commit();
        }
        delete window.__archGroups[key];
        if (window.showToast) window.showToast('تم حذف أرشيف الأقساط وتسجيله في سجل الرقابة', 'success');
        window.loadArchivedInstallments();
    } catch (e) {
        window.__archiveReportErr('delete', e);
        alert('تعذر الحذف (ماتحذفش حاجة لو سجل الرقابة ماتكتبش): ' + window.__archiveErrText(e));
    }
};



// خانة صلاحية: قفل النظام المؤقت (من لوحة الصيانة) — بيقفل النظام على كل الموظفين ما عدا الأدمن، ويتفتح بنفس الزرار
(function addSystemLockCheck() {
    const run = () => {
        const base = document.getElementById('chk_sales_period') || document.getElementById('chk_sales_sell');
        if (!base || document.getElementById('chk_lock_system')) return;
        const lab = base.closest('label'); if (!lab) return;
        const l = document.createElement('label');
        l.className = lab.className;
        l.title = 'قفل النظام مؤقتاً: زرار في لوحة الصيانة بيقفل النظام على كل الموظفين ما عدا الأدمن، ونفس الزرار بيفتحه. القفل مؤقت ومش بيمسح أي بيانات';
        l.innerHTML = '<input type="checkbox" id="chk_lock_system" class="role-chk"> قفل النظام مؤقتاً (من لوحة الصيانة)';
        lab.after(l);
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run); else run();
    setTimeout(run, 1500);
})();
