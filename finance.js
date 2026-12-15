// finance.js
import { db, auth, rtdb } from './firebase-config.js';
import { collection, addDoc, onSnapshot, updateDoc, doc, deleteDoc, getDoc, getDocs, setDoc, query, orderBy, limit, serverTimestamp, writeBatch, arrayUnion } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";
import { ref, set, remove } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-database.js";

const unformatMoney = window.unformatMoney;
const formatMoney = window.formatMoney;
const cleanToEngNum = window.cleanToEngNum;
const addLog = window.addLog;

window.toggleLeaderboardModal = () => {
    const m = document.getElementById('leaderboardModal');
    if(m) m.style.display = (m.style.display === 'none' || m.style.display === '') ? 'flex' : 'none';
};

window.saveTeamTarget = async (teamId) => {
    if (!window.myPermissions?.canManageTeams && currentUserRole !== 'admin') return alert('ليس لديك صلاحية');
    const t = unformatMoney(document.getElementById('teamTargetInput').value);
    if(teamId) {
        await updateDoc(doc(db, 'teams', teamId), { target: t });
        alert('تم حفظ تارجت التيم بنجاح 🎯');
        if(window.addLog) window.addLog("تم تعديل تارجت تيم");
    }
};

window.changeAgentNameByAdmin = async (userId, oldName) => {
    const newName = prompt("تعديل اسم الموظف العربي:", oldName || "");
    if (newName !== null && newName.trim() !== "") {
        await updateDoc(doc(db, 'users', userId), { name: newName.trim() });
        if(window.addLog) window.addLog(`تعديل اسم موظف إلى ${newName}`);
        
        // ✅ تم تصليح السطر ده وتغيير المسمى لـ تعديل اسم موظف بدل رتبة
        if(window.logSecretAudit) window.logSecretAudit('تعديل اسم موظف 📝', `تم تعديل اسم موظف من ${oldName} إلى: ${newName}`);
        alert("✅ تم تعديل اسم الموظف بنجاح!");
    }
};

window.setActiveReportTeam = (teamId) => {
    currentActiveReportTeamId = teamId;
    const btns = document.querySelectorAll('.team-list-item');
    btns.forEach(b => b.classList.remove('bg-blue-50', 'border-navy'));
    if(teamId) {
        document.getElementById(`team-item-${teamId}`)?.classList.add('bg-blue-50', 'border-navy');
    }
    window.renderTeamMembersList();
};

window.renderTeamMembersList = () => {
    const container = document.getElementById('teamMembersOutputList');
    if(!container) return;
    if(!currentActiveReportTeamId) {
        container.innerHTML = `<div class="flex flex-col items-center justify-center py-8 text-slate-400 text-center text-xs font-bold italic gap-1">
            <span>👈 اضغط على اسم أي تيم من القائمة</span>
            <span>لمشاهدة الأعضاء والتارجت والإحصائيات الخاصة به.</span>
        </div>`;
        return;
    }
    const activeTeam = teamsStore.find(t => t.id === currentActiveReportTeamId);
    const members = window.allUsersData ? window.allUsersData.filter(u => u.teamId === currentActiveReportTeamId) : [];
    
    const now = new Date();
    const currentMonthStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    let tSalesCount = 0, tReservedCount = 0, tSalesValue = 0;
    
    dataStore.forEach(p => {
        if(p.teamName === activeTeam.name) {
            if(p.statusDate === currentMonthStr) {
                if(p.status === 'تم البيع') {
                    tSalesCount++;
                    tSalesValue += (Number(p.price) || 0);
                }
                if(p.status === 'تم الحجز') tReservedCount++;
            }
        }
    });

    let tTarget = activeTeam.target || 0;
    let tPct = tTarget > 0 ? (tSalesValue / tTarget) * 100 : 0;

    let html = `
        <div class="mb-4 bg-slate-50 p-3 rounded-xl border border-slate-200">
            <p class="text-[11px] font-black text-navy mb-2 flex justify-between items-center">
                <span>📊 إحصائيات وتارجت (${window.escapeHtml(activeTeam.name)}) للشهر الحالي:</span>
            </p>
          <div class="flex gap-2 mb-3">
    ${currentUserRole === 'admin' ? `
        <input id="teamTargetInput" type="number" value="${tTarget}" placeholder="تارجت التيم..." class="w-full border border-slate-200 p-2 rounded-lg text-xs eng-num outline-none focus:border-navy text-center">
        <button onclick="window.saveTeamTarget(${window.escapeHtml(JSON.stringify(String((activeTeam.id) ?? '')))})" class="bg-navy hover:bg-slate-800 transition text-white px-3 rounded-lg text-[10px] font-black shadow-sm whitespace-nowrap">حفظ التارجت</button>
    ` : `
        <div class="w-full bg-slate-50 border border-slate-200 p-2 rounded-lg text-xs eng-num text-center font-black text-navy shadow-sm">
            التارجت المطلوب: ${tTarget > 0 ? Number(tTarget).toLocaleString('en-US') + ' ج' : 'لم يتم تحديد تارجت'}
        </div>
    `}
</div>
            <div class="grid grid-cols-3 gap-2 text-center mb-2">
                <div class="bg-white border rounded p-1.5"><p class="text-[8px] text-amber-600 font-bold">الحجوزات</p><p class="text-xs font-black text-amber-600 eng-num">${tReservedCount}</p></div>
                <div class="bg-white border rounded p-1.5"><p class="text-[8px] text-green-600 font-bold">المبيعات</p><p class="text-xs font-black text-green-600 eng-num">${tSalesCount}</p></div>
                <div class="bg-white border rounded p-1.5"><p class="text-[8px] text-blue-800 font-bold">الإجمالي (ج)</p><p class="text-[10px] font-black text-blue-800 eng-num break-all">${formatMoney(tSalesValue)}</p></div>
            </div>
            <div class="w-full bg-slate-200 rounded-full h-2 mt-2 overflow-hidden"><div class="bg-green-500 h-2 rounded-full transition-all" style="width: ${Math.min(tPct, 100)}%"></div></div>
            <p class="text-[9px] text-slate-500 mt-1 eng-num text-left font-bold">${tPct.toFixed(1)}%</p>
        </div>
        <p class="text-[11px] font-black mb-2 text-blue-900 border-b pb-1.5 uppercase italic">المتواجدين جوه التيم (${members.length}):</p>
        <div class="space-y-1.5 max-h-40 overflow-y-auto pr-1 custom-scrollbar">
    `;

    if(members.length === 0) {
        html += `<p class="text-[11px] text-amber-600 text-center py-4 italic">التيم ده فاضي حالياً، وزّع فيه موظفين من القائمة بجانبه 🛑</p>`;
    } else {
        html += members.map(m => {
            const display = m.name ? m.name : "لم يكتب اسمه";
            return `<div class="p-2.5 bg-white rounded-xl border border-slate-100 text-xs font-bold text-slate-700 flex justify-between items-center shadow-sm">
                <span class="truncate pl-2">👤 ${display}</span>
                <span class="bg-blue-100 text-navy text-[9px] px-2 py-0.5 rounded-full font-black uppercase shrink-0">${m.role}</span>
            </div>`;
        }).join('');
    }
    html += `</div>`;
    container.innerHTML = html;
};

window.currentEditingRoleId = window.currentEditingRoleId || null;

window.renderRolesManagement = () => {
    const container = document.getElementById('rolesListContainer');
    if(!container) return;
    container.style.maxHeight = 'min(70vh, 640px)';
    if(rolesStore.length === 0) {
        container.innerHTML = `<p class="text-[11px] text-center py-3" style="color:#6b7280">لا توجد رتب إضافية (يوجد فقط سيلز ومدير).</p>`;
        return;
    }
    const btn = 'padding:5px 14px;border:1px solid #d3cfc6;border-radius:8px;background:#fff;font-size:11px;font-weight:800;cursor:pointer;';
    container.innerHTML = rolesStore.map((r, ri) => {
        const cnt = Object.values(r.perms || {}).filter(v => v === true).length;
        const idArg = window.escapeHtml(JSON.stringify(String((r.id) ?? '')));
        const nameArg = window.escapeHtml(JSON.stringify(String((r.name) ?? '')));
        return `
        <div class="role-row" data-role-name="${window.escapeHtml(String(r.name ?? ''))}" style="background:#f1efe9;border:1px solid #d3cfc6;border-radius:12px;padding:12px;margin-bottom:10px;">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
                <div style="text-align:right;min-width:0;">
                    <p class="role-row-name" style="color:#25303b;font-size:14px;font-weight:900;margin:0;overflow-wrap:anywhere;">${window.escapeHtml(r.name)}</p>
                    <p style="color:#6b7280;font-size:10px;margin:3px 0 0;"><span class="eng-num">${cnt}</span> صلاحية مفعّلة</p>
                </div>
                <p style="color:#25303b;font-size:11px;font-weight:800;margin:0;cursor:pointer;text-decoration:underline;text-underline-offset:3px;white-space:nowrap;" onclick="window.showRoleDetailsByIdx(${ri})">عرض الصلاحيات</p>
            </div>
            <div style="display:flex;gap:8px;margin-top:10px;">
                <button type="button" onclick="window.openEditRole(${idArg})" style="${btn}color:#25303b;">تعديل</button>
                <button type="button" onclick="window.deleteRole(${idArg}, ${nameArg})" style="${btn}color:#9b3b32;">حذف</button>
            </div>
            <div class="role-hotdeal-slot" style="margin-top:10px;padding-top:10px;border-top:1px solid #d3cfc6;"></div>
        </div>`;
    }).join('');
};




// 🛡️ عرض صلاحيات الرتبة بالعربي (كان الزرار بينادي دالة غير موجودة)
window.ROLE_PERM_LABELS_AR = {
    canAddProp: 'إضافة وحدات جديدة',
    canEditProp: 'تعديل البيانات وحالات الوحدات',
    canEditPrice: 'تعديل أسعار المتر والسعر الإجمالي',
    canBulkEdit: 'استخدام التعديل المجمع للأسعار',
    canDeleteProp: 'حذف وحدات أو عمارات بالكامل',
    canHideBuildings: 'إخفاء وإظهار العمارات للسيلز',
    canManageMap: 'إدارة وتعديل الخريطة',
    canManagePlans: 'إدارة أنظمة السداد وخصم الكاش',
    canChangeStatus: 'تحويل الوحدات لـ (مباع / محجوز)',
    canCancelStatus: 'كنسلة البيعات واسترجاع الوحدات',
    canViewAllStatus: 'رؤية كل الحالات (مباع ومحجوز)',
    canViewResale: 'رؤية قسم الريسيل',
    canAddResale: 'إضافة للريسيل',
    canDeleteResale: 'حذف من الريسيل',
    canViewSalesReports: 'رؤية التقرير الإداري للمبيعات',
    canViewCancelReports: 'رؤية تقرير الإلغاءات',
    canManageCollections: 'إدارة التحصيلات والأقساط',
    canManageCommissions: 'اعتماد وصرف عمولات السيلز',
    canManageSalaries: 'إدارة المرتبات وصرفها',
    canConfirmUnitExtras: 'تأكيد ضم الصيانة والجراج لسعر الوحدة',
    canManageExpenses: 'إدارة الخزنة والمصروفات',
    canExportFinance: 'استخراج التقارير لـ Excel والطباعة',
    canManageFinanceSettings: 'تعديل الإعدادات المالية',
    canAccJournal: 'المحاسبة: رؤية اليومية العامة',
    canAccLedger: 'المحاسبة: رؤية دفتر الأستاذ وكشف العميل',
    canAccTB: 'المحاسبة: رؤية ميزان المراجعة',
    canAccIS: 'المحاسبة: رؤية قائمة الدخل',
    canAccBS: 'المحاسبة: رؤية الميزانية',
    canAccCF: 'المحاسبة: رؤية التدفقات النقدية',
    canAccPending: 'المحاسبة: القيود المعلقة وترحيلها وقيد إلغاء الحجز',
    canAccManual: 'المحاسبة: القيد اليدوي (مصروف، إيراد، سداد عمولة)',
    canAccAudit: 'المحاسبة: رؤية سجل التدقيق',
    canAccCorrect: 'المحاسبة: تصحيح القيود بقيد عكسي',
    canAccSettings: 'المحاسبة: إعدادات المحاسبة والأرصدة الافتتاحية',
    canAccSalesConfirm: 'المحاسبة: تأكيد السيلز للحجز الجدي',
    canManageFinance: 'إدارة المالية',
    canManageTeams: 'إنشاء وحذف الفرق وتعديل التارجت',
    canManageUsers: 'تعيين الفرق والرتب للموظفين',
    canManageRoles: 'إدارة الرتب والصلاحيات',
    canManageRecords: 'إصدار الخصومات والمكافآت ولفت النظر',
    canManageContracts: 'إدارة التعاقدات وجدولة أقساط العملاء',
    canManageBrokers: 'إدارة الوسطاء الخارجيين والشركات',
    canManageBrokerPortal: 'إدارة بوابة البروكر',
    canManageMarketing: 'إدارة التسويق والحملات',
    canManageCS: 'إدارة خدمة العملاء',
    canViewAnalytics: 'رؤية تحليلات الأداء ومسار المبيعات',
    canManageOperations: 'دخول وإدارة صفحة الأوبريشن',
    canManageCustomers: 'إدارة دليل العملاء (CRM)',
    isTeamLeader: 'تيم ليدر',
    canManageSupport: 'إدارة شات الدعم الفني',
    canManageBoardRequests: 'إدارة طلبات مجلس الإدارة',
    canViewBoardRequests: 'رؤية طلبات مجلس الإدارة'
};

window.showRoleDetailsByIdx = (ri) => {
    const r = (window.rolesStore || [])[ri];
    if (!r) return;
    window.showRoleDetails(r.name, JSON.stringify(r.perms || {}).replace(/"/g, "'"));
};

window.showRoleDetails = (roleName, permsStr) => {
    let perms = {};
    let permsUnreadable = false;
    try { perms = JSON.parse(String(permsStr || '{}').replace(/'/g, '"')); }
    catch (e) { permsUnreadable = true; }
    /* نص مش مقروء مش معناه «مفيش صلاحيات»: بنحاول نقرا من المصدر الحقيقي، ولو فشل بنقول
       إننا مش قادرين نقرا، مش إن الرتبة فاضية. */
    if (permsUnreadable) {
        const fresh = (window.rolesStore || []).find(r => r && r.name === roleName);
        if (fresh && fresh.perms && typeof fresh.perms === 'object') { perms = fresh.perms; permsUnreadable = false; }
    }
    if (permsUnreadable) {
        document.getElementById('roleDetailsModalDyn')?.remove();
        const escE = window.escapeHtml || ((s) => String(s));
        const mErr = document.createElement('div');
        mErr.id = 'roleDetailsModalDyn';
        mErr.className = 'fixed inset-0 bg-slate-900/80 flex items-center justify-center p-4 z-[12000] font-black';
        mErr.innerHTML = '<div class="bg-white rounded-2xl p-5 w-full max-w-md text-right shadow-2xl">' +
            '<div class="flex justify-between items-center border-b border-slate-100 pb-3 mb-3"><h3 class="text-navy text-sm">🛡️ صلاحيات رتبة: <span class="text-blue-600">' + escE(roleName || '') + '</span></h3>' +
            '<button id="roleDetailsErrClose" class="text-2xl text-red-500 hover:text-red-700 transition">&times;</button></div>' +
            '<p class="text-center text-slate-600 text-xs font-bold py-4">تعذر قراءة صلاحيات الرتبة دي. ده مش معناه إنها من غير صلاحيات — البيانات ما اتقريتش.</p>' +
            '<div class="text-center"><button id="roleDetailsRetry" class="bg-[#4f6f8f] text-white border border-[#3d5a78] rounded-lg px-5 py-2 text-xs font-black">إعادة المحاولة</button></div></div>';
        document.body.appendChild(mErr);
        document.getElementById('roleDetailsErrClose').onclick = () => mErr.remove();
        document.getElementById('roleDetailsRetry').onclick = () => { mErr.remove(); window.showRoleDetails(roleName, permsStr); };
        return;
    }
    const granted = Object.keys(perms).filter(k => perms[k] === true);
    const labels = window.ROLE_PERM_LABELS_AR || {};
    const esc = window.escapeHtml || ((s) => String(s));

    document.getElementById('roleDetailsModalDyn')?.remove();
    const modal = document.createElement('div');
    modal.id = 'roleDetailsModalDyn';
    modal.className = 'fixed inset-0 bg-slate-900/80 flex items-center justify-center p-4 z-[12000] font-black';
    const itemsHtml = granted.length > 0
        ? granted.map(k => `<div class="flex items-center gap-2 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-lg px-3 py-2 text-xs"><span>✅</span><span>${esc(labels[k] || k)}</span></div>`).join('')
        : '<p class="text-center text-slate-400 text-xs font-bold py-4">لا توجد صلاحيات مفعّلة لهذه الرتبة.</p>';
    modal.innerHTML = `
        <div class="bg-white rounded-2xl p-5 w-full max-w-md text-right shadow-2xl">
            <div class="flex justify-between items-center border-b border-slate-100 pb-3 mb-3">
                <h3 class="text-navy text-sm">🛡️ صلاحيات رتبة: <span class="text-blue-600">${esc(roleName || '')}</span></h3>
                <button id="roleDetailsCloseBtn" class="text-2xl text-red-500 hover:text-red-700 transition">&times;</button>
            </div>
            <div class="max-h-80 overflow-y-auto custom-scrollbar flex flex-col gap-2">${itemsHtml}</div>
            <p class="text-[10px] text-slate-400 mt-3 text-center eng-num">${granted.length} صلاحية مفعّلة</p>
        </div>`;
    modal.addEventListener('click', (ev) => { if (ev.target === modal) modal.remove(); });
    document.body.appendChild(modal);
    modal.querySelector('#roleDetailsCloseBtn').onclick = () => modal.remove();
};

window.openFinanceMaster = async () => {
    if(window.showLoader) window.showLoader();
    try {
        const hasFinanceTransactions = Array.isArray(window.financeTransactionsStore) && window.financeTransactionsStore.length > 0;
        // 💡 نفس الإصلاح: التأكد من وجود المبيعات في الذاكرة لتشغيل العمولات والأقساط
        const alreadyHasSold = Array.isArray(window.dataStore) && window.dataStore.some(p => p.status === 'تم البيع');

        if (!hasFinanceTransactions || !alreadyHasSold) {
            const { collection, getDocs, query, where } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");

            if (!hasFinanceTransactions) {
                const snap = await getDocs(collection(db, 'finance_transactions'));
                window.financeTransactionsStore = snap.docs.map(d => ({id: d.id, ...d.data()}));
            }

            if (!alreadyHasSold) {
                const q = query(collection(db, 'properties'), where('status', '==', 'تم البيع'));
                const soldSnap = await getDocs(q);
                const soldProps = soldSnap.docs.map(d => ({id: d.id, ...d.data()}));
                const otherProps = window.dataStore ? window.dataStore.filter(p => p.status !== 'تم البيع') : [];
                window.dataStore = [...otherProps, ...soldProps];
            }
        }

        if (typeof dataStore !== 'undefined' && dataStore !== window.dataStore) {
            dataStore.length = 0;
            window.dataStore.forEach(item => dataStore.push(item));
        }

        if(document.getElementById('financeMasterModal')) document.getElementById('financeMasterModal').style.display = 'flex';
        window.switchFinanceSubTab('finTabTreasury');
        window.populateFinanceDropdowns();
        window.renderFinanceOverview();
    } catch (error) {
        alert("خطأ أثناء تحميل البيانات المالية: " + error.message);
    } finally {
        if(window.hideLoader) window.hideLoader();
    }
};

window.switchFinanceSubTab = (tabId) => {
    document.querySelectorAll('.fin-tab-content').forEach(el => el.classList.add('hidden'));
    document.querySelectorAll('.fin-tab-btn').forEach(el => el.classList.remove('active'));
    
    if(document.getElementById(tabId)) document.getElementById(tabId).classList.remove('hidden');
    const activeBtn = Array.from(document.querySelectorAll('.fin-tab-btn')).find(btn => btn.getAttribute('onclick').includes(tabId));
    if(activeBtn) activeBtn.classList.add('active');

    if(tabId === 'finTabTreasury' || tabId === 'finTabTransactions') window.renderFinanceTransactionsList();
    if(tabId === 'finTabInstallments') window.renderFinanceInstallments();
    if(tabId === 'finTabCommissions') window.renderFinanceCommissions();
    if(tabId === 'finTabSettings') window.renderFinanceSettings();
};

window.populateFinanceDropdowns = () => {
    const expSelect = document.getElementById('finExpCategory');
    const incSelect = document.getElementById('finIncCategory');
    if(expSelect) expSelect.innerHTML = financeCategoriesStore.expenses.map(c => `<option value="${c}">${c}</option>`).join('');
    if(incSelect) incSelect.innerHTML = financeCategoriesStore.income.map(c => `<option value="${c}">${c}</option>`).join('');
};

window.addFinanceTransaction = async (type) => {
    if(!window.myPermissions.canManageExpenses) return alert('غير مصرح لك بإضافة معاملات مالية.');
    
    const amountId = type === 'expense' ? 'finExpAmount' : 'finIncAmount';
    const catId = type === 'expense' ? 'finExpCategory' : 'finIncCategory';
    const noteId = type === 'expense' ? 'finExpNote' : 'finIncNote';

    const amount = unformatMoney(document.getElementById(amountId).value);
    const category = document.getElementById(catId).value;
    const note = document.getElementById(noteId).value.trim();

    if(amount <= 0 || !category) return alert('برجاء إدخال المبلغ وتحديد البند.');

    await addDoc(collection(db, 'finance_transactions'), {
        type: type,
        amount: amount,
        category: category,
        note: note,
        date: new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().split('T')[0],
        addedBy: window.currentAgentName,
        time: serverTimestamp()
    });

    if(document.getElementById(amountId)) document.getElementById(amountId).value = '';
    if(document.getElementById(noteId)) document.getElementById(noteId).value = '';
    if(window.addLog) window.addLog(`تم تسجيل ${type === 'expense' ? 'مصروف' : 'إيراد'} بقيمة ${amount} ج`);
    alert('تم تسجيل المعاملة بنجاح في الخزنة 💰');
};

window.deleteFinanceTransaction = async (id) => {
    if(!window.myPermissions.canManageExpenses) return;
    if(confirm('هل أنت متأكد من مسح هذه المعاملة من الخزنة؟')) {
        await deleteDoc(doc(db, 'finance_transactions', id));
        if(window.addLog) window.addLog(`تم مسح معاملة مالية من الخزنة`);
    }
};

window.renderFinanceOverview = () => {
    if(document.getElementById('financeMasterModal') && document.getElementById('financeMasterModal').style.display !== 'flex') return;

    let totalPropertyIncome = 0;
    let totalManualIncome = 0;
    let totalExpenses = 0;
    let totalCommissionsPaid = 0;

    dataStore.forEach(p => {
        if(p.status === 'تم البيع' || p.status === 'تم الحجز') {
            totalPropertyIncome += (Number(p.downPaymentReceived) || 0);
            if(p.installmentsSchedule) {
                p.installmentsSchedule.forEach(inst => {
                    if(inst.paid) totalPropertyIncome += Number(inst.amount);
                });
            }
        }
        if(p.status === 'تم البيع' && (p.isCommPaid || p.isCommissionPaid)) {
            totalCommissionsPaid += (Number(p.salesComm) || 0) + (Number(p.tlComm) || 0);
        }
    });

    financeTransactionsStore.forEach(t => {
        if(t.type === 'income') totalManualIncome += Number(t.amount);
        if(t.type === 'expense') totalExpenses += Number(t.amount);
    });

    let totalIncome = totalPropertyIncome + totalManualIncome;
    let totalOut = totalExpenses + totalCommissionsPaid;
    let netBalance = totalIncome - totalOut;

    if(document.getElementById('finCardIncomeProp')) document.getElementById('finCardIncomeProp').innerText = formatMoney(totalPropertyIncome) + ' ج';
    if(document.getElementById('finCardIncomeManual')) document.getElementById('finCardIncomeManual').innerText = formatMoney(totalManualIncome) + ' ج';
    if(document.getElementById('finCardTotalIncome')) document.getElementById('finCardTotalIncome').innerText = formatMoney(totalIncome) + ' ج';

    if(document.getElementById('finCardExpManual')) document.getElementById('finCardExpManual').innerText = formatMoney(totalExpenses) + ' ج';
    if(document.getElementById('finCardCommPaid')) document.getElementById('finCardCommPaid').innerText = formatMoney(totalCommissionsPaid) + ' ج';
    if(document.getElementById('finCardTotalOut')) document.getElementById('finCardTotalOut').innerText = formatMoney(totalOut) + ' ج';

    if(document.getElementById('finCardNetBalance')) document.getElementById('finCardNetBalance').innerText = formatMoney(netBalance) + ' ج';
};

window.renderFinanceTransactionsList = () => {
    const tbody = document.getElementById('financeTransactionsTableBody');
    if(!tbody) return;
    let htmlBuffer = '';
    
    const sorted = [...financeTransactionsStore].sort((a,b) => b.time?.toMillis() - a.time?.toMillis());
    
    sorted.forEach(t => {
        let isExp = t.type === 'expense';
        let typeBadge = isExp ? '<span class="bg-red-100 text-red-700 px-2 py-1 rounded font-black text-[9px]">مصروف ⬇️</span>' : '<span class="bg-green-100 text-green-700 px-2 py-1 rounded font-black text-[9px]">إيراد ⬆️</span>';
        let amountCls = isExp ? 'text-red-600' : 'text-green-600';
        
        htmlBuffer += `
        <tr class="border-b text-center text-xs hover:bg-slate-50">
            <td class="p-3">${typeBadge}</td>
            <td class="p-3 font-bold text-slate-700">${t.category}</td>
            <td class="p-3 eng-num font-black ${amountCls}">${formatMoney(t.amount)} ج</td>
            <td class="p-3 text-[10px]">${window.escapeHtml(t.note || '-')}</td>
            <td class="p-3 eng-num text-[10px] text-slate-500">${t.date}</td>
            <td class="p-3 text-[9px] font-bold text-navy">${t.addedBy || '-'}</td>
            <td class="p-3 no-print">
                ${window.myPermissions.canManageExpenses ? `<button onclick="window.deleteFinanceTransaction(${window.escapeHtml(JSON.stringify(String((t.id) ?? '')))})" class="bg-red-50 text-red-500 hover:bg-red-100 px-2 py-1 rounded transition text-[10px] font-bold">حذف</button>` : '-'}
            </td>
        </tr>`;
    });
    tbody.innerHTML = htmlBuffer;
};

window.renderFinanceInstallments = () => {
    const tbody = document.getElementById('financeInstallmentsTableBody');
    if(!tbody) return;
    let htmlBuffer = '';

    const soldOrReserved = dataStore.filter(p => p.status === 'تم البيع' || p.status === 'تم الحجز');
    soldOrReserved.sort((a, b) => new Date(b.statusDate || 0) - new Date(a.statusDate || 0));

    let isTLFilter = window.myPermissions.isTeamLeader && currentUserRole !== 'admin';
    let myTeamMembers = window.allUsersData ? window.allUsersData.filter(u => u.teamId === window.currentUserTeamId).map(u => u.name) : [];

    soldOrReserved.forEach(p => {
        if (isTLFilter) {
            if (p.teamName && p.teamName !== window.currentUserTeamName) return;
            if (!p.teamName && p.salesName && !myTeamMembers.includes(p.salesName)) return;
        }

        let downPayment = p.downPaymentReceived || 0;
        let remaining = (Number(p.price) || 0) - downPayment;
        let statClass = p.status === 'تم البيع' ? 'text-green-600 bg-green-50' : 'text-amber-600 bg-amber-50';

        let paidInstTotal = 0;
        if(p.installmentsSchedule) {
            p.installmentsSchedule.forEach(i => { if(i.paid) paidInstTotal += Number(i.amount); });
        }
        remaining = remaining - paidInstTotal;

        htmlBuffer += `
        <tr class="border-b text-center text-xs hover:bg-slate-50">
            <td class="p-3 font-bold text-navy">${window.escapeHtml(p.code)}</td>
            <td class="p-3">${window.escapeHtml(p.buyerName || '-')}<br><span class="eng-num text-[9px] text-slate-400">${window.escapeHtml(p.buyerPhone || '-')}</span></td>
            <td class="p-3"><span class="px-2 py-0.5 rounded text-[10px] font-black block w-max mx-auto ${statClass}">${p.status}</span></td>
            <td class="p-3 eng-num font-bold text-slate-700">${formatMoney(p.price)} ج</td>
            <td class="p-3 eng-num font-bold text-emerald-600">${formatMoney(downPayment + paidInstTotal)} ج</td>
            <td class="p-3 eng-num font-bold text-red-600">${formatMoney(remaining)} ج</td>
            <td class="p-3 eng-num text-[10px] text-slate-500">${p.contractDate ? p.contractDate.replace('T', ' ') : '-'}</td>
            <td class="p-3 no-print">
                <button onclick="window.openInstallmentsSheet(${window.escapeHtml(JSON.stringify(String((p.id) ?? '')))})" class="text-blue-600 bg-blue-50 px-3 py-1.5 rounded hover:bg-blue-100 transition text-[9px] font-bold shadow-sm border border-blue-200">سجل الأقساط 📋</button>
            </td>
        </tr>`;
    });
    tbody.innerHTML = htmlBuffer;
};

window.currentInstallmentPropId = null;
window.openInstallmentsSheet = (propId) => {
    const prop = (window.dataStore || []).find(p => p.id === propId) || dataStore.find(p => p.id === propId);
    if(!prop) return alert('عفواً، لم يتم العثور على بيانات الوحدة! يرجى عمل ريفريش للصفحة.');

    window.currentInstallmentPropId = propId;
    if(document.getElementById('insSheet_code')) document.getElementById('insSheet_code').innerText = prop.code;
    if(document.getElementById('insSheet_buyer')) document.getElementById('insSheet_buyer').innerText = prop.buyerName || 'غير مسجل';
    
    const tbody = document.getElementById('installmentsSheetTableBody');
    let htmlBuffer = '';

    if(!prop.installmentsSchedule || prop.installmentsSchedule.length === 0) {
        htmlBuffer = `<tr><td colspan="6" class="text-center text-xs text-slate-400 py-6 italic">لم يتم إنشاء جدول أقساط بعد. يرجى التوجه لقسم التعاقدات لإنشائه.</td></tr>`;
    } else {
        let today = new Date();
        prop.installmentsSchedule.forEach((inst, idx) => {
            let instDate = new Date(inst.date);
            let isLate = !inst.paid && today > instDate;
            let lateDays = isLate ? Math.floor((today - instDate) / (1000 * 60 * 60 * 24)) : 0;
            
            let statBadge = inst.paid 
                ? `<span class="bg-green-100 text-green-700 px-2 py-0.5 rounded text-[8px] font-bold">تم التحصيل ✔️<br><span class="text-[7px]">${inst.paidDate}</span></span>` 
                : `<span class="bg-amber-100 text-amber-700 px-2 py-0.5 rounded text-[8px] font-bold">انتظار</span>`;

            let actionBtn = inst.paid 
                ? `<span class="bg-slate-100 text-slate-400 px-2 py-1 rounded text-[8px] font-bold">تم</span>`
                : `<button onclick="window.markInstallmentPaid(${window.escapeHtml(JSON.stringify(String((prop.id) ?? '')))}, ${idx})" class="bg-emerald-600 hover:bg-emerald-700 text-white px-2 py-1 rounded shadow-sm text-[8px] font-bold transition">تحصيل 💰</button>`;

            let lateHtml = isLate ? `<span class="text-red-500 font-black text-[9px] bg-red-50 px-1 rounded">تأخير ${lateDays} يوم</span>` : '-';

            htmlBuffer += `<tr class="border-b text-center text-[10px] ${isLate ? 'bg-red-50/30' : ''}">
                <td class="p-2 font-black text-slate-500">${inst.num}</td>
                <td class="p-2 eng-num font-bold text-navy">${inst.date}</td>
                <td class="p-2 eng-num font-black text-indigo-700">${window.formatMoney(inst.amount)} ج</td>
                <td class="p-2">${statBadge}</td>
                <td class="p-2">${lateHtml}</td>
                <td class="p-2 no-print">${actionBtn}</td>
            </tr>`;
        });
    }
    if(tbody) tbody.innerHTML = htmlBuffer;
    
    // 💡 الكود الصارم لفرض ظهور الشاشة فوق كل شيء
    const modal = document.getElementById('installmentsSheetModal');
    if(modal) {
        modal.classList.remove('hidden'); // إزالة أي إخفاء
        modal.style.display = 'flex';
        modal.style.position = 'fixed';
        modal.style.top = '0';
        modal.style.left = '0';
        modal.style.width = '100vw';
        modal.style.height = '100vh';
        modal.style.zIndex = '2147483647'; // أعلى طبقة ممكنة في المتصفح
    }
};

window.markInstallmentPaid = async (propId, idx) => {
    if(!window.myPermissions.canManageCollections) return alert("ليس لديك صلاحية التحصيل.");
    const prop = dataStore.find(p => p.id === propId);
    if(prop && prop.installmentsSchedule) {
        const originalAmount = prop.installmentsSchedule[idx].amount;
        const instNum = prop.installmentsSchedule[idx].num;
        
        // 1. أنت اللي بتحدد قيمة الخصم بنفسك
        let discountStr = prompt(`💰 قسط رقم ${instNum} قيمته الأساسية: (${formatMoney(originalAmount)} ج)\n\nأدخل قيمة الخصم المالي الممنوح للعميل يدوياً (اكتب 0 إذا لم يكن هناك خصم):`, "0");
        if (discountStr === null) return; 
        let customDiscount = parseFloat(discountStr) || 0;

        // 2. أنت اللي بتحدد المبلغ الفعلي اللي دخل الخزنة في إيدك
        let collectedAmountStr = prompt(`💵 أدخل المبلغ الفعلي الذي تم استلامه من العميل كاش الآن ودخل الخزنة:`, (originalAmount - customDiscount).toString());
        if (collectedAmountStr === null) return; 
        let collectedAmount = unformatMoney(collectedAmountStr);

        if (isNaN(collectedAmount) || collectedAmount < 0) return alert("مبلغ غير صحيح!");

        if(window.showLoader) window.showLoader();

        try {
            let updatedSchedule = [...prop.installmentsSchedule];
            const todayDateStr = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().split('T')[0];
            
            // تسجيل البيانات في جدول الشقة
            updatedSchedule[idx].paid = true;
            updatedSchedule[idx].paidDate = todayDateStr;
            updatedSchedule[idx].actualPaidAmount = collectedAmount; 
            updatedSchedule[idx].discountGiven = customDiscount; // حفظ الخصم المالي اللي حددته

            await updateDoc(doc(db, 'properties', propId), { installmentsSchedule: updatedSchedule });

            // تسجيل البيانات في كوليكشن المالية السريع
            const installmentDocId = `${propId}_inst_${instNum}`;
            await updateDoc(doc(db, 'installments', installmentDocId), {
                paid: true,
                paidDate: todayDateStr,
                amount: collectedAmount,
                discount: customDiscount
            });
            
            // كتابة تفاصيل الحركة المالية في كشف حساب الخزنة بالظبط زي ما كتبتها
            let noteText = `تحصيل قسط رقم ${instNum} للوحدة ${prop.code}`;
            if (customDiscount > 0) {
                noteText += ` (تم منح خصم تعجيل دفع يدوي بقيمة ${formatMoney(customDiscount)} ج)`;
            }

            await addDoc(collection(db, 'finance_transactions'), {
                type: 'income',
                amount: collectedAmount, 
                category: 'تحصيل قسط',
                note: noteText,
                date: todayDateStr,
                addedBy: window.currentAgentName,
                time: serverTimestamp()
            });

            if(window.addLog) window.addLog(`تم تحصيل قسط رقم ${instNum} للوحدة ${prop.code}`);
            
            alert(`✅ تم التحصيل بنجاح!\nالمبلغ في الخزنة: ${formatMoney(collectedAmount)} ج\nالخصم الممنوح: ${formatMoney(customDiscount)} ج`);
            
            window.openInstallmentsSheet(propId); 
            if(window.renderFinanceOverview) window.renderFinanceOverview();

        } catch (error) {
            alert("حدث خطأ مالي: " + error.message);
        } finally {
            if(window.hideLoader) window.hideLoader();
        }
    }
};

window.printReceipt = () => {
    alert('يتم الآن تجهيز الإيصال للطباعة...');
    if(window.printSection) window.printSection('installmentsSheetModal');
};
window.showArchivedCommissions = false;
window.toggleCommissionsArchive = () => {
    window.showArchivedCommissions = !window.showArchivedCommissions;
    window.renderFinanceCommissions();
};
// الدالة الجديدة اللي بتسحب العمولات من السيرفر فوراً بدون الحاجة للتقارير
window.renderFinanceCommissions = async () => {
    const tbody = document.getElementById('financeCommissionsTableBody');
    if(!tbody) return;
    
    tbody.innerHTML = `<tr><td colspan="9" class="p-8 text-center text-slate-500 font-bold bg-slate-50 rounded-xl">جاري سحب بيانات العمولات... ⏳</td></tr>`;

    try {
        const { collection, getDocs, query, where } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
        
        const q = query(collection(db, 'properties'), where('status', '==', 'تم البيع'));
        const snap = await getDocs(q);
        const soldItems = snap.docs.map(d => ({id: d.id, ...d.data()}));

        soldItems.sort((a, b) => new Date(b.statusDate || 0) - new Date(a.statusDate || 0));

        let pendingItems = [];
        let archivedItems = {}; 
        let totalPending = 0;

        soldItems.forEach(p => {
            // 💡 السطر ده بيمنع ظهور العمولات المحذوفة نهائياً
            if (p.commissionCanceled) return;

            let salesComm = Number(p.salesComm) || 0;
            let tlComm = Number(p.tlComm) || 0;
            let brokerComm = Number(p.brokerCommission) || 0;
            let totalComm = salesComm + tlComm + brokerComm;
            
            p.tempTotalComm = totalComm; 

            if(!(p.isCommPaid || p.isCommissionPaid)) {
                totalPending += totalComm;
                pendingItems.push(p);
            } else {
                let d = new Date(p.statusDate || 0);
                let monthKey = isNaN(d.getTime()) ? "أرشيف قديم" : `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`;
                if(!archivedItems[monthKey]) archivedItems[monthKey] = [];
                archivedItems[monthKey].push(p);
            }
        });

        const generateRow = (p) => {
            const srcMap = { 'personal': 'دايركت', 'company': 'شركة', 'indirect': 'بروكر' };
            let sourceText = srcMap[p.commissionSource] || 'غير محدد';
            let sourceBadge = `<span class="bg-purple-50 text-purple-700 px-2 py-0.5 rounded text-[9px] font-black border border-purple-200 block w-max mx-auto">${sourceText}</span>`;

            let partnersHtml = '';
            let totalPartnersComm = 0;
            if (p.partners && p.partners.length > 0) {
                partnersHtml = `<div class="flex flex-col gap-1 text-[10px] text-right bg-slate-50 p-1.5 rounded border border-slate-100 mt-1">`;
                p.partners.forEach(pt => {
                    let ptVal = Number(pt.value) || 0;
                    totalPartnersComm += ptVal;
                    let roleBadge = pt.role === 'Sourcer' ? '🎯 سورس:' : (pt.role === 'Closer' ? '🤝 كلوزر:' : '💼 شريك:');
                    partnersHtml += `<div class="flex justify-between items-center border-b border-slate-200 pb-0.5 mb-0.5 last:border-0 last:mb-0 last:pb-0">
                        <span class="text-slate-600 font-bold">${roleBadge} ${window.escapeHtml(pt.name)}</span>
                        <span class="text-indigo-700 font-black eng-num">${window.formatMoney(ptVal)} ج</span>
                    </div>`;
                });
                partnersHtml += `</div>`;
            }

            p.tempTotalComm = (Number(p.salesComm)||0) + (Number(p.tlComm)||0) + (Number(p.brokerCommission)||0) + totalPartnersComm;

            // 💡 هنا ضفنا زرار الحذف الأحمر بجانب زرار الاعتماد
            let actionBtn = (p.isCommPaid || p.isCommissionPaid) 
                ? `<span class="bg-green-100 text-green-700 px-2 py-1 rounded text-[9px] font-black">✔️ تم الصرف</span>`
                : `<div class="flex gap-1 justify-center">
                    <button onclick="window.markCommissionPaid(${window.escapeHtml(JSON.stringify(String((p.id) ?? '')))}, ${window.escapeHtml(JSON.stringify(String((p.code) ?? '')))}, ${p.tempTotalComm})" class="bg-amber-500 hover:bg-amber-600 text-white px-2 py-1 rounded text-[9px] font-black shadow-sm transition">اعتماد 💸</button>
                    <button onclick="window.cancelCommission(${window.escapeHtml(JSON.stringify(String((p.id) ?? '')))})" class="bg-red-500 hover:bg-red-600 text-white px-2 py-1 rounded text-[9px] font-black shadow-sm transition">حذف 🗑️</button>
                   </div>`;

            return `
            <tr class="border-b text-center text-xs hover:bg-slate-50 transition">
                <td class="p-3 font-bold text-navy">${window.escapeHtml(p.code)}</td>
                <td class="p-3">${sourceBadge}</td>
                <td class="p-3">${window.escapeHtml(p.salesName || '-')}<br><span class="text-[9px] text-slate-400">${window.escapeHtml(p.teamName || '')}</span></td>
                <td class="p-3">
                    <div class="eng-num text-emerald-700 font-bold mb-1">سيلز: ${window.formatMoney(Number(p.salesComm)||0)} ج</div>
                    <div class="eng-num text-indigo-700 font-bold mb-1">ليدر: ${window.formatMoney(Number(p.tlComm)||0)} ج</div>
                    ${p.brokerName ? `<div class="eng-num text-rose-700 font-bold">بروكر: ${window.formatMoney(Number(p.brokerCommission)||0)} ج</div>` : ''}
                    ${partnersHtml}
                </td>
                <td class="p-3 eng-num font-black text-slate-800">${window.formatMoney(p.tempTotalComm)} ج</td>
                <td class="p-3 eng-num text-[10px] text-slate-500">${p.statusDate || '-'}</td>
                <td class="p-3 no-print">${actionBtn}</td>
            </tr>`;
        };

        let htmlBuffer = '';

        if(!window.showArchivedCommissions) {
            if(pendingItems.length === 0) {
                htmlBuffer += `<tr><td colspan="9" class="p-8 text-center text-slate-500 font-bold bg-slate-50 rounded-xl">لا توجد عمولات معلقة حالياً.</td></tr>`;
            } else {
                pendingItems.forEach(p => { htmlBuffer += generateRow(p); });
            }
            
            htmlBuffer += `
            <tr class="no-print">
                <td colspan="9" class="p-5 text-center border-t border-dashed border-slate-300">
                    <button onclick="window.toggleCommissionsArchive()" class="bg-slate-800 hover:bg-slate-900 text-white px-5 py-2 rounded-xl text-xs font-black shadow-md transition">
                        📂 عرض أرشيف العمولات المصروفة
                    </button>
                </td>
            </tr>`;
        } 
        else {
            htmlBuffer += `
            <tr class="no-print bg-slate-50">
                <td colspan="9" class="p-4 text-center border-b border-slate-300">
                    <button onclick="window.toggleCommissionsArchive()" class="bg-blue-600 hover:bg-blue-700 text-white px-5 py-2 rounded-xl text-xs font-black shadow-md transition">
                        🔙 العودة للعمولات المعلقة
                    </button>
                </td>
            </tr>`;

            let monthsKeys = Object.keys(archivedItems).sort((a,b) => b.localeCompare(a)); 
            if(monthsKeys.length === 0) {
                htmlBuffer += `<tr><td colspan="9" class="p-8 text-center text-slate-500 font-bold bg-slate-50">لا توجد عمولات مصروفة في الأرشيف حتى الآن.</td></tr>`;
            } else {
                monthsKeys.forEach(m => {
                    htmlBuffer += `<tr class="bg-emerald-50"><td colspan="9" class="p-2.5 text-center text-xs font-black text-emerald-800 border-y border-emerald-200">🗓️ أرشيف شهر: ${m}</td></tr>`;
                    archivedItems[m].forEach(p => { htmlBuffer += generateRow(p); });
                });
            }
        }

        tbody.innerHTML = htmlBuffer;
        const pendingLabel = document.getElementById('finPendingCommissionsLabel');
        if(pendingLabel) pendingLabel.innerText = `إجمالي العمولات المعلقة: ${window.formatMoney(totalPending)} ج`;

    } catch (error) {
        console.error(error);
        tbody.innerHTML = `<tr><td colspan="9" class="p-4 text-center text-red-500 font-bold">حدث خطأ أثناء جلب العمولات.</td></tr>`;
    }
};

window.markCommissionPaid = async (propId, propCode, amount) => {
    if(!window.myPermissions.canManageCommissions) return alert('غير مصرح لك.');
    if(confirm(`هل تم تسليم العمولات الخاصة بوحدة ${propCode} بقيمة ${window.formatMoney(amount)} ج فعلياً؟`)) {
        if(window.showLoader) window.showLoader();
        try {
            const { doc, updateDoc } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
            await updateDoc(doc(db, 'properties', propId), { isCommPaid: true, isCommissionPaid: true });
            
            if(window.addLog) window.addLog(`تم صرف عمولات وحدة ${propCode}`);
            await window.renderFinanceCommissions();
            alert('✅ تم الاعتماد والصرف بنجاح! الوحدة انتقلت للأرشيف.');
        } catch (error) {
            alert("❌ حدث خطأ: " + error.message);
        } finally {
            if(window.hideLoader) window.hideLoader();
        }
    }
};

// 💡 الدالة الجديدة الخاصة بحذف وإلغاء العمولات الوهمية
window.cancelCommission = async (propId) => {
    if(!window.myPermissions.canManageCommissions) return alert('غير مصرح لك.');
    if(confirm('⚠️ هل أنت متأكد من إلغاء وحذف هذه العمولة نهائياً؟ (ستختفي من القوائم تماماً)')) {
        if(window.showLoader) window.showLoader();
        try {
            const { doc, updateDoc } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
            // بيسجلها في الداتابيز إنها اتلغت عشان متظهرش تاني
            await updateDoc(doc(db, 'properties', propId), { commissionCanceled: true });
            
            if(window.addLog) window.addLog(`تم حذف وإلغاء عمولة وحدة`);
            await window.renderFinanceCommissions();
        } catch (error) {
            alert("❌ حدث خطأ أثناء الحذف: " + error.message);
        } finally {
            if(window.hideLoader) window.hideLoader();
        }
    }
};

window.renderFinanceSettings = () => {
    const expList = document.getElementById('finSettingsExpList');
    const incList = document.getElementById('finSettingsIncList');
    if(!expList || !incList) return;

    expList.innerHTML = financeCategoriesStore.expenses.map((c, i) => `<span class="bg-slate-100 border border-slate-200 px-3 py-1.5 rounded-full text-[10px] font-bold text-slate-700 flex items-center gap-2">${c} ${window.myPermissions.canManageFinanceSettings ? `<button onclick="window.removeFinanceCategory('expenses', ${i})" class="text-red-500 hover:scale-110">×</button>`:''}</span>`).join('');
    incList.innerHTML = financeCategoriesStore.income.map((c, i) => `<span class="bg-slate-100 border border-slate-200 px-3 py-1.5 rounded-full text-[10px] font-bold text-slate-700 flex items-center gap-2">${c} ${window.myPermissions.canManageFinanceSettings ? `<button onclick="window.removeFinanceCategory('income', ${i})" class="text-red-500 hover:scale-110">×</button>`:''}</span>`).join('');
};

window.addFinanceCategory = async (type) => {
    if(!window.myPermissions.canManageFinanceSettings) return alert('غير مصرح لك بتعديل الإعدادات.');
    const inputId = type === 'expenses' ? 'newFinExpCat' : 'newFinIncCat';
    const val = document.getElementById(inputId).value.trim();
    if(!val) return;

    let updatedStore = { ...financeCategoriesStore };
    if(!updatedStore[type].includes(val)) {
        updatedStore[type].push(val);
        await setDoc(doc(db, 'settings', 'financeConfig'), updatedStore);
        document.getElementById(inputId).value = '';
        if(window.addLog) window.addLog(`تم إضافة بند مالي جديد: ${val}`);
    }
};

window.removeFinanceCategory = async (type, index) => {
    if(!window.myPermissions.canManageFinanceSettings) return;
    if(confirm('حذف هذا البند؟')) {
        let updatedStore = { ...financeCategoriesStore };
        updatedStore[type].splice(index, 1);
        await setDoc(doc(db, 'settings', 'financeConfig'), updatedStore);
    }
};

window.renderContractsTab = () => {
    const tbody = document.getElementById('contractsTableBody');
    if(!tbody) return;
    let htmlBuffer = '';
    
    const soldOrReserved = dataStore.filter(p => p.status === 'تم البيع' || p.status === 'تم الحجز');
    soldOrReserved.sort((a, b) => new Date(b.statusDate || 0) - new Date(a.statusDate || 0));

    let isTLFilter = window.myPermissions.isTeamLeader && currentUserRole !== 'admin';
    let myTeamMembers = window.allUsersData ? window.allUsersData.filter(u => u.teamId === window.currentUserTeamId).map(u => u.name) : [];

    soldOrReserved.forEach(p => {
        if (isTLFilter) {
            if (p.teamName && p.teamName !== window.currentUserTeamName) return;
            if (!p.teamName && p.salesName && !myTeamMembers.includes(p.salesName)) return;
        }

        let hasSchedule = p.installmentsSchedule && p.installmentsSchedule.length > 0;
        let actionBtn = hasSchedule 
            ? `<button onclick="window.openContractGenerator(${window.escapeHtml(JSON.stringify(String((p.id) ?? '')))})" class="bg-blue-50 text-blue-700 px-4 py-2 rounded-xl text-[10px] font-black shadow-sm transition border border-blue-200 hover:bg-blue-100 w-full">عرض وتعديل الجدول 📋</button>`
            : `<button onclick="window.openContractGenerator(${window.escapeHtml(JSON.stringify(String((p.id) ?? '')))})" class="bg-indigo-600 text-white px-4 py-2 rounded-xl text-[10px] font-black shadow-sm transition hover:bg-indigo-700 w-full">إنشاء جدول أقساط ⏳</button>`;

        {
            const _m = Number(p.maintenancePrice) || 0, _g = Number(p.garagePrice) || 0;
            const _canExtras = window.currentUserRole === 'admin' || !!(window.myPermissions && window.myPermissions.canConfirmUnitExtras);
            if (_canExtras && p.status === 'تم البيع' && (_m + _g) > 0 && !p.extrasMerged && !hasSchedule) {
                actionBtn += `<button onclick="window.confirmUnitExtras(${window.escapeHtml(JSON.stringify(String((p.id) ?? '')))})" class="bg-amber-50 text-amber-800 px-4 py-1.5 rounded-xl text-[10px] font-black border border-amber-200 hover:bg-amber-100 w-full mt-1">ضم الصيانة والجراج للسعر</button>`;
            } else if (p.extrasMerged) {
                actionBtn += `<div class="text-[9px] text-emerald-700 font-black mt-1">تم ضم الصيانة والجراج</div>`;
            }
        }
        let statClass = p.status === 'تم البيع' ? 'bg-green-100 text-green-700 border-green-200' : 'bg-amber-100 text-amber-700 border-amber-200';

        htmlBuffer += `
        <tr class="border-b border-slate-100 text-center text-xs hover:bg-slate-50 transition-colors">
            <td class="p-4 font-black text-navy text-sm">${window.escapeHtml(p.code)}</td>
            <td class="p-4 font-bold text-slate-700">${window.escapeHtml(p.buyerName || '-')}<br><span class="eng-num text-[10px] text-slate-400 font-normal">${window.escapeHtml(p.buyerPhone || '-')}</span></td>
            <td class="p-4"><span class="px-3 py-1.5 rounded-lg text-[10px] font-black block w-max mx-auto border ${statClass}">${p.status}</span></td>
            <td class="p-4 eng-num font-black text-emerald-700 text-sm">${formatMoney(p.price)} ج</td>
            <td class="p-4 eng-num text-[10px] text-slate-500 font-bold">${p.statusDate || '-'}</td>
            <td class="p-4 no-print w-40">${actionBtn}</td>
        </tr>`;
    });
    tbody.innerHTML = htmlBuffer;
};

// زرار تأكيد ضم الصيانة والجراج لسعر الوحدة: بيحفظ إجمالي جديد على الوحدة فقط. سعر البيع الأساسي (أساس العمولة) ما بيتغيرش
window.confirmUnitExtras = async (propId) => {
    if (!(window.currentUserRole === 'admin' || (window.myPermissions && window.myPermissions.canConfirmUnitExtras))) return alert('ليس لديك صلاحية.');
    const prop = (window.dataStore || []).find(p => p.id === propId) || dataStore.find(p => p.id === propId);
    if (!prop) return alert('لم يتم العثور على بيانات الوحدة.');
    if (prop.extrasMerged) return alert('اتضمت قبل كده.');
    if (Array.isArray(prop.installmentsSchedule) && prop.installmentsSchedule.length > 0) return alert('الوحدة دي ليها جدول أقساط بالفعل. عدّل الجدول من شاشته.');
    const m = Number(prop.maintenancePrice) || 0, g = Number(prop.garagePrice) || 0;
    const base = Number(prop.priceAtSale) || Number(prop.price) || 0;
    if (m + g <= 0) return alert('مفيش صيانة أو جراج على الوحدة دي.');
    const total = base + m + g;
    if (!confirm('الوحدة ' + prop.code + '\nسعر البيع: ' + formatMoney(base) + '\nصيانة: ' + formatMoney(m) + '\nجراج: ' + formatMoney(g) + '\nالإجمالي الجديد: ' + formatMoney(total) + '\n\nالعمولة هتفضل على سعر البيع بس. تأكيد الضم؟')) return;
    try {
        const { doc, updateDoc } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
        await updateDoc(doc(db, 'properties', propId), { extrasMerged: true, totalPriceWithExtras: total, extrasMaint: m, extrasGarage: g, extrasMergedBy: window.currentAgentName || '', extrasMergedAt: new Date().toISOString() });
        Object.assign(prop, { extrasMerged: true, totalPriceWithExtras: total, extrasMaint: m, extrasGarage: g });
        if (window.addLog) window.addLog('ضم الصيانة والجراج لسعر الوحدة ' + prop.code + ' (إجمالي ' + total + ')');
        alert('تم. الإجمالي الجديد ' + formatMoney(total) + '. افتح "إنشاء جدول أقساط" وهيتحسب عليه.');
        if (window.renderContractsTab) window.renderContractsTab();
    } catch (e) { alert('حصل خطأ ولم يتم حفظ حاجة.'); }
};

window.openContractGenerator = (propId) => {
    const prop = (window.dataStore || []).find(p => p.id === propId) || dataStore.find(p => p.id === propId);
    if(!prop) return alert('لم يتم العثور على بيانات الوحدة.');

    window.currentContractPropId = propId;
    if(document.getElementById('cg_code')) document.getElementById('cg_code').innerText = prop.code;
    if(document.getElementById('cg_buyer')) document.getElementById('cg_buyer').innerText = prop.buyerName || 'غير مسجل';
    // السعر الإجمالي للتقسيط = سعر البيع + الصيانة + الجراج (العمولة تفضل على سعر البيع الأساسي بس)
    const _baseP = Number(prop.priceAtSale) || Number(prop.price) || 0;
    const _hasSched = Array.isArray(prop.installmentsSchedule) && prop.installmentsSchedule.length > 0;
    // يتغير فقط لو المسؤول أكد ضم الصيانة والجراج للوحدة دي (زرار "ضم الصيانة والجراج")
    const _confirmedTotal = Number(prop.totalPriceWithExtras) || 0;
    const _totalP = _hasSched ? (Number(prop.price) || 0) : ((prop.extrasMerged && _confirmedTotal > 0) ? _confirmedTotal : _baseP);
    if(document.getElementById('cg_total')) {
        document.getElementById('cg_total').value = formatMoney(_totalP);
        document.getElementById('cg_total').title = (!_hasSched && prop.extrasMerged && _confirmedTotal > 0) ? ('سعر البيع ' + formatMoney(_baseP) + ' + صيانة ' + formatMoney(prop.extrasMaint || 0) + ' + جراج ' + formatMoney(prop.extrasGarage || 0)) : '';
    }
    if(document.getElementById('cg_down')) document.getElementById('cg_down').value = formatMoney(prop.downPaymentReceived || 0);

    let remaining = _totalP - (Number(prop.downPaymentReceived) || 0);
    if(document.getElementById('cg_rem')) document.getElementById('cg_rem').value = formatMoney(remaining);

    if(prop.installmentsSchedule && prop.installmentsSchedule.length > 0) {
        window.renderExistingSchedule(prop.installmentsSchedule);
        if(document.getElementById('cg_months')) document.getElementById('cg_months').value = prop.installmentsSchedule.length;
        if(document.getElementById('cg_monthly')) document.getElementById('cg_monthly').value = formatMoney(prop.installmentsSchedule[0].amount);
        if(document.getElementById('cg_start_date')) document.getElementById('cg_start_date').value = prop.installmentsSchedule[0].date;
    } else {
        if(document.getElementById('cg_schedule_table')) document.getElementById('cg_schedule_table').innerHTML = `<tr><td colspan="4" class="text-center text-xs text-slate-400 py-6 italic">لم يتم إنشاء جدول أقساط بعد. املأ البيانات واضغط "معاينة الجدول"</td></tr>`;
    }

    // ⚠️ تنبيه لو الوحدة محجوزة: أي جدول يتسجل على حجز (مش بيع مؤكد) هيظهر كمطالبات ومتأخرات في سجل الأقساط وكشف العميل قبل البيع الفعلي
    const cgBody = document.querySelector('#contractGeneratorModal .flex-1.overflow-y-auto');
    if (cgBody) {
        let warn = document.getElementById('cg_reserved_warn');
        if (prop.status === 'تم الحجز') {
            if (!warn) {
                warn = document.createElement('div');
                warn.id = 'cg_reserved_warn';
                cgBody.prepend(warn);
            }
            warn.className = 'bg-amber-50 border border-amber-300 text-amber-800 rounded-xl p-3 text-[11px] font-black no-print';
            warn.innerHTML = '⚠️ تنبيه: الوحدة دي لسه محجوزة ومش متعاقد عليها. أي جدول يتسجل هنا هيظهر كمطالبات ومتأخرات في سجل الأقساط وكشف حساب العميل قبل البيع الفعلي. الأفضل إنشاء الجدول بعد تأكيد البيع.';
        } else if (warn) warn.remove();
    }

    // 💡 تعلية الطبقة عشان تفتح فوق شاشة التعاقدات
    const cgModal = document.getElementById('contractGeneratorModal');
    if (cgModal) {
        cgModal.style.zIndex = '106000';
        cgModal.style.display = 'flex';
    }
};

// 1. دالة ذكية لإضافة صف دفعة استثنائية (سنوية / استلام) في الخانة الجديدة
window.addSmartBulkInputRow = () => {
    const container = document.getElementById('cg_bulk_inputs_list');
    if (!container) return;
    
    const row = document.createElement('div');
    row.className = "flex gap-2 items-center bg-white p-2 rounded-xl border border-amber-200 shadow-sm raw-bulk-row modal-animate";
    row.innerHTML = `
        <span class="text-[10px] font-black text-amber-800">💰 دفعة خاصة:</span>
        <input type="number" placeholder="المبلغ" class="bulk-amount border border-slate-300 p-1.5 rounded-lg w-28 text-center eng-num font-black outline-none focus:border-amber-500">
        <input type="date" class="bulk-date border border-slate-300 p-1.5 rounded-lg flex-1 text-center eng-num font-bold outline-none focus:border-amber-500">
        <button type="button" onclick="this.parentElement.remove()" class="text-red-500 font-bold px-2 text-sm">✕</button>
    `;
    container.appendChild(row);
};

// المحرك الحسابي الذكي لدمج وجدولة الأقساط وترتيبها أوتوماتيكياً
// المحرك الحسابي الذكي لدمج وجدولة الأقساط وترتيبها أوتوماتيكياً
// طرق الجدولة: (1) عدد الشهور الكلي + التكرار (1 شهري، 3 ربع سنوي) والمتبقي يتقسم بالتساوي وآخر قسط يمتص فرق التقريب.
// (2) عدد الأقساط + مبلغ القسط الواحد (مع أي تكرار): كل قسط بالمبلغ المكتوب وآخر قسط يكمل المتبقي بالظبط.
// (3) دفعات مخصصة بتواريخها فقط (خانة الدفعات الاستثنائية بدون عدد شهور)، مع ضبط آخر دفعة على المتبقي.
window.previewInstallmentSchedule = () => {
    // دالة محلية لضمان قراءة الأرقام بدون أي أخطاء
    const parseMoney = (val) => {
        if (!val) return 0;
        return parseFloat(val.toString().replace(/,/g, '')) || 0;
    };
    const round2 = (x) => Math.round(x * 100) / 100;

    let total = parseMoney(document.getElementById('cg_total')?.value);
    let down = parseMoney(document.getElementById('cg_down')?.value);
    let months = parseInt(document.getElementById('cg_months')?.value) || 0;
    // كرر كل كام شهر: 1 = شهري (الافتراضي)، 3 = ربع سنوي. عدد الأقساط = الشهور الكلية ÷ الفترة (لأعلى)
    const everyN = Math.max(1, parseInt(document.getElementById('cg_every')?.value) || 1);
    // وضع "عدد أقساط + مبلغ قسط ثابت" (يشتغل مع أي تكرار: شهري أو ربع سنوي)
    const instCountFixed = parseInt(document.getElementById('cg_inst_count')?.value) || 0;
    const instAmountFixed = parseMoney(document.getElementById('cg_inst_amount')?.value);
    const instCount = months > 0 ? Math.ceil(months / everyN) : 0;
    let startDate = document.getElementById('cg_start_date')?.value;

    // سحب الدفعات الخاصة (الاستلام أو السنوية أو أي دفعة بتاريخ محدد)
    let exceptionPayments = [];
    let totalExceptionsAmount = 0;
    const bulkRows = document.querySelectorAll('.raw-bulk-row');
    bulkRows.forEach(row => {
        let amt = parseFloat(row.querySelector('.bulk-amount').value) || 0;
        let dt = row.querySelector('.bulk-date').value;
        if (amt > 0 && dt) {
            totalExceptionsAmount += amt;
            exceptionPayments.push({ date: dt, amount: amt, isException: true });
        }
    });
    totalExceptionsAmount = round2(totalExceptionsAmount);

    // حساب المتبقي من الفلوس للأقساط الدورية العادية
    let remainingForMonthly = round2(total - down - totalExceptionsAmount);
    if (remainingForMonthly < 0) {
        return alert(`خطأ حسابي: إجمالي المقدم والدفعات الخاصة (${window.formatMoney(down + totalExceptionsAmount)} ج) أكبر من ثمن الوحدة الكلي (${window.formatMoney(total)} ج)!`);
    }

    const useFixedAmount = instCountFixed > 0 && instAmountFixed > 0;
    const useMonths = !useFixedAmount && months > 0;

    if ((useFixedAmount || useMonths) && !startDate) return alert('عذراً، يجب اختيار "تاريخ استحقاق أول قسط" من النتيجة.');
    if (!useFixedAmount && !useMonths && exceptionPayments.length === 0) {
        return alert('اكتب "عدد الشهور الكلي"، أو "عدد الأقساط" مع "مبلغ القسط الواحد"، أو أضف دفعات مخصصة بتواريخها من خانة الدفعات الاستثنائية.');
    }

    // وضع الدفعات المخصصة فقط: لو الدفعات المحددة لا تغطي المتبقي، نسأل نضيف الفرق على آخر دفعة حتى يساوي الإجمالي المتبقي بالظبط
    if (!useFixedAmount && !useMonths && remainingForMonthly > 0) {
        if (!confirm(`إجمالي الدفعات المحددة (${window.formatMoney(totalExceptionsAmount)} ج) أقل من المتبقي بعد المقدم (${window.formatMoney(round2(total - down))} ج).\nهل أضيف الفرق (${window.formatMoney(remainingForMonthly)} ج) على آخر دفعة؟`)) return;
        exceptionPayments[exceptionPayments.length - 1].amount = round2(exceptionPayments[exceptionPayments.length - 1].amount + remainingForMonthly);
        totalExceptionsAmount = round2(totalExceptionsAmount + remainingForMonthly);
        remainingForMonthly = 0;
    }

    // توليد الأقساط الدورية: التاريخ بيراعي آخر الشهر (31 ثم 28/30)، وفرق التقريب يتحط على آخر قسط، ولا يتعمل قسط بصفر
    let regularPayments = [];
    let monthlyAmount = 0;
    if (remainingForMonthly > 0 && (useFixedAmount || useMonths)) {
        const dateObj = new Date(startDate);
        const sY = dateObj.getUTCFullYear(), sM = dateObj.getUTCMonth(), sD = dateObj.getUTCDate();
        const count = useFixedAmount ? instCountFixed : instCount;
        const basePart = useFixedAmount ? round2(instAmountFixed) : Math.round(remainingForMonthly / count);
        monthlyAmount = basePart;
        let accSum = 0;
        for (let i = 0; i < count; i++) {
            const lastDay = new Date(Date.UTC(sY, sM + i * everyN + 1, 0)).getUTCDate();
            const dd = new Date(Date.UTC(sY, sM + i * everyN, Math.min(sD, lastDay)));
            const formattedDate = dd.toISOString().split('T')[0];
            const amt = (i === count - 1) ? round2(remainingForMonthly - accSum) : basePart;
            if (amt <= 0) return alert(`عدد الأقساط (${count}) بمبلغ ${window.formatMoney(basePart)} ج يغطي المتبقي أو يزيد عنه. قلل عدد الأقساط أو مبلغ القسط.`);
            accSum = round2(accSum + amt);
            regularPayments.push({ date: formattedDate, amount: amt, isException: false });
        }
    }

    // دمج الجدول العادي مع الدفعات الاستثنائية وترتيبهم بالتواريخ
    let honestyList = [...exceptionPayments, ...regularPayments];
    honestyList.sort((a, b) => new Date(a.date) - new Date(b.date));

    let html = '';
    window.tempInstallmentsSchedule = [];

    // رسم الجدول
    honestyList.forEach((item, idx) => {
        let num = idx + 1;
        let typeLabel = item.isException 
            ? `<span class="bg-amber-100 text-amber-700 px-2 py-0.5 rounded text-[9px] font-black border border-amber-200">💥 دفعة خاصة</span>` 
            : `<span class="bg-indigo-100 text-indigo-700 px-2 py-0.5 rounded text-[9px] font-black border border-indigo-200">📅 قسط دوري</span>`;
        
        let rowBg = item.isException ? 'bg-amber-50/50' : '';

        // الداتا اللي هتتحفظ في السيرفر
        window.tempInstallmentsSchedule.push({
            num: num, date: item.date, amount: item.amount, paid: false, paidDate: ''
        });

        html += `<tr class="border-b text-center text-[10px] ${rowBg}">
            <td class="p-3 font-black text-slate-400">${num}</td>
            <td class="p-3 eng-num font-bold text-navy">${item.date}</td>
            <td class="p-3 eng-num font-black text-indigo-700">
                <input type="number" value="${item.amount}" class="inst-amount bg-transparent w-full text-center outline-none font-black" readonly>
            </td>
            <td class="p-3">${typeLabel}</td>
        </tr>`;
    });

    if (document.getElementById('cg_schedule_table')) {
        document.getElementById('cg_schedule_table').innerHTML = html;
    }
    
    // تحديث رقم المتبقي في الشاشة فوق
    const remInput = document.getElementById('cg_rem');
    if (remInput) remInput.value = window.formatMoney(remainingForMonthly);

    const schedTotal = round2(exceptionPayments.reduce((sum, x) => sum + x.amount, 0) + regularPayments.reduce((sum, x) => sum + x.amount, 0));
    alert(`تمت الجدولة بنجاح!\n- عدد البنود: ${honestyList.length}\n- إجمالي الجدول: ${window.formatMoney(schedTotal)} ج (يساوي المتبقي بعد المقدم)`);
};
// إضافة صف جديد يدوياً للدفعات
window.addCustomInstallmentRow = () => {
    const table = document.getElementById('cg_schedule_table');
    const newRow = document.createElement('tr');
    newRow.className = "border-b text-center text-[10px] inst-row bg-emerald-50";
    newRow.innerHTML = `
        <td class="p-2 font-black text-slate-500 inst-num-label"></td>
        <td class="p-2"><input type="date" class="inst-date border border-emerald-300 p-1.5 rounded-lg w-full text-center eng-num font-bold outline-none focus:border-emerald-500"></td>
        <td class="p-2"><input type="number" placeholder="مبلغ الدفعة" class="inst-amount border border-emerald-300 p-1.5 rounded-lg w-full text-center eng-num font-black text-emerald-700 outline-none focus:border-emerald-500"></td>
        <td class="p-2"><button onclick="this.closest('tr').remove(); window.reindexInstallments();" class="text-red-500 hover:text-red-700 transition bg-red-100 px-2 py-1 rounded">حذف 🗑️</button></td>
    `;
    // إدراج الصف قبل زرار الإضافة
    table.insertBefore(newRow, table.lastElementChild);
    window.reindexInstallments();
};

// إعادة ترقيم الأقساط بعد الحذف أو الإضافة
window.reindexInstallments = () => {
    document.querySelectorAll('.inst-row').forEach((row, idx) => {
        row.querySelector('.inst-num-label').innerText = idx + 1;
    });
};

window.renderExistingSchedule = (schedule) => {
    window.tempInstallmentsSchedule = [...schedule]; // 💡 إضافة هذا السطر لحفظ الداتا في الذاكرة
    let html = '';
    schedule.forEach(inst => {
        let statBadge = inst.paid 
            ? `<span class="bg-green-100 text-green-700 px-2 py-0.5 rounded text-[8px] font-bold">تم الدفع ✔️</span>` 
            : `<span class="bg-amber-100 text-amber-700 px-2 py-0.5 rounded text-[8px] font-bold">انتظار الدفع</span>`;
        
        html += `<tr class="border-b text-center text-[10px]">
            <td class="p-2 font-black text-slate-500">${inst.num}</td>
            <td class="p-2 eng-num font-bold text-navy">${inst.date}</td>
            <td class="p-2 eng-num font-black text-indigo-700">${formatMoney(inst.amount)} ج</td>
            <td class="p-2">${statBadge}</td>
        </tr>`;
    });
    if(document.getElementById('cg_schedule_table')) document.getElementById('cg_schedule_table').innerHTML = html;
};

window.saveInstallmentSchedule = async () => {
    if(!window.myPermissions.canManageContracts) return;
    
    // 💡 الاعتماد على المصفوفة الذكية من الذاكرة، مع قراءة الصفوف اليدوية (دفعات مضافة بتاريخ ومبلغ محدد) من الشاشة
    let finalSchedule = window.tempInstallmentsSchedule || [];

    const cgTable = document.getElementById('cg_schedule_table');
    if (cgTable && cgTable.querySelector('.inst-row')) {
        const parseM = (v) => parseFloat(String(v || '').replace(/,/g, '')) || 0;
        const rebuilt = [];
        cgTable.querySelectorAll('tr').forEach((tr) => {
            const dateInp = tr.querySelector('.inst-date');
            const amtInp = tr.querySelector('.inst-amount');
            let d = '', a = 0;
            if (dateInp || amtInp) {
                d = dateInp ? dateInp.value : (tr.cells[1] ? tr.cells[1].innerText.trim() : '');
                a = amtInp ? (Number(amtInp.value) || 0) : 0;
            } else if (tr.cells.length >= 3 && tr.cells[0] && tr.cells[0].innerText.trim() !== '') {
                d = tr.cells[1].innerText.trim();
                a = parseM(tr.cells[2].innerText);
            }
            if (!d || !(a > 0)) return;
            const old = finalSchedule.find(x => x.date === d && Number(x.amount) === a);
            rebuilt.push(old ? { ...old } : { date: d, amount: a, paid: false, paidDate: '' });
        });
        rebuilt.sort((a, b) => new Date(a.date) - new Date(b.date));
        rebuilt.forEach((x, i) => { x.num = i + 1; });
        finalSchedule = rebuilt;
    }

    if(finalSchedule.length === 0) return alert('لا يوجد أي أقساط في الجدول للحفظ! الرجاء الضغط على "احسب وجدول الأقساط ذكياً" أولاً.');

    // تحقق: إجمالي الجدول يساوي المتبقي بعد المقدم (آخر قسط دايماً مضبوط على الفرق)
    const parseM2 = (v) => parseFloat(String(v || '').replace(/,/g, '')) || 0;
    const cgTotal = parseM2(document.getElementById('cg_total')?.value);
    const cgDown = parseM2(document.getElementById('cg_down')?.value);
    const targetRem = Math.round((cgTotal - cgDown) * 100) / 100;
    const schedSum = Math.round(finalSchedule.reduce((sum, x) => sum + (Number(x.amount) || 0), 0) * 100) / 100;
    if (Math.abs(schedSum - targetRem) > 0.01) {
        if (!confirm(`تنبيه: إجمالي الأقساط (${formatMoney(schedSum)} ج) لا يساوي المتبقي بعد المقدم (${formatMoney(targetRem)} ج).\nحفظ الجدول كما هو؟`)) return;
    }

    const uCode = document.getElementById('cg_code').innerText;
    const bName = document.getElementById('cg_buyer').innerText;

    if(window.currentContractPropId && confirm('حفظ جدول الأقساط النهائي للعميل؟')) {
        if(window.showLoader) window.showLoader();
        try {
            const { doc, updateDoc, writeBatch } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");

            // 1. الحفظ في بيانات الوحدة (عشان تظهر في العقد)
            await updateDoc(doc(db, 'properties', window.currentContractPropId), {
                installmentsSchedule: finalSchedule
            });

            // 2. الحفظ في الخزنة المالية (عشان المتابعة والتحصيلات)
            const batch = writeBatch(db);
            finalSchedule.forEach((inst) => {
                const installmentDocId = `${window.currentContractPropId}_inst_${inst.num}`;
                batch.set(doc(db, 'installments', installmentDocId), {
                    propId: window.currentContractPropId, unitCode: uCode, buyerName: bName, buyerPhone: document.getElementById('buyerPhone')?.value || '', installmentNum: inst.num, date: inst.date, amount: inst.amount, paid: false, paidDate: ''
                });
            });
            
            await batch.commit();

            if(window.addLog) window.addLog(`تم برمجة وجدولة أقساط الوحدة ${uCode}`);
            alert('تم حفظ الجدول المخصص بنجاح! 🎉');
            if(document.getElementById('contractGeneratorModal')) document.getElementById('contractGeneratorModal').style.display = 'none';
            
            // تصفير الذاكرة بعد الحفظ لضمان عدم ترحيل البيانات لوحدة أخرى
            window.tempInstallmentsSchedule = []; 
            
        } catch (error) {
            alert("حدث خطأ أثناء حفظ الجدول المالي: " + error.message);
        } finally {
            if(window.hideLoader) window.hideLoader();
        }
    }
};

window.renderAnalyticsTab = () => {
    const tbody = document.getElementById('analyticsTableBody');
    if(!tbody) return;
    let htmlBuffer = '';

    let agentStats = {};
    
    dataStore.forEach(p => {
        if(p.status === 'تم البيع' && p.salesName) {
            let names = p.salesName.split(/[\s]*[\+\/،,][\s]*|[\s]+و[\s]+/).map(n => n.trim()).filter(n => n.length > 0);
            let unitVal = Number(p.price) || 0;

            names.forEach((n, idx) => {
                if(!agentStats[n]) agentStats[n] = { sales: 0, val: 0, linksSent: 0 };
                
                let sharePct = 100;
                if(names.length === 2) {
                    sharePct = idx === 0 ? (p.sharedFirstPct !== undefined ? parseFloat(p.sharedFirstPct) : 50) : (100 - (p.sharedFirstPct !== undefined ? parseFloat(p.sharedFirstPct) : 50));
                } else if(names.length > 2) {
                    sharePct = 100 / names.length;
                }
                
                agentStats[n].sales += 1;
                agentStats[n].val += unitVal * (sharePct/100);
            });
        }
    });

    /* عداد العروض من مستند الموظف (linkStats.<yyyy-mm>) — قراءة واحدة من البيانات المحمّلة
       أصلًا، بدل مجموعة agent_activity اللي الـ shim بيرجعها فاضية عمدًا (كانت دايمًا 0). */
    (function () {
        const now = new Date();
        const monthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
        (window.allUsersData || []).forEach(u => {
            const val = Number((u.linkStats && u.linkStats[monthKey]) || 0);
            const n = String(u.name || '').trim();
            if (!n || !val) return;
            if (!agentStats[n]) agentStats[n] = { sales: 0, val: 0, linksSent: 0 };
            agentStats[n].linksSent = val;
        });
    })();

    let isTLFilter = window.myPermissions.isTeamLeader && currentUserRole !== 'admin';
    let myTeamMembers = window.allUsersData ? window.allUsersData.filter(u => u.teamId === window.currentUserTeamId).map(u => u.name) : [];

    let sortedAgents = Object.keys(agentStats).map(k => ({name: k, ...agentStats[k]})).filter(a => {
        if(isTLFilter) return myTeamMembers.includes(a.name);
        return true;
    }).sort((a,b) => b.val - a.val);

    sortedAgents.forEach(a => {
        let conversion = a.linksSent > 0 ? ((a.sales / a.linksSent) * 100).toFixed(1) : 0;
        htmlBuffer += `
        <tr class="border-b text-center text-xs hover:bg-slate-50 transition">
            <td class="p-3 font-bold text-navy">${window.escapeHtml(a.name)}</td>
            <td class="p-3 eng-num font-black text-indigo-600">${a.linksSent} 🔗</td>
            <td class="p-3 eng-num font-black text-green-600">${a.sales}</td>
            <td class="p-3 eng-num font-black text-slate-800">${formatMoney(a.val)} ج</td>
            <td class="p-3 eng-num font-bold text-amber-600">${conversion}%</td>
        </tr>`;
    });
    tbody.innerHTML = htmlBuffer;
};

window.renderCustomersTab = () => {
    const tbody = document.getElementById('customersTableBody');
    if(!tbody) return;
    let htmlBuffer = '';

    let custMap = {};
    dataStore.forEach(p => {
        if((p.status === 'تم البيع' || p.status === 'تم الحجز') && p.buyerName && p.buyerPhone) {
            let phone = p.buyerPhone.trim();
            if(!custMap[phone]) {
                custMap[phone] = { name: p.buyerName, units: [], totalVal: 0 };
            }
            custMap[phone].units.push(p.code);
            custMap[phone].totalVal += (Number(p.price) || 0);
        }
    });

    let sortedCust = Object.keys(custMap).map(k => ({phone: k, ...custMap[k]})).sort((a,b) => b.totalVal - a.totalVal);

    sortedCust.forEach(c => {
        htmlBuffer += `
        <tr class="border-b text-center text-xs hover:bg-slate-50 transition">
            <td class="p-3 font-bold text-navy">${window.escapeHtml(c.name)}</td>
            <td class="p-3 eng-num font-black text-slate-600">${window.escapeHtml(c.phone)}</td>
            <td class="p-3 font-bold text-indigo-700">${window.escapeHtml(c.units.join(' , '))}</td>
            <td class="p-3 eng-num font-black text-emerald-600">${formatMoney(c.totalVal)} ج</td>
        </tr>`;
    });
    tbody.innerHTML = htmlBuffer;
};
