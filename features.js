    import { db, auth } from './firebase-config.js';
    import { collection, addDoc, updateDoc, doc, deleteDoc, setDoc, serverTimestamp, writeBatch, onSnapshot as __rawOnSnapshot, getDoc, getDocs, query, where, runTransaction, Timestamp } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";
const onSnapshot = (window.__aqariSnapWrap ? window.__aqariSnapWrap(__rawOnSnapshot, "features") : __rawOnSnapshot);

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

    // helper: escape text before inserting into innerHTML to mitigate XSS
    window.escapeHtml = (unsafe) => {
        if (unsafe === null || unsafe === undefined) return '';
        const s = String(unsafe);
        return s.replace(/[&<>"'`=\/]/g, function (c) {
            return ({
                '&': '&amp;',
                '<': '&lt;',
                '>': '&gt;',
                '"': '&quot;',
                "'": '&#39;',
                '`': '&#x60;',
                '=': '&#x3D;',
                '/': '&#x2F;'
            }[c]);
        });
    };

    window.toggleBrokerFields = (val) => {
        const brokerDiv = document.getElementById('brokerDetailsWrapper');
        if(brokerDiv) brokerDiv.style.display = (val === 'indirect') ? 'block' : 'none';

        const compDiv = document.getElementById('companySourceDetailsWrapper');
        if(compDiv) compDiv.style.display = (val === 'company') ? 'block' : 'none';
    };

    window.renderSavedCampaignsDatalist = () => {
        const dl = document.getElementById('savedCampaignsList');
        if (!dl) return;
        const list = window.savedCampaignsStore || [];
        dl.innerHTML = list.map(c => `<option value="${window.escapeHtml(c)}"></option>`).join('');
    };

    window.saveNewCampaignName = async () => {
        const input = document.getElementById('companyCampaignName');
        const name = input ? input.value.trim() : '';
        if (!name) return window.showToast('اكتب اسم الكامبين أولاً لحفظه!', 'error');

        if (!Array.isArray(window.savedCampaignsStore)) window.savedCampaignsStore = [];
        if (window.savedCampaignsStore.includes(name)) {
            return window.showToast('اسم الحملة محفوظ بالفعل في القائمة ✔️', 'info');
        }

        window.savedCampaignsStore.push(name);
        window.renderSavedCampaignsDatalist();

        try {
            await setDoc(doc(db, 'settings', 'companyConfig'), { savedCampaigns: window.savedCampaignsStore }, { merge: true });
            window.showToast(`✅ تم حفظ الحملة "${name}" في قائمتك بنجاح!`, 'success');
        } catch (e) {
            console.error(e);
            window.showToast('تم حفظ الحملة مؤقتاً لهذه الجلسة', 'info');
        }
    };

    window.toggleSecondSalesBox = (forceState) => {
        const box = document.getElementById('secondSalesBox');
        if (!box) return;
        const show = typeof forceState === 'boolean' ? forceState : (box.style.display === 'none' || box.style.display === '');
        box.style.display = show ? 'block' : 'none';
        if (!show) {
            if (document.getElementById('secondSalesName')) document.getElementById('secondSalesName').value = '';
            if (document.getElementById('sharedFirstPct')) document.getElementById('sharedFirstPct').value = 50;
            if (document.getElementById('sharedSecondPct')) document.getElementById('sharedSecondPct').value = 50;
            if (document.getElementById('sharedCommFirstPct')) document.getElementById('sharedCommFirstPct').value = 50;
            if (document.getElementById('sharedCommSecondPct')) document.getElementById('sharedCommSecondPct').value = 50;
        }
    };

    window.syncSharedSplit = (type, changedIdx) => {
        const firstId = type === 'target' ? 'sharedFirstPct' : 'sharedCommFirstPct';
        const secondId = type === 'target' ? 'sharedSecondPct' : 'sharedCommSecondPct';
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

   window.importExcel = (e) => {
        if (typeof XLSX === 'undefined') { window.__aqLibNeeded('xlsx'); if (e && e.target) e.target.value = ''; return; }
        // 🛑 حماية الاستيراد: نفس صلاحية إضافة الوحدات
        if(window.currentUserRole !== 'admin' && !(window.myPermissions && window.myPermissions.canAddProp)) {
            e.target.value = '';
            return alert('عفواً، ليس لديك صلاحية استيراد الوحدات.');
        }
        const file = e.target.files && e.target.files[0];
        if (!file) return;

        if (window.showLoader) window.showLoader(); 

        const reader = new FileReader();
        reader.onload = async (ev) => {
            try {
                if (typeof XLSX === 'undefined') throw new Error("مكتبة الإكسيل غير موجودة!");

                const workbook = XLSX.read(new Uint8Array(ev.target.result), {type: 'array'});
                const worksheet = workbook.Sheets[workbook.SheetNames[0]];
                const rows = XLSX.utils.sheet_to_json(worksheet, { header: 1 });
                
                if (rows.length === 0) throw new Error("ملف الإكسيل فارغ.");

                let headerRowIdx = -1;
                for (let r = 0; r < rows.length; r++) {
                    const row = rows[r];
                    if (Array.isArray(row)) {
                        const hasCode = row.some(cell => String(cell).includes('كود') || String(cell).includes('code') || String(cell).includes('الوحدة'));
                        const hasArea = row.some(cell => String(cell).includes('عمارة') || String(cell).includes('منطق') || String(cell).includes('مبن') || String(cell).includes('area'));
                        if (hasCode && hasArea) { headerRowIdx = r; break; }
                    }
                }

                const targetHeaderIdx = headerRowIdx === -1 ? 0 : headerRowIdx;
                
                // 💡 الفلتر اللغوي المصحح: توحيد (أ،إ،آ -> ا) و (ى -> ي) و (ة -> ه) لضمان القراءة السليمة
                const normalizeText = (txt) => String(txt || '').replace(/[أإآ]/g, 'ا').replace(/[ى]/g, 'ي').replace(/[ة]/g, 'ه').replace(/\s+/g, '').toLowerCase();
                const headers = rows[targetHeaderIdx].map(h => normalizeText(h));

                const codeIdx = headers.findIndex(h => h.includes('كود') || h.includes('وحده'));
                const areaIdx = headers.findIndex(h => h.includes('عماره') || h.includes('منطقه') || h.includes('مبني'));
                const sizeIdx = headers.findIndex(h => h.includes('مساح'));
                const priceIdx = headers.findIndex(h => (h.includes('سعر') && !h.includes('متر')) || h.includes('اجمالي'));
                const unitPriceIdx = headers.findIndex(h => h.includes('متر') || h.includes('unit'));
                const statusIdx = headers.findIndex(h => h.includes('حال'));
                const floorIdx = headers.findIndex(h => h.includes('دوربيع') || h.includes('رسمي') || h.includes('الدور'));
                const licenseIdx = headers.findIndex(h => h.includes('رخصه'));
                
                // 🎯 تعريف دقيق للعواميد بعد التصحيح اللغوي
                const maintIdx = headers.findIndex(h => h.includes('صيانه') || h.includes('مرافق'));
                const garageIdx = headers.findIndex(h => h.includes('جراج') || h.includes('باكيه'));
                const finishIdx = headers.findIndex(h => h.includes('تشطيب'));
                const typeIdx = headers.findIndex(h => h.includes('نوع'));
                const paymentIdx = headers.findIndex(h => h.includes('سداد') || h.includes('دفع') || h.includes('نظام') || h.includes('تقسيط'));
                const viewIdx = headers.findIndex(h => h.includes('فيو') || h.includes('تميز') || h.includes('واجه'));

                const { collection, doc, writeBatch, serverTimestamp } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
                const { db } = await import('./firebase-config.js');

                let currentBatch = writeBatch(db);
                let operationCount = 0, addedCount = 0;
                let chunks = [];

                for (let r = targetHeaderIdx + 1; r < rows.length; r++) {
                    const row = rows[r];
                    if (!row || row.length === 0) continue;

                    let rawCode = codeIdx !== -1 ? String(row[codeIdx] || '').trim() : '';
                    let rawArea = areaIdx !== -1 ? String(row[areaIdx] || '').trim() : '';
                    if (!rawCode || !rawArea || rawCode === 'undefined') continue;

                    // 💡 دالة استخراج الأرقام (تدعم الـ 150.000 في الإكسيل على أنها 150 ألف)
                    const cleanNum = (val) => {
                        if (!val) return 0;
                        let strVal = val.toString();
                        if (strVal.includes('.') && strVal.split('.')[1].length === 3) {
                            strVal = strVal.replace('.', '');
                        }
                        return parseFloat(strVal.replace(/,/g, '').replace(/[^0-9\.]+/g, '')) || 0;
                    };

                    const p = priceIdx !== -1 ? cleanNum(row[priceIdx]) : 0;
                    const s = sizeIdx !== -1 ? cleanNum(row[sizeIdx]) : 0;
                    const up = unitPriceIdx !== -1 ? cleanNum(row[unitPriceIdx]) : 0;
                    const maint = maintIdx !== -1 ? cleanNum(row[maintIdx]) : 0;
                    const garage = garageIdx !== -1 ? cleanNum(row[garageIdx]) : 0;

                    let statusStr = statusIdx !== -1 ? String(row[statusIdx] || 'متاح').trim() : 'متاح';
                    let normStatus = statusStr.replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه');
                    let isPartnerUnit = false;
                    let holdReason = '';

                    if (normStatus.includes('شريك')) {
                        statusStr = 'معلق';
                        isPartnerUnit = true;
                        holdReason = 'خاص بالشريك';
                    } else if (normStatus.includes('غير متاح') || normStatus.includes('معلق') || normStatus.includes('هولد') || normStatus.toLowerCase().includes('hold')) {
                        statusStr = 'معلق';
                    } else if (normStatus.includes('حجز') || normStatus.includes('محجوز')) {
                        statusStr = 'تم الحجز';
                    } else if (normStatus.includes('مباع') || normStatus.includes('بيع') || normStatus.includes('تعاقد')) {
                        statusStr = 'تم البيع';
                    } else if (normStatus.includes('متاح')) {
                        statusStr = 'متاح';
                    } else {
                        statusStr = 'متاح';
                    }

                    let fOfficial = floorIdx !== -1 ? String(row[floorIdx] || '-').trim() : '-';
                    let fLicense = licenseIdx !== -1 ? String(row[licenseIdx] || '').trim() : '';
                    let finishVal = finishIdx !== -1 ? String(row[finishIdx] || 'طوب أحمر').trim() : 'طوب أحمر';

                    let typeVal = typeIdx !== -1 ? String(row[typeIdx] || '').trim() : '';
                    let paymentPlanVal = paymentIdx !== -1 ? String(row[paymentIdx] || '').trim() : '';
                    let viewVal = viewIdx !== -1 ? String(row[viewIdx] || '').trim() : '';

                    const commKeywords = ['محل', 'مكتب', 'تجار', 'ادار', 'إدار', 'صيدلية', 'عيادة', 'بدروم'];
                    const isComm = commKeywords.some(k => fOfficial.includes(k) || typeVal.includes(k));

                    if (isComm && !commKeywords.some(k => fOfficial.includes(k))) {
                        let prefix = typeVal || 'تجاري';
                        fOfficial = fOfficial === '-' ? prefix : `${prefix} - ${fOfficial}`;
                    }

                    const normAreaSearch = typeof window.normalizeBuildingAreaName === 'function' ? window.normalizeBuildingAreaName(rawArea) : rawArea.trim();
                    const existingProp = (window.dataStore || []).find(item => {
                        if (!item || item.isResaleObj) return false;
                        const itemArea = typeof window.normalizeBuildingAreaName === 'function' ? window.normalizeBuildingAreaName(item.area) : String(item.area || '').trim();
                        return itemArea === normAreaSearch && String(item.code || '').trim().toLowerCase() === rawCode.toLowerCase();
                    });

                    const unitPayload = {
                        code: rawCode, area: normAreaSearch, size: s, floor: fOfficial, officialFloor: fOfficial,
                        licenseFloor: fLicense, price: p, unitPrice: up > 0 ? up : (s > 0 ? Math.round(p / s) : 0),
                        maintenancePrice: maint, garagePrice: garage, finish: finishVal, view: viewVal, status: statusStr,
                        isPartnerUnit: isPartnerUnit, holdReason: holdReason,
                        paymentPlan: paymentPlanVal,
                        unitType: typeVal,
                        time: serverTimestamp(), sharedFirstPct: 50
                    };

                    if (existingProp && existingProp.id) {
                        // لو الشقة مباعة أو محجوزة على السيستم نحافظ على بيعتها ونحدث فقط لو كانت متاح/معلق
                        if (existingProp.status === 'تم البيع' || existingProp.status === 'تم الحجز') {
                            delete unitPayload.status;
                            delete unitPayload.isPartnerUnit;
                            delete unitPayload.holdReason;
                        }
                        // لا نمسح بيانات موجودة: أي عمود غير موجود في الملف لا يتم تحديث حقله، ونسبة الشريك المشترك لا تُصفَّر
                        const hasCol = (...ix) => ix.every(i => i !== -1);
                        const colRules = { size: [sizeIdx], floor: [floorIdx], officialFloor: [floorIdx], licenseFloor: [licenseIdx], price: [priceIdx], maintenancePrice: [maintIdx], garagePrice: [garageIdx], finish: [finishIdx], view: [viewIdx], status: [statusIdx], isPartnerUnit: [statusIdx], holdReason: [statusIdx], paymentPlan: [paymentIdx], unitType: [typeIdx] };
                        Object.keys(colRules).forEach(k => { if (!hasCol(...colRules[k])) delete unitPayload[k]; });
                        if (!(unitPriceIdx !== -1 || (priceIdx !== -1 && sizeIdx !== -1))) delete unitPayload.unitPrice;
                        delete unitPayload.sharedFirstPct;
                        currentBatch.update(doc(db, 'properties', existingProp.id), unitPayload);
                    } else {
                        const newDocRef = doc(collection(db, 'properties'));
                        currentBatch.set(newDocRef, unitPayload);
                    }

                    addedCount++; operationCount++;
                    if (operationCount >= 400) { chunks.push(currentBatch.commit()); currentBatch = writeBatch(db); operationCount = 0; }
                }
                if (operationCount > 0) chunks.push(currentBatch.commit());
                if (addedCount > 0) {
                    await Promise.all(chunks);
                    try {
                        localStorage.removeItem('aqari_demo1e387::aqari_sold_booked_cache_v4');
                        localStorage.removeItem('aqari_demo1e387::aqari_sold_booked_cache_ts_v4');
                        localStorage.removeItem('aqari_demo1e387::aqari_sold_booked_cache_v5');
                        localStorage.removeItem('aqari_demo1e387::aqari_sold_booked_cache_ts_v5');
                    } catch (_) {}
                    alert(`✅ تم استيراد (${addedCount}) وحدة بنجاح!`);
                    location.reload();
                } else { alert('⚠️ الملف اتقرأ بس مفيش داتا طابقت.'); }
            } catch (error) { alert("❌ حدث خطأ: " + error.message); } 
            finally { if (window.hideLoader) window.hideLoader(); e.target.value = ''; }
        };
        reader.readAsArrayBuffer(file);
    };

    window.addProp = async (e) => {
        e.preventDefault();
        // 🛑 حماية الإضافة
        if(!window.myPermissions.canAddProp && currentUserRole !== 'admin') return alert('عفواً، ليس لديك صلاحية لإضافة وحدات.');
        
        const code = document.getElementById('c').value.trim();
        const area = document.getElementById('a').value.trim();
        const size = Number(document.getElementById('s').value) || 0;
        const fOfficial = document.getElementById('f_official').value.trim();
        const fLicense = document.getElementById('f_license').value.trim();
        const finish = document.getElementById('finishType').value;
        const view = document.getElementById('propView') ? document.getElementById('propView').value.trim() : '';
        const maint = document.getElementById('propMaint') ? (Number(document.getElementById('propMaint').value) || 0) : 0;
        const garage = document.getElementById('propGarage') ? (Number(document.getElementById('propGarage').value) || 0) : 0;
        const price = Number(document.getElementById('p').value) || 0;
        const unitPrice = Number(document.getElementById('up').value) || 0;

        if(!code || !area || !size) { alert("أدخل بيانات الكود، العمارة، والمساحة كحد أدنى!"); return; }

        if(window.showLoader) window.showLoader(); 
        try {
            await addDoc(collection(db, 'properties'), {
                code: code, area: area, size: size, officialFloor: fOfficial || '-', licenseFloor: fLicense || '', floor: fOfficial || '-', finish: finish, view: view, maintenancePrice: maint, garagePrice: garage, price: price, unitPrice: unitPrice > 0 ? unitPrice : (size > 0 ? Math.round(price / size) : 0), status: 'متاح', time: serverTimestamp(), sharedFirstPct: 50
            });
            if(window.logSecretAudit) window.logSecretAudit('إضافة وحدة 🏢', `تم إضافة وحدة جديدة بكود ${code} في منطقة ${area}`);
            alert("تم إضافة الوحدة العقارية الجديدة بنجاح! 🎉");
            e.target.reset();
        } catch (error) {
            alert("حدث خطأ أثناء حفظ الوحدة: " + error.message);
        } finally {
            if(window.hideLoader) window.hideLoader(); 
        }
    };

    window.autoCalcPrice = (mode) => {
        const size = parseFloat(document.getElementById('s').value) || 0;
        const totalInput = document.getElementById('p');
        const unitInput = document.getElementById('up');
        if (size <= 0) return;
        if (mode === 'unit') {
            const unitPrice = parseFloat(unitInput.value) || 0;
            if (unitPrice > 0) totalInput.value = Math.round(unitPrice * size);
        } else {
            const totalPrice = parseFloat(totalInput.value) || 0;
            if (totalPrice > 0) unitInput.value = Math.round(totalPrice / size);
        }
    };

    window.populateCalculatorPlans = () => {
        const select = document.getElementById('preset_plans');
        if(select) {
            let html = `<option value="">اختر خطة لمعاينتها في الحاسبة...</option>`;
            html += `<option value="cash">💵 دفع كاش (خصم إضافي ${cashDiscountStore}%)</option>`;
            paymentPlansStore.forEach(p => { html += `<option value="${p.id}">📅 ${window.escapeHtml(p.name)}</option>`; });
            select.innerHTML = html;
        }
        const checkboxesContainer = document.getElementById('message_plans_checkboxes');
        if(checkboxesContainer) {
            let chkHtml = `<label class="flex items-center gap-2 p-2.5 bg-green-50 border border-green-200 rounded-xl cursor-pointer transition hover:bg-green-100 shadow-sm relative overflow-hidden group"><input type="checkbox" value="cash" class="plan-checkbox w-4 h-4 text-green-600 rounded border-green-300 focus:ring-green-500 z-10"><span class="text-[10px] font-black text-green-900 z-10">💵 كاش (خصم ${cashDiscountStore}%)</span></label>`;
            paymentPlansStore.forEach(p => {
                chkHtml += `<label class="flex items-center gap-2 p-2.5 bg-indigo-50 border border-indigo-200 rounded-xl cursor-pointer transition hover:bg-indigo-100 shadow-sm relative overflow-hidden group"><input type="checkbox" value="${p.id}" class="plan-checkbox w-4 h-4 text-indigo-600 rounded border-indigo-300 focus:ring-indigo-500 z-10"><span class="text-[10px] font-black text-indigo-900 z-10">📅 ${window.escapeHtml(p.name)}</span></label>`;
            });
            checkboxesContainer.innerHTML = chkHtml;
        }
    };

    window.applyPresetPlan = (planId) => {
        const totalInput = document.getElementById('m_total');
        const downPctInput = document.getElementById('m_down_pct');
        const monthsInput = document.getElementById('m_months');
        const dAmountInput = document.getElementById('m_d_amount');
        const dPctInput = document.getElementById('m_d_pct');
        const origPrice = parseFloat(document.getElementById('m_original_price').value) || 0;
        let currentTotal = unformatMoney(cleanToEngNum(totalInput.value));
        
        if(dAmountInput) dAmountInput.value = ''; 
        if(dPctInput) dPctInput.value = '';
        if (window.resetCalcState) window.resetCalcState(); // الدفعات اتمسحت من الشاشة: نمسح كمان مصدرها المخزّن

        if (planId === 'cash') {
            let discounted = origPrice - (origPrice * (cashDiscountStore / 100));
            if(totalInput) totalInput.value = formatMoney(discounted);
            if(downPctInput) downPctInput.value = 100;
            if(monthsInput) monthsInput.value = 0;
            let size = parseFloat(document.getElementById('m_size').value) || 0;
            if(size > 0 && document.getElementById('m_unit_price')) document.getElementById('m_unit_price').value = formatMoney(discounted / size);
        } else if (planId !== '') {
            if (currentTotal < origPrice) {
                if(totalInput) totalInput.value = formatMoney(origPrice);
                let size = parseFloat(document.getElementById('m_size').value) || 0;
                if(size > 0 && document.getElementById('m_unit_price')) document.getElementById('m_unit_price').value = formatMoney(origPrice / size);
            }
           const plan = paymentPlansStore.find(p => p.id === planId);
            if(plan) {
                if(downPctInput) downPctInput.value = plan.downPct;
                if(monthsInput) monthsInput.value = plan.months;
                
                // إضافة الدفعات الاستثنائية أوتوماتيك للحاسبة (لو موجودة في النظام)
                const bulkList = document.getElementById('cg_bulk_inputs_list');
                if (bulkList && plan.periodic && plan.periodic.length > 0) {
                    bulkList.innerHTML = ''; // تصفير القديم
                    const startDateInput = document.getElementById('cg_start_date');
                    let baseDate = startDateInput && startDateInput.value ? new Date(startDateInput.value) : new Date();
                    
                    plan.periodic.forEach(per => {
                        let periodicAmt = origPrice * (per.pct / 100);
                        let perDate = new Date(baseDate);
                        perDate.setUTCMonth(perDate.getUTCMonth() + per.afterMonths); // UTC عشان التاريخ ما يتأخرش يوم بعد بداية التوقيت الصيفي
                        let formattedDate = perDate.toISOString().split('T')[0];
                        
                        const row = document.createElement('div');
                        row.className = "flex gap-2 items-center bg-white p-2 rounded-xl border border-amber-200 shadow-sm raw-bulk-row modal-animate";
                        row.innerHTML = `
                            <span class="text-[10px] font-black text-amber-800">💰 دفعة (${per.pct}%):</span>
                            <input type="number" value="${periodicAmt}" placeholder="المبلغ" class="bulk-amount border border-slate-300 p-1.5 rounded-lg w-28 text-center eng-num font-black outline-none focus:border-amber-500">
                            <input type="date" value="${formattedDate}" class="bulk-date border border-slate-300 p-1.5 rounded-lg flex-1 text-center eng-num font-bold outline-none focus:border-amber-500">
                            <button type="button" onclick="this.parentElement.remove()" class="text-red-500 font-bold px-2 text-sm">✕</button>
                        `;
                        bulkList.appendChild(row);
                    });
                }
            }
        }
        if(planId !== '') { window.__calcLock = 'months'; window.runCalc('pct_input'); }
    };

    window.updateTotalFromUnitPrice = () => {
        let unitPrice = unformatMoney(cleanToEngNum(document.getElementById('m_unit_price').value));
        let size = parseFloat(document.getElementById('m_size').value) || 0;
        if(size > 0 && unitPrice > 0) {
            let newTotal = unitPrice * size;
            document.getElementById('m_total').value = formatMoney(newTotal);
            document.getElementById('m_original_price').value = newTotal; 
            if(document.getElementById('preset_plans')) document.getElementById('preset_plans').value = ''; 
            window.runCalc('price');
        }
    };

    window.addResale = async (e) => {
        e.preventDefault();
        var _canAddResale = !!(window.myPermissions && window.myPermissions.canAddResale);
        if(!_canAddResale && window.currentUserRole !== 'admin') {
            var _am = 'عفواً، إضافة وحدات الريسيل مش ضمن صلاحياتك.';
            if (window.showToast) window.showToast(_am, 'error'); else alert(_am);
            return;
        }
        
        const code = document.getElementById('rc').value.trim();
        const area = document.getElementById('ra').value.trim();
        const size = Number(document.getElementById('rs').value) || 0;
        const price = Number(document.getElementById('rp').value) || 0;
        const finish = document.getElementById('rf').value;
        const status = document.getElementById('r_status').value;
        const owner = document.getElementById('r_owner').value.trim();
        const details = document.getElementById('r_details').value.trim();
        if(!code || !area) { alert("أدخل بيانات وحدة الريسيل الأساسية أولاً"); return; }
        
        try {
            await addDoc(collection(db, 'resale'), {
                code: code, area: area, size: size, price: price, finish: finish, status: status, ownerName: owner, details: details, time: serverTimestamp()
            });
            if(window.showToast) window.showToast("تم حفظ وحدة الريسيل بنجاح 🔄", "success");
            e.target.reset();
        } catch (error) {
            alert("حدث خطأ أثناء حفظ الريسيل: " + error.message);
        }
    };

    window.changeResaleStatus = async (id, newStatus) => {
        /* تحويل وحدة ريسيل لـ(تم البيع) بينشئ مستند في المخزون العام ويمسح مستند الريسيل،
           فمش صلاحية تعديل عادية اللي تسمح بيه: محتاج صلاحية الريسيل المخصصة كمان. */
        var _p = window.myPermissions || {};
        var _canSellResale = window.currentUserRole === 'admin' || (!!_p.canEditProp && !!_p.canSellResale);
        if (!_canSellResale) {
            var _m = 'مش ضمن صلاحياتك تغيير حالة وحدات الريسيل (محتاج «تعديل العقارات» و«بيع وحدات الريسيل»).';
            if (window.showToast) window.showToast(_m, 'error'); else alert(_m);
            return;
        }
        if(newStatus === 'تم البيع') {
            const item = resaleStore.find(r => r.id === id);
            if(item) {
                if(!confirm('هل تريد نقل هذه الوحدة لقسم المبيعات العام لتسجيل بيانات العميل والسيلز والعمولات؟')) return;
                await addDoc(collection(db, 'properties'), {
                    code: item.code + ' (ريسيل)', area: item.area, size: item.size, price: item.price, finish: item.finish, status: 'متاح', isResale: true, originalOwner: item.ownerName, time: serverTimestamp(), sharedFirstPct: 50
                });
                await deleteDoc(doc(db, 'resale', id));
                if(window.logSecretAudit) window.logSecretAudit('نقل ريسيل 🔄', `تم تحويل وحدة ريسيل للمخزون العام لتسجيل عمولتها`);
                if(window.showToast) window.showToast("تم نقل الوحدة للمخزون العام! اذهب للرئيسية واجعل حالتها (تم البيع) لتسجيل العمولات", "success");
                document.getElementById('resaleModal').style.display='none';
                return;
            }
        }
        await updateDoc(doc(db, 'resale', id), { status: newStatus });
        if(window.showToast) window.showToast("تم تحديث حالة الوحدة بنجاح", "success");
    };

    window.addPreviousMonthManual = () => {
        const mStr = prompt("أدخل الشهر والسنة المراد إضافتهما للفلتر بصيغة (YYYY-MM) مثل 2025-12:");
        if (mStr && /^\d{4}-\d{2}$/.test(mStr)) {
            selectedMonthsForReport.push(mStr);
            if(window.populateMonthFilters) window.populateMonthFilters();
            if(window.updateReportData) window.updateReportData();
        } else if(mStr) {
            alert("صيغة غير صحيحة، برجاء الالتزام بالمثال (2025-12).");
        }
    };


    window.deleteResale = async (id) => { 
        if(!window.myPermissions.canDeleteResale && currentUserRole !== 'admin') return alert('عفواً، ليس لديك صلاحية.');
        if(confirm('حذف وحدة الريسيل نهائياً؟')) {
            try {
                await deleteDoc(doc(db,'resale',id)); 
                if(window.showToast) window.showToast('تم الحذف بنجاح 🗑️', 'success');
            } catch(error) {
                alert("حدث خطأ أثناء الحذف: " + error.message);
            }
        }
    };

    window.toggleAdminSidebar = () => { const sidebar = document.getElementById('adminSidebar'); if(sidebar) sidebar.classList.toggle('translate-x-full'); };

    window.switchAdminTab = (tabId) => {
        document.querySelectorAll('.admin-tab-content').forEach(el => el.classList.add('hidden'));
        document.querySelectorAll('.admin-tab-btn').forEach(el => { el.classList.remove('bg-navy', 'text-white'); el.classList.add('text-slate-600'); });
        if(document.getElementById(tabId)) document.getElementById(tabId).classList.remove('hidden');
        const activeBtn = Array.from(document.querySelectorAll('.admin-tab-btn')).find(btn => btn.getAttribute('onclick').includes(tabId));
        if(activeBtn) { activeBtn.classList.add('bg-navy', 'text-white'); activeBtn.classList.remove('text-slate-600'); }
        if(tabId === 'tabAnalytics' && window.renderAnalyticsTab) window.renderAnalyticsTab();
        if(tabId === 'tabCustomers' && window.renderCustomersTab) window.renderCustomersTab();
        if(tabId === 'tabArchive' && window.renderArchiveTab) window.renderArchiveTab();
    };

    window.openCalc = (price, code, area, size, maint = 0, garage = 0) => {
        const modal = document.getElementById('calcModal');
        if (!modal) return;
        
        modal.style.display = 'flex';
        modal.style.zIndex = '9999'; 
        
        const resaleModal = document.getElementById('resaleModal');
        if(resaleModal) resaleModal.style.zIndex = '1000';

        if(document.getElementById('m_code')) document.getElementById('m_code').innerText = code;
        if(document.getElementById('m_area')) document.getElementById('m_area').innerText = area;
        if(document.getElementById('m_size')) document.getElementById('m_size').value = size || 0;
        if(document.getElementById('m_unit_price')) document.getElementById('m_unit_price').value = size > 0 ? formatMoney(price / size) : 0;
        if(document.getElementById('m_total')) document.getElementById('m_total').value = formatMoney(price);
        if(document.getElementById('m_original_price')) document.getElementById('m_original_price').value = price;
        
        if(document.getElementById('m_down')) document.getElementById('m_down').value = '';
        if(document.getElementById('m_down_pct')) document.getElementById('m_down_pct').value = '';
        if(document.getElementById('m_d_amount')) document.getElementById('m_d_amount').value = '';
        if(document.getElementById('m_d_pct')) document.getElementById('m_d_pct').value = '';
        if(document.getElementById('m_months')) document.getElementById('m_months').value = '';
        if(document.getElementById('res_monthly_input')) document.getElementById('res_monthly_input').value = '';
        if(document.getElementById('preset_plans')) document.getElementById('preset_plans').value = '';
        document.querySelectorAll('.plan-checkbox').forEach(cb => cb.checked = false);
        if (window.resetCalcState) window.resetCalcState();

        let maintFee = Number(maint) || 0;
        let garageFee = Number(garage) || 0;
        let totalExtra = maintFee + garageFee;
        
        window.currentBasePriceForCalc = price;
        window.currentExtraFeesForCalc = totalExtra;

        let feesContainer = document.getElementById('dynamicFeesContainer');
        const totalInput = document.getElementById('m_total');
        
        if (totalExtra > 0) {
            if (!feesContainer) {
                feesContainer = document.createElement('div');
                feesContainer.id = 'dynamicFeesContainer';
                feesContainer.className = 'mt-3 p-3 bg-amber-50 border border-amber-200 rounded-lg shadow-sm mb-3 text-right';
                
                if (totalInput && totalInput.parentElement) {
                    totalInput.parentElement.insertAdjacentElement('afterend', feesContainer);
                } else {
                    modal.querySelector('.bg-white').appendChild(feesContainer);
                }
            }
            feesContainer.style.display = 'block';
            feesContainer.innerHTML = `
                <label class="flex items-center justify-start gap-2 cursor-pointer" style="direction: rtl;">
                    <input type="checkbox" id="includeExtraFeesCheck" class="w-4 h-4 rounded text-amber-600 focus:ring-amber-500" onchange="window.toggleExtraFeesInCalc()">
                    <span class="text-xs font-black text-amber-900">إضافة مصاريف الصيانة والجراج للحسبة؟ (+${totalExtra.toLocaleString('en-US')} ج)</span>
                </label>
            `;
        } else {
            if (feesContainer) feesContainer.style.display = 'none';
        }

        if (typeof window.runCalc === 'function') {
            window.runCalc('price');
        }
    };

    window.toggleExtraFeesInCalc = () => {
        const isChecked = document.getElementById('includeExtraFeesCheck').checked;
        const totalInput = document.getElementById('m_total');
        const origPriceInput = document.getElementById('m_original_price');
        
        if (totalInput) {
            let finalPrice = isChecked ? (window.currentBasePriceForCalc + window.currentExtraFeesForCalc) : window.currentBasePriceForCalc;
            totalInput.value = formatMoney(finalPrice);
            if(origPriceInput) origPriceInput.value = finalPrice;
            
            let size = parseFloat(document.getElementById('m_size').value) || 0;
            if(size > 0 && document.getElementById('m_unit_price')) {
                document.getElementById('m_unit_price').value = formatMoney(finalPrice / size);
            }
            
            if (typeof window.runCalc === 'function') {
                window.runCalc('price');
            }
        }
    };

    window.tabReorderMode = false;

    window.toggleTabReorderMode = () => {
        const btn = document.getElementById('tabReorderBtn');
        const canReorder = window.myPermissions.canEditProp || currentUserRole === 'admin';
        if (!canReorder) return alert('عفواً، ليس لديك صلاحية ترتيب العمارات.');
        window.tabReorderMode = !window.tabReorderMode;
        if(btn) {
            btn.innerText = window.tabReorderMode ? 'إنهاء الترتيب' : 'رتّب العمارات';
            btn.classList.toggle('bg-amber-500');
            btn.classList.toggle('bg-navy');
        }
        if(window.renderTabs) window.renderTabs();
    };

    window.updateTabReorderButtonVisibility = () => {
        const btn = document.getElementById('tabReorderBtn');
        if (!btn) return;
        const canReorder = window.myPermissions.canEditProp || currentUserRole === 'admin';
        btn.style.display = canReorder ? 'inline-flex' : 'none';
    };

    window.populateAdminPaymentPlanOptions = () => {
        const sel = document.getElementById('adminPaymentPlanSelect');
        if (!sel) return;
        sel.innerHTML = `<option value="">بدون نظام</option>` +
            (paymentPlansStore || []).map(p => `<option value="${p.id}">📅 ${window.escapeHtml(p.name)} - ${p.downPct}% مقدم - ${p.months} شهر</option>`).join('');
    };

    // 🗄️ أرشيف العمارات: عمارة فيها وحدات لكن مفيهاش ولا وحدة متاحة للبيع (أي نوع: سكني/إداري/تجاري) = مؤرشفة.
    // القاعدة تلقائية بالكامل: أول ما أي وحدة في العمارة ترجع (متاح) بتظهر العمارة في الشريط تاني من غير أي خطوة يدوية.
    // التحميل الافتراضي بيجيب المتاح/معلق/تم الحجز بس، فحكم "صفر متاح" من بيانات الجلسة الحية مطابق للسيرفر دايماً.
    // أول فتح للأرشيف يعمل قراءة واحدة محدودة لكامل ملف العقارات عشان يضمن ظهور كل العمارات صفر-متاح،
    // بما فيها المباعة بالكامل واللي حالاتها لا تُحمّل افتراضياً (محذوف/تعاقد/تم التعاقد/غير متاح للبيع/محجوز).
    // بعدها النسخة محفوظة للجلسة: أي مزامنة على properties بتحط علامة «قديم» (صفر قراءات)،
    // والتحديث الفعلي بيتم بس بضغطة الأدمن على زر «تحديث الأرشيف» (قراءة كاملة واحدة لكل ضغطة).
    // مفتاح العمارة في الأرشيف يوحّد الإملاء زي باقي التطبيق ("120 ط" = "120ط") عشان نفس العمارة ما تتقسمش لكارتين
    // وتنزل الأرشيف غلط لو فيها وحدات متاحة تحت إملاء تاني. الدمج هنا للعرض والحكم فقط — لا يمس أي سجل.
    const normArchiveArea = (v) => (window.normalizeBuildingAreaName ? window.normalizeBuildingAreaName(v) : String(v == null ? '' : v).trim());
    window.computeArchivedAreas = (store) => {
        const units = Array.isArray(store) ? store : (window.dataStore || []);
        const has = new Set(); const avail = new Set();
        units.forEach(p => {
            if (!p || p.area === undefined || p.area === null) return;
            const a = normArchiveArea(p.area);
            if (!a) return;
            has.add(a);
            if (p.status === 'متاح') avail.add(a);
        });
        return [...has].filter(a => !avail.has(a));
    };

    window.__archiveInventory = null;        // كامل ملف العقارات من السيرفر (قراءة واحدة عند أول فتح للأرشيف أو عند ضغط «تحديث الأرشيف»)
    window.__archiveInventoryFailed = false; // فشل التحميل الأول (مفيش أي نسخة متاحة)
    window.__archiveRefreshFailed = false;   // فشل آخر تحديث يدوي (النسخة القديمة لسه معروضة مع تحذير)
    window.__archiveInventoryLoadedAt = null;
    window.__archiveInventoryStale = false;  // في مزامنة على properties حصلت بعد آخر قراءة كاملة
    window.__archiveInventoryRefreshing = false;

    // بتتنادى من طبقة المزامنة في index.html عند أي تحديث/حذف/استيراد بيمس properties.
    // بتحط علامة «قديم» فقط — صفر قراءات وصفر مستمعين. التحديث الفعلي بضغطة الأدمن على زر التحديث.
    window.__archiveMarkStale = () => {
        if (!window.__archiveInventory || window.__archiveInventoryStale) return;
        window.__archiveInventoryStale = true;
        const tab = document.getElementById('tabArchive');
        if (tab && !tab.classList.contains('hidden') && window.renderArchiveTab) window.renderArchiveTab();
    };

    // القراءة الكاملة الوحيدة لملف العقارات — بتتنادى من أول فتح للأرشيف أو من زر «تحديث الأرشيف» فقط
    window.__archiveLoadInventory = async () => {
        const { collection, getDocs } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
        const snap = await getDocs(collection(db, 'properties'));
        window.__archiveInventory = snap.docs.map(d => ({ id: d.id, ...d.data() }));
        window.__archiveInventoryLoadedAt = Date.now();
        window.__archiveInventoryStale = false;
        window.__archiveInventoryFailed = false;
        window.__archiveRefreshFailed = false;
        window.__archiveMergeIntoSession();
        if (window.renderTabs) window.renderTabs();
    };

    // دمج المباع والمحجوز في dataStore (نفس نمط زر "إظهار المباع والمحجوز")
    // المدمج يتوحد إملاؤه ويتفادى التكرار بنفس مفتاح dedup التطبيق (عمارة موحدة + كود) عشان ميتنشأش تابات مكررة (0) أو صفوف مكررة في الجدول
    window.__archiveMergeIntoSession = () => {
        const uniqueMap = new Map();
        const codeKey = new Set();
        (window.dataStore || []).forEach(p => { if (p && p.id) { uniqueMap.set(p.id, p); if (p.code != null) codeKey.add(normArchiveArea(p.area) + '|' + String(p.code).trim()); } });
        (window.__archiveInventory || []).forEach(p => {
            if (!p || !p.id || (p.status !== 'تم البيع' && p.status !== 'تم الحجز') || uniqueMap.has(p.id)) return;
            const ck = normArchiveArea(p.area) + '|' + String(p.code == null ? '' : p.code).trim();
            if (p.code != null && codeKey.has(ck)) return; // نفس الوحدة موجودة فعلاً في الجلسة تحت الإملاء الموحد
            codeKey.add(ck);
            uniqueMap.set(p.id, (p.area != null) ? { ...p, area: normArchiveArea(p.area) } : p);
        });
        window.dataStore = Array.from(uniqueMap.values());
        if (window.renderTabs) window.renderTabs();
    };

    window.renderArchiveTabRetry = () => {
        window.__archiveInventoryFailed = false;
        window.renderArchiveTab();
    };

    // زر «تحديث الأرشيف»: قراءة كاملة واحدة لكل ضغطة، مع حالة تحميل وحالة خطأ واضحين
    window.refreshArchiveInventory = async () => {
        if (window.__archiveInventoryRefreshing) return;
        window.__archiveInventoryRefreshing = true;
        window.renderArchiveTab();
        try {
            await window.__archiveLoadInventory();
        } catch (e) {
            console.warn('Archive refresh failed:', e);
            window.__archiveRefreshFailed = true;
        }
        window.__archiveInventoryRefreshing = false;
        window.renderArchiveTab();
    };

    // شريط حالة الأرشيف: توقيت آخر تحديث + توضيح إنها نسخة محفوظة مش بث مباشر + زر التحديث
    window.__archiveHeaderHtml = () => {
        const time = window.__archiveInventoryLoadedAt
            ? new Date(window.__archiveInventoryLoadedAt).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })
            : '—';
        const btn = window.__archiveInventoryRefreshing
            ? `<span class="shrink-0 bg-slate-300 text-slate-500 px-3 py-1.5 rounded-lg text-[10px] font-black cursor-wait">جارٍ التحديث… ⏳</span>`
            : `<button type="button" onclick="window.refreshArchiveInventory()" title="قراءة كاملة واحدة لملف العقارات مع كل ضغطة" class="shrink-0 bg-emerald-600 text-white px-3 py-1.5 rounded-lg text-[10px] font-black hover:bg-emerald-700 transition">تحديث الأرشيف 🔄</button>`;
        const staleWarn = window.__archiveInventoryStale
            ? `<div class="text-[9px] font-bold text-amber-700 mt-0.5">⚠️ حصلت تعديلات بعد آخر تحديث — المعروض نسخة محفوظة قديمة، اضغط «تحديث الأرشيف» لأحدث حالة</div>`
            : '';
        const failWarn = window.__archiveRefreshFailed
            ? `<div class="text-[9px] font-bold text-red-600 mt-0.5">⚠️ فشل آخر تحديث — المعروض آخر نسخة ناجحة من <span class="eng-num">${time}</span></div>`
            : '';
        return `<div class="bg-white border border-slate-200 rounded-xl p-2.5 flex items-center justify-between gap-2">
            <div class="min-w-0">
                <div class="text-[10px] font-black text-navy">🕒 آخر تحديث للأرشيف: <span class="eng-num">${time}</span> <span class="text-slate-400 font-bold">— نسخة محفوظة بتتحدث يدوياً، مش بث مباشر</span></div>
                ${staleWarn}${failWarn}
            </div>
            ${btn}
        </div>`;
    };

    window.renderArchiveTab = async () => {
        const list = document.getElementById('archiveBuildingsList');
        if (!list) return;
        if (!window.__archiveInventory) {
            if (window.__archiveInventoryFailed) {
                list.innerHTML = `<div class="bg-red-50 border border-red-200 rounded-xl p-4 text-center">
                    <div class="text-[11px] font-bold text-red-600 mb-2">تعذر تحميل كامل بيانات العقارات من السيرفر — الأرشيف غير مكتمل حالياً ⚠️</div>
                    <button type="button" onclick="window.renderArchiveTabRetry()" class="bg-red-600 text-white px-4 py-1.5 rounded-lg text-[10px] font-black hover:bg-red-700 transition">إعادة المحاولة 🔄</button>
                </div>`;
                return;
            }
            list.innerHTML = `<div class="bg-white border border-slate-200 rounded-xl p-4 text-center text-[11px] font-bold text-slate-400">جاري تحميل كامل بيانات العقارات للأرشيف (قراءة واحدة فقط)... ⏳</div>`;
            try {
                await window.__archiveLoadInventory();
            } catch (e) {
                console.warn('Archive inventory load failed:', e);
                window.__archiveInventoryFailed = true;
                window.renderArchiveTab();
                return;
            }
        }
        // دمج الكاش الكامل مع بيانات الجلسة بدون تكرار (نسخة الجلسة الحية أحدث عند التعارض)
        const byId = new Map();
        (window.__archiveInventory || []).forEach(p => { if (p && p.id) byId.set(p.id, p); });
        (window.dataStore || []).forEach(p => { if (p && p.id) byId.set(p.id, p); });
        const fullStore = Array.from(byId.values());
        // وجود العمارة من الكاش الكامل + بيانات الجلسة، لكن حكم "فيها متاح" يُؤخذ من بيانات الجلسة الحية فقط
        // (الكاش قد يكون أقدم من بيع/إتاحة حصلت أثناء الجلسة)
        const has = new Set();
        fullStore.forEach(p => {
            if (!p || p.area === undefined || p.area === null) return;
            const a = normArchiveArea(p.area);
            if (a) has.add(a);
        });
        const avail = new Set();
        (window.dataStore || []).forEach(p => {
            if (p && p.status === 'متاح' && p.area !== undefined && p.area !== null) avail.add(normArchiveArea(p.area));
        });
        const archived = [...has].filter(a => !avail.has(a));
        const archiveHeader = window.__archiveHeaderHtml();
        if (archived.length === 0) {
            list.innerHTML = archiveHeader + `<div class="bg-white border border-slate-200 rounded-xl p-4 text-center text-[11px] font-bold text-slate-400">لا توجد عمارات مؤرشفة حالياً ✅</div>`;
            return;
        }
        const TABLE_STATUSES = ['متاح', 'معلق', 'تم الحجز', 'تم البيع'];
        const LIVE_STATUSES = ['متاح', 'معلق', 'تم الحجز']; // الحالات اللي المستمع الحي بيحملها دايماً
        const liveById = new Map();
        (window.dataStore || []).forEach(p => { if (p && p.id) liveById.set(p.id, p); });
        list.innerHTML = archiveHeader + archived.map(area => {
            const regs = {}; let mirrors = 0; const others = [];
            fullStore.forEach(p => {
                if (!p || normArchiveArea(p.area) !== area) return;
                if (p.isResaleOnly) { mirrors++; return; } // مرايا الريسيل مكانها قسم الريسيل، مش الجدول الرئيسي
                const st = String(p.status || 'بدون حالة');
                // توثيق الجلسة: لو الكاش بيقول حالة حية لكن المستمع الحي مش شايف المستند، فحالته اتغيرت أثناء الجلسة
                // (اتباع/اتحذف/اتعقد) — يظهر كآخر حالة معروفة في "حالات أخرى"، مش كوحدة قابلة للعرض في الجدول
                if (LIVE_STATUSES.includes(st) && !liveById.has(p.id)) { others.push({ ...p, status: st + ' (تغيّرت أثناء الجلسة)' }); return; }
                if (TABLE_STATUSES.includes(st)) regs[st] = (regs[st] || 0) + 1;
                else others.push(p); // حالات لا يعرضها الجدول ولا الريسيل (محذوف/تعاقد/...): تُعرض هنا في الكارت نفسه
            });
            const regTotal = Object.values(regs).reduce((a, b) => a + b, 0);
            const chips = Object.entries(regs).map(([st, n]) => `<span class="bg-slate-100 text-slate-600 rounded px-1.5 py-0.5 text-[9px] font-bold eng-num">${window.escapeHtml(st)}: ${n}</span>`).join(' ')
                + (mirrors > 0 ? ` <span class="bg-indigo-50 text-indigo-700 border border-indigo-200 rounded px-1.5 py-0.5 text-[9px] font-bold eng-num">🔄 ريسيل: ${mirrors}</span>` : '')
                + (others.length > 0 ? ` <span class="bg-amber-50 text-amber-700 border border-amber-200 rounded px-1.5 py-0.5 text-[9px] font-bold eng-num">🗃️ حالات أخرى: ${others.length}</span>` : '');
            const btns = [];
            if (regTotal > 0) btns.push(`<button type="button" onclick="window.openArchivedBuilding(${window.escapeHtml(JSON.stringify(String((area) ?? "")))})" class="shrink-0 bg-navy text-white px-3 py-1.5 rounded-lg text-[10px] font-black hover:bg-blue-800 transition">عرض الوحدات ←</button>`);
            if (mirrors > 0) btns.push(`<button type="button" onclick="window.openArchivedBuildingResale(${window.escapeHtml(JSON.stringify(String((area) ?? "")))})" class="shrink-0 bg-indigo-600 text-white px-3 py-1.5 rounded-lg text-[10px] font-black hover:bg-indigo-700 transition">الريسيل 🔄</button>`);
            const othersList = others.length > 0
                ? `<div class="mt-1.5 text-[9px] text-amber-700 font-bold leading-relaxed">${others.map(o => `كود ${window.escapeHtml(o.code || o.id)} — ${window.escapeHtml(o.status || 'بدون حالة')}`).join('، ')}</div>`
                : '';
            return `<div class="bg-white border border-slate-200 rounded-xl p-3 shadow-sm">
                <div class="flex justify-between items-center gap-2">
                    <div class="min-w-0">
                        <div class="text-xs font-black text-navy">🏢 ${window.escapeHtml(area)} <span class="text-[9px] text-slate-400 eng-num">(${regTotal + mirrors + others.length} وحدة)</span></div>
                        <div class="flex flex-wrap gap-1 mt-1.5">${chips}</div>
                        ${othersList}
                    </div>
                    <div class="flex flex-col gap-1 shrink-0">${btns.join('')}</div>
                </div>
            </div>`;
        }).join('');
    };

    window.openArchivedBuilding = (area) => {
        if (window.toggleAdminSidebar) window.toggleAdminSidebar();
        // الوحدات المؤرشفة غير متاحة — نلغي فلتر "المتاح فقط" لو مفعّل عشان الوحدات تظهر فعلاً في الجدول
        if (window.showOnlyAvailable && window.toggleAvailableFilter) window.toggleAvailableFilter();
        window.filterArea(area);
    };

    window.openArchivedBuildingResale = (area) => {
        if (window.toggleAdminSidebar) window.toggleAdminSidebar();
        // وحدات العمارة المؤرشفة مباعة، وفلتر "المتاح فقط" في الريسيل بيخفي المباع — نلغيه عشان الوحدات تظهر فعلاً
        if (window.resaleOnlyAvailable && window.toggleResaleAvailableFilter) window.toggleResaleAvailableFilter();
        // نفتح قسم الريسيل مفلتر على عمارة الكارت تحديداً (مع توحيد الإملاء زي ما بيعمل قسم الريسيل نفسه)
        const target = window.normalizeBuildingAreaName ? window.normalizeBuildingAreaName(area) : area;
        if (window.filterResaleArea) window.filterResaleArea(target);
        const m = document.getElementById('resaleModal');
        if (m) {
            m.style.display = 'flex';
            if (window.renderResale) window.renderResale();
        } else if (window.toggleResaleMenu) {
            window.toggleResaleMenu();
        }
    };

    window.toggleSoldOutPanel = () => {
        window.soldOutPanelOpen = !window.soldOutPanelOpen;
        if (window.renderTabs) window.renderTabs();
    };

    window.renderTabs = () => {
        const tabsContainer = document.getElementById('buildingTabs');
        if(!tabsContainer) return;
        
        // 💡 أمان تام: سحب أسماء العمارات اللي ليها شقق فعلية فقط في الداتا بيز الحالية
        let availableAreas = [...new Set(window.dataStore.map(p => p.area))];
        let finalOrder = [];
        
        if (Array.isArray(window.buildingOrderStore) && window.buildingOrderStore.length > 0) {
            // 💡 تنظيف الذاكرة أوتوماتيكياً من العمارات الوهمية (التي لا تحتوي على أي شقق)
            buildingOrder = window.buildingOrderStore.filter(b => availableAreas.includes(b));
        } else {
            buildingOrder = [];
        }
        
        buildingOrder.forEach(b => {
            if(availableAreas.includes(b)) { finalOrder.push(b); availableAreas = availableAreas.filter(a => a !== b); }
        });
        
        finalOrder = [...finalOrder, ...availableAreas];
        buildingOrder = finalOrder;
        const canReorderTabs = window.myPermissions.canEditProp || currentUserRole === 'admin';
        const sortHint = canReorderTabs
            ? (window.tabReorderMode ? 'اسحب العمارات لتغيير ترتيب العرض ثم اضغط إنهاء الترتيب.' : 'اضغط زر رتب العمارات لتفعيل السحب.')
            : 'يتطلب صلاحية ترتيب العمارات لعرض هذا الزر.';

        const availUnits = (window.dataStore || []).filter(p => p.status === 'متاح');
        const archivedAreas = window.computeArchivedAreas ? window.computeArchivedAreas(window.dataStore) : [];
        let tabsHtml = `<div onclick="window.filterArea('الكل')" class="tab-btn ${activeTab === 'الكل' ? 'active' : ''}"><span>الكل</span><span class="text-[10px] opacity-75 eng-num">${availUnits.length}</span></div>`;
        tabsHtml += `<div onclick="window.filterArea('التجاري العام 🏢')" class="tab-btn ${activeTab === 'التجاري العام 🏢' ? 'active' : ''}">التجاري العام</div>`;
        finalOrder.forEach((area, idx) => {
            if (archivedAreas.includes(area)) return; // 🗄️ عمارة مؤرشفة (لا وحدات متاحة): تُعرض من أرشيف لوحة الإدارة فقط
            if (window.hiddenBuildingsStore && window.hiddenBuildingsStore.includes(area) && currentUserRole !== 'admin' && !(window.myPermissions && window.myPermissions.canHideBuildings)) return;

            const areaAvailCount = availUnits.filter(p => p.area === area).length;
            const isHiddenFromSales = window.hiddenBuildingsStore && window.hiddenBuildingsStore.includes(area);
            const hiddenIcon = isHiddenFromSales ? ' <span title="مخفية عن السيلز" class="text-red-500 text-[10px]">🚫</span>' : '';
            const opacityClass = isHiddenFromSales && activeTab !== area ? 'opacity-60' : '';

            const dragProps = (window.tabReorderMode && canReorderTabs) ? `draggable="true" ondragstart="window.tabDragStart(event, ${idx})" ondragover="event.preventDefault()" ondrop="window.tabDrop(event, ${idx})"` : '';
            const dragClass = (window.tabReorderMode && canReorderTabs) ? 'border-dashed border-amber-400 drag-enabled' : '';
            tabsHtml += `<div ${dragProps} onclick="window.filterArea(${window.escapeHtml(JSON.stringify(String((area) ?? "")))})" class="tab-btn ${activeTab === area ? 'active' : ''} ${dragClass} ${opacityClass}"><span>${window.escapeHtml(area)}</span><span class="text-[9px] opacity-70 eng-num">(${areaAvailCount})</span>${hiddenIcon}</div>`;
        });
        if (window.tabReorderMode && canReorderTabs) {
            tabsHtml += `<div class="w-full text-[10px] text-amber-600 mt-1 font-bold">${sortHint}</div>`;
        }
        tabsContainer.innerHTML = tabsHtml;
        const hintEl = document.getElementById('buildingTabsHint');
        if(hintEl) hintEl.innerText = sortHint;
        if (window.updateTabReorderButtonVisibility) window.updateTabReorderButtonVisibility();
    };

    window.filterArea = (area) => {
        activeTab = area;
        if(document.getElementById('searchBox')) document.getElementById('searchBox').value = '';
        if(window.renderTable) window.renderTable();
    };


    // 🎯 ميزة إغلاق الإشعارات عند الضغط في أي مكان فارغ بالشاشة
    document.addEventListener('click', (event) => {
        const p = document.getElementById('notifPanel');
        const bell = document.getElementById('notifBellBtn');
        
        if (p && !p.classList.contains('hidden')) {
            // لو الضغطة بره صندوق الإشعارات وبره أيقونة الجرس، اخفي الصندوق
            if (!p.contains(event.target) && (!bell || !bell.contains(event.target))) {
                p.classList.add('hidden');
            }
        }
    });

    window.deleteCurrentBuilding = async () => {
        if(!window.myPermissions.canDeleteProp && window.currentUserRole !== 'admin') return window.showToast('عفواً، ليس لديك صلاحية.', 'error');

        if(activeTab === 'الكل' || activeTab === 'التجاري العام 🏢') return alert('الرجاء اختيار عمارة محددة من التابات!');

        // 🛡️ سلوك آمن بموافقة المستخدم 22/11:
        // - عمارة عليها أي بيانات مسجلة (وحدات / ريسيل / إلغاءات تاريخية): إخفاء قابل للرجوع بس،
        //   من غير مسح أي سجل. الوحدات والمبيعات والتقارير بتفضل محفوظة، والعمارة بتظهر للأدمن
        //   بعلامة 🚫 ويقدر يرجعها للعرض في أي وقت بزرار الإظهار.
        // - عمارة فاضية تماماً (ولا وحدة ولا سجل باسمها): مسح نهائي لاسمها من النظام.
        // الفحص بيحصل لايف من قاعدة البيانات مباشرة، مش من الكاش المعروض.
        if(window.showLoader) window.showLoader();
        try {
            const { collection, query, where, limit, getDocs, doc, getDoc, updateDoc } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
            const areaQ = (col) => getDocs(query(collection(db, col), where('area', '==', activeTab), limit(1)));
            const [unitsSnap, resaleSnap, cancSnap] = await Promise.all([areaQ('properties'), areaQ('resale'), areaQ('cancellations')]);
            const hasAnyRecord = !unitsSnap.empty || !resaleSnap.empty || !cancSnap.empty;
            if(window.hideLoader) window.hideLoader();

            if (hasAnyRecord) {
                // 📦 فيه بيانات مسجلة باسم العمارة: إخفاء فقط (ممنوع المسح)
                if(!confirm(`عمارة (${activeTab}) عليها بيانات مسجلة، فمش هتتمسح — هتتخفي من العرض بس.\nكل الوحدات والمبيعات والتقارير هتفضل محفوظة زي ما هي، وتقدر ترجع العمارة للعرض في أي وقت.\nمتأكد إنك عايز تخبيها؟`)) return;
                if(window.showLoader) window.showLoader();
                try {
                    const ref = doc(db, 'settings', 'buildingOrder');
                    const snap = await getDoc(ref);
                    let currentHidden = [];
                    if (snap.exists() && snap.data().hidden) {
                        currentHidden = snap.data().hidden;
                    }
                    if (!currentHidden.includes(activeTab)) currentHidden.push(activeTab);
                    await updateDoc(ref, { hidden: currentHidden });
                    window.hiddenBuildingsStore = currentHidden;

                    if(window.logSecretAudit) window.logSecretAudit('إخفاء عمارة (بدون مسح بيانات)', `قام بإخفاء عمارة ${activeTab} من العرض مع الاحتفاظ الكامل ببياناتها`);
                    if(window.addLog) window.addLog(`تم إخفاء عمارة ${activeTab} من العرض (بياناتها محفوظة وقابلة للإرجاع)`);

                    if(window.renderTabs) window.renderTabs();
                    window.showToast("تم إخفاء العمارة من العرض — بياناتها محفوظة وتقدر ترجعها في أي وقت 🚫", "success");
                } catch(e) {
                    alert("حدث خطأ أثناء الإخفاء: " + e.message);
                } finally {
                    if(window.hideLoader) window.hideLoader();
                }
            } else {
                // 🗑️ عمارة فاضية تماماً: مسح نهائي لاسمها فقط (مفيش أي سجلات مرتبطة بيها)
                if(!confirm(`عمارة (${activeTab}) فاضية تماماً: مفيش أي وحدة أو سجل مسجل باسمها.\nهيتمسح اسمها نهائياً من النظام (اسم العمارة وترتيبها بس).\nمتأكد إنك عايز تمسحها نهائياً؟`)) return;
                if(window.showLoader) window.showLoader();
                try {
                    const ref = doc(db, 'settings', 'buildingOrder');
                    const snap = await getDoc(ref);
                    let curOrder = [], curHidden = [];
                    if (snap.exists()) {
                        const d = snap.data();
                        if (d.order) curOrder = d.order;
                        if (d.hidden) curHidden = d.hidden;
                    }
                    curOrder = curOrder.filter(b => b !== activeTab);
                    curHidden = curHidden.filter(b => b !== activeTab);
                    await updateDoc(ref, { order: curOrder, hidden: curHidden });
                    window.buildingOrderStore = curOrder;
                    window.hiddenBuildingsStore = curHidden;

                    if(window.logSecretAudit) window.logSecretAudit('مسح اسم عمارة فاضية نهائياً', `قام بمسح اسم عمارة ${activeTab} نهائياً بعد التأكد إن مفيش أي وحدة أو سجل مسجل باسمها`);
                    if(window.addLog) window.addLog(`تم مسح اسم عمارة ${activeTab} الفاضية نهائياً (مكانش عليها أي بيانات)`);

                    window.filterArea('الكل');
                    if(window.renderTabs) window.renderTabs();
                    window.showToast("تم مسح اسم العمارة الفاضية نهائياً 🗑️", "success");
                } catch(e) {
                    alert("حدث خطأ أثناء المسح: " + e.message);
                } finally {
                    if(window.hideLoader) window.hideLoader();
                }
            }
        } catch(e) {
            if(window.hideLoader) window.hideLoader();
            alert("حدث خطأ أثناء فحص بيانات العمارة: " + e.message);
        }
    };

    window.toggleBuildingVisibility = async () => {
        if (window.currentUserRole !== 'admin' && !(window.myPermissions && window.myPermissions.canHideBuildings)) return window.showToast('عفواً، لا تملك صلاحية إخفاء العمارات.', 'error');
        if (activeTab === 'الكل' || activeTab === 'التجاري العام 🏢') return alert('الرجاء اختيار عمارة محددة أولاً لإخفائها أو إظهارها!');

        const isHidden = window.hiddenBuildingsStore && window.hiddenBuildingsStore.includes(activeTab);
        const confirmMsg = isHidden 
            ? `هل أنت متأكد من إظهار عمارة (${activeTab}) للسيلز مرة أخرى؟` 
            : `هل أنت متأكد من إخفاء عمارة (${activeTab}) تماماً من عند السيلز؟ (ستظل ظاهرة للمدير فقط)`;
        
        if (confirm(confirmMsg)) {
            if (window.showLoader) window.showLoader();
            try {
                const { doc, getDoc, updateDoc } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
                const ref = doc(db, 'settings', 'buildingOrder');
                const snap = await getDoc(ref);
                let currentHidden = [];
                if (snap.exists() && snap.data().hidden) {
                    currentHidden = snap.data().hidden;
                }
                
                if (isHidden) {
                    currentHidden = currentHidden.filter(b => b !== activeTab);
                } else {
                    if (!currentHidden.includes(activeTab)) currentHidden.push(activeTab);
                }
                
                await updateDoc(ref, { hidden: currentHidden });
                if (window.showToast) window.showToast(isHidden ? "تم إظهار العمارة بنجاح 👁️" : "تم إخفاء العمارة بنجاح 🚫", "success");
            } catch (err) {
                alert("حدث خطأ: " + err.message);
            } finally {
                if (window.hideLoader) window.hideLoader();
            }
        }
    };

    window.tabDragStart = (e, i) => e.dataTransfer.setData('idx', i);
    window.tabDrop = async (e, to) => { 
        if(!window.myPermissions.canEditProp && currentUserRole !== 'admin') return; 
        const from = Number(e.dataTransfer.getData('idx'));
        if (Number.isNaN(from)) return;
        let curO = [...buildingOrder];
        const allB = [...new Set(dataStore.map(i => i.area))]; 
        allB.forEach(b => { if(!curO.includes(b)) curO.push(b); }); 
        const [moved] = curO.splice(from, 1); 
        curO.splice(to, 0, moved); 
        buildingOrder = curO; 
        window.buildingOrderStore = [...curO];
        await setDoc(doc(db, 'settings', 'buildingOrder'), { order: buildingOrder }); 
        if(window.renderTabs) window.renderTabs();
    };

    window.startEditFinish = (id) => { 
        if(window.myPermissions.canEditProp || currentUserRole === 'admin'){ 
            window.curId=id; 
            if(document.getElementById('finishEditModal')) document.getElementById('finishEditModal').style.display='flex'; 
        } 
    };

    window.saveFinishChange = (v) => { 
        updateDoc(doc(db,'properties',window.curId),{finish:v}); 
        if(document.getElementById('finishEditModal')) document.getElementById('finishEditModal').style.display='none'; 
        if(window.addLog) window.addLog("تعديل تشطيب"); 
    };


    window.toggleAdminReportModal = () => {
        const m = document.getElementById('adminReportModal');
        if(m) {
            m.style.display = (m.style.display === 'none' || m.style.display === '') ? 'flex' : 'none';
            if(m.style.display === 'flex') {
                if(window.populateMonthFilters) window.populateMonthFilters();
                if(window.updateReportData) window.updateReportData();
            }
        }
    };

    window.exportToExcel = (tableId, fileName) => {
        if(!window.myPermissions.canExportFinance && currentUserRole !== 'admin') return alert('عفواً، لا تمتلك صلاحية استخراج وتنزيل التقارير.');
        let table = document.getElementById(tableId);
        if(!table) return alert('الجدول غير موجود!');
        const fnameX = fileName + "_" + new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().split('T')[0] + ".xlsx";
        const doneLog = () => { if(window.addLog) window.addLog(`تم تصدير تقرير إكسيل: ${fileName}`); };
        if (window.XlStyle) {
            try {
                window.XlStyle.tableExport(table, fnameX, { fileTitle: String(fileName).replace(/_/g, ' ') }).then(doneLog).catch(() => window.__plainExportToExcel(tableId, fileName));
                return;
            } catch (e) { }
        }
        return window.__plainExportToExcel(tableId, fileName);
    };
    window.__plainExportToExcel = (tableId, fileName) => {
        if (typeof XLSX === 'undefined') return window.__aqLibNeeded('xlsx');
        let table = document.getElementById(tableId);
        let clone = table.cloneNode(true);
        let ths = clone.querySelectorAll('th');
        let trs = clone.querySelectorAll('tr');
        let colsToRemove = [];
        ths.forEach((th, idx) => { if(th.innerText.includes('إجراء') || th.classList.contains('no-print')) colsToRemove.push(idx); });
        colsToRemove.sort((a, b) => b - a);
        trs.forEach(tr => { colsToRemove.forEach(idx => { if(tr.cells[idx]) tr.deleteCell(idx); }); });
        let wb = XLSX.utils.table_to_book(clone, {sheet: "Sheet1"});
        XLSX.writeFile(wb, fileName + "_" + new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().split('T')[0] + ".xlsx");
        if(window.addLog) window.addLog(`تم تصدير تقرير إكسيل: ${fileName}`);
    };

    window.printSection = (sectionId) => {
        if(!window.myPermissions.canExportFinance && currentUserRole !== 'admin') return alert('عفواً، لا تمتلك صلاحية طباعة التقارير.');
        window.print();
    };

    // حالة الحاسبة اليدوية: مصدر المقدم/الدفعات (مبلغ أم نسبة) وأي بند مثبت (المدة أم القسط)
    window.__calcSrc = window.__calcSrc || { down: 'amount', d: 'amount', downPct: 0, dPct: 0 };
    window.__calcLock = window.__calcLock || 'months';
    window.__calcMonthly = window.__calcMonthly || 0;

    window.resetCalcState = () => {
        window.__calcSrc = { down: 'amount', d: 'amount', downPct: 0, dPct: 0 };
        window.__calcLock = 'months';
        window.__calcMonthly = 0;
    };

    window.setCalcLock = (mode) => {
        if (mode === 'monthly' || mode === 'both') {
            const mi = document.getElementById('res_monthly_input');
            window.__calcMonthly = unformatMoney(cleanToEngNum(mi ? mi.value : '0'));
            if (!(window.__calcMonthly > 0)) mode = 'months';
        }
        if (mode === 'both') {
            const monthsInput = document.getElementById('m_months');
            const months = parseInt(cleanToEngNum(monthsInput ? monthsInput.value : '0')) || 0;
            if (!(months > 0)) mode = 'months';
        }
        window.__calcLock = mode;
        window.runCalc('lock');
    };

    const fmtPct = (n) => String(parseFloat(n.toFixed(2)));

    window.runCalc = (trigger) => {
        const totalInput = document.getElementById('m_total');
        const downInput = document.getElementById('m_down');
        const downPctInput = document.getElementById('m_down_pct');
        const dAmountInput = document.getElementById('m_d_amount');
        const dPctInput = document.getElementById('m_d_pct');
        const monthsInput = document.getElementById('m_months');
        const monthlyInput = document.getElementById('res_monthly_input');
        const resPctVal = document.getElementById('res_pct_val');
        const S = window.__calcSrc;

        let total = unformatMoney(cleanToEngNum(totalInput.value));
        let down = unformatMoney(cleanToEngNum(downInput.value));
        let downPct = parseFloat(cleanToEngNum(downPctInput.value)) || 0;
        let dAmount = unformatMoney(cleanToEngNum(dAmountInput.value));
        let dPct = parseFloat(cleanToEngNum(dPctInput.value)) || 0;
        let months = parseInt(cleanToEngNum(monthsInput.value)) || 0;
        let monthly = unformatMoney(cleanToEngNum(monthlyInput.value));

        // كتابة المدة بتستدعي 'price' من الصفحة: نفرّقها هنا عشان ما نعيد حساب المقدم والدفعات
        if (trigger === 'price' && document.activeElement === monthsInput) trigger = 'months';

        if (trigger === 'months' && window.__calcLock !== 'both') window.__calcLock = 'months';
        if (trigger === 'output_edit') {
            if (window.__calcLock !== 'both') window.__calcLock = 'monthly';
            window.__calcMonthly = monthly;
        }

        if (trigger === 'pct_input') {
            S.down = 'pct'; S.downPct = downPct;
            down = total * (downPct / 100);
        } else if (trigger === 'amount_input') {
            S.down = 'amount';
            downPct = total > 0 ? (down / total) * 100 : 0;
        } else if (trigger === 'd_pct') {
            S.d = 'pct'; S.dPct = dPct;
            dAmount = total * (dPct / 100);
        } else if (trigger === 'd_amount') {
            S.d = 'amount';
            dPct = total > 0 ? (dAmount / total) * 100 : 0;
        } else if (trigger === 'price') {
            // تغيير الإجمالي: اللي كتبه بالنسبة يتحسب من النسبة المكتوبة نفسها، واللي كتبه بالمبلغ يفضل بنفس المبلغ بالضبط
            if (S.down === 'pct' && S.downPct > 0) { downPct = S.downPct; down = total * (downPct / 100); }
            else { downPct = total > 0 && down > 0 ? (down / total) * 100 : 0; }
            if (S.d === 'pct' && S.dPct > 0) { dPct = S.dPct; dAmount = total * (dPct / 100); }
            else { dPct = total > 0 && dAmount > 0 ? (dAmount / total) * 100 : 0; }
        } else {
            // المدة/التثبيت: اللي اتكتب بالنسبة يتحسب من النسبة المخزنة، واللي اتكتب بالمبلغ يفضل بنفس المبلغ
            if (S.down === 'pct' && S.downPct > 0) { downPct = S.downPct; down = total * (downPct / 100); }
            else if (downPct > 0) downPct = total > 0 ? (down / total) * 100 : 0;
            if (S.d === 'pct' && S.dPct > 0) { dPct = S.dPct; dAmount = total * (dPct / 100); }
            else if (dPct > 0) dPct = total > 0 ? (dAmount / total) * 100 : 0;
        }

        let rem = total - down - dAmount;
        if (rem < 0) rem = 0;

        const bothLocked = window.__calcLock === 'both';
        let excess = 0;
        if (bothLocked) {
            // المدة والقسط يفضلوا ثابتين؛ الدفعات هي باقي السعر بعد المقدم والأقساط
            monthly = window.__calcMonthly;
            const balance = total - down - monthly * months;
            dAmount = Math.max(0, balance);
            excess = Math.max(0, -balance);
            dPct = total > 0 ? (dAmount / total) * 100 : 0;
            S.d = 'amount'; S.dPct = 0;
        } else if (window.__calcLock === 'monthly' && window.__calcMonthly > 0) {
            monthly = window.__calcMonthly;
            if (rem > 0) months = Math.ceil(rem / monthly);
            else months = 0;
            monthsInput.value = months > 0 ? months : '';
        } else if (trigger === 'output_edit') {
            if (monthly > 0 && rem > 0) {
                months = Math.ceil(rem / monthly);
                monthsInput.value = months;
            }
        } else {
            if (months > 0) monthly = rem / months;
            else monthly = 0;
        }

        if (trigger !== 'amount_input') downInput.value = down > 0 ? formatMoney(down) : '';
        if (trigger !== 'pct_input') downPctInput.value = downPct > 0 ? fmtPct(downPct) : '';
        if (bothLocked || trigger !== 'd_amount') dAmountInput.value = dAmount > 0 || bothLocked ? formatMoney(dAmount) : '';
        if (bothLocked || trigger !== 'd_pct') dPctInput.value = dPct > 0 || bothLocked ? fmtPct(dPct) : '';
        if (trigger !== 'output_edit') monthlyInput.value = monthly > 0 ? formatMoney(monthly) : '';

        dAmountInput.readOnly = bothLocked;
        dPctInput.readOnly = bothLocked;
        let bothHint = document.getElementById('calcBothHint');
        if (!bothHint) {
            bothHint = document.createElement('div');
            bothHint.id = 'calcBothHint';
            bothHint.className = 'text-[10px] font-bold mt-2 text-amber-700';
            dAmountInput.parentElement.insertAdjacentElement('afterend', bothHint);
        }
        bothHint.hidden = !bothLocked;
        bothHint.innerText = bothLocked ? (excess > 0
            ? `المقدم والأقساط أكبر من السعر بمبلغ ${formatMoney(excess)} ج. قلل القسط أو المدة.`
            : `الدفعات محسوبة تلقائياً: ${formatMoney(dAmount)} ج. لتقليلها زوّد القسط أو المدة.`) : '';

        let totalPct = downPct + dPct;
        if (resPctVal) resPctVal.innerText = totalPct > 0 ? `(إجمالي المقدم والدفعات: ${fmtPct(totalPct)}%)` : '';

        // اختيار المثبّت: المدة أو القسط
        let sel = document.getElementById('calcLockSel');
        if (!sel && monthsInput.parentElement) {
            sel = document.createElement('div');
            sel.id = 'calcLockSel';
            sel.className = 'flex gap-2 mb-3';
            sel.innerHTML = `<button type="button" id="calcLockMonths" onclick="window.setCalcLock('months')" class="flex-1 py-2 rounded-xl text-[10px] font-black border">ثبّت المدة</button><button type="button" id="calcLockMonthly" onclick="window.setCalcLock('monthly')" class="flex-1 py-2 rounded-xl text-[10px] font-black border">ثبّت القسط</button><button type="button" id="calcLockBoth" onclick="window.setCalcLock('both')" class="flex-1 py-2 rounded-xl text-[10px] font-black border">ثبّت الاتنين</button>`;
            monthsInput.insertAdjacentElement('afterend', sel);
        }
        const bm = document.getElementById('calcLockMonths'), bq = document.getElementById('calcLockMonthly');
        const bb = document.getElementById('calcLockBoth');
        if (bm && bq && bb) {
            const on = 'flex-1 py-2 rounded-xl text-[10px] font-black border bg-navy text-white border-navy';
            const off = 'flex-1 py-2 rounded-xl text-[10px] font-black border bg-white text-slate-500 border-slate-200';
            const isQ = window.__calcLock === 'monthly' && window.__calcMonthly > 0;
            bm.className = !bothLocked && !isQ ? on : off;
            bq.className = isQ ? on : off;
            bb.className = bothLocked ? on : off;
        }
    };

    window.generateAndSendToMap = async () => {
        const code = document.getElementById('m_code').innerText;
        const area = document.getElementById('m_area').innerText || '';
        const origPrice = parseFloat(document.getElementById('m_original_price').value) || 0;
        const prop = dataStore.find(p => p.code === code) || {};
        const size = prop.size || '-';
        const floor = prop.officialFloor || prop.floor || '-';
        const finish = prop.finish || '-';

        const checkboxes = document.querySelectorAll('.plan-checkbox:checked');
        let selectedPlans = Array.from(checkboxes).map(cb => cb.value);

        let totalNumForMap = unformatMoney(cleanToEngNum(document.getElementById('m_total').value));
        let downNumForMap = unformatMoney(cleanToEngNum(document.getElementById('m_down').value));
        let monthsForMap = document.getElementById('m_months').value || "0";
        let monthlyForMap = unformatMoney(cleanToEngNum(document.getElementById('res_monthly_input').value));

        if(totalNumForMap === 0 && selectedPlans.length > 0) {
            totalNumForMap = origPrice;
            if(selectedPlans[0] === 'cash') {
                totalNumForMap = origPrice - (origPrice * (cashDiscountStore/100));
                downNumForMap = totalNumForMap;
                monthsForMap = "0";
                monthlyForMap = 0;
            } else {
                const p = paymentPlansStore.find(x => x.id === selectedPlans[0]);
                if(p) {
                    downNumForMap = origPrice * (p.downPct/100);
                    monthsForMap = p.months;
                    monthlyForMap = (origPrice - downNumForMap) / p.months;
                }
            }
        }

        let message = `مساء الخير يا فندم، بناءً على تواصلنا، ده تفاصيل وعرض السعر الخاص بالوحدة بحدائق الأهرام 🌟:\n\n📌 الكود: ${code}\n📍 العمارة/المنطقة: ${area}\n📐 المساحة: ${size} متر\n🏢 الدور: ${floor}\n✨ التشطيب: ${finish}\n\n💰 السعر الإجمالي: ${formatMoney(origPrice)} جنيهاً\n`;

        if (selectedPlans.length > 0) {
            message += `\n📊 *أنظمة السداد المتاحة لحضرتك:*\n\n`;
            selectedPlans.forEach((planVal) => {
                if (planVal === 'cash') {
                    let cashPrice = origPrice - (origPrice * (cashDiscountStore / 100));
                    message += `✅ *نظام الدفع الكاش (خصم ${cashDiscountStore}%):*\n💵 السعر كاش: ${formatMoney(cashPrice)} جنيهاً\n\n`;
                } else {
                   const planDef = paymentPlansStore.find(p => p.id === planVal);
                    if (planDef) {
                        let planDown = origPrice * (planDef.downPct / 100);
                        let periodicTotal = 0;
                        let periodicMsg = "";
                        
                        if (planDef.periodic && planDef.periodic.length > 0) {
                            planDef.periodic.forEach(per => {
                                let pAmt = origPrice * (per.pct / 100);
                                periodicTotal += pAmt;
                                periodicMsg += `💸 دفعة ${per.pct}% (بعد ${per.afterMonths} شهر): ${formatMoney(pAmt)} ج\n`;
                            });
                        }

                        let planRem = origPrice - planDown - periodicTotal;
                        let planMonthly = planDef.months > 0 ? (planRem / planDef.months) : 0;
                        
                        message += `✅ *${planDef.name}:*\n💵 المقدم: ${formatMoney(planDown)} ج (${planDef.downPct}%)\n${periodicMsg}📅 القسط الشهري: ${formatMoney(planMonthly)} ج على ${planDef.months} شهر.\n\n`;
                    }
                }
            });
        } else {
            const totalManual = unformatMoney(cleanToEngNum(document.getElementById('m_total').value));
            const downManual = unformatMoney(cleanToEngNum(document.getElementById('m_down').value));
            const monthsManual = document.getElementById('m_months').value || "0";
            const monthlyManual = unformatMoney(cleanToEngNum(document.getElementById('res_monthly_input').value));
            const downPctManual = totalManual > 0 ? Math.round((downManual / totalManual) * 100) : 0;
            
            // قراءة قيمة الدفعات المخصصة لو موجودة
            const customPeriodicManual = unformatMoney(cleanToEngNum(document.getElementById('m_d_amount')?.value || '0'));
            
            message += `\n📊 *نظام السداد المقترح:*\n💵 الإجمالي: ${formatMoney(totalManual)} ج\n💵 المقدم: ${formatMoney(downManual)} ج (${downPctManual}%)`;
            
            // إضافة سطر الدفعات للرسالة في حال تم إدخالها
            if (customPeriodicManual > 0) {
                message += `\n💸 الدفعات الاستثنائية: ${formatMoney(customPeriodicManual)} ج`;
            }
            
            message += `\n📅 القسط الشهري: ${formatMoney(monthlyManual)} ج على ${monthsManual} شهر.\n\n`;
        }

        const includeMap = document.getElementById('includeMapLink') ? document.getElementById('includeMapLink').checked : true;
        if (includeMap) {
            const linkData = { sn: window.currentAgentName, sp: currentAgentPhone, sw: currentAgentWhatsapp, c: code, a: area, t: totalNumForMap, d: downNumForMap, m: monthsForMap, mo: monthlyForMap };
            const encodedData = btoa(unescape(encodeURIComponent(JSON.stringify(linkData))));
            const mapPageUrl = "map.html"; 
            const baseUrl = window.location.origin + window.location.pathname.replace(/\/[^\/]*$/, '');
            const finalLink = `${baseUrl}/${mapPageUrl}?v=${encodedData}`;
            message += `📍 لمعاينة الوحدة وموقع العمارة على الخريطة (اضغط على اللينك):\n${finalLink}\n\n`;
        }

        message += `شركة عقاري اليوم تسعد بخدمتكم دائماً 🏢✨`;


        /* عداد العروض: رقم صغير على مستند الموظف نفسه (linkStats.<yyyy-mm>) بدل ما التقارير
           تقرأ مجموعة agent_activity اللي الـ shim بيوقفها عمدًا (كل القراءات كانت بترجع 0). */
        try {
            const __uid = (auth && auth.currentUser && auth.currentUser.uid) || '';
            if (__uid) {
                const { increment: __inc } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
                const __m = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 7);
                await updateDoc(doc(db, 'users', __uid), { ['linkStats.' + __m]: __inc(1), linkTotal: __inc(1) });
            }
        } catch (e) { console.warn('link counter failed', e); }

        navigator.clipboard.writeText(message).then(() => {
            if(window.showToast) window.showToast("تم نسخ رسالة العرض بنجاح 📋", "success");
            if(document.getElementById('calcModal')) document.getElementById('calcModal').style.display='none';
        }).catch(err => {
            if(window.showToast) window.showToast("حدث خطأ أثناء النسخ، يرجى المحاولة يدوياً", "error");
        });
    };

    window.currentStatusPropId = null;

    // =========================================================
    // ⚙️ إعدادات العمولات الموحدة
    // =========================================================
    window.COMMISSION_RATES = {
        personal: { sales: 10000, tl: 5000 },  
        company:  { sales: 8000,  tl: 4000 },  
        indirect: { sales: 4000,  tl: 2000 }   
    };

    window.globalPartnersStore = [];
    // 🎯 تم تحويلها لدالة يتم استدعاؤها فقط بعد التأكد من الصلاحيات لتنظيف الكونسول
    window.startGlobalPartnersListener = () => {
        onSnapshot(doc(db, 'settings', 'globalPartners'), (snap) => {
            if(snap.exists()) window.globalPartnersStore = snap.data().partners || [];
            else window.globalPartnersStore = [];
            if(window.renderGlobalPartnersAdmin) window.renderGlobalPartnersAdmin();
        });
    };

    window.renderGlobalPartnersAdmin = () => {
        const container = document.getElementById('adminGlobalPartnersContainer');
        if (!container) return;
        if (!window.globalPartnersStore || window.globalPartnersStore.length === 0) {
            container.innerHTML = '<p class="text-[10px] text-slate-400 text-center py-2 italic">لا يوجد شركاء ثابتين مسجلين.</p>';
            return;
        }
        container.innerHTML = window.globalPartnersStore.map((p, i) => `
            <div class="bg-purple-50 border border-purple-200 px-3 py-2 rounded-lg text-xs text-purple-900 flex items-center justify-between shadow-sm font-black w-full mb-1.5">
                <span>🤝 ${window.escapeHtml(p.name)} <span class="text-slate-500 font-normal ml-1">(${p.value} ${p.type === 'pct' ? '%' : 'ج ثابت'})</span></span>
                <button onclick="window.deleteGlobalPartner(${i})" class="text-red-500 hover:text-red-700 bg-white border px-2 py-0.5 rounded text-[10px]">حذف</button>
            </div>
        `).join('');
    };

    window.addGlobalPartner = async () => {
        if(!window.myPermissions.canManageFinanceSettings && currentUserRole !== 'admin') return alert('عفواً، ليس لديك صلاحية.');
        const name = document.getElementById('admin_partner_name').value.trim();
        const val = parseFloat(document.getElementById('admin_partner_val').value) || 0;
        const type = document.getElementById('admin_partner_type').value;
        if(!name || val <= 0) return alert('أدخل اسم الشريك ونسبته/قيمته بشكل صحيح.');
        let newPartners = [...(window.globalPartnersStore || []), { name, value: val, type }];
        await setDoc(doc(db, 'settings', 'globalPartners'), { partners: newPartners });
        document.getElementById('admin_partner_name').value = '';
        document.getElementById('admin_partner_val').value = '';
        alert('تم حفظ الشريك بنجاح! هيظهر أوتوماتيك في أي بيعة جديدة.');
    };

    window.deleteGlobalPartner = async (index) => {
        if(!window.myPermissions.canManageFinanceSettings && currentUserRole !== 'admin') return alert('عفواً، ليس لديك صلاحية.');
        if(confirm('متأكد من حذف هذا الشريك؟')) {
            let newPartners = [...window.globalPartnersStore];
            newPartners.splice(index, 1);
            await setDoc(doc(db, 'settings', 'globalPartners'), { partners: newPartners });
        }
    };

    // دالة ذكية لاستخراج بيانات التيم الحالي لأي سيلز بالاسم لحفظه تاريخياً على البيعة
    window.resolveAgentTeamSnapshot = (agentNameStr) => {
        const clean = String(agentNameStr || '').trim();
        if (!clean || clean === 'مجلس الإدارة') return { teamId: 'BOARD', teamName: 'مجلس الإدارة' };
        if (window.allUsersData && window.teamsStore) {
            const foundUser = window.allUsersData.find(u => String(u.name || '').trim() === clean);
            if (foundUser && foundUser.teamId) {
                const foundTeam = window.teamsStore.find(t => t.id === foundUser.teamId || t.name === foundUser.teamId);
                if (foundTeam) return { teamId: foundTeam.id, teamName: foundTeam.name };
            }
        }
        if (clean === window.currentAgentName && window.currentUserTeamName) {
            return { teamId: window.currentUserTeamId || '', teamName: window.currentUserTeamName };
        }
        return { teamId: 'NO_TEAM', teamName: 'بدون تيم' };
    };

    window.toggleResSecondSalesBox = (forceState) => {
        const box = document.getElementById('resSecondSalesBox');
        if (!box) return;
        const show = typeof forceState === 'boolean' ? forceState : (box.style.display === 'none' || box.style.display === '');
        box.style.display = show ? 'block' : 'none';
        if (!show) {
            if (document.getElementById('res_second_sales_name')) document.getElementById('res_second_sales_name').value = '';
            if (document.getElementById('res_sharedFirstPct')) document.getElementById('res_sharedFirstPct').value = 50;
            if (document.getElementById('res_sharedSecondPct')) document.getElementById('res_sharedSecondPct').value = 50;
            if (document.getElementById('res_sharedCommFirstPct')) document.getElementById('res_sharedCommFirstPct').value = 50;
            if (document.getElementById('res_sharedCommSecondPct')) document.getElementById('res_sharedCommSecondPct').value = 50;
        }
    };

    window.syncResSharedSplit = (type, changedIdx) => {
        const firstId = type === 'target' ? 'res_sharedFirstPct' : 'res_sharedCommFirstPct';
        const secondId = type === 'target' ? 'res_sharedSecondPct' : 'res_sharedCommSecondPct';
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

    window.toggleResBrokerFields = (val) => {
        const bDiv = document.getElementById('resBrokerDetailsWrapper');
        if (bDiv) bDiv.style.display = (val === 'indirect') ? 'block' : 'none';
        const cDiv = document.getElementById('resCompanySourceWrapper');
        if (cDiv) cDiv.style.display = (val === 'company') ? 'block' : 'none';
    };

    window.saveNewCampaignNameFromRes = async () => {
        const inp = document.getElementById('res_companyCampaignName');
        if (!inp || !inp.value.trim()) return window.showToast('اكتب اسم الكامبين أولاً!', 'error');
        const cInputMain = document.getElementById('companyCampaignName');
        if (cInputMain) cInputMain.value = inp.value.trim();
        await window.saveNewCampaignName();
    };

    // فتح شاشة الحجز المختصرة وتعبئة بيانات الوحدة
    window.openReservationFormModal = (propId) => {
        const prop = (window.dataStore || []).find(p => p.id === propId);
        if (!prop) return alert('لم يتم العثور على الوحدة!');
        window.currentStatusPropId = propId;

        if (document.getElementById('res_propId')) document.getElementById('res_propId').value = propId;
        if (document.getElementById('res_code')) document.getElementById('res_code').innerText = prop.code || '-';
        if (document.getElementById('res_area')) document.getElementById('res_area').innerText = prop.area || '-';
        if (document.getElementById('res_size')) document.getElementById('res_size').innerText = (prop.size || 0) + ' م';
        if (document.getElementById('res_floor')) document.getElementById('res_floor').innerText = prop.officialFloor || prop.floor || '-';
        if (document.getElementById('res_basePrice')) document.getElementById('res_basePrice').innerText = window.formatMoney(prop.price || 0) + ' ج';

        const isBoard = prop.commissionSource === 'board' || prop.buyerName === 'مجلس الإدارة';
        const boardChk = document.getElementById('isBoardDealRes');
        if (boardChk) {
            boardChk.checked = isBoard;
            if (document.getElementById('resCustomerDataWrapper')) document.getElementById('resCustomerDataWrapper').style.display = isBoard ? 'none' : 'block';
            if (document.getElementById('resCommSourceWrapper')) document.getElementById('resCommSourceWrapper').style.display = isBoard ? 'none' : 'block';
        }

        if (document.getElementById('res_c_name')) document.getElementById('res_c_name').value = (!isBoard && prop.buyerName) ? prop.buyerName : '';
        if (document.getElementById('res_c_phone')) document.getElementById('res_c_phone').value = (!isBoard && prop.buyerPhone && prop.buyerPhone !== '-') ? prop.buyerPhone : '';

        const rawSales = (!isBoard && prop.salesName) ? prop.salesName : (window.currentAgentName || '');
        const sParts = String(rawSales).split(/[\s]*[\+\/،,][\s]*|[\s]+و[\s]+/).map(n => n.trim()).filter(Boolean);
        if (document.getElementById('res_sales_name')) document.getElementById('res_sales_name').value = sParts[0] || '';
        if (sParts.length >= 2) {
            window.toggleResSecondSalesBox(true);
            if (document.getElementById('res_second_sales_name')) document.getElementById('res_second_sales_name').value = sParts[1] || '';
            const t1 = prop.sharedFirstPct !== undefined ? Number(prop.sharedFirstPct) : 50;
            const c1 = prop.sharedCommFirstPct !== undefined ? Number(prop.sharedCommFirstPct) : t1;
            if (document.getElementById('res_sharedFirstPct')) document.getElementById('res_sharedFirstPct').value = t1;
            if (document.getElementById('res_sharedSecondPct')) document.getElementById('res_sharedSecondPct').value = +(100 - t1).toFixed(1);
            if (document.getElementById('res_sharedCommFirstPct')) document.getElementById('res_sharedCommFirstPct').value = c1;
            if (document.getElementById('res_sharedCommSecondPct')) document.getElementById('res_sharedCommSecondPct').value = +(100 - c1).toFixed(1);
        } else {
            window.toggleResSecondSalesBox(false);
        }

        if (document.getElementById('res_booking_amt')) document.getElementById('res_booking_amt').value = prop.downPaymentReceived || prop.reservationData?.bookingAmt || '';
        if (document.getElementById('res_booking_method')) document.getElementById('res_booking_method').value = prop.downPaymentMethod || prop.reservationData?.bookingMethod || 'كاش';

        const cSrc = (!isBoard && prop.commissionSource) ? prop.commissionSource : 'company';
        if (document.getElementById('res_commissionSource')) document.getElementById('res_commissionSource').value = cSrc;
        window.toggleResBrokerFields(cSrc);

        if (document.getElementById('res_companyLeadType')) document.getElementById('res_companyLeadType').value = prop.companyLeadType || 'حملة إعلانية (Campaign)';
        if (document.getElementById('res_companyCampaignName')) document.getElementById('res_companyCampaignName').value = prop.companyCampaignName || '';
        if (document.getElementById('res_brokerName')) document.getElementById('res_brokerName').value = prop.brokerName || '';
        if (document.getElementById('res_brokerComm')) document.getElementById('res_brokerComm').value = prop.brokerCommission || '';
        if (typeof window.renderSavedCampaignsDatalist === 'function') window.renderSavedCampaignsDatalist();

        const now = new Date();
        now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
        if (document.getElementById('res_status_date')) document.getElementById('res_status_date').value = now.toISOString().slice(0, 16);

        const modal = document.getElementById('reservationFormModal');
        if (modal) {
            document.body.appendChild(modal);
            modal.style.zIndex = '109999';
            modal.style.display = 'flex';
        }
    };

    // حفظ استمارة الحجز + ربط كل بياناتها بالوحدة + إغلاق النافذة فوراً وأوتوماتيك
    window.saveReservationForm = async () => {
        const propId = document.getElementById('res_propId')?.value || window.currentStatusPropId;
        if (!propId) return (alert('لم يتم التعرف على كود الوحدة!'), false);

        const isBoard = document.getElementById('isBoardDealRes')?.checked || false;
        const cName = isBoard ? 'مجلس الإدارة' : (document.getElementById('res_c_name')?.value.trim() || '');
        const cPhone = isBoard ? '-' : (document.getElementById('res_c_phone')?.value.trim() || '');
        const primarySales = isBoard ? 'مجلس الإدارة' : (document.getElementById('res_sales_name')?.value.trim() || window.currentAgentName || '');
        const secondBoxOpen = document.getElementById('resSecondSalesBox') && document.getElementById('resSecondSalesBox').style.display !== 'none';
        const secondSales = (!isBoard && secondBoxOpen) ? (document.getElementById('res_second_sales_name')?.value.trim() || '') : '';
        const fullSalesName = (primarySales && secondSales) ? `${primarySales} + ${secondSales}` : primarySales;

        if (!isBoard && !cName) return (alert('⚠️ يرجى إدخال اسم العميل لتأكيد الحجز!'), false);
        if (!isBoard && !primarySales) return (alert('⚠️ يرجى اختيار اسم السيلز!'), false);

        const bookingAmt = Number(document.getElementById('res_booking_amt')?.value) || 0;
        const bookingMethod = document.getElementById('res_booking_method')?.value || 'كاش';

        const commSource = isBoard ? 'board' : (document.getElementById('res_commissionSource')?.value || 'company');
        const companyLeadType = (!isBoard && commSource === 'company') ? (document.getElementById('res_companyLeadType')?.value || '') : '';
        const companyCampaignName = (!isBoard && commSource === 'company') ? (document.getElementById('res_companyCampaignName')?.value.trim() || '') : '';
        const brokerName = (!isBoard && commSource === 'indirect') ? (document.getElementById('res_brokerName')?.value.trim() || '') : '';
        const brokerComm = (!isBoard && commSource === 'indirect') ? (Number(document.getElementById('res_brokerComm')?.value) || 0) : 0;
        const brokerCommType = (!isBoard && commSource === 'indirect') ? (document.getElementById('res_brokerCommType')?.value || 'val') : 'val';

        const sharedTargetPct = secondSales ? (Number(document.getElementById('res_sharedFirstPct')?.value) || 50) : 100;
        const sharedCommPct = secondSales ? (Number(document.getElementById('res_sharedCommFirstPct')?.value) || sharedTargetPct) : 100;

        const rawDateVal = document.getElementById('res_status_date')?.value;
        const dObj = rawDateVal ? new Date(rawDateVal) : new Date();
        const cleanDate = `${dObj.getFullYear()}-${String(dObj.getMonth() + 1).padStart(2, '0')}-${String(dObj.getDate()).padStart(2, '0')}`;
        const cleanMonth = `${dObj.getFullYear()}-${String(dObj.getMonth() + 1).padStart(2, '0')}`;

        // ختم التيم الحالي للسيلز على الحجز
        const team1Snap = window.resolveAgentTeamSnapshot(primarySales);
        const team2Snap = secondSales ? window.resolveAgentTeamSnapshot(secondSales) : { teamId: '', teamName: '' };

        const payload = {
            status: 'تم الحجز',
            buyerName: cName,
            buyerPhone: cPhone,
            salesName: fullSalesName,
            agentName: fullSalesName,
            teamName: team1Snap.teamName,
            dealTeamId: team1Snap.teamId,
            dealTeamName: team1Snap.teamName,
            secondDealTeamId: team2Snap.teamId,
            secondDealTeamName: team2Snap.teamName,
            sharedFirstPct: sharedTargetPct,
            sharedCommFirstPct: sharedCommPct,
            commissionSource: commSource,
            companyLeadType: companyLeadType,
            companyCampaignName: companyCampaignName,
            brokerName: brokerName,
            brokerCommission: brokerComm,
            brokerCommType: brokerCommType,
            statusDate: cleanDate,
            date: cleanDate,
            statusDateTime: rawDateVal || new Date().toISOString(),
            statusTimestamp: Date.now(),
            statusMonth: cleanMonth,
            month: cleanMonth,
            reservationData: {
                cName,
                cPhone,
                salesName: fullSalesName,
                date: cleanDate
            }
        };

        if (window.showLoader) window.showLoader();
        try {
            await updateDoc(doc(db, 'properties', propId), payload);
            if (Array.isArray(window.dataStore)) {
                const idx = window.dataStore.findIndex(p => p.id === propId);
                if (idx !== -1) window.dataStore[idx] = { ...window.dataStore[idx], ...payload };
            }

            // إغلاق نافذة الحجز أوتوماتيك فوراً لمنع أي لخبطة
            const resModal = document.getElementById('reservationFormModal');
            if (resModal) resModal.style.display = 'none';

            if (window.renderTable) window.renderTable();
            if (window.updateReportData) window.updateReportData();
            if (window.showToast) window.showToast(`✅ تم تأكيد حجز الوحدة وحفظ كافة البيانات بنجاح!`, 'success');
            return true;
        } catch (err) {
            alert('حدث خطأ أثناء حفظ الحجز: ' + err.message);
            return false;
        } finally {
            if (window.hideLoader) window.hideLoader();
        }
    };

    // فتح شاشة إتمام البيع مع سحب كل البيانات المحفوظة مسبقاً في الحجز أوتوماتيك!
    window.openStatusModal = (id, currentBuyer, currentPhone, currentSales) => {
        if(!window.myPermissions.canChangeStatus && currentUserRole !== 'admin') {
            if(window.showToast) window.showToast('عفواً، ليس لديك صلاحية لتغيير الحالة.', 'error');
            return;
        }

        window.currentStatusPropId = id;
        const prop = (window.dataStore || []).find(p => p.id === id) || {};

        const savedBuyer = currentBuyer || prop.buyerName || prop.reservationData?.cName || '';
        const savedPhone = currentPhone || prop.buyerPhone || prop.reservationData?.cPhone || '';
        const savedSales = currentSales || prop.salesName || prop.reservationData?.salesName || window.currentAgentName || '';
        const isBoard = prop.commissionSource === 'board' || savedBuyer === 'مجلس الإدارة';

        const isBoardChk = document.getElementById('isBoardDealSale');
        if(isBoardChk) {
            isBoardChk.checked = isBoard;
            document.getElementById('saleCustomerDataWrapper').style.display = isBoard ? 'none' : 'block';
            if(document.getElementById('commissionSourceWrapper')) document.getElementById('commissionSourceWrapper').style.display = isBoard ? 'none' : 'block';
            if(document.getElementById('companySourceDetailsWrapper')) document.getElementById('companySourceDetailsWrapper').style.display = isBoard ? 'none' : 'block';
        }

        if(document.getElementById('buyerName')) document.getElementById('buyerName').value = isBoard ? '' : savedBuyer;
        if(document.getElementById('buyerPhone')) document.getElementById('buyerPhone').value = (isBoard || savedPhone === '-') ? '' : savedPhone;
        
        // سحب السيلز الأساسي والسيلز المشترك ونسبهم المحفوظة وقت الحجز
        const salesParts = String(isBoard ? '' : savedSales).split(/[\s]*[\+\/،,][\s]*|[\s]+و[\s]+/).map(n => n.trim()).filter(Boolean);
        if(document.getElementById('salesName')) document.getElementById('salesName').value = salesParts[0] || '';
        if (salesParts.length >= 2) {
            window.toggleSecondSalesBox(true);
            if(document.getElementById('secondSalesName')) document.getElementById('secondSalesName').value = salesParts[1] || '';
            const t1 = prop.sharedFirstPct !== undefined ? Number(prop.sharedFirstPct) : 50;
            const c1 = prop.sharedCommFirstPct !== undefined ? Number(prop.sharedCommFirstPct) : t1;
            if(document.getElementById('sharedFirstPct')) document.getElementById('sharedFirstPct').value = t1;
            if(document.getElementById('sharedSecondPct')) document.getElementById('sharedSecondPct').value = +(100 - t1).toFixed(1);
            if(document.getElementById('sharedCommFirstPct')) document.getElementById('sharedCommFirstPct').value = c1;
            if(document.getElementById('sharedCommSecondPct')) document.getElementById('sharedCommSecondPct').value = +(100 - c1).toFixed(1);
        } else {
            window.toggleSecondSalesBox(false);
        }

        // سحب مبلغ العربون/المقدم وطريقة الدفع ومصدر البيعة والكامبين أوتوماتيك من الحجز
        const savedDown = prop.downPaymentReceived || prop.reservationData?.bookingAmt || '';
        if(document.getElementById('downPaymentInput')) document.getElementById('downPaymentInput').value = savedDown ? window.formatMoney(savedDown) : '';
        if(document.getElementById('downPaymentMethod')) document.getElementById('downPaymentMethod').value = prop.downPaymentMethod || prop.reservationData?.bookingMethod || 'كاش';

        const savedCommSrc = (!isBoard && prop.commissionSource) ? prop.commissionSource : 'company';
        if(document.getElementById('commissionSource')) {
            document.getElementById('commissionSource').value = savedCommSrc;
            window.toggleBrokerFields(savedCommSrc);
        }
        if(document.getElementById('companyLeadType')) document.getElementById('companyLeadType').value = prop.companyLeadType || 'حملة إعلانية (Campaign)';
        if(document.getElementById('companyCampaignName')) document.getElementById('companyCampaignName').value = prop.companyCampaignName || '';
        if(document.getElementById('brokerName')) document.getElementById('brokerName').value = prop.brokerName || '';
        if(document.getElementById('brokerComm')) document.getElementById('brokerComm').value = prop.brokerCommission || '';
        if(document.getElementById('brokerCommType') && prop.brokerCommType) document.getElementById('brokerCommType').value = prop.brokerCommType;
        if(typeof window.renderSavedCampaignsDatalist === 'function') window.renderSavedCampaignsDatalist();

        const modal = document.getElementById('statusDetailsModal');
        if(modal) {
            document.body.appendChild(modal);
            modal.style.zIndex = '109999';
            modal.style.display = 'flex';
        }
        
        const now = new Date();
        now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
        const dateField = document.getElementById('customStatusDate');
        if(dateField) dateField.value = now.toISOString().slice(0, 16);

        // Attach robust auto-close behavior for datetime inputs (avoids native picker sticking)
        const attachDatePickerAutoClose = (el) => {
            if(!el) return;
            if(el.dataset.autoCloseAttached) return;
            el.dataset.autoCloseAttached = '1';

            const closeFn = () => { try { el.blur(); } catch(_){} };
            const onceClose = () => { closeFn(); el.removeEventListener('change', onceClose); el.removeEventListener('input', onceClose); };

            el.addEventListener('change', onceClose);
            el.addEventListener('input', onceClose);
            el.addEventListener('keydown', (ev) => { if(ev.key === 'Enter') closeFn(); });
        };

        attachDatePickerAutoClose(dateField);

       if (!document.getElementById('partnersContainer')) {
            const wrapper = document.createElement('div');
            wrapper.className = "bg-purple-50 p-3 rounded-xl border border-purple-100 mb-3 text-right";
            wrapper.innerHTML = `
                <div class="flex justify-between items-center border-b border-purple-200 pb-1 mb-2">
                    <h4 class="text-[10px] text-purple-800 font-black">🤝 تقسيم العمولة (Sourcer & Closer) وشركاء إضافيين</h4>
                    <button type="button" onclick="window.addPartnerRow()" class="bg-purple-600 text-white px-2 py-1 rounded text-[9px] font-bold hover:bg-purple-700 transition">+ إضافة شريك حر</button>
                </div>
                
                <div class="grid grid-cols-2 gap-2 mb-3 bg-white p-2 rounded border border-purple-100">
                     <div>
                        <label class="text-[9px] text-slate-500 font-bold block mb-1">جاب العميل (Sourcer)</label>
                        <input id="sourcerName" type="text" placeholder="اسم السورس" class="w-full border p-1.5 rounded outline-none text-xs text-center">
                        <div class="flex mt-1 gap-1">
                            <input id="sourcerVal" type="number" placeholder="القيمة" class="w-2/3 border p-1 rounded outline-none text-xs eng-num text-center">
                            <select id="sourcerType" class="w-1/3 border p-1 rounded outline-none text-[10px] font-bold">
                                <option value="pct">%</option>
                                <option value="val">ج</option>
                            </select>
                        </div>
                    </div>
                     <div>
                        <label class="text-[9px] text-slate-500 font-bold block mb-1">أقفل البيعة (Closer)</label>
                        <input id="closerName" type="text" placeholder="اسم الكلوزر" class="w-full border p-1.5 rounded outline-none text-xs text-center">
                        <div class="flex mt-1 gap-1">
                            <input id="closerVal" type="number" placeholder="القيمة" class="w-2/3 border p-1 rounded outline-none text-xs eng-num text-center">
                            <select id="closerType" class="w-1/3 border p-1 rounded outline-none text-[10px] font-bold">
                                <option value="pct">%</option>
                                <option value="val">ج</option>
                            </select>
                        </div>
                    </div>
                </div>

                <div id="globalPartnersList" class="flex flex-col gap-1 mb-2"></div>
                <div id="partnersContainer" class="flex flex-col gap-1 border-t border-purple-200 pt-2"></div>
            `;
            const btnGroup = document.querySelector('#statusDetailsModal .flex.gap-2.mt-4');
            if(btnGroup) btnGroup.parentNode.insertBefore(wrapper, btnGroup);
        } else {
            document.getElementById('partnersContainer').innerHTML = ''; 
            if(document.getElementById('sourcerName')) document.getElementById('sourcerName').value = '';
            if(document.getElementById('sourcerVal')) document.getElementById('sourcerVal').value = '';
            if(document.getElementById('closerName')) document.getElementById('closerName').value = '';
            if(document.getElementById('closerVal')) document.getElementById('closerVal').value = '';
        }

        const globalList = document.getElementById('globalPartnersList');
        if (globalList) {
            if (window.globalPartnersStore && window.globalPartnersStore.length > 0) {
                globalList.innerHTML = window.globalPartnersStore.map((p, i) => `
                    <label class="flex items-center justify-between bg-white p-2 rounded border border-purple-100 cursor-pointer hover:bg-purple-100 transition">
                        <div class="flex items-center gap-2">
                            <input type="checkbox" class="global-partner-chk w-4 h-4 text-purple-600 rounded" data-name="${window.escapeHtml(p.name)}" data-val="${p.value}" data-type="${p.type}">
                            <span class="text-[11px] font-bold text-navy">${window.escapeHtml(p.name)}</span>
                        </div>
                        <span class="text-[10px] bg-purple-200 text-purple-900 px-2 py-0.5 rounded-full font-black">${p.value} ${p.type === 'pct' ? '%' : 'ج'}</span>
                    </label>
                `).join('');
            } else {
                globalList.innerHTML = '';
            }
        }
    };

    window.addPartnerRow = () => {
        const container = document.getElementById('partnersContainer');
        if (!container) return;

        const row = document.createElement('div');
        row.className = 'partner-row flex gap-2 items-center mt-2';
        row.innerHTML = `
            <input type="text" placeholder="اسم الشريك" class="partner-name flex-1 border p-2 rounded bg-white outline-none text-xs">
            <input type="number" placeholder="القيمة" class="partner-amount w-24 border p-2 rounded bg-white outline-none text-xs eng-num text-center">
            <select class="partner-type border p-2 rounded bg-white outline-none text-xs font-bold">
                <option value="val">ج (ثابت)</option>
                <option value="pct">% (نسبة)</option>
            </select>
            <button type="button" onclick="this.parentElement.remove()" class="text-red-400 hover:text-red-600 font-black text-lg leading-none px-1" title="حذف الشريك">×</button>
        `;
        container.appendChild(row);
    };

   window.saveNewSaleNow = async () => {
        if(!window.myPermissions.canChangeStatus && currentUserRole !== 'admin') return (alert('عفواً، ليس لديك صلاحية.'), false);
        
        const propId = window.currentStatusPropId || 
                    (window.currentPendingStatus ? window.currentPendingStatus.id : null) || 
                    window.curId || 
                    window.currentEditId;
                    
        if (!propId) return (alert("⚠️ خطأ أمني/تقني: النظام لم يتعرف على كود الوحدة العقارية، يرجى إعادة فتح النافذة والحفظ مجدداً."), false);
    
    const isBoard = document.getElementById('isBoardDealSale') && document.getElementById('isBoardDealSale').checked;
    
    const bName = isBoard ? 'مجلس الإدارة' : (document.getElementById('buyerName')?.value.trim() || '');
    const bPhone = isBoard ? '-' : (document.getElementById('buyerPhone')?.value.trim() || '');
    const primarySales = isBoard ? 'مجلس الإدارة' : (document.getElementById('salesName')?.value.trim() || '');
    const secondSalesBoxVisible = document.getElementById('secondSalesBox') && document.getElementById('secondSalesBox').style.display !== 'none';
    const secondSales = (!isBoard && secondSalesBoxVisible) ? (document.getElementById('secondSalesName')?.value.trim() || '') : '';
    const sName = (primarySales && secondSales) ? `${primarySales} + ${secondSales}` : primarySales;

    const sDateRaw = document.getElementById('customStatusDate')?.value;
    const dpMethod = document.getElementById('downPaymentMethod')?.value || 'كاش';
    const dpBank = document.getElementById('bankNameInput')?.value.trim() || '';

        if (!sDateRaw) return (alert("⚠️ الرجاء اختيار التاريخ أولاً!"), false);

        const dateObj = new Date(sDateRaw);
        const cleanDate = `${dateObj.getFullYear()}-${String(dateObj.getMonth() + 1).padStart(2, '0')}-${String(dateObj.getDate()).padStart(2, '0')}`;
        const cleanMonth = `${dateObj.getFullYear()}-${String(dateObj.getMonth() + 1).padStart(2, '0')}`;

        const commSource = isBoard ? 'board' : (document.getElementById('commissionSource')?.value || 'company');
        const companyLeadType = (!isBoard && commSource === 'company') ? (document.getElementById('companyLeadType')?.value || '') : '';
        const companyCampaignName = (!isBoard && commSource === 'company') ? (document.getElementById('companyCampaignName')?.value.trim() || '') : '';
        
        const team1Snap = isBoard ? { teamId: 'BOARD', teamName: 'مجلس الإدارة' } : window.resolveAgentTeamSnapshot(primarySales);
        const team2Snap = (!isBoard && secondSales) ? window.resolveAgentTeamSnapshot(secondSales) : { teamId: '', teamName: '' };
        let detectedTeamName = team1Snap.teamName;
        let detectedTeamId = team1Snap.teamId;

        const parsedNames = sName.split(/[\s]*[\+\/،,][\s]*|[\s]+و[\s]+/).map(n => n.trim()).filter(n => n.length > 0);
        const namesCount = parsedNames.length;
        const sharedVal = document.getElementById('sharedFirstPct')?.value;
        const sharedTargetPct = (namesCount <= 1) ? 100 : ((sharedVal === '' || sharedVal === undefined) ? 50 : Number(sharedVal));
        const sharedCommVal = document.getElementById('sharedCommFirstPct')?.value;
        const sharedCommPct = (namesCount <= 1) ? 100 : ((sharedCommVal === '' || sharedCommVal === undefined) ? sharedTargetPct : Number(sharedCommVal));
        
        const brokerName = document.getElementById('brokerName')?.value.trim() || '';
        const rawBrokerComm = parseFloat(document.getElementById('brokerComm')?.value) || 0;
        const brokerCommType = document.getElementById('brokerCommType')?.value || 'val'; 

        if (!isBoard && commSource === 'indirect' && !brokerName) {
            return (alert("⚠️ الرجاء إدخال اسم شركة البروكر أو الشخص!"), false);
        }

        // جلب الأقساط القديمة المرتبطة بالوحدة (إن وجدت) قبل بدء المعاملة، لأن الاستعلامات غير متاحة داخل Transaction
        let oldInstDocs = [];
        try {
            const oldInstSnap = await getDocs(query(collection(db, 'installments'), where('propId', '==', propId)));
            oldInstDocs = oldInstSnap.docs;
        } catch (_) {}

        try {
        // 💡 أرشفة الأقساط القديمة قبل المعاملة: لا تتطلب أي تعديل في قواعد الحماية؛
        // لو القواعد الموجودة رفضت الكتابة في archived_installments تُترك الأقساط القديمة كما هي ولا يتم حذفها أبداً
        // الأرشفة تتم الآن داخل نفس المعاملة (لا يُكتب أي أرشيف إذا رُفضت البيعة)
            const propRef = doc(db, 'properties', propId);
            const { runTransaction } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
            // 🔒 المعاملة الذرية: قراءة حالة الوحدة وكتابة البيعة والأقساط في Transaction واحدة، وفايربيز يعيد المحاولة تلقائياً لو الوحدة اتغيرت أثناء التنفيذ (بيع من جهازين في نفس اللحظة)
            let updatePayload = {};
            let d = null;
            let finalSalesComm = 0;
            let finalTLComm = 0;
            const archiveStamp = Date.now();
            await runTransaction(db, async (transaction) => {
            const propSnap = await transaction.get(propRef); 
            if (!propSnap.exists()) throw new Error('UNIT_NOT_FOUND');

            d = propSnap.data();
            let rawPrice = d.price || d.Price || d.totalPrice || d['السعر'] || 0;
            let unitPrice = typeof rawPrice === 'number' ? rawPrice : Number(String(rawPrice).replace(/[^0-9\.]+/g, "")) || 0;

            if (unitPrice === 0) {
                unitPrice = (Number(d.unitPrice) || 0) * (Number(d.size) || 0);
            }

            if (unitPrice === 0) { alert("⚠️ المشكلة هنا: النظام مش لاقي أي سعر متسجل للشقة دي عشان يحسب منه العمولة!"); throw new Error('ABORTED_ALERTED'); }

            let finalBrokerComm = isBoard ? 0 : rawBrokerComm;
            if (!isBoard && brokerCommType === 'pct') {
                finalBrokerComm = unitPrice * (rawBrokerComm / 100);
            }

           let partnersData = [];
           
            // جلب السورس والكلوزر
            const sNameInput = document.getElementById('sourcerName')?.value.trim();
            const sVal = parseFloat(document.getElementById('sourcerVal')?.value) || 0;
            const sType = document.getElementById('sourcerType')?.value || 'pct';
            
            if (sNameInput && sVal > 0) {
                 let actualVal = sVal;
                 if (sType === 'pct') actualVal = unitPrice * (sVal / 100);
                 partnersData.push({ name: sNameInput, role: 'Sourcer', value: Math.round(actualVal), originalInput: sVal, type: sType });
            }

            const cNameInput = document.getElementById('closerName')?.value.trim();
            const cVal = parseFloat(document.getElementById('closerVal')?.value) || 0;
            const cType = document.getElementById('closerType')?.value || 'pct';
            
            if (cNameInput && cVal > 0) {
                 let actualVal = cVal;
                 if (cType === 'pct') actualVal = unitPrice * (cVal / 100);
                 partnersData.push({ name: cNameInput, role: 'Closer', value: Math.round(actualVal), originalInput: cVal, type: cType });
            }

            document.querySelectorAll('.global-partner-chk:checked').forEach(chk => {
                const pName = chk.getAttribute('data-name');
                const pVal = parseFloat(chk.getAttribute('data-val'));
                const pType = chk.getAttribute('data-type');
                let actualVal = pVal;
                if (pType === 'pct') actualVal = unitPrice * (pVal / 100);
                partnersData.push({ name: pName, role: 'شريك', value: Math.round(actualVal), originalInput: pVal, type: pType });
            });

            const pRows = document.querySelectorAll('.partner-row');
            pRows.forEach(row => {
                const pName = row.querySelector('.partner-name')?.value.trim();
                const pVal = parseFloat(row.querySelector('.partner-amount')?.value) || 0;
                const pType = row.querySelector('.partner-type')?.value || 'val';
                if (pName && pVal > 0) {
                    let actualVal = pVal;
                    if (pType === 'pct') actualVal = unitPrice * (pVal / 100);
                    partnersData.push({ name: pName, role: 'شريك', value: Math.round(actualVal), originalInput: pVal, type: pType });
                }
            });

            const millionsCount = unitPrice / 1_000_000;
            let rateS = 0, rateTL = 0, commLabel = '';
            
            if (isBoard) {
                rateS = 0; rateTL = 0; commLabel = 'مجلس الإدارة (بدون عمولة)';
                partnersData = []; // مسح أي شركاء بالغلط
            } else if (commSource === 'indirect') {
                rateS = window.COMMISSION_RATES.indirect.sales; rateTL = window.COMMISSION_RATES.indirect.tl; commLabel = 'غير مباشر (بروكر)';
            } else if (commSource === 'company') {
                rateS = window.COMMISSION_RATES.company.sales; rateTL = window.COMMISSION_RATES.company.tl; commLabel = 'مباشر (شركة)';
            } else if (commSource === 'personal') {
                rateS = window.COMMISSION_RATES.personal.sales; rateTL = window.COMMISSION_RATES.personal.tl; commLabel = 'دايركت شخصي';
            }

           const grossSalesComm = millionsCount * rateS;
            finalSalesComm = isBoard ? 0 : Math.round(grossSalesComm);
            const sales1CommAmt = isBoard ? 0 : Math.round(grossSalesComm * (sharedCommPct / 100));
            const sales2CommAmt = (isBoard || namesCount <= 1) ? 0 : Math.round(grossSalesComm * ((100 - sharedCommPct) / 100));
            finalTLComm = isBoard ? 0 : Math.round(millionsCount * rateTL);

            const targetStatus = window.currentPendingStatus ? window.currentPendingStatus.value : 'تم البيع';

            // 🛑 منع بيع نفس الوحدة مرتين: الفحص يتم داخل المعاملة، وأي تغيير متزامن للوحدة يجعل فايربيز يعيد المحاولة أو يرفض
            if (d.status === 'تم البيع' && targetStatus === 'تم البيع') {
                throw new Error('ALREADY_SOLD:' + (d.salesName || ''));
            }

            const rawDown = Number(d.downPaymentReceived) || 0; // المقدم وطريقة الدفع ونظام السداد بتتسجل من المالية فقط، البيع ما بيكتبهم

            // 💡 تجهيز الداتا للحفظ (شاملة الكامبين وتقسيم التارجت والعمولة وجدول الأقساط)
          // إذا كانت الوحدة محجوزة مسبقاً بنفس السيلز، نحتفظ بالتيم التاريخي وقت الحجز؛ وإلا نثبت التيم الحالي للسيلز وقت البيعة
            const keepReservationTeam = (d.status === 'تم الحجز' && d.salesName === sName && d.dealTeamName && d.dealTeamName !== 'بدون تيم');
            const finalDealTeamName = keepReservationTeam ? d.dealTeamName : detectedTeamName;
            const finalDealTeamId = keepReservationTeam ? (d.dealTeamId || detectedTeamId) : detectedTeamId;

            updatePayload = { 
                buyerName: bName, buyerPhone: bPhone, salesName: sName, agentName: sName,
                status: targetStatus,
                teamName: finalDealTeamName,
                dealTeamId: finalDealTeamId,
                dealTeamName: finalDealTeamName,
                secondDealTeamId: team2Snap.teamId,
                secondDealTeamName: team2Snap.teamName,
                commissionSource: commSource, commissionSourceLabel: commLabel,
                companyLeadType: companyLeadType,
                companyCampaignName: companyCampaignName,
                sharedFirstPct: sharedTargetPct,
                sharedCommFirstPct: sharedCommPct,
                sales1Comm: sales1CommAmt,
                sales2Comm: sales2CommAmt,
                statusDate: cleanDate, date: cleanDate, saleDate: cleanDate,
                statusDateTime: sDateRaw || new Date().toISOString(),
                statusTimestamp: Date.now(),
                statusMonth: cleanMonth, month: cleanMonth, saleMonth: cleanMonth,
                priceAtSale: unitPrice,
                
                salesComm: Math.round(finalSalesComm), commission: Math.round(finalSalesComm), salesCommission: Math.round(finalSalesComm), agentCommission: Math.round(finalSalesComm), comm: Math.round(finalSalesComm), sComm: Math.round(finalSalesComm),
                tlComm: Math.round(finalTLComm), tlCommission: Math.round(finalTLComm), teamCommission: Math.round(finalTLComm),
                
                brokerName: brokerName, brokerCommission: Math.round(finalBrokerComm),
                partners: partnersData 
            };

           // 🎯 توليد جدول الأقساط أوتوماتيك لو الموظف اختار تقسيط وكتب عدد الشهور في نافذة البيع
            let periodicPayments = Array.from(document.querySelectorAll('.payment-row')).map(row => ({
                value: Number(row.querySelector('.pay-val')?.value) || 0,
                type: row.querySelector('.pay-type')?.value || 'val',
                afterMonths: Number(row.querySelector('.pay-months')?.value) || 0
            })).filter(p => p.value > 0 && p.afterMonths > 0);

            let payPlanType = '';
            let payPlanMonths = 0;

            periodicPayments = [];
            let autoSchedule = [];
            if (payPlanType === 'تقسيط' && payPlanMonths > 0) {
                let periodicTotal = 0;
                let finalPeriodic = [];
                
                periodicPayments.forEach(pp => {
                    let amt = pp.type === 'pct' ? (unitPrice * pp.value / 100) : pp.value;
                    periodicTotal += amt;
                    finalPeriodic.push({ amount: amt, afterMonths: pp.afterMonths });
                });

                let remainingForMonths = unitPrice - rawDown - periodicTotal;
                let monthlyAmount = remainingForMonths > 0 ? (remainingForMonths / payPlanMonths) : 0;
                let currentDate = new Date(cleanDate);
                
                for(let i = 1; i <= payPlanMonths; i++) {
                    let dt = new Date(currentDate);
                    dt.setMonth(dt.getMonth() + i);
                    autoSchedule.push({
                        date: `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-01`,
                        amount: Math.round(monthlyAmount),
                        paid: false,
                        paidDate: ''
                    });
                }
                finalPeriodic.forEach(pp => {
                    let dt = new Date(currentDate);
                    dt.setMonth(dt.getMonth() + pp.afterMonths);
                    autoSchedule.push({
                        date: `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-01`,
                        amount: Math.round(pp.amount),
                        paid: false,
                        paidDate: ''
                    });
                });
                
                autoSchedule.sort((a, b) => new Date(a.date) - new Date(b.date));
                autoSchedule.forEach((inst, index) => inst.num = index + 1);
            }

            const finalScheduleToSave = (window.tempInstallmentsSchedule && window.tempInstallmentsSchedule.length > 0)
                ? window.tempInstallmentsSchedule
                : autoSchedule;

            if (payPlanType) updatePayload.payPlanType = payPlanType;
            if (payPlanMonths > 0) updatePayload.payPlanMonths = payPlanMonths;
            if (periodicPayments.length > 0) updatePayload.periodicPayments = periodicPayments;

            // 💡 حفظ البيعة وجدول الأقساط داخل نفس المعاملة حتى يستحيل أن تسجل بيعة ناقصة أقساط أو العكس، مع تنظيف أي أقساط قديمة يتيمة للوحدة
            const hasSchedule = finalScheduleToSave && finalScheduleToSave.length > 0;
            if (hasSchedule) updatePayload.installmentsSchedule = finalScheduleToSave;

            // 💡 حذف الأقساط القديمة داخل المعاملة بعد نجاح أرشفتها (لو فشلت الأرشفة تُجهض العملية كلها قبل الوصول هنا)
            // ملاحظة: نبني مرجع المستند من المعرف ولا نعتمد على dInst.ref لأن جدار الكاش قد يعيد مستندات بمرجع غير صالح للكتابة
            if ((oldInstDocs.length * 2) + ((finalScheduleToSave && finalScheduleToSave.length) || 0) + 2 > 480) throw new Error('TOO_MANY_INSTALLMENT_WRITES');
            oldInstDocs.forEach(dInst => {
                transaction.set(doc(db, 'archived_installments', dInst.id + '__' + archiveStamp), {
                    ...dInst.data(),
                    archivedAt: serverTimestamp(),
                    archivedBy: window.currentAgentName || 'unknown',
                    cancelledBy: window.currentAgentName || 'unknown',
                    cancelledDate: new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().split('T')[0],
                    archiveReason: 'sale_replacement'
                });
                transaction.delete(doc(db, 'installments', dInst.id));
            });
            if (hasSchedule) {
                finalScheduleToSave.forEach((inst) => {
                    const installmentDocId = `${propId}_inst_${inst.num}`;
                    transaction.set(doc(db, 'installments', installmentDocId), {
                        propId: propId, unitCode: d.code, buyerName: bName, buyerPhone: bPhone, installmentNum: inst.num, date: inst.date, amount: inst.amount, paid: false, paidDate: ''
                    });
                });
            }
            transaction.update(propRef, updatePayload);
            }); // نهاية المعاملة الذرية
            window.tempInstallmentsSchedule = [];
            if (oldInstDocs.length > 0 && typeof window.logSecretAudit === 'function') {
                try {
                    const _ot = oldInstDocs.reduce((s, dI) => s + (Number(dI.data().amount) || 0), 0);
                    window.logSecretAudit('أرشفة أقساط عميل سابق عند إعادة البيع 🗄️', `الوحدة ${d && d.code ? d.code : propId}: ${oldInstDocs.length} قسط بإجمالي ${_ot} ج للعميل ${(oldInstDocs[0].data() || {}).buyerName || '-'} اتأرشفت بالكامل ونُقلت من الجدول النشط (archived_installments)`);
                } catch (_) {}
            }

            // 💡 تحديث الذاكرة المحلية فوراً (أو إعادة إضافتها إذا حذفها مستمع المتاح) لتظهر في التقرير فوراً
            if (Array.isArray(window.dataStore)) {
                const idx = window.dataStore.findIndex(p => p.id === propId);
                if (idx !== -1) {
                    window.dataStore[idx] = { ...window.dataStore[idx], ...updatePayload };
                } else {
                    window.dataStore.push({ id: propId, ...d, ...updatePayload });
                }
            }

            // ⚡ عكس البيعة فوراً في كاش المباع والكاش المحلي حتى تظهر في كل الشاشات في نفس اللحظة بلا إعادة قراءة من فايربيز
            try {
                const mergedProp = { ...(d || {}), ...(updatePayload || {}) };
                if (!(window.soldAndBookedCache instanceof Map)) window.soldAndBookedCache = new Map();
                if (updatePayload.status === 'تم البيع' || updatePayload.status === 'تم الحجز') {
                    window.soldAndBookedCache.set(propId, { id: propId, ...mergedProp });
                } else {
                    window.soldAndBookedCache.delete(propId);
                }
                localStorage.setItem('aqari_demo1e387::aqari_sold_booked_cache_v5', JSON.stringify(Array.from(window.soldAndBookedCache.values())));
                localStorage.setItem('aqari_demo1e387::aqari_sold_booked_cache_ts_v5', String(Date.now()));
                sessionStorage.removeItem('aqari_demo1e387::realstate_properties_cache_v1');
            } catch (_) {}
            if (typeof window.updateDashboardPulse === 'function') window.updateDashboardPulse();

            if(document.getElementById('salePaymentsContainer')) document.getElementById('salePaymentsContainer').innerHTML = '';
            if(window.logSecretAudit) window.logSecretAudit('تسجيل بيعة 💰', `تم تسجيل بيعة للشقة ${d.code} بواسطة ${sName} وعمولة للشركة ${commSource}`);
            if(window.addLog) window.addLog(`تم بيع الوحدة ${d.code} (العميل: ${bName} - السيلز: ${sName})`);
            /* كانت alert: ديالوج مودال بيوقف الصفحة كلها لحد ما حد يدوس موافق، وده اللي كان
               بيبان في سجل البطء كتجميد دقيقتين. نفس الكلام، بس توست مش بيمنع الصفحة. */
            const _saleDoneMsg = `✅ تم حفظ البيعة بنجاح! — 🏢 التيم: ${detectedTeamName} — 💰 عمولة السيلز: ${Math.round(finalSalesComm).toLocaleString()} ج — 👑 عمولة الليدر: ${Math.round(finalTLComm).toLocaleString()} ج`;
            if (typeof window.showToast === 'function') window.showToast(_saleDoneMsg, 'success'); else alert(_saleDoneMsg);

            ['statusDetailsModal', 'statusModal'].forEach(id => {
                const el = document.getElementById(id);
                if (el) el.style.display = 'none';
            });

            if (typeof window.renderTable === 'function') window.renderTable();
            if (typeof window.updateReportData === 'function') window.updateReportData();
            return true;

        } catch (e) {
            const errMsg = String((e && e.message) || '');
            if (errMsg === 'ABORTED_ALERTED') {
                return false;
            } else if (errMsg === 'ARCHIVE_FAILED') {
                alert('⚠️ تعذّرت أرشفة الأقساط القديمة لهذه الوحدة، فتم إيقاف حفظ البيعة بالكامل حفاظاً على الحسابات المالية.\nلم يتم حذف أو تغيير أي بيانات. راجع صلاحيات قاعدة البيانات أو تواصل مع المطور.');
            } else if (errMsg === 'TOO_MANY_INSTALLMENT_WRITES') {
                alert('⚠️ عدد الأقساط كبير جداً لحفظها في عملية واحدة. لم يتم حفظ البيعة.');
            } else if ((e && e.code === 'permission-denied') || /insufficient permissions/i.test(errMsg)) {
                alert('⚠️ رفضت قواعد قاعدة البيانات حفظ البيعة أو أرشفة الأقساط القديمة. لم يتم حفظ أي شيء ولم تتغير الوحدة. أبلغ الإدارة.');
            } else if (errMsg === 'UNIT_NOT_FOUND') {
                alert("⚠️ الوحدة مش موجودة في قاعدة البيانات!");
            } else if (errMsg.startsWith('ALREADY_SOLD:')) {
                const seller = errMsg.split(':')[1] || '';
                alert('⚠️ هذه الوحدة مسجلة كـ (تم البيع) بالفعل' + (seller ? ` بواسطة: ${seller}` : '') + '.\nلا يمكن تسجيل بيعة جديدة عليها قبل كنسلة البيعة الحالية.');
            } else {
                alert("❌ حدث خطأ أثناء الحفظ:\n" + errMsg);
            }
            console.error(e);
            return false;
        }
    };

    window.previewCommissions = async () => {
        const propId = window.currentStatusPropId || window.currentStatusId || window.curId || window.currentEditId;
        const preview = document.getElementById('commPreview');
        const brokerSection = document.getElementById('brokerSection');

        const commSource = document.getElementById('commissionSource')?.value || 'company';

        if (brokerSection) {
            brokerSection.style.display = commSource === 'indirect' ? 'block' : 'none';
        }

        if (!preview || !propId) return;

        try {
            const { doc, getDoc } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
            const propSnap = await getDoc(doc(db, 'properties', propId));
            if (!propSnap.exists()) return;

            const rawPrice = propSnap.data().price || 0;
            const unitPrice = Number(String(rawPrice).replace(/[^0-9\.]+/g, "")) || 0;
            const millionsCount = unitPrice / 1_000_000;
            const fmt = (n) => Number(n).toLocaleString('ar-EG');

            let rateS = 0, rateTL = 0, label = '';
            if (commSource === 'indirect')  { rateS = window.COMMISSION_RATES.indirect.sales; rateTL = window.COMMISSION_RATES.indirect.tl; label = 'غير مباشر (بروكر)'; }
            if (commSource === 'company')   { rateS = window.COMMISSION_RATES.company.sales; rateTL = window.COMMISSION_RATES.company.tl; label = 'مباشر (شركة)'; }
            if (commSource === 'personal')  { rateS = window.COMMISSION_RATES.personal.sales; rateTL = window.COMMISSION_RATES.personal.tl; label = 'دايركت شخصي'; }

            const salesComm = millionsCount * rateS;
            const tlComm = millionsCount * rateTL;
            const salesPct = unitPrice > 0 ? ((salesComm / unitPrice) * 100).toFixed(3) : 0;
            const tlPct = unitPrice > 0 ? ((tlComm / unitPrice) * 100).toFixed(3) : 0;

            preview.classList.remove('hidden');
            preview.innerHTML = `
                <div class="font-black text-indigo-900 border-b border-green-200 pb-1 mb-2">
                    📐 معاينة العمولات — ${label}
                </div>
                <div class="grid grid-cols-2 gap-1">
                    <span class="text-slate-500">سعر الوحدة:</span>
                    <span class="eng-num text-navy">${fmt(unitPrice)} ج</span>
                    
                    <span class="text-slate-500">الأساس:</span>
                    <span class="eng-num text-navy">${millionsCount.toFixed(3)} مليون</span>
                    
                    <span class="text-slate-500">💰 سيلز:</span>
                    <span class="eng-num text-green-700 font-black">${fmt(salesComm)} ج (${salesPct}%)</span>
                    
                    <span class="text-slate-500">👑 تيم ليدر:</span>
                    <span class="eng-num text-blue-700 font-black">${fmt(tlComm)} ج (${tlPct}%)</span>
                </div>
            `;
        } catch(e) {
            console.error('previewCommissions error:', e);
        }
    };

   window.openEditPrice = (id, currentPrice, code) => {
        if(!window.myPermissions.canEditPrice && currentUserRole !== 'admin') {
            if(window.showToast) window.showToast('عفواً، ليس لديك صلاحية.', 'error');
            return;
        }

        window.currentAdminPriceId = id;
        
        const prop = (window.dataStore || []).find(p => p.id === id) || {};
        window.currentAdminPriceSize = prop.size || 0;
        
        if(document.getElementById('adminPriceInput')) document.getElementById('adminPriceInput').value = currentPrice ? window.formatMoney(currentPrice) : '';
        if(document.getElementById('adminMaintInput')) document.getElementById('adminMaintInput').value = prop.maintenancePrice || '';
        if(document.getElementById('adminGarageInput')) document.getElementById('adminGarageInput').value = prop.garagePrice || '';
        if(document.getElementById('adminPriceModalCode')) document.getElementById('adminPriceModalCode').innerText = code || '---';

        const sel = document.getElementById('adminPaymentPlanSelect');
        if(sel) {
            window.populateAdminPaymentPlanOptions();
            const existingPlanText = prop.paymentPlan && prop.paymentPlan !== '-' ? prop.paymentPlan : '';
            const matchedById = (window.paymentPlansStore || []).find(p => p.id === prop.paymentPlanId || p.name === existingPlanText);
            if (matchedById) {
                sel.value = matchedById.id;
            } else if (existingPlanText) {
                // حماية نظام السداد الحالي للوحدة من الضياع عند تعديل السعر
                const keepOpt = document.createElement('option');
                keepOpt.value = '__KEEP_CURRENT__';
                keepOpt.textContent = `📌 الاحتفاظ بالنظام الحالي (${existingPlanText})`;
                sel.insertBefore(keepOpt, sel.firstChild);
                sel.value = '__KEEP_CURRENT__';
            } else {
                sel.value = '';
            }
        }
        if(document.getElementById('adminPriceModal')) document.getElementById('adminPriceModal').style.display = 'flex';
    };

    window.savePriceByAdmin = async () => {
        if(!window.myPermissions.canEditPrice && currentUserRole !== 'admin') return alert('عفواً، ليس لديك صلاحية.');
        
        if(!window.currentAdminPriceId) return;
        
        const inputVal = document.getElementById('adminPriceInput').value;
        const newPrice = Number(inputVal.replace(/[^0-9\.]+/g, "")) || 0;
        
        const newMaint = Number(document.getElementById('adminMaintInput').value) || 0;
        const newGarage = Number(document.getElementById('adminGarageInput').value) || 0;

        if(newPrice <= 0) return alert("الرجاء إدخال السعر الإجمالي بشكل صحيح!");

        let newUnitPrice = 0;
        if(window.currentAdminPriceSize > 0) {
            newUnitPrice = Math.round(newPrice / window.currentAdminPriceSize);
        }

        try {
            const { doc, getDoc, updateDoc } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
            
            const selectedPlan = document.getElementById('adminPaymentPlanSelect') ? document.getElementById('adminPaymentPlanSelect').value : '';
            const propRef = doc(db, 'properties', window.currentAdminPriceId);
            const propSnap = await getDoc(propRef);
            const oldData = propSnap.exists() ? propSnap.data() : {};

            let finalPlanName = '';
            let finalPlanId = '';
            if (selectedPlan === '__KEEP_CURRENT__') {
                finalPlanName = oldData.paymentPlan || '';
                finalPlanId = oldData.paymentPlanId || '';
            } else if (selectedPlan) {
                finalPlanName = (window.paymentPlansStore || []).find(p => p.id === selectedPlan)?.name || selectedPlan;
                finalPlanId = selectedPlan;
            }
            
            let updateData = {
                price: newPrice,
                priceAtSale: newPrice,
                unitPrice: newUnitPrice > 0 ? newUnitPrice : newPrice,
                maintenancePrice: newMaint,
                garagePrice: newGarage,
                paymentPlan: finalPlanName,
                paymentPlanId: finalPlanId
            };

            if (propSnap.exists()) {
                const pData = oldData;
                if (pData.status === 'تم البيع' && pData.commissionSource) {
                    const millionsCount = newPrice / 1000000;
                    let rateS = 0, rateTL = 0;
                    
                    if (pData.commissionSource === 'indirect')  { rateS = window.COMMISSION_RATES.indirect.sales; rateTL = window.COMMISSION_RATES.indirect.tl; }
                    if (pData.commissionSource === 'company')   { rateS = window.COMMISSION_RATES.company.sales; rateTL = window.COMMISSION_RATES.company.tl; }
                    if (pData.commissionSource === 'personal')  { rateS = window.COMMISSION_RATES.personal.sales; rateTL = window.COMMISSION_RATES.personal.tl; }

                    const grossSalesComm = millionsCount * rateS;
                    const sName = pData.salesName || '';
                    const namesCount = sName.split(/[\s]*[\+\/،,][\s]*|[\s]+و[\s]+/).map(n => n.trim()).filter(n => n.length > 0).length;
                    const sharedPct = (namesCount <= 1) ? 100 : (pData.sharedFirstPct !== undefined ? Number(pData.sharedFirstPct) : 50);

                    const finalSalesComm = Math.round(grossSalesComm * (sharedPct / 100));
                    const finalTLComm = Math.round(millionsCount * rateTL);

                    updateData.salesComm = finalSalesComm;
                    updateData.commission = finalSalesComm;
                    updateData.tlComm = finalTLComm;
                    
                    if (pData.partners && Array.isArray(pData.partners)) {
                        let updatedPartners = pData.partners.map(pt => {
                            if (pt.type === 'pct') {
                                pt.value = Math.round(newPrice * (Number(pt.originalInput) / 100));
                            }
                            return pt;
                        });
                        updateData.partners = updatedPartners;
                    }
                }
            }

            await updateDoc(propRef, updateData);

            const oldPriceFmt = Number(oldData.price || 0).toLocaleString('en-US');
            const newPriceFmt = Number(newPrice).toLocaleString('en-US');
            if(window.logSecretAudit) {
                window.logSecretAudit(
                    'تعديل أسعار ونظام وحدة 💰',
                    `الوحدة (${oldData.code || window.currentAdminPriceId} - ${oldData.area || ''}): السعر (${oldPriceFmt} ⬅️ ${newPriceFmt} ج) | صيانة (${oldData.maintenancePrice || 0} ⬅️ ${newMaint}) | جراج (${oldData.garagePrice || 0} ⬅️ ${newGarage}) | النظام (${oldData.paymentPlan || 'بدون'} ⬅️ ${finalPlanName || 'بدون'})`
                );
            }

            alert('تم تعديل الأسعار (وتحديث العمولات إن وجدت) بنجاح! ✅');
            document.getElementById('adminPriceModal').style.display = 'none';
            if(window.renderTable) window.renderTable(); 
            if(window.updateReportData) window.updateReportData();
            
        } catch(e) {
            alert("حدث خطأ أثناء التعديل: " + e.message);
        }
    };

    window.openLateInstallments = async () => {
        if(!window.myPermissions.canManageCollections && currentUserRole !== 'admin') return alert('عفواً، ليس لديك صلاحية.');

        const tbody = document.getElementById('lateInstallmentsTableBody');
        if(tbody) tbody.innerHTML = `<tr><td colspan="6" class="p-5 text-center text-slate-500 font-bold">جاري فحص الأقساط المتأخرة في نظام المالية... ⏳</td></tr>`;
        if(document.getElementById('lateInstallmentsModal')) document.getElementById('lateInstallmentsModal').style.display = 'flex';

        try {
            const { collection, getDocs, query, where } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
            
            // هنا السحر! بنجيب فقط الأقساط اللي مش مدفوعة مباشرة وبدون استهلاك للريدز
            const q = query(collection(db, 'installments'), where('paid', '==', false));
            const querySnapshot = await getDocs(q);
            
            let lateHTML = '';
            const today = new Date();
            today.setHours(0, 0, 0, 0); 

            querySnapshot.forEach(doc => {
                const inst = doc.data();
                if (inst.date) {
                    const instDate = new Date(inst.date);
                    // لو تاريخ القسط عدى وفات، يبقى متأخر ونحسب الأيام
                    if (instDate < today) {
                        const diffTime = Math.abs(today - instDate);
                        const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
                        
                        lateHTML += `
                        <tr class="border-b hover:bg-red-50 transition">
                            <td class="p-3 font-bold text-slate-800">${window.escapeHtml(inst.unitCode || '-')}</td>
                            <td class="p-3 text-red-600 font-bold">${window.escapeHtml(inst.buyerName || 'غير مسجل')}</td>
                            <td class="p-3 font-bold" dir="ltr">${window.escapeHtml(inst.buyerPhone || '-')}</td>
                            <td class="p-3 text-red-500 font-bold">${window.escapeHtml(inst.date)}</td>
                            <td class="p-3 font-black">${Number(inst.amount).toLocaleString()} ج</td>
                            <td class="p-3 flex justify-between items-center gap-2">
                                <span class="text-red-600 font-black">${diffDays} يوم</span>
                                <button onclick="window.sendLateReminder(${window.escapeHtml(JSON.stringify(String(inst.buyerName ?? '')))}, ${window.escapeHtml(JSON.stringify(String(inst.buyerPhone ?? '')))}, ${Number(inst.amount) || 0}, ${window.escapeHtml(JSON.stringify(String(inst.unitCode ?? '')))}, ${Number(diffDays) || 0})" class="bg-green-500 text-white px-2 py-1 rounded-lg text-[10px] font-black shadow-sm hover:bg-green-600 transition whitespace-nowrap">إنذار 💬</button>
                            </td>
                        </tr>
                    `;
                    }
                }
            });

            if (lateHTML === '') {
                if(tbody) tbody.innerHTML = `<tr><td colspan="6" class="p-8 text-center text-green-600 font-black text-lg">كل العملاء مسددين أقساطهم في ميعادها! 🎉</td></tr>`;
            } else {
                if(tbody) tbody.innerHTML = lateHTML;
            }

        } catch (error) {
            if(tbody) tbody.innerHTML = `<tr><td colspan="6" class="p-5 text-center text-red-500 font-bold">حدث خطأ أثناء جلب البيانات المالية: ${window.escapeHtml(error.message)}</td></tr>`;
        }
    };

    window.openEditTeamModal = (id) => {
        if(!window.myPermissions.canManageTeams && !window.myPermissions.canManageUsers && currentUserRole !== 'admin') return alert('عفواً، ليس لديك صلاحية.');
        
        window.currentEditTeamPropId = id;
        const prop = (window.dataStore || []).find(p => p.id === id) || {};
        const currentTeamName = prop.dealTeamName || prop.teamName || 'بدون تيم';
        const modal = document.getElementById('editTeamModal');
        const select = document.getElementById('teamSelectionList');
        
        if(modal && select) {
            let html = `<option value="بدون تيم" ${currentTeamName === 'بدون تيم' ? 'selected' : ''}>بدون تيم ❌</option>`;
            if (window.teamsStore) {
                window.teamsStore.forEach(t => {
                    const sel = (t.name === currentTeamName) ? 'selected' : '';
                    html += `<option value="${window.escapeHtml(t.name)}" ${sel}>👥 ${window.escapeHtml(t.name)}</option>`;
                });
            }
            select.innerHTML = html;
            document.body.appendChild(modal);
            modal.style.zIndex = '109999';
            modal.style.display = 'flex';
        }
    };

    window.savePropTeamChange = async () => {
        if(!window.myPermissions.canManageTeams && !window.myPermissions.canManageUsers && currentUserRole !== 'admin') return alert('عفواً، ليس لديك صلاحية.');

        const propId = window.currentEditTeamPropId || window.currentStatusPropId || window.curId; 
        const newTeamName = document.getElementById('teamSelectionList')?.value || 'بدون تيم';
        if (!propId) return alert("⚠️ خطأ: لم يتم التعرف على الوحدة المراد تعديلها.");

        const teamObj = (window.teamsStore || []).find(t => t.name === newTeamName);
        const newTeamId = teamObj ? teamObj.id : 'NO_TEAM';

        try {
            const { doc, updateDoc } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
            const payload = {
                teamName: newTeamName,
                dealTeamName: newTeamName,
                dealTeamId: newTeamId
            };
            await updateDoc(doc(db, 'properties', propId), payload);
            if (Array.isArray(window.dataStore)) {
                const idx = window.dataStore.findIndex(p => p.id === propId);
                if (idx !== -1) window.dataStore[idx] = { ...window.dataStore[idx], ...payload };
            }
            if(document.getElementById('editTeamModal')) document.getElementById('editTeamModal').style.display = 'none';
            if(window.updateReportData) window.updateReportData();
            if(window.renderTable) window.renderTable();
            if(window.showToast) window.showToast(`✅ تم تثبيت التيم (${newTeamName}) لهذه البيعة بنجاح!`, 'success');
        } catch(e) {
            alert("حدث خطأ أثناء تعديل التيم: " + e.message);
        }
    };

    // ربط موحد لتغيير حالة الوحدة (سواء حجز أو تأكيد بيع) لضمان سحب بيانات الحجز تلقائياً
    window.bindSmartReservationAndSaleHandlers = () => {
        window.handleStatusChangeTrigger = async (id, newStatus, code) => {
            window.currentStatusPropId = id;
            window.curId = id;
            window.currentPendingStatus = { id, value: newStatus, code };
            const prop = (window.dataStore || []).find(p => p.id === id) || {};

            if (newStatus === 'تم الحجز') {
                // منع حجز وحدة مباعة أو محجوزة بالفعل
                const _cachedUnit = (window.soldAndBookedCache instanceof Map) ? window.soldAndBookedCache.get(id) : null;
                const _unitStatus = prop.status || (_cachedUnit && (_cachedUnit.status || _cachedUnit.data && _cachedUnit.data.status)) || '';
                if (_unitStatus === 'تم البيع' || _unitStatus === 'تم الحجز') {
                    const label = _unitStatus === 'تم البيع' ? 'مباعة بالفعل' : 'محجوزة بالفعل';
                    const msg = 'الوحدة ' + (prop.code || code || '') + ' ' + label + ' — لا يمكن إنشاء حجز جديد عليها.';
                    if (window.showToast) { window.showToast(msg); } else { alert(msg); }
                    if (window.renderTable) window.renderTable();
                    return;
                }
                window.openReservationFormModal(id);
                return;
            }
            if (newStatus === 'تم البيع') {
                window.openStatusModal(id, prop.buyerName || '', prop.buyerPhone || '', prop.salesName || '');
                return;
            }
            if ((newStatus === 'متاح' || newStatus === 'معلق') && (prop.status === 'تم البيع' || prop.status === 'تم الحجز')) {
                if (!(window.currentUserRole === 'admin' || (window.myPermissions && window.myPermissions.canReopenSoldUnit))) {
                    const _m = 'مش من صلاحياتك ترجّع وحدة مباعة أو محجوزة — راجع مدير النظام.';
                    if (window.showToast) { window.showToast(_m); } else { alert(_m); }
                    if (window.renderTable) window.renderTable();
                    return;
                }
                window.currentCancelTargetStatus = newStatus;
                window.currentCancelPropId = id;
                window.currentCancelId = id;
                window.currentCancelCode = prop.code || code || '';
                window.currentCancelArea = prop.area || '';
                window.currentCancelSales = prop.salesName || '';
                window.currentCancelBuyer = prop.buyerName || '';
                window._lastCancelTargetId = id;
                window._lastCancelTargetCode = prop.code || code || '';
                const cancelModal = document.getElementById('cancelReasonModal');
                if (cancelModal) {
                    document.body.appendChild(cancelModal);
                    cancelModal.style.zIndex = '109999';
                    cancelModal.style.display = 'flex';
                    try {
                        const _h = cancelModal.querySelector('h3, h2');
                        if (_h) _h.textContent = 'إرجاع الوحدة';
                        const _ok = cancelModal.querySelector('button[onclick*="confirmCancelStatus"]');
                        if (_ok) _ok.textContent = 'تأكيد الإرجاع';
                        const _ph = document.getElementById('cancelReasonInput');
                        if (_ph) _ph.placeholder = 'سبب إرجاع الوحدة (مطلوب)...';
                    } catch (_e) {}
                }
                return;
            }
            try {
                await updateDoc(doc(db, 'properties', id), { status: newStatus });
                prop.status = newStatus;
                if (window.renderTable) window.renderTable();
            } catch (e) {
                alert('خطأ في تحديث الحالة: ' + e.message);
            }
        };
    };
    window.bindSmartReservationAndSaleHandlers();
    window.addEventListener('DOMContentLoaded', window.bindSmartReservationAndSaleHandlers);
    window.addEventListener('load', window.bindSmartReservationAndSaleHandlers);

    window.toggleResaleMenu = () => { 
        /* مينفعش تفتح القسم أصلاً من غير صلاحية رؤية الريسيل */
        if (!(window.currentUserRole === 'admin' || (window.myPermissions && window.myPermissions.canViewResale))) {
            var _rm = 'مش ضمن صلاحياتك فتح قسم الريسيل.';
            if (window.showToast) window.showToast(_rm, 'error'); else alert(_rm);
            return;
        }
        const m = document.getElementById('resaleModal'); 
        if(m) {
            m.style.display = (m.style.display === 'none' || m.style.display === '') ? 'flex' : 'none';
            if(window.renderResale) window.renderResale(); 
        } 
    };

    // تم الاعتماد على دالة openFinanceMaster الكاملة في ملف finance.js

    document.addEventListener('DOMContentLoaded', () => {
        const modalsToFix = ['resaleModal', 'financeMasterModal', 'calcModal', 'adminPriceModal'];
        modalsToFix.forEach(id => {
            const modal = document.getElementById(id);
            if (modal) document.body.appendChild(modal); 
        });

        const resBtn = document.getElementById('resaleBtn');
        const finBtn = document.getElementById('financeBtn');

        if(resBtn) resBtn.onclick = () => window.toggleResaleMenu();
        if(finBtn) finBtn.onclick = () => window.openFinanceMaster();
        // Ensure any datetime-local inputs close their native pickers when clicking outside
        document.addEventListener('click', (ev) => {
            try {
                const active = document.activeElement;
                if (active && active.tagName === 'INPUT' && active.type === 'datetime-local') {
                    if (ev.target !== active && !active.contains(ev.target)) {
                        active.blur();
                    }
                }
            } catch (e) { /* ignore */ }
        });

        // Attach auto-close to known inputs
        try { attachDatePickerAutoClose(document.getElementById('customStatusDate')); } catch(e){}
        try { attachDatePickerAutoClose(document.getElementById('contractDateInput')); } catch(e){}
    });

    window.toggleAddForm = () => {
        const form = document.getElementById('adminAddFormContainer');
        const icon = document.getElementById('addFormIcon');
        const text = document.getElementById('addFormText');
        if (form.classList.contains('hidden')) {
            form.classList.remove('hidden'); icon.innerText = '➖'; text.innerText = 'إغلاق نافذة الإضافة';
        } else {
            form.classList.add('hidden'); icon.innerText = '➕'; text.innerText = 'إضافة وحدة جديدة للسيستم';
        }
    };

    window.toggleStatsVisibility = async (isChecked) => {
        if (currentUserRole !== 'admin') return;
        try {
            const { doc, setDoc } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
            await setDoc(doc(db, 'settings', 'companyConfig'), { showStatsToSales: isChecked }, { merge: true });
            window.showStatsToSales = isChecked;
            alert(isChecked ? "✅ تم إظهار الأرقام لموظفي المبيعات بنجاح." : "🔒 تم إخفاء الأرقام عن موظفي المبيعات.");
            window.updateDashboardPulse();
        } catch (e) { console.error("Error saving stats setting:", e); }
    };

    window.focusHotDeal = (code, area) => {
        const searchBox = document.getElementById('searchBox');
        if(!searchBox) return;

        if (window.searchMode === 'price' && window.toggleSearchMode) {
            window.toggleSearchMode(); 
        }

        window.activeTab = 'الكل';
        if (window.renderTabs) window.renderTabs();

        searchBox.value = code;
        window.renderTable();
        searchBox.focus();

        setTimeout(() => {
            const firstRow = document.querySelector('#propertiesList tr');
            if(firstRow) {
                firstRow.classList.add('bg-amber-100');
                firstRow.style.transition = 'background-color 0.8s';
                setTimeout(() => firstRow.classList.remove('bg-amber-100'), 1500);
            }
        }, 100);
    };



    // ذاكرة دائمة للوحدات المباعة والمحجوزة حتى لا تصفر إحصائيات الشهر عند تحديث جدول المتاح
    if (!(window.soldAndBookedCache instanceof Map)) window.soldAndBookedCache = new Map();
    window._fetchingSoldForPulse = false;
    window._soldFetchedOnce = false;

    window.ensureSoldAndBookedLoadedForPulse = async () => {
        if (window._fetchingSoldForPulse) return;
        window._fetchingSoldForPulse = true;
        try {
            const q = query(collection(db, 'properties'), where('status', 'in', ['تم البيع', 'تم الحجز']));
            const snap = await getDocs(q);
            if (!(window.soldAndBookedCache instanceof Map)) window.soldAndBookedCache = new Map();
            window.soldAndBookedCache.clear();
            snap.docs.forEach(d => window.soldAndBookedCache.set(d.id, { id: d.id, ...d.data() }));
            window._soldFetchedOnce = true;

            if (Array.isArray(window.dataStore)) {
                const map = new Map();
                window.dataStore.forEach(p => { if (p && p.id) map.set(p.id, p); });
                window.soldAndBookedCache.forEach(p => { if (p && p.id) map.set(p.id, p); });
                window.dataStore = typeof window.deduplicatePropertiesSmart === 'function'
                    ? window.deduplicatePropertiesSmart(Array.from(map.values()))
                    : Array.from(map.values());
            }
            window.updateDashboardPulse();
        } catch (e) {
            console.warn('Pulse background sync warning:', e);
        } finally {
            window._fetchingSoldForPulse = false;
        }
    };


    /* اتشال من هنا: اللفافة دي كانت بتنادي updateDashboardPulse و renderHotDeals تاني بعد ما
       __renderTableNow (في inventory.js) بيناديهم بنفسه — يعني كل رسمة كانت بتعمل الشغل ده مرتين.
       window.renderTable فضل زي ما هو (المُجمِّع بتاع inventory.js اللي بيرسم مرة كل 120 مللي ثانية). */

  window.currentDealForModal = null; 

    window.openDealDetails = (propId) => {
        const prop = (window.dataStore || []).find(p => p.id === propId);
        if (!prop) return alert("حدث خطأ: لم يتم العثور على بيانات الوحدة.");

        window.currentDealForModal = prop; 

        document.getElementById('dealModalCode').innerText = prop.code || '-';
        document.getElementById('dealModalSales').innerText = prop.salesName || '-';
        document.getElementById('dealModalTeam').innerText = (typeof window.resolveDealTeamLabel === 'function' ? window.resolveDealTeamLabel(prop) : (prop.teamName || 'بدون تيم'));
        document.getElementById('dealModalBuyer').innerText = prop.buyerName || '-';
        document.getElementById('dealModalDate').innerText = prop.statusDate || prop.date || '-';

        let price = Number(prop.priceAtSale) || Number(prop.price) || 0;
        if (price === 0 && typeof prop.price === 'string') price = Number(prop.price.replace(/[^0-9\.]+/g, "")) || 0;
        document.getElementById('dealModalPrice').innerText = price.toLocaleString('en-US') + ' ج';

        let commListHTML = '';
        
        let salesComm = Number(prop.salesComm) || Number(prop.commission) || 0;
        if (salesComm > 0) {
            commListHTML += `<div class="flex justify-between items-center bg-white p-3 rounded-lg border border-slate-100 shadow-sm"><span class="text-xs font-bold text-slate-600">👤 عمولة السيلز</span><span class="text-sm font-black text-rose-600 eng-num">${salesComm.toLocaleString('en-US')} ج</span></div>`;
        }

        let tlComm = Number(prop.tlComm) || Number(prop.teamCommission) || 0;
        if (tlComm > 0) {
            commListHTML += `<div class="flex justify-between items-center bg-white p-3 rounded-lg border border-slate-100 shadow-sm"><span class="text-xs font-bold text-slate-600">👑 عمولة التيم ليدر</span><span class="text-sm font-black text-rose-600 eng-num">${tlComm.toLocaleString('en-US')} ج</span></div>`;
        }

        let brokerComm = Number(prop.brokerCommission) || 0;
        if (brokerComm > 0) {
            commListHTML += `<div class="flex justify-between items-center bg-amber-50 p-3 rounded-lg border border-amber-100 shadow-sm"><span class="text-xs font-bold text-amber-800">🤝 عمولة بروكر (${prop.brokerName || 'خارجي'})</span><span class="text-sm font-black text-amber-700 eng-num">${brokerComm.toLocaleString('en-US')} ج</span></div>`;
        }

        if (prop.partners && Array.isArray(prop.partners) && prop.partners.length > 0) {
            prop.partners.forEach(partner => {
                commListHTML += `<div class="flex justify-between items-center bg-purple-50 p-3 rounded-lg border border-purple-100 shadow-sm"><span class="text-xs font-bold text-purple-800">💼 شريك نظام: ${window.escapeHtml(partner.name)}</span><span class="text-sm font-black text-purple-700 eng-num">${Number(partner.value).toLocaleString('en-US')} ج</span></div>`;
            });
        }

        if (commListHTML === '') {
            commListHTML = '<div class="text-center text-xs text-slate-400 p-3 font-bold">لا توجد عمولات مسجلة لهذه الوحدة.</div>';
        }

        document.getElementById('dealModalCommissionsList').innerHTML = commListHTML;

        document.getElementById('dealDetailsModal').style.display = 'flex';
        window.calcCompanyNetProfit();
    };


    window.calcCompanyNetProfit = () => {
        if (!window.currentDealForModal) return;
        const prop = window.currentDealForModal;
        
        let price = Number(prop.priceAtSale) || Number(prop.price) || 0;
        if (price === 0 && typeof prop.price === 'string') price = Number(prop.price.replace(/[^0-9\.]+/g, "")) || 0;

        let devPct = parseFloat(document.getElementById('dealDevCommissionPct').value) || 0;
        
        let totalIn = price * (devPct / 100);

        let salesComm = Number(prop.salesComm) || Number(prop.commission) || 0;
        let tlComm = Number(prop.tlComm) || Number(prop.teamCommission) || 0;
        let brokerComm = Number(prop.brokerCommission) || 0;
        let partnersComm = 0;
        if (prop.partners && Array.isArray(prop.partners)) {
            partnersComm = prop.partners.reduce((sum, p) => sum + (Number(p.value) || 0), 0);
        }
        
        let totalOut = salesComm + tlComm + brokerComm + partnersComm;

        let netProfit = totalIn - totalOut;

        const netEl = document.getElementById('dealModalCompanyNet');
        netEl.innerText = Math.round(netProfit).toLocaleString('en-US') + ' ج';
        
        if (netProfit < 0) {
            netEl.classList.remove('text-indigo-700');
            netEl.classList.add('text-red-600');
        } else {
            netEl.classList.add('text-indigo-700');
            netEl.classList.remove('text-red-600');
        }
    };

    window.openUnitTimeline = async (propId, code) => {
        const modal = document.getElementById('unitTimelineModal');
        const container = document.getElementById('unitTimelineContainer');
        if (!modal || !container) return;

        document.getElementById('timelineUnitCode').innerText = code;
        container.innerHTML = '<div class="flex justify-center items-center h-full text-slate-400 font-bold text-xs">جاري سحب السجل السري... ⏳</div>';
        modal.style.display = 'flex';

        try {
            const { collection, getDocs, query, where } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
            const logsRef = collection(db, 'audit_logs');
            
            const q = query(logsRef, where('details', '>=', code), where('details', '<=', code + '\uf8ff')); 
            const snap = await getDocs(q);

            let timelineLogs = [];
            snap.forEach(doc => {
                const data = doc.data();
                if (data.details && data.details.includes(code)) {
                    timelineLogs.push(data);
                }
            });

            timelineLogs.sort((a, b) => {
                let timeA = a.time ? a.time.toDate().getTime() : 0;
                let timeB = b.time ? b.time.toDate().getTime() : 0;
                return timeB - timeA;
            });

            if (timelineLogs.length === 0) {
                container.innerHTML = `<div class="flex flex-col items-center justify-center h-full text-slate-400 opacity-60"><span class="text-4xl mb-2">📭</span><span class="font-bold text-xs">لا يوجد سجل أحداث لهذه الوحدة حتى الآن.</span></div>`;
                return;
            }

            let html = '<div class="relative border-r-2 border-slate-200 ml-4 pl-4 pb-4 space-y-6 mt-4">';
            timelineLogs.forEach(log => {
                const dateStr = log.time ? new Date(log.time.toDate()).toLocaleString('ar-EG', { dateStyle: 'medium', timeStyle: 'short' }) : 'غير محدد';
                let iconColor = 'bg-slate-300'; let icon = '📌';
                if (log.action.includes('إضافة')) { iconColor = 'bg-blue-500'; icon = '➕'; }
                else if (log.action.includes('بيع') || log.action.includes('حجز')) { iconColor = 'bg-green-500'; icon = '💰'; }
                else if (log.action.includes('إلغاء')) { iconColor = 'bg-red-500'; icon = '❌'; }
                else if (log.action.includes('تعديل')) { iconColor = 'bg-amber-500'; icon = '✏️'; }

                html += `<div class="relative"><div class="absolute -right-[23px] top-1 w-4 h-4 rounded-full ${iconColor} border-2 border-white shadow-sm flex items-center justify-center text-[8px]">${icon}</div><div class="bg-white p-3 rounded-lg border border-slate-100 shadow-sm"><div class="flex justify-between items-start mb-1"><span class="font-black text-navy text-[11px]">${window.escapeHtml(window.auditActorLabel(log.agentName))}</span><span class="text-[9px] text-slate-400 eng-num" dir="ltr">${dateStr}</span></div><span class="inline-block bg-slate-100 text-slate-600 px-2 py-0.5 rounded text-[9px] font-bold mb-1">${window.escapeHtml(log.action)}</span><p class="text-[10px] text-slate-500 font-bold leading-relaxed">${window.escapeHtml(log.details)}</p></div></div>`;
            });
            html += '</div>'; 
            container.innerHTML = html;
        } catch (e) {
            console.error("Timeline Error:", e);
            container.innerHTML = '<div class="text-center text-red-500 font-bold text-xs p-5">حدث خطأ أثناء سحب السجل!</div>';
        }
    };

    window.transferToResale = async (propId) => {
        if(!window.myPermissions.canAddResale && currentUserRole !== 'admin') return alert("لا تملك صلاحية التحويل لريسيل");
        
        if(confirm('هل أنت متأكد من تحويل هذه الوحدة إلى قسم الريسيل؟ (سيتم نقلها من المخزون الأساسي)')) {
            try {
                const { doc, getDoc, addDoc, deleteDoc, collection, serverTimestamp } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
                const propRef = doc(db, 'properties', propId);
                const snap = await getDoc(propRef);
                if(!snap.exists()) return;
                const data = snap.data();
                
                await addDoc(collection(db, 'resale'), {
                    code: data.code,
                    area: data.area,
                    size: data.size || 0,
                    price: data.price || 0,
                    finish: data.finish || 'طوب أحمر',
                    status: 'متاح',
                    ownerName: data.buyerName || '', 
                    details: 'تم تحويلها من المخزون الأساسي',
                    time: serverTimestamp()
                });
                
                await deleteDoc(propRef); 
                
                if(window.showToast) window.showToast('تم نقل الوحدة إلى قسم الريسيل بنجاح 🔄', 'success');
                if(window.logSecretAudit) window.logSecretAudit('تحويل لريسيل', `نقل الوحدة ${data.code} إلى الريسيل`);
                if(window.renderTable) window.renderTable();
            } catch(e) {
                alert("حدث خطأ أثناء التحويل: " + e.message);
            }
        }
    };// ==========================================
    // 🛠️ دالة ضغط الصور (عشان مساحة الفايربيز)
    // ==========================================
    window.compressImage = (file, maxSize = 800) => {
        return new Promise((resolve) => {
            const reader = new FileReader();
            reader.readAsDataURL(file);
            reader.onload = (event) => {
                const img = new Image();
                img.src = event.target.result;
                img.onload = () => {
                    const canvas = document.createElement('canvas');
                    let width = img.width;
                    let height = img.height;
                    if (width > height && width > maxSize) {
                        height *= maxSize / width;
                        width = maxSize;
                    } else if (height > maxSize) {
                        width *= maxSize / height;
                        height = maxSize;
                    }
                    canvas.width = width;
                    canvas.height = height;
                    const ctx = canvas.getContext('2d');
                    ctx.drawImage(img, 0, 0, width, height);
                    resolve(canvas.toDataURL('image/jpeg', 0.6)); 
                };
            };
        });
    };

    // ==========================================
    // 📄 مولد عروض الأسعار كملف PDF مباشر للتنزيل
    // ==========================================

    window.tempFloorPlan = null; 

    window.uploadCompanyLogo = async (event) => {
        const file = event.target.files[0];
        if (!file) return;

        if (currentUserRole !== 'admin') return alert('عفواً، لا تملك صلاحية تغيير لوجو الشركة.');

        if(window.showLoader) window.showLoader();
        try {
            const compressedBase64 = await window.compressImage(file, 400); 
            const { doc, setDoc } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
            await setDoc(doc(db, 'settings', 'companyConfig'), { logoBase64: compressedBase64 }, { merge: true });
            if(window.showToast) window.showToast('تم رفع لوجو الشركة وتطبيقه لكل الموظفين بنجاح! 🖼️', 'success');
        } catch(e) {
            alert('حدث خطأ أثناء رفع اللوجو: ' + e.message);
        } finally {
            if(window.hideLoader) window.hideLoader();
        }
    };

    window.uploadFloorPlanForPDF = (event) => {
        const file = event.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (e) => {
            window.tempFloorPlan = e.target.result;
            document.getElementById('floorPlanBtnText').innerText = '✅ تم إرفاق الرسمة';
            document.getElementById('floorPlanBtnWrapper').classList.replace('bg-blue-600', 'bg-emerald-600');
        };
        reader.readAsDataURL(file);
    };

    window.generatePDFProposal = () => {
        if (typeof html2pdf === 'undefined') {
            if (window.hideLoader) window.hideLoader();
            return window.__aqLibNeeded('html2pdf');
        }
        const code = document.getElementById('m_code').innerText;
        const area = document.getElementById('m_area').innerText || '';
        const size = document.getElementById('m_size').value || '-';
        const origPrice = parseFloat(document.getElementById('m_original_price').value) || 0;
        
        const prop = (window.dataStore || []).find(p => p.code === code) || {};
        const floor = prop.officialFloor || prop.floor || '-';
        const finish = prop.finish || '-';

        const savedLogo = window.companyGlobalLogo;
        const logoHtml = savedLogo 
            ? `<img src="${savedLogo}" style="max-height: 80px; max-width: 150px; object-fit: contain;">`
            : `<div style="font-size: 35px;">🏢</div><div style="font-weight: 900; color: #1e3a8a; font-size: 18px;">عقاري اليوم</div>`;

        const floorPlanHtml = window.tempFloorPlan 
            ? `<div style="margin-top: 20px; text-align: center;">
                <h3 style="color: #334155; border-right: 4px solid #8b5cf6; padding-right: 10px; margin-bottom: 10px; text-align: right;">رسمة وتقسيم الوحدة</h3>
                <img src="${window.tempFloorPlan}" style="max-width: 100%; max-height: 400px; border-radius: 12px; border: 2px solid #e2e8f0; display: inline-block;">
            </div>` 
            : '';

        const checkboxes = document.querySelectorAll('.plan-checkbox:checked');
        let selectedPlans = Array.from(checkboxes).map(cb => cb.value);
        let plansHtml = '';
        
        if (selectedPlans.length > 0) {
            selectedPlans.forEach((planVal) => {
                if (planVal === 'cash') {
                    let cashPrice = origPrice - (origPrice * ((window.cashDiscountStore || 0) / 100));
                    plansHtml += `
                    <div style="background: #f0fdf4; border: 2px solid #bbf7d0; padding: 15px; border-radius: 12px; margin-bottom: 15px; break-inside: avoid; page-break-inside: avoid;">
                        <h4 style="color: #166534; margin: 0 0 10px 0; font-size: 16px; text-align: right;">💵 نظام الدفع الكاش (خصم ${window.cashDiscountStore || 0}%)</h4>
                        <p style="margin: 0; font-size: 18px; font-weight: bold; color: #15803d; text-align: right;">السعر بعد الخصم: ${window.formatMoney(cashPrice)} ج.م</p>
                    </div>`;
                } else {
                    const planDef = (window.paymentPlansStore || []).find(p => p.id === planVal);
                    if (planDef) {
                        let planDown = origPrice * (planDef.downPct / 100);
                        let periodicTotal = 0;
                        let periodicRowsHtml = "";
                        
                        if (planDef.periodic && planDef.periodic.length > 0) {
                            planDef.periodic.forEach(per => {
                                let pAmt = origPrice * (per.pct / 100);
                                periodicTotal += pAmt;
                                periodicRowsHtml += `
                                <tr>
                                    <td style="padding: 5px; color: #b45309; width: 50%;">دفعة ${per.pct}% (بعد ${per.afterMonths} شهر):</td>
                                    <td style="padding: 5px; font-weight: bold; color: #b45309; direction: ltr;">${window.formatMoney(pAmt)} EGP</td>
                                </tr>`;
                            });
                        }

                        let planRem = origPrice - planDown - periodicTotal;
                        let planMonthly = planDef.months > 0 ? (planRem / planDef.months) : 0;
                        
                        plansHtml += `
                        <div style="background: #eff6ff; border: 2px solid #bfdbfe; padding: 15px; border-radius: 12px; margin-bottom: 15px; break-inside: avoid; page-break-inside: avoid;">
                            <h4 style="color: #1e40af; margin: 0 0 10px 0; font-size: 16px; text-align: right;">📅 ${window.escapeHtml(planDef.name)}</h4>
                            <table style="width: 100%; text-align: right; border-collapse: collapse;">
                                <tr>
                                    <td style="padding: 5px; color: #475569; width: 50%;">المقدم المطلوب (${planDef.downPct}%):</td>
                                    <td style="padding: 5px; font-weight: bold; color: #1e3a8a; direction: ltr;">${window.formatMoney(planDown)} EGP</td>
                                </tr>
                                ${periodicRowsHtml}
                              <tr>
                                    <td style="padding: 5px; color: #475569; width: 50%;">القسط الشهري (${planDef.months} شهر):</td>
                                    <td style="padding: 5px; font-weight: bold; color: #1e3a8a; direction: ltr;">${window.formatMoney(planMonthly)} EGP</td>
                                </tr>
                            </table>
                        </div>`;
                    } 
                } 
            }); 
        } else {
            const totalManual = window.unformatMoney(window.cleanToEngNum(document.getElementById('m_total').value));
            const downManual = window.unformatMoney(window.cleanToEngNum(document.getElementById('m_down').value));
            const monthsManual = document.getElementById('m_months').value || "0";
            const monthlyManual = window.unformatMoney(window.cleanToEngNum(document.getElementById('res_monthly_input').value));
            
            plansHtml += `
            <div style="background: #eff6ff; border: 2px solid #bfdbfe; padding: 15px; border-radius: 12px; margin-bottom: 15px; break-inside: avoid; page-break-inside: avoid;">
                <h4 style="color: #1e40af; margin: 0 0 10px 0; font-size: 16px; text-align: right;">💳 نظام السداد المقترح</h4>
                <table style="width: 100%; text-align: right; border-collapse: collapse;">
                    <tr>
                        <td style="padding: 5px; color: #475569;">إجمالي السعر:</td>
                        <td style="padding: 5px; font-weight: bold; color: #1e3a8a; direction: ltr;">${window.formatMoney(totalManual)} EGP</td>
                    </tr>
                    <tr>
                        <td style="padding: 5px; color: #475569;">المقدم المطلوب:</td>
                        <td style="padding: 5px; font-weight: bold; color: #1e3a8a; direction: ltr;">${window.formatMoney(downManual)} EGP</td>
                    </tr>
                    <tr>
                        <td style="padding: 5px; color: #475569;">القسط الشهري (${monthsManual} شهر):</td>
                        <td style="padding: 5px; font-weight: bold; color: #1e3a8a; direction: ltr;">${window.formatMoney(monthlyManual)} EGP</td>
                    </tr>
                </table>
            </div>`;
        }

        const dateStr = new Date().toLocaleDateString('ar-EG');
        const agentName = window.currentAgentName || "المبيعات";

        const element = document.createElement('div');
        element.innerHTML = `
            <div style="font-family: 'Cairo', sans-serif; padding: 30px; color: #0f172a; direction: rtl; text-align: right; background: white;">
                <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 3px solid #1e3a8a; padding-bottom: 20px; margin-bottom: 30px;">
                    <div>
                        <h1 style="font-size: 24px; font-weight: 900; color: #1e3a8a; margin: 0;">عرض سعر وحدة عقارية</h1>
                        <p style="font-size: 13px; color: #64748b; margin-top: 5px;">تاريخ العرض: ${dateStr} | إعداد: ${window.escapeHtml(agentName)}</p>
                    </div>
                    <div style="text-align: left;">
                        ${logoHtml}
                    </div>
                </div>

                <h3 style="color: #334155; border-right: 4px solid #3b82f6; padding-right: 10px; margin-bottom: 20px;">مواصفات الوحدة</h3>
                
                <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 15px; background: #f8fafc; padding: 20px; border-radius: 12px; border: 1px solid #e2e8f0; margin-bottom: 30px; break-inside: avoid; page-break-inside: avoid;">
                    <div style="font-size: 15px;"><span style="color: #64748b; font-weight: bold; margin-bottom: 5px; display: block; font-size: 12px;">كود الوحدة:</span><span style="font-weight: 900; color: #0f172a; font-size: 16px; direction:ltr; display:inline-block;">${window.escapeHtml(code)}</span></div>
                    <div style="font-size: 15px;"><span style="color: #64748b; font-weight: bold; margin-bottom: 5px; display: block; font-size: 12px;">المنطقة / العمارة:</span><span style="font-weight: 900; color: #0f172a; font-size: 16px;">${window.escapeHtml(area)}</span></div>
                    <div style="font-size: 15px;"><span style="color: #64748b; font-weight: bold; margin-bottom: 5px; display: block; font-size: 12px;">المساحة:</span><span style="font-weight: 900; color: #0f172a; font-size: 16px;">${window.escapeHtml(size)} متر مربع</span></div>
                    <div style="font-size: 15px;"><span style="color: #64748b; font-weight: bold; margin-bottom: 5px; display: block; font-size: 12px;">الدور:</span><span style="font-weight: 900; color: #0f172a; font-size: 16px;">${window.escapeHtml(floor)}</span></div>
                    <div style="font-size: 15px;"><span style="color: #64748b; font-weight: bold; margin-bottom: 5px; display: block; font-size: 12px;">نوع التشطيب:</span><span style="font-weight: 900; color: #0f172a; font-size: 16px;">${window.escapeHtml(finish)}</span></div>
                    
                    <div style="grid-column: span 2; background: #1e3a8a; color: white; padding: 15px; border-radius: 8px; text-align: center; margin-top: 10px;">
                        <span style="font-size: 14px; opacity: 0.9; display:block; margin-bottom:5px;">السعر الإجمالي الأساسي للوحدة</span>
                        <span style="font-size: 24px; font-weight: 900; direction: ltr; display: inline-block;">${window.formatMoney(origPrice)} EGP</span>
                    </div>
                </div>
                
                ${floorPlanHtml}

                <h3 style="color: #334155; border-right: 4px solid #10b981; padding-right: 10px; margin-bottom: 20px; margin-top: 20px;">أنظمة السداد المقترحة</h3>
                
                ${plansHtml}

                <div style="margin-top: 40px; padding-top: 20px; border-top: 1px solid #e2e8f0; font-size: 12px; color: #64748b; text-align: center; break-inside: avoid; page-break-inside: avoid;">
                    <p style="font-weight: bold; font-size: 14px; color: #1e3a8a; margin-bottom: 5px;">نسعد دائماً بخدمتكم في شركة عقاري اليوم</p>
                    <p>هذا العرض غير ملزم للشركة إلا بعد إتمام التعاقد ودفع جدية الحجز. الأسعار قابلة للتغير بناءً على حالة السوق.</p>
                </div>
            </div>
        `;

        if(window.showLoader) window.showLoader();
        
        const opt = {
            margin:       10,
            filename:     `عرض_سعر_${code}.pdf`,
            image:        { type: 'jpeg', quality: 0.98 },
            html2canvas:  { scale: 2, useCORS: true },
            jsPDF:        { unit: 'mm', format: 'a4', orientation: 'portrait' }
        };

        html2pdf().set(opt).from(element).save().then(() => {
            if(window.hideLoader) window.hideLoader();
            if(window.showToast) window.showToast('✅ تم تنزيل العرض كملف PDF بنجاح! راجع التنزيلات (Downloads) في جهازك.', 'success');
            
            window.tempFloorPlan = null;
            document.getElementById('floorPlanBtnText').innerText = '📐 إرفاق رسمة (اختياري)';
            document.getElementById('floorPlanBtnWrapper').classList.replace('bg-emerald-600', 'bg-blue-600');
        }).catch(err => {
            if(window.hideLoader) window.hideLoader();
            alert('حدث خطأ أثناء استخراج الـ PDF: ' + err.message);
        });
    };

    // ==========================================
    // 💬 نظام تواصل الموظفين مع الإدارة (بريد الشكاوى والدعم)
    // ==========================================

    window.currentActiveChatUserId = null;

    window.openSupportChat = async () => {
        const { getAuth } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js");
        const auth = getAuth();
        if(!auth || !auth.currentUser) return alert("برجاء تسجيل الدخول أولاً.");
        document.getElementById('supportChatModal').style.display = 'flex';
        window.listenToSupportChat(auth.currentUser.uid, 'user');
    };

   window.openAdminSupportPanel = () => {
    const modal = document.getElementById('adminSupportModal');
    if(!modal) return alert("حدث خطأ في تحميل الشاشة!");
    modal.style.display = 'flex';
    window.currentActiveChatUserId = null;
    document.getElementById('adminChatMessages').innerHTML = '';
    document.getElementById('adminChatHeader').innerHTML = '<h3 class="text-navy text-sm font-black text-center w-full">👈 اختر موظف من القائمة لعرض رسائله</h3>';
    document.getElementById('adminChatInputArea').style.display = 'none';
    
    // تشغيل دالة عرض الموظفين التي سنصنعها بالأسفل
    if(typeof window.renderAdminSupportUsers === 'function') window.renderAdminSupportUsers();
};

// 1️⃣ دالة جلب وعرض الموظفين اللي باعتين رسائل للإدارة (تقرأ من الذاكرة مباشرة بدون استهلاك قراءات)
window.renderAdminSupportUsers = () => {
    const listEl = document.getElementById('adminSupportUsersList');
    if(!listEl) return;
    
    const users = window.allUsersDataFull || window.allUsersData || [];
    const usersWithMsgs = users.filter(u => u.supportMessages && u.supportMessages.length > 0);
    
    usersWithMsgs.sort((a, b) => {
        if(a.hasUnreadAdmin && !b.hasUnreadAdmin) return -1;
        if(!a.hasUnreadAdmin && b.hasUnreadAdmin) return 1;
        const tA = a.lastSupportUpdate?.seconds || 0;
        const tB = b.lastSupportUpdate?.seconds || 0;
        return tB - tA;
    });

    if(usersWithMsgs.length === 0) {
        listEl.innerHTML = '<div class="p-4 text-center text-slate-400 font-bold text-xs">لا توجد رسائل حالياً</div>';
        return;
    }

    listEl.innerHTML = usersWithMsgs.map(d => {
        let isActive = window.currentActiveChatUserId === d.id ? 'bg-rose-50 border-rose-200' : 'bg-white border-transparent hover:bg-slate-100';
        let badge = d.hasUnreadAdmin ? '<span class="w-2 h-2 bg-red-600 rounded-full animate-pulse"></span>' : '';
        let lastMsgText = d.supportMessages[d.supportMessages.length - 1]?.text || '';
        
        return `
        <div onclick="window.selectUserToChat(${window.escapeHtml(JSON.stringify(String((d.id) ?? "")))}, ${window.escapeHtml(JSON.stringify(String((d.name || d.email) ?? "")))})" class="p-3 rounded-xl border cursor-pointer transition flex justify-between items-center ${isActive} mb-1 shadow-sm">
            <div class="overflow-hidden">
                <h4 class="text-xs text-navy font-black truncate">👤 ${window.escapeHtml(d.name || 'موظف')}</h4>
                <p class="text-[9px] text-slate-500 truncate mt-1">${window.escapeHtml(lastMsgText)}</p>
            </div>
            ${badge}
        </div>`;
    }).join('');
};

// 2️⃣ دالة تحديث البادج الأحمر (رقم الرسائل الجديدة) على الزرار العائم من بره
window.updateAdminSupportBadge = () => {
    const badge = document.getElementById('adminSupportBadge');
    if (!badge) return;
    const users = window.allUsersDataFull || window.allUsersData || [];
    const unreadCount = users.filter(u => u.hasUnreadAdmin).length;
    
    if (unreadCount > 0) {
        badge.innerText = unreadCount;
        badge.classList.remove('hidden');
    } else {
        badge.classList.add('hidden');
    }
};

window.sendSupportMsg = async (senderType) => {
    let inputEl = senderType === 'user' ? document.getElementById('userChatInput') : document.getElementById('adminChatInput');
    let text = inputEl.value.trim();
    if(!text) return;
    
    let targetUid = senderType === 'user' ? auth.currentUser?.uid : window.currentActiveChatUserId;
    if(!targetUid) return;

    inputEl.value = ''; 
    
    try {
        const { doc, updateDoc, arrayUnion, serverTimestamp } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
        
        let newMsg = {
            sender: senderType,
            text: text,
            time: new Date().toISOString()
        };

        await updateDoc(doc(db, 'users', targetUid), {
            supportMessages: arrayUnion(newMsg),
            lastSupportUpdate: serverTimestamp(),
            hasUnreadAdmin: senderType === 'user',
            hasUnreadUser: senderType === 'admin' 
        });
        
        if(window.notifSound) window.notifSound.play().catch(()=>{});
    } catch(e) {
        console.error(e);
        alert("خطأ في الإرسال: " + e.message);
    }
};

window.supportChatUnsubscribe = null;

window.listenToSupportChat = async (uid, viewType) => {
    // 💡 إغلاق المستمع السابق أولاً لمنع تراكم المستمعات وتداخل المحادثات
    if (typeof window.supportChatUnsubscribe === 'function') {
        window.supportChatUnsubscribe();
        window.supportChatUnsubscribe = null;
    }

    const { doc, onSnapshot, updateDoc } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
    
    window.supportChatUnsubscribe = onSnapshot(doc(db, 'users', uid), (snap) => {
        let messagesDiv = viewType === 'user' ? document.getElementById('userChatMessages') : document.getElementById('adminChatMessages');
        if(!messagesDiv) return; 
        
        if(!snap.exists() || !snap.data().supportMessages || snap.data().supportMessages.length === 0) {
            messagesDiv.innerHTML = '<div class="flex-1 flex items-center justify-center text-slate-400 text-xs italic">لا توجد رسائل سابقة. ابدأ المحادثة الآن!</div>';
            return;
        }

        let data = snap.data();
        let msgs = data.supportMessages || [];

        messagesDiv.innerHTML = msgs.map(m => {
            let isMe = m.sender === viewType;
            let bubbleColor = isMe ? (viewType === 'user' ? 'bg-teal-600 text-white rounded-br-none' : 'bg-rose-600 text-white rounded-bl-none') : 'bg-white border border-slate-200 text-slate-800 rounded-tl-none';
            let align = isMe ? 'self-end text-left' : 'self-start text-right';
            let timeStr = new Date(m.time).toLocaleTimeString('ar-EG', {hour: '2-digit', minute:'2-digit'});
            
            return `
            <div class="${align} max-w-[80%] mb-2">
                <div class="${bubbleColor} p-3 rounded-2xl shadow-sm text-xs font-bold leading-relaxed">${window.escapeHtml(m.text)}</div>
                <div class="text-[9px] text-slate-400 mt-1 eng-num ${isMe ? 'text-left pr-2' : 'text-right pl-2'}">${timeStr}</div>
            </div>`;
        }).join('');
        
        setTimeout(() => {
            if(messagesDiv && typeof messagesDiv.scrollTo === 'function') {
                messagesDiv.scrollTo({ top: messagesDiv.scrollHeight, behavior: 'smooth' });
            } else if (messagesDiv) {
                messagesDiv.scrollTop = messagesDiv.scrollHeight;
            }
        }, 50);

        if (viewType === 'user' && data.hasUnreadUser) {
            updateDoc(doc(db, 'users', uid), { hasUnreadUser: false }).catch(()=>{});
        } else if (viewType === 'admin' && data.hasUnreadAdmin && window.currentActiveChatUserId === uid) {
            updateDoc(doc(db, 'users', uid), { hasUnreadAdmin: false }).catch(()=>{});
        }
    });
};

window.selectUserToChat = (uid, name) => {
    window.currentActiveChatUserId = uid;
    document.getElementById('adminChatHeader').innerHTML = `
        <div class="flex justify-between items-center w-full px-2 pl-12">
            <h3 class="text-rose-700 text-sm font-black flex items-center gap-2"><span class="text-2xl">👤</span> محادثة مع: ${window.escapeHtml(name)}</h3>
            <button onclick="window.deleteSupportChat()" class="bg-red-50 text-red-600 hover:bg-red-600 hover:text-white px-3 py-1.5 rounded-lg text-[10px] font-black transition shadow-sm border border-red-200 flex items-center gap-1">
                🗑️ مسح المحادثة
            </button>
        </div>
    `;
    document.getElementById('adminChatInputArea').style.display = 'flex';
    window.renderAdminSupportUsers();
    window.listenToSupportChat(uid, 'admin');
};

window.deleteSupportChat = async () => {
    if(!window.currentActiveChatUserId) return;
    if(!confirm("⚠️ هل أنت متأكد من حذف هذه المحادثة بالكامل؟ لا يمكن التراجع عن هذا الإجراء.")) return;

    try {
        const { doc, updateDoc } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
        await updateDoc(doc(db, 'users', window.currentActiveChatUserId), {
            supportMessages: [],
            hasUnreadAdmin: false,
            hasUnreadUser: false
        });
        
        if(window.showToast) window.showToast("تم مسح المحادثة بنجاح 🗑️", "success");
        document.getElementById('adminChatMessages').innerHTML = '<div class="flex-1 flex items-center justify-center text-slate-400 text-xs italic">تم مسح المحادثة بالكامل.</div>';
    } catch(e) {
        alert("خطأ أثناء الحذف: " + e.message);
    }
};

    // ==========================================
    // 👁️ إخفاء وإظهار لوحة الإحصائيات العلوية
    // ==========================================

    // ==========================================
    // 🔐 دالة إنشاء حساب مباشر من خانات الشاشة الرئيسية
    // ==========================================
    window.handleRegistrationDirect = async () => {
        const email = document.getElementById('email').value.trim();
        const pass = document.getElementById('pass').value.trim();
        
        if(!email || !pass) {
            return alert("برجاء كتابة الإيميل والباسورد أولاً في الخانات فوق قبل ما تدوس على سجل الآن!");
        }
        if(pass.length < 6) {
            return alert("عشان الأمان، الباسورد ميكنش أقل من 6 حروف أو أرقام!");
        }

        if(window.showLoader) window.showLoader();
        try {
            const { getAuth, createUserWithEmailAndPassword } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js");
            const { doc, setDoc, serverTimestamp } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
            
            const auth = getAuth();
            const userCredential = await createUserWithEmailAndPassword(auth, email, pass);
            const uid = userCredential.user.uid;
            
            await setDoc(doc(db, 'users', uid), {
                name: email.split('@')[0],
                email: email,
                role: 'sales',
                teamId: '',
                time: serverTimestamp()
            });
            
            alert("🎉 تم إنشاء الحساب بنجاح وجاري دخولك السيستم!");
            location.reload();
        } catch(error) {
            alert("❌ فشل تسجيل الحساب: " + error.message);
        } finally {
            if(window.hideLoader) window.hideLoader();
        }
    };
    // ==========================================
    // 🔑 ميزة الإدارة: تغيير باسبورد الموظف لو نسيه
    // ==========================================
    window.adminResetUserPassword = async (email) => {
        if (window.currentUserRole !== 'admin') return alert('عفواً، هذه الصلاحية لمدير النظام فقط.');
        if (!email) return alert('برجاء كتابة البريد الإلكتروني للموظف بشكل صحيح.');
        
        if (!confirm(`هل تريد إرسال رابط رسمي ومؤمن لتغيير الباسورد إلى بريد الموظف: (${email})؟`)) return;

        if(window.showLoader) window.showLoader();
        try {
            const { sendPasswordResetEmail, getAuth } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js");
            const auth = getAuth();
            await sendPasswordResetEmail(auth, email);
            alert(`✅ تم إرسال رابط إعادة تعيين كلمة المرور بنجاح إلى إيميل الموظف: ${email}\n\n⚠️ تنبيه هام: يرجى إبلاغ الموظف بمراجعة صندوق الوارد (Inbox)، وإذا لم يجده، يجب مراجعة مجلد الرسائل غير المرغوب فيها (Spam / Junk) والنقر على "الإبلاغ كرسالة عادية" لتصل الرسائل القادمة بشكل طبيعي.`);
        } catch(e) {
            alert('حدث خطأ أثناء إرسال الرابط: ' + e.message);
        } finally {
            if(window.hideLoader) window.hideLoader();
        }
    };

    // تم الاعتماد على دالة deleteUserPermanently الموحدة في admin.js

// 🌍 دالة نشر وإخفاء الوحدات من بوابة البروكر
window.toggleBrokerPublish = async (id, currentStatus) => {
    // 🔒 حماية: الصلاحية دي للمدير بس أو لحد معاه إذن
    if (currentUserRole !== 'admin' && !(window.myPermissions && window.myPermissions.canManageBrokerPortal)) {
        return alert('عفواً، لا تملك صلاحية النشر في بوابة الوسطاء.');
    }

    try {
        const { doc, updateDoc } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
        const newStatus = !currentStatus; // عكس الحالة الحالية
        
        await updateDoc(doc(db, 'properties', id), { 
            isPublishedForBroker: newStatus 
        });

        if(window.addLog) window.addLog(`تم ${newStatus ? 'نشر' : 'إخفاء'} وحدة من بوابة الوسطاء`);
        if(window.showToast) window.showToast(`تم ${newStatus ? 'النشر للبروكر' : 'الإخفاء من البروكر'} بنجاح 🌐`, "success");
        
        // ريفريش سريع للجدول
        if(window.renderTable) window.renderTable();
    } catch(err) {
        alert("حدث خطأ أثناء النشر: " + err.message);
    }
};
// 🌐 دالة النشر أو الإخفاء المجمع في بوابة البروكر
window.executeSelectedBulkBroker = async (publishStatus) => {
    // 🔒 حماية
    if (currentUserRole !== 'admin' && !(window.myPermissions && window.myPermissions.canManageBrokerPortal)) {
        return alert('عفواً، لا تملك صلاحية النشر في بوابة الوسطاء.');
    }

    const checkedBoxes = document.querySelectorAll('.prop-checkbox:checked');
    const ids = Array.from(checkedBoxes).map(cb => cb.value);

    if (ids.length === 0) return;

    const actionName = publishStatus ? "نشر" : "إخفاء";
    if (!confirm(`⚠️ هل أنت متأكد من ${actionName} عدد (${ids.length}) وحدة في بوابة الوسطاء؟`)) return;

    if (window.showLoader) window.showLoader();
    try {
        const { doc, writeBatch } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
        const batch = writeBatch(db);
        
        ids.forEach(id => {
            const ref = doc(db, 'properties', id);
            batch.update(ref, { isPublishedForBroker: publishStatus });
        });

        await batch.commit(); // تنفيذ التعديل على كل الوحدات في نفس اللحظة
        
        if (window.addLog) window.addLog(`قام بـ ${actionName} مجمع لعدد ${ids.length} وحدة في بوابة الوسطاء`);
        
        alert(`✅ تم ${actionName} الوحدات المحددة للوسطاء بنجاح!`);
        
        window.clearSelection(); // إلغاء التحديد
        if (window.renderTable) window.renderTable(); // ريفريش الجدول
    } catch (error) {
        alert("❌ حدث خطأ أثناء التطبيق: " + error.message);
    } finally {
        if (window.hideLoader) window.hideLoader();
    }
};
window.triggerGlobalUpdate = async () => {
    if(currentUserRole !== 'admin') return;
    if(confirm("⚠️ هل أنت متأكد من إرسال أمر تحديث إجباري (Live Reload)؟\nهذا الأمر هيعمل Refresh مرة واحدة لكل شاشة مفتوحة عند الموظفين والوسطاء، من غير ما يمسح الكاش، وهترجع على نفس الشاشة اللي كانت عليها، لتطبيق الكود الجديد.")) {
        try {
            const { doc, setDoc, serverTimestamp } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
            await setDoc(doc(db, 'settings', 'globalUpdate'), { lastUpdate: serverTimestamp() }, { merge: true });
            if(window.showToast) window.showToast("✅ تم إرسال أمر التحديث بنجاح لجميع الأجهزة!", "success");
        } catch(e) {
            alert("خطأ: " + e.message);
        }
    }
};

// =========================================================================
// 🕵️ محرك الرقابة الشاملة وحماية واسترجاع أنظمة السداد (Master Audit & Plans Shield)
// =========================================================================
const PLANS_LOCAL_BACKUP_KEY = 'aqari_demo1e387::aqari_payment_plans_backup_v2';
window._auditLogsCache = [];
window._lastAuditMsgTime = 0;
window._lastAuditMsgText = '';

// 1. دالة الرقابة السرية الشاملة (تُسجل كل حركة بالتفصيل في audit_logs)
window.logSecretAudit = async (actionTitle, detailsText) => {
    try {
        const nowMs = Date.now();
        const sig = `${actionTitle}__${detailsText}`;
        if (sig === window._lastAuditMsgText && (nowMs - window._lastAuditMsgTime) < 1500) return;
        window._lastAuditMsgText = sig;
        window._lastAuditMsgTime = nowMs;

        const actorName = window.auditActorPick(window.currentAgentName, window.currentUserEmail, auth?.currentUser?.email) || 'مستخدم النظام';
        const actorRole = window.auditActorPick(window.currentUserRole) || 'sales';

        await addDoc(collection(db, 'audit_logs'), {
            agentName: `${actorName} (${actorRole})`,
            action: String(actionTitle || 'حركة بالنظام'),
            details: String(detailsText || '-'),
            time: serverTimestamp(),
            isoTime: new Date().toISOString()
        });
        // أرشيف الأقساط (أرشفة/حذف/منح صلاحية) يظهر كمان في سجل التدقيق المالي fin_audit
        if (/🗄️|أرشيف أقساط|أرشيف الأقساط/.test(String(actionTitle || ''))) {
            await addDoc(collection(db, 'fin_audit'), {
                what: String(actionTitle), from: '-', to: String(detailsText || '-').slice(0, 9000),
                by: auth?.currentUser?.uid || '', byName: actorName, at: serverTimestamp()
            });
        }
    } catch (e) {
        console.warn('Audit log write warning:', e);
    }
};

// 2. ربط addLog العام بسجل الرقابة السري تلقائياً لضمان عدم إفلات أي حركة في admin.js أو inventory.js

// 3. فتح وعرض وفلترة سجل الرقابة الصارم
window.openAuditLog = async () => {
    if (window.currentUserRole !== 'admin') return alert('عفواً، سجل الرقابة السري مخصص لمدير النظام فقط.');
    const modal = document.getElementById('auditLogModal');
    const tbody = document.getElementById('auditLogTableBody');
    if (!modal || !tbody) return;

    document.body.appendChild(modal);
    modal.style.zIndex = '109999';
    modal.style.display = 'flex';
    tbody.innerHTML = `<tr><td colspan="4" class="p-8 text-center text-slate-400 font-bold">جاري سحب سجل الرقابة وحركة النظام بالكامل... ⏳</td></tr>`;

    try {
        // أول فتح: قراءة كاملة. الفتحات اللي بعدها: بنقرأ بس السجلات الأحدث من آخر سجل متخزن (سجل الرقابة مش بيتعدل ولا بيتمسح)
        // وبنرجع للقراءة الكاملة لو أي حاجة فشلت. نفس النتيجة بالظبط بقراءات أقل.
        const _auditMs = (x) => x.time?.toDate ? x.time.toDate().getTime() : (x.isoTime ? new Date(x.isoTime).getTime() : 0);
        let logs = null;
        if (window._auditLogsFull && Array.isArray(window._auditLogsCache) && window._auditLogsCache.length) {
            try {
                const prev = window._auditLogsCache;
                const newest = prev.reduce((m, x) => Math.max(m, _auditMs(x)), 0);
                if (newest > 0) {
                    const inc = await getDocs(query(collection(db, 'audit_logs'), where('time', '>=', Timestamp.fromMillis(newest))));
                    const have = new Set(prev.map(x => x.id));
                    logs = prev.slice();
                    inc.docs.forEach(d => { if (!have.has(d.id)) logs.push({ id: d.id, ...d.data() }); });
                }
            } catch (_) { logs = null; }
        }
        if (!logs) {
            const snap = await getDocs(collection(db, 'audit_logs'));
            logs = snap.docs.map(d => ({ id: d.id, ...d.data() }));
            window._auditLogsFull = true;
        }
        logs.sort((a, b) => {
            const tA = a.time?.toDate ? a.time.toDate().getTime() : (a.isoTime ? new Date(a.isoTime).getTime() : 0);
            const tB = b.time?.toDate ? b.time.toDate().getTime() : (b.isoTime ? new Date(b.isoTime).getTime() : 0);
            return tB - tA;
        });
        window._auditLogsCache = logs;
        window.filterAuditLogsUI();
    } catch (e) {
        tbody.innerHTML = `<tr><td colspan="4" class="p-6 text-center text-red-500 font-bold">حدث خطأ أثناء تحميل السجل: ${window.escapeHtml(e.message)}</td></tr>`;
    }
};

window.filterAuditLogsUI = () => {
    const tbody = document.getElementById('auditLogTableBody');
    const badge = document.getElementById('auditLogsCountBadge');
    if (!tbody) return;

    const q = (document.getElementById('auditLogSearchInput')?.value || '').trim().toLowerCase();
    const cat = document.getElementById('auditLogCategorySelect')?.value || 'ALL';
    const all = window._auditLogsCache || [];

    const filtered = all.filter(item => {
        const act = String(item.action || '').toLowerCase();
        const det = String(item.details || '').toLowerCase();
        const ag = String(item.agentName || '').toLowerCase();

        if (cat === 'PLANS_PRICES' && !(act.includes('سداد') || act.includes('سعر') || act.includes('أسعار') || det.includes('سداد') || det.includes('سعر'))) return false;
        if (cat === 'SALES_RES' && !(act.includes('بيع') || act.includes('حجز') || act.includes('إلغاء') || det.includes('بيع') || det.includes('حجز') || det.includes('إلغاء'))) return false;
        if (cat === 'ADMIN_EDITS' && !(act.includes('حذف') || act.includes('تيم') || act.includes('سيلز') || act.includes('تارجت') || det.includes('حذف') || det.includes('تيم'))) return false;

        if (!q) return true;
        return act.includes(q) || det.includes(q) || ag.includes(q);
    });

    if (badge) badge.innerText = `${filtered.length} حركة`;

    if (filtered.length === 0) {
        tbody.innerHTML = `<tr><td colspan="4" class="p-8 text-center text-slate-400 font-bold">لا توجد حركات مطابقة للبحث.</td></tr>`;
        return;
    }

    tbody.innerHTML = filtered.slice(0, 300).map(log => {
        const dObj = log.time?.toDate ? log.time.toDate() : (log.isoTime ? new Date(log.isoTime) : null);
        const dateStr = dObj ? dObj.toLocaleString('ar-EG', { dateStyle: 'short', timeStyle: 'medium' }) : 'غير محدد';
        const isDanger = String(log.action || '').includes('حذف') || String(log.action || '').includes('إلغاء');
        const badgeCls = isDanger
            ? 'bg-rose-100 text-rose-800 border-rose-200'
            : (String(log.action || '').includes('سداد') || String(log.action || '').includes('سعر')
                ? 'bg-purple-100 text-purple-800 border-purple-200'
                : 'bg-blue-100 text-blue-800 border-blue-200');

        return `
            <tr class="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition">
                <td class="p-3 font-black text-navy dark:text-white whitespace-nowrap">👤 ${window.escapeHtml(window.auditActorLabel(log.agentName))}</td>
                <td class="p-3 whitespace-nowrap"><span class="px-2.5 py-1 rounded-lg border text-[10px] font-black ${badgeCls}">${window.escapeHtml(log.action || '-')}</span></td>
                <td class="p-3 font-bold text-slate-700 dark:text-slate-200 leading-relaxed">${window.escapeHtml(log.details || '-')}</td>
                <td class="p-3 text-left eng-num text-[11px] text-slate-500 whitespace-nowrap" dir="ltr">${dateStr}</td>
            </tr>
        `;
    }).join('');
};

// 4. تأمين واسترجاع أنظمة السداد ضد الحذف أو الضياع
window.backupPaymentPlansNow = async () => {
    try {
        if (Array.isArray(window.paymentPlansStore) && window.paymentPlansStore.length > 0) {
            localStorage.setItem(PLANS_LOCAL_BACKUP_KEY, JSON.stringify(window.paymentPlansStore));
            await setDoc(doc(db, 'settings', 'companyConfig'), {
                paymentPlansBackup: window.paymentPlansStore,
                paymentPlansBackupUpdatedAt: new Date().toISOString()
            }, { merge: true });
        }
    } catch (e) {}
};

window.recoverAndBackupPaymentPlans = async () => {
    try {
        let recovered = Array.isArray(window.paymentPlansStore) ? [...window.paymentPlansStore] : [];
        const existingNames = new Set(recovered.map(p => String(p.name || '').trim()));

        // 1. فحص النسخة الاحتياطية في السحابة (companyConfig.paymentPlansBackup)
        const cfgSnap = await getDoc(doc(db, 'settings', 'companyConfig')).catch(() => null);
        if (cfgSnap && cfgSnap.exists() && Array.isArray(cfgSnap.data().paymentPlansBackup)) {
            cfgSnap.data().paymentPlansBackup.forEach(p => {
                if (p && p.name && !existingNames.has(p.name.trim())) {
                    recovered.push(p);
                    existingNames.add(p.name.trim());
                }
            });
        }

        // 2. فحص النسخة الاحتياطية في المتصفح (localStorage)
        const localRaw = localStorage.getItem(PLANS_LOCAL_BACKUP_KEY);
        if (localRaw) {
            const localPlans = JSON.parse(localRaw);
            if (Array.isArray(localPlans)) {
                localPlans.forEach(p => {
                    if (p && p.name && !existingNames.has(p.name.trim())) {
                        recovered.push(p);
                        existingNames.add(p.name.trim());
                    }
                });
            }
        }

        // 3. استنتاج أي أنظمة سداد مكتوبة فعلياً على الوحدات في الجدول (dataStore)
        (window.dataStore || []).forEach(u => {
            const rawPlanStr = String(u.paymentPlan || '').trim();
            if (!rawPlanStr || rawPlanStr === '-') return;
            rawPlanStr.split(/\s*\|\s*|\s*،\s*/).forEach(part => {
                const cleanName = part.replace(/^📅\s*/, '').trim();
                if (!cleanName || existingNames.has(cleanName)) return;
                const pctMatch = cleanName.match(/(\d+)\s*%/);
                const moMatch = cleanName.match(/(\d+)\s*(?:شهر|شهور)/);
                recovered.push({
                    id: 'plan_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
                    name: cleanName,
                    downPct: pctMatch ? Number(pctMatch[1]) : 25,
                    months: moMatch ? Number(moMatch[1]) : 48,
                    periodic: []
                });
                existingNames.add(cleanName);
            });
        });

        if (recovered.length === 0) {
            return alert('ℹ️ لم يتم العثور على أنظمة سداد سابقة في النسخ الاحتياطية أو على الوحدات. يمكنك إضافة النظام الجديد الآن وسيقوم السيستم بتأمينه تلقائياً.');
        }

        window.paymentPlansStore = recovered;
        await setDoc(doc(db, 'settings', 'paymentPlans'), { plans: recovered, cashDiscount: window.cashDiscountStore || 0 }, { merge: true });
        await window.backupPaymentPlansNow();

        if (typeof window.renderAdminPaymentPlans === 'function') window.renderAdminPaymentPlans();
        if (typeof window.populateCalculatorPlans === 'function') window.populateCalculatorPlans();
        if (typeof window.populateAdminPaymentPlanOptions === 'function') window.populateAdminPaymentPlanOptions();

        await window.logSecretAudit('استرجاع أنظمة السداد 🛡️', `تم استرجاع وتأمين عدد (${recovered.length}) نظام سداد بنجاح`);
        alert(`✅ تم استرجاع وتأمين (${recovered.length}) نظام سداد بنجاح!`);
    } catch (e) {
        alert('حدث خطأ أثناء استرجاع الأنظمة: ' + e.message);
    }
};

// ربط دوال أنظمة السداد والحجز وتغيير التيم بالرقابة والنسخ الاحتياطي التلقائي
window.addEventListener('load', () => {
    setTimeout(() => {
        if (Array.isArray(window.paymentPlansStore) && window.paymentPlansStore.length > 0) {
            window.backupPaymentPlansNow();
        }

        if (typeof window.addPaymentPlan === 'function' && !window.addPaymentPlan._wrappedAudit) {
            const origAddPlan = window.addPaymentPlan;
            const wrappedAdd = async (...args) => {
                const pName = document.getElementById('admin_plan_name')?.value || '';
                const pDown = document.getElementById('admin_plan_down')?.value || '';
                const pMonths = document.getElementById('admin_plan_months')?.value || '';
                const res = await origAddPlan(...args);
                await window.backupPaymentPlansNow();
                await window.logSecretAudit('إضافة نظام سداد 💳', `إضافة نظام سداد: (${pName} - مقدم ${pDown}% - ${pMonths} شهر)`);
                return res;
            };
            wrappedAdd._wrappedAudit = true;
            window.addPaymentPlan = wrappedAdd;
        }

        if (typeof window.deletePaymentPlan === 'function' && !window.deletePaymentPlan._wrappedAudit) {
            const origDelPlan = window.deletePaymentPlan;
            const wrappedDel = async (id, ...rest) => {
                const targetPlan = (window.paymentPlansStore || []).find(p => p.id === id);
                const res = await origDelPlan(id, ...rest);
                await window.backupPaymentPlansNow();
                await window.logSecretAudit('حذف نظام سداد 🗑️', `حذف نظام السداد: (${targetPlan ? `${targetPlan.name} - ${targetPlan.downPct}% - ${targetPlan.months} شهر` : id})`);
                return res;
            };
            wrappedDel._wrappedAudit = true;
            window.deletePaymentPlan = wrappedDel;
        }

        if (typeof window.saveReservationForm === 'function' && !window.saveReservationForm._wrappedAudit) {
            const origSaveRes = window.saveReservationForm;
            const wrappedRes = async (...args) => {
                const code = document.getElementById('res_code')?.innerText || '';
                const cName = document.getElementById('res_c_name')?.value || '';
                const sName = document.getElementById('res_sales_name')?.value || '';
                const amt = document.getElementById('res_booking_amt')?.value || '0';
                const res = await origSaveRes(...args);
                if (res === false) return res;
                await window.logSecretAudit('حجز وحدة 📝', `تأكيد حجز الوحدة (${code}) للعميل (${cName}) بواسطة السيلز (${sName}) `);
                return res;
            };
            wrappedRes._wrappedAudit = true;
            window.saveReservationForm = wrappedRes;
        }

        if (typeof window.savePropTeamChange === 'function' && !window.savePropTeamChange._wrappedAudit) {
            const origSaveTeam = window.savePropTeamChange;
            const wrappedTeam = async (...args) => {
                const propId = window.currentEditTeamPropId || window.currentStatusPropId || window.curId;
                const prop = (window.dataStore || []).find(p => p.id === propId) || {};
                const oldTeam = prop.dealTeamName || prop.teamName || 'بدون تيم';
                const newTeam = document.getElementById('teamSelectionList')?.value || '';
                const res = await origSaveTeam(...args);
                await window.logSecretAudit('تعديل تيم بيعة 👥', `تغيير تيم الوحدة (${prop.code || propId}) من (${oldTeam}) إلى (${newTeam})`);
                return res;
            };
            wrappedTeam._wrappedAudit = true;
            window.savePropTeamChange = wrappedTeam;
        }
    }, 1200);
});
// =========================================================================
// 🔄 نظام استعادة الإيميلات المحذوفة والمحظورة (Email & Account Recovery Engine)
// =========================================================================
window.openRestoreDeletedUserModal = async () => {
    if (window.currentUserRole !== 'admin' && !(window.myPermissions && window.myPermissions.canManageUsers)) {
        return alert('عفواً، هذه الصلاحية لمدير النظام فقط.');
    }

    const rawEmail = prompt('📧 أدخل البريد الإلكتروني للموظف المراد استعادته أو فك حظره:\n(مثال: user@gmail.com)');
    if (!rawEmail || !rawEmail.trim()) return;
    const cleanEmail = rawEmail.trim().toLowerCase();

    const empName = prompt('👤 أدخل اسم الموظف رباعي (بالعربي):', cleanEmail.split('@')[0]) || cleanEmail.split('@')[0];

    if (window.showLoader) window.showLoader();
    try {
        // 1. فحص هل له ملف موجود حالياً في كوليكشن users (مثلاً محظور blocked أو pending)
        const usersSnap = await getDocs(collection(db, 'users'));
        let existingDocId = null;
        usersSnap.forEach(d => {
            const data = d.data();
            if (data.email && String(data.email).trim().toLowerCase() === cleanEmail) {
                existingDocId = d.id;
            }
        });

        const restorePayload = {
            name: empName.trim(),
            email: cleanEmail,
            role: 'sales',
            isBlocked: false,
            isDeleted: false,
            status: 'active',
            restoredAt: new Date().toISOString()
        };

        if (existingDocId) {
            await setDoc(doc(db, 'users', existingDocId), restorePayload, { merge: true });
        }

        // 2. حفظ الإيميل في القائمة البيضاء للاستعادة التلقائية (عشان لو ملفه كان ممسوح بـ deleteDoc يرجع أول ما يسجل دخول)
        const emailKey = cleanEmail.replace(/[.#$\[\]\/]/g, '_');
        await setDoc(doc(db, 'settings', 'restoredEmails'), {
            [emailKey]: {
                email: cleanEmail,
                name: empName.trim(),
                role: 'sales',
                restoredAt: new Date().toISOString(),
                restoredBy: window.currentAgentName || 'الإدارة'
            }
        }, { merge: true });

        if (window.logSecretAudit) {
            await window.logSecretAudit('استعادة حساب موظف 🔄', `تم فك حظر / استعادة إيميل الموظف (${empName} - ${cleanEmail})`);
        }

        if (window.renderUnifiedUserList) window.renderUnifiedUserList();
        alert(`✅ تم فك الحظر وتأمين استعادة الإيميل (${cleanEmail}) بنجاح!\n\n👈 إذا كان ملفه محذوفاً نهائياً من قبل، أبلغ الموظف أن يدخل الآن من شاشة "تسجيل الدخول" (أو "طلب انضمام") بنفس إيميله وباسورده، وسيقوم السيستم بتفعيل حسابه وإظهاره في قائمتك تلقائياً!`);
    } catch (e) {
        alert('حدث خطأ أثناء استعادة الإيميل: ' + e.message);
    } finally {
        if (window.hideLoader) window.hideLoader();
    }
};

// 3. معالج ذكي يمنع خطأ (الإيميل مسجل بالفعل) عند إعادة تسجيل موظف محذوف ويعيد بناء ملفه فوراً
window.addEventListener('load', () => {
    setTimeout(() => {
        const origRegister = window.handleRegisterSubmit;
        window.handleRegisterSubmit = async (event) => {
            if (event) event.preventDefault();
            const name = document.getElementById('regName')?.value.trim() || '';
            const phone = document.getElementById('regPhone')?.value.trim() || '';
            const email = document.getElementById('regEmail')?.value.trim().toLowerCase() || '';
            const pass = document.getElementById('regPass')?.value || '';

            if (!email || !pass) return alert('يرجى إدخال البريد الإلكتروني وكلمة المرور.');

            try {
                const { getAuth, createUserWithEmailAndPassword, signInWithEmailAndPassword, sendPasswordResetEmail } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js");
                const authInst = getAuth();

                try {
                    if (window.showLoader) window.showLoader();
                    const cred = await createUserWithEmailAndPassword(authInst, email, pass);
                    await setDoc(doc(db, 'users', cred.user.uid), {
                        name: name || email.split('@')[0],
                        phone: phone,
                        email: email,
                        role: 'pending',
                        teamId: '',
                        time: serverTimestamp()
                    }, { merge: true });
                    alert('🎉 تم إرسال طلب الانضمام بنجاح! سيتم تفعيل حسابك من قبل الإدارة.');
                    location.reload();
                } catch (regErr) {
                    // إذا كان الإيميل مسجلاً بالفعل في Firebase Auth ولكن ملفه محذوف من Firestore
                    if (regErr.code === 'auth/email-already-in-use') {
                        try {
                            const signInCred = await signInWithEmailAndPassword(authInst, email, pass);
                            const uid = signInCred.user.uid;
                            const userRef = doc(db, 'users', uid);
                            const userSnap = await getDoc(userRef);

                            // فحص هل المدير استعاده في القائمة البيضاء
                            const emailKey = email.replace(/[.#$\[\]\/]/g, '_');
                            const restSnap = await getDoc(doc(db, 'settings', 'restoredEmails')).catch(() => null);
                            const whitelisted = restSnap && restSnap.exists() ? restSnap.data()[emailKey] : null;

                            const assignedRole = whitelisted ? (whitelisted.role || 'sales') : (userSnap.exists() && userSnap.data().role !== 'blocked' ? userSnap.data().role : 'pending');

                            await setDoc(userRef, {
                                name: name || whitelisted?.name || userSnap.data()?.name || email.split('@')[0],
                                phone: phone || userSnap.data()?.phone || '',
                                email: email,
                                role: assignedRole,
                                isBlocked: false,
                                isDeleted: false,
                                rejoinedAt: new Date().toISOString(),
                                time: serverTimestamp()
                            }, { merge: true });

                            alert(assignedRole === 'pending'
                                ? '✅ تم استعادة إيميلك وإرسال طلب الانضمام للإدارة بنجاح! سيظهر اسمك الآن عند المدير لتفعيله.'
                                : '✅ تم استعادة وتفعيل حسابك بنجاح! جاري الدخول للنظام...');
                            location.reload();
                        } catch (signInErr) {
                            await sendPasswordResetEmail(authInst, email).catch(() => {});
                            alert('ℹ️ هذا الإيميل مسجل مسبقاً في النظام بكلمة مرور قديمة مختلفة.\n\nتم إرسال رابط لتعيين كلمة مرور جديدة إلى بريدك الإلكتروني (' + email + '). افتح الإيميل وغيّر الباسورد ثم ارجع اضغط هنا مرة أخرى بنفس الباسورد الجديد لتفعيل حسابك!');
                        }
                    } else if (origRegister) {
                        await origRegister(event);
                    } else {
                        alert('خطأ في التسجيل: ' + regErr.message);
                    }
                }
            } finally {
                if (window.hideLoader) window.hideLoader();
            }
        };
    }, 800);
});
// =========================================================================
// 📡 رادار كشف قراءات الفايربيز + إصلاح ظهور الإحصائيات + سرية مبيعات الريسيل + التيم ليدر
// =========================================================================
(function initMasterErpShieldAndRadar() {
    // -------------------------------------------------------------------------
    // 📡 1. رادار الفايربيز الحي (يكشف لك بالاسم والرقم أي جدول يسحب قراءات!)
    // -------------------------------------------------------------------------
    window.firestoreReadStats = {
        totalDocsRead: 0,
        byCollection: {},
        history: []
    };

    const recordDetectedReads = (colName, count, sourceNote = '') => {
        if (!colName || count <= 0) return;
        window.firestoreReadStats.totalDocsRead += count;
        window.firestoreReadStats.byCollection[colName] = (window.firestoreReadStats.byCollection[colName] || 0) + count;
        const timeStr = new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
        window.firestoreReadStats.history.unshift({
            time: timeStr,
            col: colName,
            count: count,
            note: sourceNote
        });
        if (window.firestoreReadStats.history.length > 80) window.firestoreReadStats.history.pop();
        updateRadarBadgeUI();
    };

    // اعتراض ذكي وغير مؤثر على الشبكة لحساب الوثائق المقروءة فعلياً من سيرفر فايربيز
    const inspectFirestoreResponseText = (text, reqType) => {
        if (!text || typeof text !== 'string' || !text.includes('/documents/')) return;
        const regex = /\/documents\/([a-zA-Z0-9_\-]+)\/([a-zA-Z0-9_\-]+)/g;
        const countsInChunk = {};
        let match;
        const seenInChunk = new Set();
        while ((match = regex.exec(text)) !== null) {
            const col = match[1];
            const docId = match[2];
            const key = `${col}/${docId}`;
            if (!seenInChunk.has(key)) {
                seenInChunk.add(key);
                countsInChunk[col] = (countsInChunk[col] || 0) + 1;
            }
        }
        Object.entries(countsInChunk).forEach(([col, cnt]) => {
            recordDetectedReads(col, cnt, reqType);
        });
    };

    try {
        const origFetch = window.fetch;
        if (origFetch && !origFetch._radarWrapped) {
            window.fetch = async function(...args) {
                const url = String(args[0]?.url || args[0] || '');
                const res = await origFetch.apply(this, args);
                if (url.includes('firestore.googleapis.com')) {
                    try {
                        res.clone().text().then(txt => inspectFirestoreResponseText(txt, 'Fetch/Stream')).catch(() => {});
                    } catch (_) {}
                }
                return res;
            };
            window.fetch._radarWrapped = true;
        }

        const origOpen = XMLHttpRequest.prototype.open;
        const origSend = XMLHttpRequest.prototype.send;
        if (origOpen && !origOpen._radarWrapped) {
            XMLHttpRequest.prototype.open = function(method, url) {
                this._radarUrl = String(url || '');
                this._radarLastLen = 0;
                return origOpen.apply(this, arguments);
            };
            XMLHttpRequest.prototype.send = function() {
                if (this._radarUrl && this._radarUrl.includes('firestore.googleapis.com')) {
                    this.addEventListener('readystatechange', function() {
                        try {
                            if (this.readyState === 3 || this.readyState === 4) {
                                const fullTxt = this.responseText || '';
                                const newChunk = fullTxt.substring(this._radarLastLen || 0);
                                this._radarLastLen = fullTxt.length;
                                if (newChunk) inspectFirestoreResponseText(newChunk, 'Listener/XHR');
                            }
                        } catch (_) {}
                    });
                }
                return origSend.apply(this, arguments);
            };
            origOpen._radarWrapped = true;
        }
    } catch (_) {}

    function updateRadarBadgeUI() {
        let btn = document.getElementById('firestoreRadarHeaderBtn');
        if (!btn && window.currentUserRole === 'admin') {
            const bell = document.getElementById('notifBellBtn');
            if (bell && bell.parentElement) {
                btn = document.createElement('button');
                btn.id = 'firestoreRadarHeaderBtn';
                btn.type = 'button';
                btn.onclick = () => window.openFirestoreRadarModal();
                btn.className = 'erp-nav-btn bg-emerald-50 text-emerald-700 border-emerald-200 font-black text-[11px] px-2.5 h-9 rounded-xl flex items-center gap-1';
                btn.title = 'رادار كشف استهلاك قراءات الفايربيز بالجدول';
                bell.parentElement.insertBefore(btn, bell);
            }
        }
        if (btn) {
            btn.style.display = window.currentUserRole === 'admin' ? 'inline-flex' : 'none';
            const tot = window.firestoreReadStats.totalDocsRead;
            btn.innerHTML = `📡 <span class="eng-num">${tot}</span> قراءة`;
            if (tot > 500) {
                btn.className = 'erp-nav-btn bg-rose-50 text-rose-700 border-rose-300 font-black text-[11px] px-2.5 h-9 rounded-xl flex items-center gap-1 animate-pulse';
            }
        }
    }

   window.openFirestoreRadarModal = () => {
        let modal = document.getElementById('firestoreRadarModal');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'firestoreRadarModal';
            modal.className = 'fixed inset-0 bg-slate-900/75 backdrop-blur-sm z-[9999] flex items-center justify-center p-4';
            modal.innerHTML = `
                <div class="bg-white dark:bg-slate-900 w-full max-w-3xl rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-700 overflow-hidden flex flex-col max-h-[90vh]">
                    <div class="p-4 bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 flex justify-between items-center">
                        <div class="flex items-center gap-2">
                            <span class="text-xl">📡</span>
                            <div>
                                <h3 class="font-black text-navy dark:text-white text-sm md:text-base">رادار الفايربيز التراكمي الشامل (لا يتصفر بالريفريش)</h3>
                                <p class="text-[10px] font-bold text-slate-500">يسجل قراءات اليوم بالكامل + القراءات الموفرة بالكاش + استهلاك أجهزة الفريق</p>
                            </div>
                        </div>
                        <button onclick="document.getElementById('firestoreRadarModal').style.display='none'" class="text-slate-400 hover:text-red-500 font-black text-xl px-2">✕</button>
                    </div>
                    <div id="firestoreRadarBody" class="p-4 overflow-y-auto space-y-4 text-right"></div>
                </div>
            `;
            document.body.appendChild(modal);
        }
        modal.style.display = 'flex';
        window.renderFirestoreRadarUI();
    };

    window.renderFirestoreRadarUI = () => {
        const body = document.getElementById('firestoreRadarBody');
        if (!body) return;
        const r = window._firestoreRadar || { totalReads: 0, savedReads: 0, totalWrites: 0, byCollection: {}, savedByCollection: {}, events: [], allDevices: {} };

        const colEntries = Object.entries(r.byCollection || {}).sort((a, b) => b[1] - a[1]);
        const savedEntries = Object.entries(r.savedByCollection || {}).sort((a, b) => b[1] - a[1]);
        const deviceEntries = Object.entries(r.allDevices || {}).sort((a, b) => (b[1].reads || 0) - (a[1].reads || 0));

        const colRows = colEntries.length > 0 ? colEntries.map(([col, cnt]) => {
            const pct = r.totalReads > 0 ? Math.round((cnt / r.totalReads) * 100) : 0;
            const savedCnt = (r.savedByCollection && r.savedByCollection[col]) || 0;
            return `
                <tr class="border-b border-slate-100 dark:border-slate-800">
                    <td class="p-2.5 font-black text-indigo-900 dark:text-indigo-300 eng-num">${col}</td>
                    <td class="p-2.5 font-black text-rose-600 eng-num">${cnt} وثيقة</td>
                    <td class="p-2.5 font-black text-emerald-600 eng-num">+${savedCnt} تم توفيرها</td>
                    <td class="p-2.5 font-bold text-slate-500 eng-num">${pct}%</td>
                </tr>
            `;
        }).join('') : `<tr><td colspan="4" class="p-4 text-center text-emerald-600 font-black text-xs">🟢 صفر قراءات من السيرفر! كل البيانات تعمل الآن من الكاش المحلي مجاناً.</td></tr>`;

        const devicesRows = deviceEntries.length > 0 ? deviceEntries.map(([agentName, info]) => `
            <tr class="border-b border-slate-100 dark:border-slate-800">
                <td class="p-2 font-black text-navy dark:text-white text-xs">👤 ${window.escapeHtml(agentName)}</td>
                <td class="p-2 font-black text-rose-600 eng-num text-xs">${info.reads || 0}</td>
                <td class="p-2 font-black text-emerald-600 eng-num text-xs">${info.saved || 0}</td>
                <td class="p-2 font-bold text-slate-500 text-[11px] eng-num">${window.escapeHtml(info.page || 'index.html')} • ${window.escapeHtml(info.time || '')}</td>
            </tr>
        `).join('') : `<tr><td colspan="4" class="p-3 text-center text-slate-400 font-bold text-xs">سيظهر هنا استهلاك باقي أجهزة الموظفين تلقائياً مع أول حركة على النظام.</td></tr>`;

        const eventRows = (r.events || []).slice(0, 25).map(ev => {
            const isSaved = ev.opType === 'saved';
            return `
                <div class="flex justify-between items-center p-2 rounded-xl border ${isSaved ? 'bg-emerald-50/60 border-emerald-200 dark:bg-emerald-950/30 dark:border-emerald-800/50' : 'bg-slate-50 border-slate-200 dark:bg-slate-800 dark:border-slate-700'} text-xs">
                    <span class="font-black ${isSaved ? 'text-emerald-800 dark:text-emerald-300' : 'text-indigo-900 dark:text-indigo-300'}">📁 [${ev.collection}] <span class="text-[10px] text-slate-400">(${ev.page || 'index'})</span></span>
                    <span class="font-black ${isSaved ? 'text-emerald-600' : 'text-rose-600'} eng-num">${isSaved ? `🟢 وفر +${ev.count} من الكاش (0 قراءة)` : `🔴 سحب +${ev.count} من السيرفر`}</span>
                    <span class="text-[10px] text-slate-400 eng-num">${ev.time}</span>
                </div>
            `;
        }).join('');

        body.innerHTML = `
            <div class="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div class="bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 p-3.5 rounded-2xl text-center">
                    <div class="text-[11px] font-black text-rose-700 dark:text-rose-300">🔴 قراءات فعلية من السيرفر اليوم</div>
                    <div class="text-2xl font-black text-rose-600 eng-num mt-1">${r.totalReads || 0} <span class="text-xs">وثيقة</span></div>
                </div>
                <div class="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 p-3.5 rounded-2xl text-center">
                    <div class="text-[11px] font-black text-emerald-700 dark:text-emerald-300">🟢 قراءات وفرها الكاش (مجاناً)</div>
                    <div class="text-2xl font-black text-emerald-600 eng-num mt-1">${r.savedReads || 0} <span class="text-xs">وثيقة</span></div>
                </div>
                <div class="bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 p-3.5 rounded-2xl text-center flex flex-col justify-center gap-1.5">
                    <button onclick="window.forceClearFirestoreCacheNow()" class="bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-1.5 rounded-xl text-[11px] font-black transition shadow-sm">🔄 تفريغ الكاش ومزامنة شاملة</button>
                    <button onclick="window.resetFirestoreRadarState()" class="bg-slate-200 hover:bg-slate-300 text-slate-700 px-3 py-1 rounded-xl text-[10px] font-black transition">🗑️ تصفير عداد الرادار</button>
                </div>
            </div>

            <div>
                <h4 class="font-black text-xs text-slate-700 dark:text-slate-300 mb-2">📊 تفصيل الجداول على جهازك اليوم (حتى بعد الريفريش):</h4>
                <div class="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700">
                    <table class="w-full text-right text-xs">
                        <thead class="bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-black">
                            <tr>
                                <th class="p-2.5">الجدول (Collection)</th>
                                <th class="p-2.5">قراءات السيرفر</th>
                                <th class="p-2.5">توفير الكاش</th>
                                <th class="p-2.5">النسبة</th>
                            </tr>
                        </thead>
                        <tbody>${colRows}</tbody>
                    </table>
                </div>
            </div>

            <div>
                <h4 class="font-black text-xs text-slate-700 dark:text-slate-300 mb-2">👥 رادار استهلاك أجهزة الموظفين المتصلين:</h4>
                <div class="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700 max-h-40 overflow-y-auto">
                    <table class="w-full text-right text-xs">
                        <thead class="bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-black">
                            <tr>
                                <th class="p-2">الموظف / الجهاز</th>
                                <th class="p-2">قراءات السيرفر</th>
                                <th class="p-2">وفرها الكاش</th>
                                <th class="p-2">الصفحة • آخر ظهور</th>
                            </tr>
                        </thead>
                        <tbody>${devicesRows}</tbody>
                    </table>
                </div>
            </div>

            <div>
                <h4 class="font-black text-xs text-slate-700 dark:text-slate-300 mb-2">⏱️ السجل اللحظي (أحدث 25 عملية شاملة الريفريش):</h4>
                <div class="space-y-1.5 max-h-52 overflow-y-auto pr-1">${eventRows || '<div class="text-center text-slate-400 text-xs py-4">لا توجد عمليات مسجلة بعد</div>'}</div>
            </div>
        `;
    };

    // أداة يدوية للمدير لتفريغ الإشعارات القديمة دفعة واحدة
    window.cleanAllOldNotificationsNow = async () => {
        if (window.currentUserRole !== 'admin') return;
        if (!confirm('هل تريد مسح جميع الإشعارات القديمة الزائدة في الفايربيز والاحتفاظ بآخر 10 فقط لتوفير القراءات؟')) return;
        if (window.showLoader) window.showLoader();
        try {
            let deletedTotal = 0;
            for (const colName of ['notifications']) {
                const snap = await getDocs(collection(db, colName));
                const docs = snap.docs.map(d => ({ id: d.id, sec: (d.data().time && d.data().time.seconds) || 0 }));
                docs.sort((a, b) => b.sec - a.sec);
                const toDelete = docs.slice(10);
                for (let i = 0; i < toDelete.length; i += 400) {
                    const batch = writeBatch(db);
                    toDelete.slice(i, i + 400).forEach(item => batch.delete(doc(db, colName, item.id)));
                    await batch.commit();
                }
                deletedTotal += toDelete.length;
            }
            alert(`✅ تم حذف (${deletedTotal}) سجل قديم من (notifications) بنجاح!`);
            window.openFirestoreRadarModal();
        } catch (e) {
            alert('خطأ أثناء التنظيف: ' + e.message);
        } finally {
            if (window.hideLoader) window.hideLoader();
        }
    };

    // -------------------------------------------------------------------------
    // 📊 2. إصلاح ظهور الإحصائيات للي معاه الصلاحية (updateDashboardPulse & togglePulseDashboard)
    // -------------------------------------------------------------------------

    // -------------------------------------------------------------------------
    // 🎛️ عدّاد المتاح للبيع: اختيار الحالات ونوع الوحدات، والأرقام تتبع الشاشة المفتوحة
    // لا يُحتسب أبداً: تم البيع، تم الحجز. الاختيار الثاني (المتاح + المعلق) لا يشمل شقق الشريك.
    // -------------------------------------------------------------------------
    window.__counterGet = () => {
        let m = 'av', t = 'both';
        try {
            const s = JSON.parse(localStorage.getItem('aqari_demo1e387::aqari_counter_view_v1') || '{}');
            if (['av', 'avhold', 'all'].includes(s.m)) m = s.m;
            if (['both', 'res', 'comm'].includes(s.t)) t = s.t;
        } catch (_) {}
        return { m, t };
    };
    window.__counterSet = (m, t) => {
        const cur = window.__counterGet();
        const next = { m: m || cur.m, t: t || cur.t };
        try { localStorage.setItem('aqari_demo1e387::aqari_counter_view_v1', JSON.stringify(next)); } catch (_) {}
        if (typeof window.updateDashboardPulse === 'function') window.updateDashboardPulse();
    };
    window.__counterCompute = (m, t) => {
        const tab = (typeof activeTab !== 'undefined') ? activeTab : 'الكل';
        const COMM_TAB = 'التجاري العام 🏢';
        const kw = window.commKeywords || [];
        let count = 0, value = 0;
        (window.dataStore || []).forEach(p => {
            if (!p || p.isResaleOnly) return;
            let ok = p.status === 'متاح';
            if (!ok && p.status === 'معلق') {
                const partner = (typeof window.isUnitPartnerHold === 'function') ? !!window.isUnitPartnerHold(p) : p.isPartnerUnit === true;
                ok = (m === 'all') || (m === 'avhold' && !partner);
            }
            if (!ok) return;
            if (tab !== 'الكل' && tab !== COMM_TAB && p.area !== tab) return;
            const isComm = ['officialFloor', 'floor', 'unitType'].some(fl => kw.some(k => String(p[fl] || '').includes(k)));
            const tt = (tab === COMM_TAB) ? 'comm' : t;
            if (tt === 'res' && isComm) return;
            if (tt === 'comm' && !isComm) return;
            count++; value += Number(p.price) || 0;
        });
        return { count, value };
    };
    window.__counterRenderControl = (visible) => {
        const host = document.getElementById('pulseDashboard');
        if (!host) return;
        let wrap = document.getElementById('counterViewWrap');
        if (!visible) { if (wrap) wrap.style.display = 'none'; return; }
        if (!document.getElementById('counterViewStyle')) {
            const st = document.createElement('style');
            st.id = 'counterViewStyle';
            st.textContent = '#counterViewBtn{display:flex;align-items:center;gap:6px;font-size:10.5px;font-weight:700;color:#475569;background:#efece5;border:1px solid #d6d1c6;border-radius:8px;padding:3px 9px;cursor:pointer;white-space:nowrap}'
                + '#counterViewBtn i{width:5px;height:5px;border:solid #64748b;border-width:0 1.5px 1.5px 0;transform:rotate(45deg) translate(-1px,-1px)}'
                + '#counterViewMenu{position:fixed;z-index:99999;width:230px;background:#f4f2ed;border:1px solid #d6d1c6;border-radius:12px;padding:6px;box-shadow:0 6px 18px rgba(30,41,59,.12);direction:rtl;font-size:12px;color:#334155}'
                + '#counterViewMenu .cvi{display:flex;justify-content:space-between;align-items:center;padding:7px 10px;border-radius:8px;cursor:pointer}'
                + '#counterViewMenu .cvi:hover{background:#ebe8e0}#counterViewMenu .cvi.sel{background:#e3e8ef;font-weight:700;color:#1e3a5f}'
                + '#counterViewMenu .cvh{font-size:10px;color:#94a3b8;padding:6px 10px 2px;font-weight:700}#counterViewMenu .cvn{font-size:10px;color:#94a3b8;padding:6px 10px 3px;border-top:1px solid #dcd7cc;margin-top:4px}'
                + '.dark #counterViewBtn{background:#1e293b;border-color:#334155;color:#cbd5e1}.dark #counterViewMenu{background:#0f172a;border-color:#334155;color:#cbd5e1}'
                + '.dark #counterViewMenu .cvi:hover{background:#1e293b}.dark #counterViewMenu .cvi.sel{background:#1e3a5f;color:#fff}';
            document.head.appendChild(st);
        }
        if (!wrap) {
            wrap = document.createElement('div');
            wrap.id = 'counterViewWrap';
            wrap.className = 'px-3.5 flex items-center';
            wrap.innerHTML = '<button id="counterViewBtn" type="button" title="اختر ما يحسبه العدّاد (المتاح فقط، أو مع المعلق، أو الكل بشقق الشريك) ونوع الوحدات. الأرقام تتبع الشاشة المفتوحة: كل العمارات أو العمارة التي فتحتها. لا يُحتسب أبداً المباع أو المحجوز."><span id="counterViewTxt"></span><i></i></button>';
            host.appendChild(wrap);
            wrap.querySelector('#counterViewBtn').addEventListener('click', (e) => {
                e.stopPropagation();
                const old = document.getElementById('counterViewMenu');
                if (old) { old.remove(); return; }
                const cv = window.__counterGet();
                const mk = (grp, val, txt, tip) => '<div class="cvi ' + ((grp === 'm' ? cv.m : cv.t) === val ? 'sel' : '') + '" data-g="' + grp + '" data-v="' + val + '" title="' + tip + '"><span>' + txt + '</span></div>';
                const menu = document.createElement('div');
                menu.id = 'counterViewMenu';
                menu.innerHTML = '<div class="cvh">ما الذي يُحسب</div>'
                    + mk('m', 'av', 'المتاح فقط', 'الوحدات المتاحة للبيع فقط')
                    + mk('m', 'avhold', 'المتاح + المعلق', 'المتاح مع المعلق، بدون شقق الشريك')
                    + mk('m', 'all', 'الكل (يشمل شقق الشريك)', 'المتاح والمعلق وشقق الشريك')
                    + '<div class="cvh">نوع الوحدات</div>'
                    + mk('t', 'res', 'سكني فقط', 'الوحدات السكنية فقط')
                    + mk('t', 'comm', 'تجاري فقط', 'الوحدات التجارية والإدارية فقط')
                    + mk('t', 'both', 'الاتنين', 'السكني والتجاري معاً')
                    + '<div class="cvn">لا يُحتسب أبداً: تم البيع، تم الحجز</div>';
                document.body.appendChild(menu);
                const r = e.currentTarget.getBoundingClientRect();
                menu.style.top = (r.bottom + 6) + 'px';
                menu.style.left = Math.max(8, Math.min(window.innerWidth - 238, r.left)) + 'px';
                menu.addEventListener('click', (ev) => {
                    const it = ev.target.closest('.cvi');
                    if (!it) return;
                    if (it.dataset.g === 'm') window.__counterSet(it.dataset.v, null); else window.__counterSet(null, it.dataset.v);
                    menu.remove();
                });
                setTimeout(() => document.addEventListener('click', function cl(ev2) {
                    const mm = document.getElementById('counterViewMenu');
                    if (mm && !mm.contains(ev2.target)) mm.remove();
                    document.removeEventListener('click', cl);
                }), 0);
            });
        }
        wrap.style.display = 'flex';
        const cv = window.__counterGet();
        const mt = ({ av: 'المتاح فقط', avhold: 'المتاح + المعلق', all: 'الكل' })[cv.m];
        const tt = ({ res: ' · سكني', comm: ' · تجاري', both: '' })[cv.t];
        const txt = document.getElementById('counterViewTxt');
        if (txt) txt.innerText = mt + tt;
    };

    /* 🚦 الهيدر ممنوع ينطق صفر وهو مش متأكد:
       - مفيش وحدات محمّلة خالص → حالة انتظار (…) بدل أصفار واثقة.
       - في وحدات معروضة بس ولا واحدة «متاح» والبيانات جاية من كاش لسه ما اتأكدش
         من الشبكة → حالة انتظار + قراءة تصحيح واحدة، لأن ده بالظبط الشكل اللي
         بيطلع لما بروفايل فيه كاش قديم/ناقص: جدول مليان و«المتاح للبيع 0» فوقه،
         والقارئ بيفهمها إن النظام بايظ. الصفوف بتيجي من مسار تاني فمش بتحرس الأرقام. */
    const PULSE_PENDING = '…';
    const setPulseText = (id, text, pending) => {
        const el = document.getElementById(id);
        if (!el) return;
        el.innerText = text;
        if (pending) { try { el.setAttribute('title', 'جاري تحميل الأرقام…'); } catch (e) {} }
        else { try { el.removeAttribute('title'); } catch (e) {} }
    };
    /* لو قراءة التأكيد فشلت (جهاز مش واصل للسيرفر) الحالة ما تفضلش (…) للأبد:
       بنستقر على أرقام محفوظة مع علامة (≈) وعنوان بيقول إنها من آخر تحديث ناجح. */
    const PULSE_SETTLE_MS = 8000;
    /* إعادة المحاولة بالوقت مش بالحدث: قناة فايربيز بتفشل والشبكة شغالة (navigator.onLine
       بيفضل true)، فحدث online ما بيجيش في الحالة اللي بيحصل فيها الفشل فعلاً.
       السقف ٣ محاولات في عمر الصفحة (الأولى محسوبة)، والتأخير ٢٠ ثم ٤٠ ثانية،
       ومفيش محاولتين متزامنتين. */
    const PULSE_MAX_TRIES = 3;
    const PULSE_RETRY_DELAYS_MS = [20000, 40000];
    window.__pulseRevalidateTries = window.__pulseRevalidateTries || 0;
    window.__pulseRetryTimer = window.__pulseRetryTimer || null;
    window.__pulseRevalidateInFlight = false;
    const __pulseScheduleRetry = () => {
        if (window.__pulseRevalidateTries >= PULSE_MAX_TRIES) return;
        if (window.__pulseRetryTimer) return;
        const delay = PULSE_RETRY_DELAYS_MS[Math.max(0, window.__pulseRevalidateTries - 1)] || 40000;
        window.__pulseRetryTimer = setTimeout(() => {
            window.__pulseRetryTimer = null;
            if (window.__pulseRevalidateTries >= PULSE_MAX_TRIES) return;
            if (window.__pulseRevalidateInFlight) return;
            window.__pulseRevalidated = false;
            window.__pulseRevalidateFailed = false;
            try { window.updateDashboardPulse(); } catch (e) {}
        }, delay);
    };
    window.__pulseRevalidateOnce = () => {
        /* الحارس ده أساسي: مسار النجاح بيمسح inFlight من غير ما يمس __pulseRevalidated،
           وloadPropertiesFromCacheOrFirestore بترجع resolve حتى لو القراءة من الكاش —
           فمن غيره إعادة الرسم بتستدعي المحاولة تاني فوراً وكل المحاولات بتحترق في أول لحظة. */
        if (window.__pulseRevalidated) return;
        if (window.__pulseRevalidateInFlight) return;
        if (window.__pulseRevalidateTries >= PULSE_MAX_TRIES) return;
        window.__pulseRevalidated = true;
        window.__pulseRevalidateTries++;
        window.__pulseRevalidateInFlight = true;
        const settle = () => {
            window.__pulseRevalidateInFlight = false;
            if (window.__pulseRevalidateFailed) return;
            window.__pulseRevalidateFailed = true;
            try { window.updateDashboardPulse(); } catch (e) {}
            __pulseScheduleRetry();
        };
        setTimeout(settle, PULSE_SETTLE_MS);
        setTimeout(() => {
            try {
                if (typeof window.loadPropertiesFromCacheOrFirestore !== 'function') { settle(); return; }
                window.loadPropertiesFromCacheOrFirestore(true).then(() => {
                    window.__pulseRevalidateInFlight = false;
                    window.__pulseRevalidateFailed = false;
                    try { window.updateDashboardPulse(); } catch (e) {}
                }).catch(settle);
            } catch (e) { settle(); }
        }, 0);
    };
    /* رجوع الشخص للتاب: محاولة واحدة إضافية داخل نفس السقف، ومن غير تداخل. */
    try {
        document.addEventListener('visibilitychange', function () {
            if (document.visibilityState !== 'visible') return;
            if (!window.__pulseRevalidateFailed) return;
            if (window.__pulseRevalidateTries >= PULSE_MAX_TRIES) return;
            /* لو فيه مؤقت مستني، بنلغيه ونستهلك المحاولة هنا بدل ما المؤقت يضيع سدى. */
            if (window.__pulseRetryTimer) { try { clearTimeout(window.__pulseRetryTimer); } catch (e) {} window.__pulseRetryTimer = null; }
            window.__pulseRevalidated = false;
            window.__pulseRevalidateFailed = false;
            try { window.updateDashboardPulse(); } catch (e) {}
        });
    } catch (e) {}

    window.updateDashboardPulse = () => {
        const topHeader = document.getElementById('premiumDashboardHeader');
        const pulseDiv = document.getElementById('pulseDashboard');
        const statsBtn = document.getElementById('statsToggleBtn');
        const adminToggle = document.getElementById('adminStatsToggleWrapper');
        const adminCheckbox = document.getElementById('showStatsToSalesToggle');

        if (!window.dataStore || window.dataStore.length === 0) {
            // مفيش داتا خالص: حالة انتظار، مش أصفار. أول ما الوحدات توصل الدالة بتتنادى تاني.
            setPulseText('pulseAvailCount', PULSE_PENDING, true);
            setPulseText('pulseAvailValue', PULSE_PENDING, true);
            setPulseText('pulseMonthSales', PULSE_PENDING, true);
            setPulseText('pulseBurnRate', PULSE_PENDING, true);
            return;
        }

        let availCount = 0, availValue = 0, monthSales = 0;
        const now = new Date();
        const curMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

        window.dataStore.forEach(p => {
            if (p.isResaleOnly) return;
            if (p.status === 'متاح') {
                availCount++;
                availValue += (Number(p.price) || 0);
            } else if (p.status === 'تم البيع' && String(p.statusDate || p.date || p.saleDate || '').startsWith(curMonth)) {
                monthSales++;
            }
        });

        const burnRate = (availCount + monthSales) > 0 ? ((monthSales / (availCount + monthSales)) * 100).toFixed(1) : 0;

        // 🎛️ اختيار العدّاد: يعمل فقط لمن يملك صلاحية «تغيير اختيار عدّاد المتاح للبيع» (والمدير). غيرهم يرون العدّاد كما كان.
        let shownCount = availCount, shownValue = availValue;
        const canCounterView = window.currentUserRole === 'admin' || !!(window.myPermissions && window.myPermissions.canChangeCounterView);
        if (canCounterView && typeof window.__counterCompute === 'function') {
            const cv = window.__counterGet();
            const r = window.__counterCompute(cv.m, cv.t);
            shownCount = r.count; shownValue = r.value;
            const lbl = document.getElementById('pulseAvailCount') && document.getElementById('pulseAvailCount').previousElementSibling;
            if (lbl) lbl.innerText = ({ av: 'المتاح للبيع:', avhold: 'المتاح والمعلق:', all: 'الإجمالي:' })[cv.m] || 'المتاح للبيع:';
        } else {
            const lbl0 = document.getElementById('pulseAvailCount') && document.getElementById('pulseAvailCount').previousElementSibling;
            if (lbl0) lbl0.innerText = 'المتاح للبيع:';
        }
        if (typeof window.__counterRenderControl === 'function') window.__counterRenderControl(canCounterView);
        /* الكاش لو لسه ما اتأكدش من الشبكة وطلع «صفر متاح» على وحدات معروضة:
           بنكتب حالة انتظار ونطلب قراءة تصحيح واحدة بدل ما نطبع الصفر. */
        const suspectZero = (availCount === 0 && window.__propsValidated !== true);
        if (suspectZero && !window.__pulseRevalidateFailed) {
            window.__pulseRevalidateOnce();
            setPulseText('pulseAvailCount', PULSE_PENDING, true);
            setPulseText('pulseAvailValue', PULSE_PENDING, true);
            setPulseText('pulseMonthSales', PULSE_PENDING, true);
            setPulseText('pulseBurnRate', PULSE_PENDING, true);
        } else if (suspectZero && window.__pulseRevalidateFailed) {
            /* تعذّر التأكيد ومفيش ولا وحدة متاحة في الذاكرة: الأرقام غير معروفة فعلاً،
               فبنكتب «؟» بدل صفر أو ≈صفر — الصفر هنا مش معلومة، هو غياب معلومة. */
            const unknownTitle = 'الأرقام غير مؤكدة — تعذّر تأكيدها من السيرفر الآن';
            setPulseText('pulseAvailCount', '؟', true);
            setPulseText('pulseAvailValue', '؟', true);
            setPulseText('pulseMonthSales', '؟', true);
            setPulseText('pulseBurnRate', '؟', true);
            ['pulseAvailCount','pulseAvailValue','pulseMonthSales','pulseBurnRate'].forEach(function (id) {
                const el = document.getElementById(id);
                if (el) { try { el.setAttribute('title', unknownTitle); } catch (e) {} }
            });
        } else {
            setPulseText('pulseAvailCount', shownCount, false);
            setPulseText('pulseAvailValue', (shownValue > 0 ? Math.round(shownValue).toLocaleString('en-US') : '0') + ' ج', false);
            setPulseText('pulseMonthSales', monthSales, false);
            setPulseText('pulseBurnRate', burnRate + '%', false);
        }

        // فحص الصلاحية من كل المصادر الممكنة (المدير، أو صلاحية التحليلات، أو صلاحية التقارير، أو تفعيل إظهار للسيلز)
        const roleObj = (window.customRolesStore || []).find(r => r && (r.name === window.currentUserRole || r.roleName === window.currentUserRole || r.id === window.currentUserRole));
        const rolePerms = (roleObj && roleObj.permissions) ? roleObj.permissions : {};

        const canViewStats = !!(
            window.currentUserRole === 'admin' ||
            (window.myPermissions && (window.myPermissions.canViewAnalytics || window.myPermissions.canViewSalesReports)) ||
            rolePerms.canViewAnalytics ||
            rolePerms.canViewSalesReports
        );

        const shouldShowPulse = canViewStats || !!window.showStatsToSales;

        // إظهار زر الإحصائيات في الهيدر لمن يملك الصلاحية
        if (statsBtn) {
            if (canViewStats) statsBtn.classList.remove('hidden');
            else statsBtn.classList.add('hidden');
        }

        // إظهار شريط/صندوق الإحصائيات لمن يملك الصلاحية (إلا إذا أغلقه بنفسه يدوياً)
        if (shouldShowPulse && !window._userManuallyClosedPulse) {
            if (topHeader) {
                topHeader.classList.remove('hidden');
                topHeader.classList.add('flex');
            }
            if (pulseDiv) {
                pulseDiv.style.display = 'flex';
                pulseDiv.classList.remove('hidden');
            }
        } else if (!shouldShowPulse) {
            if (pulseDiv) pulseDiv.style.display = 'none';
        }

        if (adminToggle) {
            if (window.currentUserRole === 'admin') {
                adminToggle.classList.remove('hidden');
                adminToggle.classList.add('flex');
                if (adminCheckbox) adminCheckbox.checked = !!window.showStatsToSales;
            } else {
                adminToggle.classList.add('hidden');
                adminToggle.classList.remove('flex');
            }
        }

        const addWrapper = document.getElementById('adminAddWrapper');
        if (window.currentUserRole === 'admin' || (window.myPermissions && window.myPermissions.canAddProp)) {
            if (addWrapper) addWrapper.classList.remove('hidden');
        } else {
            if (addWrapper) addWrapper.classList.add('hidden');
        }

        // تحديث شريط التارجت الشخصي أو تارجت التيم ليدر
        if (typeof window.refreshTeamLeaderHeaderTarget === 'function') {
            window.refreshTeamLeaderHeaderTarget();
        }
        updateRadarBadgeUI();
    };

    window.togglePulseDashboard = () => {
        const pulseDiv = document.getElementById('pulseDashboard');
        const topHeader = document.getElementById('premiumDashboardHeader');
        if (pulseDiv) {
            const isHidden = pulseDiv.style.display === 'none' || pulseDiv.classList.contains('hidden');
            if (isHidden) {
                window._userManuallyClosedPulse = false;
                pulseDiv.style.display = 'flex';
                pulseDiv.classList.remove('hidden');
                if (topHeader) { topHeader.classList.remove('hidden'); topHeader.classList.add('flex'); }
            } else {
                window._userManuallyClosedPulse = true;
                pulseDiv.style.display = 'none';
            }
        }
    };

    // إعادة فحص الصلاحيات وإظهار الإحصائيات فور انتهاء auth.js من تحميل بيانات الموظف
    setInterval(() => {
        if (window.currentUserRole && window.dataStore && window.dataStore.length > 0) {
            window.updateDashboardPulse();
        }
    }, 2500);

    // -------------------------------------------------------------------------
    // 🛡️ 3. كاش محلي ذكي لمدة 6 ساعات للوحدات المباعة والمحجوزة (يوفر 95% من القراءات)
    // -------------------------------------------------------------------------
    window.showAllStatuses = true;
    const hideViewAllStatusBtn = () => {
        const btn = document.getElementById('viewAllStatusBtn');
        if (btn) {
            btn.style.setProperty('display', 'none', 'important');
            btn.classList.add('hidden');
        }
    };
    hideViewAllStatusBtn();
    document.addEventListener('DOMContentLoaded', hideViewAllStatusBtn);
    window.addEventListener('load', hideViewAllStatusBtn);

    if (!(window.soldAndBookedCache instanceof Map)) {
        window.soldAndBookedCache = new Map();
    }

    const SOLD_CACHE_KEY = 'aqari_demo1e387::aqari_sold_booked_cache_v5';
    const SOLD_CACHE_TIME_KEY = 'aqari_demo1e387::aqari_sold_booked_cache_ts_v5';
    const CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 ساعات كاملة بدون إعادة قراءة من الفايربيز!

    const loadSoldCacheFromLocal = () => {
        try {
            const cachedRaw = localStorage.getItem(SOLD_CACHE_KEY);
            if (!cachedRaw) return false;
            const parsed = JSON.parse(cachedRaw);
            if (Array.isArray(parsed) && parsed.length > 0) {
                window.soldAndBookedCache.clear();
                parsed.forEach(item => {
                    if (item && item.id && item.status !== 'محذوف' && !item.isDeleted) {
                        window.soldAndBookedCache.set(item.id, item);
                    }
                });
                return true;
            }
        } catch (_) {}
        return false;
    };

    const saveSoldCacheToLocal = () => {
        try {
            const arr = Array.from(window.soldAndBookedCache.values());
            localStorage.setItem(SOLD_CACHE_KEY, JSON.stringify(arr));
            localStorage.setItem(SOLD_CACHE_TIME_KEY, String(Date.now()));
        } catch (_) {}
    };

    window.syncSoldAndBookedOnce = async (forceFetch = false) => {
        if (!(window.soldAndBookedCache instanceof Map)) {
            const m0 = new Map();
            if (Array.isArray(window.soldAndBookedCache)) window.soldAndBookedCache.forEach(p0 => { if (p0 && p0.id) m0.set(p0.id, p0); });
            window.soldAndBookedCache = m0;
        }
        const hasCache = loadSoldCacheFromLocal();
        const lastTs = Number(localStorage.getItem(SOLD_CACHE_TIME_KEY) || 0);
        const isFresh = hasCache && (Date.now() - lastTs < CACHE_TTL_MS);

        if (isFresh && !forceFetch) {
            // وحدات اتحذفت بعد ما الكاش اتحفظ: تتشال من الكاش (قراءة بس، بتجيب الوحدات المحذوفة بعد وقت الكاش فقط)
            try {
                const dq = query(collection(db, 'properties'), where('deletedAt', '>', new Date(lastTs)));
                const dsnap = await getDocs(dq);
                let removed = false;
                dsnap.forEach(d => { if (window.soldAndBookedCache.delete(d.id)) removed = true; });
                dsnap.forEach(d => { if (Array.isArray(window.dataStore)) window.dataStore = window.dataStore.filter(p => !(p && p.id === d.id)); });
                if (removed) localStorage.setItem(SOLD_CACHE_KEY, JSON.stringify(Array.from(window.soldAndBookedCache.values())));
            } catch (_) {}
            if (typeof window.renderTable === 'function') window.renderTable();
            if (typeof window.updateDashboardPulse === 'function') window.updateDashboardPulse();
            return;
        }

        if (window._fetchingSoldOnce) return;
        window._fetchingSoldOnce = true;
        try {
            const q = query(collection(db, 'properties'), where('status', 'in', ['تم البيع', 'تم الحجز']));
            const snap = await getDocs(q);
            const __t1 = performance.now();
            try { window.__soldFetchAt = Date.now(); } catch (e) {}
            window.soldAndBookedCache.clear();
            snap.forEach(d => {
                const data = d.data();
                if (data && data.status !== 'محذوف' && !data.isDeleted && (data.status === 'تم البيع' || data.status === 'تم الحجز')) {
                    window.soldAndBookedCache.set(d.id, { id: d.id, ...data });
                }
            });
            saveSoldCacheToLocal();
            // دمج المباع/المحجوز الطازج في dataStore (التقرير بيقرا منه) وتحديث التقرير المفتوح فوراً، بدون أي قراءة إضافية
            if (Array.isArray(window.dataStore)) {
                const mergedMap = new Map();
                window.dataStore.forEach(p => { if (p && p.id) mergedMap.set(p.id, p); });
                window.soldAndBookedCache.forEach(p => { if (p && p.id) mergedMap.set(p.id, p); });
                window.dataStore = typeof window.deduplicatePropertiesSmart === 'function'
                    ? window.deduplicatePropertiesSmart(Array.from(mergedMap.values()))
                    : Array.from(mergedMap.values());
            }
            if (typeof window.renderTable === 'function') window.renderTable();
            if (typeof window.updateDashboardPulse === 'function') window.updateDashboardPulse();
            if (typeof window.updateReportData === 'function') window.updateReportData();
            /* النص اللي بعد القراءة كان مش مقاس: الغلاف بيرجع عند الـawait فالجزء التقيل
               (دمج الكاش + إعادة رسم الجدول واللوحة والتقرير) كان بيحصل من غير أي أثر في السجل. */
            try {
                const __d = performance.now() - __t1;
                if (__d >= 50 && window.__aqariLog) {
                    window.__aqariLog('SLOW_CALL', {
                        step: 'syncSoldAndBookedOnce_after_' + Math.round(__d),
                        msg: 'بطء: نص syncSoldAndBookedOnce بعد القراءة خد ' + Math.round(__d) + ' مللي ثانية (' + (window.soldAndBookedCache ? window.soldAndBookedCache.size : 0) + ' وحدة)',
                        elapsed: __d
                    });
                }
            } catch (e) {}
        } catch (err) {
            console.warn('syncSoldAndBookedOnce failed:', err);
        } finally {
            window._fetchingSoldOnce = false;
        }
    };

    loadSoldCacheFromLocal();

    try {
        import("https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js").then(({ onAuthStateChanged }) => {
            onAuthStateChanged(auth, (user) => {
                if (user) {
                    window.syncSoldAndBookedOnce(false);
                }
            });
        });
    } catch (_) {
        setTimeout(() => window.syncSoldAndBookedOnce(false), 2000);
    }

    // -------------------------------------------------------------------------
    // 👑 4. نظام التيم ليدر الذكي (تسميع مبيعات وعمولات وتارجت الفريق في بروفايل التيم ليدر)
    // -------------------------------------------------------------------------
    window.detectTeamLeaderInfo = (agentNameStr, userObj) => {
        const cleanName = String(agentNameStr || window.currentAgentName || '').trim();
        const cleanNameNorm = cleanName.toLowerCase().replace(/\s+/g, ' ');
        if (!cleanName) return null;

        const u = userObj || (window.allUsersData || []).find(x => String(x.name || '').trim() === cleanName) || {};
        const roleStr = String(u.role || (cleanName === window.currentAgentName ? window.currentUserRole : '') || '').toLowerCase();

        let matchedTeam = (window.teamsStore || []).find(t => {
            const tNameNorm = String(t.name || '').trim().toLowerCase().replace(/\s+/g, ' ');
            return tNameNorm === cleanNameNorm ||
                   tNameNorm === `تيم ${cleanNameNorm}` ||
                   tNameNorm.includes(cleanNameNorm) ||
                   cleanNameNorm.includes(tNameNorm);
        });

        const hasLeaderRole = !!(
            (cleanName === window.currentAgentName && window.myPermissions?.isTeamLeader) ||
            roleStr.includes('leader') ||
            roleStr.includes('ليدر') ||
            u.isTeamLeader ||
            matchedTeam
        );

        if (!hasLeaderRole) return null;

        if (!matchedTeam && u.teamId) {
            matchedTeam = (window.teamsStore || []).find(t => t.id === u.teamId || t.name === u.teamId);
        }
        if (!matchedTeam && cleanName === window.currentAgentName && window.currentUserTeamName) {
            matchedTeam = (window.teamsStore || []).find(t => t.name === window.currentUserTeamName || t.id === window.currentUserTeamId) || {
                id: window.currentUserTeamId || '',
                name: window.currentUserTeamName
            };
        }

        if (!matchedTeam) return null;

        const teamName = matchedTeam.name || '';
        const teamId = matchedTeam.id || '';
        const teamTarget = Number(matchedTeam.target) || Number(u.target) || 0;

        const memberNames = (window.allUsersData || [])
            .filter(m => m.teamId === teamId || m.teamId === teamName || String(m.teamName || '').trim() === teamName)
            .map(m => String(m.name || '').trim())
            .filter(Boolean);
        if (!memberNames.includes(cleanName)) memberNames.push(cleanName);

        return {
            isLeader: true,
            leaderName: cleanName,
            teamId,
            teamName,
            teamTarget: (teamTarget > 0 && teamTarget < 100000) ? teamTarget * 1000000 : teamTarget,
            memberNames
        };
    };

    window.computeTeamLeaderMonthlyStats = (leaderInfo, monthPrefix) => {
        let teamSalesVol = 0, teamSoldCount = 0, teamReservedCount = 0, leaderTotalComm = 0;
        const dealsList = [];

        const teamNorm = String(leaderInfo.teamName || '').trim().toLowerCase().replace(/\s+/g, ' ');
        const memberSet = new Set(leaderInfo.memberNames.map(n => n.toLowerCase().replace(/\s+/g, ' ')));
        const leaderNorm = leaderInfo.leaderName.toLowerCase().replace(/\s+/g, ' ');

        (window.dataStore || []).forEach(p => {
            if (!p || p.status === 'متاح' || p.status === 'معلق' || p.status === 'محذوف') return;
            const rawDate = String(p.statusDate || p.date || p.saleDate || '');
            if (monthPrefix && !rawDate.startsWith(monthPrefix)) return;

            const pTeam1 = String(p.dealTeamName || p.teamName || '').trim().toLowerCase().replace(/\s+/g, ' ');
            const pTeam2 = String(p.secondDealTeamName || '').trim().toLowerCase().replace(/\s+/g, ' ');
            const saleAgents = String(p.salesName || '').split(/[\s]*[\+\/،,][\s]*|[\s]+و[\s]+/).map(n => n.trim()).filter(Boolean);
            const saleAgentsNorm = saleAgents.map(n => n.toLowerCase().replace(/\s+/g, ' '));

            let teamShareWeight = 0;
            if (saleAgentsNorm.length === 2) {
                const fPct = (p.sharedFirstPct !== undefined ? parseFloat(p.sharedFirstPct) : 50) / 100;
                const sPct = 1 - fPct;
                const a1InTeam = (pTeam1 === teamNorm) || (!pTeam1 && memberSet.has(saleAgentsNorm[0]));
                const a2InTeam = (pTeam2 ? pTeam2 === teamNorm : (pTeam1 === teamNorm || memberSet.has(saleAgentsNorm[1])));
                if (a1InTeam) teamShareWeight += fPct;
                if (a2InTeam) teamShareWeight += sPct;
            } else {
                const inTeam = (pTeam1 === teamNorm) || saleAgentsNorm.some(a => memberSet.has(a));
                if (inTeam) teamShareWeight = 1;
            }

            if (teamShareWeight <= 0) return;

            let unitPrice = typeof p.price === 'number' ? p.price : (Number(String(p.price || '').replace(/[^0-9\.\-]/g, '')) || 0);
            if (p.status === 'تم الحجز') {
                teamReservedCount++;
                return;
            }

            if (p.status === 'تم البيع') {
                teamSoldCount++;
                const countedVol = Math.round(unitPrice * teamShareWeight);
                teamSalesVol += countedVol;

                let rawTComm = p.tlComm !== undefined ? Number(p.tlComm) : (Number(p.teamCommission) || 0);
                if (!rawTComm && p.commissionSource && window.COMMISSION_RATES && window.COMMISSION_RATES[p.commissionSource] && unitPrice > 0) {
                    rawTComm = Math.round((unitPrice / 1000000) * window.COMMISSION_RATES[p.commissionSource].tl);
                }
                let dealLeaderComm = Math.round(rawTComm * teamShareWeight);

                const leaderAgentIdx = saleAgentsNorm.findIndex(a => a === leaderNorm);
                let isPersonalSale = false;
                if (leaderAgentIdx !== -1) {
                    isPersonalSale = true;
                    let rawSComm = Number(p.salesComm) || Number(p.commission) || 0;
                    if (!rawSComm && p.commissionSource && window.COMMISSION_RATES && window.COMMISSION_RATES[p.commissionSource] && unitPrice > 0) {
                        rawSComm = Math.round((unitPrice / 1000000) * window.COMMISSION_RATES[p.commissionSource].sales);
                    }
                    let personalWeight = 1;
                    if (saleAgentsNorm.length === 2) {
                        const c1 = (p.sharedCommFirstPct !== undefined ? parseFloat(p.sharedCommFirstPct) : (p.sharedFirstPct !== undefined ? parseFloat(p.sharedFirstPct) : 50)) / 100;
                        personalWeight = leaderAgentIdx === 0 ? c1 : (1 - c1);
                    }
                    dealLeaderComm += Math.round(rawSComm * personalWeight);
                }

                leaderTotalComm += dealLeaderComm;
                dealsList.push({
                    id: p.id,
                    code: p.code || '-',
                    area: p.area || '-',
                    salesName: p.salesName || '-',
                    buyerName: p.buyerName || '-',
                    countedVol,
                    dealLeaderComm,
                    isPersonalSale,
                    teamSharePct: Math.round(teamShareWeight * 100),
                    dateStr: String(rawDate || '-'),
                    sortTs: window.getDealSortTimestamp ? window.getDealSortTimestamp(p) : 0
                });
            }
        });

        dealsList.sort((a, b) => b.sortTs - a.sortTs);
        return { teamSalesVol, teamSoldCount, teamReservedCount, leaderTotalComm, dealsList };
    };

    window.refreshTeamLeaderHeaderTarget = () => {
        const info = window.detectTeamLeaderInfo(window.currentAgentName);
        if (!info || !info.isLeader) return;
        const now = new Date();
        const curMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
        const stats = window.computeTeamLeaderMonthlyStats(info, curMonth);
        const pill = document.getElementById('personalTargetPill');
        if (pill && info.teamTarget > 0) {
            pill.classList.remove('hidden');
            pill.classList.add('flex');
            const pct = Math.min(((stats.teamSalesVol / info.teamTarget) * 100), 100).toFixed(0);
            if (document.getElementById('personalTargetProgress')) document.getElementById('personalTargetProgress').style.width = pct + '%';
            if (document.getElementById('personalTargetPctText')) document.getElementById('personalTargetPctText').innerText = pct + '%';
        }
    };

    const upgradeTeamLeaderProfileDashboard = () => {
        const applyLeaderDashboardOverride = () => {
            const modal = document.getElementById('premiumAgentDashboardModal');
            if (!modal || modal.style.display === 'none') return;

            const displayedName = document.getElementById('agentDashNameVIP')?.innerText?.trim() || window.currentAgentName || '';
            if (!displayedName || displayedName.includes('جاري التحميل')) return;

            const info = window.detectTeamLeaderInfo(displayedName);
            if (!info || !info.isLeader) return;

            const monthInp = document.getElementById('agentMonthFilterVIP');
            const now = new Date();
            const curMonth = (monthInp && monthInp.value) ? monthInp.value : `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

            const stats = window.computeTeamLeaderMonthlyStats(info, curMonth);

            const roleBadge = document.getElementById('agentDashRoleVIP');
            if (roleBadge) {
                roleBadge.innerText = `👑 تيم ليدر (${info.teamName})`;
                roleBadge.className = 'bg-amber-500 text-slate-950 font-black text-[11px] px-3 py-1 rounded-full shadow-sm';
            }
            const teamBadge = document.getElementById('agentDashTeamVIP');
            if (teamBadge) teamBadge.innerText = `قائد فريق: ${info.teamName}`;

            if (document.getElementById('agentTotalSalesValueVIP')) document.getElementById('agentTotalSalesValueVIP').innerText = stats.teamSalesVol.toLocaleString('en-US') + ' ج';
            if (document.getElementById('agentTotalSalesCountVIP')) document.getElementById('agentTotalSalesCountVIP').innerText = `${stats.teamSoldCount} بيعة فريق (${stats.teamReservedCount} حجز)`;
            if (document.getElementById('agentTotalCommVIP')) document.getElementById('agentTotalCommVIP').innerText = stats.leaderTotalComm.toLocaleString('en-US') + ' ج';

            let targetVal = Number(String(document.getElementById('agentTargetInputVIP')?.value || '').replace(/[^0-9\.]/g, '')) || info.teamTarget || 0;
            if (targetVal > 0 && targetVal < 100000) targetVal = targetVal * 1000000;
            const targetPct = targetVal > 0 ? Math.min(((stats.teamSalesVol / targetVal) * 100), 100).toFixed(1) : 0;
            if (document.getElementById('agentTargetLabelMainVIP')) document.getElementById('agentTargetLabelMainVIP').innerText = targetPct + '%';
            if (document.getElementById('agentTargetBarMainVIP')) document.getElementById('agentTargetBarMainVIP').style.width = targetPct + '%';

            const tlBox = document.getElementById('tlStatsBoxVIP');
            if (tlBox) {
                tlBox.style.display = 'flex';
                if (document.getElementById('agentTeamVolumeVIP')) document.getElementById('agentTeamVolumeVIP').innerText = stats.teamSalesVol.toLocaleString('en-US') + ' ج';
                if (document.getElementById('agentTeamSalesCountVIP')) document.getElementById('agentTeamSalesCountVIP').innerText = `${stats.teamSoldCount} بيع / ${stats.teamReservedCount} حجز`;
                if (document.getElementById('agentTeamCommVIP')) document.getElementById('agentTeamCommVIP').innerText = stats.leaderTotalComm.toLocaleString('en-US') + ' ج';
            }

            const tbody = document.getElementById('agentSalesTableBodyVIP');
            if (tbody) {
                if (stats.dealsList.length === 0) {
                    tbody.innerHTML = `<tr><td colspan="4" class="p-6 text-center text-slate-400 font-bold">لا توجد بيعات مسجلة لفريق (${window.escapeHtml(info.teamName)}) في هذا الشهر (${curMonth}).</td></tr>`;
                } else {
                    tbody.innerHTML = stats.dealsList.map(d => `
                        <tr class="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition border-b border-slate-100 dark:border-slate-800">
                            <td class="p-3.5 text-right">
                                <span class="font-black text-navy dark:text-white eng-num text-xs block">${window.escapeHtml(d.code)} - ${window.escapeHtml(d.area)}</span>
                                <span class="text-[10.5px] font-extrabold ${d.isPersonalSale ? 'text-amber-600' : 'text-indigo-600 dark:text-indigo-400'}">
                                    ${d.isPersonalSale ? '👑 بيع مباشر بواسطة الليدر' : '👤 بواسطة السيلز: ' + window.escapeHtml(d.salesName)}
                                    ${d.teamSharePct < 100 ? ` (${d.teamSharePct}% للتيم)` : ''}
                                </span>
                            </td>
                            <td class="p-3.5 text-center font-black text-emerald-600 eng-num text-xs">${d.countedVol.toLocaleString('en-US')} ج</td>
                            <td class="p-3.5 text-center">
                                <span class="bg-blue-50 dark:bg-blue-950/70 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 px-2.5 py-1 rounded-lg font-black eng-num text-xs">
                                    👑 ${d.dealLeaderComm.toLocaleString('en-US')} ج
                                </span>
                            </td>
                            <td class="p-3.5 text-left font-bold text-slate-500 eng-num text-xs">${d.dateStr}</td>
                        </tr>
                    `).join('');
                }
            }
        };

        ['openAgentDashboard', 'calculateAgentStatsVIP'].forEach(fnName => {
            if (typeof window[fnName] === 'function' && !window[fnName]._tlWrapped) {
                const orig = window[fnName];
                window[fnName] = async function() {
                    const res = await orig.apply(this, arguments);
                    setTimeout(applyLeaderDashboardOverride, 120);
                    setTimeout(applyLeaderDashboardOverride, 450);
                    return res;
                };
                window[fnName]._tlWrapped = true;
            }
        });
    };
    setTimeout(upgradeTeamLeaderProfileDashboard, 800);
    window.addEventListener('load', upgradeTeamLeaderProfileDashboard);

    // -------------------------------------------------------------------------
    // ✉️ 5. تغيير الإيميل + صلاحية اللقطة + الدخول الذكي + الإشعارات
    // -------------------------------------------------------------------------
    window.changeMyEmailAddress = async () => {
        const emailInp = document.getElementById('setupAgentEmailInput');
        const newEmail = String(emailInp?.value || '').trim().toLowerCase();
        if (!newEmail || !newEmail.includes('@')) return alert('يرجى كتابة البريد الإلكتروني الجديد بشكل صحيح.');

        const currentUser = auth.currentUser;
        if (!currentUser) return alert('يرجى تسجيل الدخول أولاً.');
        if (newEmail === String(currentUser.email || '').toLowerCase()) return alert('هذا هو بريدك الإلكتروني الحالي بالفعل!');

        const currentPass = prompt('🔒 لتأكيد تغيير بريدك الإلكتروني إلى (' + newEmail + ')، يرجى إدخال كلمة المرور الحالية:');
        if (!currentPass) return;

        if (window.showLoader) window.showLoader();
        try {
            const { signInWithEmailAndPassword, updateEmail, verifyBeforeUpdateEmail } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js");
            await signInWithEmailAndPassword(auth, currentUser.email, currentPass);
            let emailChangedNow = false;
            let updateErr = null;
            try {
                await updateEmail(auth.currentUser, newEmail);
                emailChangedNow = true;
            } catch (e1) {
                updateErr = e1;
            }
            if (!emailChangedNow) {
                // لا نكتب في سجل المستخدم إلا إذا تغير الإيميل فعلاً في نظام الدخول
                if (typeof verifyBeforeUpdateEmail === 'function') {
                    try {
                        await verifyBeforeUpdateEmail(auth.currentUser, newEmail);
                        alert('📧 تم إرسال رابط تأكيد إلى (' + newEmail + '). لن يتغير بريد الدخول إلا بعد الضغط على الرابط. لم يتم تغيير أي بيانات حتى الآن.');
                        return;
                    } catch (e2) { updateErr = e2; }
                }
                throw updateErr || new Error('تعذر تحديث بريد الدخول');
            }
            await updateDoc(doc(db, 'users', currentUser.uid), {
                email: newEmail,
                previousEmail: currentUser.email,
                emailUpdatedAt: serverTimestamp()
            });
            if (window.logSecretAudit) window.logSecretAudit('تغيير إيميل ✉️', `قام ${window.currentAgentName} بتغيير إيميله إلى ${newEmail}`);
            alert(`✅ تم تحديث بريدك الإلكتروني إلى (${newEmail}) بنجاح!`);
        } catch (err) {
            alert('❌ تعذر تغيير الإيميل: تأكد من كتابة كلمة المرور الحالية بشكل صحيح (' + err.message + ')');
        } finally {
            if (window.hideLoader) window.hideLoader();
        }
    };

    const unlockEmailFieldInProfileSettings = () => {
        const emailInp = document.getElementById('setupAgentEmailInput');
        if (!emailInp || emailInp.dataset.unlocked === '1') return;
        emailInp.dataset.unlocked = '1';
        emailInp.removeAttribute('readonly');
        emailInp.className = 'flex-1 border border-slate-300 dark:border-slate-600 p-2.5 rounded-xl outline-none focus:border-blue-500 bg-white dark:bg-slate-800 text-slate-800 dark:text-white text-xs eng-num font-bold';

        const parentDiv = emailInp.parentElement;
        if (parentDiv) {
            const label = parentDiv.querySelector('label');
            if (label) label.innerText = 'البريد الإلكتروني (يمكنك تعديله وتحديثه)';
            const wrap = document.createElement('div');
            wrap.className = 'flex items-center gap-2';
            emailInp.parentNode.insertBefore(wrap, emailInp);
            wrap.appendChild(emailInp);

            const btn = document.createElement('button');
            btn.type = 'button';
            btn.onclick = () => window.changeMyEmailAddress();
            btn.className = 'bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-2.5 rounded-xl text-[11px] font-black transition whitespace-nowrap shadow-sm';
            btn.innerHTML = '✉️ تحديث الإيميل';
            wrap.appendChild(btn);
        }
    };
    setTimeout(unlockEmailFieldInProfileSettings, 700);
    window.addEventListener('load', unlockEmailFieldInProfileSettings);

    window.adminChangeEmployeeEmail = async (uid, oldEmail, empName) => {
        if (window.currentUserRole !== 'admin') return alert('هذه الصلاحية لمدير النظام فقط.');
        const newEmail = prompt(`✉️ تعديل البريد الإلكتروني للموظف (${empName}):\n\nاكتب الإيميل الجديد:`, oldEmail || '');
        if (!newEmail || !newEmail.trim() || newEmail.trim().toLowerCase() === String(oldEmail || '').toLowerCase()) return;
        const cleanNew = newEmail.trim().toLowerCase();
        if (!cleanNew.includes('@')) return alert('يرجى كتابة إيميل صحيح!');

        try {
            await updateDoc(doc(db, 'users', uid), {
                email: cleanNew,
                previousEmail: oldEmail || '',
                emailUpdatedAt: serverTimestamp()
            });
            if (window.logSecretAudit) window.logSecretAudit('تعديل إيميل موظف ✉️', `قام المدير بتغيير إيميل ${empName} من ${oldEmail} إلى ${cleanNew}`);
            if (window.showToast) window.showToast(`✅ تم تحديث إيميل (${empName}) إلى ${cleanNew} بنجاح!`, 'success');
            if (window.renderUnifiedUserList) window.renderUnifiedUserList();
        } catch (e) {
            alert('حدث خطأ أثناء تحديث الإيميل: ' + e.message);
        }
    };

    window.hotDealAllowedRolesMap = window.hotDealAllowedRolesMap || {};
    const safeguardRolesRendering = () => {
        if (typeof window.renderRolesManagement === 'function' && !window.renderRolesManagement._safeWrapped) {
            const origRenderRoles = window.renderRolesManagement;
            window.renderRolesManagement = function() {
                try {
                    if (Array.isArray(window.customRolesStore)) {
                        window.customRolesStore = window.customRolesStore.filter(r => r && (r.name || r.roleName || r.permissions)).map(r => {
                            const rName = String(r.name || r.roleName || r.id || 'رتبة مخصصة');
                            if (r.canToggleHotDeal || (r.permissions && r.permissions.canToggleHotDeal)) {
                                window.hotDealAllowedRolesMap[rName] = true;
                                if (rName === window.currentUserRole && window.myPermissions) {
                                    window.myPermissions.canToggleHotDeal = true;
                                }
                            }
                            return { ...r, name: rName, roleName: rName };
                        });
                    }
                    const res = origRenderRoles.apply(this, arguments);
                    setTimeout(injectHotDealButtonsInRolesList, 100);
                    return res;
                } catch (err) {}
            };
            window.renderRolesManagement._safeWrapped = true;
            if (window.customRolesStore) window.renderRolesManagement();
        }
    };
    setTimeout(safeguardRolesRendering, 500);
    window.addEventListener('load', safeguardRolesRendering);

    window.toggleRoleHotDealPermissionDirect = async (roleName) => {
        if (window.currentUserRole !== 'admin' && !(window.myPermissions && window.myPermissions.canManageRoles)) return alert('لإدارة الرتب فقط');
        if (!window.hotDealAllowedRolesMap) window.hotDealAllowedRolesMap = {};
        const targetRole = (window.rolesStore || []).find(r => r && (r.name === roleName || r.id === roleName));
        if (!targetRole || !targetRole.id) { if (window.showToast) window.showToast('تعذر إيجاد الرتبة، لم يتم أي تغيير', 'error'); return; }
        const nextState = !(targetRole.perms && targetRole.perms.canToggleHotDeal);
        try {
            /* نفس الـ batch: ملف الرتبة ومرآة الصلاحيات، عشان المرآة ما تختلفش عن الرتبة */
            const _hdPerms = { ...(targetRole.perms || {}), canToggleHotDeal: nextState };
            const _hdBatch = writeBatch(db);
            _hdBatch.update(doc(db, 'roles', targetRole.id), { 'perms.canToggleHotDeal': nextState });
            if (typeof window.__roleMirrorWrite === 'function') window.__roleMirrorWrite(_hdBatch, targetRole.name, _hdPerms, null);
            await _hdBatch.commit();
            targetRole.perms = _hdPerms;
            window.hotDealAllowedRolesMap[roleName] = nextState;
            if (window.showToast) window.showToast(`تم ${nextState ? 'تفعيل' : 'إيقاف'} صلاحية لقطة اليوم لرتبة: ${roleName}`, 'success');
            injectHotDealButtonsInRolesList();
        } catch (e) { if (window.showToast) window.showToast('تعذر حفظ الصلاحية: ' + (e && e.message || ''), 'error'); }
    };

    function injectHotDealButtonsInRolesList() {
        const container = document.getElementById('rolesListContainer');
        if (!container) return;
        (window.rolesStore || []).forEach(r => { if (r && r.name) window.hotDealAllowedRolesMap[r.name] = !!(r.perms && r.perms.canToggleHotDeal); });
        Array.from(container.children).forEach(row => {
            const slot = row.querySelector('.role-hotdeal-slot');
            let roleName = row.dataset ? row.dataset.roleName : '';
            if (!slot || !roleName) {
                if (row.querySelector('.hot-deal-role-btn')) return;
                const titleEl = row.querySelector('span, strong, p, div');
                if (!titleEl) return;
                roleName = titleEl.innerText.replace(/[🛡️👑⚙️✏️🗑️]/g, '').trim().split('\n')[0].trim();
                if (!roleName) return;
                const isEnabledOld = !!(window.hotDealAllowedRolesMap && window.hotDealAllowedRolesMap[roleName]);
                const b = document.createElement('button');
                b.type = 'button';
                b.className = 'hot-deal-role-btn px-2 py-1 rounded-lg text-[10px] font-black transition border bg-slate-100 text-slate-500 border-slate-200';
                b.textContent = isEnabledOld ? 'لقطة: مفعلة' : 'تفعيل اللقطة';
                b.onclick = (e) => { e.stopPropagation(); window.toggleRoleHotDealPermissionDirect(roleName); };
                row.appendChild(b);
                return;
            }
            const on = !!(window.hotDealAllowedRolesMap && window.hotDealAllowedRolesMap[roleName]);
            slot.innerHTML = '';
            slot.style.cssText += ';display:flex;justify-content:space-between;align-items:center;gap:10px;';
            const txt = document.createElement('div');
            txt.style.cssText = 'text-align:right;min-width:0;';
            const t1 = document.createElement('p');
            t1.style.cssText = 'margin:0;color:#25303b;font-size:12px;font-weight:800;';
            t1.textContent = 'تمييز الوحدات كلقطة اليوم';
            const t2 = document.createElement('p');
            t2.style.cssText = 'margin:2px 0 0;color:#6b7280;font-size:10px;font-weight:700;';
            t2.textContent = on ? 'مفعّلة: هذه الرتبة تستطيع تمييز الوحدات المتاحة' : 'متوقفة: هذه الرتبة لا تستطيع تمييز الوحدات';
            txt.appendChild(t1); txt.appendChild(t2);
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'hot-deal-role-btn';
            btn.setAttribute('role', 'switch');
            btn.setAttribute('aria-checked', on ? 'true' : 'false');
            btn.setAttribute('aria-label', 'تمييز الوحدات كلقطة اليوم لرتبة ' + roleName);
            btn.style.cssText = 'position:relative;flex:none;width:42px;height:24px;border-radius:12px;border:1px solid #d3cfc6;cursor:pointer;padding:0;transition:background .15s;background:' + (on ? '#25303b' : '#e8e5df') + ';';
            const knob = document.createElement('span');
            knob.style.cssText = 'position:absolute;top:2px;width:18px;height:18px;border-radius:50%;background:#fff;box-shadow:0 1px 2px rgba(0,0,0,.25);transition:all .15s;' + (on ? 'right:2px;' : 'right:20px;');
            btn.appendChild(knob);
            btn.onclick = (e) => { e.stopPropagation(); window.toggleRoleHotDealPermissionDirect(roleName); };
            slot.appendChild(txt); slot.appendChild(btn);
        });
    }

    window.canUserManageHotDeals = () => {
        return window.currentUserRole === 'admin' ||
               !!(window.myPermissions && window.myPermissions.canToggleHotDeal) ||
               !!(window.hotDealAllowedRolesMap && window.hotDealAllowedRolesMap[window.currentUserRole]);
    };

    window.toggleHotDeal = async (id, currentState) => {
        if (!window.canUserManageHotDeals()) {
            return window.showToast ? window.showToast('عفواً، لا تملك صلاحية تمييز الوحدات كلقطة اليوم ⭐', 'error') : alert('عفواً، لا تملك صلاحية تمييز الوحدات كلقطة اليوم.');
        }
        try {
            await updateDoc(doc(db, 'properties', id), { isHotDeal: !currentState });
            const item = (window.dataStore || []).find(p => p.id === id);
            if (item) item.isHotDeal = !currentState;
            const unitCode = item ? item.code : '';
            if (window.addLog) window.addLog(`تم ${!currentState ? 'تمييز' : 'إلغاء تمييز'} الوحدة ${unitCode} كـ "لقطة"`);
            if (window.renderTable) window.renderTable();
            if (window.renderHotDeals) window.renderHotDeals();
        } catch (e) {}
    };

    window.renderHotDeals = () => {
        const container = document.getElementById('hotDealsContainer');
        const scrollArea = document.getElementById('hotDealsScroll');
        if (!container || !scrollArea || !window.dataStore) return;

        const hotProps = window.dataStore.filter(p => !p.isResaleOnly && p.isHotDeal && p.status === 'متاح');
        if (hotProps.length === 0) {
            container.classList.add('hidden');
            container.classList.remove('flex');
            return;
        }
        container.classList.remove('hidden');
        container.classList.add('flex');

        const canManage = window.canUserManageHotDeals();
        scrollArea.innerHTML = hotProps.map(p => `
            <div onclick="window.focusHotDeal(${window.escapeHtml(JSON.stringify(String(p.code ?? "")))}, ${window.escapeHtml(JSON.stringify(String(p.area ?? "")))})" class="relative group bg-gradient-to-br from-rose-50 to-white dark:from-slate-800 dark:to-slate-900 border border-rose-200 dark:border-slate-700 rounded-lg p-2 min-w-[130px] shrink-0 cursor-pointer hover:shadow-md hover:border-rose-400 transition-all">
                ${canManage ? `<button onclick="event.stopPropagation(); window.toggleHotDeal(${window.escapeHtml(JSON.stringify(String((p.id) ?? "")))}, true)" class="absolute top-1 left-1 text-slate-300 hover:text-red-500 transition text-[10px] bg-white dark:bg-slate-800 rounded-full w-4 h-4 flex items-center justify-center shadow-sm opacity-0 group-hover:opacity-100" title="إلغاء التمييز">✖</button>` : ''}
                <div class="flex justify-between items-center mb-1.5">
                    <span class="font-black text-rose-700 dark:text-rose-400 text-xs eng-num">${window.escapeHtml(p.code)}</span>
                    <span class="text-[8px] bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-500 px-1.5 py-0.5 rounded font-bold">${window.escapeHtml(p.area)}</span>
                </div>
                <div class="font-black text-slate-800 dark:text-white text-sm eng-num">${Number(p.price).toLocaleString('en-US')} ج</div>
            </div>
        `).join('');
    };

   // -------------------------------------------------------------------------
    // 🔔 6. نظام الـ 10 إشعارات الدوارة الأوتوماتيكي + تصحيح عداد الجرس (#notifBadge)
    // -------------------------------------------------------------------------
    // حفظ الإشعار في 10 خانات ثابتة فقط (slot_0 إلى slot_9) ليقوم باستبدال الأقدم أوتوماتيكياً للأبد بدون أن يتجاوز 10 إشعارات!
    window.addLog = async (m, target = 'all') => {
        try {
            const slotIdx = Math.floor(Date.now() / 1000) % 10;
            await setDoc(doc(db, 'notifications', `slot_${slotIdx}`), {
                message: m,
                target: target,
                actor: window.currentAgentName || 'النظام',
                actorRole: window.currentUserRole || '',
                createdAtIso: new Date().toISOString(),
                time: serverTimestamp()
            });
            let autoType = 'حركة بالنظام 📌';
            const s = String(m || '');
            if (s.includes('نظام') || s.includes('سداد') || s.includes('خصم')) autoType = 'أنظمة السداد 💳';
            else if (s.includes('سعر') || s.includes('أسعار')) autoType = 'تعديل أسعار 💰';
            else if (s.includes('بيع')) autoType = 'عملية بيع 💰';
            else if (s.includes('حجز')) autoType = 'عملية حجز 📝';
            else if (s.includes('إلغاء') || s.includes('كنسل') || s.includes('استرجاع')) autoType = 'إلغاء / استرجاع ❌';
            else if (s.includes('حذف') || s.includes('مسح') || s.includes('مهملات')) autoType = 'حذف بيانات 🗑️';
            else if (s.includes('تيم') || s.includes('فريق') || s.includes('رتب')) autoType = 'إدارة الفرق والرتب 👥';
            if (typeof window.logSecretAudit === 'function') {
                try { await window.logSecretAudit(autoType, s); } catch (_) {}
            }
        } catch (e) {}
    };

    // تصفير عداد الإشعارات وحفظ آخر إشعار تمت رؤيته عند فتح الجرس
    // ── إشعارات: قائمة مسطحة، قراءة تلقائية عند الفتح، واختفاء المقروء ─────────
    // مؤشر القراءة لكل مستخدم على حدة (uid) عشان الجهاز المشترك ماينقلش قراءة حساب لحساب تاني
    const NOTIF_READ_LS_KEY_BASE = 'aqari_notif_read_at';
    const notifCurrentUid = () => {
        try { return (auth && auth.currentUser && auth.currentUser.uid) ? String(auth.currentUser.uid) : ''; } catch (_) { return ''; }
    };
    const notifReadLsKey = (uid) => uid ? (NOTIF_READ_LS_KEY_BASE + ':' + uid) : NOTIF_READ_LS_KEY_BASE;
    window.__notifReadAt = 0;
    window.__notifReadUid = '';
    window.__notifReadLocalAbsent = true;

    // تحميل قيمة الجهاز للحساب الحالي. مفيش قيمة محلية للحساب ده = بنعتبرها غايبة وناخد قيمة السحابة زي ما هي.
    const loadNotifReadAtForUid = (uid) => {
        if (!uid) return false;
        if (window.__notifReadUid === uid) return false;
        let raw = null;
        try { raw = localStorage.getItem(notifReadLsKey(uid)); } catch (_) { raw = null; }
        window.__notifReadAt = (raw === null) ? 0 : (Number(raw) || 0);
        window.__notifReadLocalAbsent = (raw === null);
        window.__notifReadUid = uid;
        return true;
    };

    // القيمة السحابية بتيجي من مستند users/{uid} اللي auth.js مشترك فيه أصلاً — من غير قراءات إضافية
    window.__onNotifCloudRead = (cloudAt, uid) => {
        const u = uid ? String(uid) : notifCurrentUid();
        if (!u) return;
        let changed = loadNotifReadAtForUid(u);
        const at = Number(cloudAt) || 0;
        if (window.__notifReadLocalAbsent) {
            if (at !== Number(window.__notifReadAt || 0)) { window.__notifReadAt = at; changed = true; }
            window.__notifReadLocalAbsent = false;
            try { localStorage.setItem(notifReadLsKey(u), String(at)); } catch (_) {}
        } else if (at > Number(window.__notifReadAt || 0)) {
            window.__notifReadAt = at;
            try { localStorage.setItem(notifReadLsKey(u), String(at)); } catch (_) {}
            changed = true;
        }
        if (changed) { try { parseLegacyNotifList(); } catch (_) {} }
    };

    window.currentSmartNotifFilter = 'all';
    window.smartNotificationsStore = [];
    window._trueUnreadNotifCount = 0;

    const notifPanelOpen = () => {
        const p = document.getElementById('notifPanel');
        return !!(p && !p.classList.contains('hidden'));
    };

    const enforceTrueNotifBadge = () => {
        const badge = document.getElementById('notifBadge');
        if (!badge) return;
        if (notifPanelOpen() || window._trueUnreadNotifCount <= 0) {
            if (!badge.classList.contains('hidden')) badge.classList.add('hidden');
            if (badge.innerText !== '0') badge.innerText = '0';
        } else {
            const cleanCount = String(Math.min(window._trueUnreadNotifCount, 10));
            if (badge.innerText !== cleanCount) badge.innerText = cleanCount;
            badge.classList.remove('hidden');
        }
    };

    // لون النقطة حسب نوع الحركة
    const notifDotClass = (msg = '') => {
        const s = String(msg);
        if (s.includes('لقطة')) return 'bg-amber-500';
        if (s.includes('إلغاء') || s.includes('حذف') || s.includes('سلة المهملات') || s.includes('طرد')) return 'bg-rose-500';
        if (s.includes('بيع') || s.includes('حجز') || s.includes('نشر')) return 'bg-emerald-500';
        if (s.includes('سداد') || s.includes('نظام') || s.includes('قسط') || s.includes('سعر') || s.includes('أسعار')) return 'bg-amber-500';
        return 'bg-blue-600';
    };

    // سطور الرتب/الصلاحيات: مش بتظهر لغير الأدمن خالص
    const isRoleLine = (msg = '') => /رتبة|ترقية|صلاحي|الرتب/.test(String(msg));

    // أسماء العميل والسيلز وسبب الإلغاء: بتتشال لغير الأدمن، والحركة نفسها بتفضل
    const stripPrivateParts = (msg = '') => {
        let s = String(msg);
        // (العميل: فلان - السيلز: فلان) أو أي قوس فيه اسم عميل/سيلز
        s = s.replace(/\([^()]*(?:العميل|السيلز|الرسيل)\s*:[^()]*\)/g, ' ');
        // صيغة الفواصل: · العميل: ... · السيلز: ... · السبب: ...
        s = s.split(' · ').filter(part => !/^\s*(العميل|السيلز|الرسيل|السبب)\s*:/.test(part)).join(' · ');
        // آخر الجملة: . السبب: ...
        s = s.replace(/[.،]\s*السبب\s*:.*$/, '');
        return s.replace(/\s{2,}/g, ' ').trim();
    };

    // أول فاصل (نقطتين أو ·) بره الأقواس: اللي قبله عنوان الحركة الغامق واللي بعده باقي التفاصيل
    const splitNotifHead = (msg = '') => {
        const s = String(msg);
        let depth = 0;
        for (let i = 0; i < s.length; i++) {
            const ch = s[i];
            if (ch === '(' || ch === '（') depth++;
            else if (ch === ')' || ch === '）') depth = Math.max(0, depth - 1);
            else if (depth === 0 && (ch === ':' || ch === '·')) {
                if (i === 0) continue;
                return { head: s.slice(0, i).trim(), rest: s.slice(i).trim() };
            }
        }
        return { head: s, rest: '' };
    };

    const notifVisibleForMe = (item) => {
        const msg = String((item && item.message) || '');
        if (window.currentUserRole !== 'admin' && isRoleLine(msg)) return false;
        return true;
    };

    const notifIsUnread = (item) => {
        const readAt = Number(window.__notifReadAt || 0);
        if (!readAt) return true;
        if (!item || !item.ms) return true;
        return Number(item.ms) > readAt;
    };

    const notifDisplayText = (msg) => (window.currentUserRole === 'admin') ? String(msg) : stripPrivateParts(msg);

    window.renderSmartNotifications = () => {
        const container = document.getElementById('smartNotifList');
        if (!container) return;

        // طول ما البانل مفتوح بنعرض نفس السطور اللي اتفتحت (مش بنحسب غيرها من جديد)
        const openItems = Array.isArray(window.__notifOpenItems) ? window.__notifOpenItems : null;
        const rows = (openItems || (window.smartNotificationsStore || [])
            .filter(notifVisibleForMe)
            .filter(notifIsUnread))
            .filter(notifVisibleForMe);

        const countEl = document.getElementById('notifCountText');
        if (countEl) countEl.innerText = (openItems || rows.length === 0) ? 'مفيش جديد' : `${rows.length} حركة`;

        if (rows.length === 0) {
            container.innerHTML = `<div class="px-4 py-6 text-center text-slate-400 text-[11px] font-bold">مفيش إشعارات جديدة ✨</div>`;
            return;
        }

        const esc = (v) => window.escapeHtml ? window.escapeHtml(v) : String(v);
        container.innerHTML = rows.map(n => {
            const msg = notifDisplayText(n.message || '');
            const split = splitNotifHead(msg);
            const head = split.head;
            const rest = split.rest ? (split.rest.charAt(0) === '·' ? ' ' + split.rest : split.rest) : '';
            return `<div class="aq-notif-row" onclick="window.jumpToNotifUnit(${esc(JSON.stringify(String(n.message || '')))})">
                <span class="aq-notif-dot ${notifDotClass(n.message || '')}"></span>
                <span class="aq-notif-text"><b>${esc(head)}</b>${esc(rest)}</span>
                <span class="aq-notif-time eng-num">${esc(n.timeText || '')}</span>
            </div>`;
        }).join('');
    };

    window.toggleNotif = (event) => {
        if (event) event.stopPropagation();
        const p = document.getElementById('notifPanel');
        if (!p) return;
        if (p.classList.contains('hidden')) {
            window.__notifOpenItems = (window.smartNotificationsStore || [])
                .filter(notifVisibleForMe)
                .filter(notifIsUnread);
            window.renderSmartNotifications();
            p.classList.remove('hidden');
            window.markNotifsSeen();
        } else {
            p.classList.add('hidden');
            window.__notifOpenItems = null;
        }
    };

    // تعليم كل اللي ظاهر كمقروء: العداد بينزل لوحده، والقراءة بتتحفظ على الحساب
    window.markNotifsSeen = async () => {
        const uid = notifCurrentUid();
        if (uid) loadNotifReadAtForUid(uid);
        // المؤشر = أكبر وقت بين الإشعارات اللي اتشافت (مش ساعة الجهاز)
        const visible = (Array.isArray(window.smartNotificationsStore) ? window.smartNotificationsStore : []).filter(notifVisibleForMe);
        let maxMs = 0;
        visible.forEach((it) => { const ms = Number(it && it.ms) || 0; if (ms > maxMs) maxMs = ms; });
        const now = maxMs || Date.now();
        window.__notifReadAt = now;
        if (uid) { try { localStorage.setItem(notifReadLsKey(uid), String(now)); } catch (_) {} }
        window.__notifReadLocalAbsent = false;
        window._trueUnreadNotifCount = 0;
        enforceTrueNotifBadge();
        // العداد يتغير في نفس الفتحة، والسطور اللي اتفتحت تفضل ظاهرة
        const countEl = document.getElementById('notifCountText');
        if (countEl) countEl.textContent = 'مفيش جديد';
        if (!uid) return;
        try {
            await setDoc(doc(db, 'users', uid), { notifReadAt: now }, { merge: true });
        } catch (e) {
            try {
                if (typeof window.__aqariLog === 'function') window.__aqariLog('NOTIF_READAT_WRITE_FAILED', { step: 'notifications', uid: uid, msg: String((e && e.message) || e || ''), code: String((e && e.code) || '') });
            } catch (_) {}
        }
    };

    // مفيش getDoc هنا: auth.js بيبعت قيمة notifReadAt من نفس onSnapshot بتاع users/{uid}.
    // دي مجرد محاولة تطبيق القيمة لو الـ snapshot وصل قبل تحميل features.js.
    const applyNotifCloudReadAtIfReady = () => {
        if (typeof window.__notifCloudReadAt === 'undefined') return;
        window.__onNotifCloudRead(window.__notifCloudReadAt, window.__notifCloudReadAtUid || notifCurrentUid());
    };
    setTimeout(applyNotifCloudReadAtIfReady, 2500);
    window.addEventListener('load', () => setTimeout(applyNotifCloudReadAtIfReady, 3000));

    // قفل البانل بأي كليك/لمسة برّه
    document.addEventListener('click', (ev) => {
        const p = document.getElementById('notifPanel');
        if (!p || p.classList.contains('hidden')) return;
        const bell = document.getElementById('notifBellBtn');
        const t = ev.target;
        if (p.contains(t) || (bell && bell.contains(t))) return;
        p.classList.add('hidden');
        window.__notifOpenItems = null;
    }, true);

    const classifyNotification = (msg = '') => {
        const s = String(msg);
        if (s.includes('تم بيع') || s.includes('بيع')) return { cat: 'deals', dot: 'bg-emerald-500' };
        if (s.includes('حجز') && !s.includes('إلغاء')) return { cat: 'deals', dot: 'bg-emerald-500' };
        if (s.includes('لقطة')) return { cat: 'admin', dot: 'bg-amber-500' };
        if (s.includes('إلغاء') || s.includes('سلة المهملات') || s.includes('حذف')) return { cat: 'cancel', dot: 'bg-rose-500' };
        return { cat: 'admin', dot: 'bg-blue-600' };
    };

    window.jumpToNotifUnit = (msg = '') => {
        window.__notifOpenItems = null;
        const match = String(msg).match(/([0-9]+\([^\)]+\)[A-Za-z0-9]+|[A-Za-z][0-9]{2,5}|[0-9]{2,4}_[A-Za-z0-9]+)/);
        if (match && match[1]) {
            const searchBox = document.getElementById('searchBox');
            if (searchBox) {
                window.activeTab = 'الكل';
                searchBox.value = match[1];
                if (window.renderTable) window.renderTable();
                const p = document.getElementById('notifPanel');
                if (p) p.classList.add('hidden');
            }
        }
    };

    window.setSmartNotifFilter = (cat) => {
        window.currentSmartNotifFilter = cat || 'all';
        window.renderSmartNotifications();
    };

    const parseLegacyNotifList = () => {
        const __nrUid = notifCurrentUid();
        if (__nrUid) loadNotifReadAtForUid(__nrUid);
        let parsed = [];
        if (Array.isArray(window.__notifRaw) && window.__notifRaw.length) {
            parsed = window.__notifRaw.map(r => ({ id: r.id, message: r.msg, timeText: r.timeStr, ms: r.ms }));
        } else {
            const rawList = document.getElementById('notifList');
            if (!rawList) return;
            Array.from(rawList.children).forEach(el => {
                const textLines = String(el.innerText || '').split('\n').map(s => s.trim()).filter(Boolean);
                if (textLines.length > 0) {
                    const msg = textLines[0].replace(/^[🗑️📌🔔⚠️✅💰⏳🔄✨]+\s*/, '').trim();
                    const timeStr = textLines.length > 1 ? textLines[textLines.length - 1] : '';
                    if (msg) parsed.push({ message: msg, timeText: timeStr, ms: 0 });
                }
            });
        }

        // العنصر النائب اللي auth.js بيكتبه لما مفيش إشعارات مش إشعار حقيقي
        parsed = parsed.filter(it => it && it.message && !String(it.message).includes('لا توجد إشعارات'));

        if (parsed.length === 0) {
            window.smartNotificationsStore = [];
            window._trueUnreadNotifCount = 0;
            try { window.renderSmartNotifications(); } catch (_) {}
            try { enforceTrueNotifBadge(); } catch (_) {}
            return;
        }

        const firstMsg = parsed[0].message || '';
        if (window._lastTopNotifMsg && firstMsg && window._lastTopNotifMsg !== firstMsg) {
            if (firstMsg.includes('بيع') || firstMsg.includes('حجز') || firstMsg.includes('إلغاء')) {
                /* الإشعار بيسجّل طلب تحديث، والتحديث نفسه بيمشي على مسطرة الزمن تحت.
                   إشعار جوه النافذة ما بيضيعش: بيفضل معلّم لحد أول نافذة مسموحة. */
                window.__soldRefreshPending = true;
            }
        }
        window._lastTopNotifMsg = firstMsg;
        scheduleSoldRefreshFromNotif();

        window.smartNotificationsStore = parsed;
        window._trueUnreadNotifCount = parsed.filter(notifVisibleForMe).filter(notifIsUnread).length;
        window.renderSmartNotifications();
        enforceTrueNotifBadge();
    };

    /* تحديث المباع/المحجوز اللي بيجي من الإشعارات: طلب واحد كل 10 ثواني على الأكثر.
       ولو قراءة نفس البيانات خلصت داخل النافذة، منعملش قراءة سيرفر تانية — بنرسم اللي
       في الذاكرة. السبب: كل إشعار بيعة كان بيعمل استعلام سيرفر + رسمة كاملة في كل تاب
       مفتوح، فتلات تابات = ثلاث استعلامات وثلاث رسمات على كل إشعار. */
    const SOLD_REFRESH_MIN_GAP_MS = 10000;
    let soldRefreshTimer = null, soldRefreshLast = 0;
    function scheduleSoldRefreshFromNotif() {
        if (!window.__soldRefreshPending) return;
        if (soldRefreshTimer) return;
        const wait = Math.max(0, SOLD_REFRESH_MIN_GAP_MS - (Date.now() - soldRefreshLast));
        soldRefreshTimer = setTimeout(function () {
            soldRefreshTimer = null;
            if (!window.__soldRefreshPending) return;
            /* قراءة شغالة بالفعل: الطلب بيفضل معلّم ونأجّله نافذة كاملة بدل ما يتحسب
               على قراءة شغالة وممكن تكون بدأت قبل التحديث اللي جاب الطلب ده. */
            if (window._fetchingSoldOnce) {
                soldRefreshLast = Date.now();
                scheduleSoldRefreshFromNotif();
                return;
            }
            window.__soldRefreshPending = false;
            soldRefreshLast = Date.now();
            try {
                const fetchedAt = Number(window.__soldFetchAt || 0);
                if (fetchedAt && (Date.now() - fetchedAt) < SOLD_REFRESH_MIN_GAP_MS) {
                    if (typeof window.renderTable === 'function') window.renderTable();
                    if (typeof window.updateDashboardPulse === 'function') window.updateDashboardPulse();
                    return;
                }
                window.syncSoldAndBookedOnce(true);
            } catch (e) {}
        }, wait);
    }

    const setupNotifObservers = () => {
        /* مفيش MutationObserver على #notifList. القايمة بتتكتب من auth.js، فالتحليل بقى
           بيتنادى من مكان الكتابة نفسه (window.__aqariParseNotifList). الملاحظة القديمة كانت
           بتعمل سلسلة: كتابة innerHTML ← ملاحظة ← تحليل ← قراءة سيرفر + إعادة رسم، على كل
           لقطة إشعارات، في كل تاب مفتوح. */
        window.__aqariParseNotifList = parseLegacyNotifList;
        const rawList = document.getElementById('notifList');
        if (rawList && !rawList._parsedOnce) {
            rawList._parsedOnce = true;
            setTimeout(parseLegacyNotifList, 800);
        }
        const badge = document.getElementById('notifBadge');
        if (badge && !badge._obsAttached) {
            badge._obsAttached = true;
            const bObs = new MutationObserver(enforceTrueNotifBadge);
            bObs.observe(badge, { childList: true, characterData: true, subtree: true, attributes: true });
        }
    };
    setupNotifObservers();
    document.addEventListener('DOMContentLoaded', setupNotifObservers);
    window.addEventListener('load', setupNotifObservers);

    // -------------------------------------------------------------------------
    // 🔄 6. محرك الريسيل المتكامل (مع إخفاء اسم السيلز والمشتري عن غير أصحاب الصلاحية!)
    // -------------------------------------------------------------------------
    window.resaleActiveTab = 'الكل';
    window.resaleOnlyAvailable = false;

    window.buildCleanResaleCode = (areaStr, floorStr) => {
        const rawA = String(areaStr || '').trim();
        const a = (window.normalizeBuildingAreaName ? window.normalizeBuildingAreaName(rawA) : rawA) || 'عام';
        let f = String(floorStr || '').trim();
        if (!f || f === '-' || f === 'undefined') f = 'وحدة';
        return `${a} - ${f}`;
    };

    window.toggleResaleAddForm = () => {
        if (!window.myPermissions?.canAddResale && window.currentUserRole !== 'admin') {
            return alert('عفواً، ليس لديك صلاحية لإضافة وحدات ريسيل.');
        }
        const box = document.getElementById('adminResaleAdd');
        if (box) box.classList.toggle('hidden');
    };

    window.autoCalcResalePrice = (mode) => {
        const size = parseFloat(document.getElementById('rs')?.value) || 0;
        const totalInput = document.getElementById('rp');
        const unitInput = document.getElementById('r_up');
        if (size <= 0 || !totalInput || !unitInput) return;
        if (mode === 'unit') {
            const up = parseFloat(unitInput.value) || 0;
            if (up > 0) totalInput.value = Math.round(up * size);
        } else {
            const tot = parseFloat(totalInput.value) || 0;
            if (tot > 0) unitInput.value = Math.round(tot / size);
        }
    };

    window.toggleResaleAvailableFilter = () => {
        window.resaleOnlyAvailable = !window.resaleOnlyAvailable;
        const btn = document.getElementById('resaleAvailOnlyBtn');
        if (btn) {
            btn.className = window.resaleOnlyAvailable ? 'erp-filter-btn erp-filter-btn-active' : 'erp-filter-btn';
            btn.innerText = window.resaleOnlyAvailable ? 'المتاح فقط ✔️' : 'المتاح فقط';
        }
        window.renderResale();
    };

    window.filterResaleArea = (areaName) => {
        window.resaleActiveTab = areaName || 'الكل';
        window.renderResale();
    };

    window.prepareResaleUnitForDeal = async (resaleId) => {
        const rItem = (window.resaleStore || []).find(r => r.id === resaleId);
        if (!rItem) return null;

        const cleanCode = window.buildCleanResaleCode(rItem.area, rItem.officialFloor || rItem.floor);
        const mirrorPayload = {
            ...rItem,
            code: `${cleanCode} (ريسيل)`,
            isResale: true,
            isResaleObj: true,
            isResaleOnly: true,
            originalOwner: rItem.ownerName || ''
        };
        delete mirrorPayload.id;

        await setDoc(doc(db, 'properties', resaleId), mirrorPayload, { merge: true });

        if (!Array.isArray(window.dataStore)) window.dataStore = [];
        const idx = window.dataStore.findIndex(p => p.id === resaleId);
        if (idx !== -1) {
            window.dataStore[idx] = { ...window.dataStore[idx], id: resaleId, ...mirrorPayload };
        } else {
            window.dataStore.push({ id: resaleId, ...mirrorPayload });
        }
        window.activeResaleDealId = resaleId;
        return mirrorPayload;
    };

    window.handleResaleStatusTrigger = async (resaleId, newStatus, code) => {
        /* نفس السبب: تغيير حالة ريسيل مش صلاحية تعديل عادية */
        const _mp = window.myPermissions || {};
        const canSell = window.currentUserRole === 'admin' || (!!_mp.canSellResale && (!!_mp.canChangeStatus || !!_mp.canEditProp));
        if (!canSell) {
            const _msg = 'مش ضمن صلاحياتك تغيير حالة وحدات الريسيل (محتاج «بيع وحدات الريسيل»).';
            if (window.showToast) window.showToast(_msg, 'error'); else alert(_msg);
            window.renderResale && window.renderResale();
            return;
        }

        const rItem = (window.resaleStore || []).find(r => r.id === resaleId);
        if (!rItem) return;

        if (newStatus === 'تم الحجز') {
            await window.prepareResaleUnitForDeal(resaleId);
            window.openReservationFormModal(resaleId);
            return;
        }
        if (newStatus === 'تم البيع') {
            await window.prepareResaleUnitForDeal(resaleId);
            window.openStatusModal(resaleId, rItem.buyerName || '', rItem.buyerPhone || '', rItem.salesName || '');
            return;
        }
        if (newStatus === 'متاح' && (rItem.status === 'تم البيع' || rItem.status === 'تم الحجز')) {
            if (!confirm(`هل تريد إلغاء (${rItem.status}) لوحدة الريسيل ${code} وإعادتها إلى (متاح)؟`)) {
                window.renderResale();
                return;
            }
            { const _rs = (typeof window.saleResiduePayload === 'function') ? window.saleResiduePayload() : {}; delete _rs.date; delete _rs.month; await updateDoc(doc(db, 'resale', resaleId), { ..._rs, status: 'متاح', buyerName: '', buyerPhone: '', salesName: '' }); }
            try { await deleteDoc(doc(db, 'properties', resaleId)); } catch (_) {}
            if (window.soldAndBookedCache instanceof Map) window.soldAndBookedCache.delete(resaleId);
            saveSoldCacheToLocal();
            if (Array.isArray(window.dataStore)) window.dataStore = window.dataStore.filter(p => p.id !== resaleId);
            if (window.showToast) window.showToast(`✅ تم إعادة وحدة الريسيل ${code} إلى متاح!`, 'success');
            window.renderResale();
            return;
        }

        await updateDoc(doc(db, 'resale', resaleId), { status: newStatus });
        if (window.showToast) window.showToast('تم تحديث حالة وحدة الريسيل ✔️', 'success');
        window.renderResale();
    };

    window.openResaleEditPrice = async (resaleId, currentPrice, code) => {
        if (!window.myPermissions?.canEditPrice && window.currentUserRole !== 'admin') {
            return alert('عفواً، لا تملك صلاحية تعديل الأسعار.');
        }
        await window.prepareResaleUnitForDeal(resaleId);
        window.openEditPrice(resaleId, currentPrice, code);
    };

    const syncResaleAfterDealSave = async (propId) => {
        if (!propId) return;
        const updatedProp = (window.dataStore || []).find(p => p.id === propId);
        if (updatedProp && (updatedProp.status === 'تم البيع' || updatedProp.status === 'تم الحجز')) {
            if (!(window.soldAndBookedCache instanceof Map)) window.soldAndBookedCache = new Map();
            window.soldAndBookedCache.set(propId, { ...updatedProp });
            saveSoldCacheToLocal();
            if (typeof window.refreshTeamLeaderHeaderTarget === 'function') window.refreshTeamLeaderHeaderTarget();
        }

        const isResaleItem = (window.resaleStore || []).some(r => r.id === propId) || window.activeResaleDealId === propId;
        if (!isResaleItem) return;

        try {
            const pSnap = await getDoc(doc(db, 'properties', propId));
            if (pSnap.exists()) {
                const pData = pSnap.data();
                const cleanCode = window.buildCleanResaleCode(pData.area, pData.officialFloor || pData.floor);
                await updateDoc(doc(db, 'resale', propId), {
                    code: cleanCode,
                    status: pData.status || 'متاح',
                    price: pData.price || 0,
                    unitPrice: pData.unitPrice || 0,
                    maintenancePrice: pData.maintenancePrice || 0,
                    garagePrice: pData.garagePrice || 0,
                    paymentPlan: pData.paymentPlan || '',
                    buyerName: pData.buyerName || '',
                    buyerPhone: pData.buyerPhone || '',
                    salesName: pData.salesName || '',
                    teamName: pData.teamName || '',
                    dealTeamName: pData.dealTeamName || '',
                    statusDate: pData.statusDate || '',
                    statusDateTime: pData.statusDateTime || '',
                    statusTimestamp: pData.statusTimestamp || Date.now(),
                    commissionSource: pData.commissionSource || '',
                    salesComm: pData.salesComm || 0,
                    tlComm: pData.tlComm || 0
                });
                await updateDoc(doc(db, 'properties', propId), { isResaleOnly: true, isResale: true, isResaleObj: true, code: `${cleanCode} (ريسيل)` });
            }
            window.activeResaleDealId = null;
            if (window.renderResale) window.renderResale();
        } catch (err) {}
    };

    const wrapDealSaveFunctionsForResale = () => {
        ['saveReservationForm', 'saveNewSaleNow', 'savePriceByAdmin'].forEach(fnName => {
            if (typeof window[fnName] === 'function' && !window[fnName]._resaleSynced) {
                const origFn = window[fnName];
                window[fnName] = async function() {
                    const targetId = window.currentStatusPropId || window.currentAdminPriceId || document.getElementById('res_propId')?.value;
                    const res = await origFn.apply(this, arguments);
                    if (targetId && res !== false) await syncResaleAfterDealSave(targetId);
                    return res;
                };
                window[fnName]._resaleSynced = true;
            }
        });
    };
    setTimeout(wrapDealSaveFunctionsForResale, 700);

    window.renderResale = () => {
        const tbody = document.getElementById('resaleItemsList');
        if (!tbody) return;
        tbody.className = 'text-slate-800 dark:text-slate-200 text-[13px]';

        const showSoldBtn = document.getElementById('resaleShowSoldBtn');
        if (showSoldBtn) showSoldBtn.style.display = 'none';
        const availBtn = document.getElementById('resaleAvailOnlyBtn');
        if (availBtn) {
            availBtn.className = window.resaleOnlyAvailable ? 'erp-filter-btn erp-filter-btn-active' : 'erp-filter-btn';
            availBtn.innerText = window.resaleOnlyAvailable ? 'المتاح فقط ✔️' : 'المتاح فقط';
        }

        const list = Array.isArray(window.resaleStore) ? window.resaleStore : [];
        const term = (document.getElementById('resaleSearchBox')?.value || '').trim().toLowerCase();

        let availCount = 0, availValue = 0, soldOrBookedCount = 0;
        const areaCounts = new Map();

        list.forEach(item => {
            if (item && item.area && window.normalizeBuildingAreaName) {
                item.area = window.normalizeBuildingAreaName(item.area);
            }
            const st = item.status || 'متاح';
            const ar = item.area || 'غير محدد';
            areaCounts.set(ar, (areaCounts.get(ar) || 0) + 1);
            if (st === 'متاح') {
                availCount++;
                availValue += (Number(item.price) || 0);
            } else if (st === 'تم البيع' || st === 'تم الحجز') {
                soldOrBookedCount++;
            }
        });

        if (document.getElementById('resaleStatAvail')) document.getElementById('resaleStatAvail').innerText = availCount;
        if (document.getElementById('resaleStatValue')) document.getElementById('resaleStatValue').innerText = Math.round(availValue).toLocaleString('en-US') + ' ج';
        if (document.getElementById('resaleStatSold')) document.getElementById('resaleStatSold').innerText = soldOrBookedCount;

        const tabsEl = document.getElementById('resaleBuildingTabs');
        if (tabsEl) {
            let tabsHtml = `<button type="button" onclick="window.filterResaleArea('الكل')" class="px-3 py-1 rounded-lg font-black transition ${window.resaleActiveTab === 'الكل' ? 'bg-slate-900 text-white dark:bg-blue-600' : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700'}">الكل <span class="eng-num opacity-80">(${list.length})</span></button>`;
            Array.from(areaCounts.entries()).forEach(([ar, cnt]) => {
                const safeAr = ar;
                const active = window.resaleActiveTab === ar;
                tabsHtml += `<button type="button" onclick="window.filterResaleArea(${window.escapeHtml(JSON.stringify(String((ar) ?? "")))})" class="px-3 py-1 rounded-lg font-black transition ${active ? 'bg-slate-900 text-white dark:bg-blue-600' : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700'}">${window.escapeHtml(ar)} <span class="eng-num opacity-75">(${cnt})</span></button>`;
            });
            tabsEl.innerHTML = tabsHtml;
        }

        const filtered = list.filter(item => {
            const st = item.status || 'متاح';
            if (window.resaleOnlyAvailable && st !== 'متاح') return false;
            if (window.resaleActiveTab !== 'الكل' && item.area !== window.resaleActiveTab) return false;

            const displayCode = window.buildCleanResaleCode(item.area, item.officialFloor || item.floor);
            if (!term) return true;
            return (
                displayCode.toLowerCase().includes(term) ||
                String(item.area || '').toLowerCase().includes(term) ||
                String(item.officialFloor || item.floor || '').toLowerCase().includes(term) ||
                String(item.details || '').toLowerCase().includes(term) ||
                String(item.price || '').includes(term) ||
                String(item.size || '').includes(term)
            );
        });

        if (filtered.length === 0) {
            tbody.innerHTML = `<tr><td colspan="13" class="p-8 text-center text-slate-400 font-bold text-sm">لا توجد وحدات ريسيل مطابقة للبحث أو الفلتر الحالي.</td></tr>`;
            return;
        }

        const canSeeOwner = window.currentUserRole === 'admin' || window.myPermissions?.canAddResale || window.myPermissions?.canEditProp;
        /* القائمة ما تظهرش لو صاحبها مش قادر يغيّر الحالة فعلاً */
        const canChangeStatus = window.currentUserRole === 'admin' || (!!window.myPermissions?.canSellResale && (!!window.myPermissions?.canChangeStatus || !!window.myPermissions?.canEditProp));
        // 🔒 إخفاء اسم السيلز البائع واسم المشتري في الريسيل عن السيلز العاديين (يظهر فقط للمدير أو من يملك صلاحية رؤية تقارير المبيعات)
        const canSeeDealNames = window.currentUserRole === 'admin' || !!(window.myPermissions && window.myPermissions.canViewSalesReports);

        tbody.innerHTML = filtered.map(item => {
            const cleanDisplayCode = window.buildCleanResaleCode(item.area, item.officialFloor || item.floor);
            const safeCode = cleanDisplayCode;

            const displayStatus = item.status || 'متاح';
            let statusBadge = '';
            if (displayStatus.includes('متاح')) {
                statusBadge = `<span onclick="window.handleResaleStatusTrigger(${window.escapeHtml(JSON.stringify(String((item.id) ?? "")))}, 'تم البيع', ${window.escapeHtml(JSON.stringify(String((safeCode) ?? "")))})" class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11.5px] font-black bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300 border border-emerald-300 cursor-pointer hover:opacity-85 transition"><span class="w-2 h-2 rounded-full bg-emerald-500"></span>متاح</span>`;
            } else if (displayStatus === 'تم الحجز') {
                const resLabel = (canSeeDealNames && item.buyerName) ? `محجوز (${window.escapeHtml(item.buyerName)})` : 'محجوز';
                statusBadge = `<span onclick="window.handleResaleStatusTrigger(${window.escapeHtml(JSON.stringify(String((item.id) ?? "")))}, 'تم البيع', ${window.escapeHtml(JSON.stringify(String((safeCode) ?? "")))})" class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11.5px] font-black bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300 border border-amber-300 cursor-pointer hover:opacity-85 transition" title="اضغط لتأكيد البيع"><span class="w-2 h-2 rounded-full bg-amber-500"></span>${resLabel}</span>`;
            } else if (displayStatus === 'معلق') {
                statusBadge = `<span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11.5px] font-black bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border border-slate-300"><span class="w-2 h-2 rounded-full bg-slate-500"></span>معلق</span>`;
            } else {
                const soldLabel = (canSeeDealNames && item.salesName) ? `مباع (${window.escapeHtml(item.salesName)})` : 'مباع';
                statusBadge = `<span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11.5px] font-black bg-rose-100 text-rose-800 dark:bg-rose-950/70 dark:text-rose-300 border border-rose-300"><span class="w-2 h-2 rounded-full bg-rose-500"></span>${soldLabel}</span>`;
            }

            const rawUp = Number(item.unitPrice) || 0;
            const uPrice = rawUp >= 1000 ? rawUp : (Number(item.size) > 0 ? Math.round((Number(item.price) || 0) / Number(item.size)) : rawUp);
            let floorDisplay = `<span class="font-extrabold text-slate-800 dark:text-slate-100">${item.officialFloor || item.floor || '-'}</span>`;
            if (item.licenseFloor && item.licenseFloor !== item.officialFloor) {
                floorDisplay += ` <span class="text-[11px] text-slate-500">(${item.licenseFloor})</span>`;
            }

            let maintGarageText = '-';
            if (Number(item.maintenancePrice) > 0 || Number(item.garagePrice) > 0) {
                const parts = [];
                if (Number(item.maintenancePrice) > 0) parts.push(`صيانة: <b class="eng-num">${window.formatMoney(item.maintenancePrice)}</b>`);
                if (Number(item.garagePrice) > 0) parts.push(`جراج: <b class="eng-num">${window.formatMoney(item.garagePrice)}</b>`);
                maintGarageText = `<div class="flex items-center justify-center gap-1.5 text-[12px]">${parts.join(' <span class="text-slate-300">|</span> ')}</div>`;
            }

            let ownerAndNotes = '-';
            if (canSeeOwner && item.ownerName) {
                ownerAndNotes = `<span class="block text-[11.5px] font-black text-rose-700 dark:text-rose-400">👤 ${window.escapeHtml(item.ownerName)}</span>`;
                if (item.details) ownerAndNotes += `<span class="block text-[10.5px] text-slate-500 truncate max-w-[160px] mx-auto">${window.escapeHtml(item.details)}</span>`;
            } else if (item.details) {
                ownerAndNotes = `<span class="text-[11.5px] text-slate-600 dark:text-slate-300">${window.escapeHtml(item.details)}</span>`;
            }

            return `
                <tr class="erp-unit-row border-b border-slate-200 dark:border-slate-700/80 text-center text-[13px] font-bold transition align-middle">
                    <td class="py-2.5 px-2.5 font-black text-slate-900 dark:text-white whitespace-nowrap text-[13.5px]">🔄 ${cleanDisplayCode}</td>
                    <td class="py-2.5 px-2 whitespace-nowrap font-extrabold text-slate-700 dark:text-slate-300">${window.escapeHtml(item.area || '-')}</td>
                    <td class="py-2.5 px-2 whitespace-nowrap text-amber-700 dark:text-amber-400 font-extrabold text-[12px]">${window.escapeHtml(item.view || '-')}</td>
                    <td class="py-2.5 px-2 whitespace-nowrap text-slate-600 dark:text-slate-300 text-[12.5px]">${window.escapeHtml(item.finish || 'طوب أحمر')}</td>
                    <td class="py-2.5 px-2 whitespace-nowrap font-black text-slate-900 dark:text-white eng-num text-[13.5px]">${item.size || 0} <span class="text-[11px] text-slate-500">م²</span></td>
                    <td class="py-2.5 px-2 whitespace-nowrap">${floorDisplay}</td>
                    <td class="py-2.5 px-2 whitespace-nowrap text-[12px] text-slate-700 dark:text-slate-300">${window.escapeHtml(item.paymentPlan || 'كاش / تفاوض')}</td>
                    <td class="py-2.5 px-2 whitespace-nowrap font-black text-emerald-700 dark:text-emerald-400 eng-num text-[13.5px]">${window.formatMoney(uPrice)} ج</td>
                    <td class="py-2.5 px-2 whitespace-nowrap">
                        <span onclick="window.openCalc(${Number(item.price) || 0}, ${window.escapeHtml(JSON.stringify(String((safeCode) ?? "")))}, ${window.escapeHtml(JSON.stringify(String((item.area) ?? "")))}, ${Number(item.size) || 0})" class="font-black text-blue-800 dark:text-blue-400 cursor-pointer hover:underline eng-num text-[14px]" title="فتح حاسبة وعرض السعر">${window.formatMoney(item.price || 0)} ج</span>
                    </td>
                    <td class="py-2.5 px-2 whitespace-nowrap">${maintGarageText}</td>
                    <td class="py-2.5 px-2">${ownerAndNotes}</td>
                    <td class="py-2.5 px-2 whitespace-nowrap">${statusBadge}</td>
                    <td class="py-2 px-2 whitespace-nowrap">
                        <div class="inline-flex items-center justify-center gap-1.5">
                            ${canChangeStatus ? `
                            <select onchange="window.handleResaleStatusTrigger(${window.escapeHtml(JSON.stringify(String((item.id) ?? "")))}, this.value, ${window.escapeHtml(JSON.stringify(String((safeCode) ?? "")))})" class="border border-slate-300 dark:border-slate-600 rounded-lg text-[11.5px] py-1 px-2 h-7 font-black bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 outline-none cursor-pointer shadow-sm hover:border-blue-500 transition">
                                <option value="متاح" ${displayStatus === 'متاح' ? 'selected' : ''}>متاح</option>
                                <option value="معلق" ${displayStatus === 'معلق' ? 'selected' : ''}>معلق</option>
                                <option value="تم الحجز" ${displayStatus === 'تم الحجز' ? 'selected' : ''}>حجز</option>
                                <option value="تم البيع" ${displayStatus === 'تم البيع' ? 'selected' : ''}>بيع</option>
                            </select>` : ''}

                            <div class="inline-flex items-center gap-0.5 bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 h-7 rounded-lg border border-slate-200 dark:border-slate-700">
                                <button onclick="window.openCalc(${Number(item.price) || 0}, ${window.escapeHtml(JSON.stringify(String((safeCode) ?? "")))}, ${window.escapeHtml(JSON.stringify(String((item.area) ?? "")))}, ${Number(item.size) || 0})" title="إرسال عرض سعر للعميل" class="p-1 text-blue-600 hover:bg-white dark:hover:bg-slate-700 rounded transition text-[11px]">💬</button>
                                ${(window.currentUserRole === 'admin' || window.myPermissions?.canEditPrice) ? `<button onclick="window.openResaleEditPrice(${window.escapeHtml(JSON.stringify(String((item.id) ?? "")))}, ${Number(item.price) || 0}, ${window.escapeHtml(JSON.stringify(String((safeCode) ?? "")))})" title="تعديل سعر وصيانة ونظام سداد الريسيل" class="p-1 text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-700 rounded transition text-[11px]">✏️</button>` : ''}
                                ${(window.currentUserRole === 'admin' || window.myPermissions?.canDeleteResale) ? `<button onclick="window.deleteResale(${window.escapeHtml(JSON.stringify(String((item.id) ?? "")))})" title="حذف من الريسيل" class="p-1 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-900/40 rounded transition text-[11px]">🗑️</button>` : ''}
                            </div>
                        </div>
                    </td>
                </tr>
            `;
       }).join('');
    };

    // -------------------------------------------------------------------------
    // 🎯 7. نظام "تارجت فقط بدون عمولة" (تخليص سيلز لشقق مجلس الإدارة) في الحجز والبيع
    // -------------------------------------------------------------------------
    if (window.COMMISSION_RATES) {
        window.COMMISSION_RATES.target_only = { sales: 0, tl: 0 };
        window.COMMISSION_RATES.board = { sales: 0, tl: 0 };
    }

    const setupTargetOnlyAndBoardAgentOption = () => {
        // 1) إضافة خيار "🎯 تارجت فقط بدون عمولة" في قائمتي مصدر البيعة (الحجز والبيع)
        ['commissionSource', 'res_commissionSource'].forEach(selId => {
            const sel = document.getElementById(selId);
            if (sel && !sel.querySelector('option[value="target_only"]')) {
                const opt = document.createElement('option');
                opt.value = 'target_only';
                opt.innerText = '🎯 تارجت فقط بدون عمولة (تخليص سيلز / مجلس إدارة)';
                sel.appendChild(opt);
            }
        });

        // 2) تعديل سلوك علامة صح "تبع مجلس الإدارة" في شاشة البيع لتترك خانة السيلز مفتوحة لحساب التارجت
        const boardSaleChk = document.getElementById('isBoardDealSale');
        if (boardSaleChk && !boardSaleChk._targetOnlyBound) {
            boardSaleChk._targetOnlyBound = true;
            boardSaleChk.onchange = function() {
                const custWrap = document.getElementById('saleCustomerDataWrapper');
                const commWrap = document.getElementById('commissionSourceWrapper');
                const compWrap = document.getElementById('companySourceDetailsWrapper');
                const commSel = document.getElementById('commissionSource');
                const buyerInp = document.getElementById('buyerName');
                const salesInp = document.getElementById('salesName');

                // نترك خانة العميل والسيلز مفتوحة دائماً لتمكين اختيار السيلز المخلص
                if (custWrap) custWrap.style.display = 'block';
                if (this.checked) {
                    if (buyerInp && !buyerInp.value.trim()) buyerInp.value = 'مجلس الإدارة';
                    if (salesInp) {
                        if (salesInp.value.trim() === 'مجلس الإدارة') salesInp.value = '';
                        salesInp.placeholder = '🎯 اكتب اسم السيلز المخلص (ليأخذ التارجت بدون عمولة) أو اتركه فارغاً للمجلس';
                    }
                    if (commSel) {
                        commSel.value = 'target_only';
                        if (window.toggleBrokerFields) window.toggleBrokerFields('target_only');
                    }
                    if (commWrap) commWrap.style.display = 'block';
                    if (compWrap) compWrap.style.display = 'none';
                } else {
                    if (buyerInp && buyerInp.value.trim() === 'مجلس الإدارة') buyerInp.value = '';
                    if (salesInp) salesInp.placeholder = 'اسم السيلز الأساسي';
                    if (commSel && commSel.value === 'target_only') {
                        commSel.value = 'company';
                        if (window.toggleBrokerFields) window.toggleBrokerFields('company');
                    }
                }
                if (window.previewCommissions) window.previewCommissions();
            };
        }

        // 3) تعديل سلوك علامة صح "تبع مجلس الإدارة" في شاشة الحجز بنفس الطريقة
        const boardResChk = document.getElementById('isBoardDealRes');
        if (boardResChk && !boardResChk._targetOnlyBound) {
            boardResChk._targetOnlyBound = true;
            boardResChk.onchange = function() {
                const custWrap = document.getElementById('resCustomerDataWrapper');
                const commWrap = document.getElementById('resCommSourceWrapper');
                const compWrap = document.getElementById('resCompanySourceWrapper');
                const commSel = document.getElementById('res_commissionSource');
                const buyerInp = document.getElementById('res_c_name');
                const salesInp = document.getElementById('res_sales_name');

                if (custWrap) custWrap.style.display = 'block';
                if (this.checked) {
                    if (buyerInp && !buyerInp.value.trim()) buyerInp.value = 'مجلس الإدارة';
                    if (salesInp) {
                        if (salesInp.value.trim() === 'مجلس الإدارة') salesInp.value = '';
                        salesInp.placeholder = '🎯 اسم السيلز المخلص (تارجت فقط بدون عمولة) أو اتركه فارغاً';
                    }
                    if (commSel) {
                        commSel.value = 'target_only';
                        if (window.toggleResBrokerFields) window.toggleResBrokerFields('target_only');
                    }
                    if (commWrap) commWrap.style.display = 'block';
                    if (compWrap) compWrap.style.display = 'none';
                } else {
                    if (buyerInp && buyerInp.value.trim() === 'مجلس الإدارة') buyerInp.value = '';
                    if (salesInp) salesInp.placeholder = 'اسم السيلز الأساسي';
                    if (commSel && commSel.value === 'target_only') {
                        commSel.value = 'company';
                        if (window.toggleResBrokerFields) window.toggleResBrokerFields('company');
                    }
                }
            };
        }
    };

    // فتح الخانات تلقائياً عند فتح نافذة البيع لشقة محجوزة مسبقاً تبع مجلس الإدارة
    if (typeof window.openStatusModal === 'function' && !window.openStatusModal._targetOnlyWrapped) {
        const origOpenStatus = window.openStatusModal;
        window.openStatusModal = function(id, currentBuyer, currentPhone, currentSales) {
            setupTargetOnlyAndBoardAgentOption();
            const res = origOpenStatus.apply(this, arguments);
            const prop = (window.dataStore || []).find(p => p.id === id) || {};
            const isBoardOrTargetOnly = prop.commissionSource === 'board' || prop.commissionSource === 'target_only' || prop.buyerName === 'مجلس الإدارة';
            if (isBoardOrTargetOnly) {
                const custWrap = document.getElementById('saleCustomerDataWrapper');
                const commWrap = document.getElementById('commissionSourceWrapper');
                const commSel = document.getElementById('commissionSource');
                const buyerInp = document.getElementById('buyerName');
                const salesInp = document.getElementById('salesName');

                if (custWrap) custWrap.style.display = 'block';
                if (commWrap) commWrap.style.display = 'block';
                if (buyerInp && !buyerInp.value.trim()) buyerInp.value = prop.buyerName || 'مجلس الإدارة';
                if (salesInp) {
                    if (salesInp.value.trim() === 'مجلس الإدارة') salesInp.value = '';
                    salesInp.placeholder = '🎯 اكتب اسم السيلز المخلص (ليأخذ التارجت فقط بدون عمولة)';
                }
                if (commSel) {
                    commSel.value = 'target_only';
                    if (window.toggleBrokerFields) window.toggleBrokerFields('target_only');
                }
            }
            return res;
        };
        window.openStatusModal._targetOnlyWrapped = true;
    }

    // تمرير اسم السيلز المخلص عند حفظ الحجز أو البيع مع تصفير العمولة وحساب التارجت بالكامل
    ['saveNewSaleNow', 'saveReservationForm'].forEach(fnName => {
        if (typeof window[fnName] === 'function' && !window[fnName]._targetOnlySaveWrapped) {
            const origSave = window[fnName];
            window[fnName] = async function() {
                const isSale = fnName === 'saveNewSaleNow';
                const boardChk = document.getElementById(isSale ? 'isBoardDealSale' : 'isBoardDealRes');
                const salesInp = document.getElementById(isSale ? 'salesName' : 'res_sales_name');
                const buyerInp = document.getElementById(isSale ? 'buyerName' : 'res_c_name');
                const commSel = document.getElementById(isSale ? 'commissionSource' : 'res_commissionSource');

                const wasBoardChecked = !!(boardChk && boardChk.checked);
                const enteredSales = String(salesInp?.value || '').trim();

                // إذا كان معلماً على "مجلس الإدارة" وكتب اسم سيلز مخلص، نمرره كـ target_only ليأخذ التارجت وتكون العمولة 0
                if (wasBoardChecked && enteredSales && enteredSales !== 'مجلس الإدارة') {
                    boardChk.checked = false;
                    if (buyerInp && !buyerInp.value.trim()) buyerInp.value = 'مجلس الإدارة';
                    if (commSel) commSel.value = 'target_only';
                } else if (commSel && commSel.value === 'target_only') {
                    if (buyerInp && !buyerInp.value.trim()) buyerInp.value = 'مجلس الإدارة';
                }

                const result = await origSave.apply(this, arguments);
                if (result === false) return result;

                // تأكيد تصفير العمولة في الداتابيز والذاكرة إذا كان المصدر target_only
                const targetId = window.currentStatusPropId || document.getElementById('res_propId')?.value;
                if (targetId && commSel && commSel.value === 'target_only') {
                    try {
                        await updateDoc(doc(db, 'properties', targetId), {
                            commissionSource: 'target_only',
                            commissionSourceLabel: '🎯 تارجت فقط (بدون عمولة)',
                            salesComm: 0,
                            commission: 0,
                            salesCommission: 0,
                            agentCommission: 0,
                            comm: 0,
                            sComm: 0,
                            sales1Comm: 0,
                            sales2Comm: 0,
                            tlComm: 0,
                            tlCommission: 0,
                            teamCommission: 0
                        });
                        const pItem = (window.dataStore || []).find(p => p.id === targetId);
                        if (pItem) {
                            Object.assign(pItem, {
                                commissionSource: 'target_only',
                                commissionSourceLabel: '🎯 تارجت فقط (بدون عمولة)',
                                salesComm: 0, commission: 0, sales1Comm: 0, sales2Comm: 0, tlComm: 0
                            });
                        }
                        if (window.updateReportData) window.updateReportData();
                    } catch (_) {}
                }
                return result;
            };
            window[fnName]._targetOnlySaveWrapped = true;
        }
    });

    setupTargetOnlyAndBoardAgentOption();
    document.addEventListener('DOMContentLoaded', setupTargetOnlyAndBoardAgentOption);
    window.addEventListener('load', setupTargetOnlyAndBoardAgentOption);

    // -------------------------------------------------------------------------
    // 🔄 8. التحديث اللحظي الفوري عند كنسلة أي بيعة أو حجز (تختفي من التقرير الإداري وترجع متاحة في نفس الثانية!)
    // -------------------------------------------------------------------------
    const bindInstantCancellationSync = () => {
        if (typeof window.resetPropertyStatusFromReport === 'function' && !window.resetPropertyStatusFromReport._instantCancelWrapped) {
            const origResetFromReport = window.resetPropertyStatusFromReport;
            window.resetPropertyStatusFromReport = function(id, code, area, salesName, buyerName) {
                window._lastCancelTargetId = id;
                window._lastCancelTargetCode = code;
                return origResetFromReport.apply(this, arguments);
            };
            window.resetPropertyStatusFromReport._instantCancelWrapped = true;
        }

        if (typeof window.confirmCancelStatus === 'function' && !window.confirmCancelStatus._instantCancelWrapped) {
            const origConfirmCancel = window.confirmCancelStatus;
            window.confirmCancelStatus = async function() {
                // الهدف هو نفس الوحدة التي ستلغيها الدالة الأصلية فقط (currentCancelId)، ولا نكمل إلا لو الأصلية أتمّت الإلغاء فعلاً
                const targetId = window.currentCancelId || window.currentCancelPropId;
                const _reopenTo = window.currentCancelTargetStatus || '';
                const _reopenCode = window._lastCancelTargetCode || '';
                if (_reopenTo) {
                    const _rEl = document.getElementById('cancelReasonInput');
                    const _rv = _rEl ? _rEl.value.trim() : '';
                    if (!_rv) {
                        if (window.showToast) { window.showToast('اكتب سبب إرجاع الوحدة قبل التأكيد'); }
                        return;
                    }
                }
                const res = await origConfirmCancel.apply(this, arguments);
                const cancelCompleted = !!targetId && res === true && !window.currentCancelId;
                window.currentCancelPropId = null;

                if (cancelCompleted && _reopenTo) {
                    const _rEl2 = document.getElementById('cancelReasonInput');
                    const _rv2 = _rEl2 ? _rEl2.value.trim() : '';
                    if (window.logSecretAudit) {
                        window.logSecretAudit('إرجاع وحدة مباعة/محجوزة', 'الوحدة ' + (_reopenCode || targetId) + ': رجعت إلى «' + _reopenTo + '» — السبب: ' + _rv2);
                    }
                }

                if (cancelCompleted) {
                    // 1) مسح الشقة فوراً من كاش المباع والمحجوز ومن الـ localStorage
                    if (window.soldAndBookedCache instanceof Map) {
                        window.soldAndBookedCache.delete(targetId);
                        try {
                            localStorage.setItem('aqari_demo1e387::aqari_sold_booked_cache_v5', JSON.stringify(Array.from(window.soldAndBookedCache.values())));
                            localStorage.setItem('aqari_demo1e387::aqari_sold_booked_cache_ts_v5', String(Date.now()));
                        } catch (_) {}
                    }

                    // 2) تحويل حالتها في الذاكرة الحية إلى "متاح" وتصفير بيانات البيعة فوراً
                    if (Array.isArray(window.dataStore)) {
                        window.dataStore.forEach(p => {
                            if (p && (p.id === targetId)) {
                                p.status = 'متاح';
                                p.buyerName = '';
                                p.buyerPhone = '';
                                p.salesName = '';
                                p.agentName = '';
                                p.salesComm = 0;
                                p.commission = 0;
                                p.tlComm = 0;
                                p.commissionSource = '';
                                if (typeof window.saleResiduePayload === 'function') Object.assign(p, window.saleResiduePayload());
                            }
                        });
                    }

                    // 3) 🧹 مسح جميع الأقساط المرتبطة بالوحدة المكنسلة من جدول المالية (installments)
                    try {
                        await updateDoc(doc(db, 'properties', targetId), { installmentsSchedule: [], downPaymentReceived: 0 });
                        const instQ = query(collection(db, 'installments'), where('propId', '==', targetId));
                        const instSnap = await getDocs(instQ);
                        if (!instSnap.empty) {
                            const batch = writeBatch(db);
                            instSnap.forEach(d => batch.delete(doc(db, 'installments', d.id)));
                            await batch.commit();
                        }
                    } catch (_) {}
                }

                // 4) إعادة رسم جدول الوحدات والتقرير الإداري والإحصائيات في نفس اللحظة!
                if (cancelCompleted) {
                if (typeof window.renderTable === 'function') window.renderTable();
                if (typeof window.updateReportData === 'function') window.updateReportData();
                if (typeof window.updateDashboardPulse === 'function') window.updateDashboardPulse();
                }
                return res;
            };
            window.confirmCancelStatus._instantCancelWrapped = true;
        }

        // ⚖️ إصلاح حساب عمولة البيعة المشتركة عند تعديل سعر الوحدة من التقرير الإداري
        if (typeof window.savePriceByAdmin === 'function' && !window.savePriceByAdmin._sharedCommFixed) {
            const origSavePrice = window.savePriceByAdmin;
            window.savePriceByAdmin = async function() {
                const targetId = window.currentAdminPriceId;
                const res = await origSavePrice.apply(this, arguments);
                if (targetId) {
                    try {
                        const snap = await getDoc(doc(db, 'properties', targetId));
                        if (snap.exists()) {
                            const d = snap.data();
                            if (d.status === 'تم البيع' && d.commissionSource && window.COMMISSION_RATES && window.COMMISSION_RATES[d.commissionSource]) {
                                const price = Number(d.price) || 0;
                                const rateS = window.COMMISSION_RATES[d.commissionSource].sales || 0;
                                const rateTL = window.COMMISSION_RATES[d.commissionSource].tl || 0;
                                const totalSalesComm = Math.round((price / 1000000) * rateS);
                                const totalTLComm = Math.round((price / 1000000) * rateTL);
                                const cPct1 = d.sharedCommFirstPct !== undefined ? Number(d.sharedCommFirstPct) : (d.sharedFirstPct !== undefined ? Number(d.sharedFirstPct) : 100);
                                const names = String(d.salesName || '').split(/[\s]*[\+\/،,][\s]*|[\s]+و[\s]+/).map(n => n.trim()).filter(Boolean);
                                const s1 = names.length >= 2 ? Math.round(totalSalesComm * (cPct1 / 100)) : totalSalesComm;
                                const s2 = names.length >= 2 ? Math.round(totalSalesComm * ((100 - cPct1) / 100)) : 0;

                                const fixPayload = {
                                    salesComm: totalSalesComm,
                                    commission: totalSalesComm,
                                    sales1Comm: s1,
                                    sales2Comm: s2,
                                    tlComm: totalTLComm
                                };
                                await updateDoc(doc(db, 'properties', targetId), fixPayload);
                                const localItem = (window.dataStore || []).find(p => p.id === targetId);
                                if (localItem) Object.assign(localItem, fixPayload);
                                if (window.updateReportData) window.updateReportData();
                            }
                        }
                    } catch (_) {}
                }
                return res;
            };
            window.savePriceByAdmin._sharedCommFixed = true;
        }
    };
    setTimeout(bindInstantCancellationSync, 600);
    window.addEventListener('load', bindInstantCancellationSync);
})();
// =========================================================
// 📊 نظام رفع شيت إكسيل المبيعات والبيعات القديمة الذكي (دمج بدون تكرار + تقفيل الإنفنتوري + حساب العمولات والتواريخ)
// =========================================================
window.downloadSalesExcelTemplate = () => {
    if (typeof XLSX === 'undefined') return window.__aqLibNeeded('xlsx');
    const headers = [
        ['العمارة', 'كود الوحدة', 'اسم السيلز', 'السيلز المشترك (اختياري)', 'اسم العميل', 'موبايل العميل', 'السعر الإجمالي', 'المقدم المدفوع', 'تاريخ البيع', 'مصدر البيعة (شركة / دايركت / بروكر / تارجت فقط / مجلس إدارة)', 'اسم البروكر (إن وجد)', 'عمولة السيلز (اتركها فارغة للحساب التلقائي)', 'الحالة (تم البيع / تم الحجز)', 'المساحة', 'الدور', 'اسم الحملة الإعلانية / الكامبين (اختياري - بيعات الشركة فقط)']
    ];
    const sampleRows = [
        ['179ع', '101', 'أحمد محمد', '', 'محمد علي', '01000000000', 1850000, 925000, '2026-09-15', 'شركة', '', '', 'تم البيع', 135, 'الأول', ''],
        ['483ز', '202', 'ريم خالد + عمرو خالد', '', 'محمود حسن', '01100000000', 2352000, 1176000, '2026-10-05', 'دايركت', '', '', 'تم البيع', 147, 'الثاني', '']
    ];
    const ws = XLSX.utils.aoa_to_sheet([...headers, ...sampleRows]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'المبيعات');
    XLSX.writeFile(wb, 'تيمبلت_رفع_المبيعات_الذكي.xlsx');
};

window.importSalesExcelSmart = async (e) => {
    if (typeof XLSX === 'undefined') { window.__aqLibNeeded('xlsx'); if (e && e.target) e.target.value = ''; return; }
    if (window.currentUserRole !== 'admin' && !(window.myPermissions && (window.myPermissions.canAddProp || window.myPermissions.canEditProp))) {
        return alert('عفواً، هذه الصلاحية لمدير النظام فقط.');
    }
    const file = e?.target?.files?.[0];
    if (!file) return;

    if (window.showLoader) window.showLoader();

    const toEngDigits = (str) => String(str ?? '').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d));

    const normArabic = (str) => {
        return toEngDigits(str)
            .trim()
            .toLowerCase()
            .replace(/[أإآٱ]/g, 'ا')
            .replace(/ة/g, 'ه')
            .replace(/ى/g, 'ي')
            .replace(/ؤ/g, 'و')
            .replace(/ئ/g, 'ي')
            .replace(/[\u064B-\u065F\u0640]/g, '')
            .replace(/\s+/g, ' ');
    };

    const cleanAreaKey = (areaStr) => {
        const raw = typeof window.normalizeBuildingAreaName === 'function'
            ? window.normalizeBuildingAreaName(areaStr)
            : String(areaStr || '').trim();
        return normArabic(raw)
            .replace(/^(عماره|عمارة|مبني|مبنى|قطعه|قطعة|برج)\s*/g, '')
            .replace(/\s+/g, '');
    };

    const cleanCodeKey = (codeStr) => {
        return normArabic(codeStr)
            .replace(/^(شقه|شقة|وحده|وحدة|كود|رقم)\s*/g, '')
            .replace(/\s+/g, '');
    };

    const parseMoneySmart = (val) => {
        if (typeof val === 'number' && !isNaN(val)) return Math.round(val);
        let s = toEngDigits(String(val ?? '')).trim();
        if (!s) return 0;
        s = s.replace(/,/g, '');
        const dotParts = s.split('.');
        if (dotParts.length > 2) {
            s = dotParts.join('');
        } else if (dotParts.length === 2 && dotParts[1].length === 3) {
            s = dotParts[0] + dotParts[1];
        }
        const num = parseFloat(s.replace(/[^0-9.-]/g, ''));
        if (isNaN(num) || num <= 0) return 0;
        return num < 1000 ? Math.round(num * 1000000) : Math.round(num);
    };

    const parseSaleDateSmart = (rawVal, sheetFallbackStr = '') => {
        const now = new Date();
        const defaultDate = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

        const tryParseOne = (v) => {
            if (v === null || v === undefined || String(v).trim() === '') return null;
            if (typeof v === 'number' && v > 30000 && v < 70000) {
                const utcDays = Math.floor(v - 25569);
                const dt = new Date(utcDays * 86400 * 1000);
                const y = dt.getUTCFullYear();
                const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
                const d = String(dt.getUTCDate()).padStart(2, '0');
                const dateStr = `${y}-${m}-${d}`;
                return { dateStr, monthStr: `${y}-${m}`, timestamp: new Date(`${dateStr}T12:00:00`).getTime() };
            }
            let s = toEngDigits(String(v)).trim();
            if (/^\d{5}(\.\d+)?$/.test(s)) {
                const num = parseFloat(s);
                if (num > 30000 && num < 70000) {
                    const utcDays = Math.floor(num - 25569);
                    const dt = new Date(utcDays * 86400 * 1000);
                    const y = dt.getUTCFullYear();
                    const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
                    const d = String(dt.getUTCDate()).padStart(2, '0');
                    const dateStr = `${y}-${m}-${d}`;
                    return { dateStr, monthStr: `${y}-${m}`, timestamp: new Date(`${dateStr}T12:00:00`).getTime() };
                }
            }
            let m1 = s.match(/(\d{4})[\/\-\.](\d{1,2})[\/\-\.](\d{1,2})/);
            if (m1) {
                const y = m1[1];
                const m = String(m1[2]).padStart(2, '0');
                const d = String(m1[3]).padStart(2, '0');
                const dateStr = `${y}-${m}-${d}`;
                return { dateStr, monthStr: `${y}-${m}`, timestamp: new Date(`${dateStr}T12:00:00`).getTime() };
            }
            let m2 = s.match(/(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](\d{4})/);
            if (m2) {
                let p1 = parseInt(m2[1], 10);
                let p2 = parseInt(m2[2], 10);
                const y = m2[3];
                let day = p1, month = p2;
                if (p2 > 12 && p1 <= 12) { month = p1; day = p2; }
                const m = String(month).padStart(2, '0');
                const d = String(day).padStart(2, '0');
                const dateStr = `${y}-${m}-${d}`;
                return { dateStr, monthStr: `${y}-${m}`, timestamp: new Date(`${dateStr}T12:00:00`).getTime() };
            }
            let m3 = s.match(/^(\d{4})[\/\-\.](\d{1,2})$/);
            if (m3) {
                const y = m3[1];
                const m = String(m3[2]).padStart(2, '0');
                const dateStr = `${y}-${m}-01`;
                return { dateStr, monthStr: `${y}-${m}`, timestamp: new Date(`${dateStr}T12:00:00`).getTime() };
            }
            let m4 = s.match(/^(\d{1,2})[\/\-\.](\d{4})$/);
            if (m4) {
                const m = String(m4[1]).padStart(2, '0');
                const y = m4[2];
                const dateStr = `${y}-${m}-01`;
                return { dateStr, monthStr: `${y}-${m}`, timestamp: new Date(`${dateStr}T12:00:00`).getTime() };
            }
            const arMonths = {
                'يناير': '01', 'فبراير': '02', 'مارس': '03', 'ابريل': '04', 'أبريل': '04',
                'مايو': '05', 'يونيو': '06', 'يوليو': '07', 'اغسطس': '08', 'أغسطس': '08',
                'سبتمبر': '09', 'اكتوبر': '10', 'أكتوبر': '10', 'نوفمبر': '11', 'ديسمبر': '12'
            };
            const yearMatch = s.match(/20\d{2}/);
            const y = yearMatch ? yearMatch[0] : String(now.getFullYear());
            for (const [name, num] of Object.entries(arMonths)) {
                if (s.includes(name)) {
                    const dateStr = `${y}-${num}-01`;
                    return { dateStr, monthStr: `${y}-${num}`, timestamp: new Date(`${dateStr}T12:00:00`).getTime() };
                }
            }
            const shahrMatch = s.match(/شهر\s*(\d{1,2})/);
            if (shahrMatch && parseInt(shahrMatch[1], 10) >= 1 && parseInt(shahrMatch[1], 10) <= 12) {
                const m = String(shahrMatch[1]).padStart(2, '0');
                const dateStr = `${y}-${m}-01`;
                return { dateStr, monthStr: `${y}-${m}`, timestamp: new Date(`${dateStr}T12:00:00`).getTime() };
            }
            return null;
        };

        return tryParseOne(rawVal) || tryParseOne(sheetFallbackStr) || {
            dateStr: defaultDate,
            monthStr: defaultDate.slice(0, 7),
            timestamp: now.getTime()
        };
    };

    const matchRegisteredEmployee = (rawAgentName) => {
        const cleanRaw = String(rawAgentName || '').trim();
        if (!cleanRaw) return '';
        const normTarget = normArabic(cleanRaw);
        const users = Array.isArray(window.allUsersData) ? window.allUsersData : [];
        const exact = users.find(u => u && u.name && normArabic(u.name) === normTarget);
        if (exact) return exact.name.trim();
        const partial = users.find(u => u && u.name && (normArabic(u.name).includes(normTarget) || normTarget.includes(normArabic(u.name))));
        if (partial && normTarget.length >= 4) return partial.name.trim();
        return cleanRaw;
    };

    const reader = new FileReader();
    reader.onload = async (evt) => {
        try {
            const data = new Uint8Array(evt.target.result);
            const workbook = XLSX.read(data, { type: 'array' });
            const { collection, getDocs, doc, writeBatch, addDoc } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");

            // 1. جلب كافة الوحدات الحالية في قاعدة البيانات (متاح + معلق + محجوز + مباع) لمنع أي تكرار 100%
            const allSnap = await getDocs(collection(db, 'properties'));
            const dbPropsByKey = new Map();

            allSnap.forEach(d => {
                const p = { id: d.id, ...d.data() };
                if (p.status === 'محذوف' || p.isDeleted) return;
                const k = `${cleanAreaKey(p.area)}__${cleanCodeKey(p.code)}`;
                if (cleanAreaKey(p.area) && cleanCodeKey(p.code)) {
                    const existing = dbPropsByKey.get(k);
                    if (!existing || p.status === 'تم البيع' || p.status === 'تم الحجز') {
                        dbPropsByKey.set(k, p);
                    }
                }
            });

            const stagedOperations = new Map();
            const touchedMonths = new Set();
            const unknownCampaigns = new Set();

            workbook.SheetNames.forEach(sheetName => {
                const sheet = workbook.Sheets[sheetName];
                const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });
                if (!rows || rows.length < 2) return;

                let headerIdx = -1;
                const colMap = {
                    code: -1, area: -1, sales: -1, sales2: -1, buyer: -1, phone: -1,
                    price: -1, down: -1, date: -1, source: -1, broker: -1, brokerComm: -1,
                    salesComm: -1, tlComm: -1, team: -1, status: -1, size: -1, floor: -1,
                    unitPrice: -1, plan: -1, maint: -1, garage: -1, campaign: -1
                };

                for (let r = 0; r < Math.min(25, rows.length); r++) {
                    const rowArr = Array.from(rows[r] || [], cell => normArabic(cell));
                    const nonEmpty = rowArr.filter(Boolean).length;
                    if (nonEmpty < 2) continue;

                    const hasCodeOrUnit = rowArr.some(h => h.includes('كود') || h.includes('وحد') || h.includes('شقه') || h.includes('شقة') || h.includes('رقم'));
                    const hasSalesOrBuyerOrPrice = rowArr.some(h => h.includes('سيلز') || h.includes('بائع') || h.includes('موظف') || h.includes('عميل') || h.includes('مشتري') || h.includes('سعر') || h.includes('اجمالي') || h.includes('تاريخ'));

                    if (hasCodeOrUnit && hasSalesOrBuyerOrPrice) {
                        headerIdx = r;
                        rowArr.forEach((h, cIdx) => {
                            if (!h) return;
                            if (colMap.code === -1 && (h === 'كود' || h === 'الكود' || h.includes('كود الوحد') || h.includes('رقم الوحد') || h.includes('رقم الشق') || h === 'الوحدة' || h === 'الوحده' || h === 'شقه')) colMap.code = cIdx;
                            else if (colMap.area === -1 && (h.includes('عمار') || h.includes('مبن') || h.includes('منطق') || h.includes('مشروع') || h.includes('برج') || h.includes('قطعه'))) colMap.area = cIdx;
                            else if (colMap.sales2 === -1 && (h.includes('مشترك') || h.includes('سيلز 2') || h.includes('سيلز ثاني') || h.includes('ثاني'))) colMap.sales2 = cIdx;
                            else if (colMap.sales === -1 && (h.includes('سيلز') || h.includes('بائع') || h.includes('مسئول') || h.includes('مسؤول') || h.includes('موظف') || h.includes('بياع'))) colMap.sales = cIdx;
                            else if (colMap.buyer === -1 && (h.includes('عميل') || h.includes('مشتري') || h.includes('متعاقد') || h.includes('حاجز')) && !h.includes('موبايل') && !h.includes('تليفون') && !h.includes('هاتف')) colMap.buyer = cIdx;
                            else if (colMap.phone === -1 && (h.includes('موبايل') || h.includes('تليفون') || h.includes('هاتف') || h.includes('رقمه'))) colMap.phone = cIdx;
                            else if (colMap.salesComm === -1 && (h.includes('عموله السيلز') || h.includes('عمولة السيلز') || h.includes('كوميشن') || h === 'العموله' || h === 'العمولة' || h === 'عموله')) colMap.salesComm = cIdx;
                            else if (colMap.tlComm === -1 && (h.includes('عموله الليدر') || h.includes('عمولة الليدر') || h.includes('عموله التيم'))) colMap.tlComm = cIdx;
                            else if (colMap.brokerComm === -1 && h.includes('عموله') && h.includes('بروكر')) colMap.brokerComm = cIdx;
                            else if (colMap.broker === -1 && (h.includes('اسم البروكر') || h.includes('شركه البروكر') || h === 'البروكر' || h === 'الوسيط')) colMap.broker = cIdx;
                            else if (colMap.source === -1 && (h.includes('مصدر') || h.includes('سورس') || h.includes('نوع البيع'))) colMap.source = cIdx;
                            else if (colMap.campaign === -1 && (h.includes('كامبين') || h.includes('حمله') || h.includes('campaign'))) colMap.campaign = cIdx;
                            else if (colMap.team === -1 && (h.includes('تيم') || h.includes('فريق'))) colMap.team = cIdx;
                            else if (colMap.date === -1 && (h.includes('تاريخ') || h === 'الشهر' || h === 'شهر البيع' || h.includes('وقت'))) colMap.date = cIdx;
                            else if (colMap.down === -1 && (h.includes('مقدم') || h.includes('مدفوع') || h.includes('جديه') || h.includes('عربون'))) colMap.down = cIdx;
                            else if (colMap.unitPrice === -1 && h.includes('سعر المتر')) colMap.unitPrice = cIdx;
                            else if (colMap.price === -1 && (h.includes('اجمالي') || h.includes('سعر البيع') || h.includes('قيمه') || h === 'السعر' || h === 'سعر الوحدة' || h === 'سعر الوحده')) colMap.price = cIdx;
                            else if (colMap.status === -1 && h.includes('حال')) colMap.status = cIdx;
                            else if (colMap.size === -1 && h.includes('مساح')) colMap.size = cIdx;
                            else if (colMap.floor === -1 && h.includes('دور') && !h.includes('رخص')) colMap.floor = cIdx;
                            else if (colMap.plan === -1 && (h.includes('سداد') || h.includes('طريقه الدفع'))) colMap.plan = cIdx;
                            else if (colMap.maint === -1 && h.includes('صيان')) colMap.maint = cIdx;
                            else if (colMap.garage === -1 && h.includes('جراج')) colMap.garage = cIdx;
                        });
                        break;
                    }
                }

                if (headerIdx === -1) return;

                for (let r = headerIdx + 1; r < rows.length; r++) {
                    const row = rows[r];
                    if (!row || row.length === 0) continue;

                    let rawCode = colMap.code !== -1 ? String(row[colMap.code] ?? '').trim() : '';
                    let rawArea = colMap.area !== -1 ? String(row[colMap.area] ?? '').trim() : '';

                    if (!rawArea && rawCode && /[\-\/]/.test(rawCode)) {
                        const parts = rawCode.split(/[\-\/]/).map(s => s.trim()).filter(Boolean);
                        if (parts.length >= 2) {
                            rawArea = parts[0];
                            rawCode = parts.slice(1).join(' - ');
                        }
                    }
                    if (!rawArea && /\d/.test(sheetName) && !sheetName.includes('شهر') && !sheetName.includes('Sheet')) {
                        rawArea = sheetName.trim();
                    }

                    if (!rawCode && !rawArea) continue;
                    const normCodeCheck = normArabic(rawCode);
                    if (normCodeCheck.includes('اجمالي') || normCodeCheck.includes('مجموع') || normCodeCheck === 'كود') continue;

                    let targetStatus = 'تم البيع';
                    if (colMap.status !== -1) {
                        const stRaw = normArabic(row[colMap.status]);
                        if (stRaw) {
                            if (stRaw.includes('غير متاح') || stRaw.includes('معلق') || stRaw.includes('شريك') || stRaw === 'متاح' || stRaw.includes('متاح للبيع')) {
                                continue;
                            }
                            if (stRaw.includes('حجز') || stRaw.includes('محجوز')) {
                                targetStatus = 'تم الحجز';
                            } else if (stRaw.includes('بيع') || stRaw.includes('مباع') || stRaw.includes('تعاقد')) {
                                targetStatus = 'تم البيع';
                            }
                        }
                    }

                    const normalizedArea = typeof window.normalizeBuildingAreaName === 'function'
                        ? window.normalizeBuildingAreaName(rawArea || 'عام')
                        : (rawArea || 'عام').trim();
                    const finalCode = rawCode || '-';
                    const matchKey = `${cleanAreaKey(normalizedArea)}__${cleanCodeKey(finalCode)}`;

                    const existingStaged = stagedOperations.get(matchKey);
                    const existingDb = existingStaged ? existingStaged.data : dbPropsByKey.get(matchKey);

                    let rawSales1 = colMap.sales !== -1 ? String(row[colMap.sales] ?? '').trim() : '';
                    let rawSales2 = colMap.sales2 !== -1 ? String(row[colMap.sales2] ?? '').trim() : '';

                    if (!rawSales1 && existingDb && existingDb.salesName) {
                        rawSales1 = existingDb.salesName;
                    }

                    let parsedAgents = [];
                    if (rawSales1) {
                        parsedAgents = rawSales1.split(/[\s]*[\+\/،,&][\s]*|[\s]+و[\s]+/).map(n => matchRegisteredEmployee(n)).filter(Boolean);
                    }
                    if (rawSales2) {
                        const secondMatched = matchRegisteredEmployee(rawSales2);
                        if (secondMatched && !parsedAgents.includes(secondMatched)) parsedAgents.push(secondMatched);
                    }

                    const primarySales = parsedAgents[0] || 'غير محدد';
                    const secondSales = parsedAgents[1] || '';
                    const fullSalesName = (primarySales && secondSales) ? `${primarySales} + ${secondSales}` : primarySales;

                    const buyerName = (colMap.buyer !== -1 && String(row[colMap.buyer] ?? '').trim())
                        ? String(row[colMap.buyer]).trim()
                        : ((existingDb && existingDb.buyerName) ? existingDb.buyerName : 'عميل تعاقد');
                    const buyerPhone = (colMap.phone !== -1 && String(row[colMap.phone] ?? '').trim())
                        ? toEngDigits(String(row[colMap.phone]).trim())
                        : ((existingDb && existingDb.buyerPhone) ? existingDb.buyerPhone : '-');

                    const rawDateVal = colMap.date !== -1 ? row[colMap.date] : ((existingDb && (existingDb.statusDate || existingDb.saleDate || existingDb.date)) || '');
                    const parsedDate = parseSaleDateSmart(rawDateVal, sheetName);
                    touchedMonths.add(parsedDate.monthStr);

                    const sizeVal = colMap.size !== -1 && parseFloat(toEngDigits(row[colMap.size])) > 0
                        ? parseFloat(toEngDigits(row[colMap.size]))
                        : (existingDb ? (Number(existingDb.size) || 0) : 0);
                    const unitPriceVal = colMap.unitPrice !== -1 ? parseMoneySmart(row[colMap.unitPrice]) : (existingDb ? (Number(existingDb.unitPrice) || 0) : 0);
                    let totalPrice = colMap.price !== -1 ? parseMoneySmart(row[colMap.price]) : 0;
                    if (totalPrice <= 0 && existingDb) {
                        totalPrice = Number(existingDb.priceAtSale) || Number(existingDb.price) || 0;
                    }
                    if (totalPrice <= 0 && sizeVal > 0 && unitPriceVal > 0) {
                        totalPrice = Math.round(sizeVal * unitPriceVal);
                    }

                    const downPaymentVal = colMap.down !== -1 ? parseMoneySmart(row[colMap.down]) : (existingDb ? (Number(existingDb.downPaymentReceived) || 0) : 0);

                    const explicitTeam = colMap.team !== -1 ? String(row[colMap.team] ?? '').trim() : '';
                    const team1Snap = typeof window.resolveAgentTeamSnapshot === 'function'
                        ? window.resolveAgentTeamSnapshot(primarySales)
                        : { teamId: '', teamName: 'بدون تيم' };
                    const team2Snap = (secondSales && typeof window.resolveAgentTeamSnapshot === 'function')
                        ? window.resolveAgentTeamSnapshot(secondSales)
                        : { teamId: '', teamName: '' };

                    const finalTeamName = explicitTeam || (team1Snap.teamName !== 'بدون تيم' ? team1Snap.teamName : ((existingDb && existingDb.dealTeamName) || 'بدون تيم'));
                    const finalTeamId = team1Snap.teamId || ((existingDb && existingDb.dealTeamId) || '');

                    const rawSourceStr = colMap.source !== -1 ? normArabic(row[colMap.source]) : '';
                    const brokerName = colMap.broker !== -1 ? String(row[colMap.broker] ?? '').trim() : ((existingDb && existingDb.brokerName) || '');
                    const brokerComm = colMap.brokerComm !== -1 ? parseMoneySmart(row[colMap.brokerComm]) : ((existingDb && Number(existingDb.brokerCommission)) || 0);

                    let commSource = (existingDb && existingDb.commissionSource) || 'company';
                    if (rawSourceStr.includes('دايركت') || rawSourceStr.includes('شخصي') || rawSourceStr.includes('personal')) {
                        commSource = 'personal';
                    } else if (rawSourceStr.includes('بروكر') || rawSourceStr.includes('غير مباشر') || rawSourceStr.includes('وسيط') || brokerName) {
                        commSource = 'indirect';
                    } else if (rawSourceStr.includes('تارجت فقط') || rawSourceStr.includes('بدون عموله')) {
                        commSource = 'target_only';
                    } else if (rawSourceStr.includes('مجلس')) {
                        commSource = 'board';
                    } else if (rawSourceStr.includes('شركه') || rawSourceStr.includes('مباشر')) {
                        commSource = 'company';
                    }

                    const rawCampaign = colMap.campaign !== -1 ? String(row[colMap.campaign] ?? '').trim() : '';
                    let finalCampaign = '';
                    if (rawCampaign && commSource === 'company') {
                        const knownCampaigns = Array.isArray(window.savedCampaignsStore) ? window.savedCampaignsStore : [];
                        const normRaw = normArabic(rawCampaign);
                        const matched = knownCampaigns.find(c => c && normArabic(c) === normRaw);
                        if (matched) {
                            finalCampaign = matched.trim();
                        } else {
                            finalCampaign = rawCampaign;
                            unknownCampaigns.add(rawCampaign);
                        }
                    }

                    const rates = (window.COMMISSION_RATES && window.COMMISSION_RATES[commSource])
                        ? window.COMMISSION_RATES[commSource]
                        : (commSource === 'board' || commSource === 'target_only' ? { sales: 0, tl: 0 } : { sales: 8000, tl: 4000 });

                    const commLabels = {
                        company: 'مباشر (شركة)',
                        personal: 'دايركت شخصي',
                        indirect: 'غير مباشر (بروكر)',
                        target_only: '🎯 تارجت فقط (بدون عمولة)',
                        board: 'مجلس الإدارة (بدون عمولة)'
                    };

                    const millions = totalPrice / 1000000;
                    const explicitSalesComm = colMap.salesComm !== -1 ? parseMoneySmart(row[colMap.salesComm]) : 0;
                    const explicitTLComm = colMap.tlComm !== -1 ? parseMoneySmart(row[colMap.tlComm]) : 0;

                    const finalSalesComm = explicitSalesComm > 0 ? explicitSalesComm : Math.round(millions * rates.sales);
                    const finalTLComm = explicitTLComm > 0 ? explicitTLComm : Math.round(millions * rates.tl);

                    const isShared = Boolean(secondSales);
                    const sharedTargetPct = isShared ? 50 : 100;
                    const sharedCommPct = isShared ? 50 : 100;
                    const sales1CommAmt = isShared ? Math.round(finalSalesComm * 0.5) : finalSalesComm;
                    const sales2CommAmt = isShared ? Math.round(finalSalesComm * 0.5) : 0;

                    const saleFields = {
                        code: (existingDb && existingDb.code) ? existingDb.code : finalCode,
                        area: normalizedArea,
                        status: targetStatus,
                        buyerName: buyerName,
                        buyerPhone: buyerPhone,
                        salesName: fullSalesName,
                        agentName: fullSalesName,
                        teamName: finalTeamName,
                        dealTeamId: finalTeamId,
                        dealTeamName: finalTeamName,
                        secondDealTeamId: team2Snap.teamId || '',
                        secondDealTeamName: team2Snap.teamName || '',
                        commissionSource: commSource,
                        commissionSourceLabel: commLabels[commSource] || 'مباشر (شركة)',
                        sharedFirstPct: sharedTargetPct,
                        sharedCommFirstPct: sharedCommPct,
                        sales1Comm: sales1CommAmt,
                        sales2Comm: sales2CommAmt,
                        statusDate: parsedDate.dateStr,
                        date: parsedDate.dateStr,
                        saleDate: parsedDate.dateStr,
                        statusMonth: parsedDate.monthStr,
                        month: parsedDate.monthStr,
                        saleMonth: parsedDate.monthStr,
                        statusTimestamp: parsedDate.timestamp,
                        priceAtSale: totalPrice,
                        downPaymentReceived: downPaymentVal,
                        salesComm: finalSalesComm,
                        commission: finalSalesComm,
                        salesCommission: finalSalesComm,
                        agentCommission: finalSalesComm,
                        comm: finalSalesComm,
                        sComm: finalSalesComm,
                        tlComm: finalTLComm,
                        tlCommission: finalTLComm,
                        teamCommission: finalTLComm,
                        brokerName: brokerName,
                        brokerCommission: brokerComm,
                        companyCampaignName: finalCampaign
                    };

                    if (totalPrice > 0 && (!existingDb || !Number(existingDb.price))) {
                        saleFields.price = totalPrice;
                    }
                    if (sizeVal > 0) saleFields.size = sizeVal;
                    if (unitPriceVal > 0) saleFields.unitPrice = unitPriceVal;
                    if (colMap.floor !== -1 && String(row[colMap.floor] ?? '').trim()) saleFields.floor = String(row[colMap.floor]).trim();
                    if (colMap.plan !== -1 && String(row[colMap.plan] ?? '').trim()) saleFields.paymentPlan = String(row[colMap.plan]).trim();
                    if (colMap.maint !== -1 && parseMoneySmart(row[colMap.maint]) > 0) saleFields.maintenancePrice = parseMoneySmart(row[colMap.maint]);
                    if (colMap.garage !== -1 && parseMoneySmart(row[colMap.garage]) > 0) saleFields.garagePrice = parseMoneySmart(row[colMap.garage]);

                    if (existingDb && existingDb.id) {
                        stagedOperations.set(matchKey, {
                            type: 'update',
                            docId: existingDb.id,
                            wasStatus: existingStaged ? existingStaged.wasStatus : existingDb.status,
                            before: existingStaged ? existingStaged.before : { ...existingDb },
                            data: { ...existingDb, ...saleFields }
                        });
                    } else {
                        const newAutoId = 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 12);
                        const newDocRef = doc(db, 'properties', newAutoId);
                        stagedOperations.set(matchKey, {
                            type: 'create',
                            docId: newDocRef.id,
                            ref: newDocRef,
                            wasStatus: 'غير مسجلة',
                            before: existingStaged ? existingStaged.before : null,
                            data: {
                                id: newDocRef.id,
                                size: sizeVal || 0,
                                floor: (colMap.floor !== -1 && String(row[colMap.floor] ?? '').trim()) || '-',
                                licenseFloor: '',
                                view: '-',
                                finishType: 'طوب أحمر',
                                paymentPlan: (colMap.plan !== -1 && String(row[colMap.plan] ?? '').trim()) || '-',
                                maintenancePrice: colMap.maint !== -1 ? parseMoneySmart(row[colMap.maint]) : 0,
                                garagePrice: colMap.garage !== -1 ? parseMoneySmart(row[colMap.garage]) : 0,
                                unitPrice: unitPriceVal || (sizeVal > 0 ? Math.round(totalPrice / sizeVal) : 0),
                                price: totalPrice,
                                ...saleFields
                            }
                        });
                    }
                }
            });

            if (stagedOperations.size === 0) {
                if (window.hideLoader) window.hideLoader();
                return alert('⚠️ لم يتم العثور على صفوف مبيعات صالحة في الشيت!\nتأكد من وجود أعمدة مثل: (العمارة، الكود، اسم السيلز، اسم العميل، السعر، التاريخ).');
            }

            let closedInventoryCount = 0;
            let mergedExistingSoldCount = 0;
            let createdNewSoldCount = 0;

            stagedOperations.forEach(op => {
                if (op.type === 'create') createdNewSoldCount++;
                else if (op.wasStatus === 'تم البيع' || op.wasStatus === 'تم الحجز') mergedExistingSoldCount++;
                else closedInventoryCount++;
            });

            const summaryMsg = `📊 تقرير الفحص الذكي لشيت المبيعات قبل الاعتماد:\n` +
                `━━━━━━━━━━━━━━━━━━━━\n` +
                `✅ إجمالي البيعات المكتشفة: (${stagedOperations.size}) وحدة\n` +
                `🔒 شقق مفتوحة في الإنفنتوري سيتم تقفيلها وتسجيل بيعتها: (${closedInventoryCount})\n` +
                `🔄 بيعات مسجلة مسبقاً سيتم دمج وتحديث بياناتها بدون تكرار: (${mergedExistingSoldCount})\n` +
                `✨ بيعات قديمة جديدة سيتم إضافتها للنظام والتقارير: (${createdNewSoldCount})\n` +
                `📅 الشهور المكتشفة: (${Array.from(touchedMonths).sort().join(' ، ')})\n` +
                (unknownCampaigns.size > 0 ? `📢 كامبينات مش مسجلة عندك هتتسجل باسمها زي ما هو ومحتاجة مراجعتك: (${Array.from(unknownCampaigns).join(' ، ')})\n` : '') +
                `━━━━━━━━━━━━━━━━━━━━\n` +
                `هل تريد اعتماد وحفظ هذه المبيعات الآن؟`;

            if (!confirm(summaryMsg)) {
                if (window.hideLoader) window.hideLoader();
                return;
            }

            const importId = 'imp_' + Date.now();
            // 🔒 قفل ضد الاستيراد/التراجع المتزامن (يُتخطى تلقائياً بعد 10 دقايق لو العملية السابقة ماتت في النص)
            const lockRef = doc(db, 'import_locks', 'properties');
            const lockToken = importId + '__' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
            try {
                await window.__importLockAcquire(lockRef, lockToken, window.currentUserName || window.loggedInUserName || '');
            } catch (lockErr) {
                if (window.hideLoader) window.hideLoader();
                if (String(lockErr && lockErr.message) === 'IMPORT_LOCKED') {
                    return alert('⏳ فيه استيراد أو تراجع شغال حالياً على الإنفنتوري. استنى لما يخلص وبعدين حاول تاني.');
                }
                console.error('Import lock failed; aborting before any change:', lockErr);
                return alert('⛔ تم إيقاف الاستيراد قبل أي تغيير: تعذّر حجز قفل الاستيراد.\nلم يتم تعديل أو إضافة أي سجل إطلاقاً.');
            }

            let appliedCount = 0;
            let lockLost = false;
            const skippedDuringImport = [];

            try {
            // 💾 نسخة التراجع (مؤقتة لمرحلة الاختبار) — حفظ إجباري قبل أي تعديل: لو تعذّر الحفظ يتوقف الاستيراد بالكامل بدون لمس أي سجل
            const entries = [];
            stagedOperations.forEach(op => {
                const { id, path, ...afterClean } = op.data;
                const beforeClean = op.before ? (() => { const { id, path, ...b } = op.before; return b; })() : null;
                entries.push({ docId: op.docId, before: beforeClean, after: { ...afterClean } });
            });
            const backupChunkIds = [];
            try {
                const CHUNK = 150;
                for (let i = 0; i < entries.length; i += CHUNK) {
                    const ref = await addDoc(collection(db, 'import_backups'), {
                        importId,
                        createdAt: new Date().toISOString(),
                        by: window.currentUserName || window.loggedInUserName || '',
                        byUid: (auth.currentUser && auth.currentUser.uid) || '',
                        totalCount: entries.length,
                        chunkIndex: Math.floor(i / CHUNK),
                        undone: false,
                        status: 'pending',
                        entries: entries.slice(i, i + CHUNK)
                    });
                    backupChunkIds.push(ref.id);
                }
            } catch (e) {
                console.error('Import recovery backup failed; aborting before any change:', e);
                if (window.hideLoader) window.hideLoader();
                return alert('⛔ تم إيقاف الاستيراد قبل أي تغيير: تعذّر حفظ نسخة التراجع (import_backups).\nلم يتم تعديل أو إضافة أي سجل إطلاقاً.\nراجع قواعد Firebase أو الصلاحيات ثم أعد المحاولة.');
            }

            // ✍️ كل سجل يتكتب داخل transaction: لو السجل اتعدل بين الفحص والحفظ يتخطى ويتحذرلك بدل ما تضيع تعديلات الموظفين
            const entryByDocId = new Map(entries.map(en => [en.docId, en]));
            const fullDocMatch = (cur, img) => {
                if (!cur || !img) return false;
                const sameJson = (a, b) => JSON.stringify(a === undefined ? null : a) === JSON.stringify(b === undefined ? null : b);
                const imgKeys = Object.keys(img).filter(k => k !== 'id' && k !== 'path');
                const curKeys = Object.keys(cur).filter(k => k !== 'id' && k !== 'path');
                if (curKeys.length !== imgKeys.length) return false;
                return imgKeys.every(k => curKeys.includes(k) && sameJson(cur[k], img[k]));
            };
                for (const op of stagedOperations.values()) {
                    const ref = op.type === 'update' ? doc(db, 'properties', op.docId) : op.ref;
                    const { id, ...cleanPayload } = op.data;
                    try {
                        const outcome = await runTransaction(db, async (tx) => {
                            await window.__importLockFence(tx, lockRef, lockToken);
                            const curSnap = await tx.get(ref);
                            const cur = curSnap.exists() ? curSnap.data() : null;
                            if (op.type === 'update') {
                                if (!cur) return 'missing';
                                const staged = entryByDocId.get(op.docId);
                                if (!staged || !fullDocMatch(cur, staged.before)) return 'changed';
                                tx.update(ref, cleanPayload);
                                return 'applied';
                            }
                            tx.set(ref, cleanPayload);
                            return 'applied';
                        });
                        if (outcome === 'applied') appliedCount++;
                        else skippedDuringImport.push(op.docId);
                    } catch (recErr) {
                        if (String(recErr && recErr.message) === 'LOCK_LOST') { lockLost = true; break; }
                        console.warn('Import record failed, skipped:', op.docId, recErr);
                        skippedDuringImport.push(op.docId);
                    }
                }

                for (const bcId of backupChunkIds) {
                    try { await updateDoc(doc(db, 'import_backups', bcId), { status: 'applied', appliedCount, skippedCount: skippedDuringImport.length, skippedDocIds: skippedDuringImport.slice(0, 200) }); } catch (e2) {}
                }
            } finally {
                try { await window.__importLockRelease(lockRef, lockToken); } catch (unlockErr) {}
            }
            if (lockLost) {
                if (window.hideLoader) window.hideLoader();
                return alert('⚠️ اتقطع قفل الاستيراد لأن عملية تانية بدأت. السجلات اللي اتحفظت قبل الانقطاع محفوظة ومسجلة في نسخة التراجع. راجع الوضع وأعد المحاولة.');
            }

            const byIdMap = new Map();
            (window.dataStore || []).forEach(p => { if (p && p.id) byIdMap.set(p.id, p); });
            const skippedIdSet = new Set(skippedDuringImport);
            stagedOperations.forEach(op => {
                if (skippedIdSet.has(op.docId)) return; // لم تُحفظ فعلياً: لا تظهر في الذاكرة
                byIdMap.set(op.docId, { id: op.docId, ...op.data });
                if (window.soldAndBookedCache instanceof Map) {
                    window.soldAndBookedCache.set(op.docId, { id: op.docId, ...op.data });
                }
            });
            window.dataStore = Array.from(byIdMap.values());

            if (!Array.isArray(window.selectedMonthsForReport)) window.selectedMonthsForReport = [];
            touchedMonths.forEach(m => {
                if (m && !window.selectedMonthsForReport.includes(m)) {
                    window.selectedMonthsForReport.push(m);
                }
            });

            try {
                for (let i = localStorage.length - 1; i >= 0; i--) {
                    const k = localStorage.key(i);
                    if (k && (k.startsWith('aqari_demo1e387::aqari_fcache_v3_') || k.startsWith('aqari_demo1e387::aqari_sold_booked_cache_'))) {
                        localStorage.removeItem(k);
                    }
                }
            } catch (err) {}

            if (window.renderBuildingTabs) window.renderBuildingTabs();
            if (window.renderTable) window.renderTable();
            if (window.populateMonthFilters) window.populateMonthFilters();
            if (window.updateReportData) window.updateReportData();

            alert(`🎉 تم استيراد ودمج (${appliedCount}) بيعة بنجاح!\n\n🔒 تم تقفيل (${closedInventoryCount}) شقة في الإنفنتوري\n🔄 تم دمج (${mergedExistingSoldCount}) بيعة بدون تكرار\n✨ تم إضافة (${createdNewSoldCount}) بيعة تاريخية جديدة\n↩️ نسخة التراجع عن الرفعة دي محفوظة (زرار التراجع في الأدوات)` + (skippedDuringImport.length > 0 ? `\n⚠️ اتخطى (${skippedDuringImport.length}) سجل لأنهم اتعدلوا أثناء الاستيراد — راجعهم وأعد المحاولة` : ''));
        } catch (err) {
            console.error('Sales Excel Import Error:', err);
            alert('❌ حدث خطأ أثناء قراءة شيت المبيعات: ' + err.message);
        } finally {
            if (window.hideLoader) window.hideLoader();
            if (e && e.target) e.target.value = '';
        }
    };
    reader.readAsArrayBuffer(file);
};

// =========================================================
// ↩️ نظام التراجع عن استيراد شيت المبيعات (مؤقت لمرحلة الاختبار - للأدمن فقط)
// يرجّع سجلات الرفعة لحالتها قبل الاستيراد، ويتخطى ويحذر من أي سجل اتعدل بعدها حفاظاً على شغل الناس
// =========================================================
window.openImportUndoPanel = async () => {
    if (window.currentUserRole !== 'admin') {
        if (window.showToast) window.showToast('عفواً، التراجع عن الاستيراد للأدمن فقط.', 'error'); else alert('عفواً، التراجع عن الاستيراد للأدمن فقط.');
        return;
    }
    if (window.showLoader) window.showLoader();
    try {
        const { collection, getDocs, query, orderBy, limit } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
        const snap = await getDocs(query(collection(db, 'import_backups'), orderBy('createdAt', 'desc'), limit(60)));
        const byImport = new Map();
        snap.forEach(d => {
            const b = d.data();
            if (!byImport.has(b.importId)) byImport.set(b.importId, { id: b.importId, createdAt: b.createdAt || '', by: b.by || '', totalCount: b.totalCount || 0, undone: false });
            if (b.undone) byImport.get(b.importId).undone = true;
        });
        const imports = Array.from(byImport.values()).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));

        const old = document.getElementById('importUndoModalDyn');
        if (old) old.remove();
        const wrap = document.createElement('div');
        wrap.id = 'importUndoModalDyn';
        wrap.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.45);z-index:99999;display:flex;align-items:center;justify-content:center;padding:16px;';
        const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
        wrap.innerHTML = `<div dir="rtl" style="background:#fff;border-radius:16px;max-width:430px;width:100%;max-height:80vh;overflow:auto;padding:20px;">
          <div style="font-weight:900;margin-bottom:4px;">↩️ التراجع عن استيراد شيت المبيعات</div>
          <div style="font-size:11px;color:#64748b;margin-bottom:12px;line-height:1.7;">اختار الرفعة اللي عايز ترجّع سجلاتها لحالتها قبل الاستيراد. أي سجل اتعدّل بعد الرفعة هيتخطى وهيتحذرلك بدل ما نكتب فوق شغل حد.</div>
          ${imports.length === 0 ? '<div style="text-align:center;color:#94a3b8;font-size:12px;padding:16px;">لا توجد نسخ تراجع مسجلة بعد.</div>' : imports.map(im => `
            <div style="border:1px solid #e2e8f0;border-radius:10px;padding:10px;margin-bottom:8px;">
              <div style="font-size:11px;font-weight:800;">${im.totalCount} سجل — ${esc((im.createdAt || '').slice(0, 16).replace('T', ' '))}</div>
              <div style="font-size:10px;color:#64748b;">بواسطة: ${esc(im.by || 'غير معروف')}${im.undone ? ' — ✅ اتراجع عنها قبل كده' : ''}</div>
              ${im.undone ? '' : `<button type="button" data-imp="${esc(im.id)}" class="undoImpBtn" style="margin-top:6px;background:#4f46e5;color:#fff;border:none;border-radius:8px;padding:6px 12px;font-size:11px;font-weight:800;cursor:pointer;">تراجع عن الرفعة دي</button>`}
            </div>`).join('')}
          <button type="button" id="importUndoClose" style="width:100%;margin-top:6px;background:#f1f5f9;border:none;border-radius:8px;padding:8px;font-size:11px;font-weight:800;cursor:pointer;">إغلاق</button>
        </div>`;
        document.body.appendChild(wrap);
        wrap.querySelector('#importUndoClose').onclick = () => wrap.remove();
        wrap.querySelectorAll('.undoImpBtn').forEach(btn => btn.onclick = () => { const id = btn.dataset.imp; wrap.remove(); window.undoImportRun(id); });
    } catch (e) {
        alert('حصل خطأ أثناء فتح قائمة التراجع: ' + e.message);
    } finally {
        if (window.hideLoader) window.hideLoader();
    }
};

// 🔒 مساعدات قفل الاستيراد/التراجع — حيازة بالتوكن، تحقق ملكية عند الإفراج، وفحص سياج داخل كل معاملة
window.__importLockAcquire = async (lockRef, token, byName) => {
    await runTransaction(db, async (tx) => {
        const ls = await tx.get(lockRef);
        if (ls.exists()) {
            const ld = ls.data() || {};
            const age = Date.now() - new Date(ld.at || 0).getTime();
            // توكن فريد لكل استدعاء: قفل طازج بتوكن مختلف = عملية تانية حية؛ قفل منتهي (>10د) فقط يتاخد
            if (age < 10 * 60 * 1000 && ld.token !== token) throw new Error('IMPORT_LOCKED');
        }
        tx.set(lockRef, { token, by: byName || '', byUid: (auth.currentUser && auth.currentUser.uid) || '', at: new Date().toISOString(), atMs: Date.now() });
    });
};
window.__importLockRelease = async (lockRef, token) => {
    await runTransaction(db, async (tx) => {
        const ls = await tx.get(lockRef);
        if (ls.exists() && (ls.data() || {}).token === token) tx.delete(lockRef);
    });
};
window.__importLockFence = async (tx, lockRef, token) => {
    const ls = await tx.get(lockRef);
    if (!ls.exists() || (ls.data() || {}).token !== token) throw new Error('LOCK_LOST');
};

window.undoImportRun = async (importId) => {
    if (window.currentUserRole !== 'admin') return alert('عفواً، التراجع عن الاستيراد للأدمن فقط.');
    if (!confirm('هيتم إرجاع كل سجلات الرفعة دي لحالتها قبل الاستيراد.\nالسجلات اللي اتعدلت بعد الرفعة هتتخطى وتتحذرلك.\nمتأكد إنك عايز تكمل؟')) return;
    if (window.showLoader) window.showLoader();
    try {
        const { collection, getDocs, query, where, doc, updateDoc, runTransaction, deleteDoc } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
        const snap = await getDocs(query(collection(db, 'import_backups'), where('importId', '==', importId)));
        const chunks = [];
        snap.forEach(d => chunks.push({ id: d.id, ...d.data() }));
        if (chunks.length === 0) { if (window.hideLoader) window.hideLoader(); return alert('لم يتم العثور على نسخة التراجع الخاصة بالرفعة دي.'); }
        if (chunks.every(c => c.undone === true)) { if (window.hideLoader) window.hideLoader(); return alert('الرفعة دي اتراجع عنها بالكامل قبل كده.'); }

        const matchesImg = window.salesImportImagesEqual;

        // 🔒 نفس قفل الاستيراد: منع تراجع متزامن مع استيراد أو تراجع آخر
        const lockRef = doc(db, 'import_locks', 'properties');
        const lockToken = 'undo_' + importId + '__' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
        try {
            await window.__importLockAcquire(lockRef, lockToken, window.currentUserName || '');
        } catch (lockErr) {
            if (window.hideLoader) window.hideLoader();
            if (String(lockErr && lockErr.message) === 'IMPORT_LOCKED') {
                return alert('⏳ فيه استيراد أو تراجع شغال حالياً على الإنفنتوري. استنى لما يخلص وبعدين حاول تاني.');
            }
            return alert('حصل خطأ أثناء التراجع: ' + (lockErr && lockErr.message));
        }

        let restored = 0, removed = 0, alreadyDone = 0;
        const restoredRecs = []; const removedIds = []; const restoredResales = [];
        let lockLost = false;
        const conflicts = [];

        // كل سجل يتراجع داخل transaction: الفحص والكتابة خطوة واحدة آمنة ضد أي تعديل متزامن من الموظفين
        try {
        for (const chunk of chunks) {
            if (chunk.undone === true) continue;
            for (const e of (chunk.entries || [])) {
                if (!e || !e.docId) continue;
                const ref = doc(db, 'properties', e.docId);
                try {
                    const outcome = await runTransaction(db, async (tx) => {
                        await window.__importLockFence(tx, lockRef, lockToken);
                        const curSnap = await tx.get(ref);
                        const cur = curSnap.exists() ? curSnap.data() : null;
                        let rr = null, rc = null;
                        if (e.resaleAfter) {
                            rr = doc(db, 'resale', e.docId);
                            const rs = await tx.get(rr); rc = rs.exists() ? rs.data() : null;
                            if (e.before === null && e.resaleBefore === null) {
                                if (!cur && !rc) return 'already';
                                if (!matchesImg(cur,e.after) || !matchesImg(rc,e.resaleAfter)) return 'conflict';
                                tx.delete(ref);tx.delete(rr);return 'removed';
                            }
                            if (!rc) return 'conflict';
                            if (matchesImg(cur, e.before) && matchesImg(rc, e.resaleBefore)) return 'already';
                            if (!matchesImg(cur, e.after) || !matchesImg(rc, e.resaleAfter)) return 'conflict';
                        }
                        if (e.before === null) {
                            if (!cur) return 'already';
                            if (!matchesImg(cur, e.after)) return 'conflict';
                            tx.delete(ref);
                            return 'removed';
                        }
                        if (!cur) return 'conflict';
                        if (!rr && matchesImg(cur, e.before)) return 'already';
                        if (!matchesImg(cur, e.after)) return 'conflict';
                        const { id: _bid, path: _bpath, ...beforeData } = e.before;
                        tx.set(ref, window.salesImportWritableImage(beforeData));
                        if (rr) tx.set(rr, window.salesImportWritableImage(e.resaleBefore));
                        return 'restored';
                    });
                    if (outcome === 'restored') { restored++; restoredRecs.push({ id: e.docId, ...(e.before || {}) }); if (e.resaleBefore) restoredResales.push({ id: e.docId, ...e.resaleBefore }); }
                    else if (outcome === 'removed') { removed++; removedIds.push(e.docId); }
                    else if (outcome === 'already') alreadyDone++;
                    else conflicts.push(e.docId);
                } catch (txErr) {
                    if (String(txErr && txErr.message) === 'LOCK_LOST') { lockLost = true; break; }
                    console.warn('Undo transaction failed for', e.docId, txErr);
                    conflicts.push(e.docId);
                }
            }
            if (lockLost) break;
        }
        } finally {
            try { await window.__importLockRelease(lockRef, lockToken); } catch (unlockErr) {}
        }

        const fullyClean = conflicts.length === 0 && !lockLost;
        for (const chunk of chunks) {
            try {
                await updateDoc(doc(db, 'import_backups', chunk.id), {
                    undone: fullyClean,
                    status: fullyClean ? 'undone' : 'partial',
                    undoneAt: new Date().toISOString(),
                    undoneBy: window.currentUserName || '',
                    undoneConflicts: conflicts.length,
                    conflictDocIds: conflicts.slice(0, 200),
                    attempts: (chunk.attempts || 0) + 1
                });
            } catch (e2) {}
        }

        try {
            for (let i = localStorage.length - 1; i >= 0; i--) {
                const k = localStorage.key(i);
                if (k && (k.startsWith('aqari_demo1e387::aqari_fcache_v3_') || k.startsWith('aqari_demo1e387::aqari_sold_booked_cache_'))) localStorage.removeItem(k);
            }
        } catch (err2) {}

        let msg = (lockLost ? `⚠️ اتقطع القفل أثناء التراجع (عملية تانية بدأت) — النتيجة جزئية:\n` : '') + `✅ تم التراجع عن الرفعة:\n🔙 اترجّع ${restored} سجل لحالته قبل الاستيراد\n🗑️ اتمسح ${removed} سجل كان اتعمل بالرفعة`;
        if (alreadyDone > 0) msg += `\n✔️ ${alreadyDone} سجل كان متراجع عنهم بالفعل`;
        if (conflicts.length > 0) msg += `\n⚠️ اتخطى ${conflicts.length} سجل لأنهم اتعدلوا بعد الرفعة ومحتاجين مراجعة يدوية.\nالتراجع اتسجل كـ (جزئي) وتقدر تعيد المحاولة بعد مراجعة السجلات المتعارضة.`;
        // مزامنة فورية للواجهة بدون reload: تحديث dataStore والكاش ثم إعادة الرسم
        try {
            const byIdMap = new Map();
            (window.dataStore || []).forEach(p => { if (p && p.id) byIdMap.set(p.id, p); });
            removedIds.forEach(id => {
                if (Array.isArray(window.resaleStore)) window.resaleStore=window.resaleStore.filter(r=>r.id!==id);
                byIdMap.delete(id);
                if (window.soldAndBookedCache instanceof Map) window.soldAndBookedCache.delete(id);
            });
            restoredRecs.forEach(rec => {
                byIdMap.set(rec.id, rec);
                if (window.soldAndBookedCache instanceof Map) window.soldAndBookedCache.set(rec.id, rec);
            });
            window.dataStore = Array.from(byIdMap.values());
            if (Array.isArray(window.resaleStore)) restoredResales.forEach(r => { const i = window.resaleStore.findIndex(x => x.id === r.id); if (i >= 0) window.resaleStore[i] = r; });
            if (restoredResales.length && window.renderResale) window.renderResale();
            if (window.renderBuildingTabs) window.renderBuildingTabs();
            if (window.renderTable) window.renderTable();
            if (window.populateMonthFilters) window.populateMonthFilters();
            if (window.updateReportData) window.updateReportData();
        } catch (uiErr) { console.warn('Undo UI sync failed; falling back to reload', uiErr); location.reload(); return; }
        alert(msg);
    } catch (e) {
        alert('حصل خطأ أثناء التراجع: ' + e.message);
    } finally {
        if (window.hideLoader) window.hideLoader();
    }
};
// =========================================================
// 🤝 نظام تمييز الشقق الخاصة بالشريك: " معلق (خاص بالشريك)" في الجدول والقائمة المنسدلة
// =========================================================
(function bindPartnerHoldUnitSystem() {
    window.isUnitPartnerHold = (item) => {
        if (!item || item.status !== 'معلق') return false;
        if (item.isPartnerUnit === true) return true;
        const reason = String(item.holdReason || item.subStatus || item.notes || item.buyerName || '').trim();
        return reason.includes('شريك');
    };

    const wrapDeduplicateForPartner = () => {
        if (typeof window.deduplicatePropertiesSmart === 'function' && !window.deduplicatePropertiesSmart._partnerPatched) {
            const origDedup = window.deduplicatePropertiesSmart;
            window.deduplicatePropertiesSmart = function(list) {
                if (Array.isArray(list)) {
                    const partnerByKey = new Map();
                    list.forEach(item => {
                        if (!item) return;
                        const normArea = typeof window.normalizeBuildingAreaName === 'function'
                            ? window.normalizeBuildingAreaName(item.area)
                            : String(item.area || '').trim();
                        const k = `${normArea.toLowerCase()}__${String(item.code || '').trim().toLowerCase()}`;
                        if (window.isUnitPartnerHold(item)) {
                            partnerByKey.set(k, true);
                        }
                    });
                    const res = origDedup.apply(this, arguments);
                    if (Array.isArray(res)) {
                        res.forEach(item => {
                            if (!item || item.status !== 'معلق') return;
                            const normArea = typeof window.normalizeBuildingAreaName === 'function'
                                ? window.normalizeBuildingAreaName(item.area)
                                : String(item.area || '').trim();
                            const k = `${normArea.toLowerCase()}__${String(item.code || '').trim().toLowerCase()}`;
                            if (partnerByKey.get(k)) {
                                item.isPartnerUnit = true;
                                item.holdReason = 'خاص بالشريك';
                            }
                        });
                    }
                    return res;
                }
                return origDedup.apply(this, arguments);
            };
            window.deduplicatePropertiesSmart._partnerPatched = true;
        }
    };

    window.decoratePartnerUnitsInTableDOM = () => {
        const tbody = document.getElementById('propertiesList');
        if (!tbody) return;
        const dataMap = new Map();
        (window.dataStore || []).forEach(p => { if (p && p.id) dataMap.set(String(p.id), p); });

        const rows = tbody.querySelectorAll('tr');
        rows.forEach(tr => {
            const cb = tr.querySelector('.prop-checkbox');
            const selectEl = tr.querySelector('select[onchange*="handleStatusChangeTrigger"]');
            let propId = cb ? cb.value : '';
            if (!propId && selectEl) {
                const m = (selectEl.getAttribute('onchange') || '').match(/handleStatusChangeTrigger\(['"]([^'"]+)['"]/);
                if (m) propId = m[1];
            }
            if (!propId) return;
            const item = dataMap.get(String(propId));
            if (!item) return;

            const isPartner = window.isUnitPartnerHold(item);

            // 1. إضافة خيار "خاص بالشريك 🤝" داخل القائمة المنسدلة لكل صف
            if (selectEl) {
                let partnerOpt = selectEl.querySelector('option[value="معلق_شريك"]');
                if (!partnerOpt) {
                    partnerOpt = document.createElement('option');
                    partnerOpt.value = 'معلق_شريك';
                    partnerOpt.textContent = 'خاص بالشريك 🤝';
                    const holdOpt = selectEl.querySelector('option[value="معلق"]');
                    if (holdOpt && holdOpt.nextSibling) {
                        selectEl.insertBefore(partnerOpt, holdOpt.nextSibling);
                    } else {
                        selectEl.appendChild(partnerOpt);
                    }
                }
                if (isPartner) {
                    selectEl.value = 'معلق_شريك';
                }
            }

            // 2. تلوين وكتابة "🤝 معلق (خاص بالشريك)" في عمود الحالة
            if (isPartner) {
                const tds = tr.querySelectorAll('td');
                const statusTd = tds.length >= 12 ? tds[11] : null;
                const badge = statusTd ? statusTd.querySelector('span') : null;
                if (badge) {
                    badge.className = 'inline-flex items-center justify-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-black border bg-purple-100 text-purple-800 border-purple-300 dark:bg-purple-950/70 dark:text-purple-300 dark:border-purple-700 cursor-pointer shadow-sm transition';
                    badge.innerHTML = '🤝 معلق <span class="text-[10px] font-extrabold opacity-95">(خاص بالشريك)</span>';
                }
            }
        });
    };

    const wrapRenderAndStatusTrigger = () => {
        wrapDeduplicateForPartner();

        // بنلف على الرسمة الحقيقية (وليس المجدوِل) عشان الزخرفة تتنفذ بعد كل رسمة فعلاً
        const __rtTarget = (typeof window.__renderTableNow === 'function') ? '__renderTableNow' : 'renderTable';
        if (typeof window[__rtTarget] === 'function' && !window[__rtTarget]._partnerPatched) {
            const origRender = window[__rtTarget];
            window[__rtTarget] = function() {
                const res = origRender.apply(this, arguments);
                window.decoratePartnerUnitsInTableDOM();
                return res;
            };
            window[__rtTarget]._partnerPatched = true;
        }

        if (typeof window.handleStatusChangeTrigger === 'function' && !window.handleStatusChangeTrigger._partnerPatched) {
            const origTrigger = window.handleStatusChangeTrigger;
            window.handleStatusChangeTrigger = async function(id, newStatus, code) {
                if (newStatus === 'معلق_شريك') {
                    const curPartnerProp = (window.dataStore || []).find(p => String(p.id) === String(id));
                    if (curPartnerProp && (curPartnerProp.status === 'تم البيع' || curPartnerProp.status === 'تم الحجز')) {
                        // وحدة مباعة/محجوزة: لا تتحول لمعلق من هنا (كانت تتخطى مسار الإلغاء وحذف الأقساط)
                        if (window.showToast) window.showToast('الوحدة مباعة أو محجوزة، يلزم إلغاؤها أولاً من خيار متاح.', 'error');
                        if (window.renderTable) window.renderTable();
                        return;
                    }
                    try {
                        const { doc, updateDoc } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
                        const { db } = await import('./firebase-config.js');
                        const payload = {
                            status: 'معلق',
                            isPartnerUnit: true,
                            holdReason: 'خاص بالشريك'
                        };
                        await updateDoc(doc(db, 'properties', id), payload);
                        if (Array.isArray(window.dataStore)) {
                            const idx = window.dataStore.findIndex(p => String(p.id) === String(id));
                            if (idx !== -1) window.dataStore[idx] = { ...window.dataStore[idx], ...payload };
                        }
                        if (window.showToast) window.showToast(`تم تعليم الوحدة ${code || ''} كـ (معلق - خاص بالشريك) 🤝`, 'success');
                        if (window.renderTable) window.renderTable();
                    } catch (err) {
                        alert('حدث خطأ أثناء تحديث حالة الشريك: ' + err.message);
                    }
                    return;
                }

                if (newStatus === 'معلق' || newStatus === 'متاح') {
                    try {
                        const { doc, updateDoc } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
                        const { db } = await import('./firebase-config.js');
                        await updateDoc(doc(db, 'properties', id), {
                            isPartnerUnit: false,
                            holdReason: ''
                        });
                        if (Array.isArray(window.dataStore)) {
                            const idx = window.dataStore.findIndex(p => String(p.id) === String(id));
                            if (idx !== -1) {
                                window.dataStore[idx].isPartnerUnit = false;
                                window.dataStore[idx].holdReason = '';
                            }
                        }
                    } catch (e) {}
                }

                return origTrigger.apply(this, arguments);
            };
            window.handleStatusChangeTrigger._partnerPatched = true;
        }
    };

    wrapRenderAndStatusTrigger();
    setTimeout(wrapRenderAndStatusTrigger, 1200);
    setTimeout(() => {
        wrapRenderAndStatusTrigger();
        window.decoratePartnerUnitsInTableDOM();
    }, 2800);
})();

// =========================================================================
// 🧩 دوال كانت مناداة من الواجهة بدون تعريف (إصلاح الأزرار المكسورة)
// =========================================================================

// 🖨️ طباعة أي جدول في صفحة مستقلة (كانت موجودة في صفحة المالية فقط)
if (typeof window.printTable !== 'function') {
    window.printTable = (tableId) => {
        const tableEl = document.getElementById(tableId);
        if (!tableEl) { if (window.showToast) window.showToast('لا يوجد جدول للطباعة حالياً.', 'error'); return; }
        let win = window.open('', '', 'height=700,width=900');
        if (!win) { alert('برجاء السماح بالنوافذ المنبثقة للطباعة.'); return; }
        win.document.write('<html dir="rtl"><head><title>طباعة التقرير</title>');
        win.document.write('<style>body{font-family: Arial; direction: rtl;} table {width: 100%; border-collapse: collapse;} th, td {border: 1px solid #cbd5e1; padding: 8px; text-align: center; font-weight: bold;} th {background-color: #fde047 !important; color: black !important;} .no-print{display: none !important;}</style>');
        win.document.write('</head><body>' + tableEl.outerHTML + '</body></html>');
        win.document.close();
        win.print();
    };
}

// 🌐 نسخ رابط بوابة العميل (كانت معرفة في صفحة المالية فقط)
if (typeof window.copyCustomerPortalLink !== 'function') {
    window.copyCustomerPortalLink = (propId) => {
        if (!propId) return;
        const baseUrl = window.location.origin + window.location.pathname.replace('finance.html', 'index.html').replace('map.html', 'index.html');
        const link = baseUrl + '?portal=' + btoa(propId);
        navigator.clipboard.writeText(link).then(() => {
            alert('✅ تم نسخ رابط كشف الحساب بنجاح!\nأرسله للعميل ليتمكن من متابعة أقساطه مباشرة.');
        }).catch(() => {
            alert('❌ حدث خطأ أثناء النسخ. الرابط هو:\n' + link);
        });
    };
}

// 💬 إنذار قسط متأخر عبر واتساب (كانت معرفة في صفحة المالية فقط)
if (typeof window.sendLateReminder !== 'function') {
    window.sendLateReminder = (buyerName, buyerPhone, amount, unitCode, lateDays) => {
        if (!buyerPhone || buyerPhone === '-') return alert("⚠️ لا يوجد رقم موبايل مسجل لهذا العميل!");
        let formattedPhone = String(buyerPhone).trim();
        if (formattedPhone.startsWith('01')) formattedPhone = '20' + formattedPhone.substring(1);
        const message = `عناية الأستاذ/ة: ${buyerName}\nتحية طيبة من شركة عقاري اليوم 🏢\n\nيرجى العلم بأنه يوجد قسط متأخر مستحق الدفع للوحدة (كود ${unitCode}) بقيمة: *${Number(amount).toLocaleString('en-US')} ج.م*\nمدة التأخير: ${lateDays} يوم.\n\nبرجاء سرعة السداد لتجنب غرامات التأخير طبقاً للعقد المبرم.\n\nيسعدنا تواصلكم لأي استفسار. 💬`;
        const waUrl = `https://wa.me/${formattedPhone}?text=${encodeURIComponent(message)}`;
        window.open(waUrl, '_blank');
    };
}

// 🏷️ التعديل المجمع للأسعار لعمارة محددة (الزرار كان موجوداً بدون تنفيذ)
window.openBulkPriceModal = () => {
    if (window.currentUserRole !== 'admin' && !(window.myPermissions && window.myPermissions.canBulkEdit)) {
        return alert('عفواً، ليس لديك صلاحية التعديل المجمع للأسعار.');
    }
    const modal = document.getElementById('bulkPriceModal');
    const sel = document.getElementById('bulkAreaSelect');
    if (!modal || !sel) return;
    const esc = window.escapeHtml || ((s) => String(s));
    const areas = [...new Set((window.dataStore || []).map(p => p.area).filter(Boolean))];
    sel.innerHTML = areas.map(a => `<option value="${esc(a)}">${esc(a)}</option>`).join('');
    const amtInput = document.getElementById('bulkAmountInput');
    if (amtInput) amtInput.value = '';
    modal.style.display = 'flex';
};

window.executeBulkPriceUpdate = async () => {
    if (window.currentUserRole !== 'admin' && !(window.myPermissions && window.myPermissions.canBulkEdit)) {
        return alert('عفواً، ليس لديك صلاحية التعديل المجمع للأسعار.');
    }
    const area = document.getElementById('bulkAreaSelect')?.value;
    const type = document.getElementById('bulkTypeSelect')?.value || 'all';
    const delta = Number(document.getElementById('bulkAmountInput')?.value);
    if (!area) return alert('اختر العمارة أولاً.');
    if (!delta || isNaN(delta) || delta === 0) return alert('أدخل قيمة صحيحة للتعديل على سعر المتر (رقم غير صفري).');

    const keywords = window.commKeywords || ['محل', 'مكتب', 'تجار', 'ادار', 'إدار', 'صيدلية', 'عيادة', 'بدروم'];
    const isCommUnit = (p) => ['officialFloor', 'floor', 'unitType'].some(f => keywords.some(k => String(p[f] || '').includes(k)));

    // نحدث الوحدات المتاحة والمعلقة فقط حتى لا نمس بيانات الوحدات المباعة والمحجوزة
    const targets = (window.dataStore || []).filter(p =>
        p && p.area === area &&
        (p.status === 'متاح' || p.status === 'معلق') &&
        (type === 'all' || (type === 'comm' ? isCommUnit(p) : !isCommUnit(p)))
    );
    if (targets.length === 0) return alert('لا توجد وحدات (متاحة أو معلقة) مطابقة لهذا الاختيار في هذه العمارة.');

    const actionWord = delta > 0 ? 'زيادة' : 'خصم';
    if (!confirm(`⚠️ تأكيد التعديل المجمع:\nسيتم ${actionWord} ${Math.abs(delta).toLocaleString('en-US')} ج على سعر المتر لعدد ${targets.length} وحدة في (${area}).\n\nمتابعة التنفيذ؟`)) return;

    if (window.showLoader) window.showLoader();
    try {
        let doneCount = 0;
        let skippedCount = 0;
        const { runTransaction } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");
        for (let i = 0; i < targets.length; i += 200) {
            const chunk = targets.slice(i, i + 200);
            let memApply = [];
            let chunkDone = 0, chunkSkipped = 0;
            // القراءة والحساب والكتابة داخل معاملة واحدة من أسعار السيرفر الحالية، فلا يمكن الكتابة فوق سعر غيّره شخص آخر
            await runTransaction(db, async (transaction) => {
                memApply = []; chunkDone = 0; chunkSkipped = 0;
                const snaps = [];
                for (const p of chunk) snaps.push(await transaction.get(doc(db, 'properties', p.id)));
                snaps.forEach((snap, idx) => {
                    const p = chunk[idx];
                    if (!snap.exists()) { chunkSkipped++; return; }
                    const sd = snap.data();
                    if (sd.status !== 'متاح' && sd.status !== 'معلق') { chunkSkipped++; return; }
                    const size = Number(sd.size) || 0;
                    const oldPrice = Number(sd.price) || 0;
                    const newPrice = Math.max(0, Math.round(oldPrice + (delta * size)));
                    const updates = { price: newPrice };
                    if (size > 0) {
                        const oldUnit = Number(sd.unitPrice) || (oldPrice > 0 ? Math.round(oldPrice / size) : 0);
                        updates.unitPrice = Math.max(0, oldUnit + delta);
                    }
                    transaction.update(doc(db, 'properties', p.id), updates);
                    chunkDone++;
                    memApply.push(() => { p.price = updates.price; if (updates.unitPrice !== undefined) p.unitPrice = updates.unitPrice; });
                });
            });
            // ⚡ تحديث الذاكرة المحلية بعد نجاح الحفظ فقط
            memApply.forEach(fn => fn());
            doneCount += chunkDone;
            skippedCount += chunkSkipped;
        }
        try { sessionStorage.removeItem('aqari_demo1e387::realstate_properties_cache_v1'); } catch (_) {}
        if (typeof window.renderTable === 'function') window.renderTable();
        if (typeof window.updateDashboardPulse === 'function') window.updateDashboardPulse();
        if (window.addLog) window.addLog(`تحديث أسعار مجمع لعمارة (${area}): ${actionWord} ${Math.abs(delta)} ج/متر على ${doneCount} وحدة`);
        const modal = document.getElementById('bulkPriceModal');
        if (modal) modal.style.display = 'none';
        const _bpMsg = `✅ تم تحديث أسعار ${doneCount} وحدة بنجاح` + (skippedCount ? ` (تم تخطي ${skippedCount} وحدة تغيرت حالتها)` : '');
        if (window.showToast) window.showToast(_bpMsg, 'success');
        else alert(_bpMsg);
    } catch (e) {
        console.error('Bulk price update error:', e);
        alert('❌ حدث خطأ أثناء التحديث المجمع: ' + e.message);
    } finally {
        if (window.hideLoader) window.hideLoader();
    }
};

// 📥 استيراد إكسيل لقسم الريسيل (الحقل كان موجوداً بدون تنفيذ)
window.importResaleExcel = (e) => {
    if (window.currentUserRole !== 'admin' && !(window.myPermissions && window.myPermissions.canAddResale)) {
        e.target.value = '';
        return alert('عفواً، ليس لديك صلاحية إضافة وحدات ريسيل.');
    }
    if (typeof XLSX === 'undefined') { window.__aqLibNeeded('xlsx'); e.target.value = ''; return; }
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    if (window.showLoader) window.showLoader();

    const reader = new FileReader();
    reader.onload = async (ev) => {
        try {
            if (typeof XLSX === 'undefined') throw new Error('مكتبة الإكسيل غير موجودة!');
            const workbook = XLSX.read(new Uint8Array(ev.target.result), { type: 'array' });
            const worksheet = workbook.Sheets[workbook.SheetNames[0]];
            const rows = XLSX.utils.sheet_to_json(worksheet, { header: 1 });
            if (!rows || rows.length === 0) throw new Error('ملف الإكسيل فارغ.');

            let headerRowIdx = -1;
            for (let r = 0; r < rows.length; r++) {
                const row = rows[r];
                if (Array.isArray(row)) {
                    const hasArea = row.some(cell => String(cell).includes('عمارة') || String(cell).includes('منطق') || String(cell).includes('مبن') || String(cell).toLowerCase().includes('area'));
                    const hasPriceOrSize = row.some(cell => String(cell).includes('سعر') || String(cell).includes('مساح'));
                    if (hasArea && hasPriceOrSize) { headerRowIdx = r; break; }
                }
            }
            const targetHeaderIdx = headerRowIdx === -1 ? 0 : headerRowIdx;
            const normalizeText = (txt) => String(txt || '').replace(/[أإآ]/g, 'ا').replace(/[ى]/g, 'ي').replace(/[ة]/g, 'ه').replace(/\s+/g, '').toLowerCase();
            const headers = rows[targetHeaderIdx].map(h => normalizeText(h));

            const codeIdx = headers.findIndex(h => h.includes('كود') || h.includes('وحده'));
            const areaIdx = headers.findIndex(h => h.includes('عماره') || h.includes('منطقه') || h.includes('مبني'));
            const sizeIdx = headers.findIndex(h => h.includes('مساح'));
            const priceIdx = headers.findIndex(h => (h.includes('سعر') && !h.includes('متر')) || h.includes('اجمالي'));
            const unitPriceIdx = headers.findIndex(h => h.includes('متر') || h.includes('unit'));
            const statusIdx = headers.findIndex(h => h.includes('حال'));
            const ownerIdx = headers.findIndex(h => h.includes('مالك') || h.includes('عميل') || h.includes('صاحب'));
            const floorIdx = headers.findIndex(h => h.includes('دور'));
            const finishIdx = headers.findIndex(h => h.includes('تشطيب'));
            const detailsIdx = headers.findIndex(h => h.includes('تفاصيل') || h.includes('ملاحظات'));

            if (areaIdx === -1) throw new Error('لم يتم العثور على عمود العمارة/المنطقة في الملف.');

            const cleanNum = (val) => {
                if (!val && val !== 0) return 0;
                let strVal = val.toString();
                if (strVal.includes('.') && strVal.split('.')[1] && strVal.split('.')[1].length === 3) strVal = strVal.replace('.', '');
                return parseFloat(strVal.replace(/,/g, '').replace(/[^0-9\.]+/g, '')) || 0;
            };

            let currentBatch = writeBatch(db);
            let operationCount = 0, addedCount = 0;
            const chunks = [];
            const newItems = [];

            for (let r = targetHeaderIdx + 1; r < rows.length; r++) {
                const row = rows[r];
                if (!row || row.length === 0) continue;
                const rawArea = String(row[areaIdx] || '').trim();
                if (!rawArea || rawArea === 'undefined') continue;

                const normArea = typeof window.normalizeBuildingAreaName === 'function' ? window.normalizeBuildingAreaName(rawArea) : rawArea;
                const floorVal = floorIdx !== -1 ? String(row[floorIdx] || '').trim() : '';
                let rawCode = codeIdx !== -1 ? String(row[codeIdx] || '').trim() : '';
                if (!rawCode) rawCode = typeof window.buildCleanResaleCode === 'function' ? window.buildCleanResaleCode(normArea, floorVal) : `${normArea} - ${floorVal || 'وحدة'}`;

                const s = sizeIdx !== -1 ? cleanNum(row[sizeIdx]) : 0;
                const p = priceIdx !== -1 ? cleanNum(row[priceIdx]) : 0;
                const up = unitPriceIdx !== -1 ? cleanNum(row[unitPriceIdx]) : 0;

                let statusStr = statusIdx !== -1 ? String(row[statusIdx] || 'متاح').trim() : 'متاح';
                const normStatus = statusStr.replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه');
                if (normStatus.includes('مباع') || normStatus.includes('بيع')) statusStr = 'تم البيع';
                else if (normStatus.includes('حجز')) statusStr = 'تم الحجز';
                else if (normStatus.includes('معلق') || normStatus.includes('غير متاح')) statusStr = 'معلق';
                else statusStr = 'متاح';

                const resalePayload = {
                    code: rawCode,
                    area: normArea,
                    size: s,
                    price: p,
                    unitPrice: up > 0 ? up : (s > 0 ? Math.round(p / s) : 0),
                    floor: floorVal || '-',
                    officialFloor: floorVal || '-',
                    finish: finishIdx !== -1 ? (String(row[finishIdx] || 'طوب أحمر').trim() || 'طوب أحمر') : 'طوب أحمر',
                    status: statusStr,
                    ownerName: ownerIdx !== -1 ? String(row[ownerIdx] || '').trim() : '',
                    details: detailsIdx !== -1 ? String(row[detailsIdx] || '').trim() : '',
                    time: serverTimestamp()
                };

                const newDocRef = doc(collection(db, 'resale'));
                currentBatch.set(newDocRef, resalePayload);
                newItems.push({ id: newDocRef.id, ...resalePayload });
                addedCount++; operationCount++;
                if (operationCount >= 400) { chunks.push(currentBatch.commit()); currentBatch = writeBatch(db); operationCount = 0; }
            }
            if (operationCount > 0) chunks.push(currentBatch.commit());

            if (addedCount > 0) {
                await Promise.all(chunks);
                // ⚡ تحديث الذاكرة والجدول فوراً بدون إعادة تحميل الصفحة
                if (Array.isArray(window.resaleStore)) window.resaleStore = window.resaleStore.concat(newItems);
                if (typeof window.renderResale === 'function') window.renderResale();
                if (window.addLog) window.addLog(`تم استيراد ${addedCount} وحدة ريسيل من إكسيل`);
                if (window.showToast) window.showToast(`✅ تم استيراد ${addedCount} وحدة ريسيل بنجاح!`, 'success');
                else alert(`✅ تم استيراد (${addedCount}) وحدة ريسيل بنجاح!`);
            } else {
                alert('⚠️ الملف اتقرأ بس مفيش داتا طابقت أعمدة الريسيل.');
            }
        } catch (error) {
            alert('❌ حدث خطأ أثناء استيراد الريسيل: ' + error.message);
        } finally {
            if (window.hideLoader) window.hideLoader();
            e.target.value = '';
        }
    };
    reader.readAsArrayBuffer(file);
};

// Limited reviewed sales correction. No automatic new-unit creation.
// Preserve exact timestamp values at Firestore write boundaries. Reject unknown callables.
window.salesImportWritableImage = (value) => {
    const seen = new WeakSet();
    const walk = (v, path) => {
        if (v === null || typeof v === 'string' || typeof v === 'boolean') return v;
        if (typeof v === 'number') { if (!Number.isFinite(v)) throw new Error('INVALID_NUMBER:' + path); return v; }
        if (typeof v !== 'object') throw new Error('UNSUPPORTED_VALUE:' + path);
        if (v instanceof Timestamp) return v;
        if (v instanceof Date) { if (!Number.isFinite(v.getTime())) throw new Error('INVALID_DATE:' + path); return v; }
        const keys = Object.keys(v);
        const timestampKeys = new Set(['seconds','nanoseconds','toDate','toMillis','valueOf']);
        const hasTimestampMethod = typeof v.toMillis === 'function' && typeof v.toDate === 'function';
        if (hasTimestampMethod && keys.every(k => timestampKeys.has(k)) &&
            Number.isInteger(v.seconds) && Number.isInteger(v.nanoseconds) &&
            v.nanoseconds >= 0 && v.nanoseconds < 1000000000) {
            return new Timestamp(v.seconds, v.nanoseconds);
        }
        if (seen.has(v)) throw new Error('CYCLIC_VALUE:' + path);
        if (!Array.isArray(v) && Object.getPrototypeOf(v) !== null && Object.getPrototypeOf(v)?.constructor?.name !== 'Object') throw new Error('UNSUPPORTED_OBJECT:' + path);
        seen.add(v);
        const out = Array.isArray(v) ? v.map((x,i) => walk(x,path+'['+i+']')) : Object.fromEntries(keys.map(k => [k,walk(v[k],path+'.'+k)]));
        seen.delete(v); return out;
    };
    return walk(value, 'image');
};
window.salesImportImagesEqual = (a, b) => {
    const canon = (v) => {
        if (v === undefined) return ['undefined'];
        if (v === null || typeof v !== 'object') return v;
        if (typeof v.toMillis === 'function' && 'seconds' in v) return ['timestamp', v.seconds, v.nanoseconds];
        if (v instanceof Date) return ['date', v.getTime()];
        if (Array.isArray(v)) return v.map(canon);
        return Object.keys(v).sort().map(k => [k, canon(v[k])]);
    };
    return JSON.stringify(canon(a)) === JSON.stringify(canon(b));
};
window.reviewSalesImportChanges = (summary, operations) => new Promise(resolve => {
    const old = document.getElementById('reviewedSalesImport');
    if (old) { resolve(false); return; }
    const overlay = document.createElement('div'); overlay.id = 'reviewedSalesImport'; overlay.dir = 'rtl';
    Object.assign(overlay.style, {position:'fixed',inset:'0',zIndex:'2147483640',background:'#0f172acc',padding:'20px',overflow:'auto',fontFamily:'Arial,sans-serif'});
    const panel = document.createElement('div');
    Object.assign(panel.style, {maxWidth:'1100px',margin:'auto',background:'#fff',color:'#0f172a',padding:'24px',borderRadius:'14px'});
    overlay.append(panel);
    const add = (tag, text, parent=panel) => { const el=document.createElement(tag); el.textContent=text; parent.append(el); return el; };
    add('h2','مراجعة تصحيح المبيعات قبل الحفظ');
    add('p','لا إنشاء تلقائي إلا إضافة303د/206 المعتمدة من المصدر. كل صف مرتبط بمعرف سجل محدد. السعر المطلوب والأقساط والحقول غير المعروضة لا تتغير. الريسيل المرتبط يُحدّث مع سجل البيع في معاملة واحدة.');
    const intro=add('pre',summary.replace(/هل تريد اعتماد وحفظ هذه المبيعات الآن؟/g,''));intro.style.whiteSpace='pre-wrap';
    const labels={status:'الحالة',buyerName:'اسم المشتري',buyerPhone:'هاتف المشتري',salesName:'اسم السيلز',agentName:'اسم السيلز بالتقارير',teamName:'التيم',dealTeamId:'معرف التيم',dealTeamName:'تيم البيعة',secondDealTeamId:'معرف التيم المشترك',secondDealTeamName:'التيم المشترك',commissionSource:'مصدر البيعة',commissionSourceLabel:'وصف مصدر البيعة',sharedFirstPct:'نسبة التارجت للسيلز الأول',sharedCommFirstPct:'نسبة العمولة للسيلز الأول',sales1Comm:'عمولة السيلز الأول',sales2Comm:'عمولة السيلز الثاني',statusDate:'تاريخ البيع',date:'تاريخ التقرير',saleDate:'تاريخ البيعة',statusMonth:'شهر الحالة',month:'شهر التقرير',saleMonth:'شهر البيع',statusTimestamp:'وقت البيع للتقارير',priceAtSale:'قيمة البيع',downPaymentReceived:'المقدم المدفوع',salesComm:'إجمالي عمولة السيلز',commission:'عمولة التقرير',salesCommission:'عمولة السيلز بالتقرير',agentCommission:'عمولة الموظف',comm:'عمولة عرض مختصر',sComm:'عمولة عرض السيلز',tlComm:'عمولة الليدر',tlCommission:'عمولة الليدر بالتقرير',teamCommission:'عمولة التيم',brokerName:'اسم البروكر',brokerCommission:'عمولة البروكر',companyCampaignName:'الحملة',size:'المساحة',floor:'الدور',unitPrice:'سعر المتر',maintenancePrice:'الصيانة',garagePrice:'الجراج',paymentPlan:'نظام السداد',finish:'التشطيب',unitType:'نوع الوحدة',isResale:'وحدة ريسيل',isResaleOnly:'سجل ريسيل مرتبط',isResaleObj:'مرآة ريسيل',price:'سعر العرض',code:'كود الوحدة',area:'العمارة'};
    const money=new Set(['priceAtSale','price','downPaymentReceived','sales1Comm','sales2Comm','salesComm','commission','salesCommission','agentCommission','comm','sComm','tlComm','tlCommission','teamCommission','brokerCommission','unitPrice','maintenancePrice','garagePrice']);
    const sources={company:'شركة',personal:'دايركت شخصي',indirect:'بروكر',target_only:'تارجت فقط',board:'مجلس الإدارة'};
    const show = (v,k) => v === undefined ? '(غير مسجل)' : v === '' ? '(فارغ)' : money.has(k) && typeof v === 'number' ? v.toLocaleString('en-US')+' ج.م' : k==='commissionSource' ? sources[v]||String(v) : k==='statusTimestamp' && typeof v==='number' ? new Date(v).toLocaleString('ar-EG') : typeof v === 'object' ? JSON.stringify(v) : String(v);
    let changeCount=0;
    for (const op of operations) {
        add('h3',`${op.data.area} / ${op.data.code}${op.type==='create'?' - إضافة ريسيل جديدة مع سجل بيع مرتبط':''}`);
        const details=add('details','');add('summary','معرف السجل للتدقيق',details);add('p',op.docId,details);
        for(const [key,label] of [['priceAtSale','قيمة البيع'],['downPaymentReceived','المقدم المدفوع'],['salesComm','إجمالي عمولة السيلز'],['tlComm','عمولة الليدر']]) {
            const line=add('p',label);add('span',` | قبل: ${show(op.before?.[key],key)} | بعد: ${show(op.data[key],key)}`,line);
        }
        if(op.before?.installmentsSchedule?.length) {
            const sum=op.before.installmentsSchedule.reduce((n,x)=>n+Number(x.amount||0),0);
            add('p',`الأقساط محفوظة دون تعديل. مجموعها: ${show(sum,'priceAtSale')}.`);
        }
        for (const pair of [{label:'سجل الوحدة',before:op.before,after:op.data}, ...(op.resaleAfter?[{label:'الريسيل المرتبط',before:op.resaleBefore,after:op.resaleAfter}]:[])]) {
            add('h4',pair.label);
            const table=add('table','');Object.assign(table.style,{width:'100%',borderCollapse:'collapse',tableLayout:'fixed',fontSize:'13px'});
            const head=add('tr','',table);['الحقل','قبل','بعد'].forEach(t=>add('th',t,head));
            for (const k of Object.keys(pair.after).sort()) {
                if (k==='id' || k==='path' || window.salesImportImagesEqual(pair.before?.[k],pair.after[k])) continue;
                changeCount++;const tr=add('tr','',table);
                [labels[k]||k,show(pair.before?.[k],k),show(pair.after[k],k)].forEach(v=>{const cell=add('td',v,tr);Object.assign(cell.style,{padding:'7px',border:'1px solid #cbd5e1',overflowWrap:'anywhere',verticalAlign:'top'});});
            }
        }
    }
    add('p',`${operations.length} وحدة، ${changeCount} تغيير حقول. سيتم حفظ نسخة التراجع وقراءتها للتحقق قبل تعديل أي وحدة. أي تعارض يوقف تعديل السجل المرتبط.`);
    let legacyCheck=null;
    if(operations.some(op=>op.legacyScheduleAcknowledgmentRequired)) {
        const warning=add('p','تنبيه خاص ببيعة179ع: سعر البيع المعتمد1,850,000 ج.م. جدول الأقساط القديم غير المعتمد مجموعه1,875,000 ج.م، وسيظل دون تعديل أو حذف. فرق25,000 ج.م لا يعني تغيير سعر البيع أو اعتماد الجدول.');
        Object.assign(warning.style,{padding:'14px',background:'#fff7ed',color:'#7c2d12',lineHeight:'1.7'});
        const legacyLabel=add('label','');legacyCheck=document.createElement('input');legacyCheck.type='checkbox';
        legacyLabel.append(legacyCheck,document.createTextNode(' أؤكد أن جدول179ع القديم غير معتمد، وأوافق على تسجيل سعر البيع الصحيح مع ترك الجدول كما هو.'));
        legacyLabel.style.display='block';legacyLabel.style.marginBottom='18px';
    }
    const label=add('label','');const check=document.createElement('input');check.type='checkbox';label.append(check,document.createTextNode(' راجعت معرفات السجلات وجميع التغييرات وأوافق على الحفظ.'));
    const buttons=add('div','');buttons.style.marginTop='18px';
    const cancel=add('button','إلغاء بدون حفظ',buttons),save=add('button','حفظ التغييرات المعروضة',buttons);save.disabled=true;
    for(const button of [cancel,save]) Object.assign(button.style,{padding:'12px 18px',margin:'6px',border:'1px solid #94a3b8',borderRadius:'8px',background:'#f1f5f9',color:'#0f172a'});
    const validate=()=>{save.disabled=!(check.checked && (!legacyCheck || legacyCheck.checked));};check.onchange=validate;if(legacyCheck)legacyCheck.onchange=validate;
    const done=v=>{overlay.remove();resolve(v);};cancel.onclick=()=>done(false);save.onclick=()=>{if(check.checked && (!legacyCheck || legacyCheck.checked))done(true);};
    document.body.append(overlay);cancel.focus({preventScroll:true});
});

window.importReviewedSales14 = async (e) => {
    if (typeof XLSX === 'undefined') { window.__aqLibNeeded('xlsx'); if (e && e.target) e.target.value = ''; return; }
    if (window.currentUserRole !== 'admin') return alert('تصحيح المبيعات بمعرف السجل للأدمن فقط.');
    if (window.currentUserRole !== 'admin' && !(window.myPermissions && (window.myPermissions.canAddProp || window.myPermissions.canEditProp))) {
        return alert('عفواً، هذه الصلاحية لمدير النظام فقط.');
    }
    const file = e?.target?.files?.[0];
    if (!file) return;

    if (window.showLoader) window.showLoader();

    const toEngDigits = (str) => String(str ?? '').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d));

    const normArabic = (str) => {
        return toEngDigits(str)
            .trim()
            .toLowerCase()
            .replace(/[أإآٱ]/g, 'ا')
            .replace(/ة/g, 'ه')
            .replace(/ى/g, 'ي')
            .replace(/ؤ/g, 'و')
            .replace(/ئ/g, 'ي')
            .replace(/[\u064B-\u065F\u0640]/g, '')
            .replace(/\s+/g, ' ');
    };

    const cleanAreaKey = (areaStr) => {
        const raw = typeof window.normalizeBuildingAreaName === 'function'
            ? window.normalizeBuildingAreaName(areaStr)
            : String(areaStr || '').trim();
        return normArabic(raw)
            .replace(/^(عماره|عمارة|مبني|مبنى|قطعه|قطعة|برج)\s*/g, '')
            .replace(/\s+/g, '');
    };

    const cleanCodeKey = (codeStr) => {
        return normArabic(codeStr)
            .replace(/^(شقه|شقة|وحده|وحدة|كود|رقم)\s*/g, '')
            .replace(/\s+/g, '');
    };

    const parseMoneySmart = (val) => {
        if (typeof val === 'number' && !isNaN(val)) return Math.round(val);
        let s = toEngDigits(String(val ?? '')).trim();
        if (!s) return 0;
        s = s.replace(/,/g, '');
        const dotParts = s.split('.');
        if (dotParts.length > 2) {
            s = dotParts.join('');
        } else if (dotParts.length === 2 && dotParts[1].length === 3) {
            s = dotParts[0] + dotParts[1];
        }
        const num = parseFloat(s.replace(/[^0-9.-]/g, ''));
        if (isNaN(num) || num <= 0) return 0;
        return num < 1000 ? Math.round(num * 1000000) : Math.round(num);
    };

    const parseSaleDateSmart = (rawVal, sheetFallbackStr = '') => {
        const now = new Date();
        const defaultDate = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

        const tryParseOne = (v) => {
            if (v === null || v === undefined || String(v).trim() === '') return null;
            if (typeof v === 'number' && v > 30000 && v < 70000) {
                const utcDays = Math.floor(v - 25569);
                const dt = new Date(utcDays * 86400 * 1000);
                const y = dt.getUTCFullYear();
                const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
                const d = String(dt.getUTCDate()).padStart(2, '0');
                const dateStr = `${y}-${m}-${d}`;
                return { dateStr, monthStr: `${y}-${m}`, timestamp: new Date(`${dateStr}T12:00:00`).getTime() };
            }
            let s = toEngDigits(String(v)).trim();
            if (/^\d{5}(\.\d+)?$/.test(s)) {
                const num = parseFloat(s);
                if (num > 30000 && num < 70000) {
                    const utcDays = Math.floor(num - 25569);
                    const dt = new Date(utcDays * 86400 * 1000);
                    const y = dt.getUTCFullYear();
                    const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
                    const d = String(dt.getUTCDate()).padStart(2, '0');
                    const dateStr = `${y}-${m}-${d}`;
                    return { dateStr, monthStr: `${y}-${m}`, timestamp: new Date(`${dateStr}T12:00:00`).getTime() };
                }
            }
            let m1 = s.match(/(\d{4})[\/\-\.](\d{1,2})[\/\-\.](\d{1,2})/);
            if (m1) {
                const y = m1[1];
                const m = String(m1[2]).padStart(2, '0');
                const d = String(m1[3]).padStart(2, '0');
                const dateStr = `${y}-${m}-${d}`;
                return { dateStr, monthStr: `${y}-${m}`, timestamp: new Date(`${dateStr}T12:00:00`).getTime() };
            }
            let m2 = s.match(/(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](\d{4})/);
            if (m2) {
                let p1 = parseInt(m2[1], 10);
                let p2 = parseInt(m2[2], 10);
                const y = m2[3];
                let day = p1, month = p2;
                if (p2 > 12 && p1 <= 12) { month = p1; day = p2; }
                const m = String(month).padStart(2, '0');
                const d = String(day).padStart(2, '0');
                const dateStr = `${y}-${m}-${d}`;
                return { dateStr, monthStr: `${y}-${m}`, timestamp: new Date(`${dateStr}T12:00:00`).getTime() };
            }
            let m3 = s.match(/^(\d{4})[\/\-\.](\d{1,2})$/);
            if (m3) {
                const y = m3[1];
                const m = String(m3[2]).padStart(2, '0');
                const dateStr = `${y}-${m}-01`;
                return { dateStr, monthStr: `${y}-${m}`, timestamp: new Date(`${dateStr}T12:00:00`).getTime() };
            }
            let m4 = s.match(/^(\d{1,2})[\/\-\.](\d{4})$/);
            if (m4) {
                const m = String(m4[1]).padStart(2, '0');
                const y = m4[2];
                const dateStr = `${y}-${m}-01`;
                return { dateStr, monthStr: `${y}-${m}`, timestamp: new Date(`${dateStr}T12:00:00`).getTime() };
            }
            const arMonths = {
                'يناير': '01', 'فبراير': '02', 'مارس': '03', 'ابريل': '04', 'أبريل': '04',
                'مايو': '05', 'يونيو': '06', 'يوليو': '07', 'اغسطس': '08', 'أغسطس': '08',
                'سبتمبر': '09', 'اكتوبر': '10', 'أكتوبر': '10', 'نوفمبر': '11', 'ديسمبر': '12'
            };
            const yearMatch = s.match(/20\d{2}/);
            const y = yearMatch ? yearMatch[0] : String(now.getFullYear());
            for (const [name, num] of Object.entries(arMonths)) {
                if (s.includes(name)) {
                    const dateStr = `${y}-${num}-01`;
                    return { dateStr, monthStr: `${y}-${num}`, timestamp: new Date(`${dateStr}T12:00:00`).getTime() };
                }
            }
            const shahrMatch = s.match(/شهر\s*(\d{1,2})/);
            if (shahrMatch && parseInt(shahrMatch[1], 10) >= 1 && parseInt(shahrMatch[1], 10) <= 12) {
                const m = String(shahrMatch[1]).padStart(2, '0');
                const dateStr = `${y}-${m}-01`;
                return { dateStr, monthStr: `${y}-${m}`, timestamp: new Date(`${dateStr}T12:00:00`).getTime() };
            }
            return null;
        };

        return tryParseOne(rawVal) || tryParseOne(sheetFallbackStr) || {
            dateStr: defaultDate,
            monthStr: defaultDate.slice(0, 7),
            timestamp: now.getTime()
        };
    };

    const matchRegisteredEmployee = (rawAgentName) => {
        const cleanRaw = String(rawAgentName || '').trim();
        if (!cleanRaw) return '';
        const aliases = new Map([['شهد المهدي','شهد محمود عوض'],['منه سامي','منه الله سامى حافظ']].map(([a,b])=>[normArabic(a),b]));
        const approvedAlias=aliases.get(normArabic(cleanRaw));
        if(approvedAlias){const user=(window.allUsersData||[]).find(u=>u.name===approvedAlias);if(!user)throw new Error('الحساب المعتمد للاسم غير موجود.');return user.name;}
        const normTarget = normArabic(cleanRaw);
        const users = Array.isArray(window.allUsersData) ? window.allUsersData : [];
        const exact = users.find(u => u && u.name && normArabic(u.name) === normTarget);
        if (exact) return exact.name.trim();
        const partial = users.find(u => u && u.name && (normArabic(u.name).includes(normTarget) || normTarget.includes(normArabic(u.name))));
        if (partial && normTarget.length >= 4) return partial.name.trim();
        return cleanRaw;
    };

    const reader = new FileReader();
    reader.onload = async (evt) => {
        try {
            const data = new Uint8Array(evt.target.result);
            const workbook = XLSX.read(data, { type: 'array' });
            const { collection, getDocs, doc, writeBatch, addDoc } = await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js");

            // 1. جلب كافة الوحدات الحالية في قاعدة البيانات (متاح + معلق + محجوز + مباع) لمنع أي تكرار 100%
            const requestedIds = new Set();
            for (const sheetName of workbook.SheetNames) {
                const rows = XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], { header: 1, defval: '' });
                const hi = rows.findIndex(row => row.some(h => ['record id','معرف السجل'].includes(normArabic(h))));
                if (hi < 0) throw new Error('عمود Record ID مطلوب. لا حفظ.');
                const ci = rows[hi].findIndex(h => ['record id','معرف السجل'].includes(normArabic(h)));
                for (const row of rows.slice(hi + 1)) {
                    const id = String(row[ci] ?? '').trim();
                    if (id && !id.includes('/')) requestedIds.add(id);
                }
            }
            if (requestedIds.size > 14) throw new Error('هذه النسخة مخصصة لمراجعة 14 بيعة كحد أقصى.');
            const reviewedSnapshots = [];
            for (const id of requestedIds) reviewedSnapshots.push(await getDoc(doc(db, 'properties', id)));
            const allSnap = { forEach: cb => reviewedSnapshots.filter(d => d.exists()).forEach(cb) };
            const dbPropsByKey = new Map();
            const dbPropsById = new Map();
            const dbPropsCandidates = new Map();

            allSnap.forEach(d => {
                const p = { id: d.id, ...d.data() };
                if (p.status === 'محذوف' || p.isDeleted) return;
                dbPropsById.set(p.id, p);
                const k = `${cleanAreaKey(p.area)}__${cleanCodeKey(p.code)}`;
                if (!dbPropsCandidates.has(k)) dbPropsCandidates.set(k, []);
                dbPropsCandidates.get(k).push(p);
                if (cleanAreaKey(p.area) && cleanCodeKey(p.code)) {
                    const existing = dbPropsByKey.get(k);
                    if (!existing || p.status === 'تم البيع' || p.status === 'تم الحجز') {
                        dbPropsByKey.set(k, p);
                    }
                }
            });

            if (requestedIds.has('reviewed_303d_206')) {
                for (const coll of ['properties','resale']) {
                    const check = await getDocs(query(collection(db,coll),where('area','in',['303د','303 د','303 د '])));
                    if (check.docs.some(d => ['206','6','303(د)206'].includes(cleanCodeKey(d.data().code)))) throw new Error('وحدة303د موجودة أو متشابهة. توقف للمراجعة.');
                }
            }
            const stagedOperations = new Map();
            const touchedMonths = new Set();
            const unknownCampaigns = new Set();

            workbook.SheetNames.forEach(sheetName => {
                const sheet = workbook.Sheets[sheetName];
                const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });
                if (!rows || rows.length < 2) return;

                let headerIdx = -1;
                const colMap = {
                    code: -1, area: -1, sales: -1, sales2: -1, buyer: -1, phone: -1,
                    price: -1, down: -1, date: -1, source: -1, broker: -1, brokerComm: -1,
                    recordId: -1, salesComm: -1, tlComm: -1, team: -1, status: -1, size: -1, floor: -1,
                    unitPrice: -1, plan: -1, maint: -1, garage: -1, campaign: -1
                };

                for (let r = 0; r < Math.min(25, rows.length); r++) {
                    const rowArr = Array.from(rows[r] || [], cell => normArabic(cell));
                    const nonEmpty = rowArr.filter(Boolean).length;
                    if (nonEmpty < 2) continue;

                    const hasCodeOrUnit = rowArr.some(h => h.includes('كود') || h.includes('وحد') || h.includes('شقه') || h.includes('شقة') || h.includes('رقم'));
                    const hasSalesOrBuyerOrPrice = rowArr.some(h => h.includes('سيلز') || h.includes('بائع') || h.includes('موظف') || h.includes('عميل') || h.includes('مشتري') || h.includes('سعر') || h.includes('اجمالي') || h.includes('تاريخ'));

                    if (hasCodeOrUnit && hasSalesOrBuyerOrPrice) {
                        headerIdx = r;
                        rowArr.forEach((h, cIdx) => {
                            if (!h) return;
                            if (h === 'record id' || h === 'معرف السجل') colMap.recordId = cIdx;
                            else if (colMap.code === -1 && (h === 'كود' || h === 'الكود' || h.includes('كود الوحد') || h.includes('رقم الوحد') || h.includes('رقم الشق') || h === 'الوحدة' || h === 'الوحده' || h === 'شقه')) colMap.code = cIdx;
                            else if (colMap.area === -1 && (h.includes('عمار') || h.includes('مبن') || h.includes('منطق') || h.includes('مشروع') || h.includes('برج') || h.includes('قطعه'))) colMap.area = cIdx;
                            else if (colMap.sales2 === -1 && (h.includes('مشترك') || h.includes('سيلز 2') || h.includes('سيلز ثاني') || h.includes('ثاني'))) colMap.sales2 = cIdx;
                            else if (colMap.sales === -1 && (h.includes('سيلز') || h.includes('بائع') || h.includes('مسئول') || h.includes('مسؤول') || h.includes('موظف') || h.includes('بياع'))) colMap.sales = cIdx;
                            else if (colMap.buyer === -1 && (h.includes('عميل') || h.includes('مشتري') || h.includes('متعاقد') || h.includes('حاجز')) && !h.includes('موبايل') && !h.includes('تليفون') && !h.includes('هاتف')) colMap.buyer = cIdx;
                            else if (colMap.phone === -1 && (h.includes('موبايل') || h.includes('تليفون') || h.includes('هاتف') || h.includes('رقمه'))) colMap.phone = cIdx;
                            else if (colMap.salesComm === -1 && (h.includes('عموله السيلز') || h.includes('عمولة السيلز') || h.includes('كوميشن') || h === 'العموله' || h === 'العمولة' || h === 'عموله')) colMap.salesComm = cIdx;
                            else if (colMap.tlComm === -1 && (h.includes('عموله الليدر') || h.includes('عمولة الليدر') || h.includes('عموله التيم'))) colMap.tlComm = cIdx;
                            else if (colMap.brokerComm === -1 && h.includes('عموله') && h.includes('بروكر')) colMap.brokerComm = cIdx;
                            else if (colMap.broker === -1 && (h.includes('اسم البروكر') || h.includes('شركه البروكر') || h === 'البروكر' || h === 'الوسيط')) colMap.broker = cIdx;
                            else if (colMap.source === -1 && (h.includes('مصدر') || h.includes('سورس') || h.includes('نوع البيع'))) colMap.source = cIdx;
                            else if (colMap.campaign === -1 && (h.includes('كامبين') || h.includes('حمله') || h.includes('campaign'))) colMap.campaign = cIdx;
                            else if (colMap.team === -1 && (h.includes('تيم') || h.includes('فريق'))) colMap.team = cIdx;
                            else if (colMap.date === -1 && (h.includes('تاريخ') || h === 'الشهر' || h === 'شهر البيع' || h.includes('وقت'))) colMap.date = cIdx;
                            else if (colMap.down === -1 && (h.includes('مقدم') || h.includes('مدفوع') || h.includes('جديه') || h.includes('عربون'))) colMap.down = cIdx;
                            else if (colMap.unitPrice === -1 && h.includes('سعر المتر')) colMap.unitPrice = cIdx;
                            else if (colMap.price === -1 && (h.includes('اجمالي') || h.includes('سعر البيع') || h.includes('قيمه') || h === 'السعر' || h === 'سعر الوحدة' || h === 'سعر الوحده')) colMap.price = cIdx;
                            else if (colMap.status === -1 && h.includes('حال')) colMap.status = cIdx;
                            else if (colMap.size === -1 && h.includes('مساح')) colMap.size = cIdx;
                            else if (colMap.floor === -1 && h.includes('دور') && !h.includes('رخص')) colMap.floor = cIdx;
                            else if (colMap.plan === -1 && (h.includes('سداد') || h.includes('طريقه الدفع'))) colMap.plan = cIdx;
                            else if (colMap.maint === -1 && h.includes('صيان')) colMap.maint = cIdx;
                            else if (colMap.garage === -1 && h.includes('جراج')) colMap.garage = cIdx;
                        });
                        break;
                    }
                }

                if (headerIdx === -1) return;

                for (let r = headerIdx + 1; r < rows.length; r++) {
                    const row = rows[r];
                    if (!row || row.length === 0) continue;

                    let rawCode = colMap.code !== -1 ? String(row[colMap.code] ?? '').trim() : '';
                    let rawArea = colMap.area !== -1 ? String(row[colMap.area] ?? '').trim() : '';

                    if (!rawArea && rawCode && /[\-\/]/.test(rawCode)) {
                        const parts = rawCode.split(/[\-\/]/).map(s => s.trim()).filter(Boolean);
                        if (parts.length >= 2) {
                            rawArea = parts[0];
                            rawCode = parts.slice(1).join(' - ');
                        }
                    }
                    if (!rawArea && /\d/.test(sheetName) && !sheetName.includes('شهر') && !sheetName.includes('Sheet')) {
                        rawArea = sheetName.trim();
                    }

                    if (!rawCode && !rawArea) continue;
                    const normCodeCheck = normArabic(rawCode);
                    if (normCodeCheck.includes('اجمالي') || normCodeCheck.includes('مجموع') || normCodeCheck === 'كود') continue;

                    let targetStatus = 'تم البيع';
                    if (colMap.status !== -1) {
                        const stRaw = normArabic(row[colMap.status]);
                        if (stRaw) {
                            if (stRaw.includes('غير متاح') || stRaw.includes('معلق') || stRaw.includes('شريك') || stRaw === 'متاح' || stRaw.includes('متاح للبيع')) {
                                continue;
                            }
                            if (stRaw.includes('حجز') || stRaw.includes('محجوز')) {
                                targetStatus = 'تم الحجز';
                            } else if (stRaw.includes('بيع') || stRaw.includes('مباع') || stRaw.includes('تعاقد')) {
                                targetStatus = 'تم البيع';
                            }
                        }
                    }

                    const normalizedArea = typeof window.normalizeBuildingAreaName === 'function'
                        ? window.normalizeBuildingAreaName(rawArea || 'عام')
                        : (rawArea || 'عام').trim();
                    const finalCode = rawCode || '-';
                    const matchKey = `${cleanAreaKey(normalizedArea)}__${cleanCodeKey(finalCode)}`;

                    const existingStaged = stagedOperations.get(matchKey);
                    const targetId = colMap.recordId !== -1 ? String(row[colMap.recordId] ?? '').trim() : '';
                    // This reviewed route never guesses among duplicates or creates units with default metadata.
                    if (!targetId || targetId.includes('/')) throw new Error(`الصف ${r + 1}: معرف السجل مطلوب. لا حفظ ولا إنشاء تلقائي.`);
                    let selected = dbPropsById.get(targetId);
                    const isReviewedNewResale = targetId === 'reviewed_303d_206';
                    if (isReviewedNewResale) {
                        if (selected) throw new Error('معرف إضافة303د موجود بالفعل. راجع السجل قبل إعادة المحاولة.');
                        if (cleanAreaKey(normalizedArea) !== cleanAreaKey('303د') || cleanCodeKey(finalCode) !== '206' || Number(row[colMap.size]) !== 71 || parseMoneySmart(row[colMap.price]) !== 1750000) throw new Error('بيانات إضافة303د لا تطابق المصدر المعتمد.');
                        selected = { id:targetId,area:'303د',code:'206',size:71,price:1750000,unitPrice:24647.88732,floor:'اول علوي إداري',finish:'تشطيب كامل',paymentPlan:'كاش',unitType:'إداري',isResale:true,isResaleOnly:true,isResaleObj:true };
                    }
                    if (!selected || `${cleanAreaKey(selected.area)}__${cleanCodeKey(selected.code)}` !== matchKey) {
                        throw new Error(`الصف ${r + 1}: المعرف لا يطابق العمارة والكود. توقف بدون حفظ.`);
                    }
                    if (existingStaged || Array.from(stagedOperations.values()).some(op => op.docId === targetId)) {
                        throw new Error(`الصف ${r + 1}: تكرار الوحدة داخل الملف. توقف بدون حفظ.`);
                    }
                    const existingDb = selected;

                    let rawSales1 = colMap.sales !== -1 ? String(row[colMap.sales] ?? '').trim() : '';
                    let rawSales2 = colMap.sales2 !== -1 ? String(row[colMap.sales2] ?? '').trim() : '';

                    if (!rawSales1 && existingDb && existingDb.salesName) {
                        rawSales1 = existingDb.salesName;
                    }

                    let parsedAgents = [];
                    if (rawSales1) {
                        parsedAgents = rawSales1.split(/[\s]*[\+\/،,&][\s]*|[\s]+و[\s]+/).map(n => matchRegisteredEmployee(n)).filter(Boolean);
                    }
                    if (rawSales2) {
                        const secondMatched = matchRegisteredEmployee(rawSales2);
                        if (secondMatched && !parsedAgents.includes(secondMatched)) parsedAgents.push(secondMatched);
                    }

                    const primarySales = parsedAgents[0] || 'غير محدد';
                    const secondSales = parsedAgents[1] || '';
                    const fullSalesName = (primarySales && secondSales) ? `${primarySales} + ${secondSales}` : primarySales;

                    const buyerName = (colMap.buyer !== -1 && String(row[colMap.buyer] ?? '').trim())
                        ? String(row[colMap.buyer]).trim()
                        : ((existingDb && existingDb.buyerName) ? existingDb.buyerName : 'عميل تعاقد');
                    const buyerPhone = (colMap.phone !== -1 && String(row[colMap.phone] ?? '').trim())
                        ? toEngDigits(String(row[colMap.phone]).trim())
                        : ((existingDb && existingDb.buyerPhone) ? existingDb.buyerPhone : '-');

                    const rawDateVal = colMap.date !== -1 ? row[colMap.date] : ((existingDb && (existingDb.statusDate || existingDb.saleDate || existingDb.date)) || '');
                    const parsedDate = parseSaleDateSmart(rawDateVal, sheetName);
                    touchedMonths.add(parsedDate.monthStr);

                    const sizeVal = colMap.size !== -1 && parseFloat(toEngDigits(row[colMap.size])) > 0
                        ? parseFloat(toEngDigits(row[colMap.size]))
                        : (existingDb ? (Number(existingDb.size) || 0) : 0);
                    const unitPriceVal = colMap.unitPrice !== -1 ? parseMoneySmart(row[colMap.unitPrice]) : (existingDb ? (Number(existingDb.unitPrice) || 0) : 0);
                    let totalPrice = colMap.price !== -1 ? parseMoneySmart(row[colMap.price]) : 0;
                    if (totalPrice <= 0 && existingDb) {
                        totalPrice = Number(existingDb.priceAtSale) || Number(existingDb.price) || 0;
                    }
                    if (totalPrice <= 0 && sizeVal > 0 && unitPriceVal > 0) {
                        totalPrice = Math.round(sizeVal * unitPriceVal);
                    }

                    const downPaymentVal = existingDb && existingDb.downPaymentReceived !== undefined && existingDb.downPaymentReceived !== null ? (Number(existingDb.downPaymentReceived) || 0) : (colMap.down !== -1 ? parseMoneySmart(row[colMap.down]) : 0);

                    const explicitTeam = colMap.team !== -1 ? String(row[colMap.team] ?? '').trim() : '';
                    const team1Snap = typeof window.resolveAgentTeamSnapshot === 'function'
                        ? window.resolveAgentTeamSnapshot(primarySales)
                        : { teamId: '', teamName: 'بدون تيم' };
                    const team2Snap = (secondSales && typeof window.resolveAgentTeamSnapshot === 'function')
                        ? window.resolveAgentTeamSnapshot(secondSales)
                        : { teamId: '', teamName: '' };

                    const finalTeamName = explicitTeam || (team1Snap.teamName !== 'بدون تيم' ? team1Snap.teamName : ((existingDb && existingDb.dealTeamName) || 'بدون تيم'));
                    const finalTeamId = team1Snap.teamId || ((existingDb && existingDb.dealTeamId) || '');

                    const rawSourceStr = colMap.source !== -1 ? normArabic(row[colMap.source]) : '';
                    const brokerName = colMap.broker !== -1 ? String(row[colMap.broker] ?? '').trim() : ((existingDb && existingDb.brokerName) || '');
                    const brokerComm = colMap.brokerComm !== -1 ? parseMoneySmart(row[colMap.brokerComm]) : ((existingDb && Number(existingDb.brokerCommission)) || 0);

                    let commSource = (existingDb && existingDb.commissionSource) || 'company';
                    if (rawSourceStr.includes('دايركت') || rawSourceStr.includes('شخصي') || rawSourceStr.includes('personal')) {
                        commSource = 'personal';
                    } else if (rawSourceStr.includes('بروكر') || rawSourceStr.includes('غير مباشر') || rawSourceStr.includes('وسيط') || brokerName) {
                        commSource = 'indirect';
                    } else if (rawSourceStr.includes('تارجت فقط') || rawSourceStr.includes('بدون عموله')) {
                        commSource = 'board';
                    } else if (rawSourceStr.includes('مجلس')) {
                        commSource = 'board';
                    } else if (rawSourceStr.includes('شركه') || rawSourceStr.includes('مباشر')) {
                        commSource = 'company';
                    }

                    const rawCampaign = colMap.campaign !== -1 ? String(row[colMap.campaign] ?? '').trim() : '';
                    let finalCampaign = '';
                    if (rawCampaign && commSource === 'company') {
                        const knownCampaigns = Array.isArray(window.savedCampaignsStore) ? window.savedCampaignsStore : [];
                        const normRaw = normArabic(rawCampaign);
                        const matched = knownCampaigns.find(c => c && normArabic(c) === normRaw);
                        if (matched) {
                            finalCampaign = matched.trim();
                        } else {
                            finalCampaign = rawCampaign;
                            unknownCampaigns.add(rawCampaign);
                        }
                    }

                    const rates = (window.COMMISSION_RATES && window.COMMISSION_RATES[commSource])
                        ? window.COMMISSION_RATES[commSource]
                        : (commSource === 'board' || commSource === 'target_only' ? { sales: 0, tl: 0 } : { sales: 8000, tl: 4000 });

                    const commLabels = {
                        company: 'مباشر (شركة)',
                        personal: 'دايركت شخصي',
                        indirect: 'غير مباشر (بروكر)',
                        target_only: '🎯 تارجت فقط (بدون عمولة)',
                        board: 'مجلس الإدارة (تارجت للسيلز فقط، بدون عمولة)'
                    };

                    const millions = totalPrice / 1000000;
                    const explicitSalesComm = colMap.salesComm !== -1 ? parseMoneySmart(row[colMap.salesComm]) : 0;
                    const explicitTLComm = colMap.tlComm !== -1 ? parseMoneySmart(row[colMap.tlComm]) : 0;

                    const finalSalesComm = (commSource === 'board' || commSource === 'target_only') ? 0 : (explicitSalesComm > 0 ? explicitSalesComm : Math.round(millions * rates.sales));
                    const finalTLComm = explicitTLComm > 0 ? explicitTLComm : Math.round(millions * rates.tl);

                    const isShared = Boolean(secondSales);
                    const sharedTargetPct = isShared ? 50 : 100;
                    const sharedCommPct = isShared ? 50 : 100;
                    const sales1CommAmt = isShared ? Math.round(finalSalesComm * 0.5) : finalSalesComm;
                    const sales2CommAmt = isShared ? Math.round(finalSalesComm * 0.5) : 0;

                    const saleFields = {
                        code: (existingDb && existingDb.code) ? existingDb.code : finalCode,
                        area: existingDb ? existingDb.area : normalizedArea,
                        status: targetStatus,
                        buyerName: buyerName,
                        buyerPhone: buyerPhone,
                        salesName: fullSalesName,
                        agentName: fullSalesName,
                        teamName: finalTeamName,
                        dealTeamId: finalTeamId,
                        dealTeamName: finalTeamName,
                        secondDealTeamId: team2Snap.teamId || '',
                        secondDealTeamName: team2Snap.teamName || '',
                        commissionSource: commSource,
                        commissionSourceLabel: commLabels[commSource] || 'مباشر (شركة)',
                        sharedFirstPct: sharedTargetPct,
                        sharedCommFirstPct: sharedCommPct,
                        sales1Comm: sales1CommAmt,
                        sales2Comm: sales2CommAmt,
                        statusDate: parsedDate.dateStr,
                        date: parsedDate.dateStr,
                        saleDate: parsedDate.dateStr,
                        statusMonth: parsedDate.monthStr,
                        month: parsedDate.monthStr,
                        saleMonth: parsedDate.monthStr,
                        statusTimestamp: existingDb.statusDate === parsedDate.dateStr && existingDb.statusTimestamp !== undefined ? existingDb.statusTimestamp : parsedDate.timestamp,
                        priceAtSale: totalPrice,
                        downPaymentReceived: downPaymentVal,
                        salesComm: finalSalesComm,
                        commission: finalSalesComm,
                        salesCommission: finalSalesComm,
                        agentCommission: finalSalesComm,
                        comm: finalSalesComm,
                        sComm: finalSalesComm,
                        tlComm: finalTLComm,
                        tlCommission: finalTLComm,
                        teamCommission: finalTLComm,
                        brokerName: brokerName || existingDb.brokerName || '',
                        brokerCommission: brokerComm > 0 ? brokerComm : (existingDb.brokerCommission || 0),
                        companyCampaignName: finalCampaign
                    };

                    ['teamName','dealTeamId','dealTeamName','secondDealTeamId','secondDealTeamName','sharedFirstPct','sharedCommFirstPct','sales1Comm','sales2Comm'].forEach(k => {
                        if (Object.prototype.hasOwnProperty.call(existingDb,k)) saleFields[k] = existingDb[k]; else delete saleFields[k];
                    });
                    if (totalPrice > 0 && (!existingDb || !Number(existingDb.price))) {
                        saleFields.price = totalPrice;
                    }
                    const firstPct = Number.isFinite(Number(existingDb.sharedCommFirstPct)) ? Number(existingDb.sharedCommFirstPct) : 100;
                    if (Object.prototype.hasOwnProperty.call(existingDb,'sales1Comm')) saleFields.sales1Comm = Math.round(finalSalesComm * firstPct / 100);
                    if (Object.prototype.hasOwnProperty.call(existingDb,'sales2Comm')) saleFields.sales2Comm = finalSalesComm - (saleFields.sales1Comm ?? finalSalesComm);
                    if (sizeVal > 0) saleFields.size = sizeVal;
                    if (unitPriceVal > 0) saleFields.unitPrice = unitPriceVal;
                    // Preserve existing floor metadata.
                    if (colMap.plan !== -1 && String(row[colMap.plan] ?? '').trim()) saleFields.paymentPlan = String(row[colMap.plan]).trim();
                    if (colMap.maint !== -1 && parseMoneySmart(row[colMap.maint]) > 0) saleFields.maintenancePrice = parseMoneySmart(row[colMap.maint]);
                    if (colMap.garage !== -1 && parseMoneySmart(row[colMap.garage]) > 0) saleFields.garagePrice = parseMoneySmart(row[colMap.garage]);

                    if (existingDb && existingDb.id) {
                        stagedOperations.set(matchKey, {
                            type: isReviewedNewResale ? 'create' : 'update',
                            ref: isReviewedNewResale ? doc(db,'properties',targetId) : undefined,
                            docId: existingDb.id,
                            wasStatus: existingStaged ? existingStaged.wasStatus : existingDb.status,
                            before: isReviewedNewResale ? null : (existingStaged ? existingStaged.before : { ...existingDb }),
                            data: { ...existingDb, ...saleFields }
                        });
                    } else {
                        const newAutoId = 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 12);
                        const newDocRef = doc(db, 'properties', newAutoId);
                        stagedOperations.set(matchKey, {
                            type: 'create',
                            docId: newDocRef.id,
                            ref: newDocRef,
                            wasStatus: 'غير مسجلة',
                            before: existingStaged ? existingStaged.before : null,
                            data: {
                                id: newDocRef.id,
                                size: sizeVal || 0,
                                floor: (colMap.floor !== -1 && String(row[colMap.floor] ?? '').trim()) || '-',
                                licenseFloor: '',
                                view: '-',
                                finishType: 'طوب أحمر',
                                paymentPlan: (colMap.plan !== -1 && String(row[colMap.plan] ?? '').trim()) || '-',
                                maintenancePrice: colMap.maint !== -1 ? parseMoneySmart(row[colMap.maint]) : 0,
                                garagePrice: colMap.garage !== -1 ? parseMoneySmart(row[colMap.garage]) : 0,
                                unitPrice: unitPriceVal || (sizeVal > 0 ? Math.round(totalPrice / sizeVal) : 0),
                                price: totalPrice,
                                ...saleFields
                            }
                        });
                    }
                }
            });

            if (stagedOperations.size === 0) {
                if (window.hideLoader) window.hideLoader();
                return alert('⚠️ لم يتم العثور على صفوف مبيعات صالحة في الشيت!\nتأكد من وجود أعمدة مثل: (العمارة، الكود، اسم السيلز، اسم العميل، السعر، التاريخ).');
            }

            // Read and stage resale alongside its existing mirror. Inventory asking price is preserved.
            for (const op of stagedOperations.values()) {
                const rSnap = await getDoc(doc(db, 'resale', op.docId));
                const flagged = op.before && (op.before.isResaleOnly || op.before.isResale || op.before.isResaleObj);
                if (op.type === 'create' && op.docId === 'reviewed_303d_206') {
                    if (rSnap.exists()) throw new Error('سجل الريسيل الجديد موجود. توقف للمراجعة.');
                    op.resaleBefore = null; op.resaleAfter = { ...op.data }; delete op.resaleAfter.id;
                    continue;
                }
                if (flagged && !rSnap.exists()) throw new Error('سجل الريسيل المرتبط غير موجود. توقف بدون حفظ.');
                if (rSnap.exists()) {
                    const rb = rSnap.data();
                    const schedule = op.before.installmentsSchedule;
                    if (Array.isArray(schedule) && schedule.length && Math.round(schedule.reduce((n,x)=>n+Number(x.amount||0),0) + Number(op.data.downPaymentReceived||0)) !== Math.round(Number(op.data.priceAtSale||0))) {
                        const legacyTotal = Math.round(schedule.reduce((n,x)=>n+Number(x.amount||0),0));
                        if (op.docId === 'ssu5ROmFQN0OGJIP77mY' && Number(op.data.priceAtSale) === 1850000 && legacyTotal === 1875000 && Number(op.data.downPaymentReceived||0) === 0) {
                            op.legacyScheduleAcknowledgmentRequired = true;
                        } else {
                            throw new Error('الريسيل: قيمة البيع لا تطابق مجموع الأقساط والمقدم. يلزم حسم الفرق قبل الحفظ، ولن تتغير الأقساط.');
                        }
                    }
                    if (cleanAreaKey(rb.area) !== cleanAreaKey(op.data.area) || Number(rb.size) !== Number(op.before.size)) {
                        throw new Error('هوية الريسيل المرتبط لا تطابق الوحدة. توقف بدون حفظ.');
                    }
                    const syncKeys = ['status','buyerName','buyerPhone','salesName','agentName','teamName','dealTeamId','dealTeamName',
                        'secondDealTeamId','secondDealTeamName','commissionSource','commissionSourceLabel','sharedFirstPct','sharedCommFirstPct',
                        'sales1Comm','sales2Comm','statusDate','date','saleDate','statusMonth','month','saleMonth','statusTimestamp','priceAtSale',
                        'downPaymentReceived','salesComm','commission','salesCommission','agentCommission','comm','sComm','tlComm','tlCommission',
                        'teamCommission','brokerName','brokerCommission','companyCampaignName'];
                    const ra = { ...rb };
                    syncKeys.forEach(k => { if (!['teamName','dealTeamId','dealTeamName','secondDealTeamId','secondDealTeamName','sharedFirstPct','sharedCommFirstPct','sales1Comm','sales2Comm'].includes(k) && op.data[k] !== undefined && (Object.prototype.hasOwnProperty.call(rb,k) || k === 'priceAtSale')) ra[k] = op.data[k]; });
                    op.resaleBefore = rb; op.resaleAfter = ra;
                }
            }

            let closedInventoryCount = 0;
            let mergedExistingSoldCount = 0;
            let createdNewSoldCount = 0;

            stagedOperations.forEach(op => {
                if (op.type === 'create') createdNewSoldCount++;
                else if (op.wasStatus === 'تم البيع' || op.wasStatus === 'تم الحجز') mergedExistingSoldCount++;
                else closedInventoryCount++;
            });

            const summaryMsg = `📊 تقرير الفحص الذكي لشيت المبيعات قبل الاعتماد:\n` +
                `━━━━━━━━━━━━━━━━━━━━\n` +
                `✅ إجمالي البيعات المكتشفة: (${stagedOperations.size}) وحدة\n` +
                `🔒 شقق مفتوحة في الإنفنتوري سيتم تقفيلها وتسجيل بيعتها: (${closedInventoryCount})\n` +
                `🔄 بيعات مسجلة مسبقاً سيتم دمج وتحديث بياناتها بدون تكرار: (${mergedExistingSoldCount})\n` +
                `✨ بيعات قديمة جديدة سيتم إضافتها للنظام والتقارير: (${createdNewSoldCount})\n` +
                `📅 الشهور المكتشفة: (${Array.from(touchedMonths).sort().join(' ، ')})\n` +
                (unknownCampaigns.size > 0 ? `📢 كامبينات مش مسجلة عندك هتتسجل باسمها زي ما هو ومحتاجة مراجعتك: (${Array.from(unknownCampaigns).join(' ، ')})\n` : '') +
                `━━━━━━━━━━━━━━━━━━━━\n` +
                `هل تريد اعتماد وحفظ هذه المبيعات الآن؟`;

            if (!(await window.reviewSalesImportChanges(summaryMsg, Array.from(stagedOperations.values())))) {
                if (window.hideLoader) window.hideLoader();
                return;
            }

            const importId = 'imp_' + Date.now();
            // 🔒 قفل ضد الاستيراد/التراجع المتزامن (يُتخطى تلقائياً بعد 10 دقايق لو العملية السابقة ماتت في النص)
            const lockRef = doc(db, 'import_locks', 'properties');
            const lockToken = importId + '__' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
            try {
                await window.__importLockAcquire(lockRef, lockToken, window.currentUserName || window.loggedInUserName || '');
            } catch (lockErr) {
                if (window.hideLoader) window.hideLoader();
                if (String(lockErr && lockErr.message) === 'IMPORT_LOCKED') {
                    return alert('⏳ فيه استيراد أو تراجع شغال حالياً على الإنفنتوري. استنى لما يخلص وبعدين حاول تاني.');
                }
                console.error('Import lock failed; aborting before any change:', lockErr);
                return alert('⛔ تم إيقاف الاستيراد قبل أي تغيير: تعذّر حجز قفل الاستيراد.\nلم يتم تعديل أو إضافة أي سجل إطلاقاً.');
            }

            let appliedCount = 0;
            const appliedIds = new Set();
            let lockLost = false;
            const skippedDuringImport = [];

            try {
            // 💾 نسخة التراجع (مؤقتة لمرحلة الاختبار) — حفظ إجباري قبل أي تعديل: لو تعذّر الحفظ يتوقف الاستيراد بالكامل بدون لمس أي سجل
            const entries = [];
            stagedOperations.forEach(op => {
                const { id, path, ...afterClean } = op.data;
                const beforeClean = op.before ? (() => { const { id, path, ...b } = op.before; return b; })() : null;
                entries.push({ docId: op.docId, before: beforeClean, after: { ...afterClean }, ...(op.resaleAfter ? { resaleBefore: op.resaleBefore, resaleAfter: op.resaleAfter } : {}) });
            });
            const backupChunkIds = [];
            try {
                const CHUNK = 150;
                for (let i = 0; i < entries.length; i += CHUNK) {
                    const ref = await addDoc(collection(db, 'import_backups'), {
                        importId,
                        createdAt: new Date().toISOString(),
                        by: window.currentUserName || window.loggedInUserName || '',
                        byUid: (auth.currentUser && auth.currentUser.uid) || '',
                        totalCount: entries.length,
                        chunkIndex: Math.floor(i / CHUNK),
                        undone: false,
                        status: 'pending',
                        entries: window.salesImportWritableImage(entries.slice(i, i + CHUNK))
                    });
                    const verifyBackup = await getDoc(doc(db, 'import_backups', ref.id));
                    if (!verifyBackup.exists() || !window.salesImportImagesEqual(verifyBackup.data().entries, entries.slice(i, i + CHUNK))) {
                        throw new Error('BACKUP_READBACK_FAILED');
                    }
                    backupChunkIds.push(ref.id);
                }
            } catch (e) {
                console.error('Import recovery backup failed; aborting before any change:', e);
                if (window.hideLoader) window.hideLoader();
                return alert('⛔ تم إيقاف الاستيراد قبل أي تغيير: تعذّر حفظ نسخة التراجع (import_backups).\nلم يتم تعديل أو إضافة أي سجل إطلاقاً.\nلم يتم التحقق من صلاحية الاسترجاع. راجع سبب فشل النسخة قبل إعادة المحاولة.');
            }

            // ✍️ كل سجل يتكتب داخل transaction: لو السجل اتعدل بين الفحص والحفظ يتخطى ويتحذرلك بدل ما تضيع تعديلات الموظفين
            const entryByDocId = new Map(entries.map(en => [en.docId, en]));
            const fullDocMatch = window.salesImportImagesEqual;
                for (const op of stagedOperations.values()) {
                    const ref = op.type === 'update' ? doc(db, 'properties', op.docId) : op.ref;
                    const { id, ...cleanPayload } = op.data;
                    try {
                        const outcome = await runTransaction(db, async (tx) => {
                            await window.__importLockFence(tx, lockRef, lockToken);
                            const curSnap = await tx.get(ref);
                            const cur = curSnap.exists() ? curSnap.data() : null;
                            let resaleRef = null;
                            if (op.resaleAfter) {
                                resaleRef = doc(db, 'resale', op.docId);
                                const rs = await tx.get(resaleRef);
                                if (op.resaleBefore === null ? rs.exists() : (!rs.exists() || !fullDocMatch(rs.data(), op.resaleBefore))) return 'changed';
                            }
                            if (op.type === 'update') {
                                if (!cur) return 'missing';
                                const staged = entryByDocId.get(op.docId);
                                if (!staged || !fullDocMatch(cur, staged.before)) return 'changed';
                                tx.update(ref, window.salesImportWritableImage(cleanPayload));
                                if (resaleRef) tx.set(resaleRef, window.salesImportWritableImage(op.resaleAfter));
                                return 'applied';
                            }
                            if (cur) return 'changed';
                            tx.set(ref, window.salesImportWritableImage(cleanPayload));
                            if (resaleRef) tx.set(resaleRef,window.salesImportWritableImage(op.resaleAfter));
                            return 'applied';
                        });
                        if (outcome === 'applied') { appliedCount++; appliedIds.add(op.docId); }
                        else skippedDuringImport.push(op.docId);
                    } catch (recErr) {
                        if (String(recErr && recErr.message) === 'LOCK_LOST') { lockLost = true; break; }
                        console.warn('Import record failed, skipped:', op.docId, recErr);
                        skippedDuringImport.push(op.docId);
                    }
                }

                for (const bcId of backupChunkIds) {
                    try { await updateDoc(doc(db, 'import_backups', bcId), { status: 'applied', appliedCount, skippedCount: skippedDuringImport.length, skippedDocIds: skippedDuringImport.slice(0, 200) }); } catch (e2) {}
                }
            } finally {
                try { await window.__importLockRelease(lockRef, lockToken); } catch (unlockErr) {}
            }
            if (lockLost) {
                if (window.hideLoader) window.hideLoader();
                return alert('⚠️ اتقطع قفل الاستيراد لأن عملية تانية بدأت. السجلات اللي اتحفظت قبل الانقطاع محفوظة ومسجلة في نسخة التراجع. راجع الوضع وأعد المحاولة.');
            }

            const byIdMap = new Map();
            (window.dataStore || []).forEach(p => { if (p && p.id) byIdMap.set(p.id, p); });
            stagedOperations.forEach(op => {
                if (!appliedIds.has(op.docId)) return;
                if (op.resaleAfter && Array.isArray(window.resaleStore)) {
                    const ri = window.resaleStore.findIndex(r => r.id === op.docId);
                    if (ri >= 0) window.resaleStore[ri] = { id: op.docId, ...op.resaleAfter }; else window.resaleStore.push({id:op.docId,...op.resaleAfter});
                }
                byIdMap.set(op.docId, { id: op.docId, ...op.data });
                if (window.soldAndBookedCache instanceof Map) {
                    window.soldAndBookedCache.set(op.docId, { id: op.docId, ...op.data });
                }
            });
            window.dataStore = Array.from(byIdMap.values());

            if (!Array.isArray(window.selectedMonthsForReport)) window.selectedMonthsForReport = [];
            touchedMonths.forEach(m => {
                if (m && !window.selectedMonthsForReport.includes(m)) {
                    window.selectedMonthsForReport.push(m);
                }
            });

            try {
                for (let i = localStorage.length - 1; i >= 0; i--) {
                    const k = localStorage.key(i);
                    if (k && (k.startsWith('aqari_demo1e387::aqari_fcache_v3_') || k.startsWith('aqari_demo1e387::aqari_sold_booked_cache_'))) {
                        localStorage.removeItem(k);
                    }
                }
            } catch (err) {}

            if (window.renderBuildingTabs) window.renderBuildingTabs();
            if (window.renderTable) window.renderTable();
            if (window.populateMonthFilters) window.populateMonthFilters();
            if (window.updateReportData) window.updateReportData();

            alert(`🎉 تم استيراد ودمج (${appliedCount}) بيعة بنجاح!\n\n🔒 تم تقفيل (${closedInventoryCount}) شقة في الإنفنتوري\n🔄 تم دمج (${mergedExistingSoldCount}) بيعة بدون تكرار\n✨ تم إضافة (${createdNewSoldCount}) بيعة تاريخية جديدة\n↩️ نسخة التراجع عن الرفعة دي محفوظة (زرار التراجع في الأدوات)` + (skippedDuringImport.length > 0 ? `\n⚠️ اتخطى (${skippedDuringImport.length}) سجل لأنهم اتعدلوا أثناء الاستيراد — راجعهم وأعد المحاولة` : ''));
        } catch (err) {
            console.error('Sales Excel Import Error:', err);
            alert('❌ حدث خطأ أثناء قراءة شيت المبيعات: ' + err.message);
        } finally {
            if (window.hideLoader) window.hideLoader();
            if (e && e.target) e.target.value = '';
        }
    };
    reader.readAsArrayBuffer(file);
};


// ============================================================================
// إعادة التحقق من صفقات الشهور المعروضة في التقرير الإداري الشامل
// الهدف: أي جهاز يفتح التقرير يطابق صفقات الشهر مع السيرفر، حتى لو فاته إشعار تعديل
// (مثلاً إضافة تيم تاني على بيعة مشتركة) وعنده نسخة قديمة في الكاش.
// التكلفة: قراءات = عدد المستندات المطابقة لاستعلامي (date, statusDate) للشهر، مرة كل ٥ دقايق للشهر لكل جهاز.
// الاستبدال كامل بالـ id (مش دمج حقول)، والصفقة اللي كانت في الكاش لهذا الشهر ومش راجعة تتفحص بقراءة واحدة.
// ============================================================================
window.REPORT_REVAL_THROTTLE_MS = 5 * 60 * 1000;
window.__reportRevalInflight = window.__reportRevalInflight || new Map();

window.revalidateReportMonths = async (months, options = {}) => {
    const THROTTLE = options.throttleMs !== undefined ? options.throttleMs : window.REPORT_REVAL_THROTTLE_MS;
    const LS_KEY = 'aqari_demo1e387::aqari_report_reval_v1';
    const SOLD_KEY = 'aqari_demo1e387::aqari_sold_booked_cache_v5';
    const isDeal = (p) => p && (p.status === 'تم البيع' || p.status === 'تم الحجز');
    const effMonth = (p) => String(p.statusDate || p.date || p.saleDate || '').slice(0, 7);

    const list = Array.from(new Set((months || []).filter(m => /^\d{4}-\d{2}$/.test(String(m)))));
    const stamps = (() => { try { return JSON.parse(localStorage.getItem(LS_KEY) || '{}'); } catch (_) { return {}; } })();
    const now = Date.now();
    const jobs = [];
    list.forEach(m => {
        if (window.__reportRevalInflight.has(m)) { jobs.push(window.__reportRevalInflight.get(m)); return; }
        if (!options.force && stamps[m] && now - stamps[m] < THROTTLE) return;
        const p = (async () => {
            const stats = { month: m, reads: 0, replaced: 0, removed: 0, checkedStale: 0, ok: false };
            try {
                const fs = options.firestore || await import("https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js?real=1");
                const database = options.db || db;
                const col = fs.collection(database, 'properties');
                const range = (f) => fs.query(col, fs.where(f, '>=', m), fs.where(f, '<=', m + '\uf8ff'));
                const [s1, s2] = await Promise.all([fs.getDocs(range('date')), fs.getDocs(range('statusDate'))]);
                stats.reads += Math.max(s1.size, 1) + Math.max(s2.size, 1);
                const fresh = new Map();
                [s1, s2].forEach(s => s.docs.forEach(d => fresh.set(d.id, { id: d.id, ...d.data() })));

                if (!(window.soldAndBookedCache instanceof Map)) {
                    // بعض المسارات القديمة بتخلي الكاش مصفوفة: نحوله لـ Map من غير ما نفقد محتواه
                    const m0 = new Map();
                    if (Array.isArray(window.soldAndBookedCache)) window.soldAndBookedCache.forEach(p0 => { if (p0 && p0.id) m0.set(p0.id, p0); });
                    window.soldAndBookedCache = m0;
                }
                const cached = new Map();
                (window.dataStore || []).forEach(p0 => { if (isDeal(p0) && effMonth(p0) === m) cached.set(p0.id, p0); });
                window.soldAndBookedCache.forEach((p0, id) => { if (isDeal(p0) && effMonth(p0) === m) cached.set(id, p0); });

                // صفقات كانت في الكاش لهذا الشهر وما رجعتش في النتيجة: اتنقلت شهر، اتحذفت، أو حالتها اتغيرت
                const missing = Array.from(cached.keys()).filter(id => !fresh.has(id));
                for (const id of missing) {
                    stats.checkedStale++;
                    const snap = await fs.getDoc(fs.doc(database, 'properties', id));
                    stats.reads += 1;
                    if (snap.exists()) fresh.set(id, { id, ...snap.data() });
                    else { fresh.set(id, null); }
                }

                // تحديث نسخ الكاش الوسيط (aqari_fcache_v3_*) بنفس النسخة الجديدة، بصفر قراءات إضافية.
                // من غير كده أي إعادة جلب لاحقة (انتهاء 6 ساعات أو إشعار بيع/حجز) كانت بترجّع النسخة القديمة من الكاش الوسيط وتمسح التصحيح.
                try {
                    const PREFIX = 'aqari_demo1e387::aqari_fcache_v3_';
                    const san = (o) => {
                        if (o === undefined) return null;
                        if (!o || typeof o !== 'object') return o;
                        if (typeof o.toDate === 'function' && typeof o.seconds === 'number') return { seconds: o.seconds, nanoseconds: o.nanoseconds || 0 };
                        if (o._methodName) return undefined;
                        if (Array.isArray(o)) return o.map(san);
                        const out = {};
                        for (const k of Object.keys(o)) { const v = san(o[k]); if (v !== undefined) out[k] = v; }
                        return out;
                    };
                    const keys = [];
                    for (let i = 0; i < localStorage.length; i++) {
                        const k = localStorage.key(i);
                        if (k && (k.startsWith(PREFIX + 'col:properties') || k.startsWith(PREFIX + 'doc:properties/'))) keys.push(k);
                    }
                    keys.forEach(k => {
                        const logical = k.slice(PREFIX.length);
                        const entry = JSON.parse(localStorage.getItem(k) || 'null');
                        if (!entry) return;
                        let changed = false;
                        if (entry.isDoc) {
                            const did = logical.slice('doc:properties/'.length);
                            if (fresh.has(did)) {
                                const f0 = fresh.get(did);
                                entry.exists = !!f0; entry.data = f0 ? san(f0) : null; changed = true;
                            }
                        } else if (Array.isArray(entry.docs)) {
                            // قائمة الحالات اللي الاستعلام بيجيبها (لو معروفة): استعلام status in [...] أو كل properties
                            let statuses = null;
                            const m = logical.match(/^col:properties\|w:statusin(\[.*\])$/);
                            if (m) { try { statuses = JSON.parse(m[1]); } catch (_) { statuses = null; } }
                            const wholeCollection = logical === 'col:properties';
                            fresh.forEach((f0, id) => {
                                const idx = entry.docs.findIndex(d => d && d.id === id);
                                const inScope = f0 && (wholeCollection || (statuses && statuses.includes(f0.status)));
                                if (idx !== -1) {
                                    if (!f0 || (statuses && !statuses.includes(f0.status))) { entry.docs.splice(idx, 1); changed = true; }
                                    else { const { id: _i, ...rest } = f0; entry.docs[idx].data = san(rest); changed = true; }
                                } else if (inScope) {
                                    const { id: _i, ...rest } = f0; entry.docs.push({ id, data: san(rest) }); changed = true;
                                }
                            });
                        }
                        if (changed) { try { localStorage.setItem(k, JSON.stringify(entry)); } catch (_) {} }
                    });
                } catch (e) { console.warn('proxy cache patch skipped', e); }

                const byId = new Map();
                (window.dataStore || []).forEach(p0 => { if (p0 && p0.id) byId.set(p0.id, p0); });
                fresh.forEach((doc0, id) => {
                    if (doc0 === null || doc0.status === 'محذوف' || doc0.isDeleted) {
                        byId.delete(id);
                        window.soldAndBookedCache.delete(id);
                        stats.removed++;
                        return;
                    }
                    byId.set(id, doc0);
                    if (isDeal(doc0)) window.soldAndBookedCache.set(id, doc0);
                    else window.soldAndBookedCache.delete(id);
                    stats.replaced++;
                });
                window.dataStore = Array.from(byId.values());

                try { localStorage.setItem(SOLD_KEY, JSON.stringify(Array.from(window.soldAndBookedCache.values()))); } catch (_) {}
                const st = (() => { try { return JSON.parse(localStorage.getItem(LS_KEY) || '{}'); } catch (_) { return {}; } })();
                st[m] = Date.now();
                try { localStorage.setItem(LS_KEY, JSON.stringify(st)); } catch (_) {}

                const radar = window._firestoreRadar;
                if (radar) {
                    radar.totalReads = (radar.totalReads || 0) + stats.reads;
                    if (radar.byCollection) radar.byCollection.properties = (radar.byCollection.properties || 0) + stats.reads;
                }
                stats.ok = true;
            } catch (err) {
                // فشل: نسيب الكاش زي ما هو ومنسجلش وقت نجاح عشان المحاولة الجاية تعيد
                console.error('revalidateReportMonths failed for', m, err);
                stats.error = String(err && err.message || err);
            } finally {
                window.__reportRevalInflight.delete(m);
            }
            window.__reportRevalLast = window.__reportRevalLast || [];
            window.__reportRevalLast.unshift(stats);
            if (window.__reportRevalLast.length > 20) window.__reportRevalLast.length = 20;
            return stats;
        })();
        window.__reportRevalInflight.set(m, p);
        jobs.push(p);
    });
    const results = await Promise.all(jobs);
    if (results.some(r => r && r.ok) && typeof window.updateReportData === 'function') window.updateReportData();
    return results;
};







