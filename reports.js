// reports.js
import { db } from './firebase-config.js';
import { doc, setDoc } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";

import('./commission_effective.js').catch(() => {});
const unformatMoney = window.unformatMoney;
const formatMoney = window.formatMoney;
const cleanToEngNum = window.cleanToEngNum;
const addLog = window.addLog;

// تأمين المتغيرات العامة عشان مفيش حاجة تضرب
window.selectedArchiveYear = window.selectedArchiveYear || "current";
window.selectedMonthsForReport = window.selectedMonthsForReport || [];

window.populateMonthFilters = () => {
    const addMonthBtn = document.querySelector('button[onclick="window.addPreviousMonthManual()"]');
    if (addMonthBtn) addMonthBtn.style.display = (window.currentUserRole === 'admin') ? 'inline-block' : 'none';

    const filterContainer = document.getElementById('monthsCheckboxesContainer');
    const archiveSelect = document.getElementById('archiveYearSelect');
    if(!filterContainer || !archiveSelect) return;
    
    const now = new Date();
    const currentYear = now.getFullYear();
    const currentMonthStr = `${currentYear}-${String(now.getMonth() + 1).padStart(2, '0')}`;

    let allMonths = new Set();
    let yearsSet = new Set();

    (window.dataStore || []).forEach(p => { 
        let rawDate = p.statusDate || p.date || p.saleDate || '';
        if(rawDate.length >= 7) {
            const monthOnly = rawDate.substring(0, 7);
            allMonths.add(monthOnly);
            
            const fileYear = monthOnly.split('-')[0];
            if(parseInt(fileYear) < currentYear) yearsSet.add(fileYear);
        }
    });

    let selectHtml = `<option value="current">السنة الحالية (${currentYear})</option>`;
    Array.from(yearsSet).sort().reverse().forEach(y => {
        selectHtml += `<option value="${y}">أرشيف سنة ${y} 📁</option>`;
    });
    archiveSelect.innerHTML = selectHtml;
    archiveSelect.value = window.selectedArchiveYear;

    if (window.selectedArchiveYear === "current") {
        if(document.getElementById('checkboxesWrapper')) document.getElementById('checkboxesWrapper').classList.remove('hidden');
        let currentYearMonths = Array.from(allMonths).filter(m => m.startsWith(`${currentYear}-`));
        if(!currentYearMonths.includes(currentMonthStr)) currentYearMonths.push(currentMonthStr);
        currentYearMonths.sort().reverse();

        if(window.selectedMonthsForReport.length === 0) window.selectedMonthsForReport = [currentMonthStr];

        filterContainer.innerHTML = currentYearMonths.map(m => {
            const isChecked = window.selectedMonthsForReport.includes(m) ? 'checked' : '';
            return `<label class="flex items-center gap-1 bg-white border px-2 py-0.5 rounded-lg cursor-pointer hover:bg-slate-50 text-[11px] font-bold eng-num shadow-sm">
                <input type="checkbox" value="${m}" ${isChecked} onchange="window.handleMonthCheckboxChange(this)" class="rounded text-navy focus:ring-navy w-3 h-3">
                ${m}
            </label>`;
        }).join('');
    } else {
        if(document.getElementById('checkboxesWrapper')) document.getElementById('checkboxesWrapper').classList.add('hidden');
    }
};

window.handleArchiveYearChange = (select) => {
    window.selectedArchiveYear = select.value;
    window.selectedMonthsForReport = []; 
    window.populateMonthFilters();
    if(window.updateReportData) window.updateReportData();
};

window.handleMonthCheckboxChange = (checkbox) => {
    if(checkbox.checked) {
        if(!window.selectedMonthsForReport.includes(checkbox.value)) window.selectedMonthsForReport.push(checkbox.value);
    } else {
        window.selectedMonthsForReport = window.selectedMonthsForReport.filter(m => m !== checkbox.value);
    }
    if(window.updateReportData) window.updateReportData();
    if(checkbox.checked && window.revalidateReportMonths && window.selectedArchiveYear === 'current') {
        window.revalidateReportMonths([checkbox.value]);
    }
};

window.currentPendingSharedItem = null;

window.openSharedPctModalFromReport = (id, code, salesName, price) => {
    let names = salesName.split(/[\s]*[\+\/،,][\s]*|[\s]+و[\s]+/).map(n => n.trim()).filter(n => n.length > 0);
    if (names.length !== 2) return;

    const item = (window.dataStore || []).find(p => p.id === id);
    let currentTargetPct = item && item.sharedFirstPct !== undefined ? Number(item.sharedFirstPct) : 50;
    let currentCommPct = item && item.sharedCommFirstPct !== undefined ? Number(item.sharedCommFirstPct) : currentTargetPct;

    window.currentPendingSharedItem = { id: id, code: code, names: names, price: price };
    if(document.getElementById('sharedUnitCodeDisplay')) document.getElementById('sharedUnitCodeDisplay').innerText = code;
    if(document.getElementById('sharedFirstAgentName')) document.getElementById('sharedFirstAgentName').innerText = names[0];
    if(document.getElementById('sharedSecondAgentName')) document.getElementById('sharedSecondAgentName').innerText = names[1];
    if(document.getElementById('sharedCommFirstAgentName')) document.getElementById('sharedCommFirstAgentName').innerText = names[0];
    if(document.getElementById('sharedCommSecondAgentName')) document.getElementById('sharedCommSecondAgentName').innerText = names[1];

    if(document.getElementById('cleanSharedPctInput')) document.getElementById('cleanSharedPctInput').value = currentTargetPct;
    if(document.getElementById('cleanSharedSecondPctInput')) document.getElementById('cleanSharedSecondPctInput').value = +(100 - currentTargetPct).toFixed(1);

    if(document.getElementById('cleanSharedCommPctInput')) document.getElementById('cleanSharedCommPctInput').value = currentCommPct;
    if(document.getElementById('cleanSharedCommSecondPctInput')) document.getElementById('cleanSharedCommSecondPctInput').value = +(100 - currentCommPct).toFixed(1);

    const modal = document.getElementById('cleanLeaderboardPromptModal');
    if(modal) {
        modal.style.zIndex = '109999';
        modal.style.display = 'flex';
    }
};

window.syncReportSharedSplit = (type, changedIdx) => {
    const firstId = type === 'target' ? 'cleanSharedPctInput' : 'cleanSharedCommPctInput';
    const secondId = type === 'target' ? 'cleanSharedSecondPctInput' : 'cleanSharedCommSecondPctInput';
    const firstEl = document.getElementById(firstId);
    const secondEl = document.getElementById(secondId);
    if (!firstEl || !secondEl) return;

    let val = parseFloat(changedIdx === 1 ? firstEl.value : secondEl.value);
    if (isNaN(val)) val = 0;
    if (val < 0) val = 0;
    if (val > 100) val = 100;

    if (changedIdx === 1) {
        firstEl.value = val;
        secondEl.value = +(100 - val).toFixed(1);
    } else {
        secondEl.value = val;
        firstEl.value = +(100 - val).toFixed(1);
    }
};

window.saveCleanSharedPercentage = async () => {
    if (!window.currentPendingSharedItem) return;
    const { id, code } = window.currentPendingSharedItem;

    let targetPct1 = parseFloat(document.getElementById('cleanSharedPctInput')?.value);
    let commPct1 = parseFloat(document.getElementById('cleanSharedCommPctInput')?.value);
    if (isNaN(targetPct1) || targetPct1 < 0 || targetPct1 > 100) return alert('أدخل نسبة تارجت صحيحة بين 0 و 100');
    if (isNaN(commPct1) || commPct1 < 0 || commPct1 > 100) return alert('أدخل نسبة عمولة صحيحة بين 0 و 100');

    try {
        const { doc, updateDoc } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
        const item = (window.dataStore || []).find(p => p.id === id);
        let totalSalesComm = item ? (Number(item.salesComm) || Number(item.commission) || 0) : 0;

        // إعادة حساب إجمالي عمولة السيلز للوحدة من السعر الأصلي لضمان الدقة
        if (item && item.commissionSource && window.COMMISSION_RATES && window.COMMISSION_RATES[item.commissionSource]) {
            const unitPrice = Number(item.priceAtSale) || Number(item.price) || 0;
            if (unitPrice > 0) {
                totalSalesComm = Math.round((unitPrice / 1000000) * window.COMMISSION_RATES[item.commissionSource].sales);
            }
        }

        const sales1Comm = Math.round(totalSalesComm * (commPct1 / 100));
        const sales2Comm = Math.round(totalSalesComm * ((100 - commPct1) / 100));

        const payload = {
            sharedFirstPct: targetPct1,
            sharedCommFirstPct: commPct1,
            salesComm: totalSalesComm,
            commission: totalSalesComm,
            sales1Comm: sales1Comm,
            sales2Comm: sales2Comm
        };

        await updateDoc(doc(db, 'properties', id), payload);
        if (item) Object.assign(item, payload);

        document.getElementById('cleanLeaderboardPromptModal').style.display = 'none';
        if (window.updateReportData) window.updateReportData();
        if (window.showToast) window.showToast(`✅ تم تحديث نسب التارجت والعمولة للوحدة ${code} بنجاح!`, 'success');
    } catch (e) {
        console.error(e);
        alert('حدث خطأ أثناء حفظ النسبة: ' + e.message);
    }
};

window.selectedSalesAgentForReport = window.selectedSalesAgentForReport || 'ALL';

window.handleReportAgentFilterChange = (agentName) => {
    window.selectedSalesAgentForReport = agentName || 'ALL';
    const clearBtn = document.getElementById('clearReportAgentFilterBtn');
    if (clearBtn) clearBtn.classList.toggle('hidden', window.selectedSalesAgentForReport === 'ALL');
    if (window.updateReportData) window.updateReportData();
};


window.saveCompanyTargets = async () => {
    let yrVal = document.getElementById('compYearTargetInp')?.value || '';
    let moVal = document.getElementById('compMonthTargetInp')?.value || '';
    
    let yrTarget = typeof unformatMoney === 'function' ? unformatMoney(yrVal) : Number(String(yrVal).replace(/[^0-9\.\-]/g, "")) || 0;
    let moTarget = typeof unformatMoney === 'function' ? unformatMoney(moVal) : Number(String(moVal).replace(/[^0-9\.\-]/g, "")) || 0;
    if (yrTarget > 0 && yrTarget < 100000) yrTarget = yrTarget * 1000000;
    if (moTarget > 0 && moTarget < 100000) moTarget = moTarget * 1000000;
    
    await setDoc(doc(db, 'settings', 'companyConfig'), { yearlyTarget: yrTarget, monthlyTarget: moTarget }, { merge: true });
    
    window.companyYearlyTarget = yrTarget;
    window.companyMonthlyTarget = moTarget;
    if (window.logSecretAudit) window.logSecretAudit('تعديل تارجت الشركة 🎯', `تحديث التارجت السنوي إلى (${yrTarget.toLocaleString()} ج) والشهري إلى (${moTarget.toLocaleString()} ج)`);
    if (window.updateReportData) window.updateReportData();
    
    alert("تم حفظ تارجت الشركة بنجاح! 🎯");
    if(window.addLog) window.addLog("تم تعديل تارجت الشركة السنوي/الشهري");
};

window.selectedReportSalesAgent = window.selectedReportSalesAgent || 'ALL';

// 💡 دالة استخراج اسم اليوم بالعربي والتاريخ الكامل للبيعة أو الحجز
window.formatDealDateWithDay = (p) => {
    const raw = p.statusDateTime || p.statusDate || p.saleDate || p.date || '';
    const daysAr = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
    
    let dObj = null;
    if (raw && raw.length >= 10) {
        const parsed = new Date(raw);
        if (!isNaN(parsed.getTime())) dObj = parsed;
    }
    if (!dObj && p.statusTimestamp) {
        const parsed = new Date(Number(p.statusTimestamp));
        if (!isNaN(parsed.getTime())) dObj = parsed;
    }
    if (!dObj && p.time && p.time.seconds) {
        dObj = new Date(p.time.seconds * 1000);
    }

    if (dObj) {
        const dayName = daysAr[dObj.getDay()];
        const y = dObj.getFullYear();
        const m = String(dObj.getMonth() + 1).padStart(2, '0');
        const d = String(dObj.getDate()).padStart(2, '0');
        const fullDateStr = (raw && raw.length >= 10) ? raw.substring(0, 10) : `${y}-${m}-${d}`;
        
        return `
            <div class="flex flex-col items-center justify-center gap-0.5 leading-tight">
                <span class="px-2 py-0.5 rounded-md text-[10px] font-black bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">📅 ${dayName}</span>
                <span class="text-[11px] eng-num font-extrabold text-slate-600 dark:text-slate-400">${fullDateStr}</span>
            </div>
        `;
    }

    return `<span class="text-[11px] eng-num font-bold text-slate-400">${raw || '-'}</span>`;
};

// 💡 حساب الترتيب الزمني الدقيق للبيعة/الحجز بحيث الأحدث يظهر في أول الجدول دائماً
window.getDealSortTimestamp = (p) => {
    if (p.statusTimestamp && Number(p.statusTimestamp) > 0) return Number(p.statusTimestamp);
    const raw = p.statusDateTime || p.statusDate || p.saleDate || p.date || '';
    let baseTime = 0;
    if (raw) {
        const parsed = new Date(raw).getTime();
        if (!isNaN(parsed)) baseTime = parsed;
    }
    const firestoreSec = (p.updatedAt && p.updatedAt.seconds) ? p.updatedAt.seconds * 1000 : ((p.time && p.time.seconds) ? p.time.seconds * 1000 : 0);
    // إذا كان التاريخ باليوم فقط (بدون ساعة)، نستخدم وقت الفايربيز ككسر تعادل لترتيب بيعات نفس اليوم من الأحدث للأقدم
    if (raw.length === 10 && firestoreSec > 0) {
        return baseTime + (firestoreSec % 86400000);
    }
    return Math.max(baseTime, firestoreSec);
};

// 🔍 نظام الفلتر الذكي بالكتابة والبحث عن اسم السيلز داخل التقرير الإداري (محمي للتيم ليدر ليظهر فريقه فقط!)
window.collectReportAgentsStats = () => {
    const map = new Map();
    const perms = window.myPermissions || {};
    const role = window.currentUserRole || 'sales';
    const isTLFilter = perms.isTeamLeader && role !== 'admin';

    const myTeamNameNorm = String(window.currentUserTeamName || '').trim().toLowerCase().replace(/\s+/g, ' ');
    const allowedTeamNamesSet = new Set();

    (window.allUsersData || []).forEach(u => {
        if (!u || !u.name || u.role === 'blocked' || u.role === 'pending') return;
        const n = String(u.name).trim();
        const nNorm = n.toLowerCase().replace(/\s+/g, ' ');
        if (isTLFilter) {
            const uTeamNorm = String(u.teamName || '').trim().toLowerCase().replace(/\s+/g, ' ');
            const belongs = (window.currentUserTeamId && u.teamId === window.currentUserTeamId) ||
                            (myTeamNameNorm && (uTeamNorm === myTeamNameNorm || String(u.teamId || '').trim().toLowerCase() === myTeamNameNorm)) ||
                            (n === window.currentAgentName);
            if (!belongs) return;
            allowedTeamNamesSet.add(nNorm);
        }
        if (n) map.set(n, { name: n, sold: 0, reserved: 0 });
    });

    if (isTLFilter && window.currentAgentName) {
        const myClean = String(window.currentAgentName).trim();
        allowedTeamNamesSet.add(myClean.toLowerCase().replace(/\s+/g, ' '));
        if (!map.has(myClean)) map.set(myClean, { name: myClean, sold: 0, reserved: 0 });
    }

    (window.dataStore || []).forEach(p => {
        if (!p || p.status === 'متاح' || !p.salesName) return;

        // فلترة صارمة للتيم ليدر حتى لا يرى أي بيعة أو اسم سيلز من تيم منافس أو مجلس الإدارة
        if (isTLFilter) {
            const pTeam = String(p.dealTeamName || p.teamName || '').trim().toLowerCase().replace(/\s+/g, ' ');
            const pSecondTeam = String(p.secondDealTeamName || '').trim().toLowerCase().replace(/\s+/g, ' ');
            const isTeamDeal = (myTeamNameNorm && (pTeam === myTeamNameNorm || pSecondTeam === myTeamNameNorm));
            let sharedSecondMine = false;
            if (!isTeamDeal && !pSecondTeam) {
                const dn = String(p.salesName || '').split(/[\s]*[\+\/،,][\s]*|[\s]+و[\s]+/).map(n => n.trim().toLowerCase().replace(/\s+/g, ' ')).filter(Boolean);
                sharedSecondMine = dn.length === 2 && allowedTeamNamesSet.has(dn[1]);
            }
            if (!isTeamDeal && !sharedSecondMine && pTeam && pTeam !== 'بدون تيم') return;
        }

        String(p.salesName).split(/[\s]*[\+\/،,][\s]*|[\s]+و[\s]+/).map(x => x.trim()).filter(Boolean).forEach(n => {
            const nNorm = n.toLowerCase().replace(/\s+/g, ' ');
            if (isTLFilter && !allowedTeamNamesSet.has(nNorm)) return;
            if (!map.has(n)) map.set(n, { name: n, sold: 0, reserved: 0 });
            const entry = map.get(n);
            if (p.status === 'تم البيع') entry.sold++;
            else if (p.status === 'تم الحجز') entry.reserved++;
        });
    });
    return Array.from(map.values()).sort((a, b) => (b.sold + b.reserved) - (a.sold + a.reserved) || a.name.localeCompare(b.name, 'ar'));
};

window.showReportAgentSuggestions = (queryText = '') => {
    const menu = document.getElementById('reportAgentSuggestionsMenu');
    if (!menu) return;
    const q = String(queryText || '').trim().toLowerCase();
    const agents = window.collectReportAgentsStats();
    const filtered = q ? agents.filter(a => a.name.toLowerCase().includes(q)) : agents;
    const isTLFilter = (window.myPermissions && window.myPermissions.isTeamLeader && window.currentUserRole !== 'admin');
    const allLabel = isTLFilter ? '👥 عرض كل أعضاء فريقي' : '👥 عرض كل السيلز والشركة';

    let html = `
        <div onclick="window.selectReportAgentFromSearch('ALL')" class="px-3 py-2 hover:bg-indigo-50 dark:hover:bg-slate-700 cursor-pointer flex justify-between items-center text-xs transition">
            <span class="font-black text-indigo-700 dark:text-indigo-300">${allLabel}</span>
            <span class="text-[10px] bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 px-2 py-0.5 rounded-full font-black">${agents.length} سيلز</span>
        </div>
    `;

    if (filtered.length === 0) {
        html += `<div class="p-3 text-center text-xs text-slate-400 font-bold">لا يوجد اسم مطابق للبحث "${q}"</div>`;
    } else {
        html += filtered.map(a => {
            const safeName = a.name.replace(/'/g, "\\'");
            return `
                <div onclick="window.selectReportAgentFromSearch(${window.escapeHtml(JSON.stringify(String((safeName) ?? '')))})" class="px-3 py-2 hover:bg-indigo-50 dark:hover:bg-slate-700 cursor-pointer flex justify-between items-center text-xs transition">
                    <span class="font-black text-slate-800 dark:text-white">👤 ${window.escapeHtml(a.name)}</span>
                    <div class="flex items-center gap-1 text-[10px] font-black eng-num">
                        ${a.sold > 0 ? `<span class="bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 px-1.5 py-0.5 rounded">${a.sold} بيع</span>` : ''}
                        ${a.reserved > 0 ? `<span class="bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 px-1.5 py-0.5 rounded">${a.reserved} حجز</span>` : ''}
                        ${a.sold === 0 && a.reserved === 0 ? `<span class="text-slate-400">0 عمليات</span>` : ''}
                    </div>
                </div>
            `;
        }).join('');
    }

    menu.innerHTML = html;
    menu.classList.remove('hidden');
};

window.handleReportAgentSearchInput = (val) => {
    const clean = String(val || '').trim();
    const clearBtn = document.getElementById('clearReportAgentSearchBtn');
    const hiddenFilter = document.getElementById('reportSalesAgentFilter');

    if (clearBtn) {
        clearBtn.classList.toggle('hidden', !clean);
        clearBtn.classList.toggle('flex', !!clean);
    }

    window.showReportAgentSuggestions(clean);

    // فلترة حية أثناء الكتابة!
    window.selectedReportSalesAgent = clean ? clean : 'ALL';
    if (hiddenFilter) hiddenFilter.value = window.selectedReportSalesAgent;
    if (window.updateReportData) window.updateReportData();
};

window.selectReportAgentFromSearch = (agentName) => {
    const inp = document.getElementById('reportSalesAgentSearchInput');
    const clearBtn = document.getElementById('clearReportAgentSearchBtn');
    const hiddenFilter = document.getElementById('reportSalesAgentFilter');
    const menu = document.getElementById('reportAgentSuggestionsMenu');

    if (agentName === 'ALL' || !agentName) {
        window.selectedReportSalesAgent = 'ALL';
        if (inp) inp.value = '';
        if (clearBtn) { clearBtn.classList.add('hidden'); clearBtn.classList.remove('flex'); }
    } else {
        window.selectedReportSalesAgent = agentName;
        if (inp) inp.value = agentName;
        if (clearBtn) { clearBtn.classList.remove('hidden'); clearBtn.classList.add('flex'); }
    }
    if (hiddenFilter) hiddenFilter.value = window.selectedReportSalesAgent;
    if (menu) menu.classList.add('hidden');
    if (window.updateReportData) window.updateReportData();
};

window.clearReportAgentFilter = () => {
    window.selectReportAgentFromSearch('ALL');
};

// إغلاق قائمة اقتراحات السيلز عند الضغط خارجها
document.addEventListener('click', (e) => {
    const container = document.getElementById('reportAgentSearchContainer');
    const menu = document.getElementById('reportAgentSuggestionsMenu');
    if (container && menu && !container.contains(e.target)) {
        menu.classList.add('hidden');
    }
});

window.promptEditCompanyTargets = async () => {
    if (window.currentUserRole !== 'admin' && !(window.myPermissions && window.myPermissions.canManageFinanceSettings)) return alert('عفواً، تعديل تارجت الشركة متاح للإدارة فقط.');
    let curMonthM = (Number(window.companyMonthlyTarget) || 0);
    if (curMonthM >= 1000000) curMonthM = curMonthM / 1000000;
    let curYearM = (Number(window.companyYearlyTarget) || 0);
    if (curYearM >= 1000000) curYearM = curYearM / 1000000;

    const mInput = prompt('🎯 أدخل تارجت الشركة الشهري (بالمليون جنيه - مثال: اكتب 50 لـ 50 مليون):', curMonthM || 50);
    if (mInput === null) return;
    const yInput = prompt('🎯 أدخل تارجت الشركة السنوي (بالمليون جنيه - مثال: اكتب 500 لـ 500 مليون):', curYearM || 500);
    if (yInput === null) return;

    let mVal = parseFloat(String(mInput).replace(/,/g, '')) || 0;
    let yVal = parseFloat(String(yInput).replace(/,/g, '')) || 0;
    if (mVal > 0 && mVal < 100000) mVal = mVal * 1000000;
    if (yVal > 0 && yVal < 100000) yVal = yVal * 1000000;

    await setDoc(doc(db, 'settings', 'companyConfig'), { monthlyTarget: mVal, yearlyTarget: yVal }, { merge: true });
    window.companyMonthlyTarget = mVal;
    window.companyYearlyTarget = yVal;
    if (window.updateReportData) window.updateReportData();
    if (window.showToast) window.showToast('✅ تم تحديث تارجت الشركة بنجاح!', 'success');
};

// اسم التيم المعروض لكل صف في التقرير: لكل سيلز تيمه (من البيانات المحفوظة على العملية، وإلا من تيم السيلز الحالي).
// عرض فقط: مفيش أي تعديل في البيانات المحفوظة ولا في فلتر التيم ليدر.
window.resolveDealTeamLabel = (p) => {
    const clean = (v) => { const t = String(v || '').trim(); return t === 'بدون تيم' ? '' : t; };
    const stored1 = clean(p.dealTeamName || p.teamName);
    const stored2 = clean(p.secondDealTeamName);
    const names = String(p.salesName || '').split(/[\s]*[\+\/،,][\s]*|[\s]+و[\s]+/).map(n => n.trim()).filter(Boolean);
    const fromUser = (n) => {
        try { return typeof window.resolveAgentTeamSnapshot === 'function' ? clean(window.resolveAgentTeamSnapshot(n).teamName) : ''; } catch (_) { return ''; }
    };
    let labels = [];
    if (names.length === 2 && names[0] !== 'مجلس الإدارة') {
        labels = [stored1 || fromUser(names[0]), stored2 || fromUser(names[1]) || stored1];
    } else if (names.length >= 1 && names[0] !== 'مجلس الإدارة') {
        labels = names.map(n => stored1 || fromUser(n));
    } else {
        labels = [stored1];
    }
    const uniq = labels.filter((l, i) => l && labels.indexOf(l) === i);
    if (names.length === 2 && labels[0] !== labels[1] && (labels[0] || labels[1])) {
        return (labels[0] || 'بدون تيم') + ' + ' + (labels[1] || 'بدون تيم');
    }
    return uniq.length ? uniq.join(' + ') : 'بدون تيم';
};

window.updateReportData = () => {
    const perms = window.myPermissions || {};
    const role = window.currentUserRole || 'sales';
    
    if(!perms.canViewSalesReports && !(perms.isTeamLeader && role !== 'admin')) return;

    let soldCount = 0;
    let reservedCount = 0;
    let annualSoldCount = 0; 
    
    const now = new Date();
    const currentYearPrefix = `${now.getFullYear()}-`; 

    const reportTableBody = document.getElementById('reportItemsList');
    if(!reportTableBody) return;
    let htmlBuffer = '';

    const contractsBody = document.getElementById('upcomingContractsList');
    let contractsHtmlBuffer = '';

    let salesVolumeStats = {};
    let teamVolumeStats = {};

    // ربط كل سيلز بتيمه الحالي من بيانات المستخدمين (يُستخدم فقط عند غياب لقطة التيم على العملية)
    const __teamNameById = {};
    (Array.isArray(window.teamsStore) ? window.teamsStore : Object.values(window.teamsStore || {})).forEach(tm => { if (tm && tm.id) __teamNameById[tm.id] = tm.name; });
    const __normSellerName = s => (s || '').trim().toLowerCase().replace(/\s+/g, ' ');
    const __currentTeamBySeller = {};
    (window.allUsersData || []).forEach(u => { if (u && u.name) __currentTeamBySeller[__normSellerName(u.name)] = __teamNameById[u.teamId] || ''; });
    const __resolveSellerTeam = n => __currentTeamBySeller[__normSellerName(n)] || '';
    
    let totalAnnualSalesValue = 0; 
    let totalFilteredSalesValue = 0; 
    let selectedAgentTotalCommission = 0;
    let __commPend = null;

    let monthlyAgg = {}; 

    let yrTarget = Number(window.companyYearlyTarget) || 0;
    let moTarget = Number(window.companyMonthlyTarget) || 0;
    if (yrTarget > 0 && yrTarget < 100000) yrTarget = yrTarget * 1000000;
    if (moTarget > 0 && moTarget < 100000) moTarget = moTarget * 1000000;

    if(document.getElementById('compYearTargetInp')) document.getElementById('compYearTargetInp').value = yrTarget ? Math.round(yrTarget).toLocaleString('en-US') : '';
    if(document.getElementById('compMonthTargetInp')) document.getElementById('compMonthTargetInp').value = moTarget ? Math.round(moTarget).toLocaleString('en-US') : '';
    if(document.getElementById('compYearTargetInpSidebar')) document.getElementById('compYearTargetInpSidebar').value = yrTarget ? Math.round(yrTarget).toLocaleString('en-US') : '';
    if(document.getElementById('compMonthTargetInpSidebar')) document.getElementById('compMonthTargetInpSidebar').value = moTarget ? Math.round(moTarget).toLocaleString('en-US') : '';

    const activeAgentQuery = String(window.selectedReportSalesAgent || 'ALL').trim().toLowerCase();

    let isTLFilter = perms.isTeamLeader && role !== 'admin';
    let myTeamNameNorm = (window.currentUserTeamName || '').trim().toLowerCase().replace(/\s+/g, ' ');
    let myTeamSalesNames = [];

    if (isTLFilter && window.allUsersData) {
        myTeamSalesNames = window.allUsersData
            .filter(u => u.teamId === window.currentUserTeamId)
            .map(u => (u.name || '').trim().toLowerCase().replace(/\s+/g, ' '));
    }
    let myOwnName = (window.currentAgentName || '').trim().toLowerCase().replace(/\s+/g, ' ');
    if (myOwnName && !myTeamSalesNames.includes(myOwnName)) myTeamSalesNames.push(myOwnName);

    // 🔥 ترتيب كل الوحدات تنازلياً (من الأحدث للأقدم) قبل عرضها في الجدول حتى تظهر أحدث بيعة أو حجز في أول صف فوق دائماً
    const sortedProps = [...(window.dataStore || [])].sort((a, b) => window.getDealSortTimestamp(b) - window.getDealSortTimestamp(a));

    sortedProps.forEach(p => {
        if (p.status === 'متاح') return;

        if (isTLFilter) {
            let pTeam = (p.dealTeamName || p.teamName || '').trim().toLowerCase().replace(/\s+/g, ' ');
            let pSecondTeam = (p.secondDealTeamName || '').trim().toLowerCase().replace(/\s+/g, ' ');
            let pSales = (p.salesName || '').trim().toLowerCase().replace(/\s+/g, ' ');

            let isBelongToTeam = false;
            if (myTeamNameNorm && (pTeam === myTeamNameNorm || pSecondTeam === myTeamNameNorm)) {
                isBelongToTeam = true;
            } else if (!pTeam || pTeam === 'بدون تيم') {
                if (myTeamSalesNames.some(name => name && pSales.includes(name))) isBelongToTeam = true;
            }
            // عملية مشتركة التيم التاني فيها مش متسجل (نسخة قديمة/ناقصة): نعتمد على تيم السيلز التاني الحالي بدل ما تختفي عن التيم ليدر
            if (!isBelongToTeam && !pSecondTeam) {
                const dealNames = String(p.salesName || '').split(/[\s]*[\+\/،,][\s]*|[\s]+و[\s]+/).map(n => n.trim().toLowerCase().replace(/\s+/g, ' ')).filter(Boolean);
                if (dealNames.length === 2 && myTeamSalesNames.includes(dealNames[1])) isBelongToTeam = true;
            }

            if (!isBelongToTeam) return;
        }

        // 👤 تطبيق فلتر السيلز الذكي بالبحث (يدعم كتابة جزء من الاسم أو اختيار الاسم بالكامل + حساب نسبة الشراكة بدقة)
        let agentTargetWeight = 1;
        let agentCommWeight = 1;
        if (activeAgentQuery !== 'all' && activeAgentQuery !== '') {
            const saleNames = String(p.salesName || '').split(/[\s]*[\+\/،,][\s]*|[\s]+و[\s]+/).map(n => n.trim()).filter(Boolean);
            const matchIdx = saleNames.findIndex(n => n.toLowerCase().includes(activeAgentQuery));
            if (matchIdx === -1) return;

            if (saleNames.length === 2) {
                const fTarget = p.sharedFirstPct !== undefined ? parseFloat(p.sharedFirstPct) : 50;
                const fComm = p.sharedCommFirstPct !== undefined ? parseFloat(p.sharedCommFirstPct) : fTarget;
                agentTargetWeight = (matchIdx === 0 ? fTarget : (100 - fTarget)) / 100;
                agentCommWeight = (matchIdx === 0 ? fComm : (100 - fComm)) / 100;
            } else if (saleNames.length > 2) {
                agentTargetWeight = 1 / saleNames.length;
                agentCommWeight = 1 / saleNames.length;
            }
        }

        let unitFullPrice = 0;
        if (typeof p.price === 'number') {
            unitFullPrice = p.price;
        } else if (typeof p.price === 'string') {
            unitFullPrice = Number(p.price.replace(/[^0-9\.\-]/g, "")) || 0;
        }

        let rawDate = p.statusDate || p.date || p.saleDate || '';
        let propMonthOnly = rawDate.length >= 7 ? rawDate.substring(0, 7) : ''; 

        if (rawDate.startsWith(currentYearPrefix) && p.status === 'تم البيع') {
            annualSoldCount++;
            totalAnnualSalesValue += (unitFullPrice * agentTargetWeight);
        }

        if (p.status === 'تم الحجز' && p.contractDate && contractsBody) {
            contractsHtmlBuffer += `<div class="bg-amber-50 p-2 rounded-xl border border-amber-200 text-xs font-black flex justify-between items-center text-amber-900 mb-1.5 shadow-sm">
                <span>🗓️ الموعد: <span class="eng-num text-red-600">${p.contractDate.replace('T', ' ')}</span></span>
                <span>الوحدة: ${window.escapeHtml(p.code)} (العميل: ${window.escapeHtml(p.buyerName)})</span>
            </div>`;
        }

        let isMatch = false;
        if (window.selectedArchiveYear === "current") {
            isMatch = (window.selectedMonthsForReport || []).includes(propMonthOnly);
        } else {
            isMatch = rawDate.startsWith(`${window.selectedArchiveYear}-`);
        }

        if (isMatch) {
            if (propMonthOnly) {
                if(!monthlyAgg[propMonthOnly]) monthlyAgg[propMonthOnly] = { sold: 0, reserved: 0 };
                if (p.status === 'تم البيع') monthlyAgg[propMonthOnly].sold++;
                if (p.status === 'تم الحجز') monthlyAgg[propMonthOnly].reserved++;
            }

            if (p.status === 'تم البيع') {
                soldCount++;
                totalFilteredSalesValue += (unitFullPrice * agentTargetWeight);
            }
            if (p.status === 'تم الحجز') {
                reservedCount++;
            }

            const displayTeamName = p.dealTeamName || p.teamName || "بدون تيم";
            let sharedActionBtn = "";
            
            if (p.status === 'تم البيع' && p.salesName && p.commissionSource !== 'board') {
                let names = p.salesName.split(/[\s]*[\+\/،,][\s]*|[\s]+و[\s]+/).map(n => n.trim()).filter(n => n.length > 0);
                
                if (names.length === 2) {
                    let fPct = p.sharedFirstPct !== undefined ? parseFloat(p.sharedFirstPct) : 50;
                    let sPct = +(100 - fPct).toFixed(1);
                    let fCommPct = p.sharedCommFirstPct !== undefined ? parseFloat(p.sharedCommFirstPct) : fPct;
                    let sCommPct = +(100 - fCommPct).toFixed(1);

                    if (!salesVolumeStats[names[0]]) salesVolumeStats[names[0]] = 0;
                    salesVolumeStats[names[0]] += unitFullPrice * (fPct / 100);

                    if (!salesVolumeStats[names[1]]) salesVolumeStats[names[1]] = 0;
                    salesVolumeStats[names[1]] += unitFullPrice * (sPct / 100);

                    const team1AtDeal = (displayTeamName && displayTeamName !== 'بدون تيم') ? displayTeamName : (__resolveSellerTeam(names[0]) || 'بدون تيم');
                    const team2AtDeal = p.secondDealTeamName || __resolveSellerTeam(names[1]) || team1AtDeal;
                    if (!teamVolumeStats[team1AtDeal]) teamVolumeStats[team1AtDeal] = 0;
                    teamVolumeStats[team1AtDeal] += unitFullPrice * (fPct / 100);

                    if (!teamVolumeStats[team2AtDeal]) teamVolumeStats[team2AtDeal] = 0;
                    teamVolumeStats[team2AtDeal] += unitFullPrice * (sPct / 100);

                    sharedActionBtn = `<button onclick="window.openSharedPctModalFromReport(${window.escapeHtml(JSON.stringify(String((p.id) ?? '')))}, ${window.escapeHtml(JSON.stringify(String((p.code) ?? '')))}, ${window.escapeHtml(JSON.stringify(String((p.salesName) ?? '')))}, ${unitFullPrice})" class="block mt-1 text-[9px] bg-navy text-white px-2 py-1 rounded shadow-sm font-extrabold hover:bg-slate-700 transition w-max mx-auto leading-tight">تارجت: ${fPct}/${sPct}% | عمولة: ${fCommPct}/${sCommPct}% ⚙️</button>`;
                } else {
                    let priceWeight = names.length > 1 ? (unitFullPrice / names.length) : unitFullPrice;
                    names.forEach(name => {
                        if (!salesVolumeStats[name]) salesVolumeStats[name] = 0;
                        salesVolumeStats[name] += priceWeight;
                    });
                    const singleDealTeam = (displayTeamName && displayTeamName !== 'بدون تيم') ? displayTeamName : (__resolveSellerTeam(names[0]) || 'بدون تيم');
                    teamVolumeStats[singleDealTeam] = (teamVolumeStats[singleDealTeam] || 0) + unitFullPrice;
                }
            }

            let sourceBadge = "";
            if (p.status === 'تم البيع' && p.commissionSource) {
                const srcMap = { 'personal': 'شخصي', 'company': 'شركة', 'indirect': 'غير مباشر', 'board': 'مجلس الإدارة' };
                let campaignInfo = '';
                if (p.commissionSource === 'company' && (p.companyCampaignName || p.companyLeadType)) {
                    campaignInfo = `<span class="block text-[9px] text-indigo-600 dark:text-indigo-400 font-black mt-0.5">${p.companyCampaignName ? '📢 ' + p.companyCampaignName : p.companyLeadType}</span>`;
                }
                sourceBadge = `<span class="block text-[9.5px] text-slate-500 font-extrabold mt-1">المصدر: ${srcMap[p.commissionSource] || p.commissionSource}</span>${campaignInfo}`;
            }

            let commText = '-';
            let __cePendRow = null;
            if (p.status === 'تم البيع' && p.commissionSource) {
                let rawSComm = p.salesComm !== undefined ? p.salesComm : (p.commission || p.comm || 0);
                let sComm = typeof rawSComm === 'number' ? rawSComm : Number(String(rawSComm).replace(/[^0-9\.\-]/g, "")) || 0;

                let rawTComm = p.tlComm !== undefined ? p.tlComm : 0;
                let tComm = typeof rawTComm === 'number' ? rawTComm : Number(String(rawTComm).replace(/[^0-9\.\-]/g, "")) || 0;

                // Legacy guess (Sales/2) only when the sale has NO stored TL field at all. A stored 0 or a stored amount equal to Sales is real data and is shown as stored.
                let __hasStoredTL = p.tlComm !== undefined && p.tlComm !== null && p.tlComm !== '';
                if (!__hasStoredTL && sComm > 0) tComm = sComm / 2;

                let totalUnitSalesComm = sComm;
                if (p.commissionSource && window.COMMISSION_RATES && window.COMMISSION_RATES[p.commissionSource] && unitFullPrice > 0) {
                    totalUnitSalesComm = Math.round((unitFullPrice / 1000000) * window.COMMISSION_RATES[p.commissionSource].sales);
                }
                selectedAgentTotalCommission += Math.round(totalUnitSalesComm * agentCommWeight);

                let __ce = window.__commEff && window.__commEff.forSale ? window.__commEff.forSale(p) : null;
                if (__ce && __ce.pending) { __cePendRow = __ce.state; __commPend = (__commPend === 'loading' || __ce.state === 'loading') ? 'loading' : 'error'; __ce = null; }
                if (__ce) { sComm = __ce.sales; tComm = __ce.tl; selectedAgentTotalCommission += Math.round(__ce.sales * agentCommWeight) - Math.round(totalUnitSalesComm * agentCommWeight); totalUnitSalesComm = __ce.sales; }
                if (isTLFilter && (__hasStoredTL || __ce) && window.__commEff && window.__commEff.tlFor) tComm = window.__commEff.tlFor(p, window.currentUserTeamName, tComm).amount; // two-team sale: this lead's share of TL, same % as the Sales split
                let sPct = unitFullPrice > 0 ? ((sComm / unitFullPrice) * 100).toFixed(2) : 0;
                let tPct = unitFullPrice > 0 ? ((tComm / unitFullPrice) * 100).toFixed(2) : 0;

                commText = `<div class="flex flex-col gap-1.5 w-full min-w-[180px] mx-auto bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-2.5 rounded-xl shadow-sm text-right">`;
                
                let saleAgentNames = (p.salesName || '').split(/[\s]*[\+\/،,][\s]*|[\s]+و[\s]+/).map(n => n.trim()).filter(n => n.length > 0);
                if (saleAgentNames.length === 2) {
                    let cPct1 = p.sharedCommFirstPct !== undefined ? parseFloat(p.sharedCommFirstPct) : (p.sharedFirstPct !== undefined ? parseFloat(p.sharedFirstPct) : 50);
                    let cPct2 = +(100 - cPct1).toFixed(1);
                    let cAmt1 = Math.round(totalUnitSalesComm * (cPct1 / 100));
                    let cAmt2 = Math.round(totalUnitSalesComm * (cPct2 / 100));

                    commText += `<div class="flex justify-between items-center text-[10px]">
                        <span class="text-slate-500 font-bold flex items-center gap-1 truncate max-w-[95px]"><span class="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0"></span> ${saleAgentNames[0]}</span>
                        <div class="flex items-center gap-1"><span class="font-black text-navy dark:text-white eng-num">${cAmt1.toLocaleString('en-US')} ج</span> <span class="text-[8px] text-emerald-500 font-bold">(${cPct1}%)</span></div>
                    </div>`;
                    commText += `<div class="flex justify-between items-center text-[10px] border-b border-slate-100 dark:border-slate-700 pb-1">
                        <span class="text-slate-500 font-bold flex items-center gap-1 truncate max-w-[95px]"><span class="w-1.5 h-1.5 rounded-full bg-teal-500 shrink-0"></span> ${saleAgentNames[1]}</span>
                        <div class="flex items-center gap-1"><span class="font-black text-navy dark:text-white eng-num">${cAmt2.toLocaleString('en-US')} ج</span> <span class="text-[8px] text-teal-500 font-bold">(${cPct2}%)</span></div>
                    </div>`;
                } else {
                    commText += `<div class="flex justify-between items-center text-[10px]">
                        <span class="text-slate-500 font-bold flex items-center gap-1"><span class="w-1.5 h-1.5 rounded-full bg-emerald-500"></span> سيلز</span>
                        <div class="flex items-center gap-1"><span class="font-black text-navy dark:text-white eng-num">${Math.round(sComm).toLocaleString('en-US')} ج</span> <span class="text-[8px] text-slate-400">(${sPct}%)</span></div>
                    </div>`;
                }
                
                if(tComm > 0) {
                    commText += `<div class="flex justify-between items-center text-[10px]">
                        <span class="text-slate-500 font-bold flex items-center gap-1"><span class="w-1.5 h-1.5 rounded-full bg-indigo-500"></span> تيم ليدر</span>
                        <div class="flex items-center gap-1"><span class="font-black text-navy dark:text-white eng-num">${Math.round(tComm).toLocaleString('en-US')} ج</span> <span class="text-[8px] text-slate-400">(${tPct}%)</span></div>
                    </div>`;
                }
                
                if (p.commissionSource === 'indirect' && p.brokerName) {
                    let bComm = Number(p.brokerCommission) || 0;
                    commText += `<div class="flex justify-between items-center text-[10px] pt-1 mt-1 border-t border-slate-100 dark:border-slate-700">
                        <span class="text-slate-500 font-bold flex items-center gap-1"><span class="w-1.5 h-1.5 rounded-full bg-orange-500"></span> ${p.brokerName}</span>
                        <span class="font-black text-orange-600 eng-num">${bComm > 0 ? Math.round(bComm).toLocaleString('en-US') + ' ج' : ''}</span>
                    </div>`;
                }

                if (p.partners && p.partners.length > 0) {
                    p.partners.forEach(pt => {
                        let ptVal = Number(pt.value) || 0;
                        commText += `<div class="flex justify-between items-center text-[10px] pt-1 mt-1 border-t border-slate-100 dark:border-slate-700">
                            <span class="text-slate-500 font-bold flex items-center gap-1"><span class="w-1.5 h-1.5 rounded-full bg-purple-500"></span> ${window.escapeHtml(pt.name)}</span>
                            <span class="font-black text-purple-600 eng-num">${Math.round(ptVal).toLocaleString('en-US')} ج</span>
                        </div>`;
                    });
                }

                commText += `</div>`;
                if (__cePendRow === 'loading') commText = `<div class="text-[10px] font-bold text-slate-500">جاري تحميل تعديلات العمولة...</div>`;
                else if (__cePendRow === 'error') commText = `<div class="text-[10px] font-bold text-red-600 mb-1">تعذر تحميل تعديلات العمولة. القيم المعروضة هي المحفوظة وقد لا تشمل التعديلات. <button class="underline" onclick="window.__commEff.retry()">إعادة المحاولة</button></div>` + commText;
            }
            const displayFullPrice = unitFullPrice > 0 ? `${Math.round(unitFullPrice).toLocaleString('en-US')}ج` : 'غير محدد';

            let statusAction = '';
            if (p.status === 'تم الحجز' && perms.canChangeStatus) {
                statusAction = `<button onclick="window.handleStatusChangeTrigger(${window.escapeHtml(JSON.stringify(String((p.id) ?? '')))}, 'تم البيع', ${window.escapeHtml(JSON.stringify(String((p.code) ?? '')))})" class="block mt-1 text-[10px] bg-green-600 text-white px-2.5 py-1 rounded-lg shadow-sm font-extrabold hover:bg-green-700 transition w-full">تأكيد بيع ✔️</button>`;
            }

            htmlBuffer += `<tr class="border-b border-slate-200 dark:border-slate-800 text-center text-[12.5px] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition">
                <td class="p-3 font-black text-navy dark:text-white eng-num">
                    <span class="text-[13.5px]">${window.escapeHtml(p.code || '-')}</span>
                    ${(role === 'admin' || (perms && perms.canEditPrice)) ? `<span onclick="window.openEditPrice(${window.escapeHtml(JSON.stringify(String((p.id) ?? '')))}, ${unitFullPrice}, ${window.escapeHtml(JSON.stringify(String((p.code) ?? '')))})" class="block text-[10.5px] text-blue-700 dark:text-blue-300 font-extrabold mt-1 eng-num bg-blue-50/80 dark:bg-slate-800 border border-blue-200 dark:border-slate-600 rounded-md py-0.5 px-1.5 cursor-pointer hover:bg-blue-200 dark:hover:bg-slate-700 transition" title="تعديل السعر">${displayFullPrice} ✏️</span>` : `<span class="block text-[10.5px] text-slate-600 dark:text-slate-400 font-extrabold mt-1 eng-num">${displayFullPrice}</span>`}
                </td>
                <td class="p-3 font-extrabold">${window.escapeHtml(p.area || '-')}</td>
                <td class="p-3">
                    <span class="px-2.5 py-0.5 rounded-md text-[11px] font-black block w-max mx-auto ${p.status === 'تم البيع' ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-700'}">${p.status}</span>
                    ${statusAction}
                    ${sourceBadge}
                </td>
                <td class="p-3 font-bold">
                    <span class="flex items-center justify-center gap-1 text-[13px]">
                        ${p.salesName || '-'}
                        ${(role === 'admin') ? `<button onclick="window.editSalesNameByAdmin(${window.escapeHtml(JSON.stringify(String((p.id) ?? '')))}, ${window.escapeHtml(JSON.stringify(String((p.salesName) ?? '')))})" class="text-[10px] bg-slate-100 dark:bg-slate-800 p-1 rounded hover:bg-slate-200 transition" title="تعديل اسم السيلز">✏️</button>` : ''}
                    </span>
                    <span class="text-[10px] text-slate-400 block font-bold">(${window.resolveDealTeamLabel(p)})</span>
                    ${sharedActionBtn}
                    ${(role === 'admin' || (perms && perms.canManageTeams)) ? `<button onclick="window.openEditTeamModal(${window.escapeHtml(JSON.stringify(String((p.id) ?? '')))})" class="block mx-auto mt-1 text-[10px] text-blue-600 dark:text-blue-400 underline">تعديل التيم</button>` : ''}
                </td>
                <td class="p-3 font-bold">${window.escapeHtml(p.buyerName || '-')}<br><span class="text-[10.5px] text-slate-500 eng-num">${window.escapeHtml(p.buyerPhone || '')}</span></td>
                <td class="p-3 whitespace-nowrap">${window.formatDealDateWithDay(p)}</td>
                <td class="p-3">${commText}</td>
                <td class="p-3 no-print">${(perms.canCancelStatus || role === 'admin') ? `<button onclick="window.resetPropertyStatusFromReport(${window.escapeHtml(JSON.stringify(String((p.id) ?? '')))}, ${window.escapeHtml(JSON.stringify(String((p.code) ?? '')))}, ${window.escapeHtml(JSON.stringify(String((p.area) ?? '')))}, ${window.escapeHtml(JSON.stringify(String((p.salesName) ?? '')))}, ${window.escapeHtml(JSON.stringify(String((p.buyerName) ?? '')))})" class="text-orange-600 hover:text-red-600 transition text-xs font-black bg-orange-50 px-2.5 py-1.5 rounded-xl shadow-sm">🔄 إلغاء</button>` : '-'}</td>
            </tr>`;
        }
    });

    reportTableBody.innerHTML = htmlBuffer;
    if(contractsBody) contractsBody.innerHTML = contractsHtmlBuffer;

    if(document.getElementById('reportSoldCount')) document.getElementById('reportSoldCount').innerText = soldCount;
    if(document.getElementById('reportReservedCount')) document.getElementById('reportReservedCount').innerText = reservedCount;
    if(document.getElementById('reportAnnualSoldCount')) document.getElementById('reportAnnualSoldCount').innerText = annualSoldCount;

    const bannerEl = document.getElementById('selectedAgentReportSummaryBanner');
    if (bannerEl) {
        if (activeAgentQuery !== 'all' && activeAgentQuery !== '') {
            bannerEl.classList.remove('hidden');
            bannerEl.classList.add('flex');
            bannerEl.innerHTML = `
                <div class="flex items-center gap-2 font-black text-indigo-950 dark:text-indigo-200">
                    <span>👤 تقرير السيلز: <u class="text-indigo-600 dark:text-indigo-400">${window.selectedReportSalesAgent}</u></span>
                    <span class="text-slate-400">|</span>
                    <span>المبيعات: <b class="eng-num text-emerald-600">${soldCount}</b></span>
                    <span class="text-slate-400">|</span>
                    <span>الحجوزات: <b class="eng-num text-amber-600">${reservedCount}</b></span>
                    <span class="text-slate-400">|</span>
                    <span>حجم المبيعات (شامل نسب الشراكة): <b class="eng-num text-blue-600">${Math.round(totalFilteredSalesValue).toLocaleString('en-US')} ج</b></span>
                    <span class="text-slate-400">|</span>
                    <span>إجمالي عمولاته: <b class="eng-num text-purple-600">${__commPend === 'loading' ? 'جاري التحميل...' : Math.round(selectedAgentTotalCommission).toLocaleString('en-US') + ' ج' + (__commPend === 'error' ? ' (بدون التعديلات، تعذر التحميل)' : '')}</b></span>
                </div>
                <button onclick="window.clearReportAgentFilter()" class="bg-white dark:bg-slate-800 text-rose-600 border border-rose-200 dark:border-rose-800 px-2.5 py-1 rounded-lg text-[10px] font-black hover:bg-rose-600 hover:text-white transition">إلغاء الفلتر ✕</button>
            `;
        } else {
            bannerEl.classList.add('hidden');
            bannerEl.classList.remove('flex');
        }
    }
    
    let yearlyTargetPct = yrTarget > 0 ? (totalAnnualSalesValue / yrTarget) * 100 : 0;
    const yProgressEl = document.getElementById('companyYearTargetProgress');
    const yTextEl = document.getElementById('companyYearTargetText');
    if(yProgressEl && yTextEl) {
        yProgressEl.style.width = `${Math.min(yearlyTargetPct, 100)}%`;
        yTextEl.innerHTML = `محقق <span class="text-green-600">${totalAnnualSalesValue ? Math.round(totalAnnualSalesValue).toLocaleString('en-US') : 0}ج</span> من <span class="text-slate-500">${yrTarget ? Math.round(yrTarget).toLocaleString('en-US') : 0}ج</span> (${yearlyTargetPct.toFixed(1)}%)`;
    }

    let selectedMonthsCount = (window.selectedMonthsForReport || []).length || 1;
    let dynamicMonthlyTarget = moTarget * selectedMonthsCount;
    let monthlyTargetPct = dynamicMonthlyTarget > 0 ? (totalFilteredSalesValue / dynamicMonthlyTarget) * 100 : 0;
    const mProgressEl = document.getElementById('companyMonthTargetProgress');
    const mTextEl = document.getElementById('companyMonthTargetText');
    if(mProgressEl && mTextEl) {
        mProgressEl.style.width = `${Math.min(monthlyTargetPct, 100)}%`;
        mTextEl.innerHTML = `محقق <span class="text-blue-600">${totalFilteredSalesValue ? Math.round(totalFilteredSalesValue).toLocaleString('en-US') : 0}ج</span> من <span class="text-slate-500">${dynamicMonthlyTarget ? Math.round(dynamicMonthlyTarget).toLocaleString('en-US') : 0}ج</span> (${monthlyTargetPct.toFixed(1)}%)`;
    }

    window.renderTopPerformersWidgets(salesVolumeStats, teamVolumeStats);
    window.updateAnalyticsChart(monthlyAgg);
};

window.updateAnalyticsChart = (monthlyAgg) => {
    if (typeof Chart === 'undefined') {
        const tok = window.__chartReq = (window.__chartReq || 0) + 1;
        return window.__aqLibNeeded('chart', {
            onReady: () => window.updateAnalyticsChart(monthlyAgg),
            // نفس بوابة تقرير المبيعات في reports.js:470 (canViewSalesReports أو قائد فريق غير أدمن)،
            // بدون شرط ظهور التبويب: الرسم على canvas مخفي مسموح زي السلوك الحالي.
            isStillCurrent: () => {
                const c = document.getElementById('salesAnalyticsChart');
                const p = window.myPermissions || {};
                if (!c || !c.isConnected) return false;
                // التقرير ممكن يفضل في الصفحة بعد قفله: لو الرسم جوه نافذة التقرير لازم تكون مفتوحة
                const host = c.closest('#adminReportModal');
                if (host && host.style.display !== 'flex') return false;
                const allowed = !!p.canViewSalesReports || (!!p.isTeamLeader && window.currentUserRole !== 'admin');
                return window.__chartReq === tok && allowed;
            }
        });
    }
    const ctx = document.getElementById('salesAnalyticsChart');
    if(!ctx) return;

    const labels = Object.keys(monthlyAgg).sort();
    const dataSold = labels.map(l => monthlyAgg[l].sold);
    const dataRes = labels.map(l => monthlyAgg[l].reserved);

    if(window.myChartInstance) {
        window.myChartInstance.destroy();
    }

    window.myChartInstance = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: labels,
            datasets: [
                {
                    label: 'مبيعات',
                    data: dataSold,
                    backgroundColor: '#16a34a', // green-600
                    borderRadius: 4
                },
                {
                    label: 'حجوزات',
                    data: dataRes,
                    backgroundColor: '#f59e0b', // amber-500
                    borderRadius: 4
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    position: 'bottom',
                    labels: { font: { family: 'Segoe UI', weight: 'bold', size: 10 } }
                }
            },
            scales: {
                y: {
                    beginAtZero: true,
                    ticks: { stepSize: 1 }
                }
            }
        }
    });
};

window.openLeaderboardModal = () => {
    document.getElementById('leaderboardModal').style.display = 'flex';
};

window.renderTopPerformersWidgets = (salesVolumeStats, teamVolumeStats) => {
    const topSalesContainer = document.getElementById('modalTopSalesOutput');
    const topTeamContainer = document.getElementById('modalTopTeamOutput');

    if (topSalesContainer) {
        // سحب كل الموظفين وترتيبهم من الأعلى للأقل
        let sortedSales = Object.keys(salesVolumeStats)
                            .map(name => ({ name, volume: salesVolumeStats[name] }))
                            .filter(s => !/^مجلس ال[إا]داره$/.test((s.name || '').trim()))
                            .sort((a, b) => b.volume - a.volume);

        if (sortedSales.length === 0) {
            topSalesContainer.innerHTML = `<p class="text-slate-400 italic text-xs py-4 text-center">لا يوجد حجم مبيعات موثق لهذا الشهر/الفترة.</p>`;
        } else {
            topSalesContainer.innerHTML = sortedSales.map((s, idx) => {
                // ترقيم هادئ لكل المراكز
                let rankObj = { icon: `#${idx+1}`, color: 'text-slate-500', bg: 'bg-white', border: 'border-slate-200' };

                let formatMoneyLocal = (val) => Number(val).toLocaleString('en-US');

                return `<div class="${rankObj.bg} border ${rankObj.border} p-3 rounded-xl flex items-center justify-between shadow-sm hover:shadow-md transition-shadow">
                    <div class="flex items-center gap-3">
                        <span class="text-xl ${rankObj.color} font-black w-8 text-center eng-num drop-shadow-sm">${rankObj.icon}</span>
                        <span class="font-black text-slate-800 text-xs md:text-sm">${window.escapeHtml(s.name)}</span>
                    </div>
                    <span class="text-emerald-700 eng-num font-black bg-white border border-emerald-100 px-3 py-1.5 rounded-lg shadow-inner text-[11px] md:text-xs">${formatMoneyLocal(s.volume)} ج.م</span>
                </div>`;
            }).join('');
        }
    }

    if (topTeamContainer) {
        // سحب الفرق وترتيبهم (مع فتح أفراد كل تيم مرتبين بمبيعاتهم)
        const __teamNameById2 = {};
        (Array.isArray(window.teamsStore) ? window.teamsStore : Object.values(window.teamsStore || {})).forEach(tm => { if (tm && tm.id) __teamNameById2[tm.id] = tm.name; });
        const __normN = s => (s || '').trim().toLowerCase().replace(/\s+/g, ' ');
        const __volByNorm = {};
        Object.keys(salesVolumeStats || {}).forEach(n => { const k = __normN(n); __volByNorm[k] = (__volByNorm[k] || 0) + salesVolumeStats[n]; });

        let sortedTeams = Object.keys(teamVolumeStats)
                            .map(name => ({ name, volume: teamVolumeStats[name] }))
                            .filter(tm => !/^مجلس ال[إا]داره$/.test((tm.name || '').trim()))
                            .sort((a, b) => b.volume - a.volume);

        if (sortedTeams.length === 0) {
            topTeamContainer.innerHTML = `<p class="text-slate-400 italic text-xs py-4 text-center">لا توجد فرق محققة أهداف مبيعات.</p>`;
        } else {
            topTeamContainer.innerHTML = sortedTeams.map((t, idx) => {
                let icon = `#${idx+1}`;
                let formatMoneyLocal = (val) => Number(val).toLocaleString('en-US');
                const members = (window.allUsersData || [])
                    .filter(u => u && u.name && __teamNameById2[u.teamId] === t.name)
                    .map(u => ({ name: u.name, volume: __volByNorm[__normN(u.name)] || 0 }))
                    .sort((a, b) => b.volume - a.volume || String(a.name).localeCompare(String(b.name), 'ar'));
                const membersHtml = members.length ? members.map((m, mi) => `<div class="flex items-center justify-between gap-2 bg-slate-50 rounded-lg px-3 py-1.5">
                            <div class="flex items-center gap-2 min-w-0"><span class="eng-num text-slate-400 font-black text-[11px] w-6 text-center shrink-0">${mi + 1}</span><span class="font-bold text-slate-700 text-[11px] md:text-xs truncate">${window.escapeHtml(m.name)}</span></div>
                            <span class="eng-num font-black text-navy text-[11px] md:text-xs shrink-0">${formatMoneyLocal(m.volume)} ج.م</span>
                        </div>`).join('') : `<p class="text-slate-400 italic text-[11px] text-center py-1">لا يوجد أفراد مسجلون في هذا التيم.</p>`;

                return `<div class="bg-white border border-slate-200 p-3 rounded-xl shadow-sm hover:shadow-md transition-shadow">
                    <div class="flex items-center justify-between gap-2 cursor-pointer select-none" data-teamrow="1" role="button" title="اضغط لعرض أفراد التيم">
                        <span class="text-xl text-slate-500 font-black w-8 text-center eng-num shrink-0">${icon}</span>
                        <span class="font-black text-slate-800 text-xs md:text-sm flex-1 truncate">${window.escapeHtml(t.name)}</span>
                        <span class="drill-ind text-slate-400 font-black text-sm w-5 text-center shrink-0">+</span>
                        <span class="eng-num bg-[#faf9f6] border border-[#d3cfc6] font-black px-3 py-1.5 rounded-lg text-[#25303b] text-[11px] md:text-xs shrink-0">${formatMoneyLocal(t.volume)} ج.م</span>
                    </div>
                    <div class="hidden mt-2.5 pt-2.5 border-t border-slate-100 space-y-1.5">${membersHtml}</div>
                </div>`;
            }).join('');
            topTeamContainer.querySelectorAll('[data-teamrow]').forEach(h => {
                h.addEventListener('click', () => {
                    const panel = h.nextElementSibling;
                    if (!panel) return;
                    panel.classList.toggle('hidden');
                    const ind = h.querySelector('.drill-ind');
                    if (ind) ind.textContent = panel.classList.contains('hidden') ? '+' : '−';
                });
            });
        }
    }
};

// ==========================================
// 🗑️ إدارة تقرير الإلغاءات (عرض + حذف فردي + مسح تجارب TEST + طباعة)
// ==========================================
window.populateCancellationsReport = async () => {
    const tbody = document.getElementById('cancellationsItemsList');
    if (!tbody) return;
    tbody.innerHTML = `<tr><td colspan="7" class="p-6 text-center text-slate-400 font-bold">جاري تحميل سجل الإلغاءات... ⏳</td></tr>`;

    try {
        const { collection, getDocs } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
        const snap = await getDocs(collection(db, 'cancellations'));
        const list = snap.docs.map(d => ({ id: d.id, ...d.data() }));
        list.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
        window.cancellationsStore = list;

        if (list.length === 0) {
            tbody.innerHTML = `<tr><td colspan="7" class="p-8 text-center text-slate-400 font-bold">لا توجد إلغاءات مسجلة حالياً.</td></tr>`;
            return;
        }

        const canDeleteCancel = window.currentUserRole === 'admin' || (window.myPermissions && window.myPermissions.canCancelStatus);

        tbody.innerHTML = list.map(c => `
            <tr id="cancelRow_${c.id}" class="hover:bg-slate-50 dark:hover:bg-slate-800/60 transition text-center">
                <td class="p-3 font-black text-navy dark:text-white eng-num">${window.escapeHtml(c.code || '-')}</td>
                <td class="p-3 font-bold">${window.escapeHtml(c.area || '-')}</td>
                <td class="p-3 font-bold text-slate-700 dark:text-slate-200">${window.escapeHtml(c.salesName || c.agentName || '-')}</td>
                <td class="p-3 font-bold">${window.escapeHtml(c.buyerName || '-')}</td>
                <td class="p-3 font-black text-rose-600 dark:text-rose-400">${window.escapeHtml(c.reason || '-')}</td>
                <td class="p-3 eng-num text-slate-500 text-[11px]">${c.date || '-'}</td>
                <td class="p-3 no-print">
                    ${canDeleteCancel ? `<button onclick="window.deleteCancellationRecord(${window.escapeHtml(JSON.stringify(String((c.id) ?? '')))})" class="bg-rose-50 hover:bg-rose-600 text-rose-600 hover:text-white border border-rose-200 px-2.5 py-1 rounded-lg text-[11px] font-black transition shadow-sm" title="حذف هذا الإلغاء نهائياً">🗑️ حذف</button>` : '-'}
                </td>
            </tr>
        `).join('');
    } catch (e) {
        console.error('Error loading cancellations:', e);
        tbody.innerHTML = `<tr><td colspan="7" class="p-6 text-center text-red-500 font-bold">حدث خطأ أثناء تحميل الإلغاءات.</td></tr>`;
    }
};

window.deleteCancellationRecord = async (cancelId) => {
    if (!confirm('هل أنت متأكد من حذف سجل الإلغاء هذا نهائياً من التقارير والأوبريشن؟')) return;
    try {
        const { doc, deleteDoc } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
        await deleteDoc(doc(db, 'cancellations', cancelId));
        const row = document.getElementById(`cancelRow_${cancelId}`);
        if (row) row.remove();
        window.cancellationsStore = (window.cancellationsStore || []).filter(c => c.id !== cancelId);
        if (window.showToast) window.showToast('✅ تم حذف سجل الإلغاء بنجاح!', 'success');
    } catch (e) {
        alert('حدث خطأ أثناء الحذف: ' + e.message);
    }
};

window.cleanTestCancellations = async () => {
    const list = window.cancellationsStore || [];
    const testItems = list.filter(c => {
        const r = String(c.reason || '').trim().toLowerCase();
        const b = String(c.buyerName || '').trim().toLowerCase();
        return r.includes('test') || b.includes('test') || r === 'تجربة' || b === 'تجربة';
    });

    if (testItems.length === 0) {
        return alert('✨ لا توجد سجلات تجريبية (TEST) في تقرير الإلغاءات!');
    }
    if (!confirm(`تم العثور على (${testItems.length}) سجل إلغاء تجريبي (TEST).\nهل تريد حذفها كلها نهائياً بضغطة واحدة؟`)) return;

    try {
        const { doc, deleteDoc } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
        await Promise.all(testItems.map(item => deleteDoc(doc(db, 'cancellations', item.id))));
        await window.populateCancellationsReport();
        if (window.showToast) window.showToast(`✅ تم تنظيف وحذف (${testItems.length}) سجل تجريبي بنجاح!`, 'success');
    } catch (e) {
        alert('حدث خطأ أثناء مسح التجارب: ' + e.message);
    }
};

window.printCancellationsReport = () => {
    const table = document.getElementById('cancellationsReportTable');
    if (!table) return;
    const clone = table.cloneNode(true);
    clone.querySelectorAll('.no-print').forEach(el => el.remove());

    const win = window.open('', '', 'height=750,width=1000');
    if (!win) { alert('برجاء السماح بالنوافذ المنبثقة للطباعة.'); return; }
    win.document.write('<html dir="rtl"><head><title>تقرير الإلغاءات والكنسلة</title>');
    win.document.write('<link href="https://fonts.googleapis.com/css2?family=Cairo:wght@600;700;800;900&display=swap" rel="stylesheet">');
    win.document.write('<style>body{font-family:"Cairo",sans-serif;direction:rtl;padding:24px;color:#0f172a;} h2{text-align:center;color:#be123c;margin-bottom:16px;font-weight:900;} table{width:100%;border-collapse:collapse;text-align:center;} th,td{border:1px solid #cbd5e1;padding:10px;font-size:12px;font-weight:700;} th{background:#0f172a !important;color:#fff !important;-webkit-print-color-adjust:exact;print-color-adjust:exact;}</style>');
    win.document.write('</head><body><h2>تقرير الإلغاءات والكنسلة - عقاري اليوم</h2>' + clone.outerHTML + '</body></html>');
    win.document.close();
    setTimeout(() => win.print(), 300);
};
// ==========================================
// 👤 الفلتر الذكي لتعديل اسم السيلز من التقرير الإداري (بدل الـ prompt)
// ==========================================
window.currentEditSaleAgentPropId = null;
window.activeAgentSearchTarget = 'primary';

window.openSmartEditSalesAgentModal = (propId, currentSalesName = '') => {
    /* تعديل اسم السيلز على وحدة مباعة بيعيد توزيع العمولة والتارجت بين الناس: للأدمن بس.
       الصلاحية العادية (canEditProp) مش كفاية هنا. */
    if (window.currentUserRole !== 'admin') {
        var _mn = 'تعديل اسم السيلز على وحدة مباعة للأدمن فقط.';
        if (window.showToast) window.showToast(_mn, 'error'); else alert(_mn);
        return;
    }
    window.currentEditSaleAgentPropId = propId;
    const prop = (window.dataStore || []).find(p => p.id === propId) || {};
    const rawSales = currentSalesName || prop.salesName || '';
    const parts = String(rawSales).split(/[\s]*[\+\/،,][\s]*|[\s]+و[\s]+/).map(n => n.trim()).filter(Boolean);

    const pInput = document.getElementById('editSalePrimaryAgentInput');
    const sInput = document.getElementById('editSaleSecondAgentInput');
    const sWrap = document.getElementById('editSaleSecondAgentWrapper');

    if (pInput) pInput.value = parts[0] || '';
    if (parts.length >= 2) {
        if (sWrap) sWrap.style.display = 'block';
        if (sInput) sInput.value = parts[1] || '';
        if (document.getElementById('editSaleSharedTargetPct')) document.getElementById('editSaleSharedTargetPct').value = prop.sharedFirstPct ?? 50;
        if (document.getElementById('editSaleSharedCommPct')) document.getElementById('editSaleSharedCommPct').value = prop.sharedCommFirstPct ?? prop.sharedFirstPct ?? 50;
    } else {
        if (sWrap) sWrap.style.display = 'none';
        if (sInput) sInput.value = '';
    }

    window.filterEditSaleAgentList('', 'primary');

    const modal = document.getElementById('editSaleAgentModal');
    if (modal) {
        document.body.appendChild(modal);
        modal.style.zIndex = '109999';
        modal.style.display = 'flex';
    }
};

window.toggleEditSaleSecondAgent = () => {
    const sWrap = document.getElementById('editSaleSecondAgentWrapper');
    if (!sWrap) return;
    const show = sWrap.style.display === 'none' || sWrap.style.display === '';
    sWrap.style.display = show ? 'block' : 'none';
    if (!show && document.getElementById('editSaleSecondAgentInput')) {
        document.getElementById('editSaleSecondAgentInput').value = '';
    }
};

window.filterEditSaleAgentList = (queryStr = '', targetField = 'primary') => {
    window.activeAgentSearchTarget = targetField;
    const box = document.getElementById('editSaleAgentSuggestions');
    if (!box) return;

    const q = String(queryStr || '').trim().toLowerCase();
    const users = (window.allUsersData || []).filter(u => u.name && u.role !== 'blocked' && u.role !== 'pending');
    const filtered = q ? users.filter(u => String(u.name).toLowerCase().includes(q)) : users;

    if (filtered.length === 0) {
        box.innerHTML = `<div class="p-2.5 text-center text-[11px] text-slate-400">لا يوجد موظف مطابق — اختر من القائمة</div>`;
        return;
    }

    box.innerHTML = filtered.map(u => {
        const teamObj = (window.teamsStore || []).find(t => t.id === u.teamId || t.name === u.teamId);
        const teamLabel = teamObj ? teamObj.name : 'بدون تيم';
        const safeName = String(u.name).replace(/'/g, "\\'");
        return `
            <div onclick="window.selectEditSaleAgent(${window.escapeHtml(JSON.stringify(String((safeName) ?? '')))})" class="p-2 px-3 hover:bg-blue-50 dark:hover:bg-slate-700 cursor-pointer flex justify-between items-center text-xs transition">
                <span class="font-black text-navy dark:text-white">👤 ${window.escapeHtml(u.name)}</span>
                <span class="text-[10px] bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-300 px-2 py-0.5 rounded-full font-bold">${teamLabel}</span>
            </div>
        `;
    }).join('');
};

window.selectEditSaleAgent = (agentName) => {
    if (window.activeAgentSearchTarget === 'second') {
        const sInput = document.getElementById('editSaleSecondAgentInput');
        if (sInput) sInput.value = agentName;
    } else {
        const pInput = document.getElementById('editSalePrimaryAgentInput');
        if (pInput) pInput.value = agentName;
    }
};

window.saveEditedSalesNameByAdmin = async () => {
    /* نفس السبب: الحفظ بيكتب salesName و agentName والتارجت وتوزيع العمولة على الوحدة */
    if (window.currentUserRole !== 'admin') {
        var _ms = 'حفظ تعديل اسم السيلز للأدمن فقط.';
        if (window.showToast) window.showToast(_ms, 'error'); else alert(_ms);
        return;
    }
    const propId = window.currentEditSaleAgentPropId;
    if (!propId) return;

    const primary = document.getElementById('editSalePrimaryAgentInput')?.value.trim() || '';
    if (!primary) return alert('يرجى اختيار اسم السيلز الأساسي من القائمة!');

    const sWrap = document.getElementById('editSaleSecondAgentWrapper');
    const secondOpen = sWrap && sWrap.style.display !== 'none';
    const second = secondOpen ? (document.getElementById('editSaleSecondAgentInput')?.value.trim() || '') : '';
    const finalSalesName = (primary && second) ? `${primary} + ${second}` : primary;

    const targetPct = second ? (Number(document.getElementById('editSaleSharedTargetPct')?.value) || 50) : 100;
    const commPct = second ? (Number(document.getElementById('editSaleSharedCommPct')?.value) || targetPct) : 100;
    const updateTeam = document.getElementById('editSaleUpdateTeamChk')?.checked;

    const payload = {
        salesName: finalSalesName,
        agentName: finalSalesName,
        sharedFirstPct: targetPct,
        sharedCommFirstPct: commPct
    };

    if (updateTeam && typeof window.resolveAgentTeamSnapshot === 'function') {
        const t1 = window.resolveAgentTeamSnapshot(primary);
        const t2 = second ? window.resolveAgentTeamSnapshot(second) : { teamId: '', teamName: '' };
        payload.teamName = t1.teamName;
        payload.dealTeamId = t1.teamId;
        payload.dealTeamName = t1.teamName;
        payload.secondDealTeamId = t2.teamId;
        payload.secondDealTeamName = t2.teamName;
    }

    try {
        const { doc, updateDoc } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
        const oldPropObj = (window.dataStore || []).find(p => p.id === propId) || {};
        const prevAgent = oldPropObj.salesName || 'غير محدد';
        await updateDoc(doc(db, 'properties', propId), payload);

        if (window.logSecretAudit) {
            window.logSecretAudit('تعديل سيلز وحدة 👤', `تغيير سيلز الوحدة (${oldPropObj.code || propId}) من (${prevAgent}) إلى (${finalSalesName})`);
        }

        if (Array.isArray(window.dataStore)) {
            const idx = window.dataStore.findIndex(p => p.id === propId);
            if (idx !== -1) window.dataStore[idx] = { ...window.dataStore[idx], ...payload };
        }

        document.getElementById('editSaleAgentModal').style.display = 'none';
        if (window.updateReportData) window.updateReportData();
        if (window.renderTable) window.renderTable();
        if (window.showToast) window.showToast(`✅ تم تحديث السيلز إلى (${finalSalesName}) بنجاح!`, 'success');
    } catch (e) {
        alert('حدث خطأ أثناء حفظ اسم السيلز: ' + e.message);
    }
};

// ربط الدالة الجديدة حتى لو تم تحميل features.js بعدها
window.editSalesNameByAdmin = window.openSmartEditSalesAgentModal;
window.addEventListener('DOMContentLoaded', () => { window.editSalesNameByAdmin = window.openSmartEditSalesAgentModal; });
window.addEventListener('load', () => { window.editSalesNameByAdmin = window.openSmartEditSalesAgentModal; });
