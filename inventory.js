// inventory.js
import { db } from './firebase-config.js';
import { doc, deleteDoc } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";

window.commKeywords = ['محل', 'مكتب', 'تجار', 'ادار', 'إدار', 'صيدلية', 'عيادة', 'بدروم'];

window.toggleCommView = () => {
    window.showCommercialOnly = !window.showCommercialOnly;
    const btn = document.getElementById('commToggleBtn');
    if (btn) {
        btn.className = window.showCommercialOnly ? "erp-filter-btn erp-filter-btn-active" : "erp-filter-btn";
    }
    if (window.renderTable) window.renderTable();
};

window.toggleSearchMode = () => {
    const btn = document.getElementById('searchModeBtn');
    const input = document.getElementById('searchBox');
    if (searchMode === 'size') {
        searchMode = 'price';
        btn.innerText = 'البحث بالسعر';
        btn.className = "erp-filter-btn erp-filter-btn-active";
        input.placeholder = "ابحث بالسعر (تقريب 200 ألف ج)...";
    } else {
        searchMode = 'size';
        btn.innerText = 'البحث بالمساحة';
        btn.className = "erp-filter-btn";
        input.placeholder = "ابحث بالمساحة (تقريب 10م)...";
    }
    /* إعادة الرسم لازمة بس لما الوضع يغيّر النتيجة فعلاً. الخانة الفاضية أو نص مش رقم بيتطابق
       بالكود/العمارة في الوضعين، فالنتيجة هي هي — والرسم الكامل كان بيعمل وميض وتهنيجة من غير
       أي تغيير في الصفوف. parseFloat هي نفس الإشارة اللي فلتر الجدول بيستخدمها. */
    const __term = String((input && input.value) || '').trim();
    if (!isNaN(parseFloat(__term)) && window.renderTable) window.renderTable();
};

window.updateAvailableFilterBtnLabel = () => {
    const btn = document.getElementById('availableFilterBtn');
    if (!btn) return;
    if (showOnlyAvailable) {
        btn.className = "erp-filter-btn erp-filter-btn-active";
        btn.innerText = currentUserRole === 'sales' ? 'المتاح + المعلق ✔️' : 'المتاح فقط ✔️';
    } else {
        btn.className = "erp-filter-btn";
        btn.innerText = currentUserRole === 'sales' ? 'إظهار المتاح والمعلق' : 'المتاح فقط';
    }
};

window.toggleAvailableFilter = () => {
    showOnlyAvailable = !showOnlyAvailable;
    if(window.renderTable) window.renderTable();
    window.updateAvailableFilterBtnLabel();
};

// 🧠 توحيد ذكي لأسماء العمارات (يدمج "179 ع" مع "179ع" ويوحد المسافات والحروف المتشابهة تلقائياً)
window.normalizeBuildingAreaName = (rawArea) => {
    let s = String(rawArea || '').trim().replace(/\s+/g, ' ');
    if (!s) return '';
    // إزالة المسافة بين رقم العمارة وحرفها (مثال: "179 ع" -> "179ع" ، "120 ط" -> "120ط" ، "123 ج" -> "123ج")
    s = s.replace(/^(\d+)\s+([أ-يA-Za-z]+)$/, '$1$2');
    return s;
};

// 🧠 محرك ذكي لدمج الوحدات المكررة (نفس العمارة + نفس الكود) والاحتفاظ بالنسخة الأكمل (التي تحتوي على الصيانة ونظام السداد والبيعة)
window.deduplicatePropertiesSmart = (list) => {
    if (!Array.isArray(list)) return [];

    // توحيد أسماء العمارات التي تتطابق عند إزالة المسافات
    const canonicalAreaByKey = new Map();
    list.forEach(item => {
        if (!item || !item.area) return;
        const cleaned = window.normalizeBuildingAreaName(item.area);
        const key = cleaned.replace(/\s+/g, '').replace(/[أإآ]/g, 'ا').replace(/هـ/g, 'ه').toLowerCase();
        if (key && !canonicalAreaByKey.has(key)) {
            canonicalAreaByKey.set(key, cleaned);
        }
    });

    const byIdMap = new Map();
    list.forEach(item => {
        if (item && item.id && item.status !== 'محذوف' && !item.isDeleted) {
            if (item.area) {
                const cleaned = window.normalizeBuildingAreaName(item.area);
                const key = cleaned.replace(/\s+/g, '').replace(/[أإآ]/g, 'ا').replace(/هـ/g, 'ه').toLowerCase();
                item.area = canonicalAreaByKey.get(key) || cleaned;
            }
            if (item.code) {
                item.code = String(item.code).trim().replace(/\s+/g, ' ');
            }
            byIdMap.set(item.id, item);
        }
    });

    const uniqueByCodeMap = new Map();
    window._duplicatePropsToClean = [];

    const getScore = (p) => {
        let score = 0;
        if (p.status === 'تم البيع') score += 100;
        else if (p.status === 'تم الحجز') score += 80;
        else if (p.status === 'معلق') score += 40;
        if (p.buyerName && p.buyerName !== '-') score += 50;
        if (p.salesName && p.salesName !== '-') score += 50;
        if (Number(p.maintenancePrice) > 0) score += 25;
        if (Number(p.garagePrice) > 0) score += 20;
        if (p.paymentPlan && p.paymentPlan !== '-') score += 15;
        if (p.licenseFloor) score += 10;
        if (p.view && p.view !== '-') score += 10;
        return score;
    };

    byIdMap.forEach((item) => {
        if (item.isResaleObj) {
            uniqueByCodeMap.set('resale_' + item.id, item);
            return;
        }
        const normArea = String(item.area || '').trim().replace(/\s+/g, ' ').toLowerCase();
        const normCode = String(item.code || '').trim().replace(/\s+/g, '').toLowerCase();
        // وحدتان نفس العمارة ونفس الكود لكن بمساحة/سعر/نوع مختلف = وحدتان حقيقيتان (مثل تجاري وإداري بنفس الرقم)، لا يُدمجان
        const _nfT = (x) => String(x || '').replace(/ال/g, '').replace(/[\s\-]/g, '');
        const _sig = [Number(item.size) || 0, Number(item.price) || 0, Number(item.unitPrice) || 0, _nfT(item.unitType)].join('|');
        const key = (normArea && normCode) ? `${normArea}__${normCode}__${_sig}` : item.id;

        if (!uniqueByCodeMap.has(key)) {
            uniqueByCodeMap.set(key, { ...item });
        } else {
            const existing = uniqueByCodeMap.get(key);
            const scoreExisting = getScore(existing);
            const scoreCurrent = getScore(item);

            const winner = scoreCurrent > scoreExisting ? { ...item } : { ...existing };
            const loser = scoreCurrent > scoreExisting ? existing : item;

            // دمج أي بيانات موجودة في النسخة التانية وناقصة في النسخة الفائزة (مثل الصيانة أو الجراج أو نظام السداد)
            if (!(Number(winner.maintenancePrice) > 0) && Number(loser.maintenancePrice) > 0) winner.maintenancePrice = loser.maintenancePrice;
            if (!(Number(winner.garagePrice) > 0) && Number(loser.garagePrice) > 0) winner.garagePrice = loser.garagePrice;
            if ((!winner.paymentPlan || winner.paymentPlan === '-') && loser.paymentPlan && loser.paymentPlan !== '-') winner.paymentPlan = loser.paymentPlan;
            if (!winner.licenseFloor && loser.licenseFloor) winner.licenseFloor = loser.licenseFloor;
            if ((!winner.view || winner.view === '-') && loser.view && loser.view !== '-') winner.view = loser.view;
            if (!winner.buyerName && loser.buyerName) winner.buyerName = loser.buyerName;
            if (!winner.salesName && loser.salesName) winner.salesName = loser.salesName;

            uniqueByCodeMap.set(key, winner);
            if (loser.id && loser.id !== winner.id) {
                window._duplicatePropsToClean.push({ loserId: loser.id, winnerId: winner.id, mergedData: winner });
            }
        }
    });

    return Array.from(uniqueByCodeMap.values());
};

// 🧹 دالة تنظيف الداتابيز نهائياً من النسخ المكررة بضغطة زر
window.cleanDuplicatePropertiesFromDB = async () => {
    if (window.currentUserRole !== 'admin') return alert('هذه الأداة لمدير النظام فقط.');
    if (window.showLoader) window.showLoader();
    try {
        const { collection, doc, writeBatch } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
        // قراءة طازجة من السيرفر (مش من الكاش المحلي) لأن الأداة بتحذف وحدات: الكاش ممكن يبقى قديم لحد 6 ساعات وبيحوّل التواريخ لكائنات فيها دوال
        const real = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js?real=1");
        const Timestamp = real.Timestamp;
        const toPlain = (v) => {
            if (typeof v === 'function') return undefined;
            if (v === null || typeof v !== 'object') return v;
            if (Array.isArray(v)) return v.map(x => { const r = toPlain(x); return r === undefined ? null : r; });
            if (v instanceof Timestamp) return v;
            if (typeof v.seconds === 'number' && typeof v.nanoseconds === 'number' && typeof v.toDate === 'function') return new Timestamp(v.seconds, v.nanoseconds);
            if (Object.getPrototypeOf(v) !== Object.prototype) return v;
            const out = {};
            for (const k of Object.keys(v)) { const r = toPlain(v[k]); if (r !== undefined) out[k] = r; }
            return out;
        };
        window.__dupToPlain = toPlain;
        const snap = await real.getDocs(collection(db, 'properties'));
        const allDocs = snap.docs.map(d => ({ id: d.id, ...d.data() }));
        // تطبيع أسماء العمارات والأكواد فقط (نفس منطق الدمج القديم)
        window.deduplicatePropertiesSmart(allDocs);

        // 🔒 تشديد شروط التكرار: نفس العمارة + نفس الكود + نفس المساحة + نفس السعر + نفس نوع الوحدة (الدور لا يُقارن لأن كتابته تختلف بين النسخ المكررة).
        // أي مجموعة فيها وحدات مختلفة (مساحة/سعر/نوع/دور) أو سعر صفر لا تُحذف أبداً، وتُعرض للمراجعة فقط.
        const nf = (s) => String(s || '').replace(/ال/g, '').replace(/[\s\-]/g, '');
        const sig = (p) => [Number(p.size) || 0, Number(p.price) || 0, Number(p.unitPrice) || 0, nf(p.unitType)].join('|');
        const score = (p) => {
            let s = 0;
            if (p.status === 'تم البيع') s += 100; else if (p.status === 'تم الحجز') s += 80; else if (p.status === 'معلق') s += 40;
            if (p.buyerName && p.buyerName !== '-') s += 50;
            if (p.salesName && p.salesName !== '-') s += 50;
            if (Number(p.maintenancePrice) > 0) s += 25;
            if (Number(p.garagePrice) > 0) s += 20;
            if (p.paymentPlan && p.paymentPlan !== '-') s += 15;
            if (p.licenseFloor) s += 10;
            if (p.view && p.view !== '-') s += 10;
            return s;
        };
        const groups = new Map();
        allDocs.forEach(p => {
            if (!p || !p.id || p.status === 'محذوف' || p.isDeleted || p.isResaleObj) return;
            const na = String(p.area || '').trim().replace(/\s+/g, ' ').toLowerCase();
            const nc = String(p.code || '').trim().replace(/\s+/g, '').toLowerCase();
            if (!na || !nc) return;
            const k = na + '__' + nc;
            if (!groups.has(k)) groups.set(k, []);
            groups.get(k).push(p);
        });
        const dups = [];
        const review = [];
        const slim = (p) => ({ id: p.id, status: p.status, size: p.size, price: p.price, unitPrice: p.unitPrice, unitType: p.unitType, floor: p.floor });
        groups.forEach((list) => {
            if (list.length < 2) return;
            const bySig = new Map();
            list.forEach(p => { const s = sig(p); if (!bySig.has(s)) bySig.set(s, []); bySig.get(s).push(p); });
            const keepers = [];
            bySig.forEach((same, s) => {
                const priced = (Number(same[0].price) || 0) > 0;
                if (same.length < 2 || !priced) { same.forEach(p => keepers.push(p)); return; }
                same.sort((x, y) => score(y) - score(x));
                const winner = { ...same[0] };
                for (let i = 1; i < same.length; i++) {
                    const loser = same[i];
                    if (!(Number(winner.maintenancePrice) > 0) && Number(loser.maintenancePrice) > 0) winner.maintenancePrice = loser.maintenancePrice;
                    if (!(Number(winner.garagePrice) > 0) && Number(loser.garagePrice) > 0) winner.garagePrice = loser.garagePrice;
                    if ((!winner.paymentPlan || winner.paymentPlan === '-') && loser.paymentPlan && loser.paymentPlan !== '-') winner.paymentPlan = loser.paymentPlan;
                    if (!winner.licenseFloor && loser.licenseFloor) winner.licenseFloor = loser.licenseFloor;
                    if ((!winner.view || winner.view === '-') && loser.view && loser.view !== '-') winner.view = loser.view;
                    if (!winner.buyerName && loser.buyerName) winner.buyerName = loser.buyerName;
                    if (!winner.salesName && loser.salesName) winner.salesName = loser.salesName;
                }
                for (let i = 1; i < same.length; i++) dups.push({ loserId: same[i].id, winnerId: same[0].id, mergedData: winner, loserDoc: same[i], winnerBefore: same[0] });
                keepers.push(same[0]);
            });
            if (keepers.length > 1) review.push({ area: keepers[0].area, code: keepers[0].code, docs: keepers.map(slim) });
        });
        window._duplicatePropsToClean = dups;
        window._duplicateReview = review;

        // نسخة احتياطية كاملة من النسخ المحذوفة (والفائزة قبل التعديل) + قائمة المراجعة
        window.__dupBackupJson = () => JSON.stringify({
            createdAt: new Date().toISOString(),
            note: 'backup of properties docs before duplicate cleanup (losers deleted, winners updated). Timestamps as {__ts:[seconds,nanoseconds]}',
            losers: dups.map(d => ({ id: d.loserId, winnerId: d.winnerId, data: d.loserDoc })),
            winnersBefore: Array.from(new Map(dups.map(d => [d.winnerId, d.winnerBefore])).values()),
            reviewNotDeleted: review
        }, function (k, v) {
            const raw = this[k];
            if (raw && typeof raw === 'object' && typeof raw.seconds === 'number' && typeof raw.nanoseconds === 'number') return { __ts: [raw.seconds, raw.nanoseconds] };
            return v;
        });

        if (dups.length === 0) {
            if (review.length) window.showToast(`لا توجد نسخ مكررة مؤكدة. ${review.length} وحدة بنفس الكود لكنها مختلفة (مساحة/سعر/نوع) وتحتاج مراجعة يدوية ولن يتم حذفها.`, 'info');
            else window.showToast('✨ قاعدة البيانات نظيفة تماماً ولا توجد أي وحدات مكررة!', 'success');
            return;
        }

        if (!confirm(`🔍 تم اكتشاف (${dups.length}) نسخة مكررة مؤكدة (نفس العمارة والكود والمساحة والسعر ونوع الوحدة).\n\n` + (review.length ? `⚠️ ${review.length} مجموعة بنفس الكود لكن بوحدات مختلفة (مساحة/سعر/نوع) لن تُلمس وتحتاج مراجعتك.\n\n` : '') + `سيتم تنزيل ملف نسخة احتياطية بالنسخ المحذوفة أولاً، ثم دمج الصيانة والبيانات في النسخة الأساسية وحذف النسخ المكررة نهائياً من الفايربيز. هل تريد المتابعة؟`)) return;

        // نسخة احتياطية تُنزّل قبل أي حذف، ولو فشلت التنزيلة نوقف العملية
        try {
            const blob = new Blob([window.__dupBackupJson()], { type: 'application/json' });
            const a = document.createElement('a');
            a.href = URL.createObjectURL(blob);
            a.download = 'properties_duplicates_backup_' + new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-') + '.json';
            document.body.appendChild(a); a.click(); a.remove();
            await new Promise(r => setTimeout(r, 800));
        } catch (e) { return alert('تعذر حفظ النسخة الاحتياطية، تم إيقاف التنظيف ولم يُحذف شيء: ' + e.message); }

        let batch = writeBatch(db);
        let ops = 0;
        const commits = [];

        for (const item of dups) {
            const { id, ...rawWinnerData } = item.mergedData;
            const cleanWinnerData = toPlain(rawWinnerData);
            batch.update(doc(db, 'properties', item.winnerId), cleanWinnerData);
            batch.delete(doc(db, 'properties', item.loserId));
            ops += 2;
            if (ops >= 400) {
                commits.push(batch.commit());
                batch = writeBatch(db);
                ops = 0;
            }
        }
        if (ops > 0) commits.push(batch.commit());
        await Promise.all(commits);
        // الكاش المحلي لقائمة الوحدات بقى قديم بعد الحذف: نمسحه عشان ما تظهرش النسخ المحذوفة
        try { Object.keys(localStorage).forEach(k => { if (k.indexOf('aqari_demo1e387::aqari_fcache_v3_col:properties') === 0 || k.indexOf('aqari_demo1e387::aqari_sold_booked_cache_') === 0) localStorage.removeItem(k); }); } catch (_) {}

        { const gone = new Set(dups.map(x => x.loserId)); window.dataStore = window.deduplicatePropertiesSmart(allDocs.filter(d => !gone.has(d.id))); }
        if (window.renderTable) window.renderTable();
        window.showToast(`✅ تم دمج وتنظيف (${dups.length}) وحدة مكررة من قاعدة البيانات بنجاح!`, 'success');
    } catch (e) {
        console.error(e);
        alert('حدث خطأ أثناء تنظيف المكرر: ' + e.message);
    } finally {
        if (window.hideLoader) window.hideLoader();
    }
};

window.toggleAllStatusView = async () => {    window.showAllStatuses = !window.showAllStatuses;
    const btn = document.getElementById('viewAllStatusBtn');
    
    if (window.showAllStatuses) {
        if (btn) {
            btn.innerText = 'إخفاء المباع والمحجوز 🚫';
            btn.classList.replace('bg-slate-50', 'bg-slate-800');
            btn.classList.replace('text-slate-700', 'text-white');
        }
        
        if(window.showLoader) window.showLoader();
        try {
            const { collection, getDocs, query, where } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
            const q = query(collection(db, 'properties'), where('status', 'in', ['تم البيع', 'تم الحجز']));
            const snap = await getDocs(q);
            
            // 💡 دمج ذكي باستخدام الـ ID (Map) لمنع تكرار أي وحدة في الجدول مستقبلاً
            const uniqueMap = new Map();
            (window.dataStore || []).forEach(p => {
                if (p && p.id && p.status !== 'تم البيع' && p.status !== 'تم الحجز') {
                    uniqueMap.set(p.id, p);
                }
            });
            snap.docs.forEach(d => {
                uniqueMap.set(d.id, { id: d.id, ...d.data() });
            });
            window.dataStore = Array.from(uniqueMap.values());
            
        } catch(e) { console.error("Error fetching sold properties:", e); }
        if(window.hideLoader) window.hideLoader();
        
    } else {
        if (btn) {
            btn.innerText = 'إظهار المباع والمحجوز 👁️';
            btn.classList.replace('bg-slate-800', 'bg-slate-50');
            btn.classList.replace('text-white', 'text-slate-700');
        }
    }
    
    if(window.renderTable) window.renderTable();
};

window.resetFilters = () => {
    window.showOnlyAvailable = false;
    window.showCommercialOnly = false;
    window.showAllStatuses = false;
    if (document.getElementById('viewAllStatusBtn')) {
        document.getElementById('viewAllStatusBtn').innerText = 'إظهار المباع والمحجوز 👁️';
        document.getElementById('viewAllStatusBtn').className = "bg-slate-50 text-slate-700 border border-slate-200 hover:bg-slate-100 px-4 py-2.5 rounded-xl text-xs font-black transition whitespace-nowrap shadow-sm";
    }
    window.activeTab = 'الكل';
   if(document.getElementById('searchBox')) document.getElementById('searchBox').value = '';
    if(window.renderTable) window.renderTable();
    window.updateAvailableFilterBtnLabel();
};

window.updateInventorySummary = (filteredData) => {
    const target = document.getElementById('inventorySummary');
    if(!target) return;
    const total = filteredData.length;
    const visible = filteredData.filter(p => p.status === 'متاح').length;
    const holds = filteredData.filter(p => p.status === 'معلق').length;
    const reserved = filteredData.filter(p => p.status === 'تم الحجز').length;
    const sold = filteredData.filter(p => p.status === 'تم البيع').length;
    target.innerHTML = `عرض ${total} وحدة · متاح ${visible} · معلّق ${holds} · محجوز ${reserved} · مبيع ${sold}`;
};

window.deleteProperty = async (id, code) => {
    if(confirm(`هل أنت متأكد من حذف الوحدة كود ${code}؟ (سيتم نقلها للأرشيف ولن تُحذف نهائياً)`)) {
        try {
            const { doc, updateDoc, serverTimestamp } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");

            // تحديث الحالة بدلاً من الحذف النهائي (Soft Delete)
            await updateDoc(doc(db, 'properties', id), { 
                status: 'محذوف',
                isDeleted: true,
                deletedAt: serverTimestamp(),
                deletedBy: window.currentAgentName || 'مجهول'
            });

            // الوحدة المحذوفة تتشال كمان من كاش المباع والمحجوز (في الذاكرة وفي المتصفح) عشان نسخة قديمة منها ماترجعش
            try {
                if (window.soldAndBookedCache instanceof Map) window.soldAndBookedCache.delete(id);
                const ck = 'aqari_demo1e387::aqari_sold_booked_cache_v5';
                const raw = localStorage.getItem(ck);
                if (raw) { const arr = JSON.parse(raw); if (Array.isArray(arr)) localStorage.setItem(ck, JSON.stringify(arr.filter(x => x && x.id !== id))); }
                if (typeof window.renderTable === 'function') window.renderTable();
            } catch (_) {}

            if(window.addLog) window.addLog(`تم نقل الوحدة كود ${code} إلى سلة المهملات`);
            if(window.showToast) window.showToast('تم الحذف (نقل للأرشيف) بنجاح ✔️', 'success');
        } catch (error) {
            alert("حدث خطأ أثناء الحذف: " + error.message);
        }
    }
};
window.__renderTableNow = () => {
    const tbody = document.getElementById('propertiesList'); 
    if(!tbody) return;
    const rowHtml = [];
    const term = document.getElementById('searchBox') ? document.getElementById('searchBox').value.trim().toLowerCase() : '';
    
    if(document.getElementById('commToggleBtn')) {
        document.getElementById('commToggleBtn').classList.toggle('hidden', activeTab === 'الكل' || activeTab === 'التجاري العام 🏢');
    }
    if(typeof window.updateAvailableFilterBtnLabel === 'function') window.updateAvailableFilterBtnLabel();

    // 💡 دمج كاش المباع والمحجوز داخل dataStore قبل فلتر عدم التكرار حتى تظهر الإحصائيات الفعلية (204 متاح / 12 مبيعات) فوراً دون الحاجة للضغط على "إظهار المباع والمحجوز"
    let rawList = Array.isArray(window.dataStore) ? [...window.dataStore] : [];
    /* من فين جت بيانات الوحدات دي؟ لو من لقطة الجلسة (15 دقيقة) أو من قراءة أقدم من كاش المباع،
       مينفعش نشيل بيها وحدة من كاش المباع: كانت بترجّع الوحدة المباعة "متاح" بعد أي ريلود. */
    const __propsDataTs = Number(window.__propsDataTs || 0);
    let __soldCacheTs = 0;
    try { __soldCacheTs = Number(localStorage.getItem('aqari_demo1e387::aqari_sold_booked_cache_ts_v5') || 0); } catch (e) {}
    const __propsIsNewer = !__propsDataTs || __propsDataTs > __soldCacheTs;
    if (window.soldAndBookedCache && window.soldAndBookedCache.size > 0) {
        const byId = new Map();
        let cacheCleaned = false;
        rawList.forEach(p => { if (p && p.id) byId.set(p.id, p); });
        window.soldAndBookedCache.forEach((val, id) => {
            const existing = byId.get(id);
            // وحدة محذوفة (علامة حذف في النسخة الحية أو في نسخة الكاش): ماتظهرش، وتتشال من الكاش
            const isGone = (x) => !!x && (x.isDeleted === true || x.status === 'محذوف' || !!x.deletedAt);
            if (isGone(existing) || isGone(val)) {
                window.soldAndBookedCache.delete(id);
                byId.delete(id);
                cacheCleaned = true;
                return;
            }
            // 🔥 إذا كانت الشقة موجودة في المستمع الحي بحالة "متاح" أو "معلق"، فهذا يعني أنه تم كنسلتها! نحذفها فوراً من كاش المباع ولا نكتب فوقها أبداً
            if (__propsIsNewer && existing && (existing.status === 'متاح' || existing.status === 'معلق')) {
                window.soldAndBookedCache.delete(id);
                cacheCleaned = true;
            } else {
                byId.set(id, { ...(existing || {}), ...val });
            }
        });
        if (cacheCleaned) {
            try {
                localStorage.setItem('aqari_demo1e387::aqari_sold_booked_cache_v5', JSON.stringify(Array.from(window.soldAndBookedCache.values())));
                localStorage.setItem('aqari_demo1e387::aqari_sold_booked_cache_ts_v5', String(Date.now()));
            } catch (_) {}
        }
        rawList = Array.from(byId.values());
    }

    window.dataStore = window.deduplicatePropertiesSmart(rawList);
    let combinedDataStore = [...window.dataStore];
    if (typeof window.showCommercialOnly === 'undefined') window.showCommercialOnly = false;

    let filtered = combinedDataStore.filter(p => {
        if (p.isResaleOnly) return false;
        if (window.hiddenBuildingsStore && window.hiddenBuildingsStore.includes(p.area) && window.currentUserRole !== 'admin' && !(window.myPermissions && window.myPermissions.canHideBuildings)) return false;

        // 💡 إظهار كل الحالات (متاح + معلق + محجوز + مباع) افتراضياً للجميع، وتطبيق فلتر "المتاح فقط" عند تفعيله فقط
        if (typeof window.showOnlyAvailable !== 'undefined' && window.showOnlyAvailable) {
            if (window.currentUserRole === 'sales') {
                if (!(p.status && (p.status.includes('متاح') || p.status === 'معلق'))) return false;
            } else {
                if (!(p.status && p.status.includes('متاح'))) return false;
            }
        }

        const isComm = ['officialFloor', 'floor', 'unitType'].some(field =>
            window.commKeywords.some(keyword => String(p[field] || '').includes(keyword))
        );
        
        if (activeTab === 'التجاري العام 🏢') {
            if (!isComm) return false;
        } else if (activeTab !== 'الكل') {
            if (p.area !== activeTab) return false;
            if (window.showCommercialOnly !== isComm) return false;
        } else {
            if (window.showCommercialOnly !== isComm) return false;
        }

        if (!term) return true;
        if (p.code?.toLowerCase().includes(term)) return true;

        const searchNum = parseFloat(term);
        if (!isNaN(searchNum)) {
            if (typeof searchMode !== 'undefined') {
                if (searchMode === 'size') {
                    const unitSize = parseFloat(p.size) || 0;
                    return (unitSize >= searchNum - 10 && unitSize <= searchNum + 10);
                } else if (searchMode === 'price') {
                    let unitPrice = Number(p.price) || 0;
                    if (typeof p.price === 'string') unitPrice = Number(p.price.replace(/[^0-9\.]+/g, "")) || 0;
                    return (unitPrice >= searchNum - 200000 && unitPrice <= searchNum + 200000);
                }
            }
        }
        return (p.area?.toLowerCase().includes(term) || p.code?.toLowerCase().includes(term));
    });

    filtered.sort((a, b) => {
        const getOrder = (val) => {
            const str = (val || "").toString().trim();
            if (str.includes("بدروم")) return -1;
            if (str.includes("أرضي") || str.includes("ارضي") || str.includes("الارضي")) return 0;
            if (str.includes("اول") || str.includes("الأول") || str.includes("الاول")) return 1;
            if (str.includes("ثاني") || str.includes("الثاني") || str.includes("ثانى")) return 2;
            if (str.includes("ثالث") || str.includes("الثالث")) return 3;
            if (str.includes("رابع") || str.includes("الرابع")) return 4;
            if (str.includes("خامس") || str.includes("الخامس")) return 5;
            if (str.includes("سادس") || str.includes("السادس")) return 6;
            let n = parseInt(str.replace(/[^0-9]/g, ''));
            return isNaN(n) ? 99 : n;
        };
        
        if (a.area !== b.area) return (a.area || "").localeCompare(b.area || "");
        let floorDiff = getOrder(a.officialFloor || a.floor) - getOrder(b.officialFloor || b.floor);
        if (floorDiff !== 0) return floorDiff;
        return (parseFloat(a.size) || 0) - (parseFloat(b.size) || 0);
    });
        
    let currentFloorGroup = null; 
    const normalizeFloorTitle = (f) => {
        let s = String(f || 'غير محدد').trim();
        if (s.includes('بدروم')) return 'البدروم';
        if (s.includes('أرضي') || s.includes('ارضي') || s.includes('الارضي') || s.includes('الأرضي')) return 'الدور الأرضي';
        if (s.includes('أول') || s.includes('اول') || s.includes('الاول') || s.includes('الأول')) return 'الدور الأول';
        if (s.includes('ثاني') || s.includes('الثاني') || s.includes('ثانى') || s.includes('الثانى')) return 'الدور الثاني';
        if (s.includes('ثالث') || s.includes('الثالث')) return 'الدور الثالث';
        if (s.includes('رابع') || s.includes('الرابع')) return 'الدور الرابع';
        if (s.includes('خامس') || s.includes('الخامس')) return 'الدور الخامس';
        if (s.includes('سادس') || s.includes('السادس')) return 'الدور السادس';
        return s;
    };

    filtered.forEach(item => {
        let floorName = normalizeFloorTitle(item.officialFloor || item.floor || 'غير محدد');
        
        if (floorName !== currentFloorGroup && activeTab !== 'التجاري العام 🏢' && activeTab !== 'الكل') {
            currentFloorGroup = floorName;
            rowHtml.push(`
            <tr class="bg-slate-200/70 dark:bg-slate-800/90 pointer-events-none border-y border-slate-300 dark:border-slate-700">
                <td colspan="100%" class="py-1.5 px-4">
                    <div class="flex items-center gap-2 pointer-events-auto">
                        <span class="w-1.5 h-4 rounded-full bg-indigo-600 dark:bg-indigo-400"></span>
                        <h3 class="font-black text-slate-800 dark:text-slate-100 text-[12.5px]">
                            وحدات <span class="text-indigo-700 dark:text-indigo-300">${floorName}</span>
                        </h3>
                    </div>
                </td>
            </tr>`);
        }

        let displayStatus = item.status || 'متاح';
        let statusBadge = '';
        if (displayStatus.includes('متاح')) {
            statusBadge = `<span onclick="window.openStatusModal(${window.escapeHtml(JSON.stringify(String((item.id) ?? '')))}, ${window.escapeHtml(JSON.stringify(String((item.buyerName || '') ?? '')))}, ${window.escapeHtml(JSON.stringify(String((item.buyerPhone || '') ?? '')))}, ${window.escapeHtml(JSON.stringify(String((item.salesName || '') ?? '')))})" class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11.5px] font-black bg-emerald-100/90 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800/60 cursor-pointer hover:opacity-85 transition"><span class="w-2 h-2 rounded-full bg-emerald-500"></span>متاح</span>`;
        } else if (displayStatus === 'تم الحجز') {
            statusBadge = `<span onclick="window.openStatusModal(${window.escapeHtml(JSON.stringify(String((item.id) ?? '')))}, ${window.escapeHtml(JSON.stringify(String((item.buyerName || '') ?? '')))}, ${window.escapeHtml(JSON.stringify(String((item.buyerPhone || '') ?? '')))}, ${window.escapeHtml(JSON.stringify(String((item.salesName || '') ?? '')))})" class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11.5px] font-black bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300 border border-amber-300 dark:border-amber-800/60 cursor-pointer hover:opacity-85 transition"><span class="w-2 h-2 rounded-full bg-amber-500"></span>محجوز</span>`;
        } else if (displayStatus === 'معلق') {
            statusBadge = `<span onclick="window.openStatusModal(${window.escapeHtml(JSON.stringify(String((item.id) ?? '')))}, ${window.escapeHtml(JSON.stringify(String((item.buyerName || '') ?? '')))}, ${window.escapeHtml(JSON.stringify(String((item.buyerPhone || '') ?? '')))}, ${window.escapeHtml(JSON.stringify(String((item.salesName || '') ?? '')))})" class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11.5px] font-black bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border border-slate-300 dark:border-slate-700 cursor-pointer hover:opacity-85 transition"><span class="w-2 h-2 rounded-full bg-slate-500"></span>معلق</span>`;
        } else {
            statusBadge = `<span onclick="window.openStatusModal(${window.escapeHtml(JSON.stringify(String((item.id) ?? '')))}, ${window.escapeHtml(JSON.stringify(String((item.buyerName || '') ?? '')))}, ${window.escapeHtml(JSON.stringify(String((item.buyerPhone || '') ?? '')))}, ${window.escapeHtml(JSON.stringify(String((item.salesName || '') ?? '')))})" class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11.5px] font-black bg-rose-100 text-rose-800 dark:bg-rose-950/70 dark:text-rose-300 border border-rose-300 dark:border-rose-800/60 cursor-pointer hover:opacity-85 transition"><span class="w-2 h-2 rounded-full bg-rose-500"></span>مباع</span>`;
        }

        let floorDisplay = `<span class="font-extrabold text-slate-800 dark:text-slate-100 text-[13px]">${item.officialFloor || item.floor || '-'}</span>`;
        if(item.licenseFloor && item.licenseFloor !== item.officialFloor) {
            floorDisplay += ` <span class="text-[11px] text-slate-500 dark:text-slate-400 font-bold">(${item.licenseFloor})</span>`;
        }

        let maintGarageText = '';
        if (Number(item.maintenancePrice) > 0 || Number(item.garagePrice) > 0) {
            maintGarageText = `<div class="flex flex-row items-center justify-center gap-1.5 text-[12px] font-bold text-slate-600 dark:text-slate-300 whitespace-nowrap">`;
            if (Number(item.maintenancePrice) > 0) maintGarageText += `<span>صيانة: <b class="eng-num text-slate-800 dark:text-slate-100">${window.formatMoney(item.maintenancePrice)}</b></span>`;
            if (Number(item.maintenancePrice) > 0 && Number(item.garagePrice) > 0) maintGarageText += `<span class="text-slate-300 dark:text-slate-600">|</span>`;
            if (Number(item.garagePrice) > 0) maintGarageText += `<span>جراج: <b class="eng-num text-slate-800 dark:text-slate-100">${window.formatMoney(item.garagePrice)}</b></span>`;
            maintGarageText += `</div>`;
        } else {
            maintGarageText = `<span class="text-slate-400">-</span>`;
        }

        rowHtml.push(`<tr class="erp-unit-row border-b border-slate-200/90 dark:border-slate-800 text-center text-[13px] transition font-bold text-slate-700 dark:text-slate-200 align-middle">
            <td class="py-2.5 px-2 text-center align-middle"><input type="checkbox" value="${item.id}" onchange="window.handleCheckboxSelection()" class="prop-checkbox w-4 h-4 cursor-pointer accent-blue-600 rounded"></td>
            
            <td class="py-2.5 px-2.5 text-center align-middle font-black text-slate-900 dark:text-white eng-num whitespace-nowrap text-[13.5px]">
                <div class="flex items-center justify-center gap-1.5">
                    ${(window.currentUserRole === 'admin' || (window.myPermissions && window.myPermissions.canToggleHotDeal)) && !item.isResaleObj ? `<button onclick="window.toggleHotDeal(${window.escapeHtml(JSON.stringify(String((item.id) ?? '')))}, ${!!item.isHotDeal})" class="text-xs transition-all ${item.isHotDeal ? 'text-amber-500 scale-110' : 'text-slate-300 dark:text-slate-600 hover:text-amber-400'} no-print" title="تمييز كوحدة لقطة">★</button>` : (item.isHotDeal ? '<span class="text-amber-500 text-xs">★</span>' : '')}
                    <span>${window.escapeHtml(item.code)}</span>
                </div>
            </td>
            
            <td class="py-2.5 px-2 text-center align-middle whitespace-nowrap font-extrabold text-slate-700 dark:text-slate-300 text-[13px]">${window.escapeHtml(item.area)}</td>
            <td class="py-2.5 px-2 text-center align-middle text-amber-700 dark:text-amber-400 font-extrabold text-[12px] whitespace-nowrap">${window.escapeHtml(item.view || '-')}</td>
            <td ${window.myPermissions && window.myPermissions.canEditProp && !item.isResaleObj ? `onclick="window.startEditFinish(${window.escapeHtml(JSON.stringify(String((item.id) ?? '')))})"` : ''} class="py-2.5 px-2 text-center align-middle text-slate-600 dark:text-slate-300 text-[12.5px] whitespace-nowrap ${window.myPermissions && window.myPermissions.canEditProp && !item.isResaleObj ? 'cursor-pointer hover:text-indigo-600' : ''}">${item.finish || 'طوب أحمر'}</td>
            <td class="py-2.5 px-2 text-center align-middle whitespace-nowrap font-black text-slate-900 dark:text-white eng-num text-[13.5px]">${item.size} <span class="text-[11px] font-bold text-slate-500">م²</span></td>
            <td class="py-2.5 px-2 text-center align-middle whitespace-nowrap">${floorDisplay}</td>
            <td class="py-2.5 px-2 text-center align-middle whitespace-nowrap font-bold text-slate-700 dark:text-slate-300 text-[12px]">${window.escapeHtml(item.paymentPlan || '-')}</td>
            <td class="py-2.5 px-2 text-center align-middle font-black text-emerald-700 dark:text-emerald-400 eng-num whitespace-nowrap text-[13.5px]">${window.formatMoney(item.unitPrice || 0)} ج</td>
            <td class="py-2.5 px-2 text-center align-middle whitespace-nowrap"><span onclick="window.openCalc(${item.price}, ${window.escapeHtml(JSON.stringify(String((item.code) ?? '')))}, ${window.escapeHtml(JSON.stringify(String((item.area) ?? '')))}, ${item.size})" class="font-black text-blue-800 dark:text-blue-400 cursor-pointer hover:underline eng-num text-[14px] transition">${window.formatMoney(item.price)} ج</span></td>
            <td class="py-2.5 px-2 text-center align-middle whitespace-nowrap">${maintGarageText}</td>
            <td class="py-2.5 px-2 text-center align-middle whitespace-nowrap">${statusBadge}</td>
            
            <td class="py-2 px-2 text-center align-middle whitespace-nowrap">
                <div class="inline-flex items-center justify-center gap-1.5">
                    ${!item.isResaleObj ? (() => {
                        let actions = '';
                        const canChangeAny = (window.currentUserRole === 'admin' || window.myPermissions?.canChangeStatus);
                        if (canChangeAny) {
                            actions += `<select onchange="window.currentStatusPropId = ${window.escapeHtml(JSON.stringify(String((item.id) ?? '')))}; window.handleStatusChangeTrigger(${window.escapeHtml(JSON.stringify(String((item.id) ?? '')))}, this.value, ${window.escapeHtml(JSON.stringify(String((item.code) ?? '')))})" class="border border-slate-300 dark:border-slate-600 rounded-lg text-[11.5px] py-1 px-2 h-7 font-black bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 outline-none cursor-pointer shadow-sm hover:border-blue-500 transition">
                                <option value="متاح" ${item.status === 'متاح' ? 'selected' : ''}>متاح</option>
                                <option value="معلق" ${item.status === 'معلق' ? 'selected' : ''}>معلق</option>
                                <option value="تم الحجز" ${item.status === 'تم الحجز' ? 'selected' : ''}>حجز</option>
                                <option value="تم البيع" ${item.status === 'تم البيع' ? 'selected' : ''}>بيع</option>
                            </select>`;
                        }
                        if ((window.currentUserRole === 'admin' || window.myPermissions?.isTeamLeader) && (item.status === 'متاح' || item.status === 'معلق')) {
                            actions += `<button onclick="window.openTLRequestModal(${window.escapeHtml(JSON.stringify(String((item.id) ?? '')))}, ${window.escapeHtml(JSON.stringify(String((item.code) ?? '')))}, ${item.price})" class="text-[11px] px-2.5 h-7 bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border border-amber-300 dark:border-amber-800/60 rounded-lg font-black hover:bg-amber-500 hover:text-white transition no-print">استثناء</button>`;
                        }
                        return actions;
                    })() : ''}

                    ${(window.myPermissions?.canEditPrice || window.myPermissions?.canDeleteProp || window.myPermissions?.canAddResale || window.currentUserRole === 'admin') && !item.isResaleObj ? `
                    <div class="inline-flex items-center gap-0.5 bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 h-7 rounded-lg border border-slate-200 dark:border-slate-700">
                        ${window.currentUserRole === 'admin' || window.myPermissions?.canManageBrokerPortal ? `<button onclick="window.toggleBrokerPublish(${window.escapeHtml(JSON.stringify(String((item.id) ?? '')))},${!!item.isPublishedForBroker})" title="نشر/إخفاء في بوابة الوسطاء" class="p-1 rounded transition text-[11px] ${item.isPublishedForBroker ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300' : 'text-slate-500 hover:bg-white dark:hover:bg-slate-700'}">🌐</button>` : ''}
                        ${window.currentUserRole === 'admin' ? `<button onclick="window.openUnitTimeline(${window.escapeHtml(JSON.stringify(String((item.id) ?? '')))}, ${window.escapeHtml(JSON.stringify(String((item.code) ?? '')))})" title="السجل الزمني للوحدة" class="p-1 text-slate-500 hover:bg-white dark:hover:bg-slate-700 rounded transition text-[11px]">📜</button>` : ''}
                        ${window.currentUserRole === 'admin' || window.myPermissions?.canAddResale ? `<button onclick="window.transferToResale(${window.escapeHtml(JSON.stringify(String((item.id) ?? '')))})" title="نقل الوحدة لقسم الريسيل" class="p-1 text-slate-500 hover:bg-white dark:hover:bg-slate-700 rounded transition text-[11px]">🔄</button>` : ''}
                        ${window.myPermissions?.canEditPrice ? `<button onclick="window.openEditPrice(${window.escapeHtml(JSON.stringify(String((item.id) ?? '')))}, ${item.price}, ${window.escapeHtml(JSON.stringify(String((item.code) ?? '')))})" title="تعديل الأسعار" class="p-1 text-slate-500 hover:bg-white dark:hover:bg-slate-700 rounded transition text-[11px]">✏️</button>` : ''}
                        ${window.myPermissions?.canDeleteProp ? `<button onclick="window.deleteProperty(${window.escapeHtml(JSON.stringify(String((item.id) ?? '')))}, ${window.escapeHtml(JSON.stringify(String((item.code) ?? '')))})" title="حذف (نقل للأرشيف)" class="p-1 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-900/40 rounded transition text-[11px]">🗑️</button>` : ''}
                    </div>` : ''}
                </div>
            </td>
        </tr>`);
    });
    
    /* رسم على مرحلتين: أول 40 صف فوراً عشان الجدول يبان بسرعة، والباقي على دفعات في وقت
       فراغ المتصفح. نفس الصفوف ونفس الترتيب، بس الجهاز الضعيف مش بيستنى بناء كل الصفوف قبل أول رسم. */
    const FIRST_PAINT_ROWS = 40, ROW_CHUNK = 60;
    window.__aqariRenderGen = (window.__aqariRenderGen || 0) + 1;
    const renderGen = window.__aqariRenderGen;
    tbody.innerHTML = rowHtml.slice(0, FIRST_PAINT_ROWS).join('');
    if (rowHtml.length > FIRST_PAINT_ROWS) {
        let ri = FIRST_PAINT_ROWS;
        const pumpRows = () => {
            if (renderGen !== window.__aqariRenderGen) return;
            if (ri >= rowHtml.length) return;
            tbody.insertAdjacentHTML('beforeend', rowHtml.slice(ri, ri + ROW_CHUNK).join(''));
            ri += ROW_CHUNK;
            if (ri < rowHtml.length) {
                if (window.requestIdleCallback) window.requestIdleCallback(pumpRows, { timeout: 300 });
                else setTimeout(pumpRows, 16);
            }
        };
        if (window.requestIdleCallback) window.requestIdleCallback(pumpRows, { timeout: 300 });
        else setTimeout(pumpRows, 16);
    }
    if(typeof window.updateInventorySummary === 'function') window.updateInventorySummary(filtered);
    if(typeof window.renderKanbanBoard === 'function') window.renderKanbanBoard(filtered);
    if(typeof window.renderTabs === 'function') window.renderTabs();
    if(typeof window.updateDashboardPulse === 'function') window.updateDashboardPulse();
    if(typeof window.renderHotDeals === 'function') window.renderHotDeals(); 
};

// جدولة إعادة رسم الجدول: عشرات الأماكن بتنادي renderTable (إشعارات فايرستور، فلاتر، بحث...)
// وكان كل نداء بيبني مئات الصفوف من الأول حتى لو النداءات ورا بعضها في نفس اللحظة،
// فالجهاز الضعيف كان بيتجمد (Page Unresponsive). هنا الطلبات المتتالية بتتجمع في
// رسمة واحدة بحد أقصى كل 120 مللي ثانية — نفس الشكل والبيانات بالظبط، بس بدون تكرار.
(function () {
    /* جدولة واحدة لكل الرسمات: أي نداء لـrenderTable بيتجمّع مع اللي بعده في رسمة واحدة
       بعد 250 مللي ثانية من آخر نداء. مفيش نداء بيعدّي مباشرة على __renderTableNow،
       فانفجار الأحداث (نبضات/دلتا/إشعارات) بيبقى رسمة واحدة مش رسمة لكل حدث. */
    const RENDER_DEBOUNCE_MS = 250;
    let timer = null, dirty = false, lastRun = 0;
    window.renderTable = () => {
        dirty = true;
        if (timer) return;
        const wait = Math.max(0, RENDER_DEBOUNCE_MS - (Date.now() - lastRun));
        timer = setTimeout(() => {
            timer = null;
            if (!dirty) return;
            dirty = false;
            lastRun = Date.now();
            try { window.__renderTableNow(); } catch (e) { console.error('renderTable failed:', e); }
        }, wait);
    };
})();
// ==========================================
// 🚀 لوحة الحالات التفاعلية (Kanban Board)
// ==========================================

window.currentViewMode = 'table'; // الوضع الافتراضي

window.toggleViewMode = () => {
    const btn = document.getElementById('viewToggleBtn');
    const tableContainer = document.getElementById('tableViewContainer');
    const kanbanContainer = document.getElementById('kanbanViewContainer');

    if (window.currentViewMode === 'table') {
        window.currentViewMode = 'kanban';
        btn.innerHTML = 'عرض الجدول 📋';
        btn.classList.replace('bg-purple-600', 'bg-slate-700');
        btn.classList.replace('hover:bg-purple-700', 'hover:bg-slate-800');

        tableContainer.classList.remove('block');
        tableContainer.classList.add('hidden');

        kanbanContainer.classList.remove('hidden');
        kanbanContainer.classList.add('flex');
    } else {
        window.currentViewMode = 'table';
        btn.innerHTML = 'لوحة الحالات 🗂️';
        btn.classList.replace('bg-slate-700', 'bg-purple-600');
        btn.classList.replace('hover:bg-slate-800', 'hover:bg-purple-700');

        kanbanContainer.classList.remove('flex');
        kanbanContainer.classList.add('hidden');

        tableContainer.classList.remove('hidden');
        tableContainer.classList.add('block');
    }
    if(window.renderTable) window.renderTable();
};

window.renderKanbanBoard = (filteredData) => {
    const container = document.getElementById('kanbanViewContainer');
    if (!container || window.currentViewMode !== 'kanban') return;

    // تعريف الأعمدة التفاعلية وألوانها
    const columns = [
        { id: 'متاح', title: 'متاح للبيع 🟢', color: 'bg-green-100 border-green-300 text-green-800' },
        { id: 'معلق', title: 'معلق (Hold) ⚪', color: 'bg-slate-200 border-slate-300 text-slate-800' },
        { id: 'تم الحجز', title: 'تم الحجز 🟡', color: 'bg-yellow-100 border-yellow-300 text-yellow-800' },
        { id: 'تم البيع', title: 'تم البيع 🔴', color: 'bg-red-100 border-red-300 text-red-800' }
    ];

    let html = '';
    columns.forEach(col => {
        // فلترة الكروت اللي تخص العمود ده
        const colItems = filteredData.filter(p => p.status === col.id);
        
        html += `
        <div class="flex flex-col min-w-[280px] w-[300px] bg-slate-50 border border-slate-200 rounded-2xl shadow-sm shrink-0 h-max">
            <div class="p-3 border-b border-slate-200 ${col.color} rounded-t-2xl font-black flex justify-between items-center shadow-sm">
                <span>${window.escapeHtml(col.title)}</span>
                <span class="bg-white/60 px-2 py-0.5 rounded-full text-[10px] shadow-inner">${colItems.length}</span>
            </div>
            <div class="p-3 flex flex-col gap-3 min-h-[150px] transition-all kanban-column" 
                 data-status="${col.id}" 
                 ondragover="window.kanbanDragOver(event)" 
                 ondrop="window.kanbanDrop(event, '${col.id}')" 
                 ondragleave="window.kanbanDragLeave(event)">
                ${colItems.map(item => window.generateKanbanCard(item)).join('')}
            </div>
        </div>`;
    });
    
    container.innerHTML = html;
};

window.generateKanbanCard = (item) => {
    const displayPrice = item.price > 0 ? `${Math.round(item.price).toLocaleString('en-US')}ج` : 'غير محدد';
    
    // الأمان: محدش يقدر يسحب الكارت إلا لو معاه صلاحية تغيير الحالة!
    const canDrag = (window.myPermissions.canChangeStatus || currentUserRole === 'admin') && !item.isResaleObj;
    const dragAttr = canDrag ? `draggable="true" ondragstart="window.kanbanDragStart(event, ${window.escapeHtml(JSON.stringify(String(item.id ?? "")))}, ${window.escapeHtml(JSON.stringify(String(item.code ?? "")))})" ondragend="window.kanbanDragEnd(event)"` : '';

    return `
    <div ${dragAttr} class="bg-white p-3 rounded-xl border border-slate-200 shadow-sm hover:shadow-md hover:border-blue-300 transition-all ${canDrag ? 'cursor-grab active:cursor-grabbing' : 'opacity-90 cursor-not-allowed'} relative group">
        <div class="flex justify-between items-start mb-2">
            <span class="font-black text-navy text-sm eng-num">${window.escapeHtml(item.code)}</span>
            <span class="text-[9px] bg-slate-100 px-1.5 py-0.5 rounded text-slate-500 font-bold border border-slate-200">${window.escapeHtml(item.area)}</span>
        </div>
        <div class="text-[10px] text-slate-500 mb-3 font-bold space-y-1 bg-slate-50 p-2 rounded-lg">
            <p class="flex justify-between"><span>📐 المساحة:</span> <span class="text-slate-700 font-black">${item.size}م</span></p>
            <p class="flex justify-between"><span>🏢 الدور:</span> <span class="text-slate-700 font-black">${item.officialFloor || item.floor || '-'}</span></p>
            ${item.paymentPlan ? `<p class="text-indigo-600 truncate mt-1">💳 ${window.escapeHtml(item.paymentPlan)}</p>` : ''}
        </div>
        <div class="flex justify-between items-center border-t border-slate-100 pt-2 mt-1">
            <span class="font-black text-green-700 eng-num text-xs">${displayPrice}</span>
            ${canDrag ? `<span class="text-[8px] bg-blue-50 text-blue-600 px-2 py-1 rounded font-bold opacity-0 group-hover:opacity-100 transition-opacity">اسحبني ✋</span>` : ''}
        </div>
    </div>`;
};

window.kanbanDragStart = (e, id, code) => {
    e.dataTransfer.setData('propId', id);
    e.dataTransfer.setData('propCode', code);
    setTimeout(() => { e.target.style.opacity = '0.4'; }, 0); // شكل الكارت وهو بيتسحب
};

window.kanbanDragEnd = (e) => {
    e.target.style.opacity = '1';
};

window.kanbanDragOver = (e) => {
    e.preventDefault();
    const column = e.target.closest('.kanban-column');
    if (column) column.classList.add('bg-blue-50', 'ring-2', 'ring-blue-300', 'ring-inset');
};

window.kanbanDragLeave = (e) => {
    const column = e.target.closest('.kanban-column');
    if (column) column.classList.remove('bg-blue-50', 'ring-2', 'ring-blue-300', 'ring-inset');
};

window.kanbanDrop = (e, newStatus) => {
    e.preventDefault();
    const column = e.target.closest('.kanban-column');
    if (column) column.classList.remove('bg-blue-50', 'ring-2', 'ring-blue-300', 'ring-inset');

    const id = e.dataTransfer.getData('propId');
    const code = e.dataTransfer.getData('propCode');

    if (!id) return;

    // نجيب بيانات الوحدة عشان نتأكد إن الحالة فعلاً اتغيرت
    const item = (window.dataStore || []).find(p => p.id === id);
    if (item && item.status !== newStatus) {
        // 🎯 اللحظة السحرية: نمرر الداتا لنفس الدالة اللي بتفتح المودال بتاع السيلز!
        window.currentStatusPropId = id;
        window.handleStatusChangeTrigger(id, newStatus, code);
    }
};  
    

